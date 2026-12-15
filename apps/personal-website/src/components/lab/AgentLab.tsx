import {
  PageAgentChat,
  PageAgentView,
  useLatestView,
  usePageAgentChat,
  usePageWebMcp,
  VIEW_EDIT_LABELS,
  WEBMCP_BANNER_LABELS,
  WebMcpBanner,
} from '@rainforest-dev/page-agent/react';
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
import { useMemo, useState } from 'react';

import {
  isLabOrder,
  isLabSection,
  LAB_ALL,
  LAB_INITIAL,
  LAB_ORDERS,
  LAB_SECTIONS,
  type LabItem,
  labRows,
  type LabState,
  labTechnologies,
} from '@/lab/agent/explorer';

import { agent } from './agent';
import { LAB_LABELS, type LabLang } from './labels';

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
          <span aria-hidden="true" className="text-muted-foreground text-xs">
            ▾
          </span>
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

/**
 * The lab page: the profile's records behind four ui-sdk controls, and an assistant that can
 * answer from the site's own tools, work those controls, or draw a view. Every control has a
 * name of its own, so the agent finds and changes it the way a visitor does.
 */
export default function AgentLab({
  items,
  lang = 'en',
}: {
  items: LabItem[];
  lang?: LabLang;
}) {
  const t = LAB_LABELS[lang];
  const [state, setState] = useState<LabState>(LAB_INITIAL);
  const chat = usePageAgentChat({ api: '/api/agent', agent });
  // A visitor's own browser agent can draw here too, over WebMCP, with no model on the server.
  const page = usePageWebMcp({
    toolsApi: '/api/agent/tools',
    bridge: agent,
  });
  const { view, fromPage } = useLatestView(chat.view, page.view);
  const patch = (next: Partial<LabState>) =>
    setState((prev) => ({ ...prev, ...next }));

  const technologies: Option[] = useMemo(
    () => [
      { value: LAB_ALL, label: t.anyTechnology },
      ...labTechnologies(items).map((name) => ({ value: name, label: name })),
    ],
    [items, t],
  );
  const sections: Option[] = LAB_SECTIONS.map((value) => ({
    value,
    label: t.sections[value],
  }));
  const rows = useMemo(() => labRows(items, state), [items, state]);

  return (
    <div className="grid grid-cols-1 items-start gap-6 font-sans xl:grid-cols-[minmax(0,1fr)_24rem]">
      <WebMcpBanner page={page} labels={WEBMCP_BANNER_LABELS[lang]} />
      <div className="flex min-w-0 flex-col gap-6">
        {view && (
          <section
            aria-label={view.title}
            data-generated-view
            className="border-primary/40 bg-card text-card-foreground flex flex-col gap-4 rounded-xl border p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-muted-foreground text-xs">
                  {fromPage ? t.madeByBrowserAgent : t.madeForYou}
                </p>
                <h2 className="text-lg font-semibold">{view.title}</h2>
              </div>
              <Button
                className="border-input hover:bg-accent focus-visible:outline-ring h-8 shrink-0 rounded-md border px-3 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
                onClick={() => (fromPage ? page.closeView() : chat.closeView())}
              >
                {t.closeView}
              </Button>
            </div>
            <PageAgentView
              view={view}
              edit={fromPage ? undefined : chat.edit}
              labels={VIEW_EDIT_LABELS[lang]}
            />
          </section>
        )}

        <section aria-label={t.controls} className="flex flex-col gap-5">
          <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Choice
              label={t.section}
              value={state.section}
              items={sections}
              onChange={(section) => {
                if (isLabSection(section)) patch({ section });
              }}
            />
            <Field className={FIELD}>
              <FieldLabel className={LABEL}>{t.search}</FieldLabel>
              <InputGroup className="relative">
                <Input
                  type="search"
                  className={`${CONTROL} pr-9 [&::-webkit-search-cancel-button]:hidden`}
                  value={state.search}
                  onValueChange={(search) => patch({ search })}
                />
                <InputClear
                  aria-label={t.clearSearch}
                  className="text-muted-foreground hover:text-foreground focus-visible:outline-ring absolute right-1.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-sm focus-visible:outline-2"
                >
                  <span aria-hidden="true">×</span>
                </InputClear>
              </InputGroup>
            </Field>
            <Choice
              label={t.technology}
              value={state.technology}
              items={technologies}
              onChange={(technology) => patch({ technology })}
            />
            <Field className={FIELD}>
              <FieldLabel className={LABEL}>{t.order}</FieldLabel>
              <SegmentedControl
                value={state.order}
                onValueChange={(order) => {
                  if (isLabOrder(order)) patch({ order });
                }}
                className="border-input bg-background relative isolate inline-flex h-9 w-fit items-center rounded-md border p-0.5"
              >
                <SegmentedControlIndicator className="bg-primary top-(--segmented-control-indicator-top) left-(--segmented-control-indicator-left) h-(--segmented-control-indicator-height) w-(--segmented-control-indicator-width) not-data-visible:hidden absolute -z-10 rounded-sm transition-[top,left,width,height] duration-200 data-[activation-direction=none]:transition-none motion-reduce:transition-none" />
                {LAB_ORDERS.map((order) => (
                  <SegmentedControlItem
                    key={order}
                    value={order}
                    className="data-checked:text-primary-foreground focus-visible:outline-ring h-full cursor-default whitespace-nowrap rounded-sm px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    {t.orders[order]}
                  </SegmentedControlItem>
                ))}
              </SegmentedControl>
            </Field>
          </div>

          <p
            role="status"
            className="text-muted-foreground text-sm"
            data-lab-count
          >
            {t.count(rows.length)}
          </p>

          {rows.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t.empty}</p>
          ) : (
            <ul
              className="divide-border border-border divide-y rounded-lg border"
              data-lab-list
            >
              {rows.map((row) => (
                <li
                  key={row.id}
                  className="flex flex-col gap-1 px-4 py-3 text-sm sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
                >
                  <div className="flex min-w-0 flex-col gap-0.5">
                    {row.href ? (
                      <Button
                        className="text-primary focus-visible:outline-ring w-fit text-left font-medium underline underline-offset-4 hover:no-underline focus-visible:outline-2"
                        render={<a href={row.href} />}
                      >
                        <span className="sr-only">{t.open}</span>
                        {row.title}
                      </Button>
                    ) : (
                      <span className="font-medium">{row.title}</span>
                    )}
                    <span className="text-muted-foreground text-xs">
                      {t.sections[row.kind]} · {row.organization}
                      {row.technologies.length > 0 &&
                        ` · ${row.technologies.slice(0, 6).join(', ')}`}
                    </span>
                  </div>
                  <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                    {row.period}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <PageAgentChat chat={chat} labels={t.chat} />
    </div>
  );
}
