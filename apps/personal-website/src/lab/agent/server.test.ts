import { rateLimiter } from '@rainforest-dev/page-agent';
import { describe, expect, it } from 'vitest';

import { SITE_AGENT_LIMIT, siteAgentHandlers, siteAgentTools } from './server';

const post = (body: unknown) =>
  new Request('https://rainforest.tools/api/agent', {
    method: 'POST',
    headers: { 'sec-fetch-site': 'same-origin' },
    body: JSON.stringify(body),
  });

const hello = {
  messages: [{ id: 'u1', role: 'user', parts: [{ type: 'text', text: 'hi' }] }],
};

const env = {
  SITE_AGENT_MODELS: 'anthropic/claude-sonnet-5-5',
  ANTHROPIC_API_KEY: 'test-key',
};

describe('SITE_AGENT_LIMIT', () => {
  it('caps each visitor and nobody else', () => {
    expect(SITE_AGENT_LIMIT.perClient).toBeGreaterThan(0);
    expect(SITE_AGENT_LIMIT.total).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('siteAgentHandlers', () => {
  it('is off, and says so, when no model is configured', async () => {
    const { GET, POST } = siteAgentHandlers({});
    expect(await GET().json()).toEqual({ models: [] });
    expect((await POST(post(hello), '1.1.1.1')).status).toBe(503);
  });

  it('names the chain it reads from SITE_AGENT_MODELS', async () => {
    const { GET } = siteAgentHandlers({
      SITE_AGENT_MODELS: 'anthropic/claude-sonnet-5-5,local/gemma',
      ANTHROPIC_API_KEY: 'test-key',
    });
    const response = GET();
    // local/gemma has no SITE_AGENT_LOCAL_URL, so it is skipped rather than listed.
    expect(await response.json()).toEqual({
      models: ['anthropic/claude-sonnet-5-5'],
    });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('refuses a bad request before it counts against the visitor', async () => {
    const limit = rateLimiter({ perClient: 1, total: 5, windowMs: 60_000 });
    const { POST } = siteAgentHandlers(env, limit);
    expect((await POST(post({ messages: [] }), '1.1.1.1')).status).toBe(400);
    expect(limit('1.1.1.1')).toEqual({ ok: true });
  });

  it('answers 429 with Retry-After once a visitor is past the cap', async () => {
    const limit = rateLimiter({ perClient: 1, total: 5, windowMs: 60_000 });
    limit('1.1.1.1');
    const { POST } = siteAgentHandlers(env, limit);
    const response = await POST(post(hello), '1.1.1.1');
    expect(response.status).toBe(429);
    expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(await response.json()).toMatchObject({ scope: 'client' });
  });
});

describe('siteAgentTools', () => {
  it('offers the seven public tools of the site, all read-only', () => {
    const tools = siteAgentTools();
    expect(tools.map((tool) => tool.name)).toEqual([
      'get_profile_summary',
      'get_work_experience',
      'get_education',
      'get_projects',
      'get_skills',
      'search_by_technology',
      'get_case_study',
    ]);
    for (const tool of tools) expect(tool.annotations?.readOnlyHint).toBe(true);
  });
});
