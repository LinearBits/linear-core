/**
 * Convention helpers for catalog logical paths.
 *
 * Drop a `.webp` under the matching scan root, run `npm run assets:publish`,
 * then resolve with these helpers (or `requireCatalogAssetUrl`).
 */

import {
  catalogAssetUrl,
  catalogEntry,
  catalogLogicalPaths,
  requireCatalogAssetUrl,
  type CatalogEntry,
} from './catalog';
import type { CatalogLogicalPath } from './catalog-paths.generated';

function ensureWebp(name: string): string {
  const trimmed = name.replace(/^\/+/, '');
  return trimmed.toLowerCase().endsWith('.webp') ? trimmed : `${trimmed}.webp`;
}

function trimSlashes(value: string): string {
  return value.replace(/^\/+|\/+$/g, '');
}

/** `memory-scenes/{folder}/{name}.webp` */
export function memorySceneLogicalPath(folder: string, name: string): string {
  return `memory-scenes/${trimSlashes(folder)}/${ensureWebp(name)}`;
}

/** `memory-scenes/problems/{category}/{slug}.webp` */
export function problemHeroLogicalPath(category: string, slug: string): string {
  return `memory-scenes/problems/${trimSlashes(category)}/${ensureWebp(slug)}`;
}

export function problemHeroUrl(category: string, slug: string): string {
  return requireCatalogAssetUrl(problemHeroLogicalPath(category, slug));
}

/** `pattern-verse/{relative}.webp` (e.g. `characters/professor-quest` or `landing/foo.webp`) */
export function patternVerseLogicalPath(relative: string): string {
  return `pattern-verse/${trimSlashes(relative).replace(/\.webp$/i, '')}.webp`;
}

/** `mind-map-memory/realistic/{tabId}__{branchId}.webp` */
export function mindMapMemoryLogicalPath(tabId: string, branchId: string): string {
  return `mind-map-memory/realistic/${trimSlashes(tabId)}__${trimSlashes(branchId)}.webp`;
}

export function mindMapMemoryUrl(tabId: string, branchId: string): string {
  return requireCatalogAssetUrl(mindMapMemoryLogicalPath(tabId, branchId));
}

/** `learn-scenes/{name}.webp` — Learn scene-book plates */
export function learnSceneLogicalPath(name: string): string {
  return `learn-scenes/${ensureWebp(name)}`;
}

export function learnSceneUrl(name: string): string {
  return requireCatalogAssetUrl(learnSceneLogicalPath(name));
}

/** `learn-scenes/characters/{name}.webp` */
export function learnCharacterLogicalPath(name: string): string {
  return `learn-scenes/characters/${ensureWebp(name)}`;
}

export type CatalogListEntry = Readonly<{
  logicalPath: CatalogLogicalPath;
  url: string;
  entry: CatalogEntry;
}>;

let prefixIndex: { logicalPath: CatalogLogicalPath; order: number }[] | undefined;

function pathsWithPrefix(prefix: string): CatalogLogicalPath[] {
  prefixIndex ??= (catalogLogicalPaths() as readonly CatalogLogicalPath[])
    .map((logicalPath, order) => ({ logicalPath, order }))
    .sort((a, b) => (a.logicalPath < b.logicalPath ? -1 : a.logicalPath > b.logicalPath ? 1 : 0));
  let low = 0;
  let high = prefixIndex.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (prefixIndex[middle]!.logicalPath < prefix) low = middle + 1;
    else high = middle;
  }
  const matches: (typeof prefixIndex)[number][] = [];
  for (let index = low; index < prefixIndex.length; index += 1) {
    const entry = prefixIndex[index]!;
    if (!entry.logicalPath.startsWith(prefix)) break;
    matches.push(entry);
  }
  // Prefix lookup is sorted; callers still receive manifest publication order.
  return matches.sort((a, b) => a.order - b.order).map(({ logicalPath }) => logicalPath);
}

/**
 * List catalog assets whose logical path starts with `prefix`.
 * Useful for pickers / admin previews (`memory-scenes/problems/arrays/`).
 */
export function listCatalogByPrefix(prefix: string): CatalogListEntry[] {
  const normalized = prefix.trim();
  const out: CatalogListEntry[] = [];
  for (const logicalPath of pathsWithPrefix(normalized)) {
    const entry = catalogEntry(logicalPath);
    if (!entry) continue;
    const url = catalogAssetUrl(logicalPath);
    if (!url) continue;
    out.push({ logicalPath, url, entry });
  }
  return out;
}
