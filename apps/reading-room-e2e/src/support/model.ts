import type {
  StandInConversation,
  StandInTurn,
} from '@rainforest-dev/page-agent/testing';

/** The stand-in model listens next to the feed server. */
export const MODEL_PORT = 3034;

/**
 * The assistant spec's one request, played as a model would: read the first tier of the queue
 * with the room's tool, then draw it as a list that points at the tool's result.
 */
export function readingScript({
  request,
  calls,
}: StandInConversation): StandInTurn {
  if (!/待讀|queue/i.test(request)) return { text: 'I only list the queue.' };
  if (calls.length === 0)
    return { tool: 'get_reading_queue', input: { tier: 1, limit: 3 } };
  if (calls.length === 1)
    return {
      tool: 'render',
      input: {
        title: 'First tier',
        root: {
          type: 'ol',
          props: { 'data-queue': true },
          children: [
            {
              type: '$each',
              props: { items: { $data: '/0/output/queue' } },
              children: [{ type: 'li', children: [{ $item: '/title' }] }],
            },
          ],
        },
      },
    };
  return { text: 'Here is the first tier.' };
}
