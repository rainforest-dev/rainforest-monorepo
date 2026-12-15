import type { UIMessage } from 'ai';
import { describe, expect, it } from 'vitest';

import { TRIMMED_OUTPUT, trimPageReads } from './trim';

const user = (id: string): UIMessage => ({
  id,
  role: 'user',
  parts: [{ type: 'text', text: 'hi' }],
});

const assistant = (id: string, tool: string, output: unknown): UIMessage => ({
  id,
  role: 'assistant',
  parts: [
    {
      type: `tool-${tool}`,
      toolCallId: `${id}-${tool}`,
      state: 'output-available',
      input: {},
      output,
    } as UIMessage['parts'][number],
    { type: 'text', text: 'done' },
  ],
});

const outputs = (messages: UIMessage[]) =>
  messages.flatMap((m) =>
    m.parts.flatMap((p) => ('output' in p ? [p.output] : [])),
  );

describe('trimPageReads', () => {
  const page = [{ ref: 'c1', label: 'Collection' }];

  it('removes page readings from turns before the last message', () => {
    const trimmed = trimPageReads([
      user('u1'),
      assistant('a1', 'snapshot', page),
      user('u2'),
      assistant('a2', 'query', page),
      user('u3'),
    ]);
    expect(outputs(trimmed)).toEqual([TRIMMED_OUTPUT, TRIMMED_OUTPUT]);
  });

  it('keeps the readings of the turn still in progress', () => {
    const trimmed = trimPageReads([
      user('u1'),
      assistant('a1', 'snapshot', page),
      user('u2'),
      assistant('a2', 'snapshot', page),
    ]);
    expect(outputs(trimmed)).toEqual([TRIMMED_OUTPUT, page]);
  });

  it('keeps what act and server tools returned, and every word said', () => {
    const acted = { ok: true };
    const found = { results: [{ title: 'Tides' }] };
    const messages = [
      user('u1'),
      assistant('a1', 'act', acted),
      assistant('a2', 'search_library', found),
      user('u2'),
    ];
    const trimmed = trimPageReads(messages);
    expect(outputs(trimmed)).toEqual([acted, found]);
    expect(trimmed.map((m) => m.parts.at(-1))).toEqual(
      messages.map((m) => m.parts.at(-1)),
    );
  });

  it('does not change the messages it was given', () => {
    const messages = [
      user('u1'),
      assistant('a1', 'snapshot', page),
      user('u2'),
    ];
    trimPageReads(messages);
    expect(outputs(messages)).toEqual([page]);
  });
});
