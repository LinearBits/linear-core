/**
 * "3m ago" / "2h ago" / "5d ago" for a timestamp.
 *
 * There used to be two of these — this one and a copy in
 * `web/src/lib/utils/relativeTime.ts` — and they disagreed. The learn
 * copy fixed two rounding bugs and guarded clock skew; this one, which the whole
 * admin console reads, still had both. They are one implementation now, and the
 * learn path is a re-export.
 */
export function relativeTime(iso: string | null | undefined): string {
  if (iso == null || typeof iso !== 'string' || iso.trim() === '') return '';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const secs = Math.round((Date.now() - then) / 1000);
  // Future timestamps (clock skew / scheduled items) are negative — treat as
  // "just now" explicitly so they never fall through to the "…ago" buckets.
  if (secs < 0) return 'just now';
  if (secs < 60) return 'just now';
  // Floor, not round: rounding first pushed 59.5 minutes into the `mins < 60`
  // branch as "60m ago", and 23.5 hours past the hour bucket into "1d ago".
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}
