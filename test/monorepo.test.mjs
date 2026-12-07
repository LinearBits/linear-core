import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkMonorepoArchitecture, findImportCycles } from '../scripts/lib/arch-checks.mjs';
import {
  MONOREPO_ROOT,
  discoverPackages,
  topologicalSortPackages,
} from '../scripts/lib/packages.mjs';
import {
  escapeHtml,
  extractPublicExports,
  renderHubHtml,
  renderPackagePageHtml,
} from '../scripts/lib/preview-html.mjs';

test('discoverPackages finds all 6 core workspaces in deterministic sorted order', () => {
  const packages = discoverPackages(MONOREPO_ROOT);
  assert.deepEqual(
    packages.map((p) => p.slug),
    ['arch-tools', 'credentials-contracts', 'design', 'realtime', 'sdk', 'shared'],
  );
  for (const p of packages) {
    assert.equal(p.packageName, `@linearbits/${p.slug}`);
    assert.match(p.version, /^\d+\.\d+\.\d+$/);
    assert.equal(p.license, 'MIT');
  }
});

test('topologicalSortPackages places @linearbits/design ahead of @linearbits/shared and @linearbits/sdk', () => {
  const ordered = topologicalSortPackages(discoverPackages(MONOREPO_ROOT)).map((p) => p.slug);
  assert.ok(ordered.indexOf('design') < ordered.indexOf('shared'));
  assert.ok(ordered.indexOf('design') < ordered.indexOf('sdk'));
});

test('renderHubHtml and renderPackagePageHtml escape untrusted characters cleanly', () => {
  assert.equal(
    escapeHtml('<script>"&"</script>'),
    '&lt;script&gt;&quot;&amp;&quot;&lt;/script&gt;',
  );
  const demo = {
    slug: 'demo',
    packageName: '@linearbits/demo',
    version: '1.0.1',
    license: 'MIT',
    description: 'A & B <core>',
    homepage: 'https://github.com/LinearBits/linear-core',
    exports: { '.': './dist/index.js' },
    peerDependencies: { react: '^19.0.0' },
  };
  const surface = { entrySymbols: ['alpha', 'beta'], readme: '# Demo & <Title>', exportKeys: ['.'] };
  const hub = renderHubHtml([demo], new Map([['demo', surface]]));
  assert.match(hub, /A &amp; B &lt;core&gt;/);
  const page = renderPackagePageHtml(demo, surface, [demo]);
  assert.match(page, /# Demo &amp; &lt;Title&gt;/);
  assert.match(page, /<code class="pill">alpha<\/code>/);
});

test('extractPublicExports extracts named, declaration, and star exports', () => {
  const symbols = extractPublicExports(`
    export const foo = 1;
    export function bar() {}
    export { internal as renamed, type Shape } from './x';
    export * as ns from './ns';
  `);
  assert.deepEqual(symbols, ['* as ns', 'bar', 'foo', 'renamed', 'Shape'].sort((a, b) => a.localeCompare(b, 'en')));
});

test('findImportCycles detects directed cycles and ignores acyclic graphs', () => {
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
  assert.equal(
    findImportCycles(
      ['a', 'b'],
      new Map([
        ['a', ['b']],
        ['b', ['a']],
      ]),
    ).length,
    1,
  );
});

test('checkMonorepoArchitecture passes cleanly on linear-core root', () => {
  const result = checkMonorepoArchitecture(MONOREPO_ROOT);
  assert.equal(result.packages.length, 6);
  assert.deepEqual(result.violations, []);
});

test('checkMonorepoArchitecture detects undeclared cross-pkg, host-leak, file: dep, license, doc, and cycle violations', () => {
  const fixture = mkdtempSync(join(tmpdir(), 'linear-core-arch-'));
  try {
    writeFileSync(join(fixture, 'LICENSE'), 'MIT\n');
    const alphaDir = join(fixture, 'packages', 'alpha');
    const betaDir = join(fixture, 'packages', 'beta');
    mkdirSync(join(alphaDir, 'src'), { recursive: true });
    mkdirSync(join(betaDir, 'src'), { recursive: true });

    writeFileSync(
      join(alphaDir, 'package.json'),
      JSON.stringify({
        name: '@linearbits/alpha',
        version: '1.0.1',
        license: 'MIT',
        linearbits: { kind: 'lib', pack: false },
        files: ['LICENSE', 'README.md', 'src'],
        exports: { '.': './src/index.mjs' },
        repository: {
          type: 'git',
          url: 'git+https://github.com/LinearBits/linear-core.git',
          directory: 'packages/alpha',
        },
        bugs: { url: 'https://github.com/LinearBits/linear-core/issues' },
        devDependencies: { '@linearbits/beta': 'file:dev-packs/beta.tgz' },
      }),
    );
    writeFileSync(join(alphaDir, 'README.md'), 'See [missing](NO_SUCH_FILE.md).\n');
    writeFileSync(
      join(alphaDir, 'src', 'a.mjs'),
      "import './b.mjs';\nimport '@linearbits/beta';\nimport '@/shell/bad';\n",
    );
    writeFileSync(join(alphaDir, 'src', 'b.mjs'), "import './a.mjs';\n");

    writeFileSync(
      join(betaDir, 'package.json'),
      JSON.stringify({
        name: '@linearbits/beta',
        version: '1.0.1',
        license: 'MIT',
        linearbits: { kind: 'lib', pack: false },
        files: ['LICENSE', 'README.md', 'src'],
        exports: { '.': './src/index.mjs' },
        repository: {
          type: 'git',
          url: 'git+https://github.com/LinearBits/linear-core.git',
          directory: 'packages/beta',
        },
        bugs: { url: 'https://github.com/LinearBits/linear-core/issues' },
      }),
    );
    writeFileSync(join(betaDir, 'LICENSE'), 'MIT\n');
    writeFileSync(join(betaDir, 'src', 'index.mjs'), 'export const beta = 1;\n');

    const { violations } = checkMonorepoArchitecture(fixture);
    assert.ok(violations.some((v) => v.includes('[deps]')), 'expected local file dep violation');
    assert.ok(violations.some((v) => v.includes('[license]')), 'expected missing LICENSE violation');
    assert.ok(violations.some((v) => v.includes('[docs]')), 'expected broken doc link violation');
    assert.ok(violations.some((v) => v.includes('[cross-pkg]')), 'expected undeclared cross-pkg violation');
    assert.ok(violations.some((v) => v.includes('[host-leak]')), 'expected host-leak violation');
    assert.ok(violations.some((v) => v.includes('[cycle]')), 'expected circular import violation');
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
