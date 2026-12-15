import type {
  StandInConversation,
  StandInTurn,
} from '@rainforest-dev/page-agent/testing';

/**
 * The assistant spec's one request, played as a model would: read the album's coverage with
 * its MCP tool, then draw the months as a table that points at the tool's result.
 */
export function memoriesScript({
  request,
  calls,
}: StandInConversation): StandInTurn {
  if (!/每月|month/i.test(request)) return { text: '我只會做每月的表。' };
  if (calls.length === 0)
    return { tool: 'get_coverage', input: { by: 'month' } };
  if (calls.length === 1)
    return {
      tool: 'render',
      input: {
        title: '每月的訊息',
        root: {
          type: 'table',
          children: [
            {
              type: 'thead',
              children: [
                {
                  type: 'tr',
                  children: [
                    { type: 'th', children: ['月份'] },
                    { type: 'th', children: ['LINE'] },
                    { type: 'th', children: ['照片'] },
                  ],
                },
              ],
            },
            {
              type: 'tbody',
              children: [
                {
                  type: '$each',
                  props: { items: { $data: '/0/output/buckets' } },
                  children: [
                    {
                      type: 'tr',
                      props: { 'data-month': { $item: '/key' } },
                      children: [
                        { type: 'td', children: [{ $item: '/key' }] },
                        { type: 'td', children: [{ $item: '/line' }] },
                        { type: 'td', children: [{ $item: '/photo' }] },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
    };
  return { text: '我把每個月的訊息和照片數做成了表。' };
}
