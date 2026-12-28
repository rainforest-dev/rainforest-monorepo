import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { joinStack } from './portfolio-filter';
import type { Searchable } from './search';
import { browserSiteControls, type SiteControls } from './site-controls';
import { createSiteTools, localizedPath, sameSitePath } from './site-tools';

const RECORDS: Searchable[] = [
  {
    id: 'project/opencgt',
    kind: 'project',
    title: 'OpenCGT',
    keywords: ['python'],
    href: '/portfolio/opencgt',
  },
  {
    id: 'post/theming',
    kind: 'post',
    title: 'Theming a personal website',
    keywords: ['css'],
    href: '/blog/theming',
  },
];

function setup() {
  const navigate = vi.fn();
  const tools = createSiteTools({
    records: RECORDS,
    controls: browserSiteControls(navigate),
  });
  const tool = (name: string) => {
    const found = tools.find((t) => t.name === name);
    if (!found) throw new Error(`no tool ${name}`);
    return found;
  };
  return { tools, tool, navigate };
}

beforeEach(() => {
  vi.useFakeTimers();
  document.documentElement.lang = 'en';
  document.body.innerHTML = '';
  window.history.replaceState(null, '', '/');
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false })),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('data-force-scheme');
  Reflect.deleteProperty(window, '__setThemePref');
});

describe('every site tool', () => {
  it('is read-only or a UI toggle, and never consequential', () => {
    const { tools } = setup();
    const kinds = Object.fromEntries(tools.map((t) => [t.name, t.annotations]));
    for (const annotations of Object.values(kinds)) {
      expect(annotations?.consequentialHint).toBe(false);
    }
    expect(
      tools.filter((t) => t.annotations?.readOnlyHint).map((t) => t.name),
    ).toEqual(['get_page', 'search_site']);
  });
});

describe('localizedPath', () => {
  it.each([
    ['/', 'zh', '/zh/'],
    ['/zh/', 'en', '/'],
    ['/resume', 'zh', '/zh/resume'],
    ['/zh/portfolio/opencgt', 'en', '/portfolio/opencgt'],
    ['/portfolio?tech=Vue', 'zh', '/zh/portfolio?tech=Vue'],
    ['/#skills', 'zh', '/zh/#skills'],
  ] as const)('%s in %s is %s', (href, lang, expected) => {
    expect(localizedPath(href, lang)).toBe(expected);
  });

  it.each(['/blog/theming', '/settings', '/privacy', '/resume/extra'])(
    'has no localized %s',
    (href) => {
      expect(localizedPath(href, 'zh')).toBeNull();
    },
  );
});

describe('set_theme', () => {
  it('goes through the same switch as the settings menu', async () => {
    const setPref = vi.fn(() => true);
    Object.assign(window, { __setThemePref: setPref });
    const { tool } = setup();

    expect(await tool('set_theme').execute({ theme: 'dark' })).toBe(
      'Theme set to dark.',
    );
    expect(setPref).toHaveBeenCalledWith('dark');
  });

  it('says so when the page keeps its own theme', async () => {
    Object.assign(window, { __setThemePref: () => true });
    document.documentElement.setAttribute('data-force-scheme', 'light');
    const { tool } = setup();

    expect(await tool('set_theme').execute({ theme: 'dark' })).toContain(
      'keeps its light theme',
    );
  });

  it('rejects a theme that does not exist', async () => {
    Object.assign(window, { __setThemePref: () => true });
    const { tool } = setup();
    await expect(
      tool('set_theme').execute({ theme: 'sepia' }),
    ).rejects.toThrow();
  });
});

describe('set_language', () => {
  it('follows the header switch and navigates after returning', async () => {
    document.body.innerHTML =
      '<a data-lang-switch="zh" href="/zh/resume">中</a>';
    const { tool, navigate } = setup();

    expect(await tool('set_language').execute({ language: 'zh' })).toBe(
      'Switching to zh: /zh/resume',
    );
    expect(navigate).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(navigate).toHaveBeenCalledWith('/zh/resume');
  });

  it('maps the path itself on a page without the header', async () => {
    window.history.replaceState(null, '', '/portfolio/opencgt');
    const { tool, navigate } = setup();

    await tool('set_language').execute({ language: 'zh' });
    vi.runAllTimers();
    expect(navigate).toHaveBeenCalledWith('/zh/portfolio/opencgt');
  });

  it('opens the home page from an untranslated post', async () => {
    window.history.replaceState(null, '', '/blog/theming');
    const { tool, navigate } = setup();

    await tool('set_language').execute({ language: 'zh' });
    vi.runAllTimers();
    expect(navigate).toHaveBeenCalledWith('/zh/');
  });

  it('does nothing when the page is already in that language', async () => {
    const { tool, navigate } = setup();
    expect(await tool('set_language').execute({ language: 'en' })).toBe(
      'Already showing en.',
    );
    vi.runAllTimers();
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('filter_portfolio', () => {
  it('filters the cards in place and keeps the filter in the URL', async () => {
    window.history.replaceState(null, '', '/portfolio');
    document.body.innerHTML = `
      <li data-project-card data-title="Wallet" data-stack="${joinStack(['React'])}"></li>
      <li data-project-card data-title="Vision" data-stack="${joinStack(['Python'])}"></li>`;
    const { tool, navigate } = setup();

    expect(
      await tool('filter_portfolio').execute({ technology: 'python' }),
    ).toEqual({
      technology: 'Python',
      shown: ['Vision'],
    });
    expect(location.search).toBe('?tech=Python');
    vi.runAllTimers();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('lists the technologies that exist when none match', async () => {
    window.history.replaceState(null, '', '/portfolio');
    document.body.innerHTML = `<li data-project-card data-title="Wallet" data-stack="React"></li>`;
    const { tool } = setup();

    expect(
      await tool('filter_portfolio').execute({ technology: 'Rust' }),
    ).toEqual({
      error: 'No project lists Rust.',
      technologies: ['React'],
    });
  });

  it('opens the portfolio in the page’s language from elsewhere', async () => {
    document.documentElement.lang = 'zh';
    const { tool, navigate } = setup();

    await tool('filter_portfolio').execute({ technology: 'Vue' });
    vi.runAllTimers();
    expect(navigate).toHaveBeenCalledWith('/zh/portfolio?tech=Vue');
  });
});

describe('search_site and open_page', () => {
  it('returns ids and titles only, never links or other text', async () => {
    const { tool } = setup();
    expect(await tool('search_site').execute({ query: 'OpenCGT' })).toEqual([
      { id: 'project/opencgt', kind: 'project', title: 'OpenCGT' },
    ]);
  });

  it('narrows by kind', async () => {
    const { tool } = setup();
    const results = (await tool('search_site').execute({
      query: '',
      kind: 'post',
    })) as { id: string }[];
    expect(results.map((r) => r.id)).toEqual(['post/theming']);
  });

  it('opens a case study in the page’s language', async () => {
    document.documentElement.lang = 'zh';
    const { tool, navigate } = setup();

    await tool('open_page').execute({ id: 'project/opencgt' });
    vi.runAllTimers();
    expect(navigate).toHaveBeenCalledWith('/zh/portfolio/opencgt');
  });

  it('opens a post at its only address', async () => {
    document.documentElement.lang = 'zh';
    const { tool, navigate } = setup();

    await tool('open_page').execute({ id: 'post/theming' });
    vi.runAllTimers();
    expect(navigate).toHaveBeenCalledWith('/blog/theming');
  });

  it('refuses an id it did not hand out, so it can only open this site', async () => {
    const { tool, navigate } = setup();
    await expect(
      tool('open_page').execute({ id: 'https://evil.example' }),
    ).rejects.toThrow(/search_site/);
    vi.runAllTimers();
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('get_page', () => {
  it('reports language, theme and the portfolio filter', async () => {
    window.history.replaceState(null, '', '/portfolio?tech=React');
    document.documentElement.setAttribute('data-theme-pref', 'dark');
    document.documentElement.setAttribute('data-scheme', 'dark');
    document.body.innerHTML = `<li data-project-card data-title="Wallet" data-stack="React"></li>`;
    const { tool } = setup();

    expect(await tool('get_page').execute({})).toMatchObject({
      path: '/portfolio',
      language: 'en',
      theme: { preference: 'dark', shown: 'dark' },
      portfolio: { filter: 'React', technologies: ['React'] },
    });
  });
});

describe('sameSitePath', () => {
  it('keeps a path on this origin', () => {
    expect(sameSitePath('/zh/portfolio?tech=Vue#top')).toBe(
      '/zh/portfolio?tech=Vue#top',
    );
    expect(sameSitePath(`${location.origin}/resume`)).toBe('/resume');
  });

  it.each([
    'javascript:alert(1)',
    'https://evil.example/',
    '//evil.example/x',
    'data:text/html,hi',
  ])('refuses %s', (href) => {
    expect(sameSitePath(href)).toBeNull();
  });

  it('stops set_language from following a header link off the site', async () => {
    document.body.innerHTML =
      '<a data-lang-switch="zh" href="javascript:alert(1)">中</a>';
    const { tool, navigate } = setup();

    await expect(
      tool('set_language').execute({ language: 'zh' }),
    ).rejects.toThrow(/Not a page on this site/);
    vi.runAllTimers();
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('with stand-in SiteControls', () => {
  // No DOM involved: the tools only ever reach the page through SiteControls.
  const fakeControls = (overrides: Partial<SiteControls> = {}) => {
    const controls: SiteControls = {
      url: () => new URL('https://rainforest.tools/portfolio'),
      title: () => 'Portfolio',
      language: () => 'en',
      themePreference: () => 'system',
      shownScheme: () => 'light',
      forcedScheme: () => null,
      setTheme: vi.fn(() => true),
      languageSwitchHref: () => null,
      portfolio: () => ({
        technologies: () => ['React', 'Vue'],
        filter: (technology) => ({
          technology: technology ? 'Vue' : null,
          shown: ['Vision'],
          technologies: ['React', 'Vue'],
        }),
      }),
      replaceUrl: vi.fn(),
      navigate: vi.fn(),
      ...overrides,
    };
    const tools = createSiteTools({ records: RECORDS, controls });
    const tool = (name: string) => {
      const found = tools.find((t) => t.name === name);
      if (!found) throw new Error(`no tool ${name}`);
      return found;
    };
    return { controls, tool };
  };

  it('set_theme asks the controls to switch', async () => {
    const { controls, tool } = fakeControls();
    expect(await tool('set_theme').execute({ theme: 'dark' })).toBe(
      'Theme set to dark.',
    );
    expect(controls.setTheme).toHaveBeenCalledWith('dark');
  });

  it('filter_portfolio keeps the URL in step through the controls', async () => {
    const { controls, tool } = fakeControls();
    await tool('filter_portfolio').execute({ technology: 'vue' });
    expect(controls.replaceUrl).toHaveBeenCalledWith(
      new URL('https://rainforest.tools/portfolio?tech=Vue'),
    );
  });

  it('navigates only within the controls’ own origin', async () => {
    const { controls, tool } = fakeControls({
      languageSwitchHref: () => 'https://evil.example/zh',
    });
    await expect(
      tool('set_language').execute({ language: 'zh' }),
    ).rejects.toThrow(/Not a page on this site/);
    vi.runAllTimers();
    expect(controls.navigate).not.toHaveBeenCalled();
  });

  it('shows every project for a null technology, as when it is left out', async () => {
    const { controls, tool } = fakeControls();
    expect(
      await tool('filter_portfolio').execute({ technology: null }),
    ).toMatchObject({ technology: null });
    expect(controls.replaceUrl).toHaveBeenCalledWith(
      new URL('https://rainforest.tools/portfolio'),
    );
  });

  it('rejects input that does not match the zod shape before running', async () => {
    const { controls, tool } = fakeControls();
    await expect(tool('set_theme').execute({ theme: 42 })).rejects.toThrow();
    expect(controls.setTheme).not.toHaveBeenCalled();
  });
});
