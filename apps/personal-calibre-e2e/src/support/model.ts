import type {
  StandInConversation,
  StandInTurn,
} from '@rainforest-dev/page-agent/testing';

/**
 * The assistant spec's one request, played as a model would: read the tags with the book tool,
 * then draw them as a list that points at the tool's result.
 */
export function booksScript({
  request,
  calls,
}: StandInConversation): StandInTurn {
  if (!/標籤|tags/i.test(request)) return { text: 'I only list tags.' };
  if (calls.length === 0) return { tool: 'list_tags', input: {} };
  if (calls.length === 1)
    return {
      tool: 'render',
      input: {
        title: 'Tags',
        root: {
          type: 'ul',
          props: { 'data-tags': true },
          children: [
            {
              type: '$each',
              props: { items: { $data: '/0/output' } },
              children: [{ type: 'li', children: [{ $item: '/name' }] }],
            },
          ],
        },
      },
    };
  return { text: 'Here are the tags on the shelves.' };
}
