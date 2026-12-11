import type { ReactNode } from 'react';

import {
  type Card,
  type CardResult,
  type Dataset,
  isDataCard,
  runCard,
} from '../core';
import type { StudioLabels } from './labels';

/** How the host renders a link to a row's own page (a Next `Link`, or a plain anchor). */
export type RenderLink = (props: {
  href: string;
  className: string;
  children: ReactNode;
}) => ReactNode;

export const anchorLink: RenderLink = ({ href, className, children }) => (
  <a href={href} className={className}>
    {children}
  </a>
);

const CHART = [
  'bg-chart-1',
  'bg-chart-2',
  'bg-chart-3',
  'bg-chart-4',
  'bg-chart-5',
];

interface BodyProps {
  card: Card;
  datasets: readonly Dataset[];
  labels: StudioLabels;
  locale: string;
  renderLink: RenderLink;
}

function fieldLabel(
  datasets: readonly Dataset[],
  dataset: string,
  name: string,
) {
  return (
    datasets.find((d) => d.id === dataset)?.fields.find((f) => f.name === name)
      ?.label ?? name
  );
}

function monthLabel(key: string, locale: string, withYear: boolean) {
  const [y, m] = key.split('-').map(Number) as [number, number];
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    ...(withYear ? { year: '2-digit' } : {}),
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, 1)));
}

/** The drawing inside a card, from its query's result. */
export function CardBody({
  card,
  datasets,
  labels,
  locale,
  renderLink,
}: BodyProps) {
  if (!isDataCard(card))
    return (
      <p className="text-muted-foreground whitespace-pre-line text-sm leading-relaxed">
        {card.text}
      </p>
    );
  const result = runCard(card, datasets);
  const fmt = new Intl.NumberFormat(locale);
  return (
    <ResultView
      card={card}
      result={result}
      {...{ datasets, labels, locale, renderLink, fmt }}
    />
  );
}

function ResultView({
  card,
  result,
  datasets,
  labels,
  locale,
  renderLink,
  fmt,
}: Omit<BodyProps, 'card'> & {
  card: Exclude<Card, { kind: 'note' }>;
  result: CardResult;
  fmt: Intl.NumberFormat;
}) {
  switch (result.kind) {
    case 'missing':
      return <Empty>{labels.missing(result.dataset)}</Empty>;
    case 'stat':
      return (
        <p className="text-foreground text-4xl font-semibold tabular-nums tracking-tight">
          {fmt.format(result.value)}
        </p>
      );
    case 'bars': {
      if (!result.buckets.length) return <Empty>{labels.empty}</Empty>;
      const max = Math.max(...result.buckets.map((b) => b.value));
      return (
        <ol className="flex flex-col gap-1.5">
          {result.buckets.map((b) => (
            <li
              key={b.key}
              className="grid grid-cols-[minmax(0,7rem)_1fr_auto] items-center gap-2 text-sm"
            >
              <span className="truncate" title={b.key}>
                {b.key}
              </span>
              <span className="bg-muted h-2.5 overflow-hidden rounded-full">
                <span
                  className="bg-chart-1 block h-full rounded-full"
                  style={{ width: `${(b.value / max) * 100}%` }}
                />
              </span>
              <span className="text-muted-foreground tabular-nums">
                {fmt.format(b.value)}
              </span>
            </li>
          ))}
          {result.other > 0 && (
            <li className="text-muted-foreground text-xs">
              {labels.other}: {fmt.format(result.other)}
            </li>
          )}
        </ol>
      );
    }
    case 'trend': {
      if (!result.buckets.length) return <Empty>{labels.empty}</Empty>;
      const max = Math.max(1, ...result.buckets.map((b) => b.value));
      const n = result.buckets.length;
      const description = result.buckets
        .map((b) => `${b.key}: ${b.value}`)
        .join(', ');
      return (
        <figure className="flex flex-col gap-1.5">
          <div
            className="flex h-32 items-end gap-1"
            role="img"
            aria-label={description}
          >
            {result.buckets.map((b, i) => (
              <div
                key={b.key}
                title={`${monthLabel(b.key, locale, true)}: ${fmt.format(b.value)}`}
                className={`${i === n - 1 ? 'bg-chart-1' : 'bg-chart-1/45'} min-h-0.5 flex-1 rounded-t-sm`}
                style={{ height: `${(b.value / max) * 100}%` }}
              />
            ))}
          </div>
          <figcaption className="text-muted-foreground flex justify-between text-xs tabular-nums">
            <span>{monthLabel(result.buckets[0]!.key, locale, true)}</span>
            <span>
              {monthLabel(result.buckets[n - 1]!.key, locale, true)} ·{' '}
              {fmt.format(result.buckets[n - 1]!.value)}
            </span>
          </figcaption>
        </figure>
      );
    }
    case 'share': {
      const total =
        result.buckets.reduce((s, b) => s + b.value, 0) + result.other;
      if (!total) return <Empty>{labels.empty}</Empty>;
      const parts = [
        ...result.buckets,
        ...(result.other ? [{ key: labels.other, value: result.other }] : []),
      ];
      return (
        <div className="flex flex-col gap-3">
          <div className="flex h-3 overflow-hidden rounded-full">
            {parts.map((p, i) => (
              <span
                key={p.key}
                className={
                  i < CHART.length && p.key !== labels.other
                    ? CHART[i]
                    : 'bg-muted-foreground/40'
                }
                style={{ width: `${(p.value / total) * 100}%` }}
              />
            ))}
          </div>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {parts.map((p, i) => (
              <li key={p.key} className="flex items-center gap-1.5">
                <span
                  aria-hidden
                  className={`size-2.5 rounded-full ${i < CHART.length && p.key !== labels.other ? CHART[i] : 'bg-muted-foreground/40'}`}
                />
                <span>{p.key}</span>
                <span className="text-muted-foreground tabular-nums">
                  {Math.round((p.value / total) * 100)}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      );
    }
    case 'list': {
      if (!result.rows.length) return <Empty>{labels.empty}</Empty>;
      return (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-muted-foreground text-xs">
              <tr>
                {card.kind === 'list' &&
                  card.columns.map((c) => (
                    <th key={c} scope="col" className="pb-1.5 font-medium">
                      {fieldLabel(datasets, card.dataset, c)}
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row, i) => (
                <tr
                  key={String(row['id'] ?? i)}
                  className="border-border border-t"
                >
                  {card.kind === 'list' &&
                    card.columns.map((c, j) => {
                      const value = row[c];
                      const text = Array.isArray(value)
                        ? value.join(', ')
                        : String(value ?? '');
                      return (
                        <td
                          key={c}
                          className={`py-1.5 pr-3 ${j === 0 ? 'font-medium' : 'text-muted-foreground'}`}
                        >
                          {j === 0 && row.href
                            ? renderLink({
                                href: row.href,
                                className: 'hover:underline underline-offset-2',
                                children: text,
                              })
                            : text}
                        </td>
                      );
                    })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
  }
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground text-sm">{children}</p>;
}
