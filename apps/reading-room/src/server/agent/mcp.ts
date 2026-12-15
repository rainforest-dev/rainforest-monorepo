import {
  createMcpFetchHandler,
  gatewayAuth,
  registerTools,
} from '@rainforest-dev/mcp-kit';

import { liveRoom, type RoomSources, roomTools } from './tools';

export const GATEWAY_HEADER = 'x-rack-gateway';
export const LOGIN_HEADER = 'x-forwarded-login';
export const SECRET_ENV = 'RACK_MCP_SECRET';
export const MCP_SERVER = { name: 'reading-room-mcp', version: '0.1.0' };

/**
 * `POST /rack/mcp`: the room's read-only tools, for the library MCP on the hall to forward.
 * Only a request carrying the gateway secret and a login is served; unset, it is off.
 */
export function roomMcpHandler(
  env: Record<string, string | undefined>,
  room: RoomSources = liveRoom(),
): (request: Request) => Promise<Response> {
  const tools = roomTools(room);
  return createMcpFetchHandler(
    MCP_SERVER,
    (server) =>
      registerTools(server, tools, {
        onCall: ({ tool, user, ok, ms, error }) => {
          if (!ok)
            console.warn(
              `[rack] mcp ${tool} by ${user ?? '?'} failed after ${Math.round(ms)} ms: ${String(error)}`,
            );
        },
      }),
    {
      auth: gatewayAuth({
        header: GATEWAY_HEADER,
        secret: env[SECRET_ENV],
        userHeader: LOGIN_HEADER,
      }),
    },
  );
}
