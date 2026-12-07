/**
 * The only fields any access predicate below reads.
 *
 * Declared structurally so the same helpers answer for every app's profile
 * shape — linear-learn keeps its own mirror of Profile, and a signature that
 * demanded the full type would have forced a cast at exactly the call sites
 * where an access question is being asked. The api-layer `Profile` satisfies
 * this structurally, so every existing caller is unaffected.
 */
export type AdminIdentity = {
  email?: string | null | undefined;
  is_admin?: boolean | undefined;
  admin_role?: string | undefined;
  admin_email_domain?: string | undefined;
  admin_modules?: Record<string, string> | undefined;
};

export type AdminPermission = {
  list?: boolean;
  show?: boolean;
  create?: boolean;
  edit?: boolean;
  delete?: boolean;
};

export type AdminAction = 'list' | 'show' | 'create' | 'edit' | 'delete';

export type AdminResource =
  'content' | 'news' | 'jobs' | 'users' | 'billing' | 'config' | 'pages' | 'data' | 'feedback';

/**
 * `owner` is the platform admin — the tier that grants and revokes admin access.
 * `admin` uses saved module grants. `support` and `editor` are legacy roles
 * with fixed scopes, but neither can reach financial modules.
 */
export type AdminRole = 'owner' | 'admin' | 'support' | 'editor';

const ADMIN_ROLES: readonly AdminRole[] = ['owner', 'admin', 'support', 'editor'];
const DEFAULT_ADMIN_EMAIL_DOMAINS: readonly string[] = ['linearbits.com'];

export function isAdminRole(value: unknown): value is AdminRole {
  return typeof value === 'string' && (ADMIN_ROLES as readonly string[]).includes(value);
}

export function resolveAdminRole(profile: AdminIdentity | null): AdminRole | null {
  if (!profile) return null;
  const role = profile.admin_role?.trim();
  const email = profile.email?.trim();
  const domains =
    profile.admin_email_domain === undefined
      ? DEFAULT_ADMIN_EMAIL_DOMAINS
      : normalizeAdminEmailDomains([profile.admin_email_domain]);
  if (role === 'owner' && !adminEmailAllowed(email, domains)) {
    return 'admin';
  }
  if (isAdminRole(role)) return role;
  // A bare legacy flag cannot establish the unique platform owner. The API
  // assigns the owner an explicit role; unexpected bare flags stay scoped.
  if (profile.is_admin) return 'admin';
  return null;
}

export function isPlatformOwner(profile: AdminIdentity | null): boolean {
  return resolveAdminRole(profile) === 'owner';
}

/**
 * The platform owner or an admin. Legacy `support` and `editor` reach the
 * console, never this tier. Mirrors `Profile.IsAdminTier` in
 * backend/internal/platform/profile/roles.go.
 */
export function isAdminTier(profile: AdminIdentity | null | undefined): boolean {
  const role = resolveAdminRole(profile ?? null);
  return role === 'owner' || role === 'admin';
}

/**
 * Every paid feature comes with the account: the owner and every admin are Pro
 * by default, whatever their plan. Mirrors `Profile.HasStaffEntitlements`, which
 * the API's entitlement checks ask, so a client gate never locks what the API
 * would serve.
 */
export function hasStaffEntitlements(profile: AdminIdentity | null | undefined): boolean {
  return profile?.is_admin === true || isAdminTier(profile);
}

/* ------------------------------------------------------------------ *
 * Module grants
 * ------------------------------------------------------------------ */

/**
 * One id per console module, not per database resource. The old `AdminResource`
 * axis collapsed Database, Config, Flags and Templates into one `config`/`data`
 * bucket, so "let them edit flags but never open the table browser" was not
 * expressible — which is the whole point of the grid.
 */
export type AdminModuleId =
  | 'content'
  | 'pages'
  | 'interview'
  | 'feedback'
  | 'users'
  | 'billing'
  | 'billing-catalog'
  | 'database'
  | 'config'
  | 'flags'
  | 'templates'
  | 'community'
  | 'analytics'
  | 'erp-platform';

/** `manage` implies `view`; storing one level per module makes the invalid
 * "can edit but cannot see" state unrepresentable rather than merely unused. */
export type AdminGrantLevel = 'view' | 'manage';

export type AdminModuleGrants = Partial<Record<AdminModuleId, AdminGrantLevel>>;

export type AdminModuleDescriptor = {
  id: AdminModuleId;
  label: string;
  /** What a `view` grant exposes, in the operator's words — shown in the grid. */
  viewHint: string;
  /** What a `manage` grant additionally allows. */
  manageHint: string;
  /**
   * Reaches customer records, money, or raw tables. Not blocked — an owner can
   * still grant it — but the grid marks it so nobody hands it over by reflex.
   */
  restricted?: boolean;
  /** Financial modules are reserved for the platform owner. */
  ownerOnly?: boolean;
  resource: AdminResource;
};

export const ADMIN_MODULE_CATALOG: readonly AdminModuleDescriptor[] = [
  {
    id: 'content',
    label: 'Content Studio',
    viewHint: 'Browse courses, topics, problems, scenes',
    manageHint: 'Author, edit, publish, and delete catalog content',
    resource: 'content',
  },
  {
    id: 'pages',
    label: 'Pages & Docs',
    viewHint: 'Read help docs and marketing pages',
    manageHint: 'Edit and publish page content',
    resource: 'pages',
  },
  {
    id: 'interview',
    label: 'Interview Ops',
    viewHint: 'Inspect interview sessions and rooms',
    manageHint: 'Intervene in sessions and edit session records',
    resource: 'data',
  },
  {
    id: 'feedback',
    label: 'Feedback Inbox',
    viewHint: 'Read submitted feedback, including reporter contact details',
    manageHint: 'Triage, respond to, and delete feedback',
    restricted: true,
    resource: 'feedback',
  },
  {
    id: 'users',
    label: 'Users',
    viewHint: 'Search accounts and open user records',
    manageHint: 'Rename, suspend, and run account operations',
    restricted: true,
    resource: 'users',
  },
  {
    id: 'billing',
    label: 'Subscriptions & Revenue',
    viewHint: 'See plans, revenue metrics, and a user’s subscription',
    manageHint: 'Refund, cancel, comp, and override billing state',
    restricted: true,
    ownerOnly: true,
    resource: 'billing',
  },
  {
    id: 'billing-catalog',
    label: 'Plans & Pricing Catalog',
    viewHint: 'Read the plan and credit-pack catalog',
    manageHint: 'Change prices, plans, and credit packs',
    restricted: true,
    ownerOnly: true,
    resource: 'config',
  },
  {
    id: 'database',
    label: 'Database Explorer',
    viewHint: 'Browse raw tables and rows across the platform',
    manageHint: 'Insert, edit, and delete rows directly',
    restricted: true,
    ownerOnly: true,
    resource: 'data',
  },
  {
    id: 'config',
    label: 'Site Config',
    viewHint: 'Read site layout and configuration keys',
    manageHint: 'Change site-wide configuration',
    resource: 'config',
  },
  {
    id: 'flags',
    label: 'Feature Flags',
    viewHint: 'See which flags are on',
    manageHint: 'Turn features on and off in production',
    resource: 'config',
  },
  {
    id: 'templates',
    label: 'Email Templates',
    viewHint: 'Preview transactional mail templates',
    manageHint: 'Edit template copy and metadata',
    resource: 'config',
  },
  {
    id: 'community',
    label: 'Community',
    viewHint: 'Read learner comments and reaction totals',
    manageHint: 'Remove and restore comments',
    restricted: true,
    resource: 'feedback',
  },
  {
    id: 'analytics',
    label: 'Product Analytics',
    viewHint: 'Read aggregate engagement, learning, and feedback trends',
    manageHint: 'Manage feedback digest delivery',
    restricted: true,
    resource: 'data',
  },
  {
    id: 'erp-platform',
    label: 'ERP Platform Console',
    viewHint: 'View ERP tenants, metrics, and health',
    manageHint: 'Manage ERP tenants and platform ops',
    restricted: true,
    resource: 'config',
  },
];

const MODULE_BY_ID = new Map<AdminModuleId, AdminModuleDescriptor>(
  ADMIN_MODULE_CATALOG.map((m) => [m.id, m]),
);

export const ADMIN_MODULE_IDS: readonly AdminModuleId[] = ADMIN_MODULE_CATALOG.map((m) => m.id);

export function isAdminModuleId(value: unknown): value is AdminModuleId {
  return typeof value === 'string' && MODULE_BY_ID.has(value as AdminModuleId);
}

export function adminModuleDescriptor(id: AdminModuleId): AdminModuleDescriptor | undefined {
  return MODULE_BY_ID.get(id);
}

/**
 * Drops unknown module ids and unknown levels instead of trusting the wire.
 * A grant blob round-trips through Postgres JSONB and an admin-authored form,
 * so "whatever the server sent" is not a safe basis for an access decision.
 */
export function normalizeAdminModuleGrants(input: unknown): AdminModuleGrants {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const out: AdminModuleGrants = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!isAdminModuleId(key)) continue;
    if (value === 'view' || value === 'manage') out[key] = value;
  }
  return out;
}

export function adminModuleGrantsOf(profile: AdminIdentity | null): AdminModuleGrants {
  return normalizeAdminModuleGrants(profile?.admin_modules);
}

/**
 * The single access question the console and the Go handlers both ask.
 *
 * `owner` short-circuits: the tier that hands out grants cannot be locked out
 * by them, and a grid that could revoke its own author would be a foot-gun with
 * no recovery path short of a SQL console.
 */
export function canAccessModule(
  role: AdminRole | null,
  grants: AdminModuleGrants,
  moduleId: AdminModuleId,
  level: AdminGrantLevel = 'view',
): boolean {
  if (!role) return false;
  if (role === 'owner') return true;
  if (MODULE_BY_ID.get(moduleId)?.ownerOnly) return false;
  if (role === 'admin') {
    const granted = grants[moduleId];
    if (!granted) return false;
    return level === 'view' ? true : granted === 'manage';
  }
  // Legacy roles never consulted the grid and are not migrated into it, so
  // they answer from the fixed table below via their module's resource.
  const descriptor = MODULE_BY_ID.get(moduleId);
  if (!descriptor) return false;
  return canAccessResource(role, descriptor.resource, level === 'view' ? 'list' : 'edit');
}

/** Convenience wrapper for the common "may this profile open X" question. */
export function profileCanAccessModule(
  profile: AdminIdentity | null,
  moduleId: AdminModuleId,
  level: AdminGrantLevel = 'view',
): boolean {
  return canAccessModule(resolveAdminRole(profile), adminModuleGrantsOf(profile), moduleId, level);
}

/** Check the module grant and the role's action limit together. */
export function profileCanPerformAdminAction(
  profile: AdminIdentity | null,
  moduleId: AdminModuleId,
  action: AdminAction = 'list',
): boolean {
  const descriptor = adminModuleDescriptor(moduleId);
  if (!descriptor) return false;
  const role = resolveAdminRole(profile);
  const level = action === 'list' || action === 'show' ? 'view' : 'manage';
  return (
    canAccessModule(role, adminModuleGrantsOf(profile), moduleId, level) &&
    canAccessResource(role, descriptor.resource, action)
  );
}

/* ------------------------------------------------------------------ *
 * Company-domain gate
 * ------------------------------------------------------------------ */

export function normalizeAdminEmailDomains(input: unknown): string[] {
  const raw = Array.isArray(input) ? input : typeof input === 'string' ? input.split(/[\s,]+/) : [];
  const seen = new Set<string>();
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const domain = entry.trim().toLowerCase().replace(/^@+/, '');
    // A bare label ("linearbits") would match nothing and read as configured,
    // so only host-shaped values survive.
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) continue;
    seen.add(domain);
  }
  return [...seen];
}

/**
 * Whether an address may hold an admin role at all. Subdomains do not inherit:
 * `linearbits.com` allows `you@linearbits.com` and not `you@mail.linearbits.com`,
 * because an allowed parent domain is a claim about one mail domain, not about
 * every host someone can stand up beneath it.
 *
 * An empty allow-list denies everything. Failing open here would turn a config
 * mistake into "any email can be made an admin".
 */
export function adminEmailAllowed(
  email: string | null | undefined,
  domains: readonly string[],
): boolean {
  if (!email || domains.length === 0) return false;
  const at = email.lastIndexOf('@');
  if (at <= 0 || at === email.length - 1) return false;
  const domain = email
    .slice(at + 1)
    .trim()
    .toLowerCase();
  return domains.some((allowed) => allowed === domain);
}

/**
 * Resolve the effective allowed admin email domains for a signed-in profile.
 * Uses `profile.admin_email_domain` when returned by `/api/auth/me` (including
 * an empty string, which intentionally disables owner/operator domain match)
 * and falls back to `DEFAULT_ADMIN_EMAIL_DOMAINS` only when the field is unset.
 */
export function adminEmailAllowedForProfile(
  profile: Pick<AdminIdentity, 'email' | 'admin_email_domain'> | null | undefined,
): boolean {
  if (!profile) return false;
  const domains =
    profile.admin_email_domain === undefined
      ? DEFAULT_ADMIN_EMAIL_DOMAINS
      : normalizeAdminEmailDomains([profile.admin_email_domain]);
  return adminEmailAllowed(profile.email, domains);
}

/* ------------------------------------------------------------------ *
 * Legacy resource table (support / editor only)
 * ------------------------------------------------------------------ */

export function canAccessResource(
  role: AdminRole | null,
  resource: AdminResource,
  action: AdminAction = 'list',
): boolean {
  if (!role) return false;
  return Boolean(ADMIN_PERMISSIONS[role]?.[resource]?.[action]);
}

const FULL: AdminPermission = { list: true, show: true, create: true, edit: true, delete: true };

const OWNER_PERMISSIONS: Partial<Record<AdminResource, AdminPermission>> = {
  content: FULL,
  news: FULL,
  jobs: FULL,
  users: FULL,
  billing: FULL,
  config: FULL,
  pages: FULL,
  data: FULL,
  feedback: { list: true, show: true, edit: true, delete: true },
};

export const ADMIN_PERMISSIONS: Record<
  AdminRole,
  Partial<Record<AdminResource, AdminPermission>>
> = {
  // The owner tier answers every resource question `yes`. Module-level reach is
  // decided by `canAccessModule`, which short-circuits before reaching here.
  owner: OWNER_PERMISSIONS,
  admin: { ...OWNER_PERMISSIONS, billing: {} },
  support: {
    users: { list: true, show: true, edit: true },
    // Support triages feedback but cannot destroy a reporter's record, matching
    // the Go handler's CanDeleteFeedback guard.
    feedback: { list: true, show: true, edit: true },
  },
  editor: {
    content: { list: true, show: true, create: true, edit: true },
    pages: { list: true, show: true, edit: true, create: true },
  },
};
