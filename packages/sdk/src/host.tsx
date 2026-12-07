import { createContext, useContext, type ReactNode } from 'react';
import type { EntityRecord, PlatformEventMap, PlatformEventName } from './module';
import type { CourseStudyApi } from './courseStudy';

/** Query for one page of an entity's records (`POST /api/v1/entities/<entity>/filter`). */
export interface EntityListParams {
  /** One-based page. */
  readonly page?: number | undefined;
  readonly size?: number | undefined;
  readonly q?: string | undefined;
  /** `field` ascending, `-field` descending. */
  readonly sort?: string | undefined;
  readonly searchFields?: readonly string[] | undefined;
  /** Equality filter (`{ status: 'open' }`, or `{ id: { $in: [...] } }`). */
  readonly filter?: Readonly<Record<string, unknown>> | undefined;
  readonly fields?: readonly string[] | undefined;
  readonly signal?: AbortSignal | undefined;
}

export interface EntityPage<R extends EntityRecord = EntityRecord> {
  readonly items: readonly R[];
  readonly total: number;
  readonly page: number;
  readonly size: number;
  readonly hasMore: boolean;
}

/**
 * CRUD over one ERP entity (`/api/v1/entities/<entity>`), scoped to the active
 * company workspace. The server authorizes every call.
 */
export interface EntityApi<R extends EntityRecord = EntityRecord> {
  readonly entity: string;
  list(params?: EntityListParams): Promise<EntityPage<R>>;
  get(id: string, signal?: AbortSignal): Promise<R>;
  create(values: Readonly<Record<string, unknown>>): Promise<R>;
  /** `expectedUpdatedAt` makes the server refuse (412) when someone saved since. */
  update(
    id: string,
    values: Readonly<Record<string, unknown>>,
    expectedUpdatedAt?: string | undefined,
  ): Promise<R>;
  remove(id: string): Promise<void>;
}

export type NotifyTone = 'info' | 'good' | 'bad' | 'success' | 'error';

/** Signed-in identity snapshot exposed to every platform module. */
export interface PlatformViewer {
  readonly signedIn: boolean;
  readonly accountId: string | null;
  readonly displayName: string;
  readonly staff: boolean;
}

/** Active workspace scope (either Personal & Learning Mode or a company ERP tenant). */
export interface PlatformWorkspace {
  readonly mode: 'personal' | 'company';
  readonly tenantId: string | null;
  readonly companyId?: string | undefined;
  readonly role?: string | undefined;
}

/** Reactive route & studio context shared across modules, drawers, and panels. */
export interface PlatformContext {
  readonly route: string;
  readonly path: string;
  readonly search: string;
  readonly problemId: string | null;
  readonly lessonId: string | null;
  readonly courseId: string | null;
  readonly language: string | null;
  readonly theme: 'light' | 'dark';
  readonly canvasMode: string | null;
}

export const DEFAULT_PLATFORM_CONTEXT: PlatformContext = Object.freeze({
  route: 'home',
  path: '/',
  search: '',
  problemId: null,
  lessonId: null,
  courseId: null,
  language: null,
  theme: 'light',
  canvasMode: null,
});

/**
 * Unified local-first + PostgreSQL synced state store for lightweight per-user
 * module preferences, bookmarks, saved views, and drafts.
 * Automatically namespaced to the owning `moduleId` and active account session,
 * with GDPR Art. 20 export and Art. 17 erasure coverage.
 */
export interface ModuleStateStore {
  /** True when the viewer is signed in and PostgreSQL cloud sync is active. */
  readonly available: boolean;
  /** Reads a browser-local JSON value scoped to the active account (falling back to guest). */
  getLocal<T>(key: string, fallback: T): T;
  /** Writes a browser-local JSON value scoped to the active account. */
  setLocal<T>(key: string, value: T): void;
  /** Removes a browser-local key for the active account. */
  removeLocal(key: string): void;
  /** Reads a JSON value from PostgreSQL (`extension_account_storage`). */
  readCloud<T = unknown>(key: string, signal?: AbortSignal): Promise<T | null>;
  /** Writes a JSON value to PostgreSQL (`extension_account_storage`). */
  writeCloud(key: string, value: unknown, signal?: AbortSignal): Promise<boolean>;
  /** Deletes a stored key from PostgreSQL. */
  deleteCloud(key: string, signal?: AbortSignal): Promise<boolean>;
  /** Schedules a debounced PostgreSQL write (no-ops for guests). */
  scheduleWrite(key: string, value: unknown, debounceMs?: number): void;
  /**
   * Hydrates a local store from PostgreSQL once per signed-in account epoch and
   * automatically re-hydrates when the user signs in or switches accounts.
   */
  hydrate<T>(key: string, applyRemote: (remote: T, accountId: string) => void): () => void;
  /** Lists all cloud keys stored by this module for the signed-in account. */
  keys(): Promise<string[]>;
}

/**
 * The ONE host API every LinearBits module receives via `usePlatformHost()`.
 * Works identically in Personal & Learning Mode and inside a company ERP workspace.
 */
export interface PlatformHost {
  readonly moduleId: string;
  readonly viewer: PlatformViewer;
  readonly workspace: PlatformWorkspace;
  readonly context: PlatformContext;
  /** In-app navigation through the single root router. External origins are ignored. */
  readonly navigate: (path: string) => void;
  /** Shows a toast notification. */
  readonly notify: (message: string, tone?: NotifyTone) => void;
  /** `resource:action` (or bare `resource` = `resource:view`) ERP RBAC hint. */
  readonly can: (permission: string) => boolean;
  /** Reads a global or module feature flag. */
  readonly isFlagEnabled: (key: string) => boolean;
  /**
   * True when the named platform module or ERP backend module code is active
   * (checking global flags, dependency chain, and active workspace enablement).
   */
  readonly isModuleActive: (id: string) => boolean;
  /** Subscribes to a typed platform event; returns an unsubscribe function. */
  readonly on: <K extends PlatformEventName>(
    event: K,
    handler: (payload: PlatformEventMap[K]) => void,
  ) => () => void;
  /** Authenticated same-origin fetch for `/api/*` endpoints. */
  readonly fetch: (path: string, init?: RequestInit) => Promise<Response>;
  /** Calls an ERP business function (`POST /api/v1/functions/<name>`). */
  readonly callFunction: <T = unknown>(
    name: string,
    args?: Readonly<Record<string, unknown>>,
    signal?: AbortSignal,
  ) => Promise<T>;
  /** CRUD client for a generic ERP entity (`/api/v1/entities/<entity>`). */
  readonly entityApi: <R extends EntityRecord = EntityRecord>(entity: string) => EntityApi<R>;
  /** Scoped local-first + PostgreSQL synced state store for this module. */
  readonly state: ModuleStateStore;
  /** Installed course packs' study kits and the Tech Encyclopedia deck, loaded on first use. */
  readonly courseStudy: CourseStudyApi;
}

const PlatformHostContext = /*#__PURE__*/ createContext<PlatformHost | null>(null);
const PlatformContextValue = /*#__PURE__*/ createContext<PlatformContext>(DEFAULT_PLATFORM_CONTEXT);

export function PlatformHostProvider({
  value,
  children,
}: {
  readonly value: PlatformHost;
  readonly children: ReactNode;
}) {
  return (
    <PlatformHostContext.Provider value={value}>
      <PlatformContextValue.Provider value={value.context}>{children}</PlatformContextValue.Provider>
    </PlatformHostContext.Provider>
  );
}

export function PlatformContextProvider({
  value,
  children,
}: {
  readonly value: PlatformContext;
  readonly children: ReactNode;
}) {
  return <PlatformContextValue.Provider value={value}>{children}</PlatformContextValue.Provider>;
}

/** Returns the active PlatformHost; throws if called outside the LinearBits platform shell. */
export function usePlatformHost(): PlatformHost {
  const host = useContext(PlatformHostContext);
  if (!host) throw new Error('usePlatformHost() must be used inside PlatformHostProvider');
  return host;
}

/** Returns the active PlatformHost, or null when rendered outside a module shell. */
export function useOptionalPlatformHost(): PlatformHost | null {
  return useContext(PlatformHostContext);
}

/** Reactive route & studio context inside any module component. */
export function usePlatformContext(): PlatformContext {
  return useContext(PlatformContextValue);
}
