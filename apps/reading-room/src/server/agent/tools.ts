import type { EventsResponse } from '@rainforest-dev/library-contract';
import {
  defineTool,
  type McpTool,
  ToolInputError,
} from '@rainforest-dev/mcp-kit';
import { z } from 'zod';

import {
  articleCoverHref,
  type ReadingQueue,
  type Source,
  type Topic,
} from '@/lib';
import { searchKb } from '@/lib/kb';
import { loadEvents } from '@/server/events';
import { getKbIndex, type KbIndex } from '@/server/kb';
import { readReadingQueue } from '@/server/readingQueueFile';
import { readSources, readTopics } from '@/server/registry';

/** The longest stretch of a knowledge-base page that `read_kb_page` hands back. */
export const KB_TEXT_MAX = 8000;

/** Where the reading room's tools read from: the vault's files and the event feeds. */
export interface ReadingDeps {
  queue: () => ReadingQueue | null;
  sources: () => Source[];
  topics: () => Topic[];
  events: () => Promise<EventsResponse>;
  kb: () => KbIndex;
}

export const liveReadingDeps = (): ReadingDeps => ({
  queue: readReadingQueue,
  sources: readSources,
  topics: readTopics,
  events: () => loadEvents(),
  kb: () => getKbIndex(),
});

const READ = { readOnlyHint: true, openWorldHint: false } as const;

const clip = (text: string, max: number) =>
  text.length <= max ? text : `${text.slice(0, max - 1)}…`;

/**
 * The reading room as read-only MCP tools: the reading queue, the source and topic registries,
 * the exhibitions and markets, and the knowledge base (wiki pages and Readwise highlights).
 * Nothing here writes to the vault.
 */
export function readingTools(deps: ReadingDeps): McpTool[] {
  return [
    defineTool({
      name: 'get_reading_queue',
      title: 'Read the reading queue',
      description:
        'The unread Reader documents on the rack, ranked: tier 1 is read first. Each item says why it matters now ' +
        '(why), whether it goes stale (decay), its tags, reading minutes and save age. ' +
        'cover is a picture this site serves; readerUrl opens it in Reader. ' +
        'stale lists the documents set aside, each with its reason.',
      input: {
        tier: z.number().int().min(1).max(9).optional(),
        limit: z.number().int().min(1).max(200).default(50),
      },
      annotations: READ,
      run: ({ tier, limit }) => {
        const queue = deps.queue();
        if (!queue)
          return { generated: null, counts: null, queue: [], stale: [] };
        const items = queue.queue
          .filter((item) => tier === undefined || item.tier === tier)
          .sort((a, b) => a.tier - b.tier || a.rank - b.rank)
          .slice(0, limit)
          .map(({ imageUrl, sort, ...item }) => ({
            ...item,
            readingMinutes: sort.readingMinutes,
            savedDaysAgo: sort.savedDaysAgo,
            progress: sort.progress,
            ...(imageUrl ? { cover: articleCoverHref(item.id) } : {}),
          }));
        return {
          generated: queue.generated,
          counts: queue.counts,
          queue: items,
          stale: queue.stale,
        };
      },
    }),
    defineTool({
      name: 'list_sources',
      title: 'List feed sources',
      description:
        'The RSS source registry: each source with its feed url, site, tags, category and status ' +
        '(active, proposed, no-rss, retired). Filter by status.',
      input: {
        status: z.enum(['active', 'proposed', 'no-rss', 'retired']).optional(),
      },
      annotations: READ,
      run: ({ status }) =>
        deps.sources().filter((s) => !status || s.status === status),
    }),
    defineTool({
      name: 'list_topics',
      title: 'List topics',
      description:
        'The topic registry: what the reader follows, each with tags, a description and status ' +
        '(active, proposed, declined). Filter by status.',
      input: {
        status: z.enum(['active', 'proposed', 'declined']).optional(),
      },
      annotations: READ,
      run: ({ status }) =>
        deps.topics().filter((t) => !status || t.status === status),
    }),
    defineTool({
      name: 'list_events',
      title: 'List exhibitions and markets',
      description:
        'Current and coming exhibitions and markets in Taiwan, from the Ministry of Culture and Taipei feeds: ' +
        'title, kind, start and end days (YYYY-MM-DD), cities, topics, place and link. failed names a feed that could not be read.',
      input: {},
      annotations: { ...READ, openWorldHint: true },
      run: () => deps.events(),
    }),
    defineTool({
      name: 'search_kb',
      title: 'Search the knowledge base',
      description:
        'Searches the knowledge base: wiki pages and Readwise documents with their highlights. ' +
        'Returns the best matches with a snippet; open one with read_kb_page by its id.',
      input: {
        query: z.string().trim().min(1).max(200),
        limit: z.number().int().min(1).max(50).default(20),
      },
      annotations: READ,
      run: ({ query, limit }) =>
        searchKb(deps.kb().entries, query, limit).map(({ doc, snippet }) => ({
          ...doc,
          snippet,
        })),
    }),
    defineTool({
      name: 'read_kb_page',
      title: 'Read a knowledge-base page',
      description:
        `Reads one knowledge-base page by its id from search_kb: its details, the plain text (at most ${KB_TEXT_MAX} characters) ` +
        'and the knowledge-base pages it links to and from. href opens it on this site.',
      input: { id: z.string().min(1).max(500) },
      annotations: READ,
      run: ({ id }) => {
        const kb = deps.kb();
        const entry = kb.entries.find((e) => e.doc.id === id);
        if (!entry) throw new ToolInputError(`no knowledge-base page ${id}`);
        return {
          ...entry.doc,
          text: clip(entry.text, KB_TEXT_MAX),
          truncated: entry.text.length > KB_TEXT_MAX,
          links: kb
            .outbound(id)
            .flatMap((link) =>
              link.kind === 'kb'
                ? [{ id: link.doc.id, title: link.doc.title }]
                : [],
            ),
          backlinks: kb
            .backlinks(id)
            .map(({ id: from, title }) => ({ id: from, title })),
        };
      },
    }),
  ];
}
