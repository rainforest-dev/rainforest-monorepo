import { type AgentAction, createAgent } from '@ui-sdk/react/agent';

/**
 * The agent made visible on the page: a cursor that goes to what it works, a ripple where it
 * presses, and a line that sweeps the page as it reads it. Each is drawn for a real tool call,
 * never for show, and none is drawn when the reader asks for less motion.
 */

const LAYER = 'data-agent-presence';
const MOVE_MS = 420;

const quiet = (): boolean =>
  typeof matchMedia !== 'function' ||
  matchMedia('(prefers-reduced-motion: reduce)').matches;

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** The page's one layer for the agent's marks, over everything and never in the way. */
function layer(): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  let host = document.querySelector<HTMLElement>(`[${LAYER}]`);
  if (!host) {
    host = document.createElement('div');
    host.setAttribute(LAYER, '');
    host.setAttribute('aria-hidden', 'true');
    document.body.append(host);
  }
  return host;
}

const normal = (text: string | null | undefined) =>
  (text ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

/** An element's accessible name, near enough to find a component by the label the agent used. */
function nameOf(element: Element): string {
  const aria = element.getAttribute('aria-label');
  if (aria) return normal(aria);
  const labelledBy = element.getAttribute('aria-labelledby');
  if (labelledBy)
    return normal(
      labelledBy
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent ?? '')
        .join(' '),
    );
  const labels = (element as HTMLInputElement).labels;
  if (labels?.length) return normal(labels[0]?.textContent);
  const wrapping = element.closest('label');
  if (wrapping) return normal(wrapping.textContent);
  return normal(element.textContent);
}

const CONTROLS =
  'button, a[href], input, select, textarea, [role], [aria-label], [data-slot]';

/** The element on screen that a step names by its label, when one can be found. */
export function findLabelled(label: string | undefined): Element | null {
  const want = normal(label);
  if (!want || typeof document === 'undefined') return null;
  let best: Element | null = null;
  for (const element of document.querySelectorAll(CONTROLS)) {
    if (element.closest(`[${LAYER}]`)) continue;
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    if (nameOf(element) !== want) continue;
    // The innermost match is the control itself, not a section around it.
    if (!best || best.contains(element)) best = element;
  }
  // A label stands for the control it names.
  return best instanceof HTMLLabelElement ? (best.control ?? best) : best;
}

let cursor: HTMLElement | null = null;

function ensureCursor(host: HTMLElement): HTMLElement {
  if (cursor?.isConnected) return cursor;
  cursor = document.createElement('div');
  cursor.setAttribute('data-agent-cursor', '');
  cursor.innerHTML =
    '<svg viewBox="0 0 18 18" width="18" height="18"><path d="M2 1 L2 15 L6 11 L9 17 L11 16 L8 10 L14 10 Z"/></svg><span>AI</span>';
  host.append(cursor);
  return cursor;
}

let parkTimer: ReturnType<typeof setTimeout> | undefined;

/** Moves the agent's cursor to an element, presses there, and resolves once it has. */
export async function pointAt(element: Element): Promise<void> {
  const host = layer();
  if (!host || quiet()) return;
  const rect = element.getBoundingClientRect();
  const x = rect.left + Math.min(rect.width / 2, 48);
  const y = rect.top + rect.height / 2;
  const mark = ensureCursor(host);
  clearTimeout(parkTimer);
  mark.dataset['shown'] = '';
  mark.style.translate = `${x}px ${y}px`;
  await wait(MOVE_MS);
  const ripple = document.createElement('span');
  ripple.setAttribute('data-agent-ripple', '');
  ripple.style.left = `${x}px`;
  ripple.style.top = `${y}px`;
  host.append(ripple);
  setTimeout(() => ripple.remove(), 600);
  parkTimer = setTimeout(() => {
    delete mark.dataset['shown'];
  }, 1600);
}

/** A line that sweeps the page, top to bottom, as the agent reads it. */
export function sweepPage(): void {
  const host = layer();
  if (!host || quiet()) return;
  const line = document.createElement('span');
  line.setAttribute('data-agent-scan', '');
  host.append(line);
  line.addEventListener('animationend', () => line.remove(), { once: true });
  setTimeout(() => line.remove(), 2000);
}

/**
 * Shows the agent going to a step's component before the step runs. A step the page marked
 * `data-agent-confirm` is refused, as a bridge with no `allow` would, until the page asks.
 */
export async function showStep(step: AgentAction): Promise<boolean> {
  if (step.confirm) return false;
  const element = findLabelled(step.label) ?? findLabelled(step.ref);
  if (element) await pointAt(element);
  return true;
}

/**
 * The page's ui-sdk bridge, with the agent's cursor shown at each component before it works it,
 * whether the page's assistant or a browser's own agent asked.
 */
export function createPageBridge(): ReturnType<typeof createAgent> {
  return createAgent({ allow: showStep });
}
