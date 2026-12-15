import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { READING_TOOL_DEFINITIONS } from '@rainforest-dev/reading-tools';
import { describe, expect, it } from 'vitest';

import { GATEWAY_HEADER, LOGIN_HEADER, roomMcpHandler } from './mcp';
import type { RoomSources } from './tools';

const SECRET = 'rack-mcp-test-secret';
const URL_ = 'https://rack.example.test/rack/mcp';

const room: RoomSources = {
  queue: () => null,
  sources: () => [],
  topics: () => [
    { name: 'Lanterns', tags: ['light'], description: '', status: 'active' },
  ],
  events: async () => ({ events: [], fetchedAt: null, failed: [] }),
  kb: () => {
    throw new Error('not in this test');
  },
};

const handler = roomMcpHandler({ RACK_MCP_SECRET: SECRET }, room);

async function connect(headers: Record<string, string>) {
  const client = new Client({ name: 'hall-test', version: '0.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(URL_), {
      requestInit: { headers },
      fetch: (input, init) => handler(new Request(input, init)),
    }),
  );
  return client;
}

describe('rack MCP', () => {
  it('turns away a request without the gateway secret and a login', async () => {
    const list = (headers: Record<string, string>) =>
      handler(
        new Request(URL_, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
            ...headers,
          },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
        }),
      );
    expect((await list({})).status).toBe(401);
    expect((await list({ [GATEWAY_HEADER]: SECRET })).status).toBe(401);
    expect(
      (await list({ [GATEWAY_HEADER]: 'wrong', [LOGIN_HEADER]: 'reader' }))
        .status,
    ).toBe(401);
  });

  it('serves the six reading tools the hall forwards', async () => {
    const client = await connect({
      [GATEWAY_HEADER]: SECRET,
      [LOGIN_HEADER]: 'reader',
    });
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(
      READING_TOOL_DEFINITIONS.map((t) => t.name),
    );
    const result = await client.callTool({
      name: 'list_topics',
      arguments: {},
    });
    expect(result.isError).toBeFalsy();
    expect(JSON.stringify(result.content)).toContain('Lanterns');
  });
});
