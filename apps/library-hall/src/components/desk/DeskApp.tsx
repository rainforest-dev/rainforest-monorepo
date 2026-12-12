'use client';

import {
  LibraryBar,
  SectionNav,
  useLibraryLocale,
  useLibraryT,
} from '@rainforest-dev/library-shell';
import { useEffect, useMemo, useState } from 'react';

import {
  DESK_INITIAL,
  deskDataset,
  type DeskState,
  type HallItemsPayload,
  readItemsCache,
  writeItemsCache,
} from '@/lib';
import { HALL_NAMESPACE } from '@/locales';

import { DeskChat } from './DeskChat';
import { Workbench } from './Workbench';

/**
 * The desk: the hall's shelves behind four controls, and an assistant that can answer, search
 * the library or work those controls. It reads the same `/api/items` the hall does, so it needs
 * nothing new from any collection.
 */
export function DeskApp() {
  const locale = useLibraryLocale();
  const t = useLibraryT(HALL_NAMESPACE);
  const [payload, setPayload] = useState<HallItemsPayload | null>(null);
  const [failed, setFailed] = useState(false);
  const [state, setState] = useState<DeskState>(DESK_INITIAL);

  useEffect(() => {
    const cached = readItemsCache();
    if (cached) setPayload(cached);
    const controller = new AbortController();
    fetch('/api/items', { cache: 'no-store', signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json() as Promise<HallItemsPayload>;
      })
      .then((next) => {
        setPayload(next);
        writeItemsCache(next);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  const dataset = useMemo(
    () => (payload ? deskDataset(payload.items, locale) : null),
    [payload, locale],
  );

  return (
    <>
      <LibraryBar
        current="hall"
        sections={
          <SectionNav
            label={t('desk.sections')}
            current="desk"
            items={[
              { id: 'hall', label: t('desk.hall'), href: '/' },
              { id: 'desk', label: t('desk.title'), href: '/desk' },
            ]}
          />
        }
      />
      <main className="mx-auto w-full max-w-[96rem] px-4 py-6 lg:px-6">
        <h1 className="sr-only">{t('desk.title')}</h1>
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
          {failed && !dataset ? (
            <p role="alert" className="text-destructive text-sm">
              {t('desk.failed')}
            </p>
          ) : !dataset ? (
            <p role="status" className="text-muted-foreground text-sm">
              {t('desk.loading')}
            </p>
          ) : (
            <Workbench
              dataset={dataset}
              state={state}
              onChange={(patch) => setState((prev) => ({ ...prev, ...patch }))}
            />
          )}
          <DeskChat />
        </div>
      </main>
    </>
  );
}
