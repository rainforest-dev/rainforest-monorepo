import {
  type AgentModels,
  agentModels,
  pageAgentResponse,
  readAgentRequest,
} from '@rainforest-dev/page-agent';
import type { APIRoute } from 'astro';

import { rateLimit, siteAgentPrompt, siteServerTools } from '@/agent';

export const prerender = false;

const MODELS_PREFIX = 'SITE_AGENT';
const limiter = rateLimit(60, 10 * 60 * 1000);
let chain: AgentModels | undefined;

function models(): AgentModels {
  if (!chain) {
    chain = agentModels(process.env, MODELS_PREFIX);
    for (const reason of chain.skipped)
      console.warn(`[site] assistant skips ${reason}`);
  }
  return chain;
}

export const GET: APIRoute = () =>
  Response.json(
    { models: models().models.map(({ name }) => name) },
    { headers: { 'Cache-Control': 'no-store' } },
  );

export const POST: APIRoute = async ({ request, clientAddress, url }) => {
  const { models: available } = models();
  if (available.length === 0)
    return Response.json({ error: 'no model is configured' }, { status: 503 });
  if (!limiter.take(clientAddress))
    return Response.json(
      { error: 'too many requests' },
      { status: 429, headers: { 'Retry-After': '600' } },
    );
  const read = await readAgentRequest(request, {
    maxBody: 128 * 1024,
    maxMessages: 30,
  });
  if (!read.ok)
    return Response.json({ error: read.error }, { status: read.status });
  const lang = url.searchParams.get('lang') === 'zh' ? 'zh' : 'en';
  return pageAgentResponse(
    read.messages,
    {
      instructions: siteAgentPrompt(lang),
      models: available,
      serverTools: siteServerTools(),
      views: true,
      maxOutputTokens: 4000,
      onFallback: ({ from, to, error }) =>
        console.warn(
          `[site] assistant: ${from} failed${to ? `, trying ${to}` : ''}: ${String(error)}`,
        ),
    },
    request.signal,
  );
};
