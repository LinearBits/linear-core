/**
 * Join truthy class parts. Unlike `cn`, this does NOT run tailwind-merge —
 * components that layer `className` overrides rely on plain concatenation.
 */
export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}
