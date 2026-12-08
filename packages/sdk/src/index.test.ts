import { describe, expect, it } from 'vitest';
import { BookOpen } from 'lucide-react';
import {
  areBackendCodesEnabled,
  canAccessPermission,
  defineEntitySurface,
  defineModule,
  ERP_SUITES,
  hueForCategory,
  initialsOf,
  isPersonalReady,
  LINEARBITS_SDK_VERSION,
  moduleBackendCodes,
  moduleNeedsWorkspace,
  moduleScope,
  normalizeErpSuiteId,
  parseErpSuitesProfile,
  PLATFORM_CATEGORIES,
  RBAC_ACTION_ALIASES,
  RBAC_RESOURCE_ALIASES,
  registerRbacAliases,
  validateModule,
} from './index';
import { assertValidModule, createTestPlatformHost } from './testing';

describe('@linearbits/sdk unified module contract', () => {
  it('exposes SDK v2 with all canonical platform categories and suites', () => {
    expect(LINEARBITS_SDK_VERSION).toBe(2);
    expect(PLATFORM_CATEGORIES).toContain('Learning');
    expect(PLATFORM_CATEGORIES).toContain('Career');
    expect(PLATFORM_CATEGORIES).toContain('Finance');
    expect(ERP_SUITES).toContain('kernel');
    expect(normalizeErpSuiteId('crmops')).toBe('crm-ops');
    expect(parseErpSuitesProfile('commerce,supply')).toEqual(new Set(['kernel', 'commerce', 'supply']));
  });

  it('validates unified modules with pages, entities, or contributions', () => {
    const mod = defineModule({
      id: 'study-notes',
      title: 'Study Notes',
      description: 'Personal notes integrated into the unified shell.',
      icon: BookOpen,
      category: 'Learning',
      scope: 'personal',
      pages: [
        {
          path: '',
          title: 'Notes',
          load: async () => ({ default: () => null }),
        },
      ],
    });
    assertValidModule(mod);
    expect(moduleScope(mod)).toBe('personal');
    expect(isPersonalReady(mod)).toBe(true);
    expect(moduleBackendCodes(mod)).toEqual([]);
    expect(moduleNeedsWorkspace(mod)).toBe(false);
    expect(hueForCategory(mod.category)).toBe('cyan');
    expect(initialsOf('Nile Coffee Co')).toBe('NC');
    expect(initialsOf('🍕 Pizza Co')).toBe('🍕P');
    expect(initialsOf('𝓐lice')).toBe('𝓐L');
  });

  it('defaults workspace ERP modules with entities to workspace scope and [id] backend code', () => {
    const mod = defineModule({
      id: 'tips',
      suite: 'people',
      title: 'Tips',
      description: 'Cashier tips',
      icon: BookOpen,
      category: 'Sales',
      entities: [
        defineEntitySurface({
          id: 'entries',
          entity: 'TipEntry',
          title: 'Tip entries',
          noun: 'Tip entry',
          resource: 'tip_entries',
          fields: [{ key: 'amount', label: 'Amount', type: 'money' }],
        }),
      ],
    });
    expect(moduleScope(mod)).toBe('workspace');
    expect(isPersonalReady(mod)).toBe(false);
    expect(moduleBackendCodes(mod)).toEqual(['tips']);
    expect(moduleNeedsWorkspace(mod)).toBe(true);
    expect(areBackendCodesEnabled(['tips'], new Set(['tips']))).toBe(true);
    expect(areBackendCodesEnabled(['tips'], new Set(['sales']))).toBe(false);
  });

  it('rejects invalid module manifests with descriptive errors', () => {
    const bad = validateModule({
      id: 'Bad_ID',
      title: '',
      description: 'broken',
      icon: BookOpen,
      category: 'Learning',
      pages: [{ path: '', title: 'Missing target' }],
    });
    expect(bad.ok).toBe(false);
    expect(bad.errors.length).toBeGreaterThanOrEqual(3);
  });

  it('evaluates RBAC permissions using registered resource and action aliases', () => {
    registerRbacAliases({
      resources: { tip_entries: 'tipentries', invoices: 'invoice' },
    });
    expect(RBAC_RESOURCE_ALIASES['tip_entries']).toBe('tipentries');
    expect(RBAC_ACTION_ALIASES['update']).toBe('edit');
    const perms = { tipentries: { view: true, edit: true }, invoice: { view: true, edit: false } };
    expect(canAccessPermission(perms, 'tip_entries:view')).toBe(true);
    expect(canAccessPermission(perms, 'tip_entries:update')).toBe(true);
    expect(canAccessPermission(perms, 'invoices:update')).toBe(false);
    expect(canAccessPermission(perms, 'invoices:read')).toBe(true);
  });

  it('provides an in-memory PlatformHost covering entities, functions, events, and state', async () => {
    const harness = createTestPlatformHost({
      moduleId: 'notes',
      permissions: ['tip_entries:view', 'tip_entries:update'],
      activeModules: ['tips'],
      entities: {
        TipEntry: [{ id: 't1', amount: 1200 }],
      },
      functions: {
        payoutTips: ({ batch }) => ({ ok: true, batch }),
      },
      initialState: { filter: 'open' },
    });

    expect(harness.host.can('tip_entries:edit')).toBe(true);
    expect(harness.host.can('invoices:delete')).toBe(false);
    expect(harness.host.isModuleActive('tips')).toBe(true);

    const api = harness.host.entityApi('TipEntry');
    const created = await api.create({ amount: 500 });
    expect((await api.list()).total).toBe(2);
    expect(created.id).toBeTruthy();

    const res = await harness.host.callFunction<{ ok: boolean }>('payoutTips', { batch: 'b1' });
    expect(res.ok).toBe(true);
    expect(harness.calls).toHaveLength(1);

    expect(harness.host.state.getLocal('filter', 'all')).toBe('open');
    await harness.host.state.writeCloud('filter', 'closed');
    expect(await harness.host.state.readCloud('filter')).toBe('closed');

    const seen: string[] = [];
    const off = harness.host.on('problem.solved', ({ problemId }) => seen.push(problemId));
    harness.emit('problem.solved', { problemId: 'two-sum' });
    off();
    harness.emit('problem.solved', { problemId: 'three-sum' });
    expect(seen).toEqual(['two-sum']);
  });

  it('serves stubbed course study kits and the Tech Encyclopedia through host.courseStudy', async () => {
    const glossary = [
      {
        id: 'slice',
        term: 'SLICE',
        summary: 'A view of an array.',
        examples: [],
        lessonId: 'go-slices',
        lessonTitle: 'Slices',
        topicId: 'slices',
        topicTitle: 'Slices',
      },
    ];
    const entry = { id: 'go', name: 'Go', aliases: ['golang'], path: '/learn/tech/go' };
    const { host } = createTestPlatformHost({
      studyKits: [{ id: 'golang-tiny', title: 'Go (Micro)', glossary }],
      encyclopediaEntries: [entry],
    });

    expect(host.courseStudy.kits).toEqual([
      {
        id: 'golang-tiny',
        title: 'Go (Micro)',
        packageName: '@test/course-golang-tiny',
        path: '/learn/map/golang-tiny',
      },
    ]);
    expect(await host.courseStudy.load('golang-tiny', 'glossary')).toBe(glossary);
    await expect(host.courseStudy.load('golang-tiny', 'toolkit')).rejects.toThrow(
      'no toolkit stub',
    );
    await expect(host.courseStudy.load('design', 'glossary')).rejects.toThrow('not installed');
    expect(await host.courseStudy.loadEncyclopediaEntries()).toEqual([entry]);
    expect(await host.courseStudy.loadEncyclopediaDeck()).toEqual([]);
    expect(host.courseStudy.itemPath('two-sum')).toBe('/learn/studio?item=two-sum');
  });
});
