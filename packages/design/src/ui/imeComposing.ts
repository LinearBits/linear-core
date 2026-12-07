/**
 * True while an IME (Japanese, Chinese, Korean…) is composing text. The Enter
 * that commits a composition, and an Escape that cancels one, belong to the
 * IME, not the field: acting on them submits a half-typed query or name.
 * keyCode 229 covers Safari, which reports the committing Enter after
 * compositionend. Accepts React and native keyboard events.
 */
export function isImeComposing(
  event: Pick<KeyboardEvent, 'keyCode'> & {
    isComposing?: boolean;
    nativeEvent?: { isComposing?: boolean };
  },
): boolean {
  return Boolean(event.nativeEvent?.isComposing ?? event.isComposing) || event.keyCode === 229;
}
