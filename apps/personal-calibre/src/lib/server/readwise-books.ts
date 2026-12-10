import path from 'node:path';

import { and, eq } from 'drizzle-orm';

import { books, data, db } from '@/db';

import { createBookDeliveryEvent } from './delivery';
import { readWithRetry, resolveFilePath } from './files';

/** Delivery platform key the Send EPUB action logs under. */
export const READWISE_BOOKS_PLATFORM = 'readwise-books';

const API = 'https://readwise.io/books/api/v1';

/** A failure the route can answer with as is: `status` is the HTTP status to return. */
export class ReadwiseBooksError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ReadwiseBooksError';
  }
}

interface ItemResult {
  status: string;
  error?: unknown;
}

interface CreateResult extends ItemResult {
  upload: { id: number } | null;
  upload_url: string | null;
  upload_headers: Record<string, string> | null;
}

function itemError(result: ItemResult | undefined, step: string): never {
  const detail =
    typeof result?.error === 'string'
      ? result.error
      : result?.error
        ? JSON.stringify(result.error)
        : 'no result';
  throw new ReadwiseBooksError(`Readwise ${step} failed: ${detail}`, 502);
}

async function call<T>(
  fetchImpl: typeof fetch,
  token: string,
  route: string,
  body: unknown,
): Promise<T> {
  const res = await fetchImpl(`${API}${route}`, {
    method: 'POST',
    headers: {
      Authorization: `Token ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (res.status === 401 || res.status === 403) {
    throw new ReadwiseBooksError('Readwise rejected READWISE_TOKEN', 502);
  }
  if (res.status === 429) {
    const wait = res.headers.get('retry-after');
    throw new ReadwiseBooksError(
      `Readwise allows 10 uploads an hour; try again${wait ? ` in ${wait} s` : ' later'}`,
      429,
    );
  }
  if (!res.ok) {
    throw new ReadwiseBooksError(
      `Readwise ${route} answered ${res.status}`,
      502,
    );
  }
  return (await res.json()) as T;
}

/** Readwise wants 1-255 characters ending in `.epub`, with no folders. */
export function readwiseFileName(name: string): string {
  const base = path.basename(name).replace(/[\\/]/g, '').trim() || 'book';
  return `${base.slice(0, 250)}.epub`;
}

/**
 * Uploads one EPUB to Readwise Books in its three steps: ask for an upload URL, PUT the bytes
 * there, then complete it. The book lands on the Want to Read shelf. Returns the upload id.
 */
export async function uploadEpubToReadwise({
  token,
  fileName,
  bytes,
  fetchImpl = fetch,
}: {
  token: string;
  fileName: string;
  bytes: Uint8Array;
  fetchImpl?: typeof fetch;
}): Promise<number> {
  const created = await call<{ results: CreateResult[] }>(
    fetchImpl,
    token,
    '/uploads',
    { items: [{ file_name: fileName, size: bytes.byteLength }] },
  );
  const result = created.results[0];
  if (
    result?.status !== 'created' ||
    !result.upload ||
    !result.upload_url ||
    !result.upload_headers
  ) {
    itemError(result, 'upload');
  }

  // fetch sets Content-Length from the body itself and may refuse one given by hand.
  const headers = Object.fromEntries(
    Object.entries(result.upload_headers).filter(
      ([name]) => name.toLowerCase() !== 'content-length',
    ),
  );
  const put = await fetchImpl(result.upload_url, {
    method: 'PUT',
    headers,
    body: bytes as Uint8Array<ArrayBuffer>,
  });
  if (!put.ok) {
    throw new ReadwiseBooksError(
      `Readwise file upload answered ${put.status}`,
      502,
    );
  }

  const completed = await call<{ results: ItemResult[] }>(
    fetchImpl,
    token,
    '/uploads/complete',
    { items: [{ id: result.upload.id }] },
  );
  const done = completed.results[0];
  if (done?.status !== 'processing' && done?.status !== 'existing') {
    itemError(done, 'complete');
  }
  return result.upload.id;
}

/** Sends a book's EPUB to Readwise Books and logs it as a delivery. */
export async function sendBookToReadwiseBooks(
  bookId: number,
  env: Record<string, string | undefined> = process.env,
): Promise<{ uploadId: number }> {
  const token = env['READWISE_TOKEN']?.trim();
  if (!token) {
    throw new ReadwiseBooksError('READWISE_TOKEN is not set', 503);
  }
  const libraryPath = env['CALIBRE_LIBRARY_PATH'];
  if (!libraryPath) {
    throw new ReadwiseBooksError('CALIBRE_LIBRARY_PATH is not set', 500);
  }

  const [book, file] = await Promise.all([
    db
      .select({ path: books.path })
      .from(books)
      .where(eq(books.id, bookId))
      .get(),
    db
      .select({ name: data.name })
      .from(data)
      .where(and(eq(data.book, bookId), eq(data.format, 'EPUB')))
      .get(),
  ]);
  if (!book) throw new ReadwiseBooksError('Book not found', 404);
  if (!file?.name) throw new ReadwiseBooksError('This book has no EPUB', 422);

  const bytes = await readWithRetry(
    resolveFilePath(libraryPath, book.path, file.name, 'EPUB'),
  );
  const uploadId = await uploadEpubToReadwise({
    token,
    fileName: readwiseFileName(file.name),
    bytes,
  });

  await createBookDeliveryEvent(bookId, {
    platformKey: READWISE_BOOKS_PLATFORM,
    note: `Readwise upload ${uploadId}`,
  });
  return { uploadId };
}
