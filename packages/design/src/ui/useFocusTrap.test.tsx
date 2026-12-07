/**
 * @vitest-environment happy-dom
 */
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { useRef, useState, type RefObject } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { useFocusTrap } from './useFocusTrap';

afterEach(cleanup);

function Trap({
  fallbackRef,
  onClose,
}: {
  readonly fallbackRef: RefObject<HTMLElement | null> | undefined;
  readonly onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useFocusTrap(true, panelRef, { fallbackFocusRef: fallbackRef });
  return (
    <div ref={panelRef}>
      <button type="button" onClick={onClose}>
        Confirm
      </button>
    </div>
  );
}

/** A list whose row button opens the trap; confirming can disable or remove it. */
function Harness({
  effect,
  withFallback = true,
}: {
  readonly effect: 'disable' | 'remove' | 'none';
  readonly withFallback?: boolean;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState(false);
  const [changed, setChanged] = useState(false);
  const [removedLater, setRemovedLater] = useState(false);
  return (
    <div>
      <h2 ref={headingRef} tabIndex={-1}>
        History
      </h2>
      {!(effect === 'remove' && changed) && !removedLater && (
        <button
          type="button"
          disabled={effect === 'disable' && changed}
          onClick={() => setOpen(true)}
        >
          Clear
        </button>
      )}
      <button type="button" onClick={() => setRemovedLater(true)}>
        Remove row later
      </button>
      {open && (
        <Trap
          fallbackRef={withFallback ? headingRef : undefined}
          onClose={() => {
            setChanged(effect !== 'none');
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

function openAndConfirm(getByRole: (role: string, opts: { name: string }) => HTMLElement) {
  const opener = getByRole('button', { name: 'Clear' });
  opener.focus();
  fireEvent.click(opener);
  fireEvent.click(getByRole('button', { name: 'Confirm' }));
}

it('focuses the first control when the preferred programmatic target is hidden', () => {
  function HiddenInitialTarget() {
    const panelRef = useRef<HTMLDivElement>(null);
    useFocusTrap(true, panelRef, { initialFocusSelector: '#hidden-target' });
    return (
      <div ref={panelRef}>
        <div style={{ display: 'none' }}>
          <h2 id="hidden-target" tabIndex={-1}>
            History
          </h2>
        </div>
        <button type="button">Confirm</button>
      </div>
    );
  }

  const { getByRole } = render(<HiddenInitialTarget />);
  expect(document.activeElement).toBe(getByRole('button', { name: 'Confirm' }));
});

describe('useFocusTrap fallbackFocusRef', () => {
  it('restores focus to the trigger when it is still there', () => {
    const { getByRole } = render(<Harness effect="none" />);
    openAndConfirm(getByRole);
    expect(document.activeElement).toBe(getByRole('button', { name: 'Clear' }));
  });

  it('moves focus to the fallback when confirming disabled the trigger', () => {
    const { getByRole } = render(<Harness effect="disable" />);
    openAndConfirm(getByRole);
    expect(document.activeElement).toBe(getByRole('heading', { name: 'History' }));
  });

  it('moves focus to the fallback when confirming removed the trigger', () => {
    const { getByRole } = render(<Harness effect="remove" />);
    openAndConfirm(getByRole);
    expect(document.activeElement).toBe(getByRole('heading', { name: 'History' }));
  });

  it('catches a trigger removed after the dialog closed', async () => {
    const { getByRole, queryByRole } = render(<Harness effect="none" />);
    openAndConfirm(getByRole);
    const opener = getByRole('button', { name: 'Clear' });
    expect(document.activeElement).toBe(opener);
    // A list reload drops the row while focus still sits on it.
    act(() => {
      getByRole('button', { name: 'Remove row later' }).dispatchEvent(
        new MouseEvent('click', { bubbles: true }),
      );
    });
    expect(queryByRole('button', { name: 'Clear' })).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(getByRole('heading', { name: 'History' })),
    );
  });

  it('leaves focus alone without a fallback', () => {
    const { getByRole } = render(<Harness effect="remove" withFallback={false} />);
    openAndConfirm(getByRole);
    expect(document.activeElement).not.toBe(getByRole('heading', { name: 'History' }));
  });
});
