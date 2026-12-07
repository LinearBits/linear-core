/**
 * @vitest-environment happy-dom
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PageRenderer } from './PageRenderer';
import type { BlockNode } from './types';

function renderBlock(node: BlockNode) {
  return render(<PageRenderer nodes={[node]} />);
}

/**
 * `/pages` and `/pricing` render CMS-authored block data on public, unauthenticated
 * surfaces. An href of `javascript:...` stored by anyone with editor access would
 * execute for every visitor, so the renderers must never pass one through.
 */
describe('block renderer URL safety', () => {
  afterEach(() => cleanup());

  const HOSTILE = 'javascript:alert(document.cookie)';

  it('refuses a javascript: hero call-to-action', () => {
    const { container } = renderBlock({
      id: 'n1',
      pluginId: 'hero',
      data: { title: 'T', ctaLabel: 'Go', ctaHref: HOSTILE },
    });
    expect(container.querySelector('a')?.getAttribute('href')).toBe('#');
  });

  it('refuses a javascript: cta link', () => {
    const { container } = renderBlock({
      id: 'n2',
      pluginId: 'cta',
      data: { label: 'Go', href: HOSTILE },
    });
    expect(container.querySelector('a')?.getAttribute('href')).toBe('#');
  });

  it('refuses javascript: and data: image sources', () => {
    const { container } = renderBlock({
      id: 'n3',
      pluginId: 'image',
      data: { src: HOSTILE, alt: 'x' },
    });
    expect(container.querySelector('img')?.hasAttribute('src')).toBe(false);
  });

  it('refuses protocol-relative and control-character smuggling', () => {
    const { container } = renderBlock({
      id: 'n4',
      pluginId: 'cta',
      data: { label: 'Go', href: 'java\nscript:alert(1)' },
    });
    expect(container.querySelector('a')?.getAttribute('href')).toBe('#');
  });

  it('refuses a backslash protocol-relative link', () => {
    for (const href of ['/\\evil.example', '/\t\\evil.example']) {
      const { container, unmount } = renderBlock({
        id: 'n7',
        pluginId: 'cta',
        data: { label: 'Go', href },
      });
      expect(container.querySelector('a')?.getAttribute('href'), href).toBe('#');
      unmount();
    }
  });

  it('keeps http, https, mailto and root-relative links', () => {
    for (const href of [
      'https://example.com/docs',
      'http://example.com',
      'mailto:hi@example.com',
      '/pricing',
      '/pages/system-design?ref=nav#top',
    ]) {
      const { container, unmount } = renderBlock({
        id: 'n5',
        pluginId: 'cta',
        data: { label: 'Go', href },
      });
      expect(container.querySelector('a')?.getAttribute('href'), href).toBe(href);
      unmount();
    }
  });

  it('keeps ordinary image sources', () => {
    const { container } = renderBlock({
      id: 'n6',
      pluginId: 'image',
      data: { src: 'https://placehold.co/800x400', alt: 'x' },
    });
    expect(container.querySelector('img')?.getAttribute('src')).toBe(
      'https://placehold.co/800x400',
    );
  });

  it('renders rich BlockEditor blocksJson inside textPlugin and falls back to body', () => {
    const blocksJson = JSON.stringify([
      { id: 'b1', type: 'heading-2', content: 'Block Heading' },
      { id: 'b2', type: 'paragraph', content: 'Rich paragraph content.' },
      { id: 'b3', type: 'bullet-list', content: 'Bullet point one' },
      { id: 'b4', type: 'code', content: 'const x = 1;', props: { language: 'ts' } },
    ]);
    const { container, unmount } = renderBlock({
      id: 'n8',
      pluginId: 'text',
      data: { body: 'Fallback body', blocksJson },
    });
    expect(container.textContent).toContain('Block Heading');
    expect(container.textContent).toContain('Rich paragraph content.');
    expect(container.textContent).toContain('Bullet point one');
    expect(container.textContent).toContain('const x = 1;');
    unmount();

    const fallback = renderBlock({
      id: 'n9',
      pluginId: 'text',
      data: { body: 'Plain fallback body' },
    });
    expect(fallback.container.textContent).toContain('Plain fallback body');
    fallback.unmount();
  });
});
