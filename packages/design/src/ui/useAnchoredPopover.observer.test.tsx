/**
 * @vitest-environment happy-dom
 */
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAnchoredPopover } from './useAnchoredPopover';

const observed: Element[] = [];

class RecordingResizeObserver {
  observe(target: Element) {
    observed.push(target);
  }
  unobserve() {}
  disconnect() {}
}

function Popover({ open }: { open: boolean }) {
  const { anchorRef, panelRef, pos, panelStyle } = useAnchoredPopover(open, () => {}, 'left', 240);
  return (
    <div>
      <button ref={anchorRef} type="button">
        trigger
      </button>
      {open && pos && (
        <div ref={panelRef} data-testid="panel" style={panelStyle}>
          panel
        </div>
      )}
    </div>
  );
}

afterEach(() => {
  cleanup();
  observed.length = 0;
  vi.unstubAllGlobals();
});

function NamedPopover({ open }: { open: boolean }) {
  const { anchorRef, panelRef, pos, panelStyle } = useAnchoredPopover(open, () => {}, 'left', 240);
  return (
    <div>
      <button ref={anchorRef} type="button" aria-controls="own-panel">
        trigger
      </button>
      {open && pos && (
        <div ref={panelRef} id="own-panel" data-testid="panel" style={panelStyle}>
          panel
        </div>
      )}
    </div>
  );
}

function NestedPopover({ onClose }: { onClose: () => void }) {
  const { anchorRef, panelRef, pos, panelStyle } = useAnchoredPopover({
    open: true,
    onClose,
    keepOpenOn: (target) => target instanceof Element && target.closest('.nested') !== null,
  });
  return (
    <div>
      <button ref={anchorRef} type="button">
        trigger
      </button>
      {pos && (
        <div ref={panelRef} style={panelStyle}>
          panel
        </div>
      )}
      <div className="nested">nested popup</div>
      <p>page</p>
    </div>
  );
}

describe('useAnchoredPopover', () => {
  it('stays open for a press inside a nested popup and closes for one outside', () => {
    const onClose = vi.fn();
    const { getByText } = render(<NestedPopover onClose={onClose} />);
    fireEvent.pointerDown(getByText('nested popup'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.pointerDown(getByText('page'));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('observes a panel that only mounts once its position is known', () => {
    vi.stubGlobal('ResizeObserver', RecordingResizeObserver);
    const { getByTestId } = render(<Popover open />);
    expect(observed).toContain(getByTestId('panel'));
  });

  it('names the open panel in the trigger aria-controls and drops it on close', () => {
    const { getByRole, getByTestId, rerender } = render(<Popover open />);
    const trigger = getByRole('button', { name: 'trigger' });
    const panel = getByTestId('panel');
    expect(panel.id).not.toBe('');
    expect(trigger.getAttribute('aria-controls')).toBe(panel.id);
    expect(document.getElementById(panel.id)).toBe(panel);

    rerender(<Popover open={false} />);
    expect(trigger.hasAttribute('aria-controls')).toBe(false);
  });

  it('keeps a trigger that names its own panel', () => {
    const { getByRole, rerender } = render(<NamedPopover open />);
    const trigger = getByRole('button', { name: 'trigger' });
    expect(trigger.getAttribute('aria-controls')).toBe('own-panel');
    rerender(<NamedPopover open={false} />);
    expect(trigger.getAttribute('aria-controls')).toBe('own-panel');
  });
});
