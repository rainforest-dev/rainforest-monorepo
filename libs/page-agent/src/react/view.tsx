import {
  type ComponentRegistry,
  JSONUIProvider,
  Renderer,
} from '@json-render/react';
import { Button } from '@ui-sdk/react/button';
import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs';
import { Children, type ReactNode } from 'react';
import type { z } from 'zod';

import {
  type PageView,
  VIEW_COMPONENTS,
  type ViewComponentName,
} from '../view/catalog';

type Draw = {
  [K in ViewComponentName]: (ctx: {
    props: z.infer<(typeof VIEW_COMPONENTS)[K]['props']>;
    children?: ReactNode;
  }) => ReactNode;
};

const GAP = { sm: 'gap-2', md: 'gap-4', lg: 'gap-6' } as const;
const COLUMNS = {
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-2 lg:grid-cols-3',
  4: 'sm:grid-cols-2 lg:grid-cols-4',
} as const;
const TONE = {
  neutral: 'bg-muted text-muted-foreground',
  success: 'bg-success/15 text-success',
  warning: 'bg-warning/15 text-warning',
  info: 'bg-info/15 text-info',
} as const;
const LINK =
  'text-primary underline underline-offset-4 hover:no-underline focus-visible:outline-2';

const draw: Draw = {
  Column: ({ props, children }) => (
    <div className={`flex flex-col ${GAP[props.gap ?? 'md']}`}>{children}</div>
  ),
  Row: ({ props, children }) => (
    <div className={`flex flex-wrap items-start ${GAP[props.gap ?? 'md']}`}>
      {children}
    </div>
  ),
  Grid: ({ props, children }) => (
    <div
      className={`grid grid-cols-1 gap-4 ${COLUMNS[props.columns as 2 | 3 | 4]}`}
    >
      {children}
    </div>
  ),
  Card: ({ props, children }) => (
    <section className="border-border bg-card text-card-foreground flex flex-col gap-3 rounded-lg border p-4">
      {props.title && <h3 className="text-sm font-semibold">{props.title}</h3>}
      {children}
    </section>
  ),
  Text: ({ props }) => {
    switch (props.usageHint) {
      case 'h1':
        return <h2 className="text-xl font-semibold">{props.text}</h2>;
      case 'h2':
        return <h3 className="text-lg font-semibold">{props.text}</h3>;
      case 'h3':
        return <h4 className="text-sm font-semibold">{props.text}</h4>;
      case 'caption':
        return <p className="text-muted-foreground text-xs">{props.text}</p>;
      default:
        return <p className="text-sm leading-relaxed">{props.text}</p>;
    }
  },
  Stat: ({ props }) => (
    <div className="flex flex-col gap-1">
      <span className="text-muted-foreground text-xs">{props.label}</span>
      <span className="text-2xl font-semibold tabular-nums">{props.value}</span>
      {props.hint && (
        <span className="text-muted-foreground text-xs">{props.hint}</span>
      )}
    </div>
  ),
  Badge: ({ props }) => (
    <span
      className={`inline-flex w-fit rounded-full px-2 py-0.5 text-xs font-medium ${TONE[props.tone ?? 'neutral']}`}
    >
      {props.text}
    </span>
  ),
  Table: ({ props }) => (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-border border-b">
            {props.columns.map((column, index) => (
              <th key={index} scope="col" className="px-2 py-1.5 font-medium">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {props.rows.map((row, r) => (
            <tr key={r} className="border-border border-b last:border-0">
              {row.map((cell, c) => (
                <td key={c} className="px-2 py-1.5 align-top">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ),
  BarChart: ({ props }) => {
    const max = Math.max(...props.bars.map((bar) => bar.value), 1);
    return (
      <figure className="flex flex-col gap-2">
        {props.title && (
          <figcaption className="text-sm font-medium">{props.title}</figcaption>
        )}
        <ul className="flex flex-col gap-1.5">
          {props.bars.map((bar, index) => (
            <li
              key={index}
              className="grid grid-cols-[minmax(4rem,12rem)_1fr_auto] items-center gap-2 text-xs"
            >
              <span className="truncate">{bar.label}</span>
              <span className="bg-muted h-2 overflow-hidden rounded-full">
                <span
                  className="bg-chart-1 block h-full rounded-full"
                  style={{ width: `${(bar.value / max) * 100}%` }}
                />
              </span>
              <span className="tabular-nums">{bar.value}</span>
            </li>
          ))}
        </ul>
      </figure>
    );
  },
  List: ({ props }) => (
    <ul className="divide-border flex flex-col divide-y">
      {props.items.map((item, index) => (
        <li key={index} className="flex flex-col gap-0.5 py-2 text-sm">
          {item.href ? (
            <Button
              className={`${LINK} w-fit text-left`}
              render={<a href={item.href} />}
            >
              {item.title}
            </Button>
          ) : (
            <span className="font-medium">{item.title}</span>
          )}
          {item.detail && (
            <span className="text-muted-foreground text-xs">{item.detail}</span>
          )}
        </li>
      ))}
    </ul>
  ),
  Link: ({ props }) => (
    <Button
      className={`${LINK} w-fit text-sm`}
      render={<a href={props.href} />}
    >
      {props.text}
    </Button>
  ),
  Divider: () => <hr className="border-border" />,
  Timeline: ({ props }) => (
    <ol className="border-border flex flex-col gap-4 border-l pl-4">
      {props.items.map((item, index) => (
        <li key={index} className="relative flex flex-col gap-0.5 text-sm">
          <span className="bg-primary absolute -left-[1.3rem] top-1.5 size-2 rounded-full" />
          <span className="text-muted-foreground text-xs tabular-nums">
            {item.period}
          </span>
          <span className="font-medium">{item.title}</span>
          {item.detail && (
            <span className="text-muted-foreground text-xs">{item.detail}</span>
          )}
        </li>
      ))}
    </ol>
  ),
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
              key={index}
              value={String(index)}
              className="focus-visible:outline-ring aria-selected:bg-background aria-selected:text-foreground aria-selected:ring-border text-muted-foreground shrink-0 whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium focus-visible:outline-2 aria-selected:shadow-sm aria-selected:ring-1"
            >
              {name}
            </TabsTab>
          ))}
        </TabsList>
        {props.tabs.map((_, index) => (
          <TabsPanel key={index} value={String(index)}>
            {panels[index] ?? null}
          </TabsPanel>
        ))}
      </Tabs>
    );
  },
};

/** Every prop reaching a drawer was checked against its component by `checkView`. */
const registry: ComponentRegistry = Object.fromEntries(
  (Object.keys(VIEW_COMPONENTS) as ViewComponentName[]).map((name) => [
    name,
    ({ element, children }) =>
      (
        draw[name] as (ctx: {
          props: unknown;
          children?: ReactNode;
        }) => ReactNode
      )({ props: element.props, children }),
  ]),
);

/** A view the agent generated, drawn from the catalog. Its links are ui-sdk controls, so the agent can follow them too. */
export function PageAgentView({ view }: { view: PageView }) {
  return (
    <JSONUIProvider registry={registry}>
      <Renderer spec={view.spec} registry={registry} />
    </JSONUIProvider>
  );
}
