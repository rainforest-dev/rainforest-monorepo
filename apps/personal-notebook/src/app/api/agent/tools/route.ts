import { connection } from 'next/server';

import { notebookAgentHandlers } from '@/lib/server/agent';

let handlers: ReturnType<typeof notebookAgentHandlers> | undefined;
const route = () => (handlers ??= notebookAgentHandlers(process.env));

/** `GET /api/agent/tools`: the notebooks tools a browser's own agent may call through the page. */
export async function GET(): Promise<Response> {
  await connection();
  return route().tools.GET();
}

/** `POST /api/agent/tools`: runs one of them, with or without a model on the server. */
export const POST = (request: Request): Promise<Response> =>
  route().tools.POST(request);
