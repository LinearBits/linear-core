import type { BlockPlugin } from './types';

/**
 * Block data is CMS-authored and rendered on public `/pages` and `/pricing`
 * surfaces, so a stored `javascript:` URL would be stored XSS against every
 * visitor. Allow only the schemes a marketing block legitimately needs, plus
 * root-relative in-app links. Whitespace and control characters are stripped
 * first: browsers ignore them when resolving a scheme, so `java\nscript:` runs.
 */
function allowedUrl(raw: unknown, fallback: string): string {
  const value = String(raw ?? '');
  if (!value) return fallback;
  const probe = value.replace(/[\u0000-\u0020\u007f]/g, '').toLowerCase();
  // Browsers read `/\host` as `//host`, so a backslash second is just as protocol-relative.
  if (probe.startsWith('/') && !probe.startsWith('//') && !probe.startsWith('/\\')) return value;
  if (probe.startsWith('#')) return value;
  if (/^(https?:|mailto:)/.test(probe)) return value;
  return fallback;
}

/** Link target for CMS block data; unsafe values collapse to a dead `#`. */
export function safeHref(raw: unknown): string {
  return allowedUrl(raw, '#');
}

/** Media source for CMS block data; unsafe values render nothing rather than run. */
export function safeSrc(raw: unknown): string {
  return allowedUrl(raw, '');
}

const heroPlugin: BlockPlugin = {
  id: 'hero',
  title: 'Hero',
  description: 'Large headline with subtitle and call-to-action.',
  defaultData: {
    title: 'Headline',
    subtitle: 'Supporting copy for this section.',
    ctaLabel: 'Get started',
    ctaHref: '/',
  },
  Renderer: ({ data, mode }) => (
    <section className="rounded-2xl border border-edge bg-panel p-8">
      <h2 className="text-2xl font-bold text-ink">{String(data.title ?? 'Hero')}</h2>
      <p className="mt-2 max-w-2xl text-sm text-ink2">{String(data.subtitle ?? '')}</p>
      {data.ctaLabel ? (
        <a
          href={safeHref(data.ctaHref)}
          className="mt-4 inline-flex rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-accent-contrast"
          {...(mode === 'edit' ? { onClick: (e) => e.preventDefault() } : {})}
        >
          {String(data.ctaLabel)}
        </a>
      ) : null}
    </section>
  ),
};

type RichSubBlock = {
  id?: string;
  type?: string;
  content?: string;
  props?: Record<string, unknown>;
};

function stripRichHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#x27;|&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .trim();
}

function parseRichSubBlocks(raw: unknown): RichSubBlock[] | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    return parsed.filter(
      (item): item is RichSubBlock => Boolean(item && typeof item === 'object'),
    );
  } catch {
    return null;
  }
}

const textPlugin: BlockPlugin = {
  id: 'text',
  title: 'Text',
  description: 'Rich block-editor or paragraph block for docs and marketing copy.',
  defaultData: { body: 'Write your content here.' },
  Renderer: ({ data }) => {
    const richBlocks = parseRichSubBlocks(data.blocksJson);
    if (!richBlocks) {
      return (
        <section className="rounded-2xl border border-edge bg-panel/60 p-6">
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink2">
            {String(data.body ?? '')}
          </p>
        </section>
      );
    }

    return (
      <section className="space-y-2.5 rounded-2xl border border-edge bg-panel/60 p-6">
        {richBlocks.map((block, index) => {
          const key = block.id || `rb-${index}`;
          const text = stripRichHtml(block.content);
          const kind = block.type || 'paragraph';

          if (kind === 'divider') {
            return <hr key={key} className="my-3 border-edge" />;
          }
          if (kind === 'image') {
            const src = safeSrc(block.props?.url);
            if (!src) return null;
            return (
              <figure key={key} className="my-2">
                <img
                  src={src}
                  alt={String(block.props?.alt ?? text ?? '')}
                  className="max-h-80 rounded-xl object-cover"
                />
                {text ? <figcaption className="mt-1 text-xs text-ink3">{text}</figcaption> : null}
              </figure>
            );
          }
          if (kind === 'heading-1') {
            return (
              <h2 key={key} className="text-xl font-bold text-ink">
                {text}
              </h2>
            );
          }
          if (kind === 'heading-2') {
            return (
              <h3 key={key} className="text-lg font-semibold text-ink">
                {text}
              </h3>
            );
          }
          if (kind === 'heading-3') {
            return (
              <h4 key={key} className="text-base font-semibold text-ink">
                {text}
              </h4>
            );
          }
          if (kind === 'quote') {
            return (
              <blockquote
                key={key}
                className="border-s-2 border-accent ps-3 text-sm italic text-ink2"
              >
                {text}
              </blockquote>
            );
          }
          if (kind === 'callout') {
            return (
              <aside
                key={key}
                className="rounded-xl border border-edge bg-panel px-4 py-3 text-sm text-ink2"
              >
                {text}
              </aside>
            );
          }
          if (kind === 'code') {
            return (
              <pre
                key={key}
                className="overflow-x-auto rounded-xl bg-panel2 p-3 font-mono text-xs text-ink2"
              >
                <code>{text}</code>
              </pre>
            );
          }
          if (kind === 'bullet-list') {
            return (
              <div key={key} className="flex items-start gap-2 text-sm leading-relaxed text-ink2">
                <span aria-hidden="true">•</span>
                <span>{text}</span>
              </div>
            );
          }
          if (kind === 'numbered-list' || kind === 'check-list') {
            return (
              <div key={key} className="flex items-start gap-2 text-sm leading-relaxed text-ink2">
                <span aria-hidden="true">{kind === 'check-list' ? '☑' : `${index + 1}.`}</span>
                <span>{text}</span>
              </div>
            );
          }
          return (
            <p key={key} className="whitespace-pre-wrap text-sm leading-relaxed text-ink2">
              {text}
            </p>
          );
        })}
      </section>
    );
  },
};

const ctaPlugin: BlockPlugin = {
  id: 'cta',
  title: 'Call to action',
  description: 'Standalone button with link.',
  defaultData: { label: 'Learn more', href: '/', variant: 'primary' },
  Renderer: ({ data, mode }) => (
    <section className="rounded-2xl border border-edge bg-panel/40 p-6 text-center">
      <a
        href={safeHref(data.href)}
        className={
          data.variant === 'secondary'
            ? 'inline-flex rounded-xl border border-edge px-5 py-2.5 text-sm font-semibold text-ink2'
            : 'inline-flex rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-accent-contrast'
        }
        {...(mode === 'edit' ? { onClick: (e) => e.preventDefault() } : {})}
      >
        {String(data.label ?? 'Action')}
      </a>
    </section>
  ),
};

const featureGridPlugin: BlockPlugin = {
  id: 'featureGrid',
  title: 'Feature grid',
  description: 'Two or three column feature highlights.',
  defaultData: {
    columns: 3,
    items: [
      { title: 'Feature one', body: 'Short description.' },
      { title: 'Feature two', body: 'Short description.' },
      { title: 'Feature three', body: 'Short description.' },
    ],
  },
  Renderer: ({ data }) => {
    const items = Array.isArray(data.items) ? data.items : [];
    const cols = Number(data.columns) === 2 ? 2 : 3;
    return (
      <section className="rounded-2xl border border-edge bg-panel/40 p-6">
        <div className={`grid gap-4 ${cols === 2 ? 'md:grid-cols-2' : 'md:grid-cols-3'}`}>
          {items.map((item, i) => {
            const row = item as { title?: string; body?: string };
            return (
              <div key={i} className="rounded-xl border border-edge/60 bg-panel p-4">
                <h3 className="text-sm font-bold text-ink">{String(row.title ?? `Feature ${i + 1}`)}</h3>
                <p className="mt-1 text-sm text-ink2">{String(row.body ?? '')}</p>
              </div>
            );
          })}
        </div>
      </section>
    );
  },
};

const faqPlugin: BlockPlugin = {
  id: 'faq',
  title: 'FAQ',
  description: 'Accordion-style questions and answers.',
  defaultData: {
    items: [
      { question: 'How does this work?', answer: 'Add your answer here.' },
      { question: 'Who is this for?', answer: 'Add your answer here.' },
    ],
  },
  Renderer: ({ data }) => {
    const items = Array.isArray(data.items) ? data.items : [];
    return (
      <section className="space-y-2 rounded-2xl border border-edge bg-panel/40 p-6">
        {items.map((item, i) => {
          const row = item as { question?: string; answer?: string };
          return (
            <details key={i} className="rounded-xl border border-edge/60 bg-panel px-4 py-2">
              <summary className="cursor-pointer text-sm font-semibold text-ink">
                {String(row.question ?? `Question ${i + 1}`)}
              </summary>
              <p className="mt-2 text-sm text-ink2">{String(row.answer ?? '')}</p>
            </details>
          );
        })}
      </section>
    );
  },
};

const codeSnippetPlugin: BlockPlugin = {
  id: 'codeSnippet',
  title: 'Code snippet',
  description: 'Monospace code block.',
  defaultData: { language: 'text', code: 'console.log("hello");' },
  Renderer: ({ data }) => (
    <section className="overflow-x-auto rounded-2xl border border-edge bg-panel2 p-4">
      {data.language ? (
        <p className="mb-2 text-[length:var(--fs-2xs)] font-bold uppercase tracking-wide text-ink3">
          {String(data.language)}
        </p>
      ) : null}
      <pre className="text-sm text-ink2">
        <code>{String(data.code ?? '')}</code>
      </pre>
    </section>
  ),
};

const imagePlugin: BlockPlugin = {
  id: 'image',
  title: 'Image',
  description: 'Image with alt text.',
  defaultData: { src: 'https://placehold.co/800x400', alt: 'Illustration' },
  Renderer: ({ data, mode }) => (
    <section className="rounded-2xl border border-edge bg-panel/40 p-4">
      <img
        // A refused source renders no `src` at all (React 19 drops `src=""`).
        src={safeSrc(data.src) || undefined}
        alt={String(data.alt ?? '')}
        className="mx-auto max-h-96 w-full rounded-xl object-cover"
        {...(mode === 'edit' ? { onError: (e) => ((e.target as HTMLImageElement).style.opacity = '0.4') } : {})}
      />
    </section>
  ),
};

const containerPlugin: BlockPlugin = {
  id: 'container',
  title: 'Container',
  description: 'Wrapper for nested blocks.',
  defaultData: { padding: 'normal' },
  createInitialChildren: () => [
    { id: `text-${Date.now().toString(36)}`, pluginId: 'text', data: { body: 'Nested content.' } },
  ],
  Renderer: ({ data, children }) => (
    <section
      className={
        data.padding === 'none'
          ? 'space-y-4'
          : 'space-y-4 rounded-2xl border border-dashed border-edge/70 p-6'
      }
    >
      {children}
    </section>
  ),
};

export const blockRegistry: readonly BlockPlugin[] = [
  heroPlugin,
  textPlugin,
  ctaPlugin,
  featureGridPlugin,
  faqPlugin,
  codeSnippetPlugin,
  imagePlugin,
  containerPlugin,
];

export function getBlockPlugin(id: string): BlockPlugin | undefined {
  return blockRegistry.find((p) => p.id === id);
}
