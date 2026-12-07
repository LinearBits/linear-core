/**
 * Shared, presentational form primitives (labels, buttons, inputs) used across
 * canvas nodes, effect controls, and plugin panels. Depends only on design
 * tokens + cn, so it sits in the shared components leaf instead of shell/canvas.
 * `nodeui` re-exports these for its existing consumers.
 *
 * `Button` moved here verbatim when `src/components/ui` — the second, barrel-less
 * home for UI primitives — was retired (see src/design/README.md). It stayed out
 * of the `design/components` barrel because it is the whole tree's only user of
 * `class-variance-authority` and `@radix-ui/react-slot`, and that barrel is a
 * react-only leaf 143 modules import: putting two runtime dependencies behind it
 * would push them into every chunk that touches a Chip. `Btn` below is a narrowed
 * wrapper over `Button` (five variants, two sizes, `loading`, no `asChild`);
 * they sit in one file so the redundancy is visible to whoever settles it.
 */
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import {
  cloneElement,
  forwardRef,
  Fragment,
  isValidElement,
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from './cn';
import { nodeText, RADIUS_CTRL } from './typography';

/** Uppercase field/section label. */
export function Label({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}): ReactNode {
  return (
    <span className={cn(nodeText.label, 'shared-label text-ink3', className)}>{children}</span>
  );
}

/** Muted one-line helper copy. */
export function Hint({
  children,
  className,
  id,
}: {
  readonly children: ReactNode;
  readonly className?: string | undefined;
  readonly id?: string | undefined;
}): ReactNode {
  return (
    <p id={id} className={cn(nodeText.sm, 'shared-hint leading-snug text-ink3', className)}>
      {children}
    </p>
  );
}

/**
 * shadcn/ui-style button primitive — shared variant vocabulary for canvas + shell.
 */
const buttonVariants = cva(
  'ui-button nodrag inline-flex items-center justify-center gap-1.5 font-medium outline-none transition-[background-color,border-color,color,box-shadow,opacity,transform] active:translate-y-px disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-accent/70 focus-visible:ring-offset-2 focus-visible:ring-offset-bg',
  {
    variants: {
      variant: {
        primary: 'ui-button--primary bg-accent text-[var(--accent-contrast)] hover:opacity-90',
        good: 'ui-button--good bg-good text-[var(--accent-contrast)] hover:opacity-90',
        ghost: 'ui-button--ghost bg-panel2/50 text-ink2 hover:bg-panel2 hover:text-ink',
        quiet: 'ui-button--quiet text-ink3 hover:bg-panel2 hover:text-ink',
        danger: 'ui-button--danger text-bad hover:bg-badbg',
      },
      size: {
        xs: 'ui-button--xs px-2 py-1 text-[0.75rem]',
        sm: 'ui-button--sm px-2.5 py-1.5 text-[0.8125rem]',
        md: 'ui-button--md px-3 py-2 text-[0.875rem]',
        lg: 'ui-button--lg px-4 py-2.5 text-[0.9375rem]',
        icon: 'ui-button--icon aspect-square p-1.5',
      },
    },
    defaultVariants: {
      variant: 'ghost',
      size: 'sm',
    },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /**
   * Show a leading spinner while an action is in flight. The button stays
   * focusable (`aria-disabled`, `aria-busy`) and ignores clicks, including a
   * form's implicit submission, until it settles.
   */
  loading?: boolean;
}

const BUSY_CLS = 'cursor-progress opacity-60 hover:opacity-60 active:translate-y-0';

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      loading = false,
      type,
      disabled,
      children,
      onClick,
      ...props
    },
    ref,
  ) => {
    const Comp = asChild ? Slot : 'button';
    const resolvedVariant = variant ?? 'ghost';
    const resolvedSize = size ?? 'sm';
    // Slot requires exactly one child, so the loading spinner only applies to a
    // real <button>.
    const showSpinner = loading && !asChild;
    // A disabled button that holds focus drops it to <body>, so a busy one is
    // only marked disabled and swallows its own activation.
    const busy = showSpinner && !disabled;
    const guardedClick = busy
      ? (event: MouseEvent<HTMLButtonElement>) => {
          event.preventDefault();
          event.stopPropagation();
        }
      : onClick;
    return (
      <Comp
        ref={ref}
        type={asChild ? undefined : (type ?? 'button')}
        data-variant={resolvedVariant}
        data-size={resolvedSize}
        disabled={asChild ? undefined : disabled}
        aria-busy={loading || undefined}
        className={cn(
          buttonVariants({ variant: resolvedVariant, size: resolvedSize }),
          RADIUS_CTRL,
          busy && BUSY_CLS,
          className,
        )}
        {...props}
        {...(busy ? { 'aria-disabled': true } : {})}
        onClick={guardedClick}
      >
        {showSpinner ? (
          <>
            <Loader2 className="size-[1em] animate-spin motion-reduce:animate-none" aria-hidden />
            {children}
          </>
        ) : (
          children
        )}
      </Comp>
    );
  },
);
Button.displayName = 'Button';

type BtnVariant = 'primary' | 'good' | 'ghost' | 'quiet' | 'danger';
type BtnSize = 'xs' | 'sm';

const BTN_VARIANT: Readonly<
  Record<BtnVariant, NonNullable<Parameters<typeof buttonVariants>[0]>['variant']>
> = {
  primary: 'primary',
  good: 'good',
  ghost: 'ghost',
  quiet: 'quiet',
  danger: 'danger',
};

const BTN_SIZE: Readonly<
  Record<BtnSize, NonNullable<Parameters<typeof buttonVariants>[0]>['size']>
> = {
  xs: 'xs',
  sm: 'sm',
};

/**
 * A pointer target of at least 32px (40px on a coarse pointer) for small
 * buttons, drawn as an invisible `::after` so the layout does not change.
 */
const HIT_AREA_CLS =
  'shared-btn--hit relative after:absolute after:inset-x-[min(0px,calc(50%_-_16px))] after:inset-y-[min(0px,calc(50%_-_16px))] pointer-coarse:after:inset-x-[min(0px,calc(50%_-_20px))] pointer-coarse:after:inset-y-[min(0px,calc(50%_-_20px))]';

/**
 * The single button vocabulary — every node button is one of these. `loading`
 * swaps the icon for a spinner and sets `aria-busy` and `aria-disabled`: the
 * button keeps focus but ignores clicks and submits, so a submit cannot run
 * twice. `ref` reaches the `<button>`. Extra-small and icon-only buttons get a
 * 32px hit area (40px on touch) without growing.
 */
export const Btn = forwardRef<
  HTMLButtonElement,
  {
    readonly variant?: BtnVariant;
    readonly size?: BtnSize;
    readonly icon?: ReactNode;
    readonly loading?: boolean | undefined;
  } & ButtonHTMLAttributes<HTMLButtonElement>
>(function Btn(
  { variant = 'ghost', size = 'sm', icon, loading = false, children, className, ...rest },
  ref,
) {
  const iconOnly =
    Boolean(icon) && (children === undefined || children === null || children === false);
  return (
    <Button
      {...rest}
      ref={ref}
      type={rest.type ?? 'button'}
      variant={BTN_VARIANT[variant]}
      size={BTN_SIZE[size]}
      loading={loading}
      className={cn(
        'shared-btn',
        `shared-btn--${variant}`,
        `shared-btn--${size}`,
        (size === 'xs' || iconOnly) && HIT_AREA_CLS,
        className,
      )}
    >
      {icon && !loading && <span className="shared-btn__icon">{icon}</span>}
      {children}
    </Button>
  );
});

type ControlProps = Record<string, unknown>;

/** Links a field's only control to its hint or error, and marks it invalid or required. */
function linkControl(
  children: ReactNode,
  describedBy: string | undefined,
  invalid: boolean,
  required: boolean,
): ReactNode {
  if (!isValidElement<ControlProps>(children) || children.type === Fragment) return children;
  const own = children.props;
  const extra: ControlProps = {};
  if (describedBy) {
    const theirs = typeof own['aria-describedby'] === 'string' ? own['aria-describedby'] : '';
    extra['aria-describedby'] = theirs ? `${theirs} ${describedBy}` : describedBy;
  }
  if (invalid && own['aria-invalid'] === undefined) extra['aria-invalid'] = true;
  if (required && own['aria-required'] === undefined) extra['aria-required'] = true;
  return Object.keys(extra).length > 0
    ? cloneElement(children as ReactElement<ControlProps>, extra)
    : children;
}

/**
 * A labelled control with a hint or an error under it. When the child is a
 * single element, it is described by the hint or error (`aria-describedby`,
 * merged with its own), marked `aria-invalid` while there is an error, and
 * `aria-required` when `required`, unless it sets those itself. `required`
 * also draws a decorative asterisk after the label. The hint and error sit
 * outside the `<label>`, so they describe the control without joining its name.
 */
export function Field({
  label,
  hint,
  error,
  children,
  dense,
  required = false,
  className,
}: {
  readonly label?: string | undefined;
  readonly hint?: string | undefined;
  readonly error?: ReactNode;
  readonly children: ReactNode;
  readonly dense?: boolean | undefined;
  readonly required?: boolean | undefined;
  readonly className?: string | undefined;
}): ReactNode {
  const hintId = useId();
  const errorId = useId();
  const describedBy = error ? errorId : hint ? hintId : undefined;
  const gap = dense ? 'gap-0.5' : 'gap-1';
  return (
    <div
      className={cn('shared-field flex flex-col', gap, dense && 'shared-field--dense', className)}
    >
      <label className={cn('flex min-w-0 flex-col', gap)}>
        {label && (
          <Label
            className={cn('shared-field__label', dense && '!text-[length:var(--node-fs-xs,12px)]')}
          >
            {label}
            {required && (
              <span aria-hidden="true" className="shared-field__required ms-0.5 text-bad">
                *
              </span>
            )}
          </Label>
        )}
        {linkControl(children, describedBy, Boolean(error), required)}
      </label>
      {error ? (
        <span
          id={errorId}
          role="alert"
          className={cn(
            'shared-field__error text-[length:var(--node-fs-xs,12px)] font-medium text-bad',
            dense && 'leading-none',
          )}
        >
          {error}
        </span>
      ) : hint ? (
        <Hint id={hintId} className="shared-field__hint">
          {hint}
        </Hint>
      ) : null}
    </div>
  );
}

/** Shared input class (used by TextInput/TextArea and canvas SearchInput). */
export const INPUT_CLS = `shared-input nodrag w-full border border-edge bg-panel2 px-2 py-1.5 ${nodeText.sm} text-ink outline-none transition-colors placeholder:text-ink3 focus:border-accent ${RADIUS_CTRL}`;

/** A text input; `ref` reaches the `<input>`. */
export const TextInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function TextInput(props, ref) {
    return (
      <input
        {...props}
        ref={ref}
        data-invalid={props['aria-invalid'] ? 'true' : undefined}
        className={cn(INPUT_CLS, 'shared-text-input', props.className)}
      />
    );
  },
);

export const TextArea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function TextArea(props, ref) {
  return (
    <textarea
      {...props}
      ref={ref}
      data-invalid={props['aria-invalid'] ? 'true' : undefined}
      className={cn(
        INPUT_CLS,
        'shared-text-area min-h-[4.5rem] resize-none leading-relaxed',
        props.className,
      )}
    />
  );
});
