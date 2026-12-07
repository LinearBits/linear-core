import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Briefcase, Gamepad2, LayoutGrid, PenTool, SquarePen, Warehouse } from 'lucide-react';
import { cn } from './cn';
import { chromeText } from './chromeTypography';
import { type FeatureTone } from './FeatureSelectorPopover';
import { useAnchoredPopover } from './useAnchoredPopover';
import { appendFromParam } from '../api/appLinks';
import {
  otherProductApps,
  productApp,
  type ProductApp,
  type ProductAppId,
} from '../api/productApps';

/** Set after the first auto-open so the intro does not replay. */
export const PRODUCT_APPS_MENU_INTRO_KEY = 'linear-pad:product-apps-menu-intro-seen';
const INTRO_DURATION_MS = 2500;

export type ProductAppsMenuExtra = {
  readonly id: string;
  readonly label: string;
  readonly blurb: string;
  readonly icon?: ReactNode;
  /** Card tint — defaults to accent for extras. */
  readonly tone?: FeatureTone;
  readonly onClick: () => void;
};

export interface ProductAppsMenuProps {
  /** The app rendering the menu — shown as the current entry, not linked. */
  readonly currentApp: ProductAppId;
  readonly align?: 'left' | 'right';
  /** Pad-local actions (e.g. Learning Studio) shown beside sibling app cards. */
  readonly extras?: readonly ProductAppsMenuExtra[];
  /** Pad-local actions rendered on a second row below the primary cards. */
  readonly secondaryExtras?: readonly ProductAppsMenuExtra[];
  readonly triggerClassName?: string;
  readonly className?: string;
}

const TRIGGER =
  'grid h-8 w-8 place-items-center rounded-full border border-transparent text-ink2 outline-none transition hover:bg-panel2 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent/40';

const CARD_WIDTH_PX = 72;
const CARD_GAP_PX = 4;
const PANEL_PADDING_X_PX = 8;

const APP_TONES: Record<ProductAppId, FeatureTone> = {
  pad: 'accent',
  jobs: 'team1',
  games: 'team2',
  memory: 'good',
};

function panelWidthForCount(count: number): number {
  const n = Math.max(1, count);
  return n * CARD_WIDTH_PX + (n - 1) * CARD_GAP_PX + PANEL_PADDING_X_PX;
}

function appIcon(id: ProductAppId): ReactNode {
  switch (id) {
    case 'jobs':
      return <Briefcase />;
    case 'games':
      return <Gamepad2 />;
    case 'memory':
      return <Warehouse />;
    case 'pad':
    default:
      return <SquarePen />;
  }
}

function readIntroSeen(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(PRODUCT_APPS_MENU_INTRO_KEY) != null;
  } catch {
    return true;
  }
}

function markIntroSeen(): void {
  try {
    localStorage.setItem(PRODUCT_APPS_MENU_INTRO_KEY, '1');
  } catch {
    // Private mode / blocked storage — skip persistence.
  }
}

/** Soft tinted surfaces so each product card reads as its own color. */
function cardTone(tone: FeatureTone = 'accent') {
  switch (tone) {
    case 'good':
      return {
        card: 'border-good/25 bg-goodbg/50 hover:border-good/45 hover:bg-goodbg/80 hover:shadow-[var(--shadow-sm)]',
        icon: 'border-good/35 bg-panel text-good group-hover:border-good/50',
        ring: 'focus-visible:ring-good/40',
      };
    case 'team1':
      return {
        card:
          'border-[color-mix(in_srgb,var(--team1-stroke)_28%,var(--border))] bg-[var(--team1-bg)] hover:border-[color-mix(in_srgb,var(--team1-stroke)_48%,var(--border))] hover:shadow-[var(--shadow-sm)]',
        icon:
          'border-[color-mix(in_srgb,var(--team1-stroke)_40%,var(--border))] bg-panel text-[var(--team1-stroke)] group-hover:border-[color-mix(in_srgb,var(--team1-stroke)_55%,var(--border))]',
        ring: 'focus-visible:ring-[color-mix(in_srgb,var(--team1-stroke)_40%,transparent)]',
      };
    case 'team2':
      return {
        card:
          'border-[color-mix(in_srgb,var(--team2-stroke)_28%,var(--border))] bg-[var(--team2-bg)] hover:border-[color-mix(in_srgb,var(--team2-stroke)_48%,var(--border))] hover:shadow-[var(--shadow-sm)]',
        icon:
          'border-[color-mix(in_srgb,var(--team2-stroke)_40%,var(--border))] bg-panel text-[var(--team2-stroke)] group-hover:border-[color-mix(in_srgb,var(--team2-stroke)_55%,var(--border))]',
        ring: 'focus-visible:ring-[color-mix(in_srgb,var(--team2-stroke)_40%,transparent)]',
      };
    case 'accent':
    default:
      return {
        card: 'border-accent/25 bg-accentbg/50 hover:border-accent/45 hover:bg-accentbg/80 hover:shadow-[var(--shadow-sm)]',
        icon: 'border-accent/35 bg-panel text-accent group-hover:border-accent/50',
        ring: 'focus-visible:ring-accent/40',
      };
  }
}

const CARD_CLASS =
  'product-apps-card group flex w-[4.5rem] shrink-0 flex-col items-center gap-1 rounded-lg border px-1 py-1.5 text-center outline-none transition-[colors,transform,box-shadow] duration-150 hover:scale-[1.03] active:scale-[0.97] focus-visible:-translate-y-0.5 focus-visible:ring-2';

/**
 * Compact switcher between the sibling Linear apps. One icon in shell chrome
 * instead of extra primary-nav entries per product.
 */
function ExtraCard({
  extra,
  onSelect,
}: {
  extra: ProductAppsMenuExtra;
  onSelect: () => void;
}) {
  const tone = cardTone(extra.tone ?? 'good');
  return (
    <button
      type="button"
      role="menuitem"
      title={extra.blurb ? `${extra.label} — ${extra.blurb}` : extra.label}
      onClick={() => {
        extra.onClick();
        onSelect();
      }}
      className={cn(CARD_CLASS, tone.card, tone.ring)}
    >
      <span
        className={cn(
          'grid h-9 w-9 place-items-center rounded-lg border border-dashed transition [&>svg]:h-5 [&>svg]:w-5',
          tone.icon,
        )}
      >
        {extra.icon ?? <PenTool />}
      </span>
      <span className={cn('w-full truncate font-medium text-ink', chromeText.xs)}>{extra.label}</span>
    </button>
  );
}

export function ProductAppsMenu({
  currentApp,
  align = 'right',
  extras = [],
  secondaryExtras = [],
  triggerClassName,
  className,
}: ProductAppsMenuProps) {
  const [open, setOpen] = useState(false);
  const introActiveRef = useRef(false);
  const introTimerRef = useRef<number | null>(null);

  const endIntro = useCallback(() => {
    introActiveRef.current = false;
    if (introTimerRef.current != null) {
      window.clearTimeout(introTimerRef.current);
      introTimerRef.current = null;
    }
  }, []);

  const close = useCallback(() => {
    endIntro();
    setOpen(false);
  }, [endIntro]);

  useEffect(() => {
    if (readIntroSeen()) return;
    markIntroSeen();
    introActiveRef.current = true;
    setOpen(true);
    introTimerRef.current = window.setTimeout(() => {
      if (introActiveRef.current) setOpen(false);
      introActiveRef.current = false;
      introTimerRef.current = null;
    }, INTRO_DURATION_MS);
    return () => {
      if (introTimerRef.current != null) {
        window.clearTimeout(introTimerRef.current);
        introTimerRef.current = null;
      }
    };
  }, []);

  const siblings = otherProductApps(currentApp);
  const primaryCount = siblings.length + extras.length;
  const panelCount = Math.max(primaryCount, secondaryExtras.length);
  const { anchorRef, panelRef, pos, panelStyle } = useAnchoredPopover(
    open,
    close,
    align,
    panelWidthForCount(panelCount),
  );

  const current = productApp(currentApp);
  // Read at open-render time so the return link points at the visitor's
  // current route, not wherever they were when the header first mounted.
  const from = typeof location === 'undefined' ? null : location.href;

  return (
    <div className={cn('product-apps relative shrink-0', className)}>
      <button
        ref={anchorRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Switch app"
        title="Switch app"
        onClick={() => {
          endIntro();
          setOpen((v) => !v);
        }}
        className={cn(
          triggerClassName ?? TRIGGER,
          open && (triggerClassName ? 'ring-2 ring-accent/30' : 'bg-panel2 text-ink'),
        )}
      >
        <LayoutGrid className="h-4 w-4" />
      </button>

      {open &&
        pos &&
        panelStyle &&
        createPortal(
          <div
            ref={panelRef}
            role="menu"
            aria-label="Linear apps"
            style={panelStyle}
            className="product-apps-panel fixed z-[200] animate-auth-popover-in overflow-hidden rounded-xl border border-edge bg-[var(--surface-glass,var(--panel))] shadow-theme-xl ring-1 ring-accent/10 [-webkit-backdrop-filter:blur(24px)] backdrop-blur-xl"
          >
            <div className="flex flex-col gap-1 p-1">
              <div className="flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {siblings.map((app) => (
                  <AppCard key={app.id} app={app} from={from} onNavigate={close} />
                ))}
                {extras.map((extra) => (
                  <ExtraCard key={extra.id} extra={extra} onSelect={close} />
                ))}
              </div>
              {secondaryExtras.length > 0 ? (
                <div className="flex gap-1 overflow-x-auto border-t border-edge pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                  {secondaryExtras.map((extra) => (
                    <ExtraCard key={extra.id} extra={extra} onSelect={close} />
                  ))}
                </div>
              ) : null}
            </div>

            <p
              className={cn(
                'border-t border-edge px-2 pb-1 pt-1 text-ink3',
                chromeText.xs,
              )}
            >
              On <span className="font-semibold text-ink2">{current.label}</span>
            </p>
          </div>,
          document.body,
        )}
    </div>
  );
}

function AppCard({
  app,
  from,
  onNavigate,
}: {
  app: ProductApp;
  from: string | null;
  onNavigate: () => void;
}) {
  const tone = cardTone(APP_TONES[app.id]);
  return (
    // Anchors, not buttons, so cmd/middle-click opens the sibling app
    // in a new tab and the target URL shows on hover.
    <a
      role="menuitem"
      href={appendFromParam(app.url(app.homePath), from)}
      title={`${app.label} — ${app.blurb}`}
      onClick={onNavigate}
      className={cn(CARD_CLASS, 'no-underline', tone.card, tone.ring)}
    >
      <span
        className={cn(
          'grid h-9 w-9 place-items-center rounded-lg border border-dashed transition [&>svg]:h-5 [&>svg]:w-5',
          tone.icon,
        )}
      >
        {appIcon(app.id)}
      </span>
      <span className={cn('w-full truncate font-medium text-ink', chromeText.xs)}>{app.label}</span>
    </a>
  );
}
