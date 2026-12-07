/**
 * Unified plugin contract (`@linearbits/sdk/plugin`): curriculum, encyclopedia,
 * editorial article, and animation content packs.
 *
 * Course packs needing the full animation runtime and course-review CLI helpers
 * may continue importing `@linearbits/plugin-sdk` (the facade backed by this
 * contract).
 */

export type PluginKind = 'course' | 'content' | 'animations' | 'encyclopedia' | 'editorial' | 'pack';

export interface PluginManifest<TContent = unknown> {
  readonly id: string;
  readonly apiVersion: 1;
  readonly version: string;
  readonly kind?: PluginKind;
  readonly displayName?: string;
  readonly description?: string;
  readonly requires?: readonly string[];
  readonly content?: TContent;
}

export interface PluginValidationResult {
  readonly ok: boolean;
  readonly errors: readonly string[];
}

const KEBAB_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const PLUGIN_KINDS: ReadonlySet<string> = new Set([
  'course',
  'content',
  'animations',
  'encyclopedia',
  'editorial',
  'pack',
]);

export function isPluginManifest(candidate: unknown): candidate is PluginManifest {
  return validatePlugin(candidate).ok;
}

export function definePlugin<TManifest extends PluginManifest>(manifest: TManifest): TManifest {
  const check = validatePlugin(manifest);
  if (!check.ok) {
    throw new Error(
      `Invalid plugin manifest "${String((manifest as { id?: unknown })?.id ?? '')}":\n- ${check.errors.join('\n- ')}`,
    );
  }
  return Object.freeze({ ...manifest });
}

export function validatePlugin(candidate: unknown): PluginValidationResult {
  const errors: string[] = [];
  if (!candidate || typeof candidate !== 'object') {
    return { ok: false, errors: ['plugin manifest must be an object'] };
  }
  const p = candidate as Partial<PluginManifest>;
  if (typeof p.id !== 'string' || !KEBAB_ID_RE.test(p.id)) {
    errors.push('id must be a non-empty kebab-case identifier');
  }
  if (p.apiVersion !== 1) {
    errors.push('apiVersion must be 1');
  }
  if (typeof p.version !== 'string' || !SEMVER_RE.test(p.version)) {
    errors.push('version must be a valid semantic version');
  }
  if (p.kind !== undefined && (typeof p.kind !== 'string' || !PLUGIN_KINDS.has(p.kind))) {
    errors.push(`kind must be one of: ${[...PLUGIN_KINDS].join(', ')}`);
  }
  if (p.requires !== undefined && (!Array.isArray(p.requires) || p.requires.some((r) => typeof r !== 'string' || !r.trim()))) {
    errors.push('requires must be an array of non-empty module IDs');
  }
  return { ok: errors.length === 0, errors };
}
