import { act, fireEvent, render, screen } from '@testing-library/react';

import { rulePlanner } from '../core';
import { EMPTY, ITEMS } from '../core/test.fixture';
import { DashboardStudio } from './DashboardStudio';

Element.prototype.scrollIntoView ??= () => undefined;

const ask = async (text: string) => {
  fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  });
};

const cards = () =>
  [...document.querySelectorAll('[data-card]')].map((el) => [
    el.getAttribute('data-card'),
    el.getAttribute('data-change'),
  ]);

describe('DashboardStudio', () => {
  beforeEach(() => localStorage.clear());

  it('previews a proposal on the board and changes nothing until Apply', async () => {
    render(
      <DashboardStudio
        initialBoard={EMPTY}
        datasets={[ITEMS]}
        planner={rulePlanner}
        storageKey="t"
      />,
    );
    await ask('top creators');
    expect(cards()).toEqual([['items-by-creator', 'added']]);
    expect(screen.getByText('Add “Items by creator”.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(cards()).toEqual([['items-by-creator', null]]);
    expect(JSON.parse(localStorage.getItem('t') ?? '{}').cards).toHaveLength(1);
  });

  it('drops a discarded proposal and undoes an applied one', async () => {
    render(
      <DashboardStudio
        initialBoard={EMPTY}
        datasets={[ITEMS]}
        planner={rulePlanner}
      />,
    );
    await ask('top creators');
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(cards()).toEqual([]);

    await ask('items per month');
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(cards()).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(cards()).toEqual([]);
  });

  it('aims a request at the selected card', async () => {
    render(
      <DashboardStudio
        initialBoard={EMPTY}
        datasets={[ITEMS]}
        planner={rulePlanner}
      />,
    );
    await ask('items per month');
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Select Items per month' }),
    );
    await ask('only notebooks');
    expect(
      screen.getByText('Show only notebooks in “Items per month”.'),
    ).toBeTruthy();
    expect(cards()).toEqual([['items-per-month', 'changed']]);
  });

  it('ignores a saved board that no longer fits the data', () => {
    localStorage.setItem(
      'k',
      JSON.stringify({
        ...EMPTY,
        cards: [
          {
            kind: 'stat',
            id: 'x',
            title: 'X',
            width: 'third',
            dataset: 'gone',
            filters: [],
            measure: { op: 'count' },
          },
        ],
      }),
    );
    render(
      <DashboardStudio
        initialBoard={EMPTY}
        datasets={[ITEMS]}
        planner={rulePlanner}
        storageKey="k"
      />,
    );
    expect(cards()).toEqual([]);
  });
});
