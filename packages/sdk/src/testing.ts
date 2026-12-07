import { createElement, type ReactNode } from 'react';
import {
  DEFAULT_PLATFORM_CONTEXT,
  PlatformHostProvider,
  type EntityApi,
  type EntityListParams,
  type EntityPage,
  type ModuleStateStore,
  type NotifyTone,
  type PlatformContext,
  type PlatformHost,
  type PlatformViewer,
  type PlatformWorkspace,
} from './host';
import {
  validateModule,
  type EntityRecord,
  type PlatformEventMap,
  type PlatformEventName,
  type PlatformModule,
} from './module';
import { RBAC_ACTION_ALIASES, RBAC_RESOURCE_ALIASES } from './rbac';
import type {
  CourseStudyApi,
  CourseStudyEncyclopediaCard,
  CourseStudyEncyclopediaEntry,
  CourseStudyParts,
} from './courseStudy';

/** Throws with every validation error if `module` is invalid. */
export function assertValidModule(module: PlatformModule): void {
  const { ok, errors } = validateModule(module);
  if (!ok) {
    throw new Error(`Invalid LinearBits module "${module.id}":\n- ${errors.join('\n- ')}`);
  }
}

type FunctionHandler = (args: Readonly<Record<string, unknown>>) => unknown;

/** A study kit served by the test host; a part left out rejects when loaded. */
export interface TestCourseStudyKit extends Partial<CourseStudyParts> {
  readonly id: string;
  readonly title: string;
  readonly packageName?: string | undefined;
  readonly path?: string | undefined;
  readonly categoryIds?: readonly string[] | undefined;
  readonly language?: string | undefined;
}

export interface TestPlatformHostOptions {
  readonly moduleId?: string | undefined;
  readonly viewer?: Partial<PlatformViewer> | undefined;
  readonly workspace?: Partial<PlatformWorkspace> | undefined;
  readonly context?: Partial<PlatformContext> | undefined;
  /** Granted permissions; omitted = everything allowed. */
  readonly permissions?: readonly string[] | undefined;
  /** Enabled feature flags; omitted = everything allowed. */
  readonly flags?: Readonly<Record<string, boolean>> | undefined;
  /** Enabled module IDs / backend codes; omitted = everything enabled. */
  readonly activeModules?: readonly string[] | undefined;
  /** Seed records per entity. Records without an `id` get one. */
  readonly entities?: Readonly<Record<string, readonly EntityRecord[]>> | undefined;
  /** Business-function stubs by name; an unknown name rejects. */
  readonly functions?: Readonly<Record<string, FunctionHandler>> | undefined;
  /** Initial cloud state keyed by state key. */
  readonly initialState?: Readonly<Record<string, unknown>> | undefined;
  /** Optional custom fetch implementation for API tests. */
  readonly fetchImpl?: ((path: string, init?: RequestInit) => Promise<Response>) | undefined;
  /** Study kits served by `host.courseStudy`; none by default. */
  readonly studyKits?: readonly TestCourseStudyKit[] | undefined;
  /** Tech Encyclopedia deck served by `host.courseStudy`; empty by default. */
  readonly encyclopediaDeck?: readonly CourseStudyEncyclopediaCard[] | undefined;
  /** Tech Encyclopedia entries served by `host.courseStudy`; empty by default. */
  readonly encyclopediaEntries?: readonly CourseStudyEncyclopediaEntry[] | undefined;
}

export interface TestFunctionCall {
  readonly name: string;
  readonly args: Readonly<Record<string, unknown>>;
}

export interface TestNotice {
  readonly message: string;
  readonly tone: NotifyTone;
}

export interface TestPlatformHost {
  readonly host: PlatformHost;
  readonly navigations: readonly string[];
  readonly calls: readonly TestFunctionCall[];
  readonly notices: readonly TestNotice[];
  records(entity: string): readonly EntityRecord[];
  emit<K extends PlatformEventName>(event: K, payload: PlatformEventMap[K]): void;
}

function permissionKey(permission: string): string {
  const [rawResource = '', rawAction = 'view'] = permission.toLowerCase().split(':');
  const r = rawResource.trim();
  const a = rawAction.trim() || 'view';
  return `${RBAC_RESOURCE_ALIASES[r] ?? r}:${RBAC_ACTION_ALIASES[a] ?? a}`;
}

function matchesFilter(record: EntityRecord, filter: Readonly<Record<string, unknown>>): boolean {
  return Object.entries(filter).every(([key, want]) => {
    const have = record[key];
    if (want && typeof want === 'object' && '$in' in want) {
      const list = (want as { $in?: unknown }).$in;
      return Array.isArray(list) && list.includes(have);
    }
    return have === want;
  });
}

function sortRecords(records: EntityRecord[], sort: string | undefined): EntityRecord[] {
  if (!sort) return records;
  const desc = sort.startsWith('-');
  const key = desc ? sort.slice(1) : sort;
  return [...records].sort((a, b) => {
    const x = String(a[key] ?? '');
    const y = String(b[key] ?? '');
    return desc ? y.localeCompare(x) : x.localeCompare(y);
  });
}

/**
 * In-memory `PlatformHost` for unit-testing any LinearBits module: covers auth,
 * workspace scope, permissions, feature flags, events, entity CRUD, RPC
 * functions, and local/cloud `host.state`.
 */
export function createTestPlatformHost(options: TestPlatformHostOptions = {}): TestPlatformHost {
  const viewer: PlatformViewer = Object.freeze({
    signedIn: options.viewer?.signedIn ?? true,
    accountId: options.viewer?.accountId ?? 'acct-test',
    displayName: options.viewer?.displayName ?? 'Test Member',
    staff: options.viewer?.staff ?? false,
  });
  const workspace: PlatformWorkspace = Object.freeze({
    mode: options.workspace?.mode ?? (options.workspace?.tenantId === null ? 'personal' : 'company'),
    tenantId: options.workspace?.tenantId === undefined ? 'tenant-test' : options.workspace.tenantId,
    companyId: options.workspace?.companyId ?? 'company-test',
    role: options.workspace?.role ?? 'tenant_admin',
  });
  const context: PlatformContext = Object.freeze({
    ...DEFAULT_PLATFORM_CONTEXT,
    ...options.context,
  });

  const granted = options.permissions ? new Set(options.permissions.map(permissionKey)) : null;
  const active = options.activeModules
    ? new Set(options.activeModules.map((id) => id.toLowerCase()))
    : null;

  const store = new Map<string, EntityRecord[]>();
  let nextId = 1;
  const withId = (record: EntityRecord): EntityRecord =>
    record.id ? record : { ...record, id: `test-${nextId++}` };
  for (const [entity, records] of Object.entries(options.entities ?? {})) {
    store.set(entity, records.map(withId));
  }

  const localState = new Map<string, unknown>(Object.entries(options.initialState ?? {}));
  const cloudState = new Map<string, unknown>(Object.entries(options.initialState ?? {}));
  const navigations: string[] = [];
  const calls: TestFunctionCall[] = [];
  const notices: TestNotice[] = [];
  const listeners = new Map<PlatformEventName, Set<(payload: unknown) => void>>();

  const rows = (entity: string): EntityRecord[] => {
    let list = store.get(entity);
    if (!list) {
      list = [];
      store.set(entity, list);
    }
    return list;
  };

  const entityApi = <R extends EntityRecord = EntityRecord>(entity: string): EntityApi<R> => {
    const find = (id: string): number => rows(entity).findIndex((r) => r.id === id);
    const missing = (id: string) => new Error(`${entity} ${id} not found`);
    return {
      entity,
      async list(params: EntityListParams = {}): Promise<EntityPage<R>> {
        const page = params.page ?? 1;
        const size = params.size ?? 25;
        const q = params.q?.trim().toLowerCase();
        const fields = params.searchFields;
        let matched = rows(entity).filter((r) => matchesFilter(r, params.filter ?? {}));
        if (q) {
          matched = matched.filter((r) =>
            (fields?.length ? fields : Object.keys(r)).some((key) =>
              String(r[key] ?? '')
                .toLowerCase()
                .includes(q),
            ),
          );
        }
        const sorted = sortRecords(matched, params.sort);
        const start = (page - 1) * size;
        return {
          items: sorted.slice(start, start + size) as unknown as R[],
          total: sorted.length,
          page,
          size,
          hasMore: start + size < sorted.length,
        };
      },
      async get(id) {
        const at = find(id);
        if (at < 0) throw missing(id);
        return rows(entity)[at] as unknown as R;
      },
      async create(values) {
        const record = withId({ ...values });
        rows(entity).push(record);
        return record as unknown as R;
      },
      async update(id, values) {
        const at = find(id);
        if (at < 0) throw missing(id);
        const next = { ...rows(entity)[at], ...values, id };
        rows(entity)[at] = next;
        return next as unknown as R;
      },
      async remove(id) {
        const at = find(id);
        if (at < 0) throw missing(id);
        rows(entity).splice(at, 1);
      },
    };
  };

  const state: ModuleStateStore = {
    available: viewer.signedIn,
    getLocal<T>(key: string, fallback: T): T {
      return localState.has(key) ? (localState.get(key) as T) : fallback;
    },
    setLocal<T>(key: string, value: T): void {
      localState.set(key, value);
    },
    removeLocal(key: string): void {
      localState.delete(key);
    },
    async readCloud<T = unknown>(key: string): Promise<T | null> {
      return cloudState.has(key) ? (cloudState.get(key) as T) : null;
    },
    async writeCloud(key: string, value: unknown): Promise<boolean> {
      if (!viewer.signedIn) return false;
      cloudState.set(key, value);
      return true;
    },
    async deleteCloud(key: string): Promise<boolean> {
      if (!viewer.signedIn) return false;
      return cloudState.delete(key);
    },
    scheduleWrite(key: string, value: unknown): void {
      if (viewer.signedIn) cloudState.set(key, value);
    },
    hydrate<T>(key: string, applyRemote: (remote: T, accountId: string) => void): () => void {
      if (viewer.signedIn && viewer.accountId && cloudState.has(key)) {
        applyRemote(cloudState.get(key) as T, viewer.accountId);
      }
      return () => {};
    },
    async keys(): Promise<string[]> {
      return [...cloudState.keys()];
    },
  };

  const studyKits = options.studyKits ?? [];
  const courseStudy: CourseStudyApi = {
    kits: studyKits.map(({ id, title, packageName, path, categoryIds, language }) => ({
      id,
      title,
      packageName: packageName ?? `@test/course-${id}`,
      path: path ?? `/learn/map/${encodeURIComponent(id)}`,
      ...(categoryIds ? { categoryIds } : {}),
      ...(language ? { language } : {}),
    })),
    async load(kitId, part) {
      const kit = studyKits.find((candidate) => candidate.id === kitId);
      if (!kit) throw new Error(`Course study kit "${kitId}" is not installed`);
      const parts: Partial<CourseStudyParts> = kit;
      const value = parts[part];
      if (value === undefined) throw new Error(`Course study kit "${kitId}" has no ${part} stub`);
      return value as CourseStudyParts[typeof part];
    },
    async loadEncyclopediaDeck() {
      return options.encyclopediaDeck ?? [];
    },
    async loadEncyclopediaEntries() {
      return options.encyclopediaEntries ?? [];
    },
    itemPath: (itemId) => `/learn/studio?item=${encodeURIComponent(itemId)}`,
  };

  const host: PlatformHost = {
    moduleId: options.moduleId ?? 'test-module',
    viewer,
    workspace,
    context,
    navigate: (path) => {
      navigations.push(path);
    },
    notify: (message, tone = 'info') => {
      notices.push({ message, tone });
    },
    can: (permission) => granted === null || granted.has(permissionKey(permission)),
    isFlagEnabled: (key) => options.flags?.[key] ?? true,
    isModuleActive: (id) => active === null || active.has(id.toLowerCase()),
    on: (event, handler) => {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      const wrapped = handler as (payload: unknown) => void;
      set.add(wrapped);
      return () => {
        set.delete(wrapped);
      };
    },
    fetch: (path, init) => {
      if (options.fetchImpl) return options.fetchImpl(path, init);
      return Promise.reject(new Error(`Unexpected host.fetch("${path}") without fetchImpl stub`));
    },
    async callFunction<T>(name: string, args: Readonly<Record<string, unknown>> = {}) {
      calls.push({ name, args });
      const handler = options.functions?.[name];
      if (!handler) throw new Error(`ERP function "${name}" is not stubbed`);
      return (await handler(args)) as T;
    },
    entityApi,
    state,
    courseStudy,
  };

  return {
    host,
    navigations,
    calls,
    notices,
    records: (entity) => [...rows(entity)],
    emit(event, payload) {
      for (const handler of listeners.get(event) ?? []) {
        handler(payload);
      }
    },
  };
}

/** Wraps children in a `PlatformHostProvider` for React component tests. */
export function createPlatformTestWrapper(host: PlatformHost) {
  return function PlatformTestWrapper({ children }: { readonly children: ReactNode }) {
    return createElement(PlatformHostProvider, { value: host, children });
  };
}
