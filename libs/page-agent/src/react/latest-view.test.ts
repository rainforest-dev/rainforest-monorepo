import type { UIMessage } from 'ai';
import { describe, expect, it } from 'vitest';

import { latestView } from './use-page-agent';

type Part = UIMessage['parts'][number];

const render = (
  id: string,
  state: string,
  root: unknown,
  extra: object = {},
): Part =>
  ({
    type: 'tool-render',
    toolCallId: id,
    state,
    input: { title: id, root },
    ...extra,
  }) as unknown as Part;

const reply = (...parts: Part[]): UIMessage[] => [
  { id: 'm', role: 'assistant', parts },
];

const search = {
  type: 'tool-search_library',
  toolCallId: 's',
  state: 'output-available',
  input: { query: 'go' },
  output: { results: [] },
} as unknown as Part;

describe('latestView', () => {
  it('gives the render the model is still writing, as far as it goes', () => {
    const view = latestView(
      reply(
        search,
        render('a', 'input-streaming', { type: 'Card', children: ['Hal'] }),
      ),
    );
    expect(view).toMatchObject({
      id: 'a',
      phase: 'drawing',
      root: { type: 'Card', children: ['Hal'] },
    });
    expect(view?.toolResults.map((r) => r.tool)).toEqual(['search_library']);
  });

  it('keeps the id of a render from its first token to done, so the page does not redraw it', () => {
    const drawing = latestView(
      reply(render('a', 'input-streaming', { type: 'p' })),
    );
    const done = latestView(
      reply(render('a', 'output-available', { type: 'p', children: ['Hi'] })),
    );
    expect([drawing?.id, drawing?.phase]).toEqual(['a', 'drawing']);
    expect([done?.id, done?.phase]).toEqual(['a', 'done']);
  });

  it('shows a refused render while the model fixes it, then the last good one', () => {
    const parts = [
      render('a', 'output-available', { type: 'p' }),
      render('b', 'output-error', { type: 'Metre' }, { errorText: 'no' }),
    ];
    expect(latestView(reply(...parts), true)).toMatchObject({
      id: 'b',
      phase: 'refused',
    });
    expect(latestView(reply(...parts), false)).toMatchObject({
      id: 'a',
      phase: 'done',
    });
  });

  it('waits for a root before showing anything', () => {
    expect(latestView(reply(render('a', 'input-streaming', undefined)))).toBe(
      null,
    );
  });

  describe('a change to one node', () => {
    const tree = {
      type: 'section',
      children: [{ type: 'p', id: 'body', children: ['old'] }],
    };
    const patch = (id: string, state: string): Part =>
      ({
        type: 'tool-render_patch',
        toolCallId: id,
        state,
        input: {
          id: 'body',
          node: { type: 'p', id: 'body', children: ['new'] },
        },
      }) as unknown as Part;
    const drawn = render('a', 'output-available', tree);

    it('marks the node being rewritten while the reply runs, and drops it after', () => {
      const messages = reply(drawn, patch('p', 'input-streaming'));
      expect(latestView(messages, true)?.rewriting).toBe('body');
      expect(latestView(messages, false)?.rewriting).toBeUndefined();
    });

    it('proposes the change over the old view until the person answers', () => {
      const messages = reply(drawn, patch('p', 'output-available'));
      const proposed = latestView(messages);
      expect(proposed?.root).toEqual(tree);
      expect(proposed?.proposal).toMatchObject({ patch: 'p', id: 'body' });
      const applied = latestView(messages, false, { p: 'apply' });
      expect(applied?.proposal).toBeUndefined();
      expect(JSON.stringify(applied?.root)).toContain('new');
      const kept = latestView(messages, false, { p: 'keep' });
      expect(kept?.proposal).toBeUndefined();
      expect(kept?.root).toEqual(tree);
    });

    it('keeps the old view when the server refuses the change', () => {
      const view = latestView(reply(drawn, patch('p', 'output-error')));
      expect(view?.proposal).toBeUndefined();
      expect(view?.root).toEqual(tree);
    });
  });
});
