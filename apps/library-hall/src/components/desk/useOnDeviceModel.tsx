'use client';

import type {
  ConstrainedComplete,
  StudioLabels,
} from '@rainforest-dev/dashboard-kit';
import type { LibraryLocale } from '@rainforest-dev/library-contract';
import { type AiState, createAiController } from '@rainforest-dev/web-ai';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';

const controller = createAiController();
const SERVER_STATE: AiState = { kind: 'unsupported' };

/**
 * Chrome's built-in model as the desk's planner, when the browser has one and the reader turns
 * it on. Off, or anywhere else, the rule planner answers alone. Nothing leaves the device either
 * way: the model runs locally and the rules run in the page.
 */
export function useOnDeviceModel(locale: LibraryLocale) {
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getState,
    () => SERVER_STATE,
  );
  const [on, setOn] = useState(false);

  useEffect(() => {
    void controller.refresh().catch(() => undefined);
    return controller.retain();
  }, []);

  const complete: ConstrainedComplete | null = useMemo(
    () =>
      on && state.kind === 'ready'
        ? (prompt, schema, opts) => controller.run(prompt, schema, opts)
        : null,
    [on, state.kind],
  );

  const toggle = useCallback(() => {
    if (on) return setOn(false);
    setOn(true);
    // Must start inside the click: the first session downloads the model and needs a gesture.
    if (state.kind !== 'ready')
      void controller.enable().catch(() => setOn(false));
  }, [on, state.kind]);

  const control = (labels: StudioLabels) => {
    if (state.kind === 'unsupported' || state.kind === 'unavailable')
      return null;
    const text =
      state.kind === 'downloading'
        ? labels.model.downloading(state.progress)
        : on
          ? labels.model.on
          : labels.model.enable;
    return (
      <button
        type="button"
        aria-pressed={on}
        onClick={toggle}
        lang={locale === 'zh' ? 'zh-Hant' : 'en'}
        className="border-border hover:bg-muted aria-pressed:bg-primary/10 aria-pressed:text-primary rounded-full border px-2.5 py-1 text-xs"
      >
        {text}
      </button>
    );
  };

  return { complete, control, state };
}
