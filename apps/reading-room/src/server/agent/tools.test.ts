import { readFileSync, rmSync } from 'node:fs';

import type { McpTool } from '@rainforest-dev/mcp-kit';
import { KB_TEXT_MAX } from '@rainforest-dev/reading-tools';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { parseReadingQueue, type ReadingQueue } from '@/lib';
import { buildKbIndex, type KbIndex } from '@/server/kb';
import { type FixtureVault, writeFixtureVault } from '@/server/kb/kb.fixtures';

import { type RoomSources, roomTools } from './tools';

const QUEUE = parseReadingQueue(
  readFileSync(
    new URL('../../lib/fixtures/reading-queue.sample.json', import.meta.url),
    'utf-8',
  ),
);

let vault: FixtureVault;
let kb: KbIndex;

beforeAll(() => {
  vault = writeFixtureVault();
  kb = buildKbIndex(vault.config);
});
afterAll(() => rmSync(vault.root, { recursive: true, force: true }));

const deps = (over: Partial<RoomSources> = {}): RoomSources => ({
  queue: () => QUEUE,
  sources: () => [
    {
      name: 'Lantern Weekly',
      url: 'https://lantern.example/feed.xml',
      siteUrl: 'https://lantern.example',
      tags: ['light'],
      status: 'active',
      category: 'design',
    },
    {
      name: 'Old Paper',
      url: 'https://paper.example/rss',
      siteUrl: 'https://paper.example',
      tags: [],
      status: 'retired',
      category: 'news',
    },
  ],
  topics: () => [
    { name: 'Lanterns', tags: ['light'], description: '', status: 'active' },
  ],
  events: async () => ({ events: [], fetchedAt: null, failed: [] }),
  kb: () => kb,
  ...over,
});

function run(name: string, input: Record<string, unknown> = {}, d = deps()) {
  const tool = roomTools(d).find((t) => t.name === name) as McpTool;
  return tool.run(z.object(tool.input).parse(input), {});
}

describe('readingTools', () => {
  it('marks every tool read-only', () => {
    for (const tool of roomTools(deps()))
      expect(tool.annotations?.readOnlyHint, tool.name).toBe(true);
  });

  it('reads the queue in tier and rank order, with covers served by the site', () => {
    const result = run('get_reading_queue') as {
      queue: (ReadingQueue['queue'][number] & { cover?: string })[];
    };
    const order = result.queue.map((i) => [i.tier, i.rank]);
    expect(order).toEqual([...order].sort(([a, b], [c, d]) => a - c || b - d));
    for (const item of result.queue) {
      expect(item).not.toHaveProperty('imageUrl');
      if (item.cover)
        expect(item.cover).toMatch(/^\/rack\/api\/articles\/cover\//);
    }
  });

  it('keeps one tier and a limit', () => {
    const tier = QUEUE.queue[0].tier;
    const result = run('get_reading_queue', { tier, limit: 1 }) as {
      queue: { tier: number }[];
    };
    expect(result.queue).toHaveLength(1);
    expect(result.queue[0].tier).toBe(tier);
  });

  it('answers an empty queue before the skill has run', () => {
    expect(
      run('get_reading_queue', {}, deps({ queue: () => null })),
    ).toMatchObject({ queue: [], stale: [] });
  });

  it('filters sources by status', () => {
    expect(run('list_sources', { status: 'active' })).toEqual([
      expect.objectContaining({ name: 'Lantern Weekly' }),
    ]);
  });

  it('searches the knowledge base and opens a page with its links, never a private one', () => {
    const hits = run('search_kb', { query: 'lanterns' }) as { id: string }[];
    expect(hits.length).toBeGreaterThan(0);
    const page = run('read_kb_page', { id: 'wiki:tech-lanterns' }) as {
      text: string;
      links: { id: string }[];
    };
    expect(page.text.length).toBeLessThanOrEqual(KB_TEXT_MAX);
    expect(page.links.map((l) => l.id)).toContain('wiki:domain-light');
    expect(JSON.stringify(page)).not.toMatch(
      /diary-2026|secret-plans|quietwhisker/,
    );
  });

  it('refuses a page it does not have', () => {
    expect(() => run('read_kb_page', { id: 'wiki:no-such-page' })).toThrow(
      /no knowledge-base page/,
    );
  });
});
