/**
 * The portfolio index's technology filter: `?tech=<name>` shows only the cards whose stack
 * lists that technology. The page applies it on load, and the WebMCP `filter_portfolio` tool
 * calls the same function, so a visitor's agent and a shared link end in the same state.
 *
 * Cards carry `data-project-card` and `data-stack` (technologies joined by `|`); the notice
 * that says what is filtered carries `data-portfolio-filter`, with `[data-filter-value]` inside
 * it for the technology's name.
 */

export const PORTFOLIO_FILTER_PARAM = 'tech';
const STACK_SEPARATOR = '|';

export interface PortfolioFilterResult {
  /** The technology as the cards spell it, or null when the filter was cleared. */
  technology: string | null;
  /** Titles of the cards left showing. */
  shown: string[];
  /** Every technology on the page, so a caller can offer the ones that exist. */
  technologies: string[];
}

export const joinStack = (stack: readonly string[]) =>
  stack.join(STACK_SEPARATOR);

const normalise = (value: string) => value.trim().toLowerCase();

const cardsIn = (root: ParentNode) =>
  Array.from(root.querySelectorAll<HTMLElement>('[data-project-card]'));

const stackOf = (card: HTMLElement) =>
  (card.dataset.stack ?? '').split(STACK_SEPARATOR).filter(Boolean);

/** Every technology any card lists, sorted. */
export const portfolioTechnologies = (root: ParentNode) =>
  Array.from(new Set(cardsIn(root).flatMap(stackOf))).sort((a, b) =>
    a.localeCompare(b),
  );

/** True when `root` holds the portfolio index. */
export const hasPortfolio = (root: ParentNode) => cardsIn(root).length > 0;

/**
 * Shows only the cards whose stack has `technology` (case-insensitive), or every card when it is
 * empty or null. A technology no card lists hides nothing and reports `technology: null` with
 * nothing shown, so the caller can say so instead of showing an empty page.
 */
export function applyPortfolioFilter(
  root: ParentNode,
  technology: string | null | undefined,
): PortfolioFilterResult {
  const cards = cardsIn(root);
  const technologies = portfolioTechnologies(root);
  const wanted = technology ? normalise(technology) : '';
  const spelled = technologies.find((tech) => normalise(tech) === wanted);
  const notice = root.querySelector<HTMLElement>('[data-portfolio-filter]');

  if (wanted && !spelled) {
    return { technology: null, shown: [], technologies };
  }

  const shown: string[] = [];
  for (const card of cards) {
    const visible =
      !spelled || stackOf(card).some((tech) => normalise(tech) === wanted);
    card.hidden = !visible;
    if (visible) shown.push(card.dataset.title ?? '');
  }

  if (notice) {
    notice.hidden = !spelled;
    const value = notice.querySelector<HTMLElement>('[data-filter-value]');
    if (value) value.textContent = spelled ?? '';
  }

  return { technology: spelled ?? null, shown, technologies };
}

/** `?tech=` from a URL, or null. */
export const filterFromUrl = (url: URL) =>
  url.searchParams.get(PORTFOLIO_FILTER_PARAM) || null;

/** The same URL with `?tech=` set to `technology`, or removed when it is null. */
export function urlWithFilter(url: URL, technology: string | null): URL {
  const next = new URL(url);
  if (technology) next.searchParams.set(PORTFOLIO_FILTER_PARAM, technology);
  else next.searchParams.delete(PORTFOLIO_FILTER_PARAM);
  return next;
}
