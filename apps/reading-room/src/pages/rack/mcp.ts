import type { APIRoute } from 'astro';

import { roomMcpHandler } from '@/server';

let handler: ((request: Request) => Promise<Response>) | undefined;

/** `POST /rack/mcp`: the room's read-only tools, for the library MCP to forward. */
export const POST: APIRoute = ({ request }) =>
  (handler ??= roomMcpHandler(process.env))(request);
