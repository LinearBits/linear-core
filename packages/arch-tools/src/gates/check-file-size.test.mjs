import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateFileSizeRatchet, isExcludedFromFileSizeRatchet } from './check-file-size.mjs';

test('excludes tests, generated files, and pure data/harness catalogs', () => {
  assert.equal(isExcludedFromFileSizeRatchet('shell/auth/AuthProvider.test.tsx'), true);
  assert.equal(isExcludedFromFileSizeRatchet('lib/run/harness/java.ts'), true);
  assert.equal(isExcludedFromFileSizeRatchet('content/dojo/problem/problemDojoCatalog.ts'), true);
  assert.equal(isExcludedFromFileSizeRatchet('plugins/_generated/courses.ts'), true);
  assert.equal(isExcludedFromFileSizeRatchet('App.tsx'), false);
});

test('fails on new >600 LOC file, growth, stale entry, and >=20 LOC unlowered shrink', () => {
  const ratchet = { 'a.tsx': 750, 'b.tsx': 650 };

  assert.deepEqual(
    evaluateFileSizeRatchet({ fileLines: { 'a.tsx': 750, 'b.tsx': 650, 'c.tsx': 600 }, ratchet }),
    { newViolations: [], grew: [], shrank: [], stale: [] },
  );

  assert.deepEqual(
    evaluateFileSizeRatchet({ fileLines: { 'a.tsx': 750, 'b.tsx': 650, 'c.tsx': 601 }, ratchet })
      .newViolations,
    [{ file: 'c.tsx', lines: 601, maxLines: 600 }],
  );

  assert.deepEqual(
    evaluateFileSizeRatchet({ fileLines: { 'a.tsx': 751, 'b.tsx': 650 }, ratchet }).grew,
    [{ file: 'a.tsx', recorded: 750, measured: 751 }],
  );

  assert.deepEqual(
    evaluateFileSizeRatchet({ fileLines: { 'a.tsx': 720, 'b.tsx': 590 }, ratchet }),
    {
      newViolations: [],
      grew: [],
      shrank: [{ file: 'a.tsx', recorded: 750, measured: 720 }],
      stale: [{ file: 'b.tsx', recorded: 650, measured: 590 }],
    },
  );

  assert.deepEqual(evaluateFileSizeRatchet({ fileLines: { 'a.tsx': 750 }, ratchet }).stale, [
    { file: 'b.tsx', recorded: 650, measured: 0 },
  ]);
});
