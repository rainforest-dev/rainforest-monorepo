import { describe, expect, it } from 'vitest';

import { READING_TOOL_DEFINITIONS } from './tools';

describe('READING_TOOL_DEFINITIONS', () => {
  it('lists the six read-only tools and refuses to run them', async () => {
    expect(READING_TOOL_DEFINITIONS.map((t) => t.name)).toEqual([
      'get_reading_queue',
      'list_sources',
      'list_topics',
      'list_events',
      'search_kb',
      'read_kb_page',
    ]);
    for (const tool of READING_TOOL_DEFINITIONS)
      expect(tool.annotations?.readOnlyHint, tool.name).toBe(true);
    await expect(
      Promise.resolve().then(() => READING_TOOL_DEFINITIONS[0]?.run({}, {})),
    ).rejects.toThrow(/only forward/);
  });
});
