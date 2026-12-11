'use client';

import {
  createModelPlanner,
  DashboardStudio,
  type Planner,
  rulePlanner,
  STUDIO_LABELS_EN,
  STUDIO_LABELS_ZH,
  type StudioLabels,
} from '@rainforest-dev/dashboard-kit';
import {
  LibraryBar,
  SectionNav,
  useLibraryLocale,
  useLibraryT,
} from '@rainforest-dev/library-shell';
import { useEffect, useMemo, useState } from 'react';

import {
  type HallItemsPayload,
  readItemsCache,
  writeItemsCache,
} from '@/components/app';
import { deskDataset, deskStarterBoard } from '@/lib';
import { HALL_NAMESPACE } from '@/locales';

import { useOnDeviceModel } from './useOnDeviceModel';

/**
 * The desk: the hall's shelves as a board the reader shapes by asking. It reads the same
 * `/api/items` the hall does, so it needs nothing new from any collection.
 */
export function DeskApp() {
  const locale = useLibraryLocale();
  const t = useLibraryT(HALL_NAMESPACE);
  const [payload, setPayload] = useState<HallItemsPayload | null>(null);
  const [failed, setFailed] = useState(false);
  const model = useOnDeviceModel(locale);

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

  const datasets = useMemo(
    () => (payload ? [deskDataset(payload.items, locale)] : []),
    [payload, locale],
  );
  const initialBoard = useMemo(() => deskStarterBoard(locale), [locale]);

  const labels: StudioLabels = useMemo(
    () => ({
      ...(locale === 'zh' ? STUDIO_LABELS_ZH : STUDIO_LABELS_EN),
      suggestions: t('desk.suggestions', { returnObjects: true }) as string[],
    }),
    [locale, t],
  );

  const planner: Planner = useMemo(
    () =>
      model.complete
        ? createModelPlanner(model.complete, rulePlanner)
        : rulePlanner,
    [model.complete],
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
        {failed && !payload ? (
          <p role="alert" className="text-destructive text-sm">
            {t('desk.failed')}
          </p>
        ) : !payload ? (
          <p role="status" className="text-muted-foreground text-sm">
            {t('desk.loading')}
          </p>
        ) : (
          <DashboardStudio
            key={locale}
            initialBoard={initialBoard}
            datasets={datasets}
            planner={planner}
            labels={labels}
            locale={locale === 'zh' ? 'zh-TW' : 'en'}
            storageKey={`library-desk:board:${locale}`}
            plannerControls={model.control(labels)}
          />
        )}
      </main>
    </>
  );
}
