import { ToolInputError } from '@rainforest-dev/mcp-kit';
import {
  KB_TEXT_MAX,
  type ReadingToolDeps,
  readingTools,
} from '@rainforest-dev/reading-tools';

import { articleCoverHref } from '@/lib';
import { searchKb } from '@/lib/kb';
import { loadEvents } from '@/server/events';
import { getKbIndex, type KbIndex } from '@/server/kb';
import { readReadingQueue } from '@/server/readingQueueFile';
import { readSources, readTopics } from '@/server/registry';

const clip = (text: string, max: number) =>
  text.length <= max ? text : `${text.slice(0, max - 1)}…`;

/** Where the room's data comes from: the vault's files, the event feeds, the knowledge base. */
export interface RoomSources {
  queue: typeof readReadingQueue;
  sources: typeof readSources;
  topics: typeof readTopics;
  events: () => ReturnType<typeof loadEvents>;
  kb: () => KbIndex;
}

export const liveRoom = (): RoomSources => ({
  queue: readReadingQueue,
  sources: readSources,
  topics: readTopics,
  events: () => loadEvents(),
  kb: () => getKbIndex(),
});

/** The room's data shaped for an agent: covers served here, private pages already left out. */
export function roomToolDeps(room: RoomSources): ReadingToolDeps {
  return {
    readingQueue: ({ tier, limit }) => {
      const queue = room.queue();
      if (!queue)
        return { generated: null, counts: null, queue: [], stale: [] };
      return {
        generated: queue.generated,
        counts: queue.counts,
        queue: queue.queue
          .filter((item) => tier === undefined || item.tier === tier)
          .sort((a, b) => a.tier - b.tier || a.rank - b.rank)
          .slice(0, limit)
          .map(({ imageUrl, sort, ...item }) => ({
            ...item,
            readingMinutes: sort.readingMinutes,
            savedDaysAgo: sort.savedDaysAgo,
            progress: sort.progress,
            ...(imageUrl ? { cover: articleCoverHref(item.id) } : {}),
          })),
        stale: queue.stale,
      };
    },
    sources: (status) =>
      room.sources().filter((s) => !status || s.status === status),
    topics: (status) =>
      room.topics().filter((t) => !status || t.status === status),
    events: () => room.events(),
    searchKb: (query, limit) =>
      searchKb(room.kb().entries, query, limit).map(({ doc, snippet }) => ({
        ...doc,
        snippet,
      })),
    readKbPage: (id) => {
      const kb = room.kb();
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
  };
}

/** The room's six read-only tools, run here over the live vault. */
export const roomTools = (room: RoomSources = liveRoom()) =>
  readingTools(roomToolDeps(room));
