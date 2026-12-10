import { type NextRequest, NextResponse } from 'next/server';

import { ReadwiseBooksError, sendBookToReadwiseBooks } from '@/lib/server';

/** Uploads the book's EPUB to Readwise Books and logs the delivery. */
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const bookId = Number(id);
  if (!Number.isInteger(bookId)) {
    return NextResponse.json({ error: 'Invalid book id' }, { status: 400 });
  }

  try {
    const result = await sendBookToReadwiseBooks(bookId);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof ReadwiseBooksError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }
    console.error('sendBookToReadwiseBooks failed', error);
    return NextResponse.json(
      { error: 'Failed to send to Readwise Books' },
      { status: 500 },
    );
  }
}
