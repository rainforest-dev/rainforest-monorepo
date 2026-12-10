import { describe, expect, it } from 'vitest';

import {
  ReadwiseBooksError,
  readwiseFileName,
  sendBookToReadwiseBooks,
  uploadEpubToReadwise,
} from './readwise-books';

interface Call {
  url: string;
  init: RequestInit;
}

function fakeFetch(responses: Response[]) {
  const calls: Call[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const next = responses.shift();
    if (!next) throw new Error('unexpected fetch');
    return next;
  }) as typeof fetch;
  return { calls, impl };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const created = {
  results: [
    {
      status: 'created',
      upload: { id: 9312 },
      upload_url: 'https://readwise-assets.s3.amazonaws.com/u/9312',
      upload_headers: {
        'Content-Type': 'application/epub+zip',
        'Content-Length': '3',
      },
      error: null,
    },
  ],
};

describe('uploadEpubToReadwise', () => {
  it('asks for an upload URL, PUTs the bytes, then completes the upload', async () => {
    const { calls, impl } = fakeFetch([
      json(created, 201),
      new Response(null, { status: 200 }),
      json({ results: [{ status: 'processing', upload: { id: 9312 } }] }),
    ]);

    const id = await uploadEpubToReadwise({
      token: 'tok',
      fileName: 'Book.epub',
      bytes: new Uint8Array([1, 2, 3]),
      fetchImpl: impl,
    });

    expect(id).toBe(9312);
    expect(calls.map((c) => `${c.init.method} ${c.url}`)).toEqual([
      'POST https://readwise.io/books/api/v1/uploads',
      'PUT https://readwise-assets.s3.amazonaws.com/u/9312',
      'POST https://readwise.io/books/api/v1/uploads/complete',
    ]);
    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      items: [{ file_name: 'Book.epub', size: 3 }],
    });
    expect(calls[0].init.headers).toMatchObject({ Authorization: 'Token tok' });
    // The token never goes to the storage host, and fetch sets the length itself.
    expect(calls[1].init.headers).toEqual({
      'Content-Type': 'application/epub+zip',
    });
    expect(JSON.parse(String(calls[2].init.body))).toEqual({
      items: [{ id: 9312 }],
    });
  });

  it('accepts an upload that was already completed', async () => {
    const { impl } = fakeFetch([
      json(created, 201),
      new Response(null, { status: 200 }),
      json({ results: [{ status: 'existing' }] }),
    ]);
    await expect(
      uploadEpubToReadwise({
        token: 'tok',
        fileName: 'Book.epub',
        bytes: new Uint8Array([1, 2, 3]),
        fetchImpl: impl,
      }),
    ).resolves.toBe(9312);
  });

  it('reports the item error when Readwise refuses the file', async () => {
    const { impl } = fakeFetch([
      json({
        results: [{ status: 'error', error: 'file_name must end in .epub' }],
      }),
    ]);
    await expect(
      uploadEpubToReadwise({
        token: 'tok',
        fileName: 'x',
        bytes: new Uint8Array([1]),
        fetchImpl: impl,
      }),
    ).rejects.toThrow(/must end in \.epub/);
  });

  it('turns the hourly limit into a 429 with the wait', async () => {
    const { impl } = fakeFetch([
      new Response('{}', { status: 429, headers: { 'retry-after': '120' } }),
    ]);
    const error = await uploadEpubToReadwise({
      token: 'tok',
      fileName: 'Book.epub',
      bytes: new Uint8Array([1]),
      fetchImpl: impl,
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ReadwiseBooksError);
    expect((error as ReadwiseBooksError).status).toBe(429);
    expect((error as Error).message).toMatch(/120 s/);
  });

  it('fails when the storage PUT fails, before completing', async () => {
    const { calls, impl } = fakeFetch([
      json(created, 201),
      new Response(null, { status: 403 }),
    ]);
    await expect(
      uploadEpubToReadwise({
        token: 'tok',
        fileName: 'Book.epub',
        bytes: new Uint8Array([1, 2, 3]),
        fetchImpl: impl,
      }),
    ).rejects.toThrow(/file upload answered 403/);
    expect(calls).toHaveLength(2);
  });
});

describe('readwiseFileName', () => {
  it('keeps the name, drops folders and adds .epub', () => {
    expect(readwiseFileName('Dive Into Design Patterns - Shvets')).toBe(
      'Dive Into Design Patterns - Shvets.epub',
    );
    expect(readwiseFileName('../a/b')).toBe('b.epub');
    expect(readwiseFileName('x'.repeat(300))).toHaveLength(255);
  });
});

describe('sendBookToReadwiseBooks', () => {
  it('answers 503 without a token, before touching the library', async () => {
    const error = await sendBookToReadwiseBooks(1, {}).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ReadwiseBooksError);
    expect((error as ReadwiseBooksError).status).toBe(503);
  });
});
