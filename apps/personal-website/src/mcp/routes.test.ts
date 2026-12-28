import type { APIContext } from 'astro';
import { describe, expect, it, vi } from 'vitest';

import { MCP_RATE_LIMIT } from './rate-limit';

// The real limiter, a stand-in MCP handler: this checks the routes' wiring, not the server.
const handler = vi.fn(async () => new Response('{}', { status: 200 }));
vi.mock('@/mcp/handler', () => ({
  createProfileMcpHandler: () => handler,
  mcpUsageResponse: () => new Response('note'),
}));
vi.mock('@utils/track-ai-resource', () => ({ trackMcpFetch: vi.fn() }));

// Astro would treat a test file under src/pages as a route, so the routes are tested from here.
const { POST: mcpPost } = await import('@/pages/mcp');
const { POST: apiMcpPost } = await import('@/pages/api/mcp');

const call = (route: typeof mcpPost, client: string) =>
  route({
    request: new Request('https://rainforest.tools/mcp', {
      method: 'POST',
      headers: { 'x-vercel-forwarded-for': client },
      body: '{}',
    }),
    clientAddress: '127.0.0.1',
  } as unknown as APIContext);

describe('the two MCP routes', () => {
  it('share one budget and never reach the handler once it is spent', async () => {
    const { perClient } = MCP_RATE_LIMIT;
    for (let i = 0; i < perClient; i += 1) {
      const route = i % 2 === 0 ? mcpPost : apiMcpPost;
      expect((await call(route, 'shared')).status).toBe(200);
    }
    expect(handler).toHaveBeenCalledTimes(perClient);

    for (const route of [mcpPost, apiMcpPost]) {
      const response = await call(route, 'shared');
      expect(response.status).toBe(429);
      expect(response.headers.get('retry-after')).toMatch(/^\d+$/);
    }
    expect(handler).toHaveBeenCalledTimes(perClient);
  });

  it('keeps another client’s budget apart', async () => {
    expect((await call(apiMcpPost, 'someone-else')).status).toBe(200);
  });
});
