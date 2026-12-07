// @vitest-environment happy-dom
import { describe, expect, it, beforeEach } from 'vitest';
import { setPageSeo } from './pageSeo';

function getMetaContent(selector: string): string | null {
  return document.head.querySelector(selector)?.getAttribute('content') ?? null;
}

describe('setPageSeo', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.title = '';
  });

  it('sets the document title', () => {
    setPageSeo({ title: 'Pricing · Linear Learn' });
    expect(document.title).toBe('Pricing · Linear Learn');
  });

  it('creates description, og:description, and twitter:description when missing', () => {
    setPageSeo({ title: 'Pricing · Linear Learn', description: 'Plans and pricing.' });
    expect(getMetaContent('meta[name="description"]')).toBe('Plans and pricing.');
    expect(getMetaContent('meta[property="og:description"]')).toBe('Plans and pricing.');
    expect(getMetaContent('meta[name="twitter:description"]')).toBe('Plans and pricing.');
  });

  it('reuses existing meta tags instead of duplicating them', () => {
    setPageSeo({ title: 'A', description: 'first' });
    setPageSeo({ title: 'B', description: 'second' });
    expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1);
    expect(getMetaContent('meta[name="description"]')).toBe('second');
  });

  it('leaves description untouched when omitted', () => {
    setPageSeo({ title: 'A', description: 'kept' });
    setPageSeo({ title: 'B' });
    expect(getMetaContent('meta[name="description"]')).toBe('kept');
  });

  it('sets og:title and twitter:title from the title', () => {
    setPageSeo({ title: 'Dojo Hub · Linear Learn' });
    expect(getMetaContent('meta[property="og:title"]')).toBe('Dojo Hub · Linear Learn');
    expect(getMetaContent('meta[name="twitter:title"]')).toBe('Dojo Hub · Linear Learn');
  });

  it('builds canonical and og:url from publicUrl + path', () => {
    setPageSeo({
      title: 'Pricing',
      publicUrl: 'https://linearpad.linearbits.com',
      path: '/pricing',
    });
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://linearpad.linearbits.com/pricing',
    );
    expect(getMetaContent('meta[property="og:url"]')).toBe(
      'https://linearpad.linearbits.com/pricing',
    );
  });

  it('clears canonical and og:url when the next page has no path', () => {
    setPageSeo({
      title: 'Pricing',
      publicUrl: 'https://linearpad.linearbits.com',
      path: '/pricing',
    });
    setPageSeo({ title: 'Page not found', robots: 'noindex,nofollow' });
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
    expect(document.head.querySelector('meta[property="og:url"]')).toBeNull();
  });

  it('normalizes a trailing slash on publicUrl', () => {
    setPageSeo({
      title: 'Home',
      publicUrl: 'https://linearpad.linearbits.com/',
      path: '/',
    });
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      'https://linearpad.linearbits.com/',
    );
  });

  it('defaults robots to index,follow', () => {
    setPageSeo({ title: 'Home' });
    expect(getMetaContent('meta[name="robots"]')).toBe('index,follow');
  });

  it('sets robots to noindex,nofollow when requested', () => {
    setPageSeo({ title: 'Profile', robots: 'noindex,nofollow' });
    expect(getMetaContent('meta[name="robots"]')).toBe('noindex,nofollow');
  });

  it('sets og:type only when supplied', () => {
    setPageSeo({ title: 'Home' });
    expect(getMetaContent('meta[property="og:type"]')).toBeNull();
    setPageSeo({ title: 'Home', type: 'website' });
    expect(getMetaContent('meta[property="og:type"]')).toBe('website');
  });

  it('resolves a relative image against publicUrl for og and twitter', () => {
    setPageSeo({
      title: 'Home',
      publicUrl: 'https://linearpad.linearbits.com',
      image: '/og-image.png',
      imageAlt: 'Preview',
    });
    expect(getMetaContent('meta[property="og:image"]')).toBe(
      'https://linearpad.linearbits.com/og-image.png',
    );
    expect(getMetaContent('meta[name="twitter:image"]')).toBe(
      'https://linearpad.linearbits.com/og-image.png',
    );
    expect(getMetaContent('meta[property="og:image:alt"]')).toBe('Preview');
  });

  it('leaves an already-absolute image URL alone', () => {
    setPageSeo({
      title: 'Home',
      publicUrl: 'https://linearpad.linearbits.com',
      image: 'https://cdn.example.com/card.png',
    });
    expect(getMetaContent('meta[property="og:image"]')).toBe('https://cdn.example.com/card.png');
  });

  it('drops the previous image alt when a new image arrives without one', () => {
    setPageSeo({ title: 'A', image: '/a.png', imageAlt: 'Old card' });
    setPageSeo({ title: 'B', image: '/b.png' });
    expect(document.head.querySelector('meta[property="og:image:alt"]')).toBeNull();
    expect(document.head.querySelector('meta[name="twitter:image:alt"]')).toBeNull();
  });

  it('keeps the image alt when the image is left untouched', () => {
    setPageSeo({ title: 'A', image: '/a.png', imageAlt: 'Card' });
    setPageSeo({ title: 'B' });
    expect(getMetaContent('meta[property="og:image:alt"]')).toBe('Card');
  });
});

describe('setPageSeo structured data', () => {
  const graph = { '@context': 'https://schema.org', '@graph': [{ '@type': 'WebPage' }] };

  function routeScript(): HTMLScriptElement | null {
    return document.head.querySelector<HTMLScriptElement>('script[data-page-seo]');
  }

  beforeEach(() => {
    document.head.innerHTML = '';
    document.title = '';
  });

  it('writes the graph into a marked ld+json script', () => {
    setPageSeo({ title: 'Home', structuredData: graph });
    expect(routeScript()?.getAttribute('type')).toBe('application/ld+json');
    expect(JSON.parse(routeScript()!.textContent!)).toEqual(graph);
  });

  it('replaces the previous graph instead of accumulating tags', () => {
    setPageSeo({ title: 'A', structuredData: graph });
    setPageSeo({ title: 'B', structuredData: { '@context': 'https://schema.org', '@graph': [] } });
    expect(document.head.querySelectorAll('script[data-page-seo]')).toHaveLength(1);
    expect(JSON.parse(routeScript()!.textContent!)['@graph']).toEqual([]);
  });

  it('removes the tag when passed null', () => {
    setPageSeo({ title: 'A', structuredData: graph });
    setPageSeo({ title: 'B', structuredData: null });
    expect(routeScript()).toBeNull();
  });

  it('leaves the tag untouched when structuredData is omitted', () => {
    setPageSeo({ title: 'A', structuredData: graph });
    setPageSeo({ title: 'B' });
    expect(JSON.parse(routeScript()!.textContent!)).toEqual(graph);
  });

  it('never touches the static site-wide graph from index.html', () => {
    const staticTag = document.createElement('script');
    staticTag.type = 'application/ld+json';
    staticTag.textContent = '{"@type":"Organization"}';
    document.head.appendChild(staticTag);

    setPageSeo({ title: 'A', structuredData: graph });
    setPageSeo({ title: 'B', structuredData: null });
    expect(staticTag.isConnected).toBe(true);
    expect(staticTag.textContent).toBe('{"@type":"Organization"}');
  });

  it('escapes `<` so a string value cannot close the script tag early', () => {
    setPageSeo({ title: 'A', structuredData: { name: '</script><img onerror=x>' } });
    const raw = routeScript()!.textContent!;
    expect(raw).not.toContain('</script>');
    expect(JSON.parse(raw)).toEqual({ name: '</script><img onerror=x>' });
  });
});
