import { defineTool } from '@rainforest-dev/mcp-kit/tool';
import type { AgentTool } from '@utils/ai';
import { filterFromUrl, urlWithFilter } from '@utils/portfolio-filter';
import { type Searchable, searchRecords } from '@utils/search';
import {
  browserSiteControls,
  type Lang,
  LANGS,
  type Scheme,
  SCHEMES,
  type SiteControls,
} from '@utils/site-controls';
import { z } from 'zod';

import { type KindedTool, toAgentTool } from '@/mcp/agent-tool';

/**
 * The site's own controls as WebMCP tools, for an agent the visitor brings.
 *
 * Every tool is one of two kinds, and nothing else belongs here:
 * - read: returns this site's own content (titles, links, page state), never text a visitor
 *   wrote, so nothing in an answer can instruct the visitor's agent;
 * - ui: flips a setting the visitor could flip by hand (theme, language, filter) or opens one
 *   of this site's own pages.
 * No tool submits a form, sends a request or reads anything outside this page.
 *
 * Inputs are zod shapes, turned into JSON Schema and parsed by the same `toAgentTool` as the
 * profile tools in `src/mcp/catalog.ts`. Everything the tools touch in the browser goes through
 * `SiteControls` (`site-controls.ts`).
 */

export type { Lang, Scheme } from '@utils/site-controls';

const SEARCH_LIMIT = 8;
const KINDS = ['experience', 'project', 'skill', 'post'] as const;

export interface SiteToolsOptions {
  /** The command palette's records: every experience, project, skill and post on the site. */
  records: Searchable[];
  /** The page the tools work. Defaults to the real browser page. */
  controls?: SiteControls;
}

// English is canonical at the root; Chinese lives under /zh. Only these routes have both.
const LOCALIZED = /^\/(?:resume|portfolio(?:\/[^/]+)?)?\/?$/;

/**
 * The same page in `lang`, or null when the path has no localized variant (blog, posts,
 * settings, privacy). Query and hash are kept.
 */
export function localizedPath(href: string, lang: Lang): string | null {
  const [, pathname = '/', suffix = ''] = /^([^?#]*)(.*)$/.exec(href) ?? [];
  const bare = pathname.replace(/^\/zh(?=\/|$)/, '') || '/';
  if (!LOCALIZED.test(bare)) return null;
  if (lang === 'en') return `${bare}${suffix}`;
  return `${bare === '/' ? '/zh/' : `/zh${bare}`}${suffix}`;
}

/** Runs after the tool has returned, so the agent gets its answer before the page moves. */
const later = (fn: () => void) => setTimeout(fn, 0);

/**
 * `href` as a path on this origin, or null for anything else (another host, `javascript:`,
 * `data:`). Every navigation goes through this, so no tool can leave the site whatever a
 * link or the current URL holds.
 */
export function sameSitePath(
  href: string,
  origin: string = location.origin,
): string | null {
  let url: URL;
  try {
    url = new URL(href, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

export function createSiteTools({
  records,
  controls = browserSiteControls(),
}: SiteToolsOptions): AgentTool[] {
  return siteTools(records, controls).map((tool) =>
    toAgentTool(tool, tool.kind),
  );
}

const kinded = (
  kind: KindedTool['kind'],
  tool: ReturnType<typeof defineTool>,
) => Object.assign(tool, { kind });

function siteTools(records: Searchable[], page: SiteControls): KindedTool[] {
  const navigate = (href: string) => {
    const path = sameSitePath(href, page.url().origin);
    if (path === null) throw new Error(`Not a page on this site: ${href}`);
    later(() => page.navigate(path));
  };
  const byId = new Map(records.map((record) => [record.id, record]));
  const home = (lang: Lang) => (lang === 'zh' ? '/zh/' : '/');
  const portfolioPath = () =>
    page.language() === 'zh' ? '/zh/portfolio' : '/portfolio';

  return [
    kinded(
      'read',
      defineTool({
        name: 'get_page',
        description:
          "Where the visitor is on Rainforest Cheng's site: path, title, language, colour theme, and on the portfolio page the active technology filter and every technology it can filter by.",
        input: {},
        run: () => {
          const url = page.url();
          const portfolio = page.portfolio();
          return {
            path: url.pathname,
            title: page.title(),
            language: page.language(),
            theme: {
              preference: page.themePreference(),
              shown: page.shownScheme(),
            },
            portfolio: portfolio
              ? {
                  filter: filterFromUrl(url),
                  technologies: portfolio.technologies(),
                }
              : null,
          };
        },
      }),
    ),
    kinded(
      'ui',
      defineTool({
        name: 'set_theme',
        description:
          "Switch the site's colour theme to light, dark, or system (follow the device). Case study pages keep their own fixed theme; the choice still applies to every other page.",
        input: { theme: z.enum(SCHEMES as [Scheme, ...Scheme[]]) },
        run: ({ theme }) => {
          if (!page.setTheme(theme))
            throw new Error('Theme switch unavailable');
          const forced = page.forcedScheme();
          return forced
            ? `Saved ${theme}. This page keeps its ${forced} theme; other pages use ${theme}.`
            : `Theme set to ${theme}.`;
        },
      }),
    ),
    kinded(
      'ui',
      defineTool({
        name: 'set_language',
        description:
          "Show the site in English (en) or Traditional Chinese (zh). Stays on the same page when it has that language; blog posts are not translated, so from a post this opens that language's home page.",
        input: { language: z.enum(LANGS as [Lang, ...Lang[]]) },
        run: ({ language }) => {
          if (language === page.language())
            return `Already showing ${language}.`;
          // The header's own switch knows each page's counterpart; pages without the header
          // fall back to the same mapping.
          const url = page.url();
          const href =
            page.languageSwitchHref(language) ??
            localizedPath(url.pathname + url.search, language) ??
            home(language);
          navigate(href);
          return `Switching to ${language}: ${href}`;
        },
      }),
    ),
    kinded(
      'ui',
      defineTool({
        name: 'filter_portfolio',
        description:
          'Show only the portfolio projects built with one technology (for example "Vue" or "Python"), or every project when technology is omitted. Opens the portfolio page if the visitor is elsewhere.',
        input: {
          technology: z
            .string()
            // Some agents send null rather than leaving the field out; both mean "every project".
            .nullish()
            .describe('A technology name; omit to show every project.'),
        },
        run: ({ technology }) => {
          const wanted = technology?.trim() || null;
          const portfolio = page.portfolio();

          if (!portfolio) {
            const target = urlWithFilter(
              new URL(portfolioPath(), page.url().origin),
              wanted,
            );
            const href = target.pathname + target.search;
            navigate(href);
            return `Opening the portfolio${wanted ? ` filtered by ${wanted}` : ''}: ${href}`;
          }

          const result = portfolio.filter(wanted);
          if (wanted && !result.technology) {
            return {
              error: `No project lists ${wanted}.`,
              technologies: result.technologies,
            };
          }
          page.replaceUrl(urlWithFilter(page.url(), result.technology));
          return { technology: result.technology, shown: result.shown };
        },
      }),
    ),
    kinded(
      'read',
      defineTool({
        name: 'search_site',
        description:
          "Find pages on Rainforest Cheng's site: work experience, portfolio projects, skills and blog posts. Returns ids for open_page.",
        input: { query: z.string(), kind: z.enum(KINDS).optional() },
        run: ({ query, kind }) => {
          const pool = kind ? records.filter((r) => r.kind === kind) : records;
          return searchRecords(query, pool)
            .slice(0, SEARCH_LIMIT)
            .map(({ id, kind, title }) => ({ id, kind, title }));
        },
      }),
    ),
    kinded(
      'ui',
      defineTool({
        name: 'open_page',
        description:
          'Open a page on this site by an id from search_site: a case study, a blog post, the resume or the skills section.',
        input: { id: z.string() },
        run: ({ id }) => {
          const record = byId.get(id);
          if (!record) throw new Error(`Unknown id ${id}; use search_site`);
          const href =
            localizedPath(record.href, page.language()) ?? record.href;
          navigate(href);
          return `Opening ${record.title}: ${href}`;
        },
      }),
    ),
  ];
}
