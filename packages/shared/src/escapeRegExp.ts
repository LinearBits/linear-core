const REGEXP_SPECIAL = /[.*+?^${}()|[\]\\]/g;

/** Escape `value` so it matches itself literally inside a `RegExp` source. */
export function escapeRegExp(value: string): string {
  return value.replace(REGEXP_SPECIAL, '\\$&');
}
