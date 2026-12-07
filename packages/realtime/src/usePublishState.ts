import { useEffect, useRef } from 'react';

export type PublishStateDeps = readonly unknown[];
export type PublishStateFn = () => void;

/**
 * Host-authoritative shared-state publishing, done safely.
 *
 * The host mirrors its local game state into the room's shared state so
 * spectators and late joiners stay in sync. This must happen in an effect (never
 * during render) and must NOT re-run when `sharedState` itself changes — the
 * publish call updates sharedState, so depending on it would loop. This hook
 * encapsulates that: `publish` is held in a ref (always fresh, never a dep) and
 * only the caller-provided `deps` (the local state that should trigger a
 * publish) drive re-runs.
 *
 *   usePublishState(role === 'host', [board, gen], () => publishBoard(board, gen));
 */
export function usePublishState(
  enabled: boolean,
  deps: PublishStateDeps,
  publish: PublishStateFn,
): void {
  const publishRef = useRef(publish);
  publishRef.current = publish;
  useEffect(() => {
    if (enabled) publishRef.current();
    // publishRef is intentionally stable; only `enabled` + caller `deps` re-run.
    //
    // The spread is the whole point of the hook — the dependencies belong to the
    // caller, so they cannot be written out here and exhaustive-deps cannot
    // check them statically. Each call site passes a fixed-length array, which
    // is what React itself requires; the rule has nothing to verify and no
    // correct rewrite to suggest.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...deps]);
}
