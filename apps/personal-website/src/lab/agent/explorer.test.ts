import { describe, expect, it } from 'vitest';

import {
  LAB_INITIAL,
  type LabItem,
  labRows,
  labTechnologies,
} from './explorer';

const items: LabItem[] = [
  {
    id: 'w1',
    kind: 'work',
    title: 'Frontend Engineer',
    organization: 'Harbor Labs',
    year: 2021,
    period: '2021 – 2023',
    technologies: ['react', 'typescript'],
  },
  {
    id: 'p1',
    kind: 'project',
    title: 'Tide Charts',
    organization: 'Harbor Labs',
    year: 2022,
    period: '2022',
    technologies: ['react', 'd3'],
    href: '/portfolio/tide-charts',
  },
  {
    id: 'e1',
    kind: 'education',
    title: 'BSc Computer Science',
    organization: 'Coast University',
    year: 2015,
    period: '2015 – 2019',
    technologies: [],
  },
];

describe('labRows', () => {
  it('lists everything newest first by default', () => {
    expect(labRows(items, LAB_INITIAL).map((item) => item.id)).toEqual([
      'p1',
      'w1',
      'e1',
    ]);
  });

  it('narrows by section, technology and every word of the search', () => {
    expect(
      labRows(items, { ...LAB_INITIAL, section: 'work' }).map((i) => i.id),
    ).toEqual(['w1']);
    expect(
      labRows(items, { ...LAB_INITIAL, technology: 'd3' }).map((i) => i.id),
    ).toEqual(['p1']);
    expect(
      labRows(items, { ...LAB_INITIAL, search: 'HARBOR tide' }).map(
        (i) => i.id,
      ),
    ).toEqual(['p1']);
  });

  it('turns the order around', () => {
    expect(
      labRows(items, { ...LAB_INITIAL, order: 'oldest' }).map((i) => i.id),
    ).toEqual(['e1', 'w1', 'p1']);
  });
});

describe('labTechnologies', () => {
  it('lists the most used first, then by name', () => {
    expect(labTechnologies(items)).toEqual(['react', 'd3', 'typescript']);
  });
});
