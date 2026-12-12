'use client';

import {
  BoardView,
  type Dataset,
  STUDIO_LABELS_EN,
  STUDIO_LABELS_ZH,
} from '@rainforest-dev/dashboard-kit';
import { useLibraryLocale, useLibraryT } from '@rainforest-dev/library-shell';
import { Button } from '@ui-sdk/react/button';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import { Input, InputClear, InputGroup } from '@ui-sdk/react/input';
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from '@ui-sdk/react/segmented-control';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select';
import { ChevronDownIcon, XIcon } from 'lucide-react';
import { useMemo } from 'react';

import {
  DESK_ALL,
  DESK_GROUPS,
  DESK_LIST_LIMIT,
  DESK_VIEWS,
  deskBoard,
  deskCollections,
  deskRows,
  type DeskState,
  isDeskGroup,
  isDeskView,
} from '@/lib/desk';
import { HALL_NAMESPACE } from '@/locales';

const FIELD = 'flex min-w-0 flex-col gap-1.5';
const LABEL = 'text-muted-foreground text-xs font-medium';
const CONTROL =
  'border-input bg-background focus-visible:outline-ring h-9 w-full rounded-md border px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2';
const POPUP =
  'bg-popover text-popover-foreground border-border max-h-(--available-height) min-w-(--anchor-width) overflow-y-auto rounded-md border p-1 shadow-md';
const OPTION =
  'data-highlighted:bg-accent data-highlighted:text-accent-foreground cursor-default rounded-sm px-2 py-1.5 text-sm outline-none data-selected:font-semibold';

interface Option {
  value: string;
  label: string;
}

function Choice({
  label,
  value,
  items,
  onChange,
}: {
  label: string;
  value: string;
  items: Option[];
  onChange: (value: string) => void;
}) {
  return (
    <Field className={FIELD}>
      <FieldLabel className={LABEL}>{label}</FieldLabel>
      <Select
        items={items}
        value={value}
        onValueChange={(next) => {
          if (typeof next === 'string') onChange(next);
        }}
      >
        <SelectTrigger
          className={`${CONTROL} flex items-center justify-between gap-2`}
        >
          <SelectValue className="truncate" />
          <ChevronDownIcon aria-hidden="true" className="size-4 shrink-0" />
        </SelectTrigger>
        <SelectContent className={POPUP}>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value} className={OPTION}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

export interface WorkbenchProps {
  dataset: Dataset;
  state: DeskState;
  onChange: (patch: Partial<DeskState>) => void;
}

/**
 * The desk's controls and what they leave. Every control is a ui-sdk part with a name of its
 * own, so the page agent finds and changes it the way a person does, through the same callbacks.
 */
export function Workbench({ dataset, state, onChange }: WorkbenchProps) {
  const locale = useLibraryLocale();
  const t = useLibraryT(HALL_NAMESPACE);

  const collections: Option[] = useMemo(
    () => [
      { value: DESK_ALL, label: t('desk.allCollections') },
      ...deskCollections(dataset).map((c) => ({ value: c, label: c })),
    ],
    [dataset, t],
  );
  const groups: Option[] = useMemo(
    () =>
      DESK_GROUPS.map((name) => ({
        value: name,
        label: dataset.fields.find((f) => f.name === name)?.label ?? name,
      })),
    [dataset],
  );
  const rows = useMemo(() => deskRows(dataset, state), [dataset, state]);
  const shown = useMemo(() => ({ ...dataset, rows }), [dataset, rows]);
  const group = groups.find((g) => g.value === state.groupBy)?.label ?? '';
  const board = useMemo(
    () => deskBoard(shown, state.groupBy, t('desk.chartTitle', { group })),
    [shown, state.groupBy, group, t],
  );
  const listed = rows.slice(0, DESK_LIST_LIMIT);
  const hiddenCount = rows.length - listed.length;

  return (
    <section aria-label={t('desk.controls')} className="flex flex-col gap-5">
      <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Choice
          label={t('desk.collection')}
          value={state.collection}
          items={collections}
          onChange={(collection) => onChange({ collection })}
        />
        <Field className={FIELD}>
          <FieldLabel className={LABEL}>{t('desk.search')}</FieldLabel>
          <InputGroup className="relative">
            <Input
              type="search"
              className={`${CONTROL} pr-9 [&::-webkit-search-cancel-button]:hidden`}
              value={state.search}
              onValueChange={(search) => onChange({ search })}
            />
            <InputClear
              aria-label={t('desk.clearSearch')}
              className="text-muted-foreground hover:text-foreground focus-visible:outline-ring absolute right-1.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-sm focus-visible:outline-2"
            >
              <XIcon aria-hidden="true" className="size-4" />
            </InputClear>
          </InputGroup>
        </Field>
        <Choice
          label={t('desk.groupBy')}
          value={state.groupBy}
          items={groups}
          onChange={(groupBy) => {
            if (isDeskGroup(groupBy)) onChange({ groupBy });
          }}
        />
        <Field className={FIELD}>
          <FieldLabel className={LABEL}>{t('desk.view')}</FieldLabel>
          <SegmentedControl
            value={state.view}
            onValueChange={(view) => {
              if (isDeskView(view)) onChange({ view });
            }}
            className="border-input bg-background relative isolate inline-flex h-9 w-fit items-center rounded-md border p-0.5"
          >
            <SegmentedControlIndicator className="bg-primary top-(--segmented-control-indicator-top) left-(--segmented-control-indicator-left) h-(--segmented-control-indicator-height) w-(--segmented-control-indicator-width) not-data-visible:hidden absolute -z-10 rounded-sm transition-[top,left,width,height] duration-200 data-[activation-direction=none]:transition-none motion-reduce:transition-none" />
            {DESK_VIEWS.map((view) => (
              <SegmentedControlItem
                key={view}
                value={view}
                className="data-checked:text-primary-foreground focus-visible:outline-ring h-full cursor-default rounded-sm px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                {t(`desk.${view}`)}
              </SegmentedControlItem>
            ))}
          </SegmentedControl>
        </Field>
      </div>

      <p
        role="status"
        className="text-muted-foreground text-sm"
        data-desk-count
      >
        {t('desk.count', { count: rows.length })}
      </p>

      {rows.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t('desk.empty')}</p>
      ) : state.view === 'chart' ? (
        <BoardView
          board={board}
          datasets={[shown]}
          labels={locale === 'zh' ? STUDIO_LABELS_ZH : STUDIO_LABELS_EN}
          locale={locale === 'zh' ? 'zh-TW' : 'en'}
        />
      ) : (
        <>
          <ul
            className="divide-border border-border divide-y rounded-lg border"
            data-desk-list
          >
            {listed.map((row) => (
              <li
                key={String(row['id'])}
                className="flex items-baseline justify-between gap-4 px-3 py-2 text-sm"
              >
                {row.href ? (
                  <Button
                    render={<a href={row.href} />}
                    className="focus-visible:outline-ring min-w-0 truncate rounded-sm underline-offset-4 hover:underline focus-visible:outline-2"
                  >
                    <span className="sr-only">{t('desk.open')} </span>
                    {String(row['title'])}
                  </Button>
                ) : (
                  <span className="min-w-0 truncate">
                    {String(row['title'])}
                  </span>
                )}
                <span className="text-muted-foreground shrink-0 text-xs">
                  {[row['collection'], row['creator'], row['month']]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </li>
            ))}
          </ul>
          {hiddenCount > 0 && (
            <p className="text-muted-foreground text-sm">
              {t('desk.more', { count: hiddenCount })}
            </p>
          )}
        </>
      )}
    </section>
  );
}
