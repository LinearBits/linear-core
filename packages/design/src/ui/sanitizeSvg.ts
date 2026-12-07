import DOMPurify, { type UponSanitizeAttributeHook } from 'dompurify';

const SCRIPTY = /<script[\s\S]*?<\/script\s*>/gi;
const FOREIGN = /<foreignObject[\s\S]*?<\/foreignObject\s*>/gi;
// `<style>` is document-global even inside an inline SVG: it restyles the page
// around the glyph, and `@import` / `url()` make the browser fetch attacker URLs.
const STYLE = /<style[\s\S]*?<\/style\s*>/gi;
// A `<script src=…>`, `<foreignObject>` or `<style>` with no closing tag survives
// the paired strips above, and the browser happily runs/renders it anyway — so
// take a second pass at any lone tag of those kinds.
const SCRIPT_TAG = /<\/?script\b[^>]*>?/gi;
const FOREIGN_TAG = /<\/?foreignObject\b[^>]*>?/gi;
const STYLE_TAG = /<\/?style\b[^>]*>?/gi;
// `/` separates attributes in the HTML parser just like whitespace, and so does
// the quote that closes the previous value: `<circle r="5"/onload=…>` and
// `<circle r="5"onload=…>` both fire unless the separator class covers them.
const ON_ATTR = /[\s/"']on\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi;
const TAG = /<[a-zA-Z][^>]*>/g;
const ATTR = /([a-zA-Z_:][-\w:.]*)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/g;
const DANGEROUS_URI = /^(?:javascript:|vbscript:|data:text\/html|data:image\/svg\+xml)/;

/**
 * Normalize an attribute value the way the HTML parser does before it resolves
 * a URL: unquote, decode numeric entities, drop whitespace and control chars.
 * `&#106;avascript:`, `java\tscript:` and `  javascript:` all navigate, so a
 * literal `javascript:` prefix test is not enough.
 */
function decodeNumericEntity(cp: number): string {
  if (!Number.isInteger(cp) || cp < 0 || cp > 0x10ffff) return '\ufffd';
  try {
    return String.fromCodePoint(cp);
  } catch {
    return '\ufffd';
  }
}

function normalizeAttrValue(raw: string): string {
  const unquoted = /^["']/.test(raw) ? raw.slice(1, -1) : raw;
  return unquoted
    .replace(/&#x([0-9a-f]+);?/gi, (_m, hex: string) => decodeNumericEntity(parseInt(hex, 16)))
    .replace(/&#(\d+);?/g, (_m, dec: string) => decodeNumericEntity(Number(dec)))
    .replace(/&colon;?/gi, ':')
    .replace(/&(tab|newline);?/gi, '')
    .replace(/[\u0000-\u0020]/g, '')
    .toLowerCase();
}

/** Removing an `on*` attribute must keep the quote that closed the value before it. */
function dropOnAttr(match: string): string {
  const lead = match.charAt(0);
  return lead === '"' || lead === "'" ? lead : '';
}

function stripTagVectors(html: string): string {
  return html.replace(TAG, (tag) => {
    let remoteRef = false;
    const cleaned = tag.replace(ATTR, (match, name: string, value: string) => {
      const normalized = normalizeAttrValue(value);
      if (DANGEROUS_URI.test(normalized)) return '';
      if (/^(?:xlink:)?href$/i.test(name) && !normalized.startsWith('#')) {
        // A glyph only references itself: `<image>` / `<feImage>` would fetch
        // this, `<a>` would navigate to it.
        remoteRef = true;
        return '';
      }
      return match;
    });
    // `<use>` resolving to another document makes the browser fetch and inline
    // markup that never passed through here — only same-document `#id` refs are
    // covered by this sanitize pass.
    return /^<use\b/i.test(tag) && remoteRef ? '' : cleaned;
  });
}

function stripOnce(raw: string): string {
  return stripTagVectors(
    raw
      .replace(ON_ATTR, dropOnAttr)
      .replace(SCRIPTY, '')
      .replace(SCRIPT_TAG, '')
      .replace(FOREIGN, '')
      .replace(FOREIGN_TAG, '')
      .replace(STYLE, '')
      .replace(STYLE_TAG, ''),
  );
}

/**
 * Removing one vector can splice its neighbours into another: `<sty onx="a"le>`
 * is not a `<style>` until its handler is gone. So strip until a pass changes
 * nothing. Markup still changing after this many passes is nesting built to
 * outlast the strip (an honest glyph settles in one or two): refuse it rather
 * than return something half-stripped.
 */
const MAX_STRIP_PASSES = 8;

function regexStrip(raw: string): string {
  let current = raw;
  for (let pass = 0; pass < MAX_STRIP_PASSES; pass++) {
    const next = stripOnce(current);
    if (next === current) return next;
    current = next;
  }
  return '';
}

/**
 * An SVG glyph only ever references itself, so a `href` / `xlink:href` that is
 * not a same-document `#fragment` is dropped. An allowlist rather than a
 * blocklist: an unfamiliar scheme or a protocol-relative URL fails closed.
 */
const dropNonLocalHref: UponSanitizeAttributeHook = (_node, event) => {
  const isReference = event.attrName === 'href' || event.attrName === 'xlink:href';
  if (isReference && !event.attrValue.startsWith('#')) event.keepAttr = false;
};

function purifySvg(input: string): string {
  // DOMPurify is a shared singleton (lesson HTML goes through the same one, and
  // its links are external by design), so the hook lives only for this call.
  DOMPurify.addHook('uponSanitizeAttribute', dropNonLocalHref);
  try {
    return DOMPurify.sanitize(input, {
      USE_PROFILES: { svg: true, svgFilters: true },
      FORBID_TAGS: ['script', 'foreignObject', 'style'],
    });
  } finally {
    DOMPurify.removeHook('uponSanitizeAttribute', dropNonLocalHref);
  }
}

/**
 * Sanitize an SVG string (usually an inner fragment of `<path>`/`<circle>`/…)
 * before it is injected via `dangerouslySetInnerHTML`. Content SVG is already
 * scrubbed server-side on write, but rendering user-authored markup is exactly
 * the place to keep a second, independent line of defense.
 *
 * A bare fragment MUST be wrapped in an `<svg>` root before sanitizing: without
 * it DOMPurify parses in the HTML namespace, which silently drops svg-only
 * elements like `<path>` and mis-handles the rest. We wrap, sanitize with the
 * SVG profile, then unwrap. Falls back to a conservative regex strip when no DOM
 * is present (SSR / node unit tests) so importing this module never throws.
 */
export function sanitizeSvg(raw: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Always strip the obvious script/handler/js-uri vectors deterministically.
  // This does not depend on a DOM and so cannot be silently defeated by an
  // atypical or incomplete one — it is the floor of the guarantee.
  const stripped = regexStrip(trimmed);
  if (!stripped) return '';

  if (typeof window === 'undefined' || typeof DOMPurify.sanitize !== 'function') {
    return stripped;
  }

  // Then let DOMPurify (real browser) catch the exotic vectors regex can't.
  const isFullSvg = /^<svg[\s>]/i.test(stripped);
  const input = isFullSvg ? stripped : `<svg>${stripped}</svg>`;
  const clean = purifySvg(input);
  if (isFullSvg) return clean;
  // Remove the temporary wrapper we added so the caller still gets a fragment.
  return clean.replace(/^\s*<svg[^>]*>/i, '').replace(/<\/svg>\s*$/i, '');
}
