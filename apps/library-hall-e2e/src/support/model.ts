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
  | { text: string }
  | {
      tool: string;
      input: Record<string, unknown>;
      /** Writes the input a few characters at a time, this many ms apart, as a model does. */
      streamMs?: number;
    };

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

  if (/立體|3d/i.test(request)) {
    // A 3D scene: one bar per shelf, coloured from the theme, slowly spinning.
    if (answers.length === 0)
      return {
        tool: 'render',
        input: {
          title: '立體館藏',
          root: {
            type: 'div',
            children: [
              { type: 'h2', children: ['立體館藏'] },
              {
                type: 'Scene',
                props: {
                  height: 320,
                  camera: { position: [4, 3, 6], fov: 50 },
                },
                children: [
                  { type: 'AmbientLight', props: { intensity: 0.6 } },
                  {
                    type: 'DirectionalLight',
                    props: { position: [5, 8, 5], intensity: 1 },
                  },
                  {
                    type: 'Spin',
                    props: { speed: 0.3 },
                    children: [
                      {
                        type: 'Box',
                        props: {
                          position: [-1, 1.5, 0],
                          height: 3,
                          material: { color: 'var(--chart-1)' },
                        },
                      },
                      {
                        type: 'Box',
                        props: {
                          position: [1, 1, 0],
                          height: 2,
                          material: { color: 'var(--chart-2)' },
                        },
                      },
                    ],
                  },
                  { type: 'OrbitControls', props: { enableDamping: true } },
                ],
              },
            ],
          },
        },
      };
    return { text: '我把館藏疊成兩根會轉的柱子。' };
  }

  if (/拼錯|misspelt/i.test(request)) {
    // A view the server refuses, and no repair: the reply ends with the last good view standing.
    if (answers.length === 0)
      return {
        tool: 'render',
        input: { title: '拼錯', root: { type: 'Metre', props: {} } },
      };
    return { text: '這次沒畫成。' };
  }

  if (request.includes('with id "lede"')) {
    // The person picked the paper's lede: change only it.
    if (answers.length === 0)
      return {
        tool: 'render_patch',
        streamMs: 40,
        input: {
          id: 'lede',
          node: { type: 'p', id: 'lede', children: ['今天三本書等你翻開。'] },
        },
      };
    return { text: '改短了，看看要不要套用。' };
  }

  if (/早報|morning paper/i.test(request)) {
    // Written slowly, a few characters at a time, so the page is seen drawing it as it arrives.
    if (answers.length === 0)
      return {
        tool: 'render',
        streamMs: 40,
        input: {
          title: '今日早報',
          root: {
            type: 'article',
            id: 'paper',
            children: [
              { type: 'h2', id: 'head', children: ['今日早報'] },
              {
                type: 'p',
                id: 'lede',
                children: ['館裡今天有三本書、兩本筆記本等你翻開。'],
              },
              {
                type: 'ul',
                id: 'items',
                children: [
                  { type: 'li', children: ['Copper Tides'] },
                  { type: 'li', children: ['冬季筆記'] },
                  { type: 'li', children: ['海的地圖'] },
                ],
              },
            ],
          },
        },
      };
    return { text: '早報做好了。' };
  }

  if (/總覽|overview/i.test(request)) {
    // The first view names a part ui-sdk does not have, as a model sometimes does; the server
    // refuses it and says why, and the second is the repair, built from real ui-sdk tabs.
    const overview = (total: string) => ({
      title: '館藏總覽',
      root: {
        type: 'div',
        children: [
          { type: 'h2', children: ['館藏總覽'] },
          { type: total, children: ['8'] },
          {
            type: 'Tabs',
            props: { defaultValue: 'shelves' },
            children: [
              {
                type: 'TabsList',
                props: { 'aria-label': '總覽' },
                children: [
                  {
                    type: 'TabsTab',
                    props: { value: 'shelves' },
                    children: ['館別'],
                  },
                ],
              },
              {
                type: 'TabsPanel',
                props: { value: 'shelves' },
                children: [
                  {
                    type: 'table',
                    children: [
                      {
                        type: 'tbody',
                        children: [
                          {
                            type: 'tr',
                            children: [
                              { type: 'td', children: ['書'] },
                              { type: 'td', children: ['3'] },
                            ],
                          },
                          {
                            type: 'tr',
                            children: [
                              { type: 'td', children: ['筆記本'] },
                              { type: 'td', children: ['2'] },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    });
    // Both renders run on the server, so they come back in one request.
    const rendered = messages
      .slice(lastUser + 1)
      .filter((m) => m.role === 'tool').length;
    if (rendered === 0) return { tool: 'render', input: overview('Stat') };
    if (rendered === 1) return { tool: 'render', input: overview('p') };
    return { text: '我把館藏整理成一張總覽。' };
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
      const args = JSON.stringify(reply.input);
      const size = reply.streamMs === undefined ? args.length : 24;
      const id = `call_${++calls}`;
      const write = async () => {
        for (let at = 0; at < args.length; at += size) {
          if (at > 0 && reply.streamMs)
            await new Promise((done) => setTimeout(done, reply.streamMs));
          res.write(
            chunk(
              {
                ...(at === 0 && { role: 'assistant' }),
                tool_calls: [
                  {
                    index: 0,
                    ...(at === 0 && { id, type: 'function' }),
                    function: {
                      ...(at === 0 && { name: reply.tool }),
                      arguments: args.slice(at, at + size),
                    },
                  },
                ],
              },
              null,
            ),
          );
        }
        res.write(chunk({}, 'tool_calls'));
        res.end('data: [DONE]\n\n');
      };
      void write();
      return;
    }
    res.end('data: [DONE]\n\n');
  });
  return true;
}
