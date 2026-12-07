import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildForbiddenMap,
  checkLayerOrder,
  checkRelocatedModules,
  LAYER_ALLOW,
  LAYER_CYCLE_EXCEPTIONS,
  layerCycleGroups,
  RELOCATED_MODULES,
} from '../lib/layers.mjs';

const ORDER = { design: [], lib: ['design'], core: ['lib', 'design'], shell: ['core', 'lib'] };

test('an order has no cycle groups', () => {
  assert.deepEqual(layerCycleGroups(ORDER), []);
});

test('reports each group of layers that can reach each other, with the edges inside it', () => {
  const allow = {
    ...ORDER,
    lib: ['design', 'core'],
    hooks: ['shell'],
    modules: ['hooks'],
    shell: ['core', 'lib', 'modules'],
  };
  assert.deepEqual(layerCycleGroups(allow), [
    { layers: ['lib', 'core'], edges: ['lib -> core', 'core -> lib'] },
    {
      layers: ['shell', 'hooks', 'modules'],
      edges: ['shell -> modules', 'hooks -> shell', 'modules -> hooks'],
    },
  ]);
});

test('a layer allowed to import itself is a cycle', () => {
  assert.deepEqual(layerCycleGroups({ lib: ['lib'] }), [
    { layers: ['lib'], edges: ['lib -> lib'] },
  ]);
});

test('targets outside the map (universal dirs) are not part of the graph', () => {
  assert.deepEqual(layerCycleGroups({ lib: ['styles'], core: ['lib', 'assets'] }), []);
});

test('an excepted edge is removed before the search, and only that edge', () => {
  const allow = { ...ORDER, lib: ['design', 'core'], design: ['shell'] };
  assert.deepEqual(layerCycleGroups(allow, ['lib -> core', 'design -> shell']), []);
  assert.deepEqual(
    layerCycleGroups(allow, ['lib -> core']).map((group) => group.layers),
    [['design', 'lib', 'core', 'shell']],
  );
});

test('the manifest is an order once its named exceptions are removed', () => {
  assert.deepEqual(checkLayerOrder(), { cycles: [], exceptionProblems: [] });
  assert.ok(LAYER_CYCLE_EXCEPTIONS.every(({ files, why }) => files > 0 && why.length > 0));
});

test('lib may not import components: no file does, and the edge would close a cycle', () => {
  assert.ok(!LAYER_ALLOW.lib.includes('components'));
  assert.ok(buildForbiddenMap().lib.includes('components'));
});

test('a new upward edge fails even when the exceptions list is untouched', () => {
  const allow = { ...LAYER_ALLOW, platform: [...LAYER_ALLOW.platform, 'store'] };
  const { cycles } = checkLayerOrder({ allow });
  assert.deepEqual(cycles, [
    { layers: ['platform', 'store'], edges: ['platform -> store', 'store -> platform'] },
  ]);
});

test('an exception must describe the tree: allowed, on a cycle, used, and at its recorded count', () => {
  const allow = { ...ORDER, lib: ['design', 'core'], shell: ['core', 'lib', 'design'] };
  const kinds = (exceptions, importingFiles) =>
    checkLayerOrder({ allow, exceptions, importingFiles }).exceptionProblems.map(
      ({ edge, kind }) => `${edge}: ${kind}`,
    );

  assert.deepEqual(kinds([{ edge: 'lib -> core', files: 3 }], { 'lib -> core': 3 }), []);
  assert.deepEqual(kinds([{ edge: 'lib -> core', files: 3 }], { 'lib -> core': 4 }), [
    'lib -> core: grew',
  ]);
  assert.deepEqual(kinds([{ edge: 'lib -> core', files: 3 }], { 'lib -> core': 2 }), [
    'lib -> core: shrank',
  ]);
  assert.deepEqual(kinds([{ edge: 'lib -> core', files: 3 }], {}), ['lib -> core: stale']);
  assert.deepEqual(
    kinds(
      [
        { edge: 'lib -> core', files: 1 },
        { edge: 'shell -> lib', files: 1 },
        { edge: 'lib -> shell', files: 1 },
        { edge: 'lib -> core', files: 1 },
      ],
      { 'lib -> core': 1, 'shell -> lib': 1, 'lib -> shell': 1 },
    ),
    ['shell -> lib: not-cyclic', 'lib -> shell: unknown', 'lib -> core: duplicate'],
  );
});

test('the recorded and measured counts travel with each problem', () => {
  const allow = { lib: ['core'], core: ['lib'] };
  const { exceptionProblems } = checkLayerOrder({
    allow,
    exceptions: [{ edge: 'lib -> core', files: 2 }],
    importingFiles: { 'lib -> core': 5, 'core -> lib': 9 },
  });
  assert.deepEqual(exceptionProblems, [
    { edge: 'lib -> core', kind: 'grew', recorded: 2, measured: 5 },
  ]);
});

test('a relocated module is importable from its old path only by its legacy layers', () => {
  const relocated = [{ from: 'shell/auth/ctx', to: 'platform/ctx', legacyImporters: ['shell'] }];
  const use = (file, layer) => ({ file, layer, spec: '@/shell/auth/ctx' });
  const check = (uses, exists = () => true) =>
    checkRelocatedModules({ relocated, importers: { 'shell/auth/ctx': uses }, exists });

  assert.deepEqual(check([use('shell/a.tsx', 'shell')]), { violations: [], problems: [] });
  assert.deepEqual(check([use('shell/a.tsx', 'shell'), use('hooks/b.ts', 'hooks')]).violations, [
    { ...use('hooks/b.ts', 'hooks'), from: 'shell/auth/ctx', to: 'platform/ctx' },
  ]);
  assert.deepEqual(check([]).problems, [
    { from: 'shell/auth/ctx', kind: 'stale-importer', detail: 'shell' },
  ]);
  assert.deepEqual(check([], (module) => module !== 'shell/auth/ctx').problems, [
    { from: 'shell/auth/ctx', kind: 'gone', detail: 'shell/auth/ctx' },
  ]);
  assert.deepEqual(check([], (module) => module !== 'platform/ctx').problems, [
    { from: 'shell/auth/ctx', kind: 'missing-target', detail: 'platform/ctx' },
  ]);
});

test('every relocated module moved down: its new home is a layer its old one may import', () => {
  for (const { from, to } of RELOCATED_MODULES) {
    const [oldLayer] = from.split('/');
    const [newLayer] = to.split('/');
    assert.ok(LAYER_ALLOW[oldLayer].includes(newLayer), `${from} -> ${to}`);
    assert.ok(!LAYER_ALLOW[newLayer].includes(oldLayer), `${to} may import ${oldLayer}`);
  }
});
