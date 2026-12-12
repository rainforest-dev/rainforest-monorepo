import { rateLimiter } from '@rainforest-dev/page-agent';
import { describe, expect, it } from 'vitest';

import { SITE_AGENT_LIMITS, siteAgentHandlers, siteAgentTools } from './server';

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
const loose = () =>
  rateLimiter({ perClient: 100, total: 100, windowMs: 60_000 });

describe('SITE_AGENT_LIMITS', () => {
  it('keeps the request cap, the one a client cannot step around, close to the question cap', () => {
    const { questions, requests } = SITE_AGENT_LIMITS;
    expect(requests.windowMs).toBe(questions.windowMs);
    expect(requests.perClient).toBeLessThanOrEqual(questions.perClient * 3);
    expect(requests.total).toBeLessThanOrEqual(questions.total * 3);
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
    const question = rateLimiter({ perClient: 1, total: 5, windowMs: 60_000 });
    const { POST } = siteAgentHandlers(env, { question, request: loose() });
    expect((await POST(post({ messages: [] }), '1.1.1.1')).status).toBe(400);
    expect(question('1.1.1.1')).toEqual({ ok: true });
  });

  it('answers 429 with Retry-After once a visitor is past the cap', async () => {
    const question = rateLimiter({ perClient: 1, total: 5, windowMs: 60_000 });
    question('1.1.1.1');
    const { POST } = siteAgentHandlers(env, { question, request: loose() });
    const response = await POST(post(hello), '1.1.1.1');
    expect(response.status).toBe(429);
    expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(await response.json()).toMatchObject({ scope: 'client' });
  });
});

describe('the two caps', () => {
  const afterTool = {
    messages: [
      ...hello.messages,
      { id: 'a1', role: 'assistant', parts: [{ type: 'text', text: '…' }] },
    ],
  };

  it('does not charge a tool round trip as a question', async () => {
    const question = rateLimiter({ perClient: 1, total: 5, windowMs: 60_000 });
    question('1.1.1.1');
    const { POST } = siteAgentHandlers(env, { question, request: loose() });
    // Past the question cap, yet a follow-up post of the same question still goes through.
    expect((await POST(post(afterTool), '1.1.1.1')).status).toBe(200);
  });

  it('still stops a client that only ever sends round trips', async () => {
    const request = rateLimiter({ perClient: 1, total: 5, windowMs: 60_000 });
    request('1.1.1.1');
    const { POST } = siteAgentHandlers(env, {
      question: loose(),
      request,
    });
    expect((await POST(post(afterTool), '1.1.1.1')).status).toBe(429);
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
