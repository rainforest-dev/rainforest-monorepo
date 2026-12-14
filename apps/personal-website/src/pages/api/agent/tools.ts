import type { APIRoute } from 'astro';

import { siteToolsHandlers } from '@/lab/agent/server';

export const prerender = false;

const handlers = siteToolsHandlers();

/** `GET /api/agent/tools`: what a visitor's own agent may call through the lab page. */
export const GET: APIRoute = () => handlers.GET();

export const POST: APIRoute = (context) => {
  let client = 'unknown';
  try {
    client = context.clientAddress;
  } catch {
    // No address on this adapter: every visitor shares one bucket, which only limits sooner.
  }
  return handlers.POST(context.request, client);
};
