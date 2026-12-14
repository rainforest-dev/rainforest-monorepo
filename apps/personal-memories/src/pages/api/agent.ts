import type { APIRoute } from 'astro';

import { memoriesAgentHandlers } from '@/lib/server/agent';

let handlers: ReturnType<typeof memoriesAgentHandlers> | undefined;
const route = () => (handlers ??= memoriesAgentHandlers(process.env));

export const GET: APIRoute = () => route().GET();

export const POST: APIRoute = ({ request }) => route().POST(request);
