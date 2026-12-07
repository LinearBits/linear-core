/**
 * The ONE grammar for lesson "safe inline markdown": `**bold**`, `_em_`,
 * `` `code` ``, `==highlight==`, `[label](href)`. No raw HTML, ever.
 *
 * WHY THIS MODULE EXISTS. The same five-token grammar was re-implemented three
 * times with three different link policies, and the policies disagreed in a way
 * the learner saw:
 *
 *   - the admin editor's markdown<->HTML round-trip accepted `http://` and `https://`
 *   - the lesson sanitizer accepted `http:`, `https:` and `mailto:`
 *   - LessonSurface's renderer accepted `https:` ONLY, and rendered anything else
 *     as literal text
 *
 * So an author who pasted a plain-http link got a working link in the editor, saved
 * it, and shipped `[the docs](http://example.org)` as visible square-bracket junk on
 * the lesson page. Nothing failed; the link just stopped being a link somewhere
 * between the editor and the reader.
 *
 * One tokenizer, one link predicate, one answer. The predicate matches the anchor
 * policy already enforced on persisted lesson HTML by `sanitizeLessonHtml` in
 * ./media.ts (http / https / mailto), so the renderer can no longer be stricter than
 * the thing that decided what was safe to store. `isHttpsUrl` there stays https-only
 * on purpose — it guards images and embed iframes, where a plain-http source is a
 * mixed-content failure rather than a merely insecure outbound link.
 *
 * DEEP IMPORT ONLY: `@linearbits/shared/lessons/inlineMarkdown`. Do not re-export it
 * from ./index.ts — that barrel is re-exported by the package root barrel, which the
 * lesson-editor tools already pull, and this grammar has no business in every
 * consumer of `@linearbits/shared`.
 *
 * Dependency-free by design: identical output in the browser editor and in Node.
 */

/** Every kind a token can have. `text` is the un-marked-up remainder. */
export const INLINE_MARKDOWN_TOKEN_KINDS = ['text', 'bold', 'em', 'code', 'mark', 'link'] as const;

export type InlineMarkdownTokenKind = (typeof INLINE_MARKDOWN_TOKEN_KINDS)[number];

export interface InlineMarkdownToken {
  readonly kind: InlineMarkdownTokenKind;
  /** The source slice this token was cut from, delimiters included. */
  readonly raw: string;
  /** Token content: the inner run for a delimiter token, the label for a link. */
  readonly text: string;
  /** Set only on `link`, and only when it passed `isLessonLinkHref`. */
  readonly href?: string;
}

/**
 * Alternation order is load-bearing and matches the renderer this replaced:
 * bold, em, code, mark, link. JavaScript takes the leftmost match and tries the
 * alternatives in order at each position, so a `_` inside a code span is claimed by
 * the code alternative (the backtick comes first in the string) and underscores in a
 * link href are claimed by the link alternative (the `[` comes first).
 */
const TOKEN_SOURCE = '\\*\\*[^*]+\\*\\*|_[^_]+_|`[^`]+`|==[^=]+==|\\[[^\\]]+\\]\\([^)]+\\)';

/** A fresh instance per call: a shared /g regex carries lastIndex across callers. */
function tokenPattern(): RegExp {
  return new RegExp(`(${TOKEN_SOURCE})`, 'g');
}

const LESSON_LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

/**
 * The ONE link policy for lesson prose: absolute http/https, or mailto.
 *
 * Parsed with `URL` rather than matched with a prefix regex so that the smuggling
 * tricks — leading whitespace, embedded tabs/newlines inside `java\nscript:` — are
 * normalized away by the parser before the protocol is read, instead of sliding past
 * a `^https?:` test. Anything else (relative paths, `javascript:`, `data:`) is not a
 * link; callers render it as the literal text the author typed.
 */
export function isLessonLinkHref(value: string): boolean {
  try {
    return LESSON_LINK_PROTOCOLS.has(new URL(value.trim()).protocol);
  } catch {
    return false;
  }
}

function classify(raw: string): InlineMarkdownToken {
  if (raw.startsWith('**') && raw.endsWith('**')) {
    return { kind: 'bold', raw, text: raw.slice(2, -2) };
  }
  if (raw.startsWith('==') && raw.endsWith('==')) {
    return { kind: 'mark', raw, text: raw.slice(2, -2) };
  }
  if (raw.startsWith('_') && raw.endsWith('_')) {
    return { kind: 'em', raw, text: raw.slice(1, -1) };
  }
  if (raw.startsWith('`') && raw.endsWith('`')) {
    return { kind: 'code', raw, text: raw.slice(1, -1) };
  }
  const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(raw);
  if (link?.[1] !== undefined && link[2] !== undefined && isLessonLinkHref(link[2])) {
    return { kind: 'link', raw, text: link[1], href: link[2].trim() };
  }
  // A link shape with an href we will not follow degrades to the literal source.
  return { kind: 'text', raw, text: raw };
}

/**
 * Split lesson prose into inline tokens, in source order. Never throws, never
 * returns HTML; `text` tokens are the author's characters verbatim, so an HTML
 * consumer still has to escape them.
 *
 * Nesting is the caller's job: re-run this on a `bold`/`em`/`mark` token's `text`
 * (never on `code`, whose contents are literal). That terminates — the inner run is
 * strictly shorter than the raw token, because the delimiters are gone.
 */
export function tokenizeInlineMarkdown(text: string): InlineMarkdownToken[] {
  if (!text) return [];
  const tokens: InlineMarkdownToken[] = [];
  const pattern = tokenPattern();
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const raw = match[0];
    if (match.index > last) {
      const plain = text.slice(last, match.index);
      tokens.push({ kind: 'text', raw: plain, text: plain });
    }
    tokens.push(classify(raw));
    last = match.index + raw.length;
  }
  if (last < text.length) {
    const plain = text.slice(last);
    tokens.push({ kind: 'text', raw: plain, text: plain });
  }
  return tokens;
}
