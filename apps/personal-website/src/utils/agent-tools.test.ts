import { describe, expect, it } from 'vitest';

import { PROFILE_TOOLS } from '@/mcp/catalog';

import { agentTools, agentToolSummaries } from './agent-tools';

const UI_TOOLS = ['set_theme', 'set_language', 'filter_portfolio', 'open_page'];

describe('agentTools', () => {
  const tools = agentTools({ records: [] });

  it('lists the profile tools, then the site controls, once each', () => {
    const names = tools.map((tool) => tool.name);
    expect(names).toEqual([
      ...PROFILE_TOOLS.map((tool) => tool.name),
      'get_page',
      'set_theme',
      'set_language',
      'filter_portfolio',
      'search_site',
      'open_page',
    ]);
    expect(new Set(names).size).toBe(names.length);
  });

  it('marks every tool read-only or a UI toggle, and none consequential', () => {
    for (const tool of tools) {
      expect(tool.annotations, tool.name).toEqual({
        readOnlyHint: !UI_TOOLS.includes(tool.name),
        consequentialHint: false,
      });
    }
  });

  it('gives every tool a JSON Schema object input', () => {
    for (const tool of tools) {
      expect(tool.inputSchema, tool.name).toMatchObject({ type: 'object' });
    }
  });
});

describe('agentToolSummaries', () => {
  it('describes the same list /lab/agent shows, with each kind', () => {
    const summaries = agentToolSummaries();
    expect(summaries.map((s) => s.name)).toEqual(
      agentTools({ records: [] }).map((t) => t.name),
    );
    expect(summaries.filter((s) => s.kind === 'ui').map((s) => s.name)).toEqual(
      UI_TOOLS,
    );
    expect(
      summaries.filter((s) => s.kind === 'read').map((s) => s.name),
    ).toEqual([
      ...PROFILE_TOOLS.map((tool) => tool.name),
      'get_page',
      'search_site',
    ]);
  });
});
