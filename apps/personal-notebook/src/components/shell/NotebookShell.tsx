'use client';

import { getCollection } from '@rainforest-dev/library-contract';
import {
  LibraryBar,
  type RenderShellLink,
  ShellLayout,
  useLibraryLocale,
} from '@rainforest-dev/library-shell';
import { SparklesIcon } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, Suspense } from 'react';

import { useIsDesktop } from '@/hooks';
import { BASE_PATH } from '@/lib';

import { NotebookSections } from './NotebookSections';

// The router adds the base path itself, so this app's own tab links to `/`; every other
// collection is another app and gets a full page load.
const renderLink: RenderShellLink = (
  { children, href, ...props },
  collection,
) =>
  collection.id === 'notebooks' ? (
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

const NOTEBOOKS = getCollection('notebooks');

export function NotebookShell({ children }: { children: ReactNode }) {
  const isDesktop = useIsDesktop();
  const locale = useLibraryLocale();
  return (
    <ShellLayout
      mode="page"
      isDesktop={isDesktop}
      header={
        <LibraryBar
          current="notebooks"
          renderLink={renderLink}
          sections={
            // It reads the query string, which a prerendered shell does not have.
            <Suspense>
              <NotebookSections
                renderLink={(props) => renderLink(props, NOTEBOOKS)}
              />
            </Suspense>
          }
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
      }
    >
      {children}
    </ShellLayout>
  );
}
