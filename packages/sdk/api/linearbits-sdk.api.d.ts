// Public API report for @linearbits/sdk. Generated; do not edit by hand.
// Regenerate with: node scripts/check-linearbits-sdk-api.mjs --update

// --- addon.d.ts ---
/**
 * Add-on contract (`@linearbits/sdk/addon`): pure data, template, locale, and
 * industry-preset bundles that augment an owning platform module without
 * registering standalone routes or side effects.
 */
export type AddonKind = 'templates' | 'locale' | 'industry-preset';
export declare const ADDON_KINDS: readonly AddonKind[];
export interface AddonManifest<TPayload = unknown> {
    /** Kebab-case unique identifier (e.g. `label-templates`, `locale-egypt`, `industry-packs`). */
    readonly id: string;
    readonly kind: AddonKind;
    /** Owning platform module ID (e.g. `price-tags`, `finance`, `erp`). */
    readonly targetModule: string;
    /** Semantic version matching the package version. */
    readonly version: string;
    readonly title: string;
    readonly description?: string;
    readonly payload: TPayload;
}
export interface AddonValidationResult {
    readonly ok: boolean;
    readonly errors: readonly string[];
}
export declare function defineAddon<TPayload>(manifest: AddonManifest<TPayload>): AddonManifest<TPayload>;
export declare function validateAddon(candidate: unknown): AddonValidationResult;
export interface AddonRegistryEntry<TPayload = unknown> {
    readonly source: string;
    readonly addon: AddonManifest<TPayload>;
}
export declare function buildAddonRegistry(entries: readonly AddonRegistryEntry[]): {
    addons: AddonManifest<unknown>[];
    get: (id: string) => AddonManifest<unknown> | undefined;
    forModule: (targetModule: string) => AddonManifest<unknown>[];
    byKind: (kind: AddonKind) => AddonManifest<unknown>[];
};
//# sourceMappingURL=addon.d.ts.map

// --- components/DataTable.d.ts ---
import { type ReactNode } from 'react';
export interface DataTableColumn<Row> {
    readonly key: string;
    readonly header: string;
    readonly render: (row: Row) => ReactNode;
    readonly align?: 'left' | 'right' | undefined;
    readonly sortable?: boolean | undefined;
    /** Header read by screen readers only (an actions column). */
    readonly headerHidden?: boolean | undefined;
    /** Let long cell text wrap instead of staying on one line. */
    readonly wrap?: boolean | undefined;
}
/** Row ticks for bulk actions; keys come from `rowKey`. */
export interface DataTableSelection {
    readonly selected: ReadonlySet<string>;
    /** `range` is true for a shift-click (tick everything since the last tick). */
    readonly onToggle: (key: string, index: number, range: boolean) => void;
    readonly onToggleAll: () => void;
}
/** `field` ascending, `-field` descending. */
export type SortValue = string | undefined;
/**
 * The ERP's list table on Learn tokens: sticky header, sortable columns, row
 * activation by click or Enter, a skeleton while loading, and a designed
 * empty state. Horizontal overflow becomes a labelled, focusable region, so
 * the keyboard can reach columns without any controls.
 * `sortClearable` lets a third click on the sorted column clear the sort.
 */
export declare function DataTable<Row>({ label, columns, rows, rowKey, loading, empty, sort, onSort, onRowActivate, failed, footer, selection, activeKey, sortClearable, }: {
    readonly label: string;
    readonly columns: readonly DataTableColumn<Row>[];
    readonly rows: readonly Row[];
    readonly rowKey: (row: Row, index: number) => string;
    readonly loading?: boolean;
    readonly empty: {
        readonly icon?: ReactNode;
        readonly title: string;
        readonly hint?: string;
        readonly action?: ReactNode;
    };
    readonly sort?: SortValue;
    readonly onSort?: ((next: SortValue) => void) | undefined;
    readonly onRowActivate?: ((row: Row) => void) | undefined;
    /** A load error is showing above the table: no "nothing here" claim. */
    readonly failed?: boolean;
    /** Totals row(s), rendered as the table's `<tfoot>`. */
    readonly footer?: ReactNode;
    /** A tick column for bulk actions. */
    readonly selection?: DataTableSelection | undefined;
    /** The keyboard cursor's row (`j` / `k`), highlighted and scrolled into view. */
    readonly activeKey?: string | null | undefined;
    /** Ascending, descending, then unsorted (`onSort(undefined)`) on the same column. */
    readonly sortClearable?: boolean | undefined;
}): import("react").JSX.Element;
//# sourceMappingURL=DataTable.d.ts.map

// --- components/Sheet.d.ts ---
import { type ReactNode, type RefObject } from 'react';
export declare function Sheet({ open, onClose, title, subtitle, footer, restoreFocusTo, children, }: {
    readonly open: boolean;
    readonly onClose: () => void;
    readonly title: string;
    readonly subtitle?: string | undefined;
    readonly footer?: ReactNode;
    /** Focus lands here on close when the trigger is gone or disabled. */
    readonly restoreFocusTo?: RefObject<HTMLElement | null> | undefined;
    readonly children: ReactNode;
}): import("react").JSX.Element;
/**
 * A centred confirmation. `tone` draws the confirm button as `danger` (the
 * default) or `primary` for a step that destroys nothing. `cancelLabel`,
 * `busyLabel`, and `dir` localise it.
 */
export declare function ConfirmDialog({ open, title, body, confirmLabel, cancelLabel, busyLabel, tone, dir, busy, restoreFocusTo, onConfirm, onClose, }: {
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
}): import("react").JSX.Element;
//# sourceMappingURL=Sheet.d.ts.map

// --- components/primitives.d.ts ---
import { type ReactNode, type SelectHTMLAttributes } from 'react';
import type { ModuleTone } from '../module';
export interface CardProps {
    readonly title?: ReactNode;
    readonly eyebrow?: ReactNode;
    readonly subtitle?: ReactNode;
    readonly actions?: ReactNode;
    readonly children?: ReactNode;
    readonly className?: string | undefined;
    /** The title's heading level; `h3` by default. */
    readonly headingLevel?: 1 | 2 | 3 | 4 | 5 | 6 | undefined;
}
/** Token-bound surface card matching LinearBits' native panel chrome. */
export declare function Card({ title, eyebrow, subtitle, actions, children, className, headingLevel, }: CardProps): import("react").JSX.Element;
export interface BadgeProps {
    readonly tone?: ModuleTone | undefined;
    readonly children?: ReactNode;
    readonly className?: string | undefined;
}
/** Compact pill badge aligned with LinearBits status and metadata chips. */
export declare function Badge({ tone, children, className }: BadgeProps): import("react").JSX.Element;
export interface CalloutProps {
    readonly tone?: ModuleTone | undefined;
    readonly title?: ReactNode;
    readonly children?: ReactNode;
    readonly className?: string | undefined;
    /** `alert` or `status` for a notice that should be announced. */
    readonly role?: string | undefined;
    readonly [aria: `aria-${string}`]: string | number | boolean | undefined;
}
/** Inline notice banner for module panels and screens; `role` and `aria-*` pass through. */
export declare function Callout({ tone, title, children, className, ...aria }: CalloutProps): import("react").JSX.Element;
export interface SelectOption {
    readonly value: string;
    readonly label: string;
}
export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'children'> {
    readonly label?: ReactNode;
    readonly options: readonly SelectOption[];
}
/** Accessible token-bound select control. */
export declare function Select({ label, options, className, id, ...rest }: SelectProps): import("react").JSX.Element;
export interface TabItem<Id extends string = string> {
    readonly id: Id;
    readonly label: ReactNode;
    readonly count?: number | undefined;
}
export interface TabsProps<Id extends string = string> {
    readonly items: readonly TabItem<Id>[];
    readonly value: Id;
    readonly onChange: (id: Id) => void;
    readonly className?: string | undefined;
    /**
     * Gives each tab the id `tabPanelProps(idPrefix, id)['aria-labelledby']` and
     * points its `aria-controls` at the panel spread with `tabPanelProps`.
     */
    readonly idPrefix?: string | undefined;
    /** Names the tab list. */
    readonly 'aria-label'?: string | undefined;
}
/** Spread on the panel a `Tabs` with the same `idPrefix` controls. */
export declare function tabPanelProps(idPrefix: string, id: string): {
    readonly id: string;
    readonly role: 'tabpanel';
    readonly 'aria-labelledby': string;
};
/**
 * Token-bound tab bar for switching module views, keyed like the WAI-ARIA tabs
 * pattern: one tab stop, arrow keys (mirrored right to left), Home and End
 * move to a tab and select it.
 */
export declare function Tabs<Id extends string = string>({ items, value, onChange, className, idPrefix, 'aria-label': ariaLabel, }: TabsProps<Id>): import("react").JSX.Element;
export interface StatCardProps {
    readonly label: ReactNode;
    readonly value: ReactNode;
    readonly hint?: ReactNode;
    readonly tone?: ModuleTone | undefined;
    readonly className?: string | undefined;
}
/** Compact metric tile for dashboards and module overview panels. */
export declare function StatCard({ label, value, hint, tone, className }: StatCardProps): import("react").JSX.Element;
//# sourceMappingURL=primitives.d.ts.map

// --- components/screen.d.ts ---
import { type ReactNode } from 'react';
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
export declare function useModuleScreen(): ModuleScreenInfo | null;
/**
 * Hosts one module screen: its hue cascades to everything inside (`display: contents`,
 * so the frame adds no box), and pages read the module for their breadcrumb.
 */
export declare function ModuleScreenScope({ screen, children, }: {
    readonly screen: ModuleScreenInfo;
    readonly children: ReactNode;
}): import("react").JSX.Element;
//# sourceMappingURL=screen.d.ts.map

// --- courseStudy.d.ts ---
/**
 * Course study kits: the `./toolkit`, `./flashcards`, `./glossary`, and
 * `./cheatsheet` exports of installed course packs, served lazily through
 * `host.courseStudy`. The toolkit types mirror the pack authoring schema in
 * `@linear-pad/plugin-sdk/course-toolkit`.
 */
export interface CourseStudyDecisionOption {
    readonly label: string;
    readonly nextId?: string;
    readonly result?: {
        readonly title: string;
        readonly recommendation: string;
        readonly complexity?: string;
        readonly snippet?: string;
        readonly itemIds?: readonly string[];
    };
}
export interface CourseStudyDecisionNode {
    readonly prompt: string;
    readonly context?: string;
    readonly options: readonly CourseStudyDecisionOption[];
}
export interface CourseStudyDecisionTree {
    readonly id: string;
    readonly title: string;
    readonly summary: string;
    readonly rootId: string;
    readonly nodes: Readonly<Record<string, CourseStudyDecisionNode>>;
}
export type CourseStudyCalculatorPreset = 'complexity-budget' | 'ds-operations' | 'system-capacity' | 'sla-availability' | 'go-slice-growth' | 'java-memory-layout' | 'math-calculus-plotter' | 'python-container-cost';
export interface CourseStudyCalculatorInput {
    readonly id: string;
    readonly label: string;
    readonly kind: 'range' | 'number' | 'select';
    readonly min?: number;
    readonly max?: number;
    readonly step?: number;
    readonly defaultValue: number | string;
    readonly unit?: string;
    readonly options?: readonly {
        readonly value: string;
        readonly label: string;
    }[];
}
export interface CourseStudyCalculator {
    readonly id: string;
    readonly title: string;
    readonly summary: string;
    readonly preset: CourseStudyCalculatorPreset;
    readonly inputs: readonly CourseStudyCalculatorInput[];
    readonly notes?: readonly string[];
}
export interface CourseStudyComparisonRow {
    readonly name: string;
    readonly category: string;
    readonly badges?: readonly string[];
    readonly values: readonly string[];
    readonly takeaway: string;
    readonly itemId?: string;
}
export interface CourseStudyComparisonMatrix {
    readonly id: string;
    readonly title: string;
    readonly summary: string;
    readonly columns: readonly string[];
    readonly rows: readonly CourseStudyComparisonRow[];
}
export interface CourseStudyIdiomPair {
    readonly id: string;
    readonly title: string;
    readonly category: string;
    readonly beforeCode: string;
    readonly afterCode: string;
    readonly whyItMatters: string;
    readonly metric?: string;
    readonly itemId?: string;
}
export interface CourseStudyIdiomTranslator {
    readonly id: string;
    readonly title: string;
    readonly summary: string;
    readonly beforeLabel: string;
    readonly afterLabel: string;
    readonly pairs: readonly CourseStudyIdiomPair[];
}
export interface CourseStudyMemoryStep {
    readonly label: string;
    readonly explanation: string;
    readonly stack: readonly {
        readonly name: string;
        readonly value: string;
        readonly targetId?: string;
    }[];
    readonly heap: readonly {
        readonly id: string;
        readonly kind: string;
        readonly header?: string;
        readonly fields: readonly {
            readonly label: string;
            readonly value: string;
            readonly highlight?: boolean;
        }[];
    }[];
    readonly output?: string;
}
export interface CourseStudyMemoryScenario {
    readonly id: string;
    readonly title: string;
    readonly code: string;
    readonly steps: readonly CourseStudyMemoryStep[];
}
export interface CourseStudyMemoryInspector {
    readonly id: string;
    readonly title: string;
    readonly summary: string;
    readonly scenarios: readonly CourseStudyMemoryScenario[];
}
export interface CourseStudyRefactorDrill {
    readonly id: string;
    readonly title: string;
    readonly category: string;
    readonly buggyCode: string;
    readonly symptom: string;
    readonly prompt: string;
    readonly choices: readonly {
        readonly label: string;
        readonly correct?: boolean;
        readonly fixedCode?: string;
        readonly feedback: string;
    }[];
}
export interface CourseStudyRefactorClinic {
    readonly id: string;
    readonly title: string;
    readonly summary: string;
    readonly drills: readonly CourseStudyRefactorDrill[];
}
export interface CourseStudyReferenceCard {
    readonly id: string;
    readonly category: string;
    readonly title: string;
    readonly signature?: string;
    readonly complexity?: string;
    readonly snippet?: string;
    readonly rules: readonly string[];
    readonly gotcha?: string;
    readonly itemId?: string;
}
export interface CourseStudyReferenceDeck {
    readonly id: string;
    readonly title: string;
    readonly summary: string;
    readonly cards: readonly CourseStudyReferenceCard[];
}
export interface CourseStudyRealWorldScenario {
    readonly id: string;
    readonly title: string;
    readonly system: string;
    readonly domain: string;
    readonly problem: string;
    readonly courseConcept: string;
    readonly architectureMove: string;
    readonly metrics: readonly string[];
    readonly itemIds?: readonly string[];
}
/** A pack's `./toolkit` export (schema 1). */
export interface CourseStudyToolkit {
    readonly schema: 1;
    readonly courseId: string;
    readonly title: string;
    readonly subtitle: string;
    readonly decisionTree: CourseStudyDecisionTree;
    readonly calculators: readonly CourseStudyCalculator[];
    readonly comparisonMatrices: readonly CourseStudyComparisonMatrix[];
    readonly idiomTranslators: readonly CourseStudyIdiomTranslator[];
    readonly memoryInspectors: readonly CourseStudyMemoryInspector[];
    readonly refactorClinics: readonly CourseStudyRefactorClinic[];
    readonly referenceDecks: readonly CourseStudyReferenceDeck[];
    readonly realWorldScenarios: readonly CourseStudyRealWorldScenario[];
}
/** One card of a pack's `./flashcards` export. */
export interface CourseStudyFlashcard {
    readonly id: string;
    readonly category: string;
    readonly topicId: string;
    readonly topicTitle: string;
    readonly front: string;
    readonly back: string;
    readonly hint?: string;
}
/** One term of a pack's `./glossary` export; `lessonId` is a catalog item id. */
export interface CourseStudyGlossaryTerm {
    readonly id: string;
    readonly term: string;
    readonly summary: string;
    readonly examples: readonly string[];
    readonly lessonId: string;
    readonly lessonTitle: string;
    readonly topicId: string;
    readonly topicTitle: string;
}
export interface CourseStudyCheatsheetSection {
    readonly topicId: string;
    readonly topicTitle: string;
    readonly summary: string;
    readonly definitions: readonly CourseStudyGlossaryTerm[];
    readonly rules: readonly {
        readonly text: string;
        readonly lessonTitle: string;
    }[];
}
/** A pack's `./cheatsheet` export. */
export interface CourseStudyCheatsheet {
    readonly courseId: string;
    readonly courseTitle: string;
    readonly sections: readonly CourseStudyCheatsheetSection[];
    readonly referenceDecks: readonly CourseStudyReferenceDeck[];
}
/** The parts of a study kit, each loaded on its own. */
export interface CourseStudyParts {
    readonly toolkit: CourseStudyToolkit;
    readonly flashcards: readonly CourseStudyFlashcard[];
    readonly glossary: readonly CourseStudyGlossaryTerm[];
    readonly cheatsheet: CourseStudyCheatsheet;
}
export type CourseStudyPart = keyof CourseStudyParts;
/** An installed course pack that ships a study kit, listed without loading it. */
export interface CourseStudyKitInfo {
    /** The course id the pack's toolkit and cheatsheet share, e.g. `golang-tiny`. */
    readonly id: string;
    readonly title: string;
    /** The npm package the kit comes from. */
    readonly packageName: string;
    /** In-app path of the course map. */
    readonly path: string;
    /**
     * Browse category ids of the course's topics. `PlatformContext.courseId` is
     * usually one of these (the open category) rather than the course id.
     */
    readonly categoryIds?: readonly string[];
    /** The editor language a language course teaches (e.g. `go`), to match `PlatformContext.language`. */
    readonly language?: string;
}
/** One card of the Tech Encyclopedia flashcard deck. */
export interface CourseStudyEncyclopediaCard {
    readonly id: string;
    readonly entryId: string;
    readonly entryName: string;
    readonly categoryId: string;
    readonly cardType: string;
    readonly front: string;
    readonly back: string;
    readonly tags: readonly string[];
    /** In-app path of the card's Tech Encyclopedia entry. */
    readonly path: string;
}
/** A Tech Encyclopedia entry's names, for linking terms to it. */
export interface CourseStudyEncyclopediaEntry {
    readonly id: string;
    readonly name: string;
    readonly aliases: readonly string[];
    /** In-app path of the entry's Tech Encyclopedia page. */
    readonly path: string;
}
/** Study content from installed course packs and the Tech Encyclopedia. */
export interface CourseStudyApi {
    /** Installed study kits. */
    readonly kits: readonly CourseStudyKitInfo[];
    /** Loads one part of a kit on first use; rejects for a kit that is not installed. */
    load<P extends CourseStudyPart>(kitId: string, part: P): Promise<CourseStudyParts[P]>;
    /** Loads the Tech Encyclopedia flashcard deck. */
    loadEncyclopediaDeck(): Promise<readonly CourseStudyEncyclopediaCard[]>;
    /** Loads the Tech Encyclopedia entries' names and aliases. */
    loadEncyclopediaEntries(): Promise<readonly CourseStudyEncyclopediaEntry[]>;
    /** In-app path that opens a lesson or problem by its catalog item id. */
    itemPath(itemId: string): string;
}
//# sourceMappingURL=courseStudy.d.ts.map

// --- host.d.ts ---
import { type ReactNode } from 'react';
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
    update(id: string, values: Readonly<Record<string, unknown>>, expectedUpdatedAt?: string | undefined): Promise<R>;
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
export declare const DEFAULT_PLATFORM_CONTEXT: PlatformContext;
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
    readonly on: <K extends PlatformEventName>(event: K, handler: (payload: PlatformEventMap[K]) => void) => () => void;
    /** Authenticated same-origin fetch for `/api/*` endpoints. */
    readonly fetch: (path: string, init?: RequestInit) => Promise<Response>;
    /** Calls an ERP business function (`POST /api/v1/functions/<name>`). */
    readonly callFunction: <T = unknown>(name: string, args?: Readonly<Record<string, unknown>>, signal?: AbortSignal) => Promise<T>;
    /** CRUD client for a generic ERP entity (`/api/v1/entities/<entity>`). */
    readonly entityApi: <R extends EntityRecord = EntityRecord>(entity: string) => EntityApi<R>;
    /** Scoped local-first + PostgreSQL synced state store for this module. */
    readonly state: ModuleStateStore;
    /** Installed course packs' study kits and the Tech Encyclopedia deck, loaded on first use. */
    readonly courseStudy: CourseStudyApi;
}
export declare function PlatformHostProvider({ value, children, }: {
    readonly value: PlatformHost;
    readonly children: ReactNode;
}): import("react").JSX.Element;
export declare function PlatformContextProvider({ value, children, }: {
    readonly value: PlatformContext;
    readonly children: ReactNode;
}): import("react").JSX.Element;
/** Returns the active PlatformHost; throws if called outside the LinearBits platform shell. */
export declare function usePlatformHost(): PlatformHost;
/** Returns the active PlatformHost, or null when rendered outside a module shell. */
export declare function useOptionalPlatformHost(): PlatformHost | null;
/** Reactive route & studio context inside any module component. */
export declare function usePlatformContext(): PlatformContext;
//# sourceMappingURL=host.d.ts.map

// --- hues.d.ts ---
import type { PlatformCategory } from './module';
/**
 * The unified platform palette. Every category owns one hue, set as `data-erp-hue`
 * on a host element; `erp.css` turns it into `--eh`, `--eh-2`, `--eh-grad`,
 * `--eh-soft`, `--eh-soft-2`, `--eh-line`, and `--eh-ink`, tuned for light and
 * dark themes.
 */
export declare const MODULE_HUES: readonly ["indigo", "orange", "rose", "emerald", "violet", "sky", "teal", "slate", "amber", "lime", "cyan", "fuchsia"];
export type ModuleHue = (typeof MODULE_HUES)[number];
export declare function hueForCategory(category: PlatformCategory): ModuleHue;
/** A stable hue per name so a person, warehouse, or chart series keeps its colour everywhere. */
export declare function hueForName(name: string): ModuleHue;
/** Up to two initials for a monogram tile ("Nile Coffee Co" → "NC"). */
export declare function initialsOf(name: string): string;
//# sourceMappingURL=hues.d.ts.map

// --- index.d.ts ---
export declare const LINEARBITS_SDK_VERSION = 2;
export { areBackendCodesEnabled, defineEntitySurface, defineModule, ERP_SUITE_METADATA, ERP_SUITES, isPersonalReady, moduleBackendCodes, moduleNeedsWorkspace, moduleScope, modulesOf, moduleSuite, normalizeErpSuiteId, parseErpSuitesProfile, PLATFORM_CATEGORIES, validateModule, type EntityAction, type EntityActionInput, type EntityField, type EntityFieldOption, type EntityFieldType, type EntityRecord, type EntitySurface, type ErpSuiteId, type ErpSuiteMeta, type LazyComponentModule, type ModuleAccess, type ModuleAdminModule, type ModuleCommand, type ModuleFeatureFlag, type ModuleHook, type ModuleLanguageAdapter, type ModulePage, type ModulePanel, type ModuleScope, type ModuleSearchProvider, type ModuleSearchResult, type ModuleSettingsTab, type ModuleShortcut, type ModuleStudioAction, type ModuleTone, type ModuleValidationResult, type PlatformCategory, type PlatformEventHandlers, type PlatformEventMap, type PlatformEventName, type PlatformModule, } from './module';
export { DEFAULT_PLATFORM_CONTEXT, PlatformContextProvider, PlatformHostProvider, useOptionalPlatformHost, usePlatformContext, usePlatformHost, type EntityApi, type EntityListParams, type EntityPage, type ModuleStateStore, type NotifyTone, type PlatformContext, type PlatformHost, type PlatformViewer, type PlatformWorkspace, } from './host';
export type { CourseStudyApi, CourseStudyCalculator, CourseStudyCalculatorInput, CourseStudyCalculatorPreset, CourseStudyCheatsheet, CourseStudyCheatsheetSection, CourseStudyComparisonMatrix, CourseStudyComparisonRow, CourseStudyDecisionNode, CourseStudyDecisionOption, CourseStudyDecisionTree, CourseStudyEncyclopediaCard, CourseStudyEncyclopediaEntry, CourseStudyFlashcard, CourseStudyGlossaryTerm, CourseStudyIdiomPair, CourseStudyIdiomTranslator, CourseStudyKitInfo, CourseStudyMemoryInspector, CourseStudyMemoryScenario, CourseStudyMemoryStep, CourseStudyPart, CourseStudyParts, CourseStudyRealWorldScenario, CourseStudyReferenceCard, CourseStudyReferenceDeck, CourseStudyRefactorClinic, CourseStudyRefactorDrill, CourseStudyToolkit, } from './courseStudy';
export { hueForCategory, hueForName, initialsOf, MODULE_HUES, type ModuleHue } from './hues';
export { canAccessPermission, RBAC_ACTION_ALIASES, RBAC_RESOURCE_ALIASES, type PermissionMap, } from './rbac';
export { registerRbacAliases } from './rbac';
//# sourceMappingURL=index.d.ts.map

// --- module.d.ts ---
import type { ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { PlatformHost } from './host';
/**
 * Canonical sidebar categories across the entire LinearBits platform.
 * Every module — core app, ERP domain, tool, studio, or extension — belongs
 * to exactly one category so navigation stays predictable at any scale.
 */
export declare const PLATFORM_CATEGORIES: readonly ["Overview", "Learning", "Career", "Sales", "Customers", "Finance", "People", "Operations", "Automation", "Workspace"];
export type PlatformCategory = (typeof PLATFORM_CATEGORIES)[number];
/**
 * Canonical ERP backend domain suites matching `backend/erp/internal/suites/catalog.go`.
 * `'kernel'` is mandatory and always included in every build profile.
 */
export declare const ERP_SUITES: readonly ["kernel", "commerce", "supply", "finance", "people", "crm-ops", "analytics", "automation"];
export type ErpSuiteId = (typeof ERP_SUITES)[number];
export interface ErpSuiteMeta {
    readonly id: ErpSuiteId;
    /** Backend Go suite ID (`backend/erp/internal/suites/catalog.go`). */
    readonly backendId: string;
    /** Target PostgreSQL schema (`backend/erp/internal/suites/catalog.go`). */
    readonly schema: string;
    readonly title: string;
    readonly core: boolean;
}
export declare const ERP_SUITE_METADATA: Record<ErpSuiteId, ErpSuiteMeta>;
/** Resolves a frontend suite token (accepting backend `crmops` / `crm_ops` aliases). */
export declare function normalizeErpSuiteId(raw: string): ErpSuiteId | undefined;
/**
 * Parses `VITE_ERP_SUITES` (comma-separated suite IDs, or empty / `'all'` / `'*'`).
 * Always includes `'kernel'`. Throws on unknown suite IDs so build typos fail fast.
 */
export declare function parseErpSuitesProfile(raw?: string): ReadonlySet<ErpSuiteId>;
/**
 * Execution scope for a module:
 * - `'workspace'`: requires an active company ERP workspace (tenant).
 * - `'personal'`: works natively in Personal & Learning Mode without a tenant.
 * - `'both'`: runs in both Personal Mode and inside a company workspace.
 */
export type ModuleScope = 'personal' | 'workspace' | 'both';
/** Coarse audience gate applied before workspace RBAC permissions. */
export type ModuleAccess = 'signed-in' | 'admin' | 'adminTier' | 'jobs';
export type EntityFieldType = 'text' | 'longtext' | 'email' | 'phone' | 'url' | 'number' | 'integer' | 'money' | 'percent' | 'date' | 'datetime' | 'boolean' | 'enum' | 'ref' | 'json';
export type ModuleTone = 'neutral' | 'accent' | 'good' | 'warn' | 'bad';
export type EntityRecord = Readonly<Record<string, unknown>> & {
    readonly id?: string | undefined;
};
export interface EntityFieldOption {
    readonly value: string;
    readonly label: string;
    readonly tone?: ModuleTone | undefined;
    readonly selectable?: boolean | undefined;
}
export interface EntityField {
    readonly key: string;
    readonly label: string;
    readonly type: EntityFieldType;
    readonly column?: boolean | undefined;
    readonly form?: boolean | 'create' | undefined;
    readonly readOnly?: boolean | undefined;
    readonly editableIn?: readonly string[] | undefined;
    readonly detail?: boolean | undefined;
    readonly required?: boolean | undefined;
    readonly options?: readonly EntityFieldOption[] | undefined;
    readonly refEntity?: string | undefined;
    readonly currencyField?: string | undefined;
    readonly placeholder?: string | undefined;
    readonly hint?: string | undefined;
    readonly defaultValue?: string | number | boolean | undefined;
}
export interface EntityActionInput {
    readonly reason?: string | undefined;
    readonly value?: unknown;
}
export interface EntityAction {
    readonly id: string;
    readonly label: string;
    readonly from?: readonly string[] | undefined;
    readonly run: (record: EntityRecord, input: EntityActionInput) => Promise<unknown>;
    readonly done: string;
    readonly danger?: boolean | undefined;
    readonly permission?: string | undefined;
    readonly confirm?: string | undefined;
    readonly reason?: {
        readonly label: string;
        readonly required?: boolean | undefined;
    } | undefined;
    readonly input?: EntityField | undefined;
}
export interface EntitySurface {
    readonly id: string;
    readonly entity: string;
    readonly title: string;
    readonly description?: string | undefined;
    readonly noun: string;
    readonly resource: string;
    readonly fields: readonly EntityField[];
    readonly titleField?: string | undefined;
    readonly searchFields?: readonly string[] | undefined;
    readonly defaultSort?: string | undefined;
    readonly allowCreate?: boolean | undefined;
    readonly allowEdit?: boolean | undefined;
    readonly allowDelete?: boolean | undefined;
    readonly deletableIn?: readonly string[] | undefined;
    readonly lockedWhen?: Readonly<Record<string, string | number | boolean>> | undefined;
    readonly invalidates?: readonly string[] | undefined;
    readonly baseFilter?: Readonly<Record<string, string | number | boolean>> | undefined;
    readonly statusField?: string | undefined;
    readonly statusTabs?: readonly string[] | undefined;
    readonly initialStatus?: string | undefined;
    readonly actions?: readonly EntityAction[] | undefined;
    readonly recordPage?: string | undefined;
    readonly createPage?: string | undefined;
    readonly backendModules?: readonly string[] | undefined;
}
export type LazyComponentModule<P = Record<string, never>> = {
    default: ComponentType<P>;
};
/** A screen contributed by a module. */
export interface ModulePage {
    /** Sub-path below the module root; `''` is the module's landing screen. */
    readonly path: string;
    readonly title: string;
    /** Canonical top-level route owned directly by a vertical app (e.g. `/learn/map`, `/jobs/search`). */
    readonly href?: string | undefined;
    /** ERP `resource:action` permission; omitted = any member. */
    readonly permission?: string | undefined;
    /** Optional site-config feature flag gating this screen. */
    readonly featureFlag?: string | undefined;
    /** Optional audience gate (`signed-in`, `admin`, `adminTier`, `jobs`). */
    readonly access?: ModuleAccess | undefined;
    /** Listed in the module's sidebar group. Defaults to true. */
    readonly nav?: boolean | undefined;
    readonly icon?: LucideIcon | undefined;
    /** ERP backend module codes this page needs beyond its module's. Any one enabled is enough. */
    readonly backendModules?: readonly string[] | undefined;
    /** Lazy component loader for module-rendered screens (omitted when `href` points to a top-level vertical route). */
    readonly load?: (() => Promise<LazyComponentModule>) | undefined;
}
/** Command registered into the unified `⌘K` Command & Search Palette. */
export interface ModuleCommand {
    readonly id: string;
    readonly title: string;
    readonly subtitle?: string | undefined;
    readonly keywords?: readonly string[] | undefined;
    readonly icon?: LucideIcon | undefined;
    readonly access?: ModuleAccess | undefined;
    readonly featureFlag?: string | undefined;
    readonly run: (host: PlatformHost) => void | Promise<void>;
}
export interface ModuleSearchResult {
    readonly id: string;
    readonly title: string;
    readonly subtitle?: string | undefined;
    /** Absolute route path (e.g. `/erp/study-journal?item=two-sum`). */
    readonly path: string;
}
/** Async or sync search provider wired into the unified `⌘K` palette. */
export interface ModuleSearchProvider {
    readonly id: string;
    readonly label: string;
    readonly access?: ModuleAccess | undefined;
    readonly featureFlag?: string | undefined;
    readonly search: (query: string, host: PlatformHost) => readonly ModuleSearchResult[] | Promise<readonly ModuleSearchResult[]>;
}
/** Drawer chip mounted on the Learning Studio masthead. */
export interface ModuleStudioAction {
    readonly id: string;
    readonly label: string;
    readonly surfaces: readonly ('problem' | 'lesson')[];
    readonly icon?: LucideIcon | undefined;
    readonly access?: ModuleAccess | undefined;
    readonly featureFlag?: string | undefined;
    readonly load: () => Promise<LazyComponentModule>;
}
/** Global keyboard shortcut registered with the host shortcuts overlay. */
export interface ModuleShortcut {
    readonly id: string;
    readonly keys: string;
    readonly description: string;
    readonly access?: ModuleAccess | undefined;
    readonly featureFlag?: string | undefined;
    readonly run: (host: PlatformHost) => void | Promise<void>;
}
/** Canvas panel contributed to the Learn/Play/Visualize workspace canvas. */
export interface ModulePanel {
    readonly id: string;
    readonly title: string;
    readonly category: string;
    readonly modes: readonly ('play' | 'learn' | 'visualize')[];
    readonly icon: LucideIcon;
    readonly size: {
        readonly w: number;
        readonly estH: number;
    };
    readonly tier?: 'narrow' | 'standard' | 'wide' | 'board' | undefined;
    readonly accent?: string | undefined;
    readonly featureFlag?: string | undefined;
    readonly loadBody: () => Promise<LazyComponentModule>;
}
/** Settings tab rendered inside the platform Settings dialog. */
export interface ModuleSettingsTab {
    readonly id: string;
    readonly label: string;
    readonly featureFlag?: string | undefined;
    readonly load: () => Promise<LazyComponentModule>;
}
/** Owner/staff console module mounted in the Admin console. */
export interface ModuleAdminModule {
    readonly id: string;
    readonly title: string;
    readonly eyebrow?: string | undefined;
    readonly description: string;
    readonly capabilities?: readonly string[] | undefined;
    readonly group: string;
    readonly path: string;
    readonly icon: LucideIcon;
    readonly accent?: string | undefined;
    readonly load: () => Promise<LazyComponentModule>;
}
/** Client/module feature flag definition registered with the Admin flag workbench. */
export interface ModuleFeatureFlag {
    readonly key: string;
    readonly label: string;
    readonly description: string;
    readonly defaultOn: boolean;
    readonly group?: string | undefined;
}
export interface PlatformEventMap {
    'route.changed': {
        readonly route: string;
        readonly path: string;
    };
    'viewer.changed': {
        readonly signedIn: boolean;
    };
    'workspace.changed': {
        readonly tenantId: string | null;
        readonly companyId?: string | undefined;
    };
    'problem.opened': {
        readonly problemId: string;
        readonly courseId?: string | null | undefined;
    };
    'problem.solved': {
        readonly problemId: string;
    };
    'lesson.completed': {
        readonly lessonId: string;
        readonly courseId?: string | null | undefined;
    };
    'language.changed': {
        readonly language: string;
    };
    'theme.changed': {
        readonly theme: 'light' | 'dark';
    };
    'run.completed': {
        readonly problemId: string | null;
        readonly language: string;
        readonly ok: boolean;
        readonly verified: boolean;
    };
    'learning.recorded': {
        readonly itemId: string;
        readonly source: string;
        readonly correct: boolean;
        readonly scorePct?: number | null | undefined;
    };
}
export type PlatformEventName = keyof PlatformEventMap;
export type PlatformEventHandlers = {
    readonly [K in PlatformEventName]?: ((payload: PlatformEventMap[K], host: PlatformHost) => void | Promise<void>) | undefined;
};
/** Headless event listener hook. */
export interface ModuleHook {
    readonly id: string;
    readonly featureFlag?: string | undefined;
    readonly on: PlatformEventHandlers;
}
/** Optional editor language support and scratch runner contributed by a module. */
export interface ModuleLanguageAdapter {
    readonly id: string;
    readonly label: string;
    readonly extensions: readonly string[];
    readonly featureFlag?: string | undefined;
    readonly loadLanguageSupport: () => Promise<unknown>;
    readonly executeScratch?: ((source: string, stdin?: string) => Promise<{
        readonly stdout: string;
        readonly stderr: string;
        readonly ok: boolean;
    }>) | undefined;
}
/**
 * The ONE canonical module manifest across all of LinearBits:
 * built-in vertical apps (Learn, Jobs, Admin), ERP business suites,
 * imported tools (Big O City, Palaces, Price Tags, Dev Tools, Docs, Games,
 * Résumé Parser), studios, and feature extensions all use this contract.
 */
export interface PlatformModule {
    readonly id: string;
    readonly title: string;
    readonly description: string;
    readonly icon: LucideIcon;
    readonly category: PlatformCategory;
    /** ERP backend suite that owns this module's data/API; defaults to `'kernel'`. */
    readonly suite?: ErpSuiteId | undefined;
    /** Sort order within its category; lower first (default 100). */
    readonly order?: number | undefined;
    /**
     * Whether the module runs in Personal Mode, requires a company workspace, or both.
     * Defaults to `'workspace'` unless explicitly opted into `'personal'` or `'both'`.
     */
    readonly scope?: ModuleScope | undefined;
    /**
     * Canonical URL root for the module. Defaults to `/erp/<id>` for ERP/workspace modules.
     * Vertical apps declare their real root directly (e.g. `/jobs`, `/learn`).
     */
    readonly basePath?: string | undefined;
    /**
     * ERP backend module codes that must be enabled for the tenant (bootstrap `plugins`).
     * Empty array = always available regardless of tenant module toggles.
     */
    readonly backendModules?: readonly string[] | undefined;
    /** Paired Pad/Go backend module name (`/api/ext/<name>/`) when applicable. */
    readonly backendApiModule?: string | undefined;
    /** Other platform module IDs this module builds on; turning a dependency off turns this off. */
    readonly requires?: readonly string[] | undefined;
    /** Global site-config feature flag switch gating this module. */
    readonly featureFlag?: string | undefined;
    /** Coarse audience gate (`signed-in`, `admin`, `adminTier`, `jobs`). */
    readonly access?: ModuleAccess | undefined;
    readonly pages?: readonly ModulePage[] | undefined;
    readonly entities?: readonly EntitySurface[] | undefined;
    readonly commands?: readonly ModuleCommand[] | undefined;
    readonly searchProviders?: readonly ModuleSearchProvider[] | undefined;
    readonly studioActions?: readonly ModuleStudioAction[] | undefined;
    readonly shortcuts?: readonly ModuleShortcut[] | undefined;
    readonly panels?: readonly ModulePanel[] | undefined;
    readonly settingsTabs?: readonly ModuleSettingsTab[] | undefined;
    readonly adminModules?: readonly ModuleAdminModule[] | undefined;
    readonly featureFlags?: readonly ModuleFeatureFlag[] | undefined;
    readonly hooks?: readonly ModuleHook[] | undefined;
    readonly languages?: readonly ModuleLanguageAdapter[] | undefined;
}
export interface ModuleValidationResult {
    readonly ok: boolean;
    readonly errors: readonly string[];
}
/** Returns every manifest validation error (empty when valid). */
export declare function validateModule(module: PlatformModule): ModuleValidationResult;
/** Validates and returns a unified `PlatformModule` manifest (throws on invalid config). */
export declare function defineModule(module: PlatformModule): PlatformModule;
/** Validates a pack's default export (one `PlatformModule` or a list of them). */
export declare function modulesOf(value: unknown, source: string): readonly PlatformModule[];
/** Validates and returns a declarative ERP entity surface. */
export declare function defineEntitySurface(surface: EntitySurface): EntitySurface;
/** Resolves a module's effective suite (`'kernel'` default). */
export declare function moduleSuite(module: PlatformModule): ErpSuiteId;
/** Resolves a module's effective execution scope (`'personal' | 'workspace' | 'both'`). */
export declare function moduleScope(module: PlatformModule): ModuleScope;
/** True when a module works in Personal & Learning Mode without a company workspace. */
export declare function isPersonalReady(module: PlatformModule): boolean;
/** Backend module codes a module needs, applying the `[id]` default for workspace modules. */
export declare function moduleBackendCodes(module: PlatformModule): readonly string[];
/** True when the module requires the embedded ERP runtime (`/api/v1`) to run. */
export declare function moduleNeedsWorkspace(module: PlatformModule): boolean;
/** True when any one of `codes` is enabled (or no codes / no enablement data). */
export declare function areBackendCodesEnabled(codes: readonly string[] | undefined, enabled: ReadonlySet<string> | undefined): boolean;
//# sourceMappingURL=module.d.ts.map

// --- plugin.d.ts ---
/**
 * Unified plugin contract (`@linearbits/sdk/plugin`): curriculum, encyclopedia,
 * editorial article, and animation content packs.
 *
 * Course packs needing the full animation runtime and course-review CLI helpers
 * may continue importing `@linearbits/plugin-sdk` (the facade backed by this
 * contract).
 */
export type PluginKind = 'course' | 'content' | 'animations' | 'encyclopedia' | 'editorial' | 'pack';
export interface PluginManifest<TContent = unknown> {
    readonly id: string;
    readonly apiVersion: 1;
    readonly version: string;
    readonly kind?: PluginKind;
    readonly displayName?: string;
    readonly description?: string;
    readonly requires?: readonly string[];
    readonly content?: TContent;
}
export interface PluginValidationResult {
    readonly ok: boolean;
    readonly errors: readonly string[];
}
export declare function isPluginManifest(candidate: unknown): candidate is PluginManifest;
export declare function definePlugin<TManifest extends PluginManifest>(manifest: TManifest): TManifest;
export declare function validatePlugin(candidate: unknown): PluginValidationResult;
//# sourceMappingURL=plugin.d.ts.map

// --- rbac.d.ts ---
/** Registered resource aliases (extended at boot by domain suites such as ERP). */
export declare const RBAC_RESOURCE_ALIASES: Readonly<Record<string, string>>;
/** Registered action aliases (extended at boot by domain suites such as ERP). */
export declare const RBAC_ACTION_ALIASES: Readonly<Record<string, string>>;
/**
 * Register domain-specific RBAC resource and action aliases without coupling
 * the open-source SDK to proprietary suite schemas.
 */
export declare function registerRbacAliases(aliases: {
    resources?: Readonly<Record<string, string>>;
    actions?: Readonly<Record<string, string>>;
}): void;
/**
 * Effective permissions map returned by `/api/v1/bootstrap/context`:
 * `{ tipentries: { view: true, edit: false } }`.
 */
export type PermissionMap = Readonly<Record<string, Readonly<Record<string, boolean>>>>;
/**
 * Evaluates a `resource:action` permission (or bare `resource` = `resource:view`)
 * against an effective permission map using the registered RBAC aliases.
 */
export declare function canAccessPermission(permissions: PermissionMap | null, permission: string | undefined): boolean;
//# sourceMappingURL=rbac.d.ts.map

// --- testing.d.ts ---
import { type ReactNode } from 'react';
import { type NotifyTone, type PlatformContext, type PlatformHost, type PlatformViewer, type PlatformWorkspace } from './host';
import { type EntityRecord, type PlatformEventMap, type PlatformEventName, type PlatformModule } from './module';
import type { CourseStudyEncyclopediaCard, CourseStudyEncyclopediaEntry, CourseStudyParts } from './courseStudy';
/** Throws with every validation error if `module` is invalid. */
export declare function assertValidModule(module: PlatformModule): void;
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
/**
 * In-memory `PlatformHost` for unit-testing any LinearBits module: covers auth,
 * workspace scope, permissions, feature flags, events, entity CRUD, RPC
 * functions, and local/cloud `host.state`.
 */
export declare function createTestPlatformHost(options?: TestPlatformHostOptions): TestPlatformHost;
/** Wraps children in a `PlatformHostProvider` for React component tests. */
export declare function createPlatformTestWrapper(host: PlatformHost): ({ children }: {
    readonly children: ReactNode;
}) => import("react").FunctionComponentElement<{
    readonly value: PlatformHost;
    readonly children: ReactNode;
}>;
export {};
//# sourceMappingURL=testing.d.ts.map

// --- ui.d.ts ---
/**
 * Unified token-bound UI kit for all LinearBits modules, suites, tools, and apps.
 */
export { cn } from '@linearbits/design/ui/cn';
export { chromeText, type ChromeTextScale } from '@linearbits/design/ui/chromeTypography';
export { focusRing, measure, nodeIconGlyph, nodeText, nodeTextWrap, RADIUS_CTRL, RADIUS_SHELL, } from '@linearbits/design/ui/typography';
export { normalizeUiTone, UI_TONES, type UiTone } from '@linearbits/design/ui/tone';
export { Chip, EmptyState, Meter, Notice, Skeleton, SkeletonText, type NoticeProps, } from '@linearbits/design/ui/feedback';
export { Btn, Button, Field, Hint, INPUT_CLS, Label, TextArea, TextInput, type ButtonProps, } from '@linearbits/design/ui/formControls';
export { Pager } from '@linearbits/design/ui/Pager';
export { useToast, type Toast, type ToastAction, type ToastApi, type ToastTone, } from '@linearbits/design/ui/toast';
export { useFocusTrap } from '@linearbits/design/ui/useFocusTrap';
export { useBodyScrollLock } from '@linearbits/design/ui/useBodyScrollLock';
export { announce } from '@linearbits/design/ui/announce';
export { FOCUSABLE_SELECTOR } from '@linearbits/design/ui/focusable';
export { DataTable, type DataTableColumn, type DataTableSelection, type SortValue, } from './components/DataTable';
export { ConfirmDialog, Sheet } from './components/Sheet';
export { ModuleScreenScope, useModuleScreen, type ModuleScreenInfo, } from './components/screen';
export { Badge, Callout, Card, Select, StatCard, Tabs, type BadgeProps, type CalloutProps, type CardProps, type SelectOption, type SelectProps, type StatCardProps, type TabItem, type TabsProps, } from './components/primitives';
export { tabPanelProps } from './components/primitives';
export type { EntityFieldOption, ModuleTone } from './module';
//# sourceMappingURL=ui.d.ts.map
