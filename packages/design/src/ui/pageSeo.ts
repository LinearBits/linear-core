/**
 * Client-side <head> updater for SPA route changes. Complements the static
 * meta baked into each app's `index.html` (used for the very first paint,
 * before any JS runs) by keeping title/description/canonical/OG/Twitter/robots
 * in sync as the user navigates client-side routes.
 *
 * Each app owns its own default title/description (set in `index.html`) and
 * restores those defaults when a page unmounts without setting new ones.
 */

/** A schema.org node or graph, serialized verbatim into the route's JSON-LD tag. */
export type JsonLd = Record<string, unknown>;

export interface PageSeoInput {
  /** Full `document.title`, e.g. "Pricing · Linear Learn". */
  title: string;
  /** Meta description; omit to leave the current description untouched. */
  description?: string;
  /** Absolute path (e.g. "/pricing") used to build the canonical/og:url from `publicUrl`. */
  path?: string;
  /** Absolute origin, e.g. "https://linearbits.com" (no trailing slash). */
  publicUrl?: string;
  /** Defaults to `index,follow`. Pass `noindex,nofollow` for account/app-shell routes. */
  robots?: 'index,follow' | 'noindex,nofollow';
  /** `og:type`; omit to leave whatever the document already declares. */
  type?: 'website' | 'article' | 'profile';
  /** Share image — absolute URL, or a path resolved against `publicUrl`. */
  image?: string;
  /** Alt text for `image`; ignored when `image` is omitted, cleared when `image` comes without it. */
  imageAlt?: string;
  /**
   * Route-level schema.org JSON-LD. Written to a managed `<script>` tag that is
   * replaced on every call, so it never accumulates across navigations. Pass
   * `null` to clear it; omit to leave the current graph in place. The static
   * site-wide graph in `index.html` is untouched either way.
   */
  structuredData?: JsonLd | null;
}

/** Marks the JSON-LD tag this module owns, so route graphs never touch the static one. */
const JSON_LD_MARKER = 'data-page-seo';

function ensureMeta(selector: string, build: () => HTMLMetaElement): HTMLMetaElement {
  let el = document.head.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = build();
    document.head.appendChild(el);
  }
  return el;
}

function setMetaByName(name: string, content: string): void {
  const el = ensureMeta(`meta[name="${name}"]`, () => {
    const m = document.createElement('meta');
    m.setAttribute('name', name);
    return m;
  });
  el.setAttribute('content', content);
}

function setMetaByProperty(property: string, content: string): void {
  const el = ensureMeta(`meta[property="${property}"]`, () => {
    const m = document.createElement('meta');
    m.setAttribute('property', property);
    return m;
  });
  el.setAttribute('content', content);
}

function setCanonical(href: string): void {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

function joinUrl(publicUrl: string, path: string): string {
  const base = publicUrl.replace(/\/+$/, '');
  const suffix = path.startsWith('/') ? path : `/${path}`;
  return `${base}${suffix}`;
}

function absoluteUrl(value: string, publicUrl: string | undefined): string {
  if (/^https?:\/\//i.test(value)) return value;
  return publicUrl ? joinUrl(publicUrl, value) : value;
}

function setStructuredData(graph: JsonLd | null): void {
  const existing = document.head.querySelector(`script[${JSON_LD_MARKER}]`);
  if (!graph) {
    existing?.remove();
    return;
  }
  const script = existing ?? document.createElement('script');
  if (!existing) {
    script.setAttribute('type', 'application/ld+json');
    script.setAttribute(JSON_LD_MARKER, 'route');
    document.head.appendChild(script);
  }
  // `</script>` inside a string literal would close the tag early; the escape is
  // inert to JSON parsers, which read < as `<`.
  script.textContent = JSON.stringify(graph).replace(/</g, '\\u003C');
}

/**
 * Applies `input` to `document.head`. Call from a `useEffect` (or equivalent)
 * on route mount; call again with the previous defaults on unmount to avoid
 * leaking a stale title/description onto unrelated pages.
 */
export function setPageSeo(input: PageSeoInput): void {
  if (typeof document === 'undefined') return;

  document.title = input.title;

  if (input.description !== undefined) {
    setMetaByName('description', input.description);
    setMetaByProperty('og:description', input.description);
    setMetaByName('twitter:description', input.description);
  }

  setMetaByProperty('og:title', input.title);
  setMetaByName('twitter:title', input.title);

  if (input.publicUrl && input.path) {
    const url = joinUrl(input.publicUrl, input.path);
    setCanonical(url);
    setMetaByProperty('og:url', url);
  } else {
    document.head.querySelector('link[rel="canonical"]')?.remove();
    document.head.querySelector('meta[property="og:url"]')?.remove();
  }

  if (input.type !== undefined) setMetaByProperty('og:type', input.type);

  if (input.image !== undefined) {
    const image = absoluteUrl(input.image, input.publicUrl);
    setMetaByProperty('og:image', image);
    setMetaByName('twitter:image', image);
    if (input.imageAlt !== undefined) {
      setMetaByProperty('og:image:alt', input.imageAlt);
      setMetaByName('twitter:image:alt', input.imageAlt);
    } else {
      // The old alt describes the old image.
      document.head.querySelector('meta[property="og:image:alt"]')?.remove();
      document.head.querySelector('meta[name="twitter:image:alt"]')?.remove();
    }
  }

  setMetaByName('robots', input.robots ?? 'index,follow');

  if (input.structuredData !== undefined) setStructuredData(input.structuredData);
}
