import { describe, expect, it } from 'vitest';
import { blockRegistry, getBlockPlugin } from './registry';

describe('blockRegistry', () => {
  it('includes the planned marketing blocks', () => {
    const ids = blockRegistry.map((p) => p.id);
    expect(ids).toEqual(
      expect.arrayContaining(['hero', 'text', 'cta', 'featureGrid', 'faq', 'codeSnippet', 'image', 'container']),
    );
  });

  it('resolves plugins by id', () => {
    expect(getBlockPlugin('faq')?.title).toBe('FAQ');
    expect(getBlockPlugin('missing')).toBeUndefined();
  });
});
