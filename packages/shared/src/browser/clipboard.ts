import { policyAllows } from './permissionsPolicy';

/**
 * One way to put text on the clipboard.
 *
 * The async Clipboard API is the good path, but it is gated on the
 * `clipboard-write` permissions policy: embedded in an iframe without
 * `allow="clipboard-write"`, `navigator.clipboard.writeText` both logs a
 * console violation and rejects. Every copy button in the app would then be
 * quietly broken — so this falls back to the legacy `execCommand('copy')`,
 * which is not policy-gated and still works in every engine that ships.
 *
 * Rejects (rather than returning a flag) so it drops into the call sites that
 * already wrap `navigator.clipboard.writeText` in a try/catch and toast the
 * failure.
 */

/** True when SOME path to the clipboard exists — either API counts. */
export function clipboardWriteSupported(): boolean {
  return asyncClipboardAvailable() || legacyCopyAvailable();
}

function asyncClipboardAvailable(): boolean {
  try {
    if (typeof navigator === 'undefined') return false;
    if (typeof navigator.clipboard?.writeText !== 'function') return false;
    // Not a nicety: skipping the blocked call is what keeps the violation out
    // of the console and gets us to the fallback without a round trip.
    return policyAllows('clipboard-write');
  } catch {
    return false;
  }
}

function legacyCopyAvailable(): boolean {
  try {
    return typeof document !== 'undefined' && typeof document.execCommand === 'function';
  } catch {
    return false;
  }
}

/**
 * The pre-Clipboard-API copy: a hidden textarea, a selection, and one
 * execCommand. Focus is put back where it was — this runs from buttons inside
 * dialogs, and a copy that silently moved focus out of the dialog breaks the
 * keyboard user's place.
 */
function legacyCopy(text: string): boolean {
  if (!legacyCopyAvailable() || !document.body) return false;
  const previous = document.activeElement as HTMLElement | null;
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.setAttribute('aria-hidden', 'true');
  area.style.position = 'fixed';
  area.style.top = '0';
  area.style.opacity = '0';
  area.style.pointerEvents = 'none';
  document.body.appendChild(area);
  try {
    area.select();
    area.setSelectionRange?.(0, area.value.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
    try {
      previous?.focus?.();
    } catch {
      /* the element may have been unmounted mid-copy */
    }
  }
}

/** Writes `text` to the clipboard, or rejects if no path to it worked. */
export async function writeClipboardText(text: string): Promise<void> {
  if (asyncClipboardAvailable()) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // A live refusal (no user gesture, no focus, permission denied) — the
      // legacy path is still worth one try before giving up.
    }
  }
  if (legacyCopy(text)) return;
  throw new Error('The clipboard is not available here.');
}

/** Flag-returning form for the `ClipboardPort` contract. Never throws. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await writeClipboardText(text);
    return true;
  } catch {
    return false;
  }
}
