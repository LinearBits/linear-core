import { createContext, useContext, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { PlatformCategory } from '../module';
import type { ModuleHue } from '../hues';

/** What the shell knows about the active module screen: its module, hue, and paths. */
export interface ModuleScreenInfo {
  readonly moduleId: string;
  readonly moduleTitle: string;
  readonly category: PlatformCategory;
  readonly icon: LucideIcon;
  readonly hue: ModuleHue;
  /** In-app path of the screen (no query). */
  readonly path: string;
  /** The module's own landing path, for the breadcrumb. */
  readonly modulePath: string;
}

const ScreenContext = createContext<ModuleScreenInfo | null>(null);

export function useModuleScreen(): ModuleScreenInfo | null {
  return useContext(ScreenContext);
}

/**
 * Hosts one module screen: its hue cascades to everything inside (`display: contents`,
 * so the frame adds no box), and pages read the module for their breadcrumb.
 */
export function ModuleScreenScope({
  screen,
  children,
}: {
  readonly screen: ModuleScreenInfo;
  readonly children: ReactNode;
}) {
  return (
    <ScreenContext.Provider value={screen}>
      <div data-erp-hue={screen.hue} className="contents">
        {children}
      </div>
    </ScreenContext.Provider>
  );
}
