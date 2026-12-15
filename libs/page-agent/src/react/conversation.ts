import type { UIMessage } from 'ai';

/**
 * Where a chat keeps its conversation between pages. The library's collections are separate
 * apps on one origin, so a full page load from the books to the notebooks would otherwise start
 * the assistant over; a store lets the next page pick the conversation up.
 */
export interface ConversationStore {
  load(): Promise<UIMessage[] | null>;
  save(messages: readonly UIMessage[]): Promise<void>;
  clear(): Promise<void>;
}

const STORE = 'conversations';

function open(database: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(
  database: string,
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open(database);
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

/**
 * A conversation kept in this origin's IndexedDB under `key`. Where the browser has no
 * IndexedDB, or refuses it (a private window), it keeps nothing and loads nothing.
 */
export function indexedDbConversation(
  key: string,
  database = 'page-agent',
): ConversationStore {
  const usable = () => typeof indexedDB !== 'undefined';
  return {
    async load() {
      if (!usable()) return null;
      try {
        const value = await run<unknown>(database, 'readonly', (store) =>
          store.get(key),
        );
        return Array.isArray(value) ? (value as UIMessage[]) : null;
      } catch {
        return null;
      }
    },
    async save(messages) {
      if (!usable()) return;
      try {
        // A structured clone of plain data: drop anything that is not (a stray function).
        const plain = JSON.parse(JSON.stringify(messages)) as unknown;
        await run(database, 'readwrite', (store) => store.put(plain, key));
      } catch {
        // Nothing kept: the next page starts over, as it would without a store.
      }
    },
    async clear() {
      if (!usable()) return;
      try {
        await run(database, 'readwrite', (store) => store.delete(key));
      } catch {
        // Already gone, or never there.
      }
    },
  };
}

/** A store in memory only: for tests, and pages that want the behaviour without keeping it. */
export function memoryConversation(
  initial: UIMessage[] | null = null,
): ConversationStore & { saved: readonly UIMessage[] | null } {
  const store = {
    saved: initial as readonly UIMessage[] | null,
    load: async () => (store.saved ? [...store.saved] : null),
    save: async (messages: readonly UIMessage[]) => {
      store.saved = [...messages];
    },
    clear: async () => {
      store.saved = null;
    },
  };
  return store;
}
