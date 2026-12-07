import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MONOREPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * Dynamically discovers every library workspace under `packages/<slug>/`.
 */
export function discoverPackages(rootDir = MONOREPO_ROOT) {
  const packagesDir = join(rootDir, 'packages');
  if (!existsSync(packagesDir)) return [];

  const entries = readdirSync(packagesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.') && !entry.name.startsWith('_'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'en'));

  return entries
    .map((slug) => {
      const dir = join(packagesDir, slug);
      const pkgPath = join(dir, 'package.json');
      if (!existsSync(pkgPath)) return null;
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
      return {
        slug,
        dir,
        relDir: `packages/${slug}`,
        packageName: pkg.name,
        version: pkg.version,
        license: pkg.license ?? '',
        description: pkg.description ?? '',
        homepage:
          pkg.homepage ??
          `https://github.com/LinearBits/linear-core/tree/main/packages/${slug}#readme`,
        exports: pkg.exports ?? {},
        dependencies: pkg.dependencies ?? {},
        peerDependencies: pkg.peerDependencies ?? {},
        hasBuild: Boolean(pkg.scripts?.build),
        pkg,
      };
    })
    .filter(Boolean);
}

/**
 * Orders workspace packages so internal peer/runtime dependencies build first.
 */
export function topologicalSortPackages(packages) {
  const byName = new Map(packages.map((p) => [p.packageName, p]));
  const visited = new Set();
  const visiting = new Set();
  const ordered = [];

  function visit(pkg) {
    if (visited.has(pkg.packageName)) return;
    if (visiting.has(pkg.packageName)) {
      throw new Error(`Circular workspace dependency involving ${pkg.packageName}`);
    }
    visiting.add(pkg.packageName);
    const deps = [
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.peerDependencies ?? {}),
    ].sort((a, b) => a.localeCompare(b, 'en'));
    for (const dep of deps) {
      const target = byName.get(dep);
      if (target && target.packageName !== pkg.packageName) visit(target);
    }
    visiting.delete(pkg.packageName);
    visited.add(pkg.packageName);
    ordered.push(pkg);
  }

  for (const pkg of packages) visit(pkg);
  return ordered;
}
