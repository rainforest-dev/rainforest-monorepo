import type { APIRoute } from 'astro';

import { readingAgentHandlers } from '@/server';

let handlers: ReturnType<typeof readingAgentHandlers> | undefined;
const route = () => (handlers ??= readingAgentHandlers(process.env));

/** `GET /rack/api/agent/tools`: the room's tools a browser's own agent may call through the page. */
export const GET: APIRoute = () => route().tools.GET();

/** `POST /rack/api/agent/tools`: runs one of them, with or without a model on the server. */
export const POST: APIRoute = ({ request }) => route().tools.POST(request);
