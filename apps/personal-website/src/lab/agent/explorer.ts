/** One record of the profile, as the lab's explorer lists it. */
export interface LabItem {
  id: string;
  kind: 'work' | 'education' | 'project';
  title: string;
  organization: string;
  /** The year it started, for the list and the order. */
  year: number;
  /** `2021 – 2023`, `2024 – now`, or just the start year for a project. */
  period: string;
  technologies: string[];
  /** A page of its own on this site, when it has one. */
  href?: string;
}

export const LAB_ALL = 'all';
export const LAB_SECTIONS = ['all', 'work', 'education', 'project'] as const;
export const LAB_ORDERS = ['newest', 'oldest'] as const;
export type LabSection = (typeof LAB_SECTIONS)[number];
export type LabOrder = (typeof LAB_ORDERS)[number];

export interface LabState {
  section: LabSection;
  search: string;
  /** A technology name, or `LAB_ALL`. */
  technology: string;
  order: LabOrder;
}

export const LAB_INITIAL: LabState = {
  section: 'all',
  search: '',
  technology: LAB_ALL,
  order: 'newest',
};

export const isLabSection = (value: unknown): value is LabSection =>
  LAB_SECTIONS.includes(value as LabSection);
export const isLabOrder = (value: unknown): value is LabOrder =>
  LAB_ORDERS.includes(value as LabOrder);

const fold = (text: string) => text.normalize('NFKC').toLowerCase();

/** Every technology the items name, most used first. */
export function labTechnologies(items: readonly LabItem[]): string[] {
  const counts = new Map<string, number>();
  for (const item of items)
    for (const technology of item.technologies)
      counts.set(technology, (counts.get(technology) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([technology]) => technology);
}

/** The items the controls leave, in the chosen order. Every word of the search must appear. */
export function labRows(items: readonly LabItem[], state: LabState): LabItem[] {
  const words = fold(state.search).split(/\s+/).filter(Boolean);
  return items
    .filter((item) => {
      if (state.section !== 'all' && item.kind !== state.section) return false;
      if (
        state.technology !== LAB_ALL &&
        !item.technologies.includes(state.technology)
      )
        return false;
      const text = fold(`${item.title} ${item.organization}`);
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) =>
      state.order === 'newest' ? b.year - a.year : a.year - b.year,
    );
}
