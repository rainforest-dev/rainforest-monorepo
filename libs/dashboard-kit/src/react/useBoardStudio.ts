import { useCallback, useEffect, useRef, useState } from 'react';

import {
  applyOps,
  type Board,
  type BoardDiff,
  boardSchema,
  checkBoard,
  type Dataset,
  diffBoards,
  type Planner,
  type PlannerSource,
  type Proposal,
} from '../core';
import type { StudioLabels } from './labels';

export interface StudioMessage {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  source?: PlannerSource;
  /** Set on the assistant message whose proposal is waiting for Apply or Discard. */
  pending?: boolean;
}

export interface PendingProposal {
  proposal: Proposal;
  board: Board;
  diff: BoardDiff;
}

export interface UseBoardStudioOptions {
  initialBoard: Board;
  datasets: readonly Dataset[];
  planner: Planner;
  labels: StudioLabels;
  locale?: string;
  /** Where the board is kept between visits; nothing is kept when left out. */
  storageKey?: string;
}

const HISTORY = 20;

function load(
  key: string | undefined,
  datasets: readonly Dataset[],
): Board | null {
  if (!key || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = boardSchema.safeParse(JSON.parse(raw));
    // A board saved against fields that have since gone is dropped rather than drawn broken.
    if (!parsed.success || checkBoard(parsed.data, datasets)) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

/**
 * The studio's state: the board, its undo history, the conversation, and the one proposal
 * that may be waiting. A planner only ever proposes; the board changes on `apply`.
 */
export function useBoardStudio({
  initialBoard,
  datasets,
  planner,
  labels,
  locale,
  storageKey,
}: UseBoardStudioOptions) {
  const [board, setBoard] = useState(initialBoard);
  const [history, setHistory] = useState<Board[]>([]);
  const [messages, setMessages] = useState<StudioMessage[]>([]);
  const [pending, setPending] = useState<PendingProposal | null>(null);
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const nextId = useRef(1);
  const abort = useRef<AbortController | null>(null);
  const restored = useRef(false);

  // The saved board is read after the first render, so the server and the client agree on it.
  useEffect(() => {
    if (restored.current || !datasets.length) return;
    restored.current = true;
    const saved = load(storageKey, datasets);
    if (saved) setBoard(saved);
  }, [storageKey, datasets]);

  useEffect(() => {
    if (!storageKey || !restored.current) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(board));
    } catch {
      // Storage full or blocked: the board still works for this visit.
    }
  }, [board, storageKey]);

  const say = useCallback((message: Omit<StudioMessage, 'id'>) => {
    setMessages((list) => [
      ...list.map((m) => (m.pending ? { ...m, pending: false } : m)),
      { ...message, id: nextId.current++ },
    ]);
  }, []);

  const commit = useCallback(
    (next: Board) => {
      setHistory((h) => [...h.slice(-(HISTORY - 1)), board]);
      setBoard(next);
    },
    [board],
  );

  const send = useCallback(
    async (prompt: string) => {
      const text = prompt.trim();
      if (!text || busy) return;
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;
      setPending(null);
      say({ role: 'user', text });
      setBusy(true);
      try {
        const proposal = await planner({
          prompt: text,
          board,
          selectedId,
          datasets,
          locale,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (!proposal.ops.length) {
          say({
            role: 'assistant',
            text: proposal.summary,
            source: proposal.source,
          });
          return;
        }
        const result = applyOps(board, proposal.ops, datasets);
        if (!result.ok) {
          say({
            role: 'assistant',
            text: labels.failed(result.error),
            source: proposal.source,
          });
          return;
        }
        setPending({
          proposal,
          board: result.board,
          diff: diffBoards(board, result.board),
        });
        say({
          role: 'assistant',
          text: proposal.summary,
          source: proposal.source,
          pending: true,
        });
      } catch (error) {
        if (!controller.signal.aborted)
          say({ role: 'assistant', text: labels.failed(String(error)) });
      } finally {
        if (abort.current === controller) setBusy(false);
      }
    },
    [board, busy, datasets, labels, locale, planner, say, selectedId],
  );

  const apply = useCallback(() => {
    if (!pending) return;
    commit(pending.board);
    if (selectedId && !pending.board.cards.some((c) => c.id === selectedId))
      setSelectedId(undefined);
    setPending(null);
    say({ role: 'assistant', text: labels.applied });
  }, [commit, labels.applied, pending, say, selectedId]);

  const discard = useCallback(() => {
    if (!pending) return;
    setPending(null);
    say({ role: 'assistant', text: labels.discarded });
  }, [labels.discarded, pending, say]);

  /** Drops a request still being planned: its proposal was built on a board that is about to change. */
  const cancel = useCallback(() => {
    abort.current?.abort();
    abort.current = null;
    setBusy(false);
  }, []);

  const undo = useCallback(() => {
    const previous = history.at(-1);
    if (!previous) return;
    cancel();
    setHistory((h) => h.slice(0, -1));
    setBoard(previous);
    setPending(null);
  }, [cancel, history]);

  const reset = useCallback(() => {
    cancel();
    commit(initialBoard);
    setPending(null);
    setSelectedId(undefined);
  }, [cancel, commit, initialBoard]);

  return {
    board,
    pending,
    messages,
    busy,
    selectedId,
    select: setSelectedId,
    canUndo: history.length > 0,
    send,
    apply,
    discard,
    undo,
    reset,
  };
}

export type BoardStudio = ReturnType<typeof useBoardStudio>;
