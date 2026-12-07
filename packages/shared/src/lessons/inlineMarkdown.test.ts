import { describe, expect, it } from 'vitest';
import {
  INLINE_MARKDOWN_TOKEN_KINDS,
  isLessonLinkHref,
  tokenizeInlineMarkdown,
  type InlineMarkdownToken,
} from './inlineMarkdown';

function kinds(text: string): string[] {
  return tokenizeInlineMarkdown(text).map((token) => token.kind);
}

function only(text: string): InlineMarkdownToken {
  const tokens = tokenizeInlineMarkdown(text);
  expect(tokens).toHaveLength(1);
  return tokens[0]!;
}

describe('tokenizeInlineMarkdown', () => {
  it('recognises every kind in the grammar', () => {
    expect(only('**bold**')).toMatchObject({ kind: 'bold', text: 'bold' });
    expect(only('_em_')).toMatchObject({ kind: 'em', text: 'em' });
    expect(only('`code`')).toMatchObject({ kind: 'code', text: 'code' });
    expect(only('==hot==')).toMatchObject({ kind: 'mark', text: 'hot' });
    expect(only('[docs](https://x.dev)')).toMatchObject({
      kind: 'link',
      text: 'docs',
      href: 'https://x.dev',
    });
    expect(only('plain')).toMatchObject({ kind: 'text', text: 'plain' });
    // Every declared kind is actually reachable.
    expect(new Set(INLINE_MARKDOWN_TOKEN_KINDS)).toEqual(
      new Set(kinds('plain **b** _i_ `c` ==m== [l](https://x.dev)')),
    );
  });

  it('keeps source order and covers the whole input', () => {
    const source = 'see **the** [docs](https://x.dev) now';
    const tokens = tokenizeInlineMarkdown(source);
    expect(tokens.map((t) => t.kind)).toEqual(['text', 'bold', 'text', 'link', 'text']);
    expect(tokens.map((t) => t.raw).join('')).toBe(source);
  });

  it('lets code spans win over markdown-looking characters inside them', () => {
    expect(kinds('`a_b_c`')).toEqual(['code']);
    expect(only('`a_b_c`').text).toBe('a_b_c');
    expect(kinds('Edge: `a_b` while _this_ is em.')).toEqual([
      'text',
      'code',
      'text',
      'em',
      'text',
    ]);
  });

  it('lets a link claim underscores in its href', () => {
    expect(only('[a](https://x.dev/a_b_c)')).toMatchObject({
      kind: 'link',
      href: 'https://x.dev/a_b_c',
    });
  });

  it('returns inner text strictly shorter than raw, so nesting terminates', () => {
    for (const source of ['**b**', '_i_', '==m==', '`c`']) {
      const token = only(source);
      expect(token.text.length).toBeLessThan(token.raw.length);
    }
  });

  it('returns nothing for empty input', () => {
    expect(tokenizeInlineMarkdown('')).toEqual([]);
  });
});

describe('isLessonLinkHref', () => {
  it('accepts the protocols persisted lesson HTML already allows', () => {
    expect(isLessonLinkHref('https://x.dev')).toBe(true);
    // The defect this module was written for: plain http used to be a link in the
    // editor and literal square-bracket text on the lesson page.
    expect(isLessonLinkHref('http://example.org/a')).toBe(true);
    expect(isLessonLinkHref('mailto:hi@x.dev')).toBe(true);
    expect(isLessonLinkHref('  https://x.dev  ')).toBe(true);
  });

  it('rejects script and data URIs, including whitespace-smuggled ones', () => {
    expect(isLessonLinkHref('javascript:alert(1)')).toBe(false);
    expect(isLessonLinkHref(' javascript:alert(1)')).toBe(false);
    expect(isLessonLinkHref('java\nscript:alert(1)')).toBe(false);
    expect(isLessonLinkHref('java\tscript:alert(1)')).toBe(false);
    expect(isLessonLinkHref('JavaScript:alert(1)')).toBe(false);
    expect(isLessonLinkHref('vbscript:msgbox(1)')).toBe(false);
    expect(isLessonLinkHref('data:text/html,<script>')).toBe(false);
  });

  it('rejects relative and malformed hrefs', () => {
    expect(isLessonLinkHref('/docs')).toBe(false);
    expect(isLessonLinkHref('docs')).toBe(false);
    expect(isLessonLinkHref('')).toBe(false);
  });
});

describe('unfollowable links', () => {
  it('degrade to the literal source rather than a bare label', () => {
    const token = only('[click](javascript:void 0)');
    expect(token.kind).toBe('text');
    expect(token.text).toBe('[click](javascript:void 0)');
    expect(only('[home](/docs)')).toMatchObject({ kind: 'text', text: '[home](/docs)' });
  });
});
