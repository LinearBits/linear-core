/**
 * @vitest-environment happy-dom
 */
import { useState } from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockPlugin } from './types';

const hookPlugin: BlockPlugin = {
  id: 'stateful',
  title: 'Stateful',
  description: 'Block plugin that owns React state.',
  defaultData: {},
  Renderer: ({ data }) => {
    const [count] = useState(0);
    return <p>{`${String(data.label ?? '')}:${count}`}</p>;
  },
};

vi.mock('./registry', () => ({
  getBlockPlugin: (id: string) => (id === 'stateful' ? hookPlugin : undefined),
  blockRegistry: [hookPlugin],
}));

const { PageRenderer } = await import('./PageRenderer');

function node(id: string) {
  return { id, pluginId: 'stateful', data: { label: id } };
}

describe('PageRenderer', () => {
  afterEach(() => cleanup());

  /**
   * Calling `plugin.Renderer(...)` inline attributes every hook inside a block
   * plugin to PageRenderer's own fiber, so removing a block changes PageRenderer's
   * hook count and React tears the whole page down.
   */
  it('gives each block its own fiber so a plugin may use hooks', () => {
    const view = render(<PageRenderer nodes={[node('a'), node('b')]} />);
    expect(view.container.textContent).toBe('a:0b:0');

    expect(() => view.rerender(<PageRenderer nodes={[node('a')]} />)).not.toThrow();
    expect(view.container.textContent).toBe('a:0');
  });

  it('still reports unknown plugins', () => {
    const view = render(<PageRenderer nodes={[{ id: 'x', pluginId: 'nope', data: {} }]} />);
    expect(view.container.textContent).toContain('Unknown block: nope');
  });
});
