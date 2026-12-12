import {
  PageAgentChat,
  type PageAgentChatLabels,
  PageAgentView,
  usePageAgentChat,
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

const FIELD = 'flex min-w-0 flex-col gap-1.5';
const LABEL = 'text-muted-foreground text-xs font-medium';
const CONTROL =
  'border-input bg-background focus-visible:outline-ring h-9 w-full rounded-md border px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2';
const POPUP =
  'bg-popover text-popover-foreground border-border max-h-(--available-height) min-w-(--anchor-width) overflow-y-auto rounded-md border p-1 shadow-md';
const OPTION =
  'data-highlighted:bg-accent data-highlighted:text-accent-foreground cursor-default rounded-sm px-2 py-1.5 text-sm outline-none data-selected:font-semibold';

const SECTION_LABELS = {
  all: 'Everything',
  work: 'Work',
  education: 'Education',
  project: 'Projects',
} as const;
const ORDER_LABELS = {
  newest: 'Newest first',
  oldest: 'Oldest first',
} as const;

const CHAT_LABELS: PageAgentChatLabels = {
  title: 'Assistant',
  intro:
    'Ask about my work, ask for a change to this page, or ask for a view of the records.',
  suggestions: [
    'Show only projects that use React',
    'What has he built with TypeScript?',
    'Give me a timeline of his work history',
  ],
  ask: 'Message the assistant',
  send: 'Send',
  stop: 'Stop',
  off: 'No model is set up on this server, so the assistant is off. The controls still work by hand.',
  error: 'The assistant could not answer. Try again in a little while.',
  limited:
    'That is a lot of questions in a short time. Try again in a few minutes.',
  tooLong: 'This conversation has grown too long to continue.',
  newChat: 'Start a new conversation',
  you: 'You',
  assistant: 'Assistant',
  working: 'Working…',
  answeredBy: (model) => `Answered by ${model}`,
  tools: {
    snapshot: 'Read the page',
    query: 'Looked on the page',
    act: 'Changed the page',
    actFailed: 'Could not change the page',
    show_view: 'Drew a view',
    get_profile_summary: 'Read the profile summary',
    get_work_experience: 'Read the work history',
    get_education: 'Read the education records',
    get_projects: 'Read the projects',
    get_skills: 'Read the skills',
    search_by_technology: 'Searched by technology',
    get_case_study: 'Read a case study',
  },
  toolFailed: 'A tool failed',
};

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
export default function AgentLab({ items }: { items: LabItem[] }) {
  const [state, setState] = useState<LabState>(LAB_INITIAL);
  const chat = usePageAgentChat({ api: '/api/agent', agent });
  const { view } = chat;
  const patch = (next: Partial<LabState>) =>
    setState((prev) => ({ ...prev, ...next }));

  const technologies: Option[] = useMemo(
    () => [
      { value: LAB_ALL, label: 'Any technology' },
      ...labTechnologies(items).map((name) => ({ value: name, label: name })),
    ],
    [items],
  );
  const sections: Option[] = LAB_SECTIONS.map((value) => ({
    value,
    label: SECTION_LABELS[value],
  }));
  const rows = useMemo(() => labRows(items, state), [items, state]);

  return (
    <div className="grid grid-cols-1 items-start gap-6 font-sans xl:grid-cols-[minmax(0,1fr)_24rem]">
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
                  Made for you by the assistant
                </p>
                <h2 className="text-lg font-semibold">{view.title}</h2>
              </div>
              <Button
                className="border-input hover:bg-accent focus-visible:outline-ring h-8 shrink-0 rounded-md border px-3 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
                onClick={() => chat.closeView()}
              >
                Close the generated view
              </Button>
            </div>
            <PageAgentView view={view} />
          </section>
        )}

        <section aria-label="Explorer controls" className="flex flex-col gap-5">
          <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Choice
              label="Section"
              value={state.section}
              items={sections}
              onChange={(section) => {
                if (isLabSection(section)) patch({ section });
              }}
            />
            <Field className={FIELD}>
              <FieldLabel className={LABEL}>Search titles</FieldLabel>
              <InputGroup className="relative">
                <Input
                  type="search"
                  className={`${CONTROL} pr-9 [&::-webkit-search-cancel-button]:hidden`}
                  value={state.search}
                  onValueChange={(search) => patch({ search })}
                />
                <InputClear
                  aria-label="Clear the title search"
                  className="text-muted-foreground hover:text-foreground focus-visible:outline-ring absolute right-1.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-sm focus-visible:outline-2"
                >
                  <span aria-hidden="true">×</span>
                </InputClear>
              </InputGroup>
            </Field>
            <Choice
              label="Technology"
              value={state.technology}
              items={technologies}
              onChange={(technology) => patch({ technology })}
            />
            <Field className={FIELD}>
              <FieldLabel className={LABEL}>Order</FieldLabel>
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
                    {ORDER_LABELS[order]}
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
            {rows.length === 1 ? '1 record' : `${rows.length} records`}
          </p>

          {rows.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Nothing matches these controls.
            </p>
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
                        <span className="sr-only">Open </span>
                        {row.title}
                      </Button>
                    ) : (
                      <span className="font-medium">{row.title}</span>
                    )}
                    <span className="text-muted-foreground text-xs">
                      {SECTION_LABELS[row.kind]} · {row.organization}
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
      <PageAgentChat chat={chat} labels={CHAT_LABELS} />
    </div>
  );
}
