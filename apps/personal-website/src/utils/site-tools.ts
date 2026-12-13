import type { AgentTool } from '@utils/ai';
import {
  applyPortfolioFilter,
  filterFromUrl,
  hasPortfolio,
  portfolioTechnologies,
  urlWithFilter,
} from '@utils/portfolio-filter';
import { type Searchable, searchRecords } from '@utils/search';

/**
 * The site's own controls as WebMCP tools, for an agent the visitor brings.
 *
 * Every tool is one of two kinds, and nothing else belongs here:
 * - read: returns this site's own content (titles, links, page state), never text a visitor
 *   wrote, so nothing in an answer can instruct the visitor's agent;
 * - ui: flips a setting the visitor could flip by hand (theme, language, filter) or opens one
 *   of this site's own pages.
 * No tool submits a form, sends a request or reads anything outside this page.
 */

export type Lang = 'en' | 'zh';
export type Scheme = 'system' | 'light' | 'dark';

const LANGS: readonly Lang[] = ['en', 'zh'];
const SCHEMES: readonly Scheme[] = ['system', 'light', 'dark'];
const SEARCH_LIMIT = 8;

export interface SiteToolsOptions {
  /** The command palette's records: every experience, project, skill and post on the site. */
  records: Searchable[];
  /** Goes to a same-site path. The layout passes Astro's ClientRouter `navigate`. */
  navigate?: (href: string) => void;
}

/** A UI tool changes what the visitor sees; it is not read-only, and never consequential. */
const UI = { readOnlyHint: false, consequentialHint: false } as const;
const READ = { readOnlyHint: true, consequentialHint: false } as const;

type ThemeWindow = Window & { __setThemePref?: (scheme: Scheme) => boolean };

const currentLang = (): Lang =>
  document.documentElement.lang === 'zh' ? 'zh' : 'en';

function themePreference(): Scheme {
  const pref = document.documentElement.getAttribute('data-theme-pref');
  return SCHEMES.includes(pref as Scheme) ? (pref as Scheme) : 'system';
}

/** The scheme the page actually shows: a forced one, the stored one, or the OS one. */
function effectiveScheme(): 'light' | 'dark' {
  const shown = document.documentElement.getAttribute('data-scheme');
  if (shown === 'light' || shown === 'dark') return shown;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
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
export function sameSitePath(href: string): string | null {
  let url: URL;
  try {
    url = new URL(href, location.origin);
  } catch {
    return null;
  }
  if (url.origin !== location.origin) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

export function createSiteTools({
  records,
  navigate: go = (path) => location.assign(path),
}: SiteToolsOptions): AgentTool[] {
  const navigate = (href: string) => {
    const path = sameSitePath(href);
    if (path === null) throw new Error(`Not a page on this site: ${href}`);
    later(() => go(path));
  };
  const byId = new Map(records.map((record) => [record.id, record]));
  const home = (lang: Lang) => (lang === 'zh' ? '/zh/' : '/');
  const portfolioPath = () =>
    currentLang() === 'zh' ? '/zh/portfolio' : '/portfolio';

  return [
    {
      name: 'get_page',
      description:
        "Where the visitor is on Rainforest Cheng's site: path, title, language, colour theme, and on the portfolio page the active technology filter and every technology it can filter by.",
      inputSchema: { type: 'object', properties: {} },
      annotations: READ,
      execute: () => {
        const filter = filterFromUrl(new URL(location.href));
        return {
          path: location.pathname,
          title: document.title,
          language: currentLang(),
          theme: { preference: themePreference(), shown: effectiveScheme() },
          portfolio: hasPortfolio(document)
            ? { filter, technologies: portfolioTechnologies(document) }
            : null,
        };
      },
    },
    {
      name: 'set_theme',
      description:
        "Switch the site's colour theme to light, dark, or system (follow the device). Case study pages keep their own fixed theme; the choice still applies to every other page.",
      inputSchema: {
        type: 'object',
        properties: { theme: { type: 'string', enum: [...SCHEMES] } },
        required: ['theme'],
        additionalProperties: false,
      },
      annotations: UI,
      execute: ({ theme }) => {
        if (!SCHEMES.includes(theme as Scheme)) {
          throw new Error(`theme must be one of ${SCHEMES.join(', ')}`);
        }
        const set = (window as ThemeWindow).__setThemePref;
        if (!set?.(theme as Scheme))
          throw new Error('Theme switch unavailable');
        const forced =
          document.documentElement.getAttribute('data-force-scheme');
        return forced
          ? `Saved ${theme}. This page keeps its ${forced} theme; other pages use ${theme}.`
          : `Theme set to ${theme}.`;
      },
    },
    {
      name: 'set_language',
      description:
        "Show the site in English (en) or Traditional Chinese (zh). Stays on the same page when it has that language; blog posts are not translated, so from a post this opens that language's home page.",
      inputSchema: {
        type: 'object',
        properties: { language: { type: 'string', enum: [...LANGS] } },
        required: ['language'],
        additionalProperties: false,
      },
      annotations: UI,
      execute: ({ language }) => {
        if (!LANGS.includes(language as Lang)) {
          throw new Error(`language must be one of ${LANGS.join(', ')}`);
        }
        const lang = language as Lang;
        if (lang === currentLang()) return `Already showing ${lang}.`;
        // The header's own switch knows each page's counterpart; pages without the header
        // fall back to the same mapping.
        const link = document.querySelector<HTMLAnchorElement>(
          `a[data-lang-switch="${lang}"]`,
        );
        const href =
          link?.getAttribute('href') ??
          localizedPath(location.pathname + location.search, lang) ??
          home(lang);
        navigate(href);
        return `Switching to ${lang}: ${href}`;
      },
    },
    {
      name: 'filter_portfolio',
      description:
        'Show only the portfolio projects built with one technology (for example "Vue" or "Python"), or every project when technology is omitted. Opens the portfolio page if the visitor is elsewhere.',
      inputSchema: {
        type: 'object',
        properties: {
          technology: {
            type: 'string',
            description: 'A technology name; omit to show every project.',
          },
        },
        additionalProperties: false,
      },
      annotations: UI,
      execute: ({ technology }) => {
        const wanted =
          typeof technology === 'string' && technology.trim()
            ? technology.trim()
            : null;

        if (!hasPortfolio(document)) {
          const target = urlWithFilter(
            new URL(portfolioPath(), location.origin),
            wanted,
          );
          const href = target.pathname + target.search;
          navigate(href);
          return `Opening the portfolio${wanted ? ` filtered by ${wanted}` : ''}: ${href}`;
        }

        const result = applyPortfolioFilter(document, wanted);
        if (wanted && !result.technology) {
          return {
            error: `No project lists ${wanted}.`,
            technologies: result.technologies,
          };
        }
        const url = urlWithFilter(new URL(location.href), result.technology);
        history.replaceState(history.state, '', url);
        return { technology: result.technology, shown: result.shown };
      },
    },
    {
      name: 'search_site',
      description:
        "Find pages on Rainforest Cheng's site: work experience, portfolio projects, skills and blog posts. Returns ids for open_page.",
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          kind: {
            type: 'string',
            enum: ['experience', 'project', 'skill', 'post'],
          },
        },
        required: ['query'],
        additionalProperties: false,
      },
      annotations: READ,
      execute: ({ query, kind }) => {
        if (typeof query !== 'string')
          throw new Error('query must be a string');
        const pool = kind ? records.filter((r) => r.kind === kind) : records;
        return searchRecords(query, pool)
          .slice(0, SEARCH_LIMIT)
          .map(({ id, kind, title }) => ({ id, kind, title }));
      },
    },
    {
      name: 'open_page',
      description:
        'Open a page on this site by an id from search_site: a case study, a blog post, the resume or the skills section.',
      inputSchema: {
        type: 'object',
        properties: { id: { type: 'string' } },
        required: ['id'],
        additionalProperties: false,
      },
      annotations: UI,
      execute: ({ id }) => {
        const record = typeof id === 'string' ? byId.get(id) : undefined;
        if (!record)
          throw new Error(`Unknown id ${String(id)}; use search_site`);
        const href = localizedPath(record.href, currentLang()) ?? record.href;
        navigate(href);
        return `Opening ${record.title}: ${href}`;
      },
    },
  ];
}
