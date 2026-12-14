import type { IncomingMessage, ServerResponse } from 'node:http';

/**
 * Stands in for a language model behind an OpenAI-compatible `/chat/completions`. It is a
 * script, not a model: it recognises the four requests the desk spec makes and plays the tool
 * calls a model would, reading the controls' names from the snapshot it is handed back. The
 * model id `unavailable` always fails, so the chain's fallback has something to fall from.
 */
export const MODEL_PATH = '/model/v1';
export const MODEL_DOWN = 'unavailable';
export const MODEL_STAND_IN = 'stand-in';

interface ChatMessage {
  role: string;
  content?: unknown;
}

interface SnapshotEntry {
  ref: string;
  items?: { label: string }[];
}

type Reply =
  { text: string } | { tool: string; input: Record<string, unknown> };

const textOf = (content: unknown): string =>
  typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content.map((part: { text?: string }) => part.text ?? '').join('')
      : '';

function choose(snapshot: SnapshotEntry[], label: RegExp) {
  for (const entry of snapshot) {
    const item = entry.items?.find((i) => label.test(i.label));
    if (item) return { ref: entry.ref, action: 'setValue', args: [item.label] };
  }
  throw new Error(`no control offers ${label}`);
}

export function scriptedReply(messages: ChatMessage[]): Reply {
  const lastUser = messages.map((m) => m.role).lastIndexOf('user');
  const request = textOf(messages[lastUser]?.content);
  const answers = messages.slice(lastUser + 1).filter((m) => m.role === 'tool');

  if (/總覽|overview/i.test(request)) {
    // The first view breaks the catalog (a Stat with no value), as a model's sometimes does;
    // the server refuses it and says why, and the second is the repair.
    const stat = (value?: string) => ({
      title: '館藏總覽',
      spec: {
        root: 'page',
        elements: {
          page: { type: 'Column', props: {}, children: ['total', 'shelves'] },
          total: {
            type: 'Stat',
            props: { label: '館藏', ...(value && { value }) },
          },
          shelves: {
            type: 'Table',
            props: {
              columns: ['館別', '數量'],
              rows: [
                ['書', '3'],
                ['筆記本', '2'],
              ],
            },
          },
        },
      },
    });
    if (answers.length === 0) return { tool: 'show_view', input: stat() };
    if (answers.length === 1) return { tool: 'show_view', input: stat('8') };
    return { text: '我把館藏整理成一張總覽。' };
  }

  if (/時間軸|timeline/i.test(request)) {
    if (answers.length > 0)
      return { text: '我把館藏排成時間軸，另一頁是清單。' };
    return {
      tool: 'show_view',
      input: {
        title: '館藏時間軸',
        spec: {
          root: 'tabs',
          elements: {
            tabs: {
              type: 'Tabs',
              props: { label: '檢視', tabs: ['時間軸', '清單'] },
              children: ['years', 'titles'],
            },
            years: {
              type: 'Timeline',
              props: {
                items: [
                  { title: 'Copper Tides', period: '2024', detail: '書' },
                  { title: 'Field notes', period: '2025', detail: '筆記本' },
                ],
              },
            },
            titles: {
              type: 'List',
              props: {
                items: [{ title: 'Copper Tides' }, { title: 'Field notes' }],
              },
            },
          },
        },
      },
    };
  }

  const results = answers.map((m) => JSON.parse(textOf(m.content)) as unknown);

  if (/筆記本|notebooks/i.test(request)) {
    if (results.length === 0) return { tool: 'snapshot', input: {} };
    if (results.length === 1) {
      const snapshot = results[0] as SnapshotEntry[];
      return {
        tool: 'act',
        input: {
          steps: [
            choose(snapshot, /筆記本|notebooks/i),
            choose(snapshot, /^(清單|list)$/i),
          ],
        },
      };
    }
    const done = results[1] as { ok?: boolean; error?: { message?: string } };
    return {
      text: done.ok
        ? '已經只顯示筆記本，並切換成清單。'
        : `沒有成功：${done.error?.message ?? ''}`,
    };
  }

  if (/潮汐|tides/i.test(request)) {
    if (results.length === 0)
      return { tool: 'search_library', input: { query: 'tides' } };
    const { results: hits } = results[0] as { results: { title: string }[] };
    return {
      text: `圖書館裡找到 ${hits.length} 筆：${hits.map((h) => h.title).join('、')}`,
    };
  }

  return { text: '書桌可以依館別、標題、分組和檢視方式整理館藏。' };
}

let calls = 0;

/** Serves `POST <MODEL_PATH>/chat/completions`; `false` when the request is not for it. */
export function handleModel(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
): boolean {
  if (pathname !== `${MODEL_PATH}/chat/completions`) return false;
  let raw = '';
  req.on('data', (chunk) => (raw += chunk));
  req.on('end', () => {
    const body = JSON.parse(raw) as { model: string; messages: ChatMessage[] };
    if (body.model === MODEL_DOWN) {
      res.writeHead(503, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'overloaded' } }));
      return;
    }
    const reply = scriptedReply(body.messages);
    const chunk = (delta: object, finish: string | null) =>
      `data: ${JSON.stringify({
        id: 'chatcmpl-stand-in',
        object: 'chat.completion.chunk',
        created: 0,
        model: body.model,
        choices: [{ index: 0, delta, finish_reason: finish }],
      })}\n\n`;
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    if ('text' in reply) {
      res.write(chunk({ role: 'assistant', content: reply.text }, null));
      res.write(chunk({}, 'stop'));
    } else {
      res.write(
        chunk(
          {
            role: 'assistant',
            tool_calls: [
              {
                index: 0,
                id: `call_${++calls}`,
                type: 'function',
                function: {
                  name: reply.tool,
                  arguments: JSON.stringify(reply.input),
                },
              },
            ],
          },
          null,
        ),
      );
      res.write(chunk({}, 'tool_calls'));
    }
    res.end('data: [DONE]\n\n');
  });
  return true;
}
