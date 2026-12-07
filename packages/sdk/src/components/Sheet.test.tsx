/**
 * @vitest-environment happy-dom
 */
import { cleanup, fireEvent, render } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog, Sheet } from './Sheet';

afterEach(cleanup);

const base = {
  open: true,
  title: 'Cancel draft?',
  body: 'The draft journal is discarded.',
  confirmLabel: 'Cancel draft',
  onConfirm: () => undefined,
  onClose: () => undefined,
};

describe('ConfirmDialog', () => {
  it('keeps its defaults: a danger confirm and an English Cancel', () => {
    const { getByRole } = render(<ConfirmDialog {...base} />);
    expect(getByRole('button', { name: 'Cancel' })).toBeTruthy();
    expect(getByRole('button', { name: 'Cancel draft' }).className).toContain('shared-btn--danger');
    expect(getByRole('alertdialog').hasAttribute('dir')).toBe(false);
  });

  it('takes a cancel label, a primary tone, and a direction', () => {
    const { getByRole, queryByRole } = render(
      <ConfirmDialog {...base} cancelLabel="Keep draft" tone="primary" dir="rtl" />,
    );
    expect(queryByRole('button', { name: 'Cancel' })).toBeNull();
    expect(getByRole('button', { name: 'Keep draft' })).toBeTruthy();
    expect(getByRole('button', { name: 'Cancel draft' }).className).toContain(
      'shared-btn--primary',
    );
    expect(getByRole('alertdialog').getAttribute('dir')).toBe('rtl');
  });

  it('keeps the busy confirm button focused and ignores a second confirm', () => {
    const onConfirm = vi.fn();
    const { getByRole, rerender } = render(<ConfirmDialog {...base} onConfirm={onConfirm} />);
    const confirm = getByRole('button', { name: 'Cancel draft' }) as HTMLButtonElement;
    confirm.focus();
    rerender(<ConfirmDialog {...base} onConfirm={onConfirm} busy busyLabel="Annulation…" />);
    expect(confirm.textContent).toContain('Annulation…');
    expect(confirm.disabled).toBe(false);
    expect(confirm.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(confirm);
    fireEvent.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
    expect((getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

function DeleteRow({ kind }: { readonly kind: 'confirm' | 'sheet' }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const close = () => {
    setDeleted(true);
    setOpen(false);
  };
  return (
    <div>
      <h2 ref={headingRef} tabIndex={-1}>
        Invoices
      </h2>
      {!deleted && (
        <button type="button" onClick={() => setOpen(true)}>
          Delete INV-1
        </button>
      )}
      {kind === 'confirm' ? (
        <ConfirmDialog
          {...base}
          open={open}
          title="Delete INV-1?"
          confirmLabel="Delete invoice"
          restoreFocusTo={headingRef}
          onConfirm={close}
          onClose={() => setOpen(false)}
        />
      ) : (
        <Sheet
          open={open}
          title="INV-1"
          restoreFocusTo={headingRef}
          onClose={() => setOpen(false)}
          footer={
            <button type="button" onClick={close}>
              Delete invoice
            </button>
          }
        >
          Body
        </Sheet>
      )}
    </div>
  );
}

describe('restoreFocusTo', () => {
  it.each(['confirm', 'sheet'] as const)(
    'sends focus to the fallback when the %s trigger is removed',
    (kind) => {
      const { getByRole } = render(<DeleteRow kind={kind} />);
      const opener = getByRole('button', { name: 'Delete INV-1' });
      opener.focus();
      fireEvent.click(opener);
      fireEvent.click(getByRole('button', { name: 'Delete invoice' }));
      expect(document.activeElement).toBe(getByRole('heading', { name: 'Invoices' }));
    },
  );
});

describe('Sheet density', () => {
  afterEach(() => {
    delete document.documentElement.dataset['erpDensity'];
  });

  const overlayOf = (dialog: HTMLElement) => dialog.closest('.erp-overlay');

  it('takes the ERP page’s compact or spacious type scale', () => {
    document.documentElement.dataset['erpDensity'] = 'spacious';
    const { getByRole } = render(
      <Sheet open title="Invoice" onClose={() => undefined}>
        Body
      </Sheet>,
    );
    expect(overlayOf(getByRole('dialog'))?.getAttribute('data-density')).toBe('spacious');
  });

  it('follows the app density when the ERP page is comfortable or absent', () => {
    document.documentElement.dataset['erpDensity'] = 'comfortable';
    const { getByRole, unmount } = render(
      <Sheet open title="Invoice" onClose={() => undefined}>
        Body
      </Sheet>,
    );
    expect(overlayOf(getByRole('dialog'))?.hasAttribute('data-density')).toBe(false);
    unmount();
    delete document.documentElement.dataset['erpDensity'];
    const confirm = render(<ConfirmDialog {...base} />);
    expect(overlayOf(confirm.getByRole('alertdialog'))?.hasAttribute('data-density')).toBe(false);
  });
});
