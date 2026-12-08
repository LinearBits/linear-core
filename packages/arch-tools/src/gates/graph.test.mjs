import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  extractSpecifiers,
  findImportCycles,
  isTestFile,
  packageBaseName,
  resolveLocalImport,
  walkSources,
} from '../lib/graph.mjs';

test('extractSpecifiers ignores URLs inside strings and skips type-only imports when requested', () => {
  const src = `
    import type { Foo } from './types';
    import { bar } from './bar';
    const url = 'https://example.com//path';
    // import { ignored } from './ignored';
    /* export { nope } from './nope'; */
    const dyn = import('./lazy');
    export { baz } from './reexport';
  `;
  assert.deepEqual(extractSpecifiers(src), ['./types', './bar', './reexport', './lazy']);
  assert.deepEqual(extractSpecifiers(src, { ignoreTypeOnly: true }), [
    './bar',
    './reexport',
    './lazy',
  ]);
  assert.equal(isTestFile('src/foo.test.ts'), true);
  assert.equal(isTestFile('tests/e2e.mjs'), false);
  assert.equal(isTestFile('pkg/tests/e2e.mjs'), true);
  assert.equal(packageBaseName('@linearbits/sdk/ui'), '@linearbits/sdk');
  assert.equal(packageBaseName('react/jsx-runtime'), 'react');
});

test('resolveLocalImport enforces root boundaries and resolves TypeScript extensions', () => {
  const dir = mkdtempSync(join(tmpdir(), 'arch-graph-'));
  try {
    const pkg = join(dir, 'pkg');
    mkdirSync(join(pkg, 'src', 'sub'), { recursive: true });
    const entry = join(pkg, 'src', 'index.ts');
    const target = join(pkg, 'src', 'sub', 'helper.tsx');
    const asset = join(pkg, 'src', 'logo.png');
    writeFileSync(entry, '');
    writeFileSync(target, '');
    writeFileSync(asset, '');

    assert.deepEqual(resolveLocalImport(entry, '../../outside', pkg), { escapesBoundary: true });
    assert.deepEqual(resolveLocalImport(entry, './sub/helper.js?raw', pkg), { path: target });
    assert.deepEqual(resolveLocalImport(entry, './logo.png', pkg), { nonSource: true });
    assert.deepEqual(resolveLocalImport(entry, './missing', pkg), { unresolved: true });
    assert.equal(walkSources(pkg).length, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('findImportCycles returns cycles and ignores DAGs', () => {
  assert.deepEqual(
    findImportCycles(
      ['a', 'b', 'c'],
      new Map([
        ['a', ['b']],
        ['b', ['c']],
        ['c', []],
      ]),
    ),
    [],
  );
  assert.deepEqual(
    findImportCycles(
      ['a', 'b'],
      new Map([
        ['a', ['b']],
        ['b', ['a']],
      ]),
    ),
    [['a', 'b']],
  );
});
