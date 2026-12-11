import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';

import type { Board, Dataset, Planner } from '../core';
import { BoardView } from './BoardView';
import { anchorLink, type RenderLink } from './cards';
import { STUDIO_LABELS_EN, type StudioLabels } from './labels';
import { type BoardStudio, useBoardStudio } from './useBoardStudio';

export interface DashboardStudioProps {
  initialBoard: Board;
  datasets: readonly Dataset[];
  planner: Planner;
  labels?: StudioLabels;
  locale?: string;
  storageKey?: string;
  renderLink?: RenderLink;
  /** Extra controls above the conversation, such as a switch for the on-device model. */
  plannerControls?: ReactNode;
}

/**
 * The whole studio: a conversation on one side and the board on the other. Each request comes
 * back as a preview drawn on the board itself; Apply keeps it, Discard drops it.
 */
export function DashboardStudio({
  initialBoard,
  datasets,
  planner,
  labels = STUDIO_LABELS_EN,
  locale = 'en',
  storageKey,
  renderLink = anchorLink,
  plannerControls,
}: DashboardStudioProps) {
  const studio = useBoardStudio({
    initialBoard,
    datasets,
    planner,
    labels,
    locale,
    storageKey,
  });
  const shown = studio.pending?.board ?? studio.board;
  const canvas = useRef<HTMLElement>(null);

  // Bring the first card a proposal touches into view, so a preview below the fold is seen.
  // Card ids are lowercase words and dashes (see the schema), so they need no escaping here.
  useEffect(() => {
    if (!studio.pending) return;
    const first = studio.pending.diff.cards.find((c) => c.change);
    if (!first) return;
    canvas.current
      ?.querySelector(`[data-card="${first.card.id}"]`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [studio.pending]);

  return (
    <div className="grid gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <StudioPanel studio={studio} labels={labels} controls={plannerControls} />
      <section
        ref={canvas}
        aria-label={shown.title}
        className="flex min-w-0 flex-col gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-semibold tracking-tight">
            {shown.title}
            {studio.pending?.diff.titleChanged && (
              <span className="bg-info/15 text-info ml-2 rounded-full px-2 py-0.5 align-middle text-xs font-medium">
                {labels.change.changed}
              </span>
            )}
          </h2>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={studio.undo}
              disabled={!studio.canUndo}
              className="border-border hover:bg-muted rounded-md border px-3 py-1.5 text-sm disabled:opacity-40"
            >
              {labels.undo}
            </button>
            <button
              type="button"
              onClick={studio.reset}
              className="border-border hover:bg-muted rounded-md border px-3 py-1.5 text-sm"
            >
              {labels.reset}
            </button>
          </div>
        </div>
        <BoardView
          board={shown}
          datasets={datasets}
          diff={studio.pending?.diff}
          selectedId={studio.selectedId}
          onSelect={studio.select}
          labels={labels}
          locale={locale}
          renderLink={renderLink}
        />
      </section>
    </div>
  );
}

function StudioPanel({
  studio,
  labels,
  controls,
}: {
  studio: BoardStudio;
  labels: StudioLabels;
  controls?: ReactNode;
}) {
  const [draft, setDraft] = useState('');
  const log = useRef<HTMLOListElement>(null);
  const selected = studio.board.cards.find((c) => c.id === studio.selectedId);

  useEffect(() => {
    log.current?.lastElementChild?.scrollIntoView({ block: 'nearest' });
  }, [studio.messages.length]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = draft;
    setDraft('');
    void studio.send(text);
  };

  return (
    <aside
      aria-label={labels.chatTitle}
      className="bg-card border-border flex flex-col gap-3 self-start rounded-lg border p-4 lg:sticky lg:top-[calc(var(--library-top,3.5rem)+1rem)] lg:max-h-[calc(100dvh-var(--library-top,3.5rem)-2rem)]"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{labels.chatTitle}</h2>
        {controls}
      </div>
      <p className="text-muted-foreground text-xs leading-relaxed">
        {labels.chatIntro}
      </p>

      <ol
        ref={log}
        className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto"
        aria-live="polite"
      >
        {studio.messages.map((m) => (
          <li
            key={m.id}
            data-role={m.role}
            className={
              m.role === 'user'
                ? 'bg-primary text-primary-foreground self-end rounded-lg rounded-br-sm px-3 py-2 text-sm'
                : 'bg-muted self-start rounded-lg rounded-bl-sm px-3 py-2 text-sm'
            }
          >
            <p>{m.text}</p>
            {m.source && (
              <p className="text-muted-foreground mt-1 text-[11px]">
                {labels.source[m.source]}
              </p>
            )}
            {m.pending && studio.pending && (
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={studio.apply}
                  className="bg-primary text-primary-foreground rounded-md px-3 py-1 text-xs font-medium"
                >
                  {labels.apply}
                </button>
                <button
                  type="button"
                  onClick={studio.discard}
                  className="border-border bg-background rounded-md border px-3 py-1 text-xs"
                >
                  {labels.discard}
                </button>
              </div>
            )}
          </li>
        ))}
        {studio.busy && (
          <li
            className="text-muted-foreground self-start text-sm"
            role="status"
          >
            {labels.thinking}
          </li>
        )}
      </ol>

      {studio.messages.length === 0 && labels.suggestions.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {labels.suggestions.map((s) => (
            <li key={s}>
              <button
                type="button"
                onClick={() => void studio.send(s)}
                className="border-border hover:bg-muted rounded-full border px-2.5 py-1 text-xs"
              >
                {s}
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected && (
        <p className="bg-primary/10 text-primary flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs">
          <span className="truncate">
            {labels.selected}: {selected.title}
          </span>
          <button
            type="button"
            className="underline"
            onClick={() => studio.select(undefined)}
          >
            {labels.clearSelection}
          </button>
        </p>
      )}

      <form onSubmit={submit} className="flex gap-2">
        <label className="sr-only" htmlFor="studio-prompt">
          {labels.chatTitle}
        </label>
        <input
          id="studio-prompt"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={labels.placeholder}
          autoComplete="off"
          className="border-input bg-background focus-visible:ring-ring min-w-0 flex-1 rounded-md border px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2"
        />
        <button
          type="submit"
          disabled={!draft.trim() || studio.busy}
          className="bg-primary text-primary-foreground rounded-md px-3 py-2 text-sm font-medium disabled:opacity-50"
        >
          {labels.send}
        </button>
      </form>
    </aside>
  );
}
