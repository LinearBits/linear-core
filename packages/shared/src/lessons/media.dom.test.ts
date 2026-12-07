// @vitest-environment happy-dom
// The DOMPurify branch of sanitizeLessonHtml, which `media.test.ts` (no DOM)
// never reaches. happy-dom is not a browser: DOMPurify cannot read element names
// there and drops the outermost element, so output assertions here would pass or
// fail for the wrong reason. These tests pin what holds in both: what the
// pre-pass hands DOMPurify, and the configuration DOMPurify is given.
import DOMPurify from 'dompurify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sanitizeLessonHtml } from './media';

describe('sanitizeLessonHtml with a DOM', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not let a stripped on* attribute splice a <style> back together', () => {
    const out = sanitizeLessonHtml(
      '<p>x</p><sty onx="a"le>@import url(https://evil.example/x.css);*{display:none}</sty onx="a"le>',
    );
    expect(out).not.toMatch(/<\/?style/i);
    expect(out).not.toContain('@import');
    expect(out).not.toContain('evil.example');
  });

  it('forbids <style> in the DOMPurify configuration as well', () => {
    const sanitize = vi.spyOn(DOMPurify, 'sanitize');
    sanitizeLessonHtml('<p>x</p>');
    const config = sanitize.mock.calls[0]?.[1] as { FORBID_TAGS?: string[] } | undefined;
    // DOMPurify lower-cases the names it is given.
    expect(config?.FORBID_TAGS?.map((tag) => tag.toLowerCase())).toContain('style');
  });
});
