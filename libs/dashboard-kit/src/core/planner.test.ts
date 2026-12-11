import { createModelPlanner } from './planner';
import { rulePlanner } from './rules';
import type { Card } from './schema';
import { EMPTY, ITEMS } from './test.fixture';

describe('createModelPlanner', () => {
  it('rejects a cancelled request instead of answering with the rules', async () => {
    const controller = new AbortController();
    const fallback = vi.fn(rulePlanner);
    const planner = createModelPlanner(async () => {
      controller.abort();
      throw new DOMException('aborted', 'AbortError');
    }, fallback);
    await expect(
      planner({
        prompt: 'top creators',
        board: EMPTY,
        datasets: [ITEMS],
        signal: controller.signal,
      }),
    ).rejects.toThrow('aborted');
    expect(fallback).not.toHaveBeenCalled();
  });

  const card: Card = {
    kind: 'stat',
    id: 'm',
    title: 'M',
    width: 'quarter',
    dataset: 'items',
    filters: [],
    measure: { op: 'count' },
  };

  it('uses a valid model answer', async () => {
    const planner = createModelPlanner(
      async () => ({ summary: 'Add M.', ops: [{ op: 'add', card }] }),
      rulePlanner,
    );
    expect(
      await planner({ prompt: 'x', board: EMPTY, datasets: [ITEMS] }),
    ).toMatchObject({ source: 'model', summary: 'Add M.' });
  });

  it('falls back to the rules when the answer does not apply or the model throws', async () => {
    const bad = createModelPlanner(
      async () => ({ summary: 'x', ops: [{ op: 'remove', id: 'ghost' }] }),
      rulePlanner,
    );
    expect(
      await bad({ prompt: 'top creators', board: EMPTY, datasets: [ITEMS] }),
    ).toMatchObject({ source: 'rules' });
    const down = createModelPlanner(async () => {
      throw new Error('no model');
    }, rulePlanner);
    expect(
      await down({ prompt: 'top creators', board: EMPTY, datasets: [ITEMS] }),
    ).toMatchObject({ source: 'rules' });
  });
});
