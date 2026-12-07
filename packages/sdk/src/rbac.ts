const resourceAliases: Record<string, string> = {};

const actionAliases: Record<string, string> = {
  read: 'view',
  list: 'view',
  get: 'view',
  update: 'edit',
  write: 'edit',
  modify: 'edit',
  remove: 'delete',
  destroy: 'delete',
};

/** Registered resource aliases (extended at boot by domain suites such as ERP). */
export const RBAC_RESOURCE_ALIASES: Readonly<Record<string, string>> = resourceAliases;

/** Registered action aliases (extended at boot by domain suites such as ERP). */
export const RBAC_ACTION_ALIASES: Readonly<Record<string, string>> = actionAliases;

/**
 * Register domain-specific RBAC resource and action aliases without coupling
 * the open-source SDK to proprietary suite schemas.
 */
export function registerRbacAliases(aliases: {
  resources?: Readonly<Record<string, string>>;
  actions?: Readonly<Record<string, string>>;
}): void {
  if (aliases.resources) {
    for (const [key, value] of Object.entries(aliases.resources)) {
      resourceAliases[key.trim().toLowerCase()] = value.trim().toLowerCase();
    }
  }
  if (aliases.actions) {
    for (const [key, value] of Object.entries(aliases.actions)) {
      actionAliases[key.trim().toLowerCase()] = value.trim().toLowerCase();
    }
  }
}

/**
 * Effective permissions map returned by `/api/v1/bootstrap/context`:
 * `{ tipentries: { view: true, edit: false } }`.
 */
export type PermissionMap = Readonly<Record<string, Readonly<Record<string, boolean>>>>;

const WILDCARD = '*';

function rowGrants(row: Readonly<Record<string, boolean>>, action: string): boolean | undefined {
  if (row[action] === false) return false;
  if (row[action] === true || row['admin'] === true || row[WILDCARD] === true) return true;
  return undefined;
}

/**
 * Evaluates a `resource:action` permission (or bare `resource` = `resource:view`)
 * against an effective permission map using the registered RBAC aliases.
 */
export function canAccessPermission(
  permissions: PermissionMap | null,
  permission: string | undefined,
): boolean {
  if (!permission) return true;
  if (!permissions) return false;
  const [rawResource = '', rawAction = 'view'] = permission.split(':');
  const literal = rawResource.trim().toLowerCase();
  const resource = RBAC_RESOURCE_ALIASES[literal] ?? literal;
  const compact = literal.replace(/_/g, '');
  const token = rawAction.trim().toLowerCase() || 'view';
  const action = RBAC_ACTION_ALIASES[token] ?? token;
  const row = permissions[literal] ?? permissions[resource] ?? permissions[compact];
  if (row) return rowGrants(row, action) === true;
  const star = permissions[WILDCARD];
  return star ? rowGrants(star, action) === true : false;
}
