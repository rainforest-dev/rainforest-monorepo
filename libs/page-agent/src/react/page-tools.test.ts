import { createAgent } from '@ui-sdk/react/agent';
import type { UIMessage } from 'ai';
import { describe, expect, it } from 'vitest';

import { resendAfterPageTools, runPageTool } from './page-tools';

const reply = (...parts: UIMessage['parts']): UIMessage[] => [
  { id: 'u1', role: 'user', parts: [{ type: 'text', text: 'hi' }] },
  { id: 'a1', role: 'assistant', parts },
];

const done = (name: string) =>
  ({
    type: `tool-${name}`,
    toolCallId: `${name}-1`,
    state: 'output-available',
    input: {},
    output: {},
  }) as UIMessage['parts'][number];

describe('resendAfterPageTools', () => {
  it('sends again once the browser answered a page tool', () => {
    expect(
      resendAfterPageTools({
        messages: reply({ type: 'step-start' }, done('snapshot')),
      }),
    ).toBe(true);
  });

  it('stays put when the last step only ran server tools', () => {
    expect(
      resendAfterPageTools({
        messages: reply(
          { type: 'step-start' },
          done('snapshot'),
          { type: 'step-start' },
          done('get_projects'),
        ),
      }),
    ).toBe(false);
  });
});

describe('runPageTool', () => {
  it('turns a thrown failure into the error text for the model', async () => {
    const agent = {
      act: () => Promise.reject(new Error('page went away')),
    } as unknown as ReturnType<typeof createAgent>;
    expect(await runPageTool(agent, 'act', { steps: [] })).toEqual({
      state: 'output-error',
      errorText: 'page went away',
    });
  });

  it('reads the page for snapshot', async () => {
    const outcome = await runPageTool(createAgent(), 'snapshot', {});
    expect(outcome).toMatchObject({ state: 'output-available' });
  });
});
