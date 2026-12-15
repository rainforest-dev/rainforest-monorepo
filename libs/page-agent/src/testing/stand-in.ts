import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';

/**
 * A stand-in for a language model behind an OpenAI-compatible `/v1/chat/completions`, for an
 * app's e2e tests. It is a script, not a model: `script` is handed the conversation so far and
 * says the next turn, a text or one tool call, as a model would. Point the app's
 * `<PREFIX>_MODELS=local/stand-in` and `<PREFIX>_LOCAL_URL` at `url`.
 */

export interface StandInMessage {
  role: string;
  content?: unknown;
  tool_calls?: { function: { name: string; arguments: string } }[];
}

export type StandInTurn =
  | { text: string }
  | {
      tool: string;
      input: Record<string, unknown>;
      /**
       * Writes the call's input a few characters at a time, this many milliseconds apart, as a
       * model does, so a page can be seen drawing a render while it is written. Off: all at once.
       */
      streamMs?: number;
    };

export interface StandInConversation {
  /** The person's last message. */
  request: string;
  /** The tool calls made since then, oldest first, with what each returned. */
  calls: { tool: string; input: unknown; output: unknown }[];
}

export const textOf = (content: unknown): string =>
  typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content.map((part: { text?: string }) => part.text ?? '').join('')
      : '';

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** The person's last message and the tool calls since, from an OpenAI-style message list. */
export function readConversation(
  messages: StandInMessage[],
): StandInConversation {
  const last = messages.map((m) => m.role).lastIndexOf('user');
  const after = messages.slice(last + 1);
  const requested = after.flatMap((m) => m.tool_calls ?? []);
  const answers = after.filter((m) => m.role === 'tool');
  return {
    request: textOf(messages[last]?.content),
    calls: answers.map((answer, i) => ({
      tool: requested[i]?.function.name ?? '',
      input: parse(requested[i]?.function.arguments ?? '{}'),
      output: parse(textOf(answer.content)),
    })),
  };
}

const STREAM_CHARS = 24;

async function reply(
  res: ServerResponse,
  model: string,
  turn: StandInTurn,
  id: number,
) {
  const chunk = (delta: object, finish: string | null) =>
    `data: ${JSON.stringify({
      id: 'chatcmpl-stand-in',
      object: 'chat.completion.chunk',
      created: 0,
      model,
      choices: [{ index: 0, delta, finish_reason: finish }],
    })}\n\n`;
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  if ('text' in turn) {
    res.write(chunk({ role: 'assistant', content: turn.text }, null));
    res.write(chunk({}, 'stop'));
  } else {
    const args = JSON.stringify(turn.input);
    const pieces =
      turn.streamMs === undefined
        ? [args]
        : Array.from(
            { length: Math.ceil(args.length / STREAM_CHARS) || 1 },
            (_, i) => args.slice(i * STREAM_CHARS, (i + 1) * STREAM_CHARS),
          );
    for (const [i, piece] of pieces.entries()) {
      if (i > 0 && turn.streamMs)
        await new Promise((done) => setTimeout(done, turn.streamMs));
      res.write(
        chunk(
          {
            ...(i === 0 && { role: 'assistant' }),
            tool_calls: [
              {
                index: 0,
                ...(i === 0 && {
                  id: `call_${id}`,
                  type: 'function',
                }),
                function: {
                  ...(i === 0 && { name: turn.tool }),
                  arguments: piece,
                },
              },
            ],
          },
          null,
        ),
      );
    }
    res.write(chunk({}, 'tool_calls'));
  }
  res.end('data: [DONE]\n\n');
}

/** Starts the stand-in on `port` (0 for any free one) and resolves with its base URL. */
export async function startStandInModel(
  script: (conversation: StandInConversation) => StandInTurn,
  port = 0,
): Promise<{ url: string; server: Server; close: () => Promise<void> }> {
  let calls = 0;
  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    if (req.method !== 'POST' || !req.url?.endsWith('/chat/completions')) {
      res.writeHead(404).end();
      return;
    }
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      const body = JSON.parse(raw) as {
        model: string;
        messages: StandInMessage[];
      };
      void reply(
        res,
        body.model,
        script(readConversation(body.messages)),
        ++calls,
      );
    });
  });
  await new Promise<void>((resolve) =>
    server.listen(port, '127.0.0.1', resolve),
  );
  const address = server.address();
  const bound = typeof address === 'object' && address ? address.port : port;
  return {
    url: `http://127.0.0.1:${bound}/v1`,
    server,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
