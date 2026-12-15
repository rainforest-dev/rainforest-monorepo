import type {
  LanguageModelV4,
  LanguageModelV4CallOptions,
  LanguageModelV4StreamPart,
  LanguageModelV4StreamResult,
} from '@ai-sdk/provider';

export interface FallbackEvent {
  /** `provider/model` of the model that failed. */
  from: string;
  /** The model tried next, or `undefined` when the chain is spent. */
  to?: string;
  error: unknown;
}

const nameOf = (model: LanguageModelV4) => `${model.provider}/${model.modelId}`;

/**
 * Reads a stream up to its first part of substance. A provider that fails after the HTTP
 * response has begun reports it as an `error` part instead of rejecting, and only before any
 * content has been passed on can the next model still take over.
 */
async function firstPart(
  result: LanguageModelV4StreamResult,
): Promise<LanguageModelV4StreamResult> {
  const reader = result.stream.getReader();
  const held: LanguageModelV4StreamPart[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value.type === 'error') {
      void reader.cancel();
      throw value.error;
    }
    held.push(value);
    if (value.type !== 'stream-start' && value.type !== 'response-metadata')
      break;
  }
  return {
    ...result,
    stream: new ReadableStream<LanguageModelV4StreamPart>({
      async pull(controller) {
        const next = held.shift();
        if (next) return controller.enqueue(next);
        const { done, value } = await reader.read();
        if (done) controller.close();
        else controller.enqueue(value);
      },
      cancel: (reason) => reader.cancel(reason),
    }),
  };
}

/**
 * One model made of several: each call goes to the first, and to the next when that one fails
 * before answering. A call the caller aborted is not retried.
 */
export function fallbackModel(
  models: readonly LanguageModelV4[],
  onFallback?: (event: FallbackEvent) => void,
): LanguageModelV4 {
  const [first] = models;
  if (!first) throw new Error('fallbackModel needs at least one model');

  async function attempt<T>(
    options: LanguageModelV4CallOptions,
    run: (model: LanguageModelV4) => PromiseLike<T>,
  ): Promise<T> {
    let failure: unknown;
    for (const [index, model] of models.entries()) {
      try {
        return await run(model);
      } catch (error) {
        if (options.abortSignal?.aborted) throw error;
        failure = error;
        const next = models[index + 1];
        onFallback?.({
          from: nameOf(model),
          ...(next && { to: nameOf(next) }),
          error,
        });
      }
    }
    throw failure;
  }

  return {
    specificationVersion: 'v4',
    provider: 'fallback',
    modelId: models.map(nameOf).join(','),
    supportedUrls: first.supportedUrls,
    doGenerate: (options) =>
      attempt(options, (model) => model.doGenerate(options)),
    doStream: (options) =>
      attempt(options, async (model) =>
        firstPart(await model.doStream(options)),
      ),
  };
}
