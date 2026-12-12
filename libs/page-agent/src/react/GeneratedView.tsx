'use client';

import { defineRegistry, JSONUIProvider, Renderer } from '@json-render/react';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs';
import { Children, type ReactNode } from 'react';

import { isSafeHref, viewCatalog, type ViewSpec } from '../view';

const cx = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).join(' ');

const GAP = { sm: 'gap-2', md: 'gap-4', lg: 'gap-6' } as const;
const COLUMNS = {
  1: 'grid-cols-1',
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-2 lg:grid-cols-3',
  4: 'sm:grid-cols-2 lg:grid-cols-4',
} as const;

const LINK =
  'text-primary underline-offset-4 hover:underline focus-visible:outline-ring rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2';

function SafeLink({ href, children }: { href: string; children: ReactNode }) {
  if (!isSafeHref(href)) return <>{children}</>;
  const external = !href.startsWith('/');
  return (
    <a
      href={href}
      className={LINK}
      {...(external && { target: '_blank', rel: 'noopener noreferrer' })}
    >
      {children}
    </a>
  );
}

const { registry } = defineRegistry(viewCatalog, {
  components: {
    Stack: ({ props, children }) => (
      <div
        className={cx(
          'flex min-w-0',
          props.direction === 'horizontal'
            ? 'flex-row flex-wrap items-start'
            : 'flex-col',
          GAP[props.gap ?? 'md'],
        )}
      >
        {children}
      </div>
    ),
    Grid: ({ props, children }) => (
      <div
        className={cx(
          'grid grid-cols-1 gap-4',
          COLUMNS[props.columns as keyof typeof COLUMNS] ?? COLUMNS[2],
        )}
      >
        {children}
      </div>
    ),
    Card: ({ props, children }) => (
      <section className="border-border bg-card text-card-foreground flex min-w-0 flex-col gap-3 rounded-xl border p-4">
        {(props.title || props.description) && (
          <header>
            {props.title && (
              <h3 className="text-base font-semibold">{props.title}</h3>
            )}
            {props.description && (
              <p className="text-muted-foreground text-sm">
                {props.description}
              </p>
            )}
          </header>
        )}
        {children}
      </section>
    ),
    Heading: ({ props }) =>
      props.level === '3' ? (
        <h3 className="text-base font-semibold">{props.text}</h3>
      ) : (
        <h2 className="text-lg font-semibold">{props.text}</h2>
      ),
    Text: ({ props }) => (
      <p
        className={cx(
          'whitespace-pre-line text-sm leading-relaxed',
          props.tone === 'muted' && 'text-muted-foreground',
        )}
      >
        {props.text}
      </p>
    ),
    Stat: ({ props }) => (
      <div className="border-border flex flex-col gap-1 rounded-lg border p-3">
        <span className="text-muted-foreground text-xs">{props.label}</span>
        <span className="text-2xl font-semibold tabular-nums">
          {props.value}
        </span>
        {props.hint && (
          <span className="text-muted-foreground text-xs">{props.hint}</span>
        )}
      </div>
    ),
    Badges: ({ props }) => (
      <ul className="flex flex-wrap gap-1.5">
        {props.items.map((item, index) => (
          <li
            key={`${item}-${index}`}
            className="bg-secondary text-secondary-foreground rounded-full px-2.5 py-0.5 text-xs font-medium"
          >
            {item}
          </li>
        ))}
      </ul>
    ),
    List: ({ props }) => (
      <ul className="divide-border flex flex-col divide-y">
        {props.items.map((item, index) => (
          <li
            key={`${item.title}-${index}`}
            className="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0"
          >
            <span className="flex items-baseline justify-between gap-3 text-sm font-medium">
              {item.href ? (
                <SafeLink href={item.href}>{item.title}</SafeLink>
              ) : (
                item.title
              )}
              {item.meta && (
                <span className="text-muted-foreground shrink-0 text-xs font-normal">
                  {item.meta}
                </span>
              )}
            </span>
            {item.subtitle && (
              <span className="text-muted-foreground text-xs">
                {item.subtitle}
              </span>
            )}
          </li>
        ))}
      </ul>
    ),
    Timeline: ({ props }) => (
      <ol className="border-border flex flex-col gap-4 border-l pl-4">
        {props.items.map((item, index) => (
          <li key={`${item.title}-${index}`} className="relative">
            <span
              aria-hidden="true"
              className="bg-primary absolute -left-[1.3rem] top-1.5 size-2 rounded-full"
            />
            <p className="text-muted-foreground text-xs tabular-nums">
              {item.period}
            </p>
            <p className="text-sm font-medium">{item.title}</p>
            {item.subtitle && (
              <p className="text-muted-foreground text-xs">{item.subtitle}</p>
            )}
            {item.description && (
              <p className="mt-1 text-sm leading-relaxed">{item.description}</p>
            )}
          </li>
        ))}
      </ol>
    ),
    Bars: ({ props }) => {
      const max = Math.max(...props.items.map((item) => item.value), 1);
      return (
        <figure className="flex flex-col gap-2">
          {props.title && (
            <figcaption className="text-sm font-medium">
              {props.title}
            </figcaption>
          )}
          <dl className="grid grid-cols-[minmax(0,auto)_1fr_auto] items-center gap-x-3 gap-y-1.5 text-xs">
            {props.items.map((item, index) => (
              <div key={`${item.label}-${index}`} className="contents">
                <dt className="truncate">{item.label}</dt>
                <dd className="bg-muted h-2 overflow-hidden rounded-full">
                  <span
                    className="bg-chart-1 block h-full rounded-full"
                    style={{ width: `${(item.value / max) * 100}%` }}
                  />
                </dd>
                <dd className="text-muted-foreground tabular-nums">
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
        </figure>
      );
    },
    Table: ({ props }) => (
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="text-muted-foreground mb-2 text-left text-xs">
            {props.caption}
          </caption>
          <thead>
            <tr className="border-border border-b">
              {props.columns.map((column, index) => (
                <th
                  key={`${column}-${index}`}
                  scope="col"
                  className="px-2 py-1.5 font-medium"
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {props.rows.map((row, rowIndex) => (
              <tr
                key={`${row.join('|')}-${rowIndex}`}
                className="border-border border-b last:border-0"
              >
                {props.columns.map((column, index) => (
                  <td key={`${column}-${index}`} className="px-2 py-1.5">
                    {row[index] ?? ''}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    ),
    Link: ({ props }) => <SafeLink href={props.href}>{props.label}</SafeLink>,
    Tabs: ({ props, children }) => {
      const panels = Children.toArray(children);
      return (
        <Tabs defaultValue="0" className="flex flex-col gap-3">
          <TabsList
            aria-label={props.label}
            className="bg-muted inline-flex w-fit max-w-full gap-1 overflow-x-auto rounded-lg p-1"
          >
            {props.tabs.map((name, index) => (
              <TabsTab
                key={`${name}-${index}`}
                value={String(index)}
                className="focus-visible:outline-ring aria-selected:bg-background aria-selected:text-foreground aria-selected:ring-border text-muted-foreground shrink-0 whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium focus-visible:outline-2 aria-selected:shadow-sm aria-selected:ring-1"
              >
                {name}
              </TabsTab>
            ))}
          </TabsList>
          {props.tabs.map((name, index) => (
            <TabsPanel key={`${name}-${index}`} value={String(index)}>
              {panels[index] ?? null}
            </TabsPanel>
          ))}
        </Tabs>
      );
    },
  },
});

/** Draws a view a model generated, with the app's theme and nothing the catalog leaves out. */
export function GeneratedView({ spec }: { spec: ViewSpec }) {
  return (
    <JSONUIProvider registry={registry}>
      <Renderer spec={spec} registry={registry} />
    </JSONUIProvider>
  );
}
