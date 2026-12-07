const PLAIN_NUMBER_RE = /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i;
const FORMULA_LEAD_RE = /^[\t\r]|^\s*[=+\-@]/;

function formatCsvValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function sanitizeCsvText(text: string): string {
  // Plain numeric scalars stay unprefixed so negative numbers (-5, -2.5, 1e-3)
  // keep numeric sorting/sums in spreadsheets, while formula leads (even after
  // leading spaces) are neutralized with a leading apostrophe.
  if (PLAIN_NUMBER_RE.test(text)) return text;
  return FORMULA_LEAD_RE.test(text) ? `'${text}` : text;
}

/** Format one RFC-4180 CSV cell with spreadsheet formula-injection protection. */
export function csvCell(value: unknown): string {
  const safe = sanitizeCsvText(formatCsvValue(value));
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Always-quoted CSV cell helper with formula-injection protection. */
export function quotedCsvCell(value: unknown): string {
  const safe = sanitizeCsvText(formatCsvValue(value));
  return `"${safe.replace(/"/g, '""')}"`;
}
