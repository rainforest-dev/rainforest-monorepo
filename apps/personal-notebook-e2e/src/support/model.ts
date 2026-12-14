import type {
  StandInConversation,
  StandInTurn,
} from '@rainforest-dev/page-agent/testing';

/**
 * The assistant spec's one request, played as a model would: read the notebooks with the
 * notebook tool, then draw them as a list that points at the tool's result.
 */
export function notebooksScript({
  request,
  calls,
}: StandInConversation): StandInTurn {
  if (!/筆記本|notebooks/i.test(request))
    return { text: 'I only list notebooks.' };
  if (calls.length === 0) return { tool: 'list_notebooks', input: {} };
  if (calls.length === 1)
    return {
      tool: 'render',
      input: {
        title: 'Notebooks',
        root: {
          type: 'ul',
          props: { 'data-notebooks': true },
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
  return { text: 'Here are the notebooks on the shelf.' };
}
