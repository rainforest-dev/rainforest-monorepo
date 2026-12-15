// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useRelayout } from './motion';

/** Places each node by its order in the list: the first at the top. */
function List({ order }: { order: string[] }) {
  const frame = useRef<HTMLDivElement>(null);
  useRelayout(frame);
  return (
    <div ref={frame}>
      {order.map((id) => (
        <p key={id} data-view-node={id}>
          {id}
        </p>
      ))}
    </div>
  );
}

describe('useRelayout', () => {
  afterEach(() => vi.restoreAllMocks());

  it('glides a named node from its old place to its new one', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: Element) {
        const index = this.parentElement
          ? [...this.parentElement.children].indexOf(this)
          : 0;
        return {
          left: 0,
          top: this.hasAttribute('data-view-node') ? index * 20 : 0,
        } as DOMRect;
      },
    );
    const glides: { id: string; from: unknown }[] = [];
    (Element.prototype as unknown as { animate: unknown }).animate = function (
      this: Element,
      frames: Keyframe[],
    ) {
      glides.push({
        id: this.getAttribute('data-view-node')!,
        from: frames[0]?.translate,
      });
      // A stand-in animation: only its finish and cancel handlers are set.
      return { cancel: vi.fn(), onfinish: null, oncancel: null };
    };
    const { rerender } = render(<List order={['a', 'b']} />);
    expect(glides).toEqual([]);
    rerender(<List order={['b', 'a']} />);
    expect(glides).toEqual([
      { id: 'b', from: '0px 20px' },
      { id: 'a', from: '0px -20px' },
    ]);
    vi.unstubAllGlobals();
  });

  it('moves nothing for a reader who asked for less motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const animate = vi.fn();
    (Element.prototype as unknown as { animate: unknown }).animate = animate;
    const { rerender } = render(<List order={['a', 'b']} />);
    rerender(<List order={['b', 'a']} />);
    expect(animate).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
