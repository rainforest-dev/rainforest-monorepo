'use client';

import {
  LibraryBar,
  type RenderShellLink,
  useLibraryLocale,
} from '@rainforest-dev/library-shell';
import { SparklesIcon } from 'lucide-react';
import Link from 'next/link';

import { BASE_PATH } from '@/lib';

import { LibrarySections } from './LibrarySections';

// The router adds the base path itself, so this app's own tab links to `/`; every other
// collection is another app and gets a full page load.
const renderLink: RenderShellLink = (
  { children, href, ...props },
  collection,
) =>
  collection.id === 'books' ? (
    <Link
      href={href.slice(BASE_PATH.length) || '/'}
      prefetch={false}
      {...props}
    >
      {children}
    </Link>
  ) : (
    <a href={href} {...props}>
      {children}
    </a>
  );

/**
 * The library's shared top bar with the catalogue's own controls; on the list, its views and
 * book search sit in the row under it.
 */
export function LibraryHeader({ isList }: { isList: boolean }) {
  const locale = useLibraryLocale();
  return (
    <LibraryBar
      current="books"
      renderLink={renderLink}
      sections={isList && <LibrarySections />}
    >
      <Link
        href="/assistant"
        prefetch={false}
        className="text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:outline-ring hidden h-9 items-center gap-1.5 rounded-md px-2.5 text-sm focus-visible:outline-2 sm:inline-flex"
      >
        <SparklesIcon aria-hidden className="size-4" />
        {locale === 'zh' ? '助理' : 'Assistant'}
      </Link>
    </LibraryBar>
  );
}
