import { defineTool, type McpTool } from '@rainforest-dev/mcp-kit';
import { z } from 'zod';

/** The longest stretch of a knowledge-base page that `read_kb_page` hands back. */
export const KB_TEXT_MAX = 8000;

export const SOURCE_STATUSES = [
  'active',
  'proposed',
  'no-rss',
  'retired',
] as const;
export const TOPIC_STATUSES = ['active', 'proposed', 'declined'] as const;

/**
 * What the reading room's tools read, as the room hands it over: already shaped for an agent,
 * private pages already left out. The tools only add the input schemas and the descriptions.
 */
export interface ReadingToolDeps {
  /** The queue in tier and rank order, at most `limit` items, of one tier when given. */
  readingQueue: (filter: { tier?: number; limit: number }) => unknown;
  sources: (status?: (typeof SOURCE_STATUSES)[number]) => unknown;
  topics: (status?: (typeof TOPIC_STATUSES)[number]) => unknown;
  events: () => unknown;
  searchKb: (query: string, limit: number) => unknown;
  /** One page with its text (at most `KB_TEXT_MAX` characters) and links; throws when absent. */
  readKbPage: (id: string) => unknown;
}

const READ = { readOnlyHint: true, openWorldHint: false } as const;

/**
 * The reading room as read-only MCP tools: the reading queue, the source and topic registries,
 * the exhibitions and markets, and the knowledge base (wiki pages and Readwise highlights).
 * Nothing here writes to the vault.
 */
export function readingTools(deps: ReadingToolDeps): McpTool[] {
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
      run: ({ tier, limit }) =>
        deps.readingQueue({ ...(tier !== undefined && { tier }), limit }),
    }),
    defineTool({
      name: 'list_sources',
      title: 'List feed sources',
      description:
        'The RSS source registry: each source with its feed url, site, tags, category and status ' +
        '(active, proposed, no-rss, retired). Filter by status.',
      input: { status: z.enum(SOURCE_STATUSES).optional() },
      annotations: READ,
      run: ({ status }) => deps.sources(status),
    }),
    defineTool({
      name: 'list_topics',
      title: 'List topics',
      description:
        'The topic registry: what the reader follows, each with tags, a description and status ' +
        '(active, proposed, declined). Filter by status.',
      input: { status: z.enum(TOPIC_STATUSES).optional() },
      annotations: READ,
      run: ({ status }) => deps.topics(status),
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
      run: ({ query, limit }) => deps.searchKb(query, limit),
    }),
    defineTool({
      name: 'read_kb_page',
      title: 'Read a knowledge-base page',
      description:
        `Reads one knowledge-base page by its id from search_kb: its details, the plain text (at most ${KB_TEXT_MAX} characters) ` +
        'and the knowledge-base pages it links to and from. href opens it on this site.',
      input: { id: z.string().min(1).max(500) },
      annotations: READ,
      run: ({ id }) => deps.readKbPage(id),
    }),
  ];
}

const forwardOnly = (): never => {
  throw new Error('reading tools here only forward; run them in reading-room');
};

/** The definitions alone, for a server that forwards the calls with `forwardTools`. */
export const READING_TOOL_DEFINITIONS: readonly McpTool[] = readingTools({
  readingQueue: forwardOnly,
  sources: forwardOnly,
  topics: forwardOnly,
  events: forwardOnly,
  searchKb: forwardOnly,
  readKbPage: forwardOnly,
});
