import { libraryAgentHandlers } from '@/lib/server';

let handlers: ReturnType<typeof libraryAgentHandlers> | undefined;
const agent = () => (handlers ??= libraryAgentHandlers(process.env));

/** `GET /api/agent/tools`: the tools a browser's own agent may call on any library page. */
export const GET = (): Response => agent().tools.GET();

/** `POST /api/agent/tools`: runs one of them, with or without a model on the server. */
export const POST = (request: Request): Promise<Response> =>
  agent().tools.POST(request);
