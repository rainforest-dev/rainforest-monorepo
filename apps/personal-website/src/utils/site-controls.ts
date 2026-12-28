import {
  applyPortfolioFilter,
  hasPortfolio,
  type PortfolioFilterResult,
  portfolioTechnologies,
} from '@utils/portfolio-filter';

/**
 * Everything the site's WebMCP tools read from or change in the page, behind one interface.
 *
 * The tools in `site-tools.ts` decide what to do; this decides how it touches the browser: the
 * DOM, `history`, `location` and the head script's `window.__setThemePref`. Tests hand the tools
 * a fake instead of rebuilding a page, and a second host (another layout, a test page) only has
 * to implement this to get the same tools.
 */

export type Lang = 'en' | 'zh';
export type Scheme = 'system' | 'light' | 'dark';

export const LANGS: readonly Lang[] = ['en', 'zh'];
export const SCHEMES: readonly Scheme[] = ['system', 'light', 'dark'];

export interface SiteControls {
  /** The URL the visitor is on. */
  url(): URL;
  title(): string;
  language(): Lang;
  /** The stored preference: light, dark, or system. */
  themePreference(): Scheme;
  /** The scheme the page actually shows: a forced one, the stored one, or the OS one. */
  shownScheme(): 'light' | 'dark';
  /** A scheme this page forces whatever the preference (case studies), or null. */
  forcedScheme(): string | null;
  /** Stores and applies a preference, as the settings menu does. False when unavailable. */
  setTheme(scheme: Scheme): boolean;
  /** Where the header's own language switch points for `lang`, or null without a header. */
  languageSwitchHref(lang: Lang): string | null;
  /** The portfolio index on this page, or null on any other page. */
  portfolio(): PortfolioControls | null;
  /** Replaces the current URL without loading a page (keeps `?tech=` in step with the cards). */
  replaceUrl(url: URL): void;
  /** Goes to a path on this site. Only ever called with a path `sameSitePath` accepted. */
  navigate(path: string): void;
}

export interface PortfolioControls {
  technologies(): string[];
  filter(technology: string | null): PortfolioFilterResult;
}

type ThemeWindow = Window & { __setThemePref?: (scheme: Scheme) => boolean };

/**
 * The real page. Every method reads the browser when called, never when this is created, so the
 * tools can be built during a prerender (as `/lab/agent` does to list them) without a `document`.
 */
export function browserSiteControls(
  navigate: (path: string) => void = (path) => location.assign(path),
): SiteControls {
  const root = () => document.documentElement;
  return {
    url: () => new URL(location.href),
    title: () => document.title,
    language: () => (root().lang === 'zh' ? 'zh' : 'en'),
    themePreference: () => {
      const pref = root().getAttribute('data-theme-pref');
      return SCHEMES.includes(pref as Scheme) ? (pref as Scheme) : 'system';
    },
    shownScheme: () => {
      const shown = root().getAttribute('data-scheme');
      if (shown === 'light' || shown === 'dark') return shown;
      return matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light';
    },
    forcedScheme: () => root().getAttribute('data-force-scheme'),
    setTheme: (scheme) =>
      (window as ThemeWindow).__setThemePref?.(scheme) ?? false,
    languageSwitchHref: (lang) =>
      document
        .querySelector<HTMLAnchorElement>(`a[data-lang-switch="${lang}"]`)
        ?.getAttribute('href') ?? null,
    portfolio: () =>
      hasPortfolio(document)
        ? {
            technologies: () => portfolioTechnologies(document),
            filter: (technology) => applyPortfolioFilter(document, technology),
          }
        : null,
    replaceUrl: (url) => history.replaceState(history.state, '', url),
    navigate,
  };
}
