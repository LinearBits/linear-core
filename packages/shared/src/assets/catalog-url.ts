import { ASSETS_PROD_BASE } from './config';

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

/** Resolve the catalog origin, allowing a local asset host while authoring. */
export function assetsBaseUrl(): string {
  const raw = (import.meta.env.VITE_ASSETS_URL as string | undefined)?.trim();
  if (raw) {
    const trimmed = trimTrailingSlash(raw);
    if (trimmed === ASSETS_PROD_BASE) return '';
    return trimmed;
  }
  return '';
}

/** Rewrite historical catalog CDN URLs onto the app's catalog proxy. */
export function sameOriginCatalogUrl(url: string): string {
  const trimmed = url.trim();
  if (trimmed === ASSETS_PROD_BASE) return '';
  const prefix = `${ASSETS_PROD_BASE}/`;
  if (trimmed.startsWith(prefix)) {
    return `/${trimmed.slice(ASSETS_PROD_BASE.length).replace(/^\/+/, '')}`;
  }
  return trimmed;
}
