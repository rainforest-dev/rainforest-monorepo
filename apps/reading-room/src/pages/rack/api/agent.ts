import type { APIRoute } from 'astro';

import { readingAgentHandlers } from '@/server';

let handlers: ReturnType<typeof readingAgentHandlers> | undefined;
const route = () => (handlers ??= readingAgentHandlers(process.env));

/** `GET /rack/api/agent`: whether the assistant is on. `POST`: one reply, streamed. */
export const GET: APIRoute = () => route().GET();

export const POST: APIRoute = ({ request }) => route().POST(request);
