import { type BoardOp, freshId } from './ops';
import type { Planner, PlanRequest, Proposal } from './planner';
import { valueIndex } from './query';
import type {
  Board,
  Card,
  CardWidth,
  DataCard,
  Dataset,
  FieldSpec,
  Filter,
  Measure,
} from './schema';
import { CARD_WIDTHS, isDataCard } from './schema';

/**
 * A planner with no model: it reads a request in English or Chinese for a handful of intents
 * (add a chart, filter, widen, move, remove, rename) and turns them into board ops. It is the
 * floor every host stands on: the browser's own model may be missing or still downloading, and
 * a request the model gets wrong is retried here.
 */

type Locale = 'en' | 'zh';

const has = (text: string, re: RegExp) => re.test(text);

const WORDS = {
  remove: /\b(remove|delete|drop|hide|get rid of)\b|刪|移除|拿掉|不要/,
  wider:
    /\b(wider|bigger|larger|expand|full[- ]width)\b|放大|加寬|變寬|大一點|整行/,
  narrower: /\b(narrower|smaller|shrink|compact)\b|縮小|變窄|小一點/,
  top: /\b(to the top|first|move up|to the front)\b|最上|最前|移到上面|置頂/,
  rename: /\b(rename|retitle|call (it|the board))\b|標題改|改名|命名/,
  only: /\b(only|just|filter (to|by)|limit to)\b|只看|只要|僅|篩選/,
  overview:
    /\b(overview|summary|dashboard|start(er)?|everything)\b|總覽|概況|全部|儀表板/,
  note: /^\s*(note|memo)\s*[:：]|^\s*(備註|筆記|註)\s*[:：]/i,
  trend:
    /\b(trend|over time|per month|by month|monthly|timeline|growth)\b|趨勢|每月|按月|逐月|時間|成長/,
  share:
    /\b(share|split|proportion|percent|percentage|breakdown|mix|pie)\b|比例|佔比|占比|組成|分配/,
  list: /\b(list|table|recent|latest|newest|show me the)\b|清單|列表|表格|最近|最新/,
  stat: /\b(how many|count|total|number of)\b|多少|幾本|幾個|幾位|總數|總共|數量/,
  distinct:
    /\b(how many (different|distinct|unique)|distinct|unique|different)\b|幾位|幾種|不同的?|多少位/,
  bars: /\b(by|per|top|most|rank|ranking|which)\b|排行|最多|依|按|各/,
  undoFilter:
    /\b(all|everything|no filter|clear filter)\b|全部|清除篩選|取消篩選/,
};

function quoted(text: string): string | null {
  const m = /["“「『']([^"”」』']{1,80})["”」』']/.exec(text);
  return m?.[1]?.trim() ?? null;
}

const isLatin = (s: string) => /^[\x20-\x7e]+$/.test(s);

/** Whether the request mentions a term: whole words for Latin text, a substring otherwise. */
function mentions(text: string, term: string): boolean {
  const t = term.toLowerCase();
  if (!t) return false;
  if (!isLatin(t)) return text.includes(t);
  const escaped = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escaped}s?($|[^a-z0-9])`).test(text);
}

function fieldTerms(f: FieldSpec) {
  return [f.name, f.label, ...(f.aliases ?? [])];
}

/** The field the request names, longest term first so `creator` beats `create`. */
function mentionedField(
  text: string,
  dataset: Dataset,
  types?: FieldSpec['type'][],
): FieldSpec | undefined {
  const candidates = dataset.fields
    .filter((f) => !types || types.includes(f.type))
    .flatMap((f) => fieldTerms(f).map((term) => ({ f, term })))
    .sort((a, b) => b.term.length - a.term.length);
  return candidates.find((c) => mentions(text, c.term))?.f;
}

function mentionedDataset(text: string, datasets: readonly Dataset[]) {
  return datasets.find((d) =>
    [d.id, d.label, d.noun.one, d.noun.other, ...(d.aliases ?? [])].some((t) =>
      mentions(text, t),
    ),
  );
}

/** Category values the request names, as filters on the given dataset. */
function mentionedFilters(
  text: string,
  dataset: Dataset,
  index: ReturnType<typeof valueIndex>,
  except?: string,
): Filter[] {
  const fieldWords = new Set(
    dataset.fields.flatMap(fieldTerms).map((t) => t.toLowerCase()),
  );
  const found: Filter[] = [];
  const keys = [...index.keys()].sort((a, b) => b.length - a.length);
  let rest = text;
  for (const key of keys) {
    if (
      key.length < (isLatin(key) ? 3 : 2) ||
      fieldWords.has(key) ||
      !mentions(rest, key)
    )
      continue;
    const hit = index.get(key)?.find((h) => h.dataset === dataset.id);
    if (!hit || hit.field === except) continue;
    if (found.some((f) => f.field === hit.field)) continue;
    found.push({ field: hit.field, equals: hit.value });
    // A value inside a longer value it already matched (`sea` in `sea glass`) is not a second one.
    rest = rest.split(key).join(' ');
    if (found.length === 3) break;
  }
  return found;
}

function label(dataset: Dataset, name: string) {
  return dataset.fields.find((f) => f.name === name)?.label ?? name;
}

function titleFor(
  locale: Locale,
  dataset: Dataset,
  kind: DataCard['kind'],
  field: string | undefined,
  filters: Filter[],
  measure: Measure,
): string {
  const noun = dataset.noun.other;
  const scope = filters.map((f) => f.equals).join(' · ');
  const what =
    measure.op === 'distinct'
      ? locale === 'zh'
        ? `不同${label(dataset, measure.field)}`
        : `distinct ${label(dataset, measure.field).toLowerCase()}`
      : noun;
  const by = field ? label(dataset, field) : '';
  let title: string;
  if (locale === 'zh') {
    title =
      kind === 'stat'
        ? `${what}總數`
        : kind === 'trend'
          ? `每月${what}`
          : kind === 'list'
            ? `最近的${noun}`
            : kind === 'share'
              ? `${what}的${by}佔比`
              : `各${by}的${what}`;
  } else {
    const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
    title =
      kind === 'stat'
        ? cap(`${what}`)
        : kind === 'trend'
          ? cap(`${what} per month`)
          : kind === 'list'
            ? cap(`recent ${noun}`)
            : kind === 'share'
              ? cap(`${what} by ${by.toLowerCase()}, share`)
              : cap(`${what} by ${by.toLowerCase()}`);
  }
  return (scope ? `${title} · ${scope}` : title).slice(0, 80);
}

const COPY = {
  en: {
    added: (t: string) => `Add “${t}”.`,
    removed: (t: string) => `Remove “${t}”.`,
    widened: (t: string, w: string) => `Make “${t}” ${w} width.`,
    moved: (t: string) => `Move “${t}” to the top.`,
    renamed: (t: string) => `Rename the board “${t}”.`,
    filtered: (t: string, v: string) => `Show only ${v} in “${t}”.`,
    unfiltered: (t: string) => `Show everything in “${t}” again.`,
    reshaped: (t: string, k: string) => `Redraw “${t}” as a ${k}.`,
    overview: (n: number) => `Start an overview with ${n} cards.`,
    unknown:
      'I could not tell what to change. Try “books per month”, “top creators”, or select a card and say “only notebooks”.',
    noTarget: 'Select a card first, or name it.',
    kinds: {
      stat: 'number',
      bars: 'ranking',
      trend: 'trend',
      share: 'share bar',
      list: 'list',
    },
    widths: { quarter: 'quarter', third: 'third', half: 'half', full: 'full' },
  },
  zh: {
    added: (t: string) => `新增「${t}」。`,
    removed: (t: string) => `移除「${t}」。`,
    widened: (t: string, w: string) => `把「${t}」改成${w}寬。`,
    moved: (t: string) => `把「${t}」移到最上面。`,
    renamed: (t: string) => `把看板改名為「${t}」。`,
    filtered: (t: string, v: string) => `「${t}」只顯示 ${v}。`,
    unfiltered: (t: string) => `「${t}」恢復顯示全部。`,
    reshaped: (t: string, k: string) => `把「${t}」改畫成${k}。`,
    overview: (n: number) => `建立一份 ${n} 張卡片的總覽。`,
    unknown:
      '我不確定要改什麼。可以試試「每月新增的書」「最常見的作者」，或選一張卡片後說「只看筆記本」。',
    noTarget: '請先選一張卡片，或說出它的名字。',
    kinds: {
      stat: '數字',
      bars: '排行',
      trend: '趨勢圖',
      share: '比例條',
      list: '清單',
    },
    widths: {
      quarter: '四分之一',
      third: '三分之一',
      half: '一半',
      full: '整行',
    },
  },
} as const;

/** The card a request is about: the selected one, or one whose title it quotes or names. */
function targetCard(
  text: string,
  board: Board,
  selectedId?: string,
): Card | undefined {
  const selected = board.cards.find((c) => c.id === selectedId);
  const q = quoted(text)?.toLowerCase();
  const named = board.cards.find(
    (c) =>
      (q && c.title.toLowerCase().includes(q)) ||
      text.includes(c.title.toLowerCase()),
  );
  return named ?? selected;
}

function step(width: CardWidth, by: number): CardWidth {
  const i = CARD_WIDTHS.indexOf(width) + by;
  return CARD_WIDTHS[Math.max(0, Math.min(CARD_WIDTHS.length - 1, i))]!;
}

type NewCard = Card extends infer C
  ? C extends Card
    ? Omit<C, 'id'>
    : never
  : never;

/** A first board for datasets nobody has arranged yet: a count, a trend and a ranking per category. */
export function starterCards(
  board: Board,
  datasets: readonly Dataset[],
  locale: Locale = 'en',
): Card[] {
  const cards: Card[] = [];
  const scratch: Board = { ...board, cards: [...board.cards] };
  const push = (card: NewCard) => {
    const full = { ...card, id: freshId(scratch, card.title) } as Card;
    scratch.cards.push(full);
    cards.push(full);
  };
  for (const d of datasets) {
    const count: Measure = d.defaultMeasure ?? { op: 'count' };
    push({
      kind: 'stat',
      title: titleFor(locale, d, 'stat', undefined, [], count),
      width: 'quarter',
      dataset: d.id,
      filters: [],
      measure: count,
    });
    const categories = d.fields.filter((f) => f.type === 'category');
    for (const f of categories.slice(0, 1)) {
      const distinct: Measure = { op: 'distinct', field: f.name };
      push({
        kind: 'stat',
        title: titleFor(locale, d, 'stat', undefined, [], distinct),
        width: 'quarter',
        dataset: d.id,
        filters: [],
        measure: distinct,
      });
    }
    const month = d.fields.find((f) => f.type === 'month');
    if (month)
      push({
        kind: 'trend',
        title: titleFor(locale, d, 'trend', month.name, [], count),
        width: 'half',
        dataset: d.id,
        filters: [],
        groupBy: month.name,
        measure: count,
        months: 12,
      });
    for (const f of categories.slice(1, 3))
      push({
        kind: 'bars',
        title: titleFor(locale, d, 'bars', f.name, [], count),
        width: 'third',
        dataset: d.id,
        filters: [],
        groupBy: f.name,
        measure: count,
        limit: 6,
      });
    const share = d.fields.find((f) => f.type === 'category');
    if (share)
      push({
        kind: 'share',
        title: titleFor(locale, d, 'share', share.name, [], count),
        width: 'third',
        dataset: d.id,
        filters: [],
        groupBy: share.name,
        measure: count,
        limit: 5,
      });
    const text = d.fields.filter((f) => f.type !== 'tags').slice(0, 3);
    const sort = d.fields.find((f) => f.type === 'month');
    push({
      kind: 'list',
      title: titleFor(locale, d, 'list', undefined, [], count),
      width: 'full',
      dataset: d.id,
      filters: [],
      columns: text.map((f) => f.name),
      sortBy: sort?.name,
      limit: 6,
    });
  }
  return cards;
}

export function planWithRules(request: PlanRequest): Proposal {
  const { board, datasets, selectedId } = request;
  const locale: Locale = request.locale?.startsWith('zh') ? 'zh' : 'en';
  const copy = COPY[locale];
  const raw = request.prompt.trim();
  const text = raw.toLowerCase();
  const done = (summary: string, ops: BoardOp[]): Proposal => ({
    summary,
    ops,
    source: 'rules',
  });
  const nothing = (summary: string): Proposal => done(summary, []);

  // A note keeps the owner's words as written.
  const note = WORDS.note.exec(raw);
  if (note) {
    const body = raw.slice(note[0].length).trim().slice(0, 600);
    if (body) {
      const title = locale === 'zh' ? '備註' : 'Note';
      const card: Card = {
        kind: 'note',
        id: freshId(board, 'note'),
        title,
        width: 'third',
        text: body,
      };
      return done(copy.added(title), [{ op: 'add', card }]);
    }
  }

  if (has(text, WORDS.rename)) {
    const name = quoted(raw);
    if (name) return done(copy.renamed(name), [{ op: 'retitle', title: name }]);
  }

  const target = targetCard(text, board, selectedId);

  if (has(text, WORDS.remove)) {
    if (!target) return nothing(copy.noTarget);
    return done(copy.removed(target.title), [{ op: 'remove', id: target.id }]);
  }

  if (has(text, WORDS.top) && target)
    return done(copy.moved(target.title), [
      { op: 'move', id: target.id, after: null },
    ]);

  const grow = has(text, WORDS.wider) ? 1 : has(text, WORDS.narrower) ? -1 : 0;
  if (grow && target) {
    const width = /full|整行/.test(text) ? 'full' : step(target.width, grow);
    return done(copy.widened(target.title, copy.widths[width]), [
      { op: 'replace', id: target.id, card: { ...target, width } },
    ]);
  }

  const index = valueIndex(datasets);

  // With a data card selected, a request reshapes or filters that card.
  const selected = board.cards.find((c) => c.id === selectedId);
  if (selected && isDataCard(selected)) {
    const dataset = datasets.find((d) => d.id === selected.dataset);
    if (dataset) {
      const groupBy = 'groupBy' in selected ? selected.groupBy : undefined;
      const filters = mentionedFilters(text, dataset, index, groupBy);
      if (filters.length && (has(text, WORDS.only) || !wantsNewCard(text))) {
        const merged = [
          ...selected.filters.filter(
            (f) => !filters.some((n) => n.field === f.field),
          ),
          ...filters,
        ];
        const card = { ...selected, filters: merged } as Card;
        return done(
          copy.filtered(
            selected.title,
            filters.map((f) => f.equals).join(', '),
          ),
          [{ op: 'replace', id: selected.id, card }],
        );
      }
      if (has(text, WORDS.undoFilter) && selected.filters.length) {
        return done(copy.unfiltered(selected.title), [
          {
            op: 'replace',
            id: selected.id,
            card: { ...selected, filters: [] },
          },
        ]);
      }
      const reshaped = reshape(text, selected, dataset);
      if (reshaped)
        return done(
          copy.reshaped(
            selected.title,
            copy.kinds[reshaped.kind as DataCard['kind']],
          ),
          [{ op: 'replace', id: selected.id, card: reshaped }],
        );
    }
  }

  // "everything" or 全部 inside an ordinary chart request ("全部照片的每月紀錄") is not an ask
  // for the whole starter board: only a request that names no field, chart kind or value is.
  if (
    has(text, WORDS.overview) &&
    !mentionedField(text, datasets[0]!) &&
    !pickKind(text) &&
    !mentionedFilters(text, datasets[0]!, index).length
  ) {
    const cards = starterCards(board, datasets, locale);
    let after: string | null | undefined = board.cards.at(-1)?.id;
    const ops: BoardOp[] = cards.map((card) => {
      const op: BoardOp = { op: 'add', card, after: after ?? null };
      after = card.id;
      return op;
    });
    return done(copy.overview(cards.length), ops);
  }

  const card = newCard(text, board, datasets, index, locale);
  if (!card) return nothing(copy.unknown);
  return done(copy.added(card.title), [
    { op: 'add', card, after: selectedId ?? undefined },
  ]);
}

function wantsNewCard(text: string) {
  return (
    has(text, WORDS.trend) ||
    has(text, WORDS.share) ||
    has(text, WORDS.list) ||
    has(text, WORDS.stat) ||
    /\b(add|new|show|chart)\b|新增|加一張|加上|畫/.test(text)
  );
}

function pickKind(text: string): DataCard['kind'] | null {
  if (has(text, WORDS.trend)) return 'trend';
  if (has(text, WORDS.share)) return 'share';
  if (has(text, WORDS.list)) return 'list';
  if (has(text, WORDS.bars)) return 'bars';
  if (has(text, WORDS.stat)) return 'stat';
  return null;
}

/** The selected card redrawn as another kind, over the same rows. */
function reshape(text: string, card: DataCard, dataset: Dataset): Card | null {
  const kind = pickKind(text);
  if (
    !kind ||
    kind === card.kind ||
    (kind === 'stat' && !has(text, WORDS.stat))
  )
    return null;
  const common = {
    id: card.id,
    title: card.title,
    width: card.width,
    dataset: card.dataset,
    filters: card.filters,
  };
  const measure: Measure = 'measure' in card ? card.measure : { op: 'count' };
  const category =
    ('groupBy' in card &&
      dataset.fields.find((f) => f.name === card.groupBy && f.type !== 'month')
        ?.name) ||
    mentionedField(text, dataset, ['category', 'tags'])?.name ||
    dataset.fields.find((f) => f.type === 'category')?.name;
  const month = dataset.fields.find((f) => f.type === 'month')?.name;
  switch (kind) {
    case 'trend':
      return month
        ? { ...common, kind, groupBy: month, measure, months: 12 }
        : null;
    case 'bars':
      return category
        ? { ...common, kind, groupBy: category, measure, limit: 8 }
        : null;
    case 'share':
      return category
        ? { ...common, kind, groupBy: category, measure, limit: 5 }
        : null;
    case 'list':
      return {
        ...common,
        kind,
        columns: dataset.fields
          .filter((f) => f.type !== 'tags')
          .slice(0, 3)
          .map((f) => f.name),
        sortBy: month,
        limit: 6,
      };
    case 'stat':
      return { ...common, kind, measure };
  }
}

function newCard(
  text: string,
  board: Board,
  datasets: readonly Dataset[],
  index: ReturnType<typeof valueIndex>,
  locale: Locale,
): Card | null {
  const dataset = mentionedDataset(text, datasets) ?? datasets[0];
  if (!dataset) return null;
  const month = dataset.fields.find((f) => f.type === 'month');
  const group = mentionedField(text, dataset, ['category', 'tags']);
  let kind = pickKind(text);
  if (!kind && group) kind = 'bars';
  if (!kind) {
    // A bare value (“sea”, “notebooks”) or the dataset alone reads as “how many”.
    const filters = mentionedFilters(text, dataset, index);
    if (!filters.length && !mentionedDataset(text, datasets)) return null;
    kind = 'stat';
  }
  if (kind === 'stat' && group && !has(text, WORDS.distinct)) kind = 'bars';

  const filters = mentionedFilters(text, dataset, index, group?.name);
  const distinctField =
    has(text, WORDS.distinct) && group ? group.name : undefined;
  const measure: Measure =
    kind === 'stat' && distinctField
      ? { op: 'distinct', field: distinctField }
      : (dataset.defaultMeasure ?? { op: 'count' });
  const groupBy =
    kind === 'trend'
      ? month?.name
      : kind === 'bars' || kind === 'share'
        ? (group ?? dataset.fields.find((f) => f.type === 'category'))?.name
        : undefined;
  if ((kind === 'trend' || kind === 'bars' || kind === 'share') && !groupBy)
    return null;

  const title = titleFor(locale, dataset, kind, groupBy, filters, measure);
  const common = {
    id: freshId(board, title),
    title,
    dataset: dataset.id,
    filters,
  };
  switch (kind) {
    case 'stat':
      return { ...common, kind, width: 'quarter', measure };
    case 'trend':
      return {
        ...common,
        kind,
        width: 'half',
        groupBy: groupBy!,
        measure,
        months: 12,
      };
    case 'bars':
      return {
        ...common,
        kind,
        width: 'third',
        groupBy: groupBy!,
        measure,
        limit: 8,
      };
    case 'share':
      return {
        ...common,
        kind,
        width: 'half',
        groupBy: groupBy!,
        measure,
        limit: 5,
      };
    case 'list':
      return {
        ...common,
        kind,
        width: 'full',
        columns: dataset.fields
          .filter((f) => f.type !== 'tags')
          .slice(0, 3)
          .map((f) => f.name),
        sortBy: month?.name,
        limit: 6,
      };
  }
}

/** The rule planner as a `Planner`. */
export const rulePlanner: Planner = async (request) => planWithRules(request);
