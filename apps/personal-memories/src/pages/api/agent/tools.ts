import type { APIRoute } from 'astro';

import { memoriesAgentHandlers } from '@/lib/server/agent';

let handlers: ReturnType<typeof memoriesAgentHandlers> | undefined;
const route = () => (handlers ??= memoriesAgentHandlers(process.env));

/** `GET /api/agent/tools`: the album tools a browser's own agent may call through the page. */
export const GET: APIRoute = () => route().tools.GET();

/** `POST /api/agent/tools`: runs one of them, with or without a model on the server. */
export const POST: APIRoute = ({ request }) => route().tools.POST(request);
