import {
  type Board,
  type BoardDiff,
  type CardChange,
  type CardWidth,
  type Dataset,
  isDataCard,
} from '../core';
import { anchorLink, CardBody, type RenderLink } from './cards';
import { STUDIO_LABELS_EN, type StudioLabels } from './labels';

const WIDTH: Record<CardWidth, string> = {
  quarter: 'col-span-6 xl:col-span-3',
  third: 'col-span-12 md:col-span-6 xl:col-span-4',
  half: 'col-span-12 xl:col-span-6',
  full: 'col-span-12',
};

const CHANGE: Record<CardChange, string> = {
  added: 'ring-2 ring-success',
  changed: 'ring-2 ring-info',
  moved: 'ring-2 ring-warning',
  removed: 'ring-2 ring-destructive/70 opacity-55',
};

const BADGE: Record<CardChange, string> = {
  added: 'bg-success/15 text-success',
  changed: 'bg-info/15 text-info',
  moved: 'bg-warning/20 text-foreground',
  removed: 'bg-destructive/15 text-destructive',
};

export interface BoardViewProps {
  board: Board;
  datasets: readonly Dataset[];
  /** When set, the board is a preview: each card carries how the proposal changes it. */
  diff?: BoardDiff;
  selectedId?: string;
  onSelect?: (id: string | undefined) => void;
  labels?: StudioLabels;
  locale?: string;
  renderLink?: RenderLink;
}

/** The board itself: a twelve-column grid of cards, each drawn from its query. */
export function BoardView({
  board,
  datasets,
  diff,
  selectedId,
  onSelect,
  labels = STUDIO_LABELS_EN,
  locale = 'en',
  renderLink = anchorLink,
}: BoardViewProps) {
  const entries =
    diff?.cards ?? board.cards.map((card) => ({ card, change: undefined }));
  return (
    <div className="grid grid-cols-12 gap-4" data-board>
      {entries.map(({ card, change }) => {
        const selected = card.id === selectedId && !diff;
        // A filter the title already names (a card titled “Books” over books) is not repeated under it.
        const filters = (isDataCard(card) ? card.filters : []).filter(
          (f) => !card.title.toLowerCase().includes(f.equals.toLowerCase()),
        );
        return (
          <article
            key={`${card.id}-${change ?? ''}`}
            data-card={card.id}
            data-change={change}
            className={[
              WIDTH[card.width],
              'bg-card text-card-foreground border-border shadow-xs flex min-w-0 flex-col gap-3 rounded-lg border p-4 transition-shadow',
              change ? CHANGE[change] : '',
              selected ? 'ring-primary ring-2' : '',
            ].join(' ')}
          >
            <header className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                {onSelect && !diff ? (
                  <button
                    type="button"
                    aria-pressed={selected}
                    aria-label={labels.select(card.title)}
                    onClick={() => onSelect(selected ? undefined : card.id)}
                    className="focus-visible:ring-ring rounded-sm text-left text-sm font-medium hover:underline focus-visible:outline-none focus-visible:ring-2"
                  >
                    {card.title}
                  </button>
                ) : (
                  <h3 className="text-sm font-medium">{card.title}</h3>
                )}
                {filters.length > 0 && (
                  <p className="text-muted-foreground mt-0.5 truncate text-xs">
                    {filters.map((f) => f.equals).join(' · ')}
                  </p>
                )}
              </div>
              {change && (
                <span
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${BADGE[change]}`}
                >
                  {labels.change[change]}
                </span>
              )}
              {selected && (
                <span className="bg-primary/10 text-primary shrink-0 rounded-full px-2 py-0.5 text-xs font-medium">
                  {labels.selected}
                </span>
              )}
            </header>
            <CardBody
              card={card}
              datasets={datasets}
              labels={labels}
              locale={locale}
              renderLink={renderLink}
            />
          </article>
        );
      })}
    </div>
  );
}
