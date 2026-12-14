import { deskAgentHandlers } from '@/lib/server';

let handlers: ReturnType<typeof deskAgentHandlers> | undefined;
const desk = () => (handlers ??= deskAgentHandlers(process.env));

/** `GET /api/agent`: which models answer the desk assistant, first to last; none means it is off. */
export const GET = (): Response => desk().GET();

/** `POST /api/agent`: one reply of the desk assistant. */
export const POST = (request: Request): Promise<Response> =>
  desk().POST(request);
