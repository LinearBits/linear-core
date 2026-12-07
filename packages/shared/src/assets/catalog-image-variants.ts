import index from './catalog-image-variants.json';
import { assetsBaseUrl, sameOriginCatalogUrl } from './catalog-url';

type VariantRow = [number, Array<[number, string]>];
const variants = index.assets as unknown as Record<string, VariantRow>;

export function catalogImageSrcSet(src: string): string | undefined {
  if (import.meta.env.VITE_CATALOG_IMAGE_VARIANTS !== 'true') return undefined;
  const path = sameOriginCatalogUrl(src);
  const match = /^\/catalog\/memory-room-previews\/[^/?#]+\.([a-f0-9]{12})\.png$/.exec(path);
  if (!match?.[1]) return undefined;
  const row = variants[match[1]];
  if (!row?.[1].length) return undefined;
  const candidates = row[1].map(([width, hash]) =>
    `${assetsBaseUrl()}/catalog/image-variants/${match[1]}.w${width}.${hash}.webp ${width}w`,
  );
  return candidates.join(', ');
}
