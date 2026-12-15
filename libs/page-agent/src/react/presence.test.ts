// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import { findLabelled, showStep } from './presence';

afterEach(() => {
  document.body.innerHTML = '';
});

const visible = (element: Element) => {
  element.getBoundingClientRect = () =>
    ({ width: 40, height: 20, left: 0, top: 0 }) as DOMRect;
  return element;
};

describe('the agent on the page', () => {
  it('finds the control a step names by its label', () => {
    document.body.innerHTML = `
      <section aria-label="Filters"><label for="kind">Kind</label><select id="kind"></select>
      <button>Show list</button></section>`;
    document.querySelectorAll('section, select, button').forEach(visible);
    expect(findLabelled('kind')?.id).toBe('kind');
    expect(findLabelled('Show  list')?.tagName).toBe('BUTTON');
    expect(findLabelled('Nothing here')).toBeNull();
  });

  it('lets a step run, and refuses one the page marked for a person', async () => {
    const step = { ref: 'c1', component: 'button', action: 'press', args: [] };
    expect(await showStep(step)).toBe(true);
    expect(await showStep({ ...step, confirm: 'Deletes it' })).toBe(false);
  });
});
