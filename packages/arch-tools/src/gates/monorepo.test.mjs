import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  checkMarkdownLinks,
  checkMemberMetadata,
  checkRatchetEntries,
  checkRootScriptLoc,
  isProhibitedHostImport,
} from './monorepo.mjs';

test('monorepo helpers validate links, metadata, script sizes, and ratchets', () => {
  const dir = mkdtempSync(join(tmpdir(), 'arch-monorepo-'));
  try {
    const pkgDir = join(dir, 'packages', 'alpha');
    mkdirSync(join(pkgDir, 'src'), { recursive: true });
    mkdirSync(join(dir, 'scripts'), { recursive: true });
    writeFileSync(join(dir, 'LICENSE'), 'MIT\n');
    writeFileSync(join(pkgDir, 'LICENSE'), 'APACHE\n');
    writeFileSync(join(pkgDir, 'README.md'), 'See [broken](missing.md).\n');
    writeFileSync(join(pkgDir, 'src', 'big.ts'), `${'const x = 1;\n'.repeat(12)}`);
    writeFileSync(join(dir, 'scripts', 'long.mjs'), `${'const a = 1;\n'.repeat(6)}`);

    const violations = [];
    checkMarkdownLinks(dir, 'packages/alpha/README.md', violations);
    checkRootScriptLoc(dir, { maxLoc: 3, violations });
    checkMemberMetadata(
      {
        dir: pkgDir,
        relDir: 'packages/alpha',
        packageName: '@linearbits/wrong',
        version: '1.0.0',
        pkg: {
          license: 'ISC',
          devDependencies: { x: 'file:../x' },
        },
      },
      {
        expectedName: '@linearbits/alpha',
        expectedLicense: 'MIT',
        expectedRepoUrl: 'git+https://github.com/LinearBits/linear-core.git',
        expectedBugsUrl: 'https://github.com/LinearBits/linear-core/issues',
        expectedExports: ['.'],
        rootLicense: Buffer.from('MIT\n'),
        lockfile: { packages: { 'packages/alpha': { version: '0.9.0' } } },
        violations,
      },
    );
    checkRatchetEntries(dir, {
      trackedFiles: new Set(['packages/alpha/src/big.ts']),
      ratchets: { 'packages/alpha/src/big.ts': 10, 'packages/alpha/src/gone.ts': 15 },
      maxLoc: 5,
      violations,
    });

    assert.ok(violations.some((v) => v.includes('[docs]')));
    assert.ok(violations.some((v) => v.includes('[size] scripts/long.mjs')));
    assert.ok(violations.some((v) => v.includes('[metadata]')));
    assert.ok(violations.some((v) => v.includes('[deps]')));
    assert.ok(violations.some((v) => v.includes('[license]')));
    assert.ok(violations.some((v) => v.includes('[lockfile]')));
    assert.ok(violations.some((v) => v.includes('[ratchet] missing grandfathered file')));
    assert.ok(violations.some((v) => v.includes('[size] packages/alpha/src/big.ts: 12 > 10')));
    assert.equal(isProhibitedHostImport('@/shell/foo'), true);
    assert.equal(isProhibitedHostImport('react'), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
