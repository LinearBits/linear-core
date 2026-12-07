import { describe, expect, it } from 'vitest';
import {
  adminEmailAllowedForProfile,
  canAccessResource,
  hasStaffEntitlements,
  isAdminTier,
  isPlatformOwner,
  profileCanPerformAdminAction,
  resolveAdminRole,
} from './permissions';

describe('permissions', () => {
  it('resolves admin_role and falls back to is_admin', () => {
    expect(resolveAdminRole({ admin_role: 'editor' } as never)).toBe('editor');
    expect(resolveAdminRole({ is_admin: true } as never)).toBe('admin');
    expect(resolveAdminRole({ admin_role: 'owner', email: 'other@example.com' })).toBe('admin');
    expect(resolveAdminRole({ admin_role: 'owner' })).toBe('admin');
    expect(resolveAdminRole({ admin_role: 'owner', email: 'admin@linearbits.com' })).toBe('owner');
    expect(
      resolveAdminRole({ admin_role: 'owner', email: 'ahmed.amer.samir@linearbits.com' }),
    ).toBe('owner');
    expect(resolveAdminRole(null)).toBeNull();
  });

  it('uses the authenticated profile domain for fork owners', () => {
    const profile = {
      admin_role: 'owner',
      email: 'owner@fork.example',
      admin_email_domain: 'fork.example',
    };
    expect(isPlatformOwner(profile)).toBe(true);
    expect(isPlatformOwner({ ...profile, email: 'owner@child.fork.example' })).toBe(false);
    expect(isPlatformOwner({ ...profile, admin_email_domain: '' })).toBe(false);
    expect(adminEmailAllowedForProfile(profile)).toBe(true);
    expect(adminEmailAllowedForProfile({ ...profile, email: 'admin@linearbits.com' })).toBe(false);
    expect(adminEmailAllowedForProfile({ ...profile, admin_email_domain: '' })).toBe(false);
    expect(adminEmailAllowedForProfile({ email: 'admin@linearbits.com' })).toBe(true);
    expect(adminEmailAllowedForProfile({ email: 'admin@example.com' })).toBe(false);
  });

  it('limits support and editor nav modules', () => {
    expect(canAccessResource('support', 'users', 'list')).toBe(true);
    expect(canAccessResource('support', 'content', 'list')).toBe(false);
    expect(canAccessResource('editor', 'pages', 'edit')).toBe(true);
    expect(canAccessResource('editor', 'billing', 'list')).toBe(false);
  });

  it('keeps billing resources platform-admin only', () => {
    for (const action of ['list', 'show', 'create', 'edit', 'delete'] as const) {
      expect(canAccessResource('owner', 'billing', action)).toBe(true);
      expect(canAccessResource('admin', 'billing', action)).toBe(false);
      expect(canAccessResource('support', 'billing', action)).toBe(false);
    }
  });

  it('keeps news administration exclusive to full admins', () => {
    expect(canAccessResource('admin', 'news', 'list')).toBe(true);
    expect(canAccessResource('admin', 'news', 'delete')).toBe(true);
    expect(canAccessResource('support', 'news', 'list')).toBe(false);
    expect(canAccessResource('editor', 'news', 'edit')).toBe(false);
  });

  it('keeps view-only admins out of mutations and scopes each module grant', () => {
    const viewer = { admin_role: 'admin', admin_modules: { content: 'view' } };
    expect(profileCanPerformAdminAction(viewer, 'content', 'list')).toBe(true);
    expect(profileCanPerformAdminAction(viewer, 'content', 'edit')).toBe(false);
    expect(profileCanPerformAdminAction(viewer, 'content', 'delete')).toBe(false);
    expect(profileCanPerformAdminAction(viewer, 'billing', 'list')).toBe(false);

    const manager = { admin_role: 'admin', admin_modules: { content: 'manage', config: 'manage' } };
    expect(profileCanPerformAdminAction(manager, 'content', 'delete')).toBe(true);
    expect(profileCanPerformAdminAction(manager, 'billing-catalog', 'list')).toBe(false);
  });

  it('gates Community on its own grant and keeps legacy roles on the feedback resource', () => {
    const viewer = { admin_role: 'admin', admin_modules: { community: 'view' } };
    expect(profileCanPerformAdminAction(viewer, 'community', 'list')).toBe(true);
    expect(profileCanPerformAdminAction(viewer, 'community', 'delete')).toBe(false);
    const manager = { admin_role: 'admin', admin_modules: { community: 'manage' } };
    expect(profileCanPerformAdminAction(manager, 'community', 'delete')).toBe(true);
    expect(profileCanPerformAdminAction(manager, 'feedback', 'list')).toBe(false);
    // Support triages feedback; the same resource row lets it read comments
    // and moderate them, but never a create.
    expect(profileCanPerformAdminAction({ admin_role: 'support' }, 'community', 'list')).toBe(true);
    expect(profileCanPerformAdminAction({ admin_role: 'support' }, 'community', 'delete')).toBe(
      false,
    );
    expect(profileCanPerformAdminAction({ admin_role: 'editor' }, 'community', 'list')).toBe(false);
  });

  it('preserves support and editor action limits within their modules', () => {
    expect(profileCanPerformAdminAction({ admin_role: 'support' }, 'users', 'edit')).toBe(true);
    expect(profileCanPerformAdminAction({ admin_role: 'support' }, 'users', 'delete')).toBe(false);
    expect(profileCanPerformAdminAction({ admin_role: 'editor' }, 'pages', 'create')).toBe(true);
    expect(profileCanPerformAdminAction({ admin_role: 'editor' }, 'pages', 'delete')).toBe(false);
  });

  it('makes the owner and every admin Pro by default, never a legacy role', () => {
    const owner = { admin_role: 'owner', email: 'admin@linearbits.com' };
    const admin = { admin_role: 'admin', admin_modules: {} };
    for (const profile of [owner, admin]) {
      expect(isAdminTier(profile)).toBe(true);
      expect(hasStaffEntitlements(profile)).toBe(true);
    }
    expect(hasStaffEntitlements({ is_admin: true })).toBe(true);
    for (const role of ['support', 'editor']) {
      expect(isAdminTier({ admin_role: role })).toBe(false);
      expect(hasStaffEntitlements({ admin_role: role })).toBe(false);
    }
    expect(hasStaffEntitlements({})).toBe(false);
    expect(hasStaffEntitlements(null)).toBe(false);
  });
});
