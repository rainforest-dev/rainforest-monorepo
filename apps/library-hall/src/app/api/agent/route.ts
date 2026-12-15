import { libraryAgentHandlers } from '@/lib/server';

let handlers: ReturnType<typeof libraryAgentHandlers> | undefined;
const agent = () => (handlers ??= libraryAgentHandlers(process.env));

/** `GET /api/agent`: which models answer the library assistant, first to last; none means it is off. */
export const GET = (): Response => agent().GET();

/** `POST /api/agent`: one reply of the library assistant, from whichever library page it is on. */
export const POST = (request: Request): Promise<Response> =>
  agent().POST(request);
