/**
 * Add-on contract (`@linearbits/sdk/addon`): pure data, template, locale, and
 * industry-preset bundles that augment an owning platform module without
 * registering standalone routes or side effects.
 */

export type AddonKind = 'templates' | 'locale' | 'industry-preset';

export const ADDON_KINDS: readonly AddonKind[] = Object.freeze([
  'templates',
  'locale',
  'industry-preset',
]);

export interface AddonManifest<TPayload = unknown> {
  /** Kebab-case unique identifier (e.g. `label-templates`, `locale-egypt`, `industry-packs`). */
  readonly id: string;
  readonly kind: AddonKind;
  /** Owning platform module ID (e.g. `price-tags`, `finance`, `erp`). */
  readonly targetModule: string;
  /** Semantic version matching the package version. */
  readonly version: string;
  readonly title: string;
  readonly description?: string;
  readonly payload: TPayload;
}

export interface AddonValidationResult {
  readonly ok: boolean;
  readonly errors: readonly string[];
}

const KEBAB_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const ADDON_KIND_SET = new Set<string>(ADDON_KINDS);

export function defineAddon<TPayload>(manifest: AddonManifest<TPayload>): AddonManifest<TPayload> {
  const check = validateAddon(manifest);
  if (!check.ok) {
    throw new Error(`Invalid addon manifest "${String((manifest as { id?: unknown })?.id ?? '')}":\n- ${check.errors.join('\n- ')}`);
  }
  return Object.freeze({ ...manifest });
}

export function validateAddon(candidate: unknown): AddonValidationResult {
  const errors: string[] = [];
  if (!candidate || typeof candidate !== 'object') {
    return { ok: false, errors: ['addon manifest must be an object'] };
  }
  const m = candidate as Partial<AddonManifest>;
  if (typeof m.id !== 'string' || !KEBAB_ID_RE.test(m.id)) {
    errors.push('id must be a non-empty kebab-case identifier');
  }
  if (typeof m.kind !== 'string' || !ADDON_KIND_SET.has(m.kind)) {
    errors.push(`kind must be one of: ${ADDON_KINDS.join(', ')}`);
  }
  if (typeof m.targetModule !== 'string' || !KEBAB_ID_RE.test(m.targetModule)) {
    errors.push('targetModule must be a non-empty kebab-case module id');
  }
  if (typeof m.version !== 'string' || !SEMVER_RE.test(m.version)) {
    errors.push('version must be a valid semantic version');
  }
  if (typeof m.title !== 'string' || !m.title.trim()) {
    errors.push('title must be a non-empty string');
  }
  if (m.payload === undefined || m.payload === null) {
    errors.push('payload is required');
  }
  return { ok: errors.length === 0, errors };
}

export interface AddonRegistryEntry<TPayload = unknown> {
  readonly source: string;
  readonly addon: AddonManifest<TPayload>;
}

export function buildAddonRegistry(entries: readonly AddonRegistryEntry[]) {
  const byId = new Map<string, AddonRegistryEntry>();
  for (const entry of entries) {
    const check = validateAddon(entry.addon);
    if (!check.ok) {
      throw new Error(`${entry.source}: invalid addon:\n- ${check.errors.join('\n- ')}`);
    }
    const existing = byId.get(entry.addon.id);
    if (existing) {
      throw new Error(
        `${entry.source}: duplicate addon id "${entry.addon.id}" (already registered by ${existing.source})`,
      );
    }
    byId.set(entry.addon.id, entry);
  }
  return {
    addons: [...byId.values()].map((e) => e.addon),
    get: (id: string) => byId.get(id)?.addon,
    forModule: (targetModule: string) =>
      [...byId.values()].filter((e) => e.addon.targetModule === targetModule).map((e) => e.addon),
    byKind: (kind: AddonKind) =>
      [...byId.values()].filter((e) => e.addon.kind === kind).map((e) => e.addon),
  };
}
