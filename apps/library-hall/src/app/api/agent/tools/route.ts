import { deskAgentHandlers } from '@/lib/server';

let handlers: ReturnType<typeof deskAgentHandlers> | undefined;
const desk = () => (handlers ??= deskAgentHandlers(process.env));

/** `GET /api/agent/tools`: the tools a browser's own agent may call through the desk. */
export const GET = (): Response => desk().tools.GET();

/** `POST /api/agent/tools`: runs one of them, with or without a model on the server. */
export const POST = (request: Request): Promise<Response> =>
  desk().tools.POST(request);
