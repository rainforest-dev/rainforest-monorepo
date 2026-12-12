import {
  type AgentModels,
  agentModels,
  deskAgentResponse,
  readAgentRequest,
  searchLibrary,
  searchLibraryTool,
} from '@/lib/server';

let chain: AgentModels | undefined;

function models(): AgentModels {
  if (!chain) {
    chain = agentModels(process.env);
    for (const reason of chain.skipped)
      console.warn(`[hall] desk agent skips ${reason}`);
  }
  return chain;
}

/** `GET /api/agent`: which models answer the desk assistant, first to last; none means it is off. */
export function GET() {
  return Response.json(
    { models: models().models.map(({ name }) => name) },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

/**
 * `POST /api/agent`: one reply of the desk assistant. The model runs here with the server's keys;
 * its page tools run in the reader's browser, and `search_library` runs here over the same search
 * `/api/search` already serves.
 */
export async function POST(request: Request) {
  const { models: available } = models();
  if (available.length === 0)
    return Response.json({ error: 'no model is configured' }, { status: 503 });
  const read = await readAgentRequest(request);
  if (!read.ok)
    return Response.json({ error: read.error }, { status: read.status });
  return deskAgentResponse(
    read.messages,
    {
      models: available,
      serverTools: [
        searchLibraryTool((q, filters) =>
          searchLibrary(q, process.env, fetch, undefined, filters),
        ),
      ],
      onFallback: ({ from, to, error }) =>
        console.warn(
          `[hall] desk agent: ${from} failed${to ? `, trying ${to}` : ''}: ${String(error)}`,
        ),
    },
    request.signal,
  );
}
