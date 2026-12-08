import type { PlatformCategory } from './module';

/**
 * The unified platform palette. Every category owns one hue, set as `data-erp-hue`
 * on a host element; `erp.css` turns it into `--eh`, `--eh-2`, `--eh-grad`,
 * `--eh-soft`, `--eh-soft-2`, `--eh-line`, and `--eh-ink`, tuned for light and
 * dark themes.
 */
export const MODULE_HUES = [
  'indigo',
  'orange',
  'rose',
  'emerald',
  'violet',
  'sky',
  'teal',
  'slate',
  'amber',
  'lime',
  'cyan',
  'fuchsia',
] as const;

export type ModuleHue = (typeof MODULE_HUES)[number];

const CATEGORY_HUE: Readonly<Record<PlatformCategory, ModuleHue>> = {
  Overview: 'indigo',
  Learning: 'cyan',
  Career: 'amber',
  Sales: 'orange',
  Customers: 'rose',
  Finance: 'emerald',
  People: 'violet',
  Operations: 'sky',
  Automation: 'teal',
  Workspace: 'slate',
};

export function hueForCategory(category: PlatformCategory): ModuleHue {
  return CATEGORY_HUE[category];
}

/** Hues bright enough to tell apart in a chart legend or monogram, slate left out. */
const NAME_HUES = MODULE_HUES.filter((hue) => hue !== 'slate');

/** A stable hue per name so a person, warehouse, or chart series keeps its colour everywhere. */
export function hueForName(name: string): ModuleHue {
  let hash = 0;
  for (const char of name.trim().toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return NAME_HUES[hash % NAME_HUES.length] ?? 'indigo';
}

/** Up to two initials for a monogram tile ("Nile Coffee Co" → "NC"). */
export function initialsOf(name: string): string {
  const words = name
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (words.length === 0) return '?';
  // By code point: indexing UTF-16 split an emoji or 𝓐 into a lone surrogate.
  const firstWord = [...(words[0] ?? '')];
  const first = firstWord[0] ?? '';
  const second = words.length > 1 ? ([...(words[1] ?? '')][0] ?? '') : (firstWord[1] ?? '');
  return `${first}${second}`.toUpperCase();
}
