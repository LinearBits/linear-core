import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { MONOREPO_ROOT, discoverPackages, topologicalSortPackages } from './lib/packages.mjs';

const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    only: { type: 'string', multiple: true },
  },
});

const outDir = resolve(MONOREPO_ROOT, values.out?.trim() || '.local/tarballs');
mkdirSync(outDir, { recursive: true });

const onlySet = new Set(
  (values.only ?? [])
    .flatMap((v) => v.split(','))
    .map((v) => v.trim())
    .filter(Boolean),
);

const ordered = topologicalSortPackages(discoverPackages(MONOREPO_ROOT));
const byName = new Map(ordered.map((p) => [p.packageName, p]));
const selected =
  onlySet.size === 0
    ? ordered
    : ordered.filter((p) => onlySet.has(p.slug) || onlySet.has(p.packageName));

if (selected.length === 0) {
  console.error(`No matching core workspaces found for: ${[...onlySet].join(', ')}`);
  process.exit(1);
}

const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const built = new Set();

function ensureBuilt(entry) {
  if (!entry.hasBuild || built.has(entry.packageName)) return;
  for (const dep of [
    ...Object.keys(entry.dependencies ?? {}),
    ...Object.keys(entry.peerDependencies ?? {}),
  ]) {
    const target = byName.get(dep);
    if (target && target.packageName !== entry.packageName) ensureBuilt(target);
  }
  execFileSync(npmBin, ['run', 'build', '-w', entry.packageName], {
    cwd: MONOREPO_ROOT,
    stdio: 'inherit',
  });
  built.add(entry.packageName);
}

function expectedTarballName(packageName, version) {
  return `${packageName.replace(/^@/, '').replaceAll('/', '-')}-${version}.tgz`;
}

for (const entry of selected) {
  ensureBuilt(entry);
  execFileSync(
    npmBin,
    ['pack', '--ignore-scripts', '--workspace', entry.packageName, '--pack-destination', outDir],
    { cwd: MONOREPO_ROOT, stdio: 'inherit' },
  );
  const tarballPath = join(outDir, expectedTarballName(entry.packageName, entry.version));
  if (!existsSync(tarballPath)) {
    throw new Error(`Expected tarball ${tarballPath} after packing ${entry.packageName}`);
  }
}

console.log(`✓ Packed ${selected.length} core tarball(s) into ${outDir}`);
