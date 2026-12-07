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
 * Sealed apps (`platform/admin`, `career/jobs`) are listed in `SEALED_APPS`;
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
  // Landing analytics reads plan state to hide a paid pitch during a billing outage.
  'analytics -> billing',
  'analytics -> pages',
  // The atlas uses the landing CTA component for its navigation link.
  'atlas -> home',
  'auth -> billing',
  'auth -> chrome',
  'auth -> home',
  'auth -> learn/plans',
  'auth -> learn/tokens',
  'auth -> legal',
  'auth -> profile',
  'billing -> auth',
  // Shared content mark on plan cards.
  'billing -> brand',
  'billing -> chrome',
  'billing -> config',
  'billing -> home',
  'billing -> interview',
  'billing -> learn/dashboard', // Upgrade lede names the interview saved on this device.
  'billing -> learn/interview-setup',
  'billing -> learn/premium',
  'billing -> learn/tokens',
  // /subscribed offers to finish the first-room walk when checkout started mid-onboarding.
  'billing -> onboarding',
  'browse -> billing',
  'browse -> learn/marks',
  'browse -> learn/mobile',
  'browse -> learn/premium',
  'browse -> learn/problems',
  'browse -> sync',
  'calendly -> auth',
  'calendly -> chrome',
  'calendly -> collab',
  'calendly -> routing', // Route flag gates for the Jobs scheduler handoff.
  'canvas -> auth',
  'canvas -> board', // Shared board state for interview canvas controls.
  'canvas -> chrome',
  'canvas -> collab',
  'canvas -> design',
  'canvas -> interview',
  'canvas -> learn/studio',
  'canvas -> panels',
  'canvas -> realtime', // Role type for collaborative node interaction.
  'canvas -> settings',
  'canvas -> workspace',
  'chrome -> auth',
  'chrome -> billing',
  'chrome -> feedback',
  'chrome -> home',
  'chrome -> learn/data-structures',
  'chrome -> learn/map',
  'chrome -> learn/marks',
  'chrome -> learn/plans',
  'chrome -> learn/premium',
  'chrome -> learn/studio',
  'chrome -> learn/tour', // Replay the guided Learn tour from navigation.
  // Try free room (landing header CTA) opens Two Sum with the welcome dock.
  'chrome -> onboarding',
  'chrome -> routing',
  'chrome -> search',
  'chrome -> sync',
  'chrome -> workspace',
  'collab -> board', // Synchronize board state with collaborator presence.
  'collab -> canvas',
  'collab -> interview',
  'collab -> panels',
  'collab -> realtime',
  // The company portal uses the landing CTA.
  'company -> home',
  // The referrals flag is published into the sign-up claim, which cannot read a hook.
  'config -> auth',
  'config -> learn/studio',
  'consent -> legal',
  'credentials -> learn/certifications',
  'dojo -> auth',
  'dojo -> billing',
  'dojo -> chrome',
  // Duel exit action reuses the landing page's CTA link.
  'dojo -> home',
  'dojo -> learn/premium',
  'dojo -> learn/tokens',
  'dojo -> vim',
  // Circled brief terms reuse the problem-panel scratch ring.
  'dojo -> panels',
  // Recall dialogs vote with the shared reaction bar.
  'dojo -> reactions',
  // Page tour: spreads a data-tour anchor on this screen (attribute only, no UI).
  'dojo -> learn/tour',
  // Duel results CTA opens the free room (Two Sum + welcome dock) through the free-room seam.
  'dojo -> onboarding',
  'experiments -> canvas',
  'experiments -> interview',
  'experiments -> learn/map',
  'experiments -> learn/memory-scenes',
  'experiments -> panels',
  'experiments -> sync',
  'feedback -> auth',
  'feedback -> config',
  // The Help route is the seeded CMS page plus the refund dialog preset.
  'help -> pages',
  'home -> billing',
  'home -> chrome',
  'home -> config',
  'home -> interview',
  'home -> legal',
  'home -> pages',
  // Every Try free room CTA opens Two Sum through the free-room seam.
  'home -> onboarding',
  // Landing tiles hide when their route's feature flag is off (same gate table as the router).
  'home -> routing',
  'interview -> auth',
  'interview -> article-studio',
  'interview -> billing',
  // Interview Canvas uses the shared board store and rendering kit.
  'interview -> board',
  'interview -> canvas',
  'interview -> chrome',
  'interview -> collab',
  // Scene Book cards on the Ideas board read the book index (lazy import).
  'interview -> learn/scenes',
  // Study canvas room cards use the problem page's published room inventory.
  'interview -> learn/memory-room',
  'interview -> learn/premium',
  // A problem's study canvas: Quick Scratch for the scratch card, the relation
  // glyphs for the similar card, and the doodle explainers (lazy chunks).
  'interview -> learn/scratch',
  'interview -> learn/similar',
  'interview -> learn/studio',
  'interview -> learn/tokens',
  'interview -> panels',
  'interview -> realtime', // Interview presence and collaboration state.
  // Interview console and Collaboration Hub read/seed prep from the persisted Resume Studio store.
  'interview -> resume',
  'interview -> sync',
  // The board resumes the same persisted session as Studio.
  'interview -> workspace',
  // Page tour: spreads a data-tour anchor on this screen (attribute only, no UI).
  'interview -> learn/tour',
  // A Free AI coach taster (ai_requests above 0) is reported by the run-quota probe.
  'learn/ai -> learn/premium',
  // Analytics gates review numbers behind the memorization entitlement, as the
  // dashboard does, and reuses its suite, certificates, pulse, and tag cloud.
  // Ecosystem pulse on the analytics page shows live interview room counts and creates study boards.
  'learn/analytics -> interview',
  // Saved AI Coach guidance library formats coach actions and timestamps with aiCoachPresentation.
  'learn/analytics -> learn/ai',
  'learn/analytics -> learn/dashboard',
  'learn/analytics -> learn/premium',
  // Page tour: spreads a data-tour anchor on this screen (attribute only, no UI).
  'learn/analytics -> learn/tour',
  'learn/certifications -> auth',
  'learn/certifications -> chrome',
  'learn/certifications -> learn/dashboard',
  // Page tour: spreads a data-tour anchor on this screen (attribute only, no UI).
  'learn/certifications -> learn/tour',
  'learn/courses -> billing', // Plan-lock chips on locked course items.
  'learn/courses -> browse', // Track colours tint each course.
  'learn/courses -> chrome', // Courses group under the sidebar's sections.
  'learn/courses -> learn/map', // Item status, locks and up-next come from the course graph.
  'learn/courses -> learn/marks', // Lesson and problem marks label each material.
  'learn/courses -> learn/mobile', // Problem mnemonic glyphs on item cards.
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
  'learn/dashboard -> learn/tour', // Dashboard starts and resumes the guided tour.
  'learn/dashboard -> profile',
  // Command Center Career & Collaboration card reads ATS score and seeds mock interview prep from Resume Studio.
  'learn/dashboard -> resume',
  // Command Center Career & Collaboration card checks ROUTE_FLAG_GATES before linking to gated routes.
  'learn/dashboard -> routing',
  // Data-structure pages use the shared content mark.
  'learn/data-structures -> brand',
  'learn/data-structures -> learn/memory-room', // Shared room art and problem cues.
  'learn/hub -> learn/premium',
  'learn/hub -> learn/studio',
  'learn/hub -> routing',
  'learn/hub -> sync',
  'learn/hub -> workspace',
  'learn/interview-setup -> learn/dashboard',
  'learn/interview-setup -> onboarding', // Daily-minute chips from the first-run walk.
  'learn/map -> auth',
  'learn/map -> billing',
  'learn/map -> chrome',
  'learn/map -> learn/courses', // The Courses route renders the dashboard and course pages.
  'learn/map -> learn/data-structures',
  'learn/map -> learn/marks',
  // The course header carries the course discussion.
  'learn/map -> learn/orbit',
  'learn/map -> learn/premium',
  'learn/map -> learn/public-problems',
  'learn/map -> panels',
  'learn/map -> routing',
  'learn/map -> sync',
  'learn/memory-alphabet -> brand',
  'learn/memory-alphabet -> chrome',
  'learn/memory-language -> chrome',
  'learn/memory-language -> brand',
  'learn/memory-language -> routing',
  // Page tour: spreads a data-tour anchor on this screen (attribute only, no UI).
  'learn/memory-language -> learn/tour',
  'learn/memory-room -> chrome',
  'learn/memory-room -> brand',
  'learn/memory-room -> config',
  // Room character descriptions reuse the city's canonical cast summary.
  'learn/memory-room -> home',
  // Staff-only room controls (info, platform default, staff panel) mount in the room dialog.
  'learn/memory-room -> learn/operator',
  'learn/memory-room -> learn/premium',
  'learn/memory-room -> learn/studio',
  // The study plate shares the Scene Book's authored photo overlay.
  'learn/memory-room -> learn/scenes',
  // A locked room re-reads the wallet from the same token hook the spend uses.
  'learn/memory-room -> learn/tokens',
  'learn/memory-rooms -> billing',
  'learn/memory-rooms -> brand',
  'learn/memory-rooms -> chrome',
  // The house walk loads room override mirrors only when this page mounts.
  'learn/memory-rooms -> config',
  'learn/memory-rooms -> learn/memory-room',
  // The house console shows the staff room info button.
  'learn/memory-rooms -> learn/operator',
  'learn/memory-rooms -> learn/orbit',
  'learn/memory-rooms -> learn/premium',
  // House plates share the Scene Book's authored photo overlay.
  'learn/memory-rooms -> learn/scenes',
  'learn/memory-rooms -> learn/studio',
  // The house strip opens the shared scratch drawer.
  'learn/memory-rooms -> learn/scratch',
  'learn/memory-rooms -> learn/tokens',
  'learn/memory-rooms -> learn/tour', // Room visit advances the guided tour.
  // A room door opens the problem's replay dialog.
  'learn/memory-rooms -> panels',
  // The house page prefetches its own content chunk through the route loader.
  'learn/memory-rooms -> routing',
  'learn/memory-scenes -> learn/memory-room',
  'learn/memory-scenes -> brand',
  'learn/memory-scenes -> learn/studio',
  'learn/mind-maps -> chrome',
  'learn/mind-maps -> brand',
  'learn/mind-maps -> learn/memory-room', // Mind map links resolve room cues.
  // Page tour: spreads a data-tour anchor on this screen (attribute only, no UI).
  'learn/mind-maps -> learn/tour',
  'learn/mind-maps -> sync',
  'learn/mobile -> brand',
  'learn/mobile -> browse',
  'learn/mobile -> chrome',
  'learn/mobile -> dojo',
  'learn/mobile -> learn/data-structures',
  'learn/mobile -> learn/marks',
  // Save/Tags masthead chips share the Comments orb-tool plate + CSS.
  'learn/marks -> learn/orbit',
  'learn/mobile -> learn/plans',
  'learn/mobile -> learn/premium',
  'learn/mobile -> learn/problems',
  'learn/mobile -> learn/scenes',
  'learn/mobile -> learn/studio',
  'learn/notes -> learn/problems',
  // The problem staff panel lists every room, published or not, to publish and pin them.
  'learn/operator -> learn/memory-room',
  'learn/pattern-verse -> chrome',
  'learn/pattern-verse -> brand',
  // Orbit (reactions + comments) uses the character face on every electron (profile).
  'learn/orbit -> profile',
  // The discussion card and the room bar draw the same vote chips as scenes.
  'learn/orbit -> reactions',
  'learn/plans -> auth',
  'learn/plans -> billing',
  // The plan header carries the shared Add to board button.
  'learn/plans -> chrome',
  'learn/plans -> interview',
  'learn/plans -> learn/orbit',
  'learn/plans -> learn/premium',
  'learn/plans -> learn/problems',
  'learn/plans -> learn/scratch',
  'learn/plans -> learn/studio',
  'learn/plans -> learn/tokens',
  // Page tour: spreads a data-tour anchor on this screen (attribute only, no UI).
  'learn/plans -> learn/tour',
  'learn/premium -> auth',
  'learn/premium -> chrome', // A plan-walled route keeps its tab title.
  'learn/premium -> billing',
  'learn/premium -> config',
  'learn/premium -> learn/tokens',
  'learn/premium -> panels',
  // The verified badge starts the public verification mirror on first mount.
  'learn/problems -> config',
  'learn/public-problems -> billing',
  'learn/public-problems -> chrome',
  // The public gallery drops Memory Language links when that flag is off.
  'learn/public-problems -> config',
  // The public problem page carries the share control (Phase 5 growth loop).
  'learn/public-problems -> learn/share',
  'learn/public-problems -> learn/problems',
  // The public problem page opens the shared scratch drawer.
  'learn/public-problems -> learn/scratch',
  'learn/public-problems -> routing',
  // Scene recall checks billing before it offers a paid room.
  'learn/scenes -> billing',
  'learn/scenes -> book', // Scene Book uses the shared page frame.
  'learn/scenes -> brand',
  'learn/scenes -> chrome',
  'learn/scenes -> learn/memory-room', // Scene cards reuse room art.
  'learn/scenes -> learn/premium',
  'learn/scenes -> learn/tokens',
  'learn/scenes -> routing',
  'learn/scenes -> learn/share',
  // Similar problems reuses the room walk, lock chip, and orbit trigger styling.
  'learn/similar -> billing',
  'learn/similar -> learn/memory-room',
  'learn/similar -> learn/memory-rooms',
  'learn/similar -> learn/mobile',
  'learn/similar -> learn/orbit',
  'learn/similar -> learn/premium',
  // Similar approach comparison renders constraint chips with ProblemBoundChip.
  'learn/similar -> panels',
  'learn/similar -> sync',
  'learn/scratch -> auth',
  'learn/scratch -> article-studio',
  'learn/scratch -> chrome',
  // A whiteboard scratch draws on the interview board's native surface.
  'learn/scratch -> interview',
  'learn/scratch -> learn/marks',
  // My rooms lists only paintings the problem plate still publishes.
  'learn/scratch -> learn/memory-room',
  'learn/scratch -> learn/notes',
  // A locked catalog item blocks the scratch run the same way the studio does.
  'learn/scratch -> learn/premium',
  // Scratch runs lesson snippets through the shared lesson run session.
  'learn/scratch -> learn/studio',
  // A code scratch shows the same case console as the Run page.
  'learn/scratch -> panels',
  'learn/scratch -> routing', // The pad's chunk placeholder is the route skeleton.
  // Page tour: spreads a data-tour anchor on this screen (attribute only, no UI).
  'learn/scratch -> learn/tour',
  'learn/studio -> auth',
  'learn/studio -> billing',
  'learn/studio -> book', // Lesson and notebook pages use the book shell.
  'learn/studio -> brand',
  'learn/studio -> browse',
  'learn/studio -> canvas',
  'learn/studio -> chrome',
  'learn/studio -> collab',
  'learn/studio -> config',
  'learn/studio -> dojo',
  'learn/studio -> extensions', // Masthead action slots render extension views in ExtensionFrame.
  'learn/studio -> interview',
  'learn/studio -> learn/ai',
  'learn/studio -> learn/hub',
  'learn/studio -> learn/marks',
  'learn/studio -> learn/memory-room',
  'learn/studio -> learn/memory-scenes',
  // The notebook problem masthead mounts the staff controls on the provenance row.
  'learn/studio -> learn/operator',
  'learn/studio -> learn/orbit',
  'learn/studio -> learn/plans',
  'learn/studio -> learn/premium',
  'learn/studio -> learn/problems',
  'learn/studio -> learn/scenes',
  // Notebook problem pages open the shared scratch drawer.
  'learn/studio -> learn/scratch',
  // The problem page opens the similar-problems dialog.
  'learn/studio -> learn/similar',
  'learn/studio -> learn/tokens',
  'learn/studio -> panels',
  'learn/studio -> sync',
  'learn/studio -> routing', // Lesson loading paints the route loader's lesson skeleton.
  'learn/studio -> workspace', // The problem bar renders the workspace animation variant control.
  // Page tour: spreads a data-tour anchor on this screen (attribute only, no UI).
  'learn/studio -> learn/tour',
  'learn/submissions -> panels',
  'learn/tech -> chrome',
  'learn/tech -> routing',
  // Page tour: spreads a data-tour anchor on this screen (attribute only, no UI).
  'learn/tech -> learn/tour',
  // Token balance copy reads the plan so an outage does not look like an empty wallet.
  'learn/tokens -> billing',
  'learn/tour -> learn/dashboard',
  'legal -> pages',
  'onboarding -> billing',
  'onboarding -> learn/dashboard',
  // The welcome dock rings the problem page tour's anchors and stands its tour down.
  'onboarding -> learn/tour',
  'pages -> chrome',
  'pages -> routing',
  'panels -> auth',
  'panels -> billing',
  'panels -> board', // Panel bodies read their board node context.
  'panels -> book', // Problem panels use the book masthead.
  'panels -> canvas',
  'panels -> collab',
  'panels -> config',
  'panels -> design',
  'panels -> dojo',
  'panels -> extensions', // Extension panel bodies render inside an ExtensionFrame.
  'panels -> interview',
  'panels -> learn/ai',
  'panels -> learn/map',
  'panels -> learn/marks',
  'panels -> learn/memory-room',
  'panels -> learn/memory-scenes',
  'panels -> learn/mind-maps',
  'panels -> learn/mobile',
  // Problem headers mount the staff controls.
  'panels -> learn/operator',
  'panels -> learn/plans',
  'panels -> learn/premium',
  'panels -> learn/problems',
  'panels -> learn/review', // Review state drives the panel recall affordance.
  'panels -> learn/scenes',
  // Problem chrome opens the shared scratch drawer.
  'panels -> learn/scratch',
  // The book masthead opens the similar-problems dialog.
  'panels -> learn/similar',
  'panels -> learn/studio',
  'panels -> learn/submissions',
  'panels -> learn/tokens',
  // The book masthead (panels) hosts the orbit trigger beside the tag tool.
  'panels -> learn/orbit',
  // Problem surfaces vote with the shared reaction bar.
  'panels -> reactions',
  // The replay dialog records its frames with the workspace runtime.
  'panels -> sync',
  'panels -> workspace',
  // Page tour: spreads a data-tour anchor on this screen (attribute only, no UI).
  'panels -> learn/tour',
  'profile -> auth',
  'profile -> billing',
  'profile -> calendly',
  'profile -> chrome',
  'profile -> config',
  'profile -> feedback',
  'profile -> home',
  'profile -> interview',
  'profile -> learn/dashboard',
  'profile -> learn/plans',
  'profile -> learn/premium',
  'profile -> settings',
  // The referral card shares the learner's own code.
  'profile -> learn/share',
  'profile -> routing', // The profile loader is the route skeleton, not a spinner card.
  // Page tour: spreads a data-tour anchor on this screen (attribute only, no UI).
  'profile -> learn/tour',
  'realtime -> auth', // Collaboration joins use the current account.
  'routing -> auth',
  'routing -> article-studio',
  'routing -> billing',
  'routing -> calendly',
  'routing -> chrome',
  'routing -> content',
  'routing -> credentials',
  'routing -> dojo',
  'routing -> experiments',
  'routing -> extensions', // `/ext/...` pages are served by the extension page route.
  'routing -> home',
  'routing -> interview',
  'routing -> learn/analytics',
  'routing -> learn/certifications',
  'routing -> learn/dashboard',
  'routing -> learn/map',
  'routing -> learn/memory-alphabet',
  'routing -> learn/memory-language',
  'routing -> learn/memory-rooms',
  'routing -> learn/mind-maps',
  'routing -> learn/mobile',
  'routing -> learn/pattern-verse',
  'routing -> learn/plans',
  'routing -> learn/premium', // Plan-gated routes wrap their page in the lazy FeaturePlanGate.
  'routing -> learn/public-problems',
  'routing -> learn/scenes',
  'routing -> learn/scratch',
  'routing -> learn/studio', // A cold studio deep link warms its problem book at boot (dynamic import).
  'routing -> learn/tech',
  'routing -> help',
  'routing -> legal',
  'routing -> onboarding',
  'routing -> pages',
  'routing -> profile',
  'routing -> rooms-studio',
  'routing -> search',
  'routing -> workspace',
  // The route registry lazily loads these standalone page slices.
  'routing -> atlas',
  'routing -> company',
  'routing -> editorial',
  'routing -> embed',
  'routing -> integrations',
  'routing -> marketing',
  'routing -> showcase',
  'routing -> tools',
  'search -> billing', // Search results apply catalog access rules.
  'search -> chrome',
  'search -> extensions', // Global Search mounts extension commands and search providers.
  'search -> learn/marks',
  'search -> learn/premium',
  'search -> learn/problems',
  'search -> panels',
  'search -> routing',
  'search -> workspace',
  'settings -> auth',
  // Export storage is shown only where Jobs is open (the `jobs` flag).
  'settings -> config',
  // Integration settings follow the coach preview access gate.
  'settings -> extensions', // Settings tabs from extensions render inside an ExtensionFrame.
  'settings -> learn/ai',
  // Settings sections reuse the Profile section chrome (CardHeader, IconChip).
  'settings -> profile',
  'sync -> auth',
  'sync -> interview',
  'sync -> learn/memory-language',
  'sync -> learn/memory-room',
  'sync -> learn/plans',
  'sync -> learn/premium',
  // The Blindspot tool uses the landing CTA component for its navigation link.
  'tools -> home',
  'vim -> dojo',
  'workspace -> canvas',
  'workspace -> collab',
  'workspace -> interview',
  'workspace -> learn/plans',
  'workspace -> learn/premium',
  'workspace -> learn/studio',
  'workspace -> panels',
  'workspace -> routing', // The workspace loader is the route skeleton, not a spinner card.
  'workspace -> search',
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
  // The Jobs module (`/jobs`: board, hub, résumé studio, employer workspace).
  jobs: {
    root: 'surfaces/career/jobs',
    alias: '@jobs',
    label: 'the Jobs module',
    hint: 'see canOpenJobs in src/lib/adminAccess.ts and src/lib/navigation/jobsRoute.ts',
    universal: ['styles'],
    layerAllow: {
      'jobsPaths.ts': [],
      design: [],
      lib: ['jobsPaths.ts', 'design'],
      store: ['jobsPaths.ts', 'design', 'lib'],
      platform: ['jobsPaths.ts', 'design', 'lib', 'store'],
      hooks: ['jobsPaths.ts', 'design', 'lib', 'store', 'platform'],
      components: ['jobsPaths.ts', 'design', 'lib', 'store', 'platform', 'hooks'],
      shell: ['jobsPaths.ts', 'design', 'lib', 'store', 'platform', 'hooks', 'components'],
      'JobsApp.tsx': [
        'jobsPaths.ts',
        'design',
        'lib',
        'store',
        'platform',
        'hooks',
        'components',
        'shell',
      ],
    },
    // Guest-to-cloud sign-in migrator.
    compositionRoots: ['store/guestPersistence/migrateGuestData.ts'],
    pureSubLayers: { design: ['shell', 'store'] },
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
