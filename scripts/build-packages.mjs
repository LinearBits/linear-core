import { execFileSync } from 'node:child_process';
import { MONOREPO_ROOT, discoverPackages, topologicalSortPackages } from './lib/packages.mjs';

const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const ordered = topologicalSortPackages(discoverPackages(MONOREPO_ROOT));

for (const entry of ordered) {
  if (!entry.hasBuild) continue;
  console.log(`\n=== [${entry.packageName}] build ===`);
  execFileSync(npmBin, ['run', 'build', '-w', entry.packageName], {
    cwd: MONOREPO_ROOT,
    stdio: 'inherit',
  });
}

console.log(`\n✓ Built ${ordered.filter((p) => p.hasBuild).length} compiled package(s) in dependency order.`);
