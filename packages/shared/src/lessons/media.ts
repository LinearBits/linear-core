import DOMPurify from 'dompurify';

const SCRIPT_RE = /<script\b[\s\S]*?<\/script\s*>/gi;
const SCRIPT_OPEN_RE = /<script\b[^>]*>/gi;
const ON_ATTR_RE = /([\s/"'])on\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi;
const IFRAME_RE = /<iframe\b[\s\S]*?<\/iframe\s*>/gi;
const IFRAME_OPEN_RE = /<iframe\b[^>]*>/gi;
const OBJECT_RE =
  /<(object|embed|form|base|link|meta|style|noscript|template)\b[\s\S]*?<\/\1\s*>/gi;
const OBJECT_VOID_RE =
  /<(object|embed|form|base|link|meta|style|noscript|template)\b[^>]*\/?>/gi;

/**
 * `String.fromCodePoint` throws a RangeError past U+10FFFF, so one `&#99999999;`
 * in an href used to throw out of `sanitizeLessonHtml` and take down the lesson
 * render (and the admin save) instead of being treated as junk.
 */
function codePointText(code: number): string {
  return Number.isInteger(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
}

/** Decode common HTML entities / control chars used to smuggle dangerous URIs past regex. */
function decodeUriCandidate(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex: string) => codePointText(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);?/g, (_, dec: string) => codePointText(Number.parseInt(dec, 10)))
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, '')
    .replace(/&newline;/gi, '')
    .replace(/[\u0000-\u001f\u007f\s]+/g, '');
}

function isDangerousUri(value: string): boolean {
  const normalized = decodeUriCandidate(value).toLowerCase();
  return /^(?:javascript|vbscript|data):/.test(normalized);
}

/** Strip href/src/xlink:href values that resolve to javascript:/vbscript:/data: after decode. */
function stripDangerousUris(html: string): string {
  return html.replace(
    /([\s/"'])((?:xlink:)?href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (match, prefix: string, attr: string, dq?: string, sq?: string, bare?: string) => {
      const value = dq ?? sq ?? bare ?? '';
      if (!isDangerousUri(value)) return match;
      const lead = prefix === '"' || prefix === "'" ? `${prefix} ` : ' ';
      if (dq !== undefined) return `${lead}${attr}=""`;
      if (sq !== undefined) return `${lead}${attr}=''`;
      return `${lead}${attr}=""`;
    },
  );
}

function stripOnce(raw: string): string {
  return stripDangerousUris(
    raw
      .replace(ON_ATTR_RE, (_, prefix: string) => (prefix === '"' || prefix === "'" ? prefix : ''))
      .replace(SCRIPT_RE, '')
      .replace(SCRIPT_OPEN_RE, '')
      .replace(IFRAME_RE, '')
      .replace(IFRAME_OPEN_RE, '')
      .replace(OBJECT_RE, '')
      .replace(OBJECT_VOID_RE, ''),
  );
}

/**
 * Removing one vector can splice its neighbours into another: `<sty onx="a"le>`
 * is not a `<style>` until its handler is gone. So strip until a pass changes
 * nothing. Markup still changing after this many passes is nesting built to
 * outlast the strip (honest lesson HTML settles in one or two): refuse it
 * rather than return something half-stripped.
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

const LESSON_HTML_PURIFY = {
  USE_PROFILES: { html: true },
  FORBID_TAGS: [
    'script',
    'iframe',
    'object',
    'embed',
    'form',
    'input',
    'button',
    'textarea',
    'select',
    'link',
    'meta',
    'base',
    // The html profile allows <style>, which is document-global: it restyles the
    // whole learner page and `@import` / `url()` fetch attacker URLs.
    'style',
    'noscript',
    'template',
  ],
  FORBID_ATTR: ['style'],
  ALLOW_UNKNOWN_PROTOCOLS: false,
  ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
};

const LESSON_HTML_ALLOWED_TAG =
  /^(?:p|br|strong|em|b|i|u|s|code|pre|ul|ol|li|h2|h3|blockquote|a|span|div|table|thead|tbody|tr|th|td)$/i;
const HTML_TAG_TOKEN_RE = /<\/?([a-z][a-z0-9]*)\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;

function sanitizeMatchedLessonTag(full: string, tag: string): string {
  if (!LESSON_HTML_ALLOWED_TAG.test(tag)) return '';
  if (full.startsWith('</')) return `</${tag.toLowerCase()}>`;
  if (tag.toLowerCase() === 'br') return '<br>';
  if (tag.toLowerCase() === 'a') {
    const href = /(?:^|[\s/"'])href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(full);
    const value = href?.[1] ?? href?.[2] ?? href?.[3] ?? '';
    if (!value || isDangerousUri(value) || !/^(https?:|mailto:)/i.test(value.trim())) {
      return '<a>';
    }
    return `<a href="${value.replace(/"/g, '&quot;')}">`;
  }
  return `<${tag.toLowerCase()}>`;
}

/** Window-less allowlist so admin persist/preview is not regex-only. */
function allowlistLessonHtml(html: string): string {
  let out = '';
  let lastIndex = 0;
  HTML_TAG_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = HTML_TAG_TOKEN_RE.exec(html)) !== null) {
    out += html.slice(lastIndex, match.index).replace(/</g, '&lt;');
    out += sanitizeMatchedLessonTag(match[0], match[1] ?? '');
    lastIndex = match.index + match[0].length;
  }
  out += html.slice(lastIndex).replace(/</g, '&lt;');
  return out;
}

function purifyLessonHtml(html: string): string {
  if (typeof window !== 'undefined' && typeof DOMPurify.sanitize === 'function') {
    try {
      return DOMPurify.sanitize(html, LESSON_HTML_PURIFY);
    } catch {
      return allowlistLessonHtml(html);
    }
  }
  return allowlistLessonHtml(html);
}

/**
 * Sanitize author-supplied HTML lesson blocks before render / persist.
 * Always regex-strips the obvious vectors, then DOMPurify in the browser or a
 * strict tag allowlist in Node so admin save/preview is not regex-only.
 */
export function sanitizeLessonHtml(raw: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return purifyLessonHtml(regexStrip(trimmed));
}

/** True when `value` is an absolute https URL (images + embeds). */
export function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:';
  } catch {
    return false;
  }
}

/** The only relative image URL lesson content may persist is an uploaded API image. */
export function isLessonImageUrl(value: string): boolean {
  return (
    isHttpsUrl(value) || /^\/api\/learn\/scene-images\/[0-9a-f]{64}\.(?:webp|png|jpg)$/.test(value)
  );
}

/** Public object-store media URLs stay portable between API origins. */
export function isLessonMediaUrl(value: string): boolean {
  return (
    isHttpsUrl(value) ||
    /^\/uploads\/public\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(?:mp4|webm|mp3|m4a|ogg|wav)$/.test(
      value,
    )
  );
}

/**
 * Providers we will actually iframe. Matches the common @editorjs/embed defaults;
 * unknown services are dropped at save time so storage never holds opaque embeds.
 */
export const LESSON_EMBED_PROVIDERS = [
  'youtube',
  'vimeo',
  'coub',
  'vine',
  'imgur',
  'gfycat',
  'twitch-video',
  'twitch-channel',
  'codepen',
  'instagram',
  'twitter',
  'pinterest',
  'facebook',
  'aparat',
] as const;

export type LessonEmbedProvider = (typeof LESSON_EMBED_PROVIDERS)[number];

export function isLessonEmbedProvider(value: string): value is LessonEmbedProvider {
  return (LESSON_EMBED_PROVIDERS as readonly string[]).includes(value);
}

/** Embed iframe URL must be https and on an allowlisted host family. */
export function isSafeEmbedUrl(embedUrl: string, provider: string): boolean {
  if (!isHttpsUrl(embedUrl)) return false;
  try {
    const host = new URL(embedUrl).hostname.toLowerCase();
    const rules: Record<string, RegExp> = {
      youtube: /(^|\.)youtube(-nocookie)?\.com$/,
      vimeo: /(^|\.)player\.vimeo\.com$/,
      coub: /(^|\.)coub\.com$/,
      vine: /(^|\.)vine\.co$/,
      imgur: /(^|\.)imgur\.com$/,
      gfycat: /(^|\.)gfycat\.com$/,
      'twitch-video': /(^|\.)player\.twitch\.tv$/,
      'twitch-channel': /(^|\.)player\.twitch\.tv$/,
      codepen: /(^|\.)codepen\.io$/,
      instagram: /(^|\.)instagram\.com$/,
      twitter: /(^|\.)(platform\.)?twitter\.com$|(^|\.)platform\.x\.com$/,
      pinterest: /(^|\.)pinterest\.com$/,
      facebook: /(^|\.)facebook\.com$/,
      aparat: /(^|\.)aparat\.com$/,
    };
    if (!Object.prototype.hasOwnProperty.call(rules, provider)) return false;
    const re = rules[provider];
    return re ? re.test(host) : false;
  } catch {
    return false;
  }
}
