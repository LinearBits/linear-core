import { useId, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { chromeText } from '@linearbits/design/ui/chromeTypography';
import { focusRing, RADIUS_CTRL, RADIUS_SHELL } from '@linearbits/design/ui/typography';
import { Btn } from '@linearbits/design/ui/formControls';
import { cn } from '@linearbits/design/ui/cn';
import { useBodyScrollLock } from '@linearbits/design/ui/useBodyScrollLock';
import { useFocusTrap } from '@linearbits/design/ui/useFocusTrap';
import { useModuleScreen } from './screen';

/**
 * Right-hand side sheet (record detail, create / edit forms) and the centred
 * confirm dialog. Both trap focus, close on Escape, and restore focus to the
 * trigger — Learn's dialog behaviour, drawn in ERP proportions. When the
 * trigger is removed or disabled by what the dialog did, focus goes to
 * `restoreFocusTo` instead of the page body.
 */
function Overlay({
  open,
  onClose,
  labelledBy,
  className,
  role = 'dialog',
  dir,
  restoreFocusTo,
  children,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly labelledBy: string;
  readonly className: string;
  readonly role?: 'dialog' | 'alertdialog';
  readonly dir?: 'ltr' | 'rtl' | 'auto' | undefined;
  readonly restoreFocusTo?: RefObject<HTMLElement | null> | undefined;
  readonly children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  // Portalled out of the app frame, so the screen's hue is set here again.
  const hue = useModuleScreen()?.hue ?? 'indigo';
  useFocusTrap(open, panelRef, { onEscape: onClose, fallbackFocusRef: restoreFocusTo });
  useBodyScrollLock(open);
  if (!open || typeof document === 'undefined') return null;
  // The ERP page's compact or spacious type scale; comfortable follows the app's, as the page does.
  const erpDensity = document.documentElement.dataset['erpDensity'];
  const density = erpDensity === 'compact' || erpDensity === 'spacious' ? erpDensity : undefined;
  return createPortal(
    <div
      data-erp-hue={hue}
      data-density={density}
      className="erp-overlay fixed inset-0 z-[80] flex"
    >
      <button
        type="button"
        aria-label="Close"
        tabIndex={-1}
        className="absolute inset-0 cursor-default bg-[color:color-mix(in_srgb,var(--bg)_70%,transparent)] backdrop-blur-sm"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        role={role}
        dir={dir}
        aria-modal="true"
        aria-labelledby={labelledBy}
        className={cn('relative flex flex-col bg-panel text-ink shadow-2xl', className)}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function Sheet({
  open,
  onClose,
  title,
  subtitle,
  footer,
  restoreFocusTo,
  children,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  readonly subtitle?: string | undefined;
  readonly footer?: ReactNode;
  /** Focus lands here on close when the trigger is gone or disabled. */
  readonly restoreFocusTo?: RefObject<HTMLElement | null> | undefined;
  readonly children: ReactNode;
}) {
  const id = useId();
  return (
    <Overlay
      open={open}
      onClose={onClose}
      labelledBy={id}
      restoreFocusTo={restoreFocusTo}
      className="erp-sheet ml-auto h-full w-full max-w-[min(36rem,100vw)] border-l border-edge"
    >
      <header className="flex items-start gap-3 border-b border-edge px-4 pt-3.5 pb-3">
        <div className="min-w-0 flex-1">
          <h2 id={id} className={cn(chromeText.title, 'truncate')}>
            {title}
          </h2>
          {subtitle && (
            <p className={cn(chromeText.xs, 'mt-0.5 font-medium text-[var(--eh-ink)]')}>
              {subtitle}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close panel"
          className={cn(
            'grid size-8 place-items-center text-ink3 hover:bg-panel2 hover:text-ink',
            RADIUS_CTRL,
            focusRing,
          )}
        >
          <X className="size-4" />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">{children}</div>
      {footer && (
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-edge bg-panel2 px-4 py-2.5">
          {footer}
        </footer>
      )}
    </Overlay>
  );
}

/**
 * A centred confirmation. `tone` draws the confirm button as `danger` (the
 * default) or `primary` for a step that destroys nothing. `cancelLabel`,
 * `busyLabel`, and `dir` localise it.
 */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel = 'Cancel',
  busyLabel = 'Working…',
  tone = 'danger',
  dir,
  busy = false,
  restoreFocusTo,
  onConfirm,
  onClose,
}: {
  readonly open: boolean;
  readonly title: string;
  readonly body: string;
  readonly confirmLabel: string;
  readonly cancelLabel?: string | undefined;
  readonly busyLabel?: string | undefined;
  readonly tone?: 'danger' | 'primary' | undefined;
  readonly dir?: 'ltr' | 'rtl' | 'auto' | undefined;
  readonly busy?: boolean;
  /** Focus lands here on close when the trigger is gone or disabled. */
  readonly restoreFocusTo?: RefObject<HTMLElement | null> | undefined;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}) {
  const id = useId();
  return (
    <Overlay
      open={open}
      onClose={busy ? () => undefined : onClose}
      labelledBy={id}
      role="alertdialog"
      dir={dir}
      restoreFocusTo={restoreFocusTo}
      className={cn(
        'erp-confirm m-auto w-[min(26rem,calc(100vw-2rem))] border border-edge p-4',
        RADIUS_SHELL,
      )}
    >
      <h2 id={id} className={cn(chromeText.title)}>
        {title}
      </h2>
      <p className={cn(chromeText.sm, 'mt-2 text-ink2')}>{body}</p>
      <div className="mt-4 flex justify-end gap-2">
        <Btn variant="quiet" onClick={onClose} disabled={busy}>
          {cancelLabel}
        </Btn>
        <Btn variant={tone === 'primary' ? 'primary' : 'danger'} onClick={onConfirm} loading={busy}>
          {busy ? busyLabel : confirmLabel}
        </Btn>
      </div>
    </Overlay>
  );
}
