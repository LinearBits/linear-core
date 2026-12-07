import { describe, expect, it } from 'vitest';
import {
  isHttpsUrl,
  isLessonImageUrl,
  isLessonEmbedProvider,
  isSafeEmbedUrl,
  sanitizeLessonHtml,
} from './media';

describe('isHttpsUrl', () => {
  it('accepts https and rejects everything else', () => {
    expect(isHttpsUrl('https://cdn.example.com/a.png')).toBe(true);
    expect(isHttpsUrl('http://cdn.example.com/a.png')).toBe(false);
    expect(isHttpsUrl('javascript:alert(1)')).toBe(false);
    expect(isHttpsUrl('/relative.png')).toBe(false);
  });
});

describe('isLessonImageUrl', () => {
  it('keeps uploaded images portable and rejects other relative paths', () => {
    const uploaded = `/api/learn/scene-images/${'a'.repeat(64)}.webp`;
    expect(isLessonImageUrl(uploaded)).toBe(true);
    expect(isLessonImageUrl('https://cdn.example.com/a.png')).toBe(true);
    expect(isLessonImageUrl('/api/admin/memory-scene-images')).toBe(false);
    expect(isLessonImageUrl('/api/learn/scene-images/../../secret')).toBe(false);
    expect(isLessonImageUrl('http://cdn.example.com/a.png')).toBe(false);
  });
});

describe('isSafeEmbedUrl', () => {
  it('allowlists provider hosts', () => {
    expect(isSafeEmbedUrl('https://www.youtube.com/embed/abc', 'youtube')).toBe(true);
    expect(isSafeEmbedUrl('https://www.youtube-nocookie.com/embed/abc', 'youtube')).toBe(true);
    expect(isSafeEmbedUrl('https://evil.com/embed/abc', 'youtube')).toBe(false);
    expect(isSafeEmbedUrl('http://www.youtube.com/embed/abc', 'youtube')).toBe(false);
  });

  it('rejects unknown providers', () => {
    expect(isLessonEmbedProvider('youtube')).toBe(true);
    expect(isLessonEmbedProvider('myspace')).toBe(false);
    expect(isSafeEmbedUrl('https://player.vimeo.com/video/1', 'myspace')).toBe(false);
  });
});

describe('sanitizeLessonHtml', () => {
  it('treats out-of-range numeric entities as junk instead of throwing', () => {
    expect(() =>
      sanitizeLessonHtml('<a href="&#99999999;x">a</a><a href="&#xFFFFFFF;y">b</a>'),
    ).not.toThrow();
  });

  it('strips scripts and handlers without a browser DOM', () => {
    const out = sanitizeLessonHtml(
      '<p onclick="x()">Hi</p><img src="y"onerror="alert(1)"><a title="><img src=x onerror=alert(1)>" href="https://example.com">link</a><script>alert(1)</script><a href="javascript:evil()">x</a>',
    );
    expect(out).not.toMatch(/<script/i);
    expect(out).not.toMatch(/onclick/i);
    expect(out).not.toMatch(/onerror/i);
    expect(out).not.toMatch(/<img/i);
    expect(out).not.toMatch(/javascript:/i);
    expect(out).toContain('<a href="https://example.com">link</a>');
  });

  it('strips unclosed scripts and document chrome tags', () => {
    const out = sanitizeLessonHtml(
      '<p>Hi</p><script>alert(1)<base href="https://evil.test"><meta http-equiv="refresh" content="0">',
    );
    expect(out).not.toMatch(/<script/i);
    expect(out).not.toMatch(/<base/i);
    expect(out).not.toMatch(/<meta/i);
  });

  it('strips javascript: href bypasses (entities, whitespace, case)', () => {
    const cases = [
      '<a href="javascript:alert(1)">x</a>',
      '<a href="JAVASCRIPT:alert(1)">x</a>',
      '<a href=" java\tscript:alert(1)">x</a>',
      '<a href="javascript&colon;alert(1)">x</a>',
      "<a href='javascript:alert(1)'>x</a>",
      '<a href=javascript:alert(1)>x</a>',
      '<img src="javascript:alert(1)">',
      '<a xlink:href="javascript:alert(1)">x</a>',
    ];
    for (const html of cases) {
      const out = sanitizeLessonHtml(html);
      expect(out, html).not.toMatch(/javascript/i);
      expect(out, html).not.toMatch(/alert\s*\(/i);
    }
  });

  it('keeps ordinary lesson markup', () => {
    const html =
      '<p>Hi <strong>there</strong>, see <a href="https://example.com/x">the docs</a>.</p>';
    expect(sanitizeLessonHtml(html)).toBe(html);
  });

  it('does not let a stripped on* attribute splice a <style> back together', () => {
    // `<sty onx="a"le>` is not a <style> until the handler is removed. The css must
    // go with the element, not survive as text or as a real stylesheet.
    const out = sanitizeLessonHtml(
      '<p>x</p><sty onx="a"le>@import url(https://evil.example/x.css);*{display:none}</sty onx="a"le>',
    );
    expect(out).not.toMatch(/<\/?style/i);
    expect(out).not.toContain('@import');
    expect(out).not.toContain('evil.example');
    expect(out).toContain('<p>x</p>');
  });

  it('does not let a stripped on* attribute splice a <script> or <iframe> back together', () => {
    const script = sanitizeLessonHtml('<p>x</p><scr onx="a"ipt>alert(1)</scr onx="a"ipt>');
    expect(script).not.toMatch(/<script/i);
    expect(script).not.toContain('alert(1)');

    const frame = sanitizeLessonHtml(
      '<p>x</p><ifr onx="a"ame src="https://evil.example"></ifr onx="a"ame>',
    );
    expect(frame).not.toMatch(/<iframe/i);
    expect(frame).not.toContain('evil.example');
  });

  it('refuses markup it cannot settle instead of returning a half-stripped result', () => {
    // Every layer splices a <script> back together once the one inside it is gone,
    // so a pass strips exactly one layer and the markup stays linear in its depth.
    const layered = (depth: number) =>
      `${'<scr'.repeat(depth)}<script>x</script>${'ipt>'.repeat(depth)}`;
    expect(sanitizeLessonHtml(layered(40))).toBe('');
    expect(sanitizeLessonHtml(layered(2))).not.toMatch(/<script/i);
  });
});
