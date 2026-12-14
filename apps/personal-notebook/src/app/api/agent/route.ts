import { connection } from 'next/server';

import { notebookAgentHandlers } from '@/lib/server/agent';

let handlers: ReturnType<typeof notebookAgentHandlers> | undefined;
const route = () => (handlers ??= notebookAgentHandlers(process.env));

/** `GET /api/agent`: which models answer, read at request time; none means it is off. */
export async function GET(): Promise<Response> {
  await connection();
  return route().GET();
}

/** `POST /api/agent`: one reply of the notebooks assistant. */
export const POST = (request: Request): Promise<Response> =>
  route().POST(request);
