import { beforeEach, describe, expect, it } from 'vitest';

import {
  applyPortfolioFilter,
  filterFromUrl,
  hasPortfolio,
  joinStack,
  urlWithFilter,
} from './portfolio-filter';

function renderPortfolio() {
  document.body.innerHTML = `
    <p data-portfolio-filter hidden><strong data-filter-value></strong></p>
    <ul>
      <li data-project-card data-title="Wallet" data-stack="${joinStack(['React', 'TypeScript'])}"></li>
      <li data-project-card data-title="Planner" data-stack="${joinStack(['Vue', 'TypeScript'])}"></li>
      <li data-project-card data-title="Vision" data-stack="${joinStack(['Python'])}"></li>
    </ul>`;
}

const visibleTitles = () =>
  Array.from(document.querySelectorAll<HTMLElement>('[data-project-card]'))
    .filter((card) => !card.hidden)
    .map((card) => card.dataset.title);

const notice = () =>
  document.querySelector<HTMLElement>('[data-portfolio-filter]')!;

describe('applyPortfolioFilter', () => {
  beforeEach(renderPortfolio);

  it('shows only the cards that list the technology, ignoring case', () => {
    const result = applyPortfolioFilter(document, 'typescript');

    expect(visibleTitles()).toEqual(['Wallet', 'Planner']);
    expect(result.technology).toBe('TypeScript');
    expect(result.shown).toEqual(['Wallet', 'Planner']);
    expect(notice().hidden).toBe(false);
    expect(notice().textContent).toContain('TypeScript');
  });

  it('shows every card again when cleared', () => {
    applyPortfolioFilter(document, 'Python');
    const result = applyPortfolioFilter(document, null);

    expect(visibleTitles()).toEqual(['Wallet', 'Planner', 'Vision']);
    expect(result.technology).toBeNull();
    expect(notice().hidden).toBe(true);
  });

  it('hides nothing for a technology no card lists, and offers the ones that exist', () => {
    const result = applyPortfolioFilter(document, 'Rust');

    expect(visibleTitles()).toEqual(['Wallet', 'Planner', 'Vision']);
    expect(result).toEqual({
      technology: null,
      shown: [],
      technologies: ['Python', 'React', 'TypeScript', 'Vue'],
    });
  });

  it('knows whether the page is the portfolio', () => {
    expect(hasPortfolio(document)).toBe(true);
    document.body.innerHTML = '<main></main>';
    expect(hasPortfolio(document)).toBe(false);
  });
});

describe('the ?tech= parameter', () => {
  it('round-trips through the URL', () => {
    const url = urlWithFilter(new URL('https://x.test/portfolio'), 'Vue');
    expect(url.search).toBe('?tech=Vue');
    expect(filterFromUrl(url)).toBe('Vue');
    expect(filterFromUrl(urlWithFilter(url, null))).toBeNull();
  });
});
