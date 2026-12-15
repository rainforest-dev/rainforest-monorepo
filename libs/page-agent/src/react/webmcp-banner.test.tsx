// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { PageWebMcp } from './webmcp';
import { WEBMCP_BANNER_LABELS, WebMcpBanner } from './webmcp-banner';

const page = (over: Partial<PageWebMcp>): PageWebMcp => ({
  view: null,
  closeView: vi.fn(),
  activity: [],
  stopped: false,
  stop: vi.fn(),
  resume: vi.fn(),
  ...over,
});

afterEach(cleanup);

describe('WebMcpBanner', () => {
  it('stays out of the way until a browser agent does something', () => {
    const { container } = render(
      <WebMcpBanner page={page({})} labels={WEBMCP_BANNER_LABELS.en} />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('folds the calls into one line, says while one runs, and stops on a press', () => {
    const stop = vi.fn();
    render(
      <WebMcpBanner
        page={page({
          stop,
          activity: [
            { id: 1, tool: 'search_library', state: 'done', start: 0, end: 1 },
            { id: 2, tool: 'search_library', state: 'done', start: 1, end: 2 },
            { id: 3, tool: 'render', state: 'running', start: 2 },
          ],
        })}
        labels={{
          ...WEBMCP_BANNER_LABELS.en,
          tools: {
            ...WEBMCP_BANNER_LABELS.en.tools,
            search_library: 'Searched',
          },
        }}
      />,
    );
    const banner = screen.getByRole('status');
    expect(banner.dataset['state']).toBe('running');
    expect(banner.textContent).toContain(WEBMCP_BANNER_LABELS.en.working);
    expect(banner.querySelector('[data-webmcp-summary]')?.textContent).toBe(
      'Searched ×2・Drew a view',
    );
    // The bridge never sees the banner, so the agent cannot press its own stop.
    expect(banner.hasAttribute('data-agent-hidden')).toBe(true);
    act(() => screen.getByRole('button', { name: 'Stop' }).click());
    expect(stop).toHaveBeenCalled();
  });

  it('says the tools are taken back, and offers them again', () => {
    const resume = vi.fn();
    render(
      <WebMcpBanner
        page={page({ stopped: true, resume })}
        labels={WEBMCP_BANNER_LABELS.zh}
      />,
    );
    expect(screen.getByRole('status').textContent).toContain('已收回');
    act(() => screen.getByRole('button', { name: '重新開放' }).click());
    expect(resume).toHaveBeenCalled();
  });
});
