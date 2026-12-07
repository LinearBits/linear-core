// @vitest-environment happy-dom
// A DOM is present so the DOMPurify branch runs. happy-dom is not a browser,
// though: DOMPurify never reaches an <svg> child's attributes there (an
// `onload` survives it), so the guarantee these tests can actually pin is the
// deterministic regex floor that runs first in every environment. The
// `without a DOM` block pins that floor directly; the DOMPurify configuration
// and hook are pinned through their call arguments and were checked in a real
// Chromium.
import DOMPurify from 'dompurify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sanitizeSvg } from './sanitizeSvg';

describe('sanitizeSvg', () => {
  it('preserves benign svg fragment markup (glyphs keep rendering)', () => {
    const out = sanitizeSvg('<path d="M4 4 L20 20" stroke="currentColor"/><circle cx="8" cy="8" r="3"/>');
    expect(out).toContain('<path');
    expect(out).toContain('d="M4 4 L20 20"');
    expect(out).toContain('<circle');
  });

  it('strips <script> elements', () => {
    const out = sanitizeSvg('<path d="M0 0"/><script>alert(1)</script>');
    expect(out.toLowerCase()).not.toContain('<script');
    expect(out).toContain('<path');
  });

  it('strips inline event handlers', () => {
    const out = sanitizeSvg('<circle r="5" onload="steal()" onclick="x()"/>');
    expect(out.toLowerCase()).not.toContain('onload');
    expect(out.toLowerCase()).not.toContain('onclick');
    expect(out).toContain('<circle');
  });

  it('strips javascript: hrefs', () => {
    const out = sanitizeSvg('<a xlink:href="javascript:evil()"><path d="M0 0"/></a>');
    expect(out.toLowerCase()).not.toContain('javascript:');
  });

  it('returns empty string for empty input', () => {
    expect(sanitizeSvg('')).toBe('');
  });

  it('strips a <script> that never closes', () => {
    const out = sanitizeSvg('<path d="M0 0"/><script src="https://evil.test/x.js">');
    expect(out.toLowerCase()).not.toContain('<script');
    expect(out).not.toContain('evil.test');
    expect(out).toContain('<path');
  });

  it('strips <foreignObject> (html-in-svg escape hatch), closed or not', () => {
    const closed = sanitizeSvg('<foreignObject><body onload="x()">hi</body></foreignObject>');
    expect(closed.toLowerCase()).not.toContain('foreignobject');

    const unclosed = sanitizeSvg('<path d="M0 0"/><foreignObject width="99">');
    expect(unclosed.toLowerCase()).not.toContain('foreignobject');
    expect(unclosed).toContain('<path');
  });

  it('strips an event handler separated by / instead of whitespace', () => {
    const out = sanitizeSvg('<circle r="5"/onload="steal()"/>');
    expect(out.toLowerCase()).not.toContain('onload');
    expect(out.toLowerCase()).not.toContain('steal');
  });

  it('strips unquoted and entity-obfuscated javascript: urls', () => {
    const unquoted = sanitizeSvg('<a href=javascript:evil()><path d="M0 0"/></a>');
    expect(unquoted.toLowerCase()).not.toContain('javascript');

    const entity = sanitizeSvg('<a xlink:href="&#106;avascript:evil()"><path d="M0 0"/></a>');
    expect(entity.toLowerCase()).not.toContain('evil');

    const spaced = sanitizeSvg('<a href="java\tscript:evil()"><path d="M0 0"/></a>');
    expect(spaced.toLowerCase()).not.toContain('evil');
  });

  it('strips data:text/html and data:image/svg+xml urls', () => {
    const html = sanitizeSvg('<a href="data:text/html;base64,PHNjcmlwdD4="><path d="M0 0"/></a>');
    expect(html.toLowerCase()).not.toContain('data:text/html');

    const nested = sanitizeSvg('<image href="data:image/svg+xml;base64,PHN2Zz4="/>');
    expect(nested.toLowerCase()).not.toContain('data:image/svg+xml');
  });

  it('strips <use> pointing at a remote document but keeps same-document refs', () => {
    // An external `<use>` fetches and inlines markup we never sanitized.
    const remote = sanitizeSvg('<use href="https://evil.test/x.svg#a"/><path d="M0 0"/>');
    expect(remote.toLowerCase()).not.toContain('<use');
    expect(remote).not.toContain('evil.test');
    expect(remote).toContain('<path');

    const local = sanitizeSvg('<use href="#glyph-a"/>');
    expect(local.toLowerCase()).toContain('<use');
    expect(local).toContain('#glyph-a');
  });

  it('strips <use xlink:href> pointing at a remote document', () => {
    const out = sanitizeSvg('<use xlink:href="//evil.test/x.svg#a"/>');
    expect(out.toLowerCase()).not.toContain('<use');
    expect(out).not.toContain('evil.test');
  });
});

describe('sanitizeSvg without a DOM (the deterministic floor)', () => {
  beforeEach(() => {
    vi.stubGlobal('window', undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps benign glyph markup byte for byte', () => {
    const glyph = '<path d="M4 4 L20 20" stroke="currentColor"/><circle cx="8" cy="8" r="3"/>';
    expect(sanitizeSvg(glyph)).toBe(glyph);
  });

  it('strips <style>: inline SVG style is document-global and @import fetches remote CSS', () => {
    const closed = sanitizeSvg(
      '<style>@import url(https://evil.test/x.css);body{display:none}</style><path d="M0 0"/>',
    );
    expect(closed.toLowerCase()).not.toContain('<style');
    expect(closed).not.toContain('evil.test');
    expect(closed).not.toContain('display:none');
    expect(closed).toContain('<path');

    const withAttrs = sanitizeSvg('<STYLE type="text/css">*{x:y}</STYLE ><path d="M0 0"/>');
    expect(withAttrs.toLowerCase()).not.toContain('style');
    expect(withAttrs).toContain('<path');

    const unclosed = sanitizeSvg('<path d="M0 0"/><style>@import url(https://evil.test/x.css);');
    expect(unclosed.toLowerCase()).not.toContain('<style');
  });

  it('does not let a stripped on* attribute splice a <style> back together', () => {
    const out = sanitizeSvg(
      '<sty onx="a"le>@import url(https://evil.test/x.css);</sty onx="a"le><path d="M0 0"/>',
    );
    expect(out.toLowerCase()).not.toContain('<style');
    expect(out).not.toContain('evil.test');
    expect(out).toContain('<path');
  });

  it('does not let a stripped on* attribute splice a <script> or <foreignObject> back together', () => {
    const script = sanitizeSvg('<scr onx="a"ipt>alert(1)</scr onx="a"ipt><path d="M0 0"/>');
    expect(script.toLowerCase()).not.toContain('<script');
    expect(script).toContain('<path');

    const foreign = sanitizeSvg('<foreign onx="a"Object><body>hi</body></foreign onx="a"Object>');
    expect(foreign.toLowerCase()).not.toContain('foreignobject');
  });

  it('strips an event handler that directly follows a quoted attribute value', () => {
    const out = sanitizeSvg('<circle r="5"onload="steal()"/>');
    expect(out.toLowerCase()).not.toContain('onload');
    expect(out).not.toContain('steal');
    expect(out).toContain('r="5"');
  });

  it('refuses markup it cannot settle instead of returning a half-stripped result', () => {
    // Every layer splices a <script> back together once the one inside it is gone,
    // so a pass strips exactly one layer and the markup stays linear in its depth.
    const layered = (depth: number) =>
      `${'<scr'.repeat(depth)}<script>x</script>${'ipt>'.repeat(depth)}`;
    expect(sanitizeSvg(layered(40))).toBe('');
    expect(sanitizeSvg(layered(2)).toLowerCase()).not.toContain('<script');
  });

  it.each([
    '<image href="https://evil.test/t.png" width="5" height="5"/>',
    '<image xlink:href="https://evil.test/t.png" width="5" height="5"/>',
    '<image href="//evil.test/t.png"/>',
    '<image href=https://evil.test/t.png />',
    '<image href="  https://evil.test/t.png"/>',
    '<image href="&#104;ttps://evil.test/t.png"/>',
    '<IMAGE HREF="https://evil.test/t.png"/>',
    '<filter id="f"><feImage href="https://evil.test/t.png"/></filter>',
    '<filter id="f"><feImage xlink:href="https://evil.test/t.png"/></filter>',
    '<a href="https://evil.test/login"><text>x</text></a>',
    '<a xlink:href="https://evil.test/login"><text>x</text></a>',
  ])('drops a reference that leaves the document: %s', (markup) => {
    const out = sanitizeSvg(markup);
    expect(out).not.toContain('evil.test');
    expect(out.toLowerCase()).not.toMatch(/href\s*=/);
  });

  it('keeps the element when it only loses its remote reference', () => {
    expect(sanitizeSvg('<image href="https://evil.test/t.png" width="5"/>')).toContain('<image');
    expect(sanitizeSvg('<a href="https://evil.test"><text>x</text></a>')).toContain(
      '<text>x</text>',
    );
  });

  it('keeps same-document references', () => {
    expect(sanitizeSvg('<a href="#top"><text>x</text></a>')).toContain('href="#top"');
    expect(sanitizeSvg('<use href="#glyph-a"/>')).toContain('href="#glyph-a"');
    expect(sanitizeSvg('<use xlink:href="#glyph-a"/>')).toContain('xlink:href="#glyph-a"');
  });
});

describe('sanitizeSvg DOMPurify pass', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('forbids <style> in the DOMPurify configuration as well', () => {
    const sanitize = vi.spyOn(DOMPurify, 'sanitize');
    sanitizeSvg('<path d="M0 0"/>');
    const config = sanitize.mock.calls[0]?.[1] as { FORBID_TAGS?: string[] } | undefined;
    // DOMPurify lower-cases the names it is given.
    expect(config?.FORBID_TAGS?.map((tag) => tag.toLowerCase())).toEqual(
      expect.arrayContaining(['script', 'foreignobject', 'style']),
    );
  });

  it('drops any href that is not a same-document reference, only while sanitizing', () => {
    const addHook = vi.spyOn(DOMPurify, 'addHook');
    const removeHook = vi.spyOn(DOMPurify, 'removeHook');
    sanitizeSvg('<path d="M0 0"/>');

    const added = addHook.mock.calls.find(([name]) => name === 'uponSanitizeAttribute');
    const hook = added?.[1] as
      | ((node: Element, event: { attrName: string; attrValue: string; keepAttr: boolean }) => void)
      | undefined;
    expect(hook).toBeTypeOf('function');
    // The shared DOMPurify instance also sanitizes lesson HTML, so the hook must not outlive the call.
    expect(removeHook).toHaveBeenCalledWith('uponSanitizeAttribute', hook);

    const keeps = (attrName: string, attrValue: string) => {
      const event = { attrName, attrValue, keepAttr: true };
      hook?.call(DOMPurify, document.createElement('image'), event);
      return event.keepAttr;
    };
    expect(keeps('href', 'https://evil.test/t.png')).toBe(false);
    expect(keeps('xlink:href', 'https://evil.test/t.png')).toBe(false);
    expect(keeps('href', '//evil.test/t.png')).toBe(false);
    expect(keeps('href', '\u0001https://evil.test/t.png')).toBe(false);
    expect(keeps('href', '#glyph-a')).toBe(true);
    expect(keeps('xlink:href', '#glyph-a')).toBe(true);
    expect(keeps('fill', 'https://not-a-reference')).toBe(true);
  });

  it('removes its hook even when DOMPurify throws', () => {
    vi.spyOn(DOMPurify, 'sanitize').mockImplementation(() => {
      throw new Error('boom');
    });
    const removeHook = vi.spyOn(DOMPurify, 'removeHook');
    expect(() => sanitizeSvg('<path d="M0 0"/>')).toThrow('boom');
    expect(removeHook).toHaveBeenCalledWith('uponSanitizeAttribute', expect.any(Function));
  });
});
