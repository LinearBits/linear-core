/**
 * Single source of truth for module layering.
 *
 * Both enforcement points read this file:
 *   - `eslint.config.js`            — editor/CI feedback via eslint-plugin-boundaries
 *   - `scripts/gates/check-boundaries.mjs` — standalone gate in `npm run check:all`
 *
 * They previously kept separate hand-written copies of the layer graph, which
 * drifted: eslint permitted `core -> platform` while the script forbade it, and
 * four shell features were listed that no longer exist on disk. Deriving both
 * from one manifest — and asserting that manifest against the tree — is what
 * keeps them honest.
 *
 * Dependency direction flows DOWN only. `LAYER_ALLOW` is the whole policy;
 * everything else here is derived from it. The upward edges it still permits
 * are named one by one in `LAYER_CYCLE_EXCEPTIONS`; without them the graph is a
 * strict order, and check-boundaries.mjs fails on any other cycle.
 */

/**
 * Asset-only layers with no logic and no imports of their own. Any layer may
 * reference them, and they are never an import source.
 */
export const UNIVERSAL_LAYERS = ['styles', 'assets'];

/**
 * Home of product UI verticals by domain: `src/surfaces/<domain>/<surface>/`.
 * Sealed apps (`platform/admin`) are listed in `SEALED_APPS`;
 * remaining domain surfaces participate in slice boundaries as peer presentation
 * slices mapped through `SURFACE_SLICE_DIRS`.
 */
export const SURFACES_DIR = 'surfaces';
export const APPS_DIR = SURFACES_DIR;

export const SURFACE_DOMAINS = [
  'account',
  'career',
  'collaboration',
  'commerce',
  'labs',
  'learning',
  'marketing',
  'platform',
];

/**
 * Domain surface folders (below `src/surfaces/`) that map to canonical feature
 * slice names in `SHELL_FEATURES` / `SHELL_SLICE_EDGES`.
 */
export const SURFACE_SLICE_DIRS = {
  'surfaces/account/credentials': 'credentials',
  'surfaces/account/onboarding': 'onboarding',
  'surfaces/account/profile': 'profile',
  'surfaces/account/settings': 'settings',
  'surfaces/career/calendly': 'calendly',
  'surfaces/career/interview': 'interview',
  'surfaces/career/resume': 'resume',
  'surfaces/collaboration/board': 'board',
  'surfaces/collaboration/canvas': 'canvas',
  'surfaces/collaboration/collab': 'collab',
  'surfaces/collaboration/realtime': 'realtime',
  'surfaces/commerce/billing': 'billing',
  'surfaces/labs/experiments': 'experiments',
  'surfaces/learning/article-studio': 'article-studio',
  'surfaces/learning/book': 'book',
  'surfaces/learning/browse': 'browse',
  'surfaces/learning/content': 'content',
  'surfaces/learning/dojo': 'dojo',
  'surfaces/learning/learn': 'learn',
  'surfaces/learning/panels': 'panels',
  'surfaces/learning/reactions': 'reactions',
  'surfaces/learning/rooms-studio': 'rooms-studio',
  'surfaces/learning/sync': 'sync',
  'surfaces/learning/tools': 'tools',
  'surfaces/marketing/analytics': 'analytics',
  'surfaces/marketing/atlas': 'atlas',
  'surfaces/marketing/brand': 'brand',
  'surfaces/marketing/company': 'company',
  'surfaces/marketing/editorial': 'editorial',
  'surfaces/marketing/home': 'home',
  'surfaces/marketing/legal': 'legal',
  'surfaces/marketing/marketing': 'marketing',
  'surfaces/marketing/pages': 'pages',
  'surfaces/marketing/showcase': 'showcase',
  'surfaces/platform/embed': 'embed',
  'surfaces/platform/feedback': 'feedback',
  'surfaces/platform/integrations': 'integrations',
};

const SLICE_TO_SURFACE_DIR = Object.fromEntries(
  Object.entries(SURFACE_SLICE_DIRS).map(([dir, slice]) => [slice, dir]),
);

/**
 * Src-relative directory path for a declared feature slice (`learn/mobile` ->
 * `surfaces/learning/learn/mobile`, `home` -> `shell/home`).
 *
 * @param {string} slice
 */
export function slicePathOf(slice) {
  const top = slice.split('/')[0];
  const surfaceBase = SLICE_TO_SURFACE_DIR[top];
  if (!surfaceBase) return `shell/${slice}`;
  const rest = slice.slice(top.length);
  return `${surfaceBase}${rest}`;
}

/**
 * What each layer may import. A layer may always import itself and the
 * universal layers, so neither is listed. Absence from a list means forbidden.
 *
 * Ordering note: `domain` sits above `lib` and holds pure learning logic behind
 * the ports in `src/domain/learn/ports.ts`. It never imports `store`, `shell`,
 * `platform`, or `plugins` — outer layers call in through those ports.
 */
export const LAYER_ALLOW = {
  lib: [],
  domain: ['lib', 'content'],
  core: ['lib'],
  content: ['lib', 'core'],
  components: ['lib', 'core'],
  effects: ['lib', 'core', 'components'],
  platform: ['lib'],
  store: ['lib', 'domain', 'core', 'content', 'components', 'effects', 'platform'],
  plugins: ['lib', 'domain', 'core', 'content', 'components', 'effects', 'platform', 'store'],
  // Product hooks bind React to store/platform state and shared UI — strictly below `shell`.
  hooks: ['lib', 'core', 'content', 'components', 'platform', 'store'],
  // Drop-in platform modules & studios (`src/modules/<domain>/<id>/`): never import
  // `shell` or another sibling module.
  modules: ['lib', 'core', 'content', 'components', 'platform', 'store', 'hooks'],
  shell: [
    'lib',
    'domain',
    'core',
    'content',
    'components',
    'effects',
    'platform',
    'store',
    'plugins',
    'hooks',
    'modules',
  ],
};

/** Every layer participating in the graph. */
export const LAYERS = Object.keys(LAYER_ALLOW);

/**
 * The upward edges `LAYER_ALLOW` still permits: each one closes a cycle, so the
 * layers on it are peers in practice whatever the order says. `files` is the
 * number of non-test files in the lower layer that import the upper one today.
 *
 * Shrink-only. check-boundaries.mjs fails when LAYER_ALLOW has a cycle that is
 * not named here, when `files` grows, when it falls without being lowered here,
 * and when an edge has no importing file left (delete the entry and the
 * LAYER_ALLOW edge together). Adding an entry is never the fix for a new
 * cycle: the shared code moves down instead.
 *
 * Re-measure with: `node scripts/gates/check-boundaries.mjs --print-layer-cycle-debt`
 *
 * @type {{ edge: string, files: number, why: string }[]}
 */
export const LAYER_CYCLE_EXCEPTIONS = [];

/**
 * Every directory `src/` is allowed to contain. The manifest assertion in
 * check-boundaries.mjs fails if the tree and this list disagree in either
 * direction, so a new top-level directory cannot appear ungoverned.
 */
export const DECLARED_SRC_DIRS = [...LAYERS, ...UNIVERSAL_LAYERS, APPS_DIR];

/**
 * Domain folders under `src/modules`, one per `PLATFORM_CATEGORIES` entry of
 * `@linearbits/sdk` in lower case. A module lives in
 * `src/modules/<domain>/<id>/`, where `<domain>` is its manifest `category`;
 * `src/lib/extensions/moduleDomains.test.ts` holds every manifest to it.
 */
export const MODULE_DOMAINS = [
  'overview',
  'learning',
  'career',
  'sales',
  'customers',
  'finance',
  'people',
  'operations',
  'automation',
  'workspace',
];

/**
 * The `<domain>/<id>` module folder a src-relative path belongs to
 * (`modules/<domain>/<id>/...`), or `''` outside a module folder.
 *
 * @param {string} srcRel
 */
export function moduleFolderOf(srcRel) {
  const [layer, domain, id, ...rest] = srcRel.split('/');
  return layer === 'modules' && domain && id && rest.length ? `${domain}/${id}` : '';
}

/**
 * Directories under `src/shell` that only GROUP feature slices rather than
 * being one themselves — their children are the slices. `src/surfaces/learning/learn` holds
 * 28 of them, so treating it as a single feature would make the whole learner
 * surface one undivided boundary element.
 */
export const SHELL_FEATURE_GROUPS = ['learn'];

/**
 * Feature slices under `src/shell`. Each is a boundary element, so a sibling
 * feature is a distinct element rather than more of the same `shell`.
 *
 * Being an element is naming, not encapsulation: what a sibling may depend on is
 * governed by SHELL_SLICE_EDGES below, and how deeply it may reach by
 * SHELL_BARREL_ONLY_ZONES. Neither is implied by membership here.
 *
 * Asserted against disk by check-boundaries.mjs in both directions: an
 * undeclared slice would otherwise fall back to the generic `shell` element and
 * silently escape slice boundaries — which is exactly how the eight slices
 * added in 2026 (analytics, credentials, learn/marks, learn/memory-alphabet,
 * learn/memory-rooms, learn/public-problems, learn/scratch, learn/tokens) went
 * ungoverned until the assertion was added.
 */
export const SHELL_FEATURES = [
  'analytics',
  'article-studio',
  'atlas',
  'auth',
  'billing',
  'board',
  'book',
  'brand',
  'browse',
  'calendly',
  'canvas',
  'chrome',
  'collab',
  'company',
  'config',
  'consent',
  'content',
  'credentials',
  'design',
  'dojo',
  'editorial',
  'embed',
  'experiments',
  'extensions',
  'feedback',
  'help',
  'home',
  'interview',
  'integrations',
  'learn/ai',
  'learn/analytics',
  'learn/certifications',
  'learn/courses',
  'learn/dashboard',
  'learn/data-structures',
  'learn/diagnostic',
  'learn/hub',
  'learn/interview-setup',
  'learn/map',
  'learn/marks',
  'learn/memory-alphabet',
  'learn/memory-language',
  'learn/memory-room',
  'learn/memory-rooms',
  'learn/memory-scenes',
  'learn/mind-maps',
  'learn/mobile',
  'learn/notes',
  'learn/operator',
  'learn/orbit',
  'learn/pattern-verse',
  'learn/plans',
  'learn/premium',
  'learn/problems',
  'learn/public-problems',
  'learn/review',
  'learn/scenes',
  'learn/scratch',
  'learn/share',
  'learn/similar',
  'learn/studio',
  'learn/submissions',
  'learn/tech',
  'learn/tokens',
  'learn/tour',
  'legal',
  'marketing',
  'onboarding',
  'pages',
  'panels',
  'profile',
  'reactions',
  'realtime',
  'resume',
  'rooms-studio',
  'routing',
  'search',
  'settings',
  'showcase',
  'sync',
  'tools',
  'vim',
  'workspace',
];

/**
 * Slices a sibling may enter only through the target's `index.ts` barrel.
 *
 * Lives here rather than in eslint.config.js so check-boundaries.mjs can assert
 * both ends against SHELL_FEATURES — which is itself asserted against disk. The
 * `canvas` zone previously named `mobile`, a directory that has never existed
 * (the slice is `learn/mobile`), so the one live cross-feature rule in the tree
 * silently guarded nothing.
 *
 * Deliberately narrow. `index.ts` barrels are NOT the general remedy in this
 * repo — the `@/surfaces/collaboration/canvas` barrel once pulled Yjs and xyflow onto the Library
 * route, and 43 of the 60 slices have no barrel at all. Add a zone only when the
 * target slice has a public face worth defending.
 */
export const SHELL_BARREL_ONLY_ZONES = [
  { slice: 'canvas', importers: ['home', 'browse', 'learn/mobile'] },
  { slice: 'extensions', importers: ['panels', 'settings', 'learn/studio', 'search'] },
];

/**
 * Every module directory directly under `src/lib`, and the loose files beside
 * them. Asserted against disk in both directions by check-boundaries.mjs.
 *
 * `src/lib` is the layer with no natural ceiling: anything shared and not
 * obviously domain, store or platform lands here, and nothing pushed back. The
 * inventory does not reorganise it — it makes each addition a deliberate
 * manifest edit, so "which of these 33 things is a peer of which" becomes a
 * question someone has to answer at admission time rather than a year later.
 *
 * Admission rule for a new entry: prefer an existing module directory; a new
 * one needs a name that says what it owns, not what shape it is (`quiz`, not
 * `helpers`). A loose file is for a module with no peers — LIB_LOOSE_MODULES may
 * only shrink, so promoting one to a directory is the way out, never adding
 * another beside it.
 */
export const LIB_MODULES = [
  'analytics',
  'api',
  'ast',
  'badges',
  'billing',
  'cache',
  'canvas',
  'chrome',
  'code',
  'codeanalysis',
  'consent',
  'content',
  'dnd',
  'echoes',
  'editor',
  'erpPlatform',
  'errors',
  'extensions',
  'featureFlags',
  'export',
  'hooks',
  'integrations',
  'jobsPlatform',
  'mastery',
  'memory',
  'navigation',
  'network',
  'observability',
  'orbit',
  'performance',
  'persistence',
  'problem',
  'progression',
  'quiz',
  'run',
  'runtime',
  'search',
  'seo',
  'session',
  'telemetry',
  'typealong',
  'utils',
];

/**
 * Grandfathered loose modules directly under `src/lib`. This list may only
 * shrink: a new shared module belongs in a LIB_MODULES directory.
 */
export const LIB_LOOSE_MODULES = [
  'adminAccess.ts',
  'adminUrl.ts',
  'appUrls.ts',
  'env.ts',
  'experimentsAccess.ts',
  'featureFlags.ts',
  'freePracticeContract.ts',
  'interviewLaunch.ts',
  'memoryAlphabetPersonal.ts',
  'programmingLanguage.ts',
  'siteConfig.ts',
];

/**
 * Every module directory directly under `src/components`. Asserted against disk
 * in both directions by check-boundaries.mjs, exactly like LIB_MODULES.
 *
 * `src/components` holds COMPOSED shared UI — pieces that may reach `lib` and
 * `core`. Pure, token-bound, react-only primitives belong one layer down in
 * `src/design/components`, behind the barrel ~145 modules already import.
 * Nothing said so, so a second home grew: `src/components/ui` — barrel-less,
 * kebab-cased, holding a notice, a banner shell, a button and a toast provider —
 * and no author could tell which of the two to reach for. It was dissolved in
 * 2026-09 (Notice to design/components, Button into components/shared/
 * formControls.tsx, ToastProvider to the shell root; see src/design/README.md).
 *
 * Declaring the directories is what stops it growing back: a new bucket here is
 * a deliberate manifest edit rather than a mkdir, and loose files directly under
 * `src/components` are rejected outright so a primitive cannot hide beside them.
 */
export const COMPONENT_MODULES = ['chat', 'code', 'shared'];

/**
 * Directory names under `src/components` that must never come back, and why.
 *
 * The undeclared-directory error alone is not enough: its own message tells the
 * reader to add the directory to COMPONENT_MODULES, which is exactly the
 * one-line "fix" that would re-create the problem. A name here fails even when
 * it is declared, and the gate prints the reason instead of the remedy.
 */
export const FORBIDDEN_COMPONENT_MODULES = {
  ui: 'a second home for UI primitives — pure ones belong in src/design/components (behind its barrel), composed ones in src/components/shared',
};

/**
 * The shell slice dependency graph, frozen at the pairs that existed when the
 * ratchet landed. `<from-slice> -> <to-slice>`, one entry per ordered pair.
 *
 * Why a ratchet rather than a policy: the layer graph says nothing about these
 * edges, because every shell->shell import is same-layer. Before this list the
 * 58 slices were one 2,000-file module that happened to have directory names,
 * and a new feature could bind itself to any internal of any other.
 *
 * Keyed by slice pair, not by file path, so refactoring inside a slice never
 * trips the gate. Adding a pair is allowed but deliberate — it is the moment to
 * ask whether the dependency belongs, or whether the shared thing belongs in a
 * lower layer. check-boundaries.mjs also fails on an entry with no remaining
 * import, so the list can only shrink on its own.
 *
 * Re-seed with: `node scripts/gates/check-boundaries.mjs --print-slice-edges`
 */
export const SHELL_SLICE_EDGES = [
  'analytics -> pages',
  'atlas -> home',
  'auth -> home',
  'auth -> legal',
  'billing -> auth',
  'billing -> brand',
  'billing -> config',
  'billing -> learn/interview-setup',
  'billing -> learn/tokens',
  'billing -> onboarding',
  'browse -> billing',
  'browse -> learn/marks',
  'browse -> learn/premium',
  'browse -> learn/problems',
  'browse -> sync',
  'calendly -> auth',
  'calendly -> collab',
  'canvas -> auth',
  'canvas -> board',
  'canvas -> chrome',
  'canvas -> collab',
  'canvas -> design',
  'canvas -> interview',
  'canvas -> realtime',
  'canvas -> settings',
  'chrome -> auth',
  'chrome -> billing',
  'chrome -> feedback',
  'chrome -> learn/data-structures',
  'chrome -> learn/marks',
  'chrome -> learn/plans',
  'chrome -> learn/premium',
  'chrome -> learn/tour',
  'chrome -> onboarding',
  'chrome -> search',
  'chrome -> sync',
  'chrome -> workspace',
  'collab -> board',
  'collab -> realtime',
  'company -> home',
  'config -> auth',
  'consent -> legal',
  'credentials -> learn/certifications',
  'dojo -> billing',
  'dojo -> home',
  'dojo -> learn/premium',
  'dojo -> learn/tokens',
  'dojo -> learn/tour',
  'dojo -> onboarding',
  'dojo -> reactions',
  'experiments -> canvas',
  'experiments -> learn/map',
  'experiments -> learn/memory-scenes',
  'experiments -> panels',
  'experiments -> sync',
  'feedback -> auth',
  'feedback -> config',
  'help -> pages',
  'home -> billing',
  'home -> chrome',
  'home -> config',
  'home -> legal',
  'home -> onboarding',
  'home -> pages',
  'interview -> article-studio',
  'interview -> auth',
  'interview -> billing',
  'interview -> board',
  'interview -> chrome',
  'interview -> collab',
  'interview -> learn/memory-room',
  'interview -> learn/premium',
  'interview -> learn/scenes',
  'interview -> learn/similar',
  'interview -> learn/tokens',
  'interview -> learn/tour',
  'interview -> panels',
  'interview -> realtime',
  'interview -> resume',
  'interview -> sync',
  'learn/ai -> learn/premium',
  'learn/analytics -> billing',
  'learn/analytics -> interview',
  'learn/analytics -> learn/ai',
  'learn/analytics -> learn/dashboard',
  'learn/analytics -> learn/premium',
  'learn/analytics -> learn/tour',
  'learn/certifications -> auth',
  'learn/certifications -> learn/tour',
  'learn/courses -> billing',
  'learn/courses -> browse',
  'learn/courses -> chrome',
  'learn/courses -> learn/marks',
  'learn/courses -> sync',
  'learn/dashboard -> auth',
  'learn/dashboard -> billing',
  'learn/dashboard -> home',
  'learn/dashboard -> learn/certifications',
  'learn/dashboard -> learn/marks',
  'learn/dashboard -> learn/notes',
  'learn/dashboard -> learn/plans',
  'learn/dashboard -> learn/premium',
  'learn/dashboard -> learn/problems',
  'learn/dashboard -> learn/tokens',
  'learn/dashboard -> learn/tour',
  'learn/dashboard -> resume',
  'learn/data-structures -> brand',
  'learn/data-structures -> learn/memory-room',
  'learn/hub -> learn/premium',
  'learn/hub -> learn/studio',
  'learn/hub -> sync',
  'learn/hub -> workspace',
  'learn/interview-setup -> learn/dashboard',
  'learn/interview-setup -> onboarding',
  'learn/map -> auth',
  'learn/map -> billing',
  'learn/map -> chrome',
  'learn/map -> learn/courses',
  'learn/map -> learn/data-structures',
  'learn/map -> learn/marks',
  'learn/map -> learn/orbit',
  'learn/map -> learn/premium',
  'learn/map -> learn/public-problems',
  'learn/map -> panels',
  'learn/map -> sync',
  'learn/marks -> learn/orbit',
  'learn/memory-alphabet -> brand',
  'learn/memory-language -> brand',
  'learn/memory-language -> learn/tour',
  'learn/memory-room -> brand',
  'learn/memory-room -> chrome',
  'learn/memory-room -> config',
  'learn/memory-room -> home',
  'learn/memory-room -> learn/premium',
  'learn/memory-rooms -> billing',
  'learn/memory-rooms -> brand',
  'learn/memory-rooms -> config',
  'learn/memory-rooms -> learn/memory-room',
  'learn/memory-rooms -> learn/operator',
  'learn/memory-rooms -> learn/orbit',
  'learn/memory-rooms -> learn/premium',
  'learn/memory-rooms -> learn/problems',
  'learn/memory-rooms -> learn/tokens',
  'learn/memory-rooms -> learn/tour',
  'learn/memory-rooms -> panels',
  'learn/memory-scenes -> brand',
  'learn/memory-scenes -> learn/memory-room',
  'learn/memory-scenes -> learn/studio',
  'learn/mind-maps -> brand',
  'learn/mind-maps -> chrome',
  'learn/mind-maps -> learn/memory-room',
  'learn/mind-maps -> learn/tour',
  'learn/mind-maps -> sync',
  'learn/mobile -> brand',
  'learn/mobile -> browse',
  'learn/mobile -> chrome',
  'learn/mobile -> dojo',
  'learn/mobile -> learn/data-structures',
  'learn/mobile -> learn/marks',
  'learn/mobile -> learn/plans',
  'learn/mobile -> learn/premium',
  'learn/mobile -> learn/problems',
  'learn/mobile -> learn/scenes',
  'learn/mobile -> learn/studio',
  'learn/notes -> learn/problems',
  'learn/operator -> learn/memory-room',
  'learn/orbit -> reactions',
  'learn/pattern-verse -> brand',
  'learn/plans -> auth',
  'learn/plans -> billing',
  'learn/plans -> interview',
  'learn/plans -> learn/orbit',
  'learn/plans -> learn/premium',
  'learn/plans -> learn/problems',
  'learn/plans -> learn/scratch',
  'learn/plans -> learn/tokens',
  'learn/plans -> learn/tour',
  'learn/premium -> auth',
  'learn/premium -> billing',
  'learn/premium -> config',
  'learn/premium -> learn/tokens',
  'learn/problems -> canvas',
  'learn/problems -> config',
  'learn/problems -> dojo',
  'learn/problems -> learn/premium',
  'learn/problems -> learn/tokens',
  'learn/public-problems -> billing',
  'learn/public-problems -> config',
  'learn/public-problems -> learn/problems',
  'learn/public-problems -> learn/share',
  'learn/scenes -> billing',
  'learn/scenes -> book',
  'learn/scenes -> brand',
  'learn/scenes -> chrome',
  'learn/scenes -> learn/memory-room',
  'learn/scenes -> learn/premium',
  'learn/scenes -> learn/share',
  'learn/scenes -> learn/tokens',
  'learn/scratch -> article-studio',
  'learn/scratch -> auth',
  'learn/scratch -> interview',
  'learn/scratch -> learn/marks',
  'learn/scratch -> learn/memory-room',
  'learn/scratch -> learn/notes',
  'learn/scratch -> learn/premium',
  'learn/scratch -> learn/studio',
  'learn/scratch -> learn/tour',
  'learn/scratch -> panels',
  'learn/similar -> billing',
  'learn/similar -> learn/marks',
  'learn/similar -> learn/memory-room',
  'learn/similar -> learn/memory-rooms',
  'learn/similar -> learn/orbit',
  'learn/similar -> learn/premium',
  'learn/similar -> panels',
  'learn/similar -> sync',
  'learn/studio -> auth',
  'learn/studio -> billing',
  'learn/studio -> book',
  'learn/studio -> brand',
  'learn/studio -> browse',
  'learn/studio -> canvas',
  'learn/studio -> chrome',
  'learn/studio -> collab',
  'learn/studio -> config',
  'learn/studio -> dojo',
  'learn/studio -> extensions',
  'learn/studio -> interview',
  'learn/studio -> learn/ai',
  'learn/studio -> learn/marks',
  'learn/studio -> learn/memory-room',
  'learn/studio -> learn/operator',
  'learn/studio -> learn/orbit',
  'learn/studio -> learn/plans',
  'learn/studio -> learn/premium',
  'learn/studio -> learn/problems',
  'learn/studio -> learn/scenes',
  'learn/studio -> learn/similar',
  'learn/studio -> learn/tour',
  'learn/studio -> panels',
  'learn/studio -> sync',
  'learn/tech -> learn/tour',
  'legal -> pages',
  'onboarding -> learn/dashboard',
  'onboarding -> learn/tour',
  'panels -> auth',
  'panels -> billing',
  'panels -> board',
  'panels -> book',
  'panels -> canvas',
  'panels -> collab',
  'panels -> config',
  'panels -> design',
  'panels -> dojo',
  'panels -> extensions',
  'panels -> learn/ai',
  'panels -> learn/marks',
  'panels -> learn/memory-room',
  'panels -> learn/memory-scenes',
  'panels -> learn/mind-maps',
  'panels -> learn/mobile',
  'panels -> learn/operator',
  'panels -> learn/orbit',
  'panels -> learn/plans',
  'panels -> learn/premium',
  'panels -> learn/problems',
  'panels -> learn/review',
  'panels -> learn/scenes',
  'panels -> learn/studio',
  'panels -> learn/submissions',
  'panels -> learn/tokens',
  'panels -> learn/tour',
  'panels -> reactions',
  'panels -> sync',
  'profile -> auth',
  'profile -> billing',
  'profile -> calendly',
  'profile -> config',
  'profile -> feedback',
  'profile -> home',
  'profile -> interview',
  'profile -> learn/plans',
  'profile -> learn/premium',
  'profile -> learn/share',
  'profile -> learn/tour',
  'profile -> settings',
  'realtime -> auth',
  'routing -> article-studio',
  'routing -> atlas',
  'routing -> auth',
  'routing -> billing',
  'routing -> calendly',
  'routing -> chrome',
  'routing -> company',
  'routing -> credentials',
  'routing -> dojo',
  'routing -> editorial',
  'routing -> embed',
  'routing -> experiments',
  'routing -> extensions',
  'routing -> help',
  'routing -> home',
  'routing -> integrations',
  'routing -> interview',
  'routing -> learn/certifications',
  'routing -> learn/memory-language',
  'routing -> learn/mobile',
  'routing -> learn/premium',
  'routing -> learn/scenes',
  'routing -> learn/studio',
  'routing -> learn/tech',
  'routing -> legal',
  'routing -> marketing',
  'routing -> pages',
  'routing -> profile',
  'routing -> rooms-studio',
  'routing -> showcase',
  'routing -> tools',
  'search -> billing',
  'search -> extensions',
  'search -> learn/marks',
  'search -> learn/premium',
  'search -> learn/problems',
  'search -> workspace',
  'settings -> auth',
  'settings -> config',
  'settings -> extensions',
  'settings -> learn/ai',
  'sync -> auth',
  'sync -> learn/memory-language',
  'sync -> learn/memory-room',
  'sync -> learn/premium',
  'tools -> home',
  'vim -> dojo',
  'workspace -> canvas',
  'workspace -> collab',
  'workspace -> interview',
  'workspace -> learn/plans',
  'workspace -> learn/premium',
  'workspace -> learn/studio',
  'workspace -> panels',
];

/**
 * Modules that moved DOWN a layer and left a re-export at the old path, so the
 * importers that could not be repointed in the same change keep compiling.
 * `from` and `to` are src-relative and extensionless; `legacyImporters` are the
 * layers (`apps/<name>` for a sealed app) still allowed to import the old path.
 *
 * Shrink-only: check-boundaries.mjs fails on an import of `from` from any other
 * layer, on a `legacyImporters` layer with no such import left, and on an entry
 * whose files are gone. When the last importer is repointed, the re-export file
 * and its entry are deleted together.
 *
 * @type {{ from: string, to: string, legacyImporters: string[] }[]}
 */
export const RELOCATED_MODULES = [];

/** Directories under `src/lib` that hold build output, not authored modules. */
export const LIB_GENERATED_DIRS = ['_generated'];

/**
 * Composition roots that legitimately pull generated plugin data upward: the
 * plugin metadata index and the content catalog are aggregation points.
 * Keys match the `<src-rel> :: <import>` form used by check-boundaries.mjs.
 */
export const ACCEPTED_EDGES = new Set([
  // Sync meta index extracted from registry so catalog/boot can avoid loading animations/MF.
  'core/pluginMetaLookup.ts :: ../plugins/_generated/pluginMeta',
  // Boot-safe sidecar of the same generated data (see pluginMetaLookup above).
  'core/pluginMetaSummary.ts :: ../plugins/_generated/pluginMetaSummary',
  'content/index.ts :: @/plugins/_generated/courses', // catalog aggregates generated courses
  'content/staticCatalog.ts :: @/plugins/_generated/courses',
  'content/taxonomy.ts :: @/plugins/_generated/courses',
]);

/** Files allowed to import plugins despite their layer's policy. */
export const COMPOSITION_ROOTS = [
  'src/core/pluginMetaLookup.ts',
  'src/core/pluginMetaSummary.ts',
  'src/content/index.ts',
  'src/content/staticCatalog.ts',
  'src/content/taxonomy.ts',
];

/**
 * Sealed sub-applications under `src/apps/<name>/`. One entry per directory,
 * asserted against disk in both directions by check-boundaries.mjs, so a new
 * app (the ERP is next) is a deliberate manifest edit, not a mkdir.
 *
 * Every app is sealed the same way:
 *   - It may import the learner app's seams (`@/lib`, `@/platform`, `@/design`,
 *     `@/shell/<slice>` …) but no learner file may import it back. The only
 *     legitimate edges are lazy `import()`s in `src/shell/routing/routes.tsx`,
 *     which keep the app's whole dependency tree out of every learner chunk.
 *   - It may not import another app. Shared code moves down into a learner
 *     layer (usually `src/lib` or `src/design`) or `@linearbits/shared`.
 *   - Inside, `layerAllow` is a downward graph over its top-level entries (a
 *     directory, or a root file named with its extension). `universal` entries
 *     are importable by every sub-layer. `compositionRoots` are app-relative
 *     files exempt from the sub-layer graph. `pureSubLayers` maps a sub-layer
 *     to the learner layers it must not reach (design primitives stay pure).
 *
 * `alias` is the import root (`@admin/…`), mirrored in tsconfig.json `paths`
 * and vite.config.ts `resolve.alias`. Apps never import themselves through `@/`.
 * `hint` names where the learner-side rule an author reaches for lives; the
 * lint message for a blocked import shows it.
 *
 * @type {Record<string, {
 *   alias: string,
 *   label: string,
 *   hint: string,
 *   universal: string[],
 *   layerAllow: Record<string, string[]>,
 *   compositionRoots: string[],
 *   pureSubLayers: Record<string, string[]>,
 *   sdkImports?: Record<string, string>,
 * }>}
 */
export const SEALED_APPS = {
  // The back-office console (`/admin`): lib -> shell -> modules -> AdminConsole.tsx.
  admin: {
    root: 'surfaces/platform/admin',
    alias: '@admin',
    label: 'the admin console',
    hint: 'access rules live in src/lib/adminAccess.ts',
    universal: ['styles', 'test'],
    layerAllow: {
      lib: [],
      shell: ['lib'],
      modules: ['lib', 'shell'],
      'AdminConsole.tsx': ['lib', 'shell', 'modules'],
    },
    // Registers lazy workbenches across admin/modules.
    compositionRoots: ['shell/adminRegistry.tsx'],
    pureSubLayers: {},
  },
};

/** Directory names under `src/apps`, in manifest order. */
export const SEALED_APP_NAMES = Object.keys(SEALED_APPS);

/**
 * The sub-layer a path inside an app belongs to. `rest` is the path below
 * `src/apps/<name>/`. A root file key carries its extension (`jobsPaths.ts`),
 * so an extensionless import specifier (`@jobs/jobsPaths`) resolves to it too.
 *
 * @param {string} app
 * @param {string} rest
 */
export function sealedAppSubLayer(app, rest) {
  const seg = rest.split('/')[0] ?? '';
  const allow = SEALED_APPS[app].layerAllow;
  if (seg in allow) return seg;
  for (const ext of ['.ts', '.tsx']) if (`${seg}${ext}` in allow) return `${seg}${ext}`;
  return seg;
}

/**
 * Inverse of a sub-layer allow map.
 * @param {Record<string, string[]>} allowMap
 * @param {string[]} universal
 * @returns {Record<string, string[]>}
 */
export function buildSubLayerForbiddenMap(allowMap, universal = []) {
  const allLayers = Object.keys(allowMap);
  const forbidden = {};
  for (const [layer, allowed] of Object.entries(allowMap)) {
    const permitted = new Set([layer, ...allowed, ...universal]);
    forbidden[layer] = allLayers.filter((target) => !permitted.has(target));
  }
  return forbidden;
}

/**
 * Inverse of LAYER_ALLOW: the layers each layer must not import.
 * check-boundaries.mjs works from the deny direction, eslint from the allow
 * direction; deriving one from the other keeps them from contradicting.
 *
 * @returns {Record<string, string[]>}
 */
export function buildForbiddenMap() {
  const forbidden = {};
  for (const [layer, allowed] of Object.entries(LAYER_ALLOW)) {
    const permitted = new Set([layer, ...allowed, ...UNIVERSAL_LAYERS]);
    forbidden[layer] = LAYERS.filter((target) => !permitted.has(target));
  }
  return forbidden;
}

/**
 * The cycle groups of a layer allow-map: every set of two or more layers that
 * can reach each other (plus any layer allowed to import itself), once the
 * excepted `from -> to` edges are removed. An order has none.
 *
 * @param {Record<string, string[]>} allow
 * @param {string[]} exceptedEdges
 * @returns {{ layers: string[], edges: string[] }[]}
 */
export function layerCycleGroups(allow, exceptedEdges = []) {
  const excepted = new Set(exceptedEdges);
  const nodes = Object.keys(allow);
  const next = (node) =>
    (allow[node] ?? []).filter((to) => to in allow && !excepted.has(`${node} -> ${to}`));

  // Tarjan's strongly connected components.
  const index = new Map();
  const low = new Map();
  const stack = [];
  const onStack = new Set();
  const groups = [];
  const visit = (node) => {
    index.set(node, index.size);
    low.set(node, index.get(node));
    stack.push(node);
    onStack.add(node);
    for (const to of next(node)) {
      if (!index.has(to)) {
        visit(to);
        low.set(node, Math.min(low.get(node), low.get(to)));
      } else if (onStack.has(to)) {
        low.set(node, Math.min(low.get(node), index.get(to)));
      }
    }
    if (low.get(node) !== index.get(node)) return;
    const members = [];
    let member;
    do {
      member = stack.pop();
      onStack.delete(member);
      members.push(member);
    } while (member !== node);
    if (members.length > 1 || next(node).includes(node)) groups.push(members);
  };
  for (const node of nodes) if (!index.has(node)) visit(node);

  return groups.map((members) => {
    const inGroup = new Set(members);
    const layers = nodes.filter((node) => inGroup.has(node));
    return {
      layers,
      edges: layers.flatMap((from) =>
        next(from)
          .filter((to) => inGroup.has(to))
          .map((to) => `${from} -> ${to}`),
      ),
    };
  });
}

/**
 * Judges a layer allow-map as an order, given its named upward exceptions and
 * the measured number of importing files per `from -> to` edge.
 *
 * `cycles` are the groups no exception covers. `exceptionProblems` are entries
 * that no longer describe the tree: `unknown` (LAYER_ALLOW dropped the edge),
 * `not-cyclic` (the edge closes no cycle), `stale` (no importing file left),
 * `grew` and `shrank` (the count moved off the recorded one).
 *
 * @param {{
 *   allow?: Record<string, string[]>,
 *   exceptions?: { edge: string, files: number, why?: string }[],
 *   importingFiles?: Record<string, number>,
 * }} [input]
 */
export function checkLayerOrder({
  allow = LAYER_ALLOW,
  exceptions = LAYER_CYCLE_EXCEPTIONS,
  importingFiles,
} = {}) {
  const edges = exceptions.map((entry) => entry.edge);
  const cycles = layerCycleGroups(allow, edges);
  const fullGroups = layerCycleGroups(allow);
  const exceptionProblems = [];
  const seen = new Set();
  for (const { edge, files } of exceptions) {
    const [from, to] = edge.split(' -> ');
    const measured = importingFiles?.[edge] ?? 0;
    if (seen.has(edge)) {
      exceptionProblems.push({ edge, kind: 'duplicate', recorded: files, measured });
      continue;
    }
    seen.add(edge);
    if (!to || !allow[from]?.includes(to)) {
      exceptionProblems.push({ edge, kind: 'unknown', recorded: files, measured });
    } else if (!fullGroups.some((group) => group.edges.includes(edge))) {
      exceptionProblems.push({ edge, kind: 'not-cyclic', recorded: files, measured });
    } else if (importingFiles && measured === 0) {
      exceptionProblems.push({ edge, kind: 'stale', recorded: files, measured });
    } else if (importingFiles && measured > files) {
      exceptionProblems.push({ edge, kind: 'grew', recorded: files, measured });
    } else if (importingFiles && measured < files) {
      exceptionProblems.push({ edge, kind: 'shrank', recorded: files, measured });
    }
  }
  return { cycles, exceptionProblems };
}

/**
 * Judges RELOCATED_MODULES against the tree. `importers` maps each old path to
 * the non-test files importing it (`{ file, layer, spec }`); `exists` answers
 * whether a src-relative, extensionless module is on disk.
 *
 * @param {{
 *   relocated?: { from: string, to: string, legacyImporters: string[] }[],
 *   importers: Record<string, { file: string, layer: string, spec: string }[]>,
 *   exists: (module: string) => boolean,
 * }} input
 */
export function checkRelocatedModules({ relocated = RELOCATED_MODULES, importers, exists }) {
  const violations = [];
  const problems = [];
  for (const { from, to, legacyImporters } of relocated) {
    if (!exists(to)) {
      problems.push({ from, kind: 'missing-target', detail: to });
      continue;
    }
    if (!exists(from)) {
      problems.push({ from, kind: 'gone', detail: from });
      continue;
    }
    const uses = importers[from] ?? [];
    const legacy = new Set(legacyImporters);
    for (const use of uses) if (!legacy.has(use.layer)) violations.push({ ...use, from, to });
    const live = new Set(uses.map((use) => use.layer));
    for (const layer of legacyImporters) {
      if (!live.has(layer)) problems.push({ from, kind: 'stale-importer', detail: layer });
    }
  }
  return { violations, problems };
}

/**
 * Bidirectional slice pairs (`A <-> B` where both `A -> B` and `B -> A` exist
 * in `SHELL_SLICE_EDGES`), keyed by lexicographically sorted `'a <-> b'` with
 * recorded non-test importing file counts `{ aToB, bToA }`.
 *
 * Shrink-only: `check-slice-cycles.mjs` fails on any new bidirectional pair,
 * on growth in either direction (`measured > recorded`), on stale pairs once
 * one direction is broken, and when a side shrinks without lowering this table.
 */
export const SHELL_SLICE_BIDIRECTIONAL_DEBT = {
  'learn/studio <-> panels': { aToB: 10, bToA: 29 },
};

/**
 * Judges bidirectional pairs in `SHELL_SLICE_EDGES` against `SHELL_SLICE_BIDIRECTIONAL_DEBT`
 * and optional measured `edgeFileCounts` (`{ [edge]: count }`).
 *
 * @param {{
 *   edges?: string[],
 *   debt?: Record<string, { aToB: number, bToA: number }>,
 *   edgeFileCounts?: Record<string, number>,
 * }} [input]
 */
export function checkBidirectionalSliceEdges({
  edges = SHELL_SLICE_EDGES,
  debt = SHELL_SLICE_BIDIRECTIONAL_DEBT,
  edgeFileCounts,
} = {}) {
  const edgeSet = new Set(edges);
  const livePairs = new Map();
  for (const edge of edgeSet) {
    const [a, b] = edge.split(' -> ');
    if (!a || !b) continue;
    if (a < b && edgeSet.has(`${b} -> ${a}`)) {
      livePairs.set(`${a} <-> ${b}`, { a, b });
    }
  }

  const newPairs = [];
  const problems = [];

  for (const pairKey of [...livePairs.keys()].sort()) {
    if (!Object.hasOwn(debt, pairKey)) {
      const { a, b } = livePairs.get(pairKey);
      newPairs.push({
        pair: pairKey,
        aToB: edgeFileCounts?.[`${a} -> ${b}`] ?? null,
        bToA: edgeFileCounts?.[`${b} -> ${a}`] ?? null,
      });
    }
  }

  for (const [pairKey, recorded] of Object.entries(debt)) {
    const live = livePairs.get(pairKey);
    if (!live) {
      problems.push({ pair: pairKey, kind: 'stale', recorded, measured: null });
      continue;
    }
    if (!edgeFileCounts) continue;
    const measured = {
      aToB: edgeFileCounts[`${live.a} -> ${live.b}`] ?? 0,
      bToA: edgeFileCounts[`${live.b} -> ${live.a}`] ?? 0,
    };
    if (measured.aToB > recorded.aToB || measured.bToA > recorded.bToA) {
      problems.push({ pair: pairKey, kind: 'grew', recorded, measured });
    } else if (measured.aToB < recorded.aToB || measured.bToA < recorded.bToA) {
      problems.push({ pair: pairKey, kind: 'shrank', recorded, measured });
    }
  }

  return { newPairs, problems };
}
