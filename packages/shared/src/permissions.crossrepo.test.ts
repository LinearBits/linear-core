/**
 * Cross-repo contract: grantable admin module ids.
 *
 * The access grid is rendered from ADMIN_MODULE_CATALOG. Go unlocks those ticks
 * from AdminModuleIDs in the Learn API (`backend/internal/platform/profile/roles.go`). A module on one side only would
 * show a checkbox that grants nothing, or gate a route nobody can be given.
 *
 * Skips when the sibling checkout is absent (typical CI).
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ADMIN_MODULE_IDS } from './permissions';

const WORKSPACE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const ROLES_GO = join(
  WORKSPACE_ROOT,
  'linear-bits',
  'backend/internal/platform/profile/roles.go',
);

function goAdminModuleIDs(src: string): string[] {
  const constants = new Map<string, string>();
  for (const match of src.matchAll(/^\s+(Module\w+)\s+=\s+"([^"]+)"/gm)) {
    constants.set(match[1], match[2]);
  }
  const block = src.match(/var AdminModuleIDs = \[\]string\{([^}]+)\}/);
  if (!block) {
    throw new Error('AdminModuleIDs slice not found in roles.go');
  }
  return [...block[1].matchAll(/Module\w+/g)].map((match) => {
    const id = constants.get(match[0]);
    if (!id) {
      throw new Error(`${match[0]} is listed in AdminModuleIDs but has no string constant`);
    }
    return id;
  });
}

describe('admin module catalog and Go AdminModuleIDs', () => {
  it.skipIf(!existsSync(ROLES_GO))('match when the pad API checkout is next to this repo', () => {
    const goIds = goAdminModuleIDs(readFileSync(ROLES_GO, 'utf8'));
    expect([...goIds].sort()).toEqual([...ADMIN_MODULE_IDS].sort());
  });
});
