import type {
  LanguageModelV4,
  LanguageModelV4StreamPart,
} from '@ai-sdk/provider';
import { MockLanguageModelV4, simulateReadableStream } from 'ai/test';
import { describe, expect, it, vi } from 'vitest';

import { fallbackModel } from './fallback';

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
};

const says = (text: string): LanguageModelV4StreamPart[] => [
  { type: 'stream-start', warnings: [] },
  { type: 'text-start', id: 't' },
  { type: 'text-delta', id: 't', delta: text },
  { type: 'text-end', id: 't' },
  {
    type: 'finish',
    finishReason: { unified: 'stop', raw: 'stop' },
    usage,
  } as LanguageModelV4StreamPart,
];

const streaming = (modelId: string, parts: LanguageModelV4StreamPart[]) =>
  new MockLanguageModelV4({
    provider: 'test',
    modelId,
    doStream: async () => ({
      stream: simulateReadableStream({ chunks: parts }),
    }),
  });

const failing = (modelId: string, message: string) =>
  new MockLanguageModelV4({
    provider: 'test',
    modelId,
    doStream: async () => {
      throw new Error(message);
    },
  });

async function textOf(model: LanguageModelV4, signal?: AbortSignal) {
  const { stream } = await model.doStream({
    prompt: [],
    ...(signal && { abortSignal: signal }),
  });
  let text = '';
  for await (const part of stream)
    if (part.type === 'text-delta') text += part.delta;
  return text;
}

describe('fallbackModel', () => {
  it('answers from the first model and leaves the rest alone', async () => {
    const second = streaming('b', says('second'));
    const onFallback = vi.fn();
    const model = fallbackModel(
      [streaming('a', says('first')), second],
      onFallback,
    );
    expect(await textOf(model)).toBe('first');
    expect(second.doStreamCalls).toHaveLength(0);
    expect(onFallback).not.toHaveBeenCalled();
  });

  it('moves to the next model when one rejects, and says which', async () => {
    const onFallback = vi.fn();
    const model = fallbackModel(
      [failing('a', 'overloaded'), streaming('b', says('second'))],
      onFallback,
    );
    expect(await textOf(model)).toBe('second');
    expect(onFallback).toHaveBeenCalledWith(
      expect.objectContaining({ from: 'test/a', to: 'test/b' }),
    );
  });

  it('moves on when a stream opens and then reports an error before any content', async () => {
    const broken = streaming('a', [
      { type: 'stream-start', warnings: [] },
      { type: 'error', error: new Error('quota') },
    ]);
    const model = fallbackModel([broken, streaming('b', says('second'))]);
    expect(await textOf(model)).toBe('second');
  });

  it('keeps every part of the stream it settles on, in order', async () => {
    const model = fallbackModel([streaming('a', says('whole'))]);
    const { stream } = await model.doStream({ prompt: [] });
    const types: string[] = [];
    for await (const part of stream) types.push(part.type);
    expect(types).toEqual([
      'stream-start',
      'text-start',
      'text-delta',
      'text-end',
      'finish',
    ]);
  });

  it('throws the last failure once the chain is spent', async () => {
    const onFallback = vi.fn();
    const model = fallbackModel(
      [failing('a', 'first down'), failing('b', 'second down')],
      onFallback,
    );
    await expect(textOf(model)).rejects.toThrow('second down');
    expect(onFallback).toHaveBeenLastCalledWith(
      expect.not.objectContaining({ to: expect.anything() }),
    );
  });

  it('does not try another model for a call the caller aborted', async () => {
    const second = streaming('b', says('second'));
    const controller = new AbortController();
    controller.abort();
    const model = fallbackModel([failing('a', 'aborted'), second]);
    await expect(textOf(model, controller.signal)).rejects.toThrow('aborted');
    expect(second.doStreamCalls).toHaveLength(0);
  });

  it('refuses an empty chain', () => {
    expect(() => fallbackModel([])).toThrow();
  });
});
