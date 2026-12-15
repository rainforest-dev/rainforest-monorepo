import type { UIMessage } from 'ai';
import { describe, expect, it } from 'vitest';

import { generationState, latestSteps } from './generation';
import type { PageView } from './view';

const tool = (name: string, id: string, state: string) => ({
  type: `tool-${name}`,
  toolCallId: id,
  state,
  input: {},
});
const turn = (...parts: object[]): UIMessage[] =>
  [
    { id: 'u0', role: 'user', parts: [{ type: 'text', text: 'before' }] },
    {
      id: 'a0',
      role: 'assistant',
      parts: [tool('snapshot', 'old', 'output-available')],
    },
    { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'now' }] },
    { id: 'a1', role: 'assistant', parts },
  ] as unknown as UIMessage[];
const view = (extra: Partial<PageView> = {}): PageView => ({
  id: 'v',
  title: 'V',
  root: { type: 'p' },
  toolResults: [],
  ...extra,
});

describe('generationState', () => {
  it('lists only the steps of the latest reply', () => {
    expect(
      latestSteps(turn(tool('query', 'q', 'input-available'))).map((step) => [
        step.id,
        step.state,
      ]),
    ).toEqual([['q', 'running']]);
  });

  it('names what a running reply is doing', () => {
    const messages = turn();
    const stage = (v: PageView | null) =>
      generationState({ messages, busy: true, view: v }).stage;
    expect(stage(null)).toBe('waiting');
    expect(stage(view({ phase: 'drawing' }))).toBe('drawing');
    expect(stage(view({ phase: 'refused' }))).toBe('repairing');
    expect(stage(view({ rewriting: 'body' }))).toBe('rewriting');
  });

  it('waits on the reader for a proposal, and rests otherwise', () => {
    const messages = turn(tool('render_patch', 'p', 'output-available'));
    const proposal = {
      patch: 'p',
      id: 'b',
      node: { type: 'p' },
      toolResults: [],
    };
    expect(
      generationState({ messages, busy: false, view: view({ proposal }) })
        .stage,
    ).toBe('proposal');
    expect(generationState({ messages, busy: false, view: view() }).stage).toBe(
      'idle',
    );
  });

  it('fails when the reply broke off or its last view was refused, keeping the view', () => {
    const shown = view();
    const broke = generationState({
      messages: turn(),
      busy: false,
      view: shown,
      error: new Error('down'),
    });
    expect(broke).toMatchObject({
      stage: 'failed',
      failure: 'error',
      view: shown,
    });
    expect(
      generationState({
        messages: turn(tool('render', 'r', 'output-error')),
        busy: false,
        view: shown,
      }),
    ).toMatchObject({ stage: 'failed', failure: 'refused' });
    // A refusal the model then repaired is no failure.
    expect(
      generationState({
        messages: turn(
          tool('render', 'r1', 'output-error'),
          tool('render', 'r2', 'output-available'),
        ),
        busy: false,
        view: shown,
      }).stage,
    ).toBe('idle');
  });
});
