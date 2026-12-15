import { type RefObject, useLayoutEffect, useRef } from 'react';

/**
 * The motion layer every generated view shares. Each motion hangs on a stage of the generation
 * state or on a node's mark, never on a component, and none plays when the reader asks for less
 * motion: the CSS in `tailwind.css` keys on `data-generation`, `data-phase` and
 * `data-view-mark`, and this module moves what CSS cannot, a node to its new place.
 */

/** True when the reader asked for less motion, or there is no window to ask. */
export const quiet = (): boolean =>
  typeof matchMedia !== 'function' ||
  matchMedia('(prefers-reduced-motion: reduce)').matches;

const RELAYOUT_MS = 380;

/**
 * Relayout: after each redraw, a node the model named that now sits somewhere else in the view
 * glides from where it was to where it is (FLIP). Places are measured against the view, so a
 * scroll of the page moves nothing.
 */
export function useRelayout(frame: RefObject<HTMLElement | null>): void {
  const places = useRef(new WeakMap<Element, { x: number; y: number }>());
  useLayoutEffect(() => {
    const root = frame.current;
    if (!root) return;
    const origin = root.getBoundingClientRect();
    const still = quiet();
    for (const node of root.querySelectorAll<HTMLElement>('[data-view-node]')) {
      if (!(node instanceof HTMLElement)) continue;
      // Where it is now, before any glide of its own still running.
      for (const running of node.getAnimations?.() ?? [])
        if (running.id === 'page-agent-relayout') running.cancel();
      const rect = node.getBoundingClientRect();
      const now = { x: rect.left - origin.left, y: rect.top - origin.top };
      const was = places.current.get(node);
      places.current.set(node, now);
      if (!was || still || typeof node.animate !== 'function') continue;
      const dx = was.x - now.x;
      const dy = was.y - now.y;
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2) continue;
      node.setAttribute('data-view-moved', '');
      const glide = node.animate(
        [{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }],
        {
          duration: RELAYOUT_MS,
          easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
          id: 'page-agent-relayout',
        },
      );
      glide.onfinish = glide.oncancel = () =>
        node.removeAttribute('data-view-moved');
    }
  });
}
