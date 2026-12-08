import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  extractSpecifiers,
  findImportCycles,
  packageBaseName,
  resolveLocalImport,
  toPosix,
  walkSources,
} from '@linearbits/arch-tools/graph';
import {
  checkMarkdownLinks,
  checkMemberMetadata,
  checkRootScriptLoc,
  isProhibitedHostImport,
} from '@linearbits/arch-tools/monorepo';
import { MONOREPO_ROOT, discoverPackages } from './packages.mjs';

export { extractSpecifiers, findImportCycles };

const EXPECTED_REPO_URL = 'git+https://github.com/LinearBits/linear-core.git';
const EXPECTED_BUGS_URL = 'https://github.com/LinearBits/linear-core/issues';
const MAX_ROOT_SCRIPT_LOC = 300;

function checkPackageImports(rootDir, entry, siblingPackageNames, pkgGraph, violations) {
  const { dir, relDir, packageName, dependencies, peerDependencies } = entry;
  const allowedSiblings = new Set([
    ...Object.keys(dependencies ?? {}),
    ...Object.keys(peerDependencies ?? {}),
  ]);

  const srcFiles = walkSources(join(dir, 'src'))
    .filter((f) => !/\.(?:test|spec)\.[a-z]+$/i.test(f))
    .sort();
  const relByFull = new Map(srcFiles.map((f) => [f, toPosix(relative(rootDir, f))]));
  const relFiles = [...relByFull.values()];
  const adj = new Map(relFiles.map((r) => [r, []]));

  for (const file of srcFiles) {
    const fromRel = relByFull.get(file);
    const content = readFileSync(file, 'utf8');
    const allSpecs = extractSpecifiers(content);
    const runtimeSpecs = new Set(extractSpecifiers(content, { ignoreTypeOnly: true }));

    for (const spec of allSpecs) {
      if (spec.startsWith('./') || spec.startsWith('../')) {
        const resolved = resolveLocalImport(file, spec, dir);
        if (resolved.escapesBoundary) {
          violations.push(`[boundary] ${fromRel} escapes package directory ${relDir}: '${spec}'`);
        } else if (resolved.unresolved) {
          violations.push(`[resolve] ${fromRel}: unresolved local import '${spec}'`);
        } else if (!resolved.nonSource && resolved.path) {
          const targetRel = relByFull.get(resolved.path);
          if (targetRel && runtimeSpecs.has(spec)) adj.get(fromRel).push(targetRel);
        }
        continue;
      }

      if (isProhibitedHostImport(spec)) {
        violations.push(`[host-leak] ${fromRel} imports prohibited host module '${spec}'`);
        continue;
      }
      const pkgBase = packageBaseName(spec);
      if (siblingPackageNames.has(pkgBase) && pkgBase !== packageName) {
        if (!allowedSiblings.has(pkgBase)) {
          violations.push(
            `[cross-pkg] ${fromRel} imports undeclared sibling package '${spec}' (not in peerDependencies/dependencies)`,
          );
        } else {
          pkgGraph.get(packageName).add(pkgBase);
        }
      }
    }
  }

  for (const comp of findImportCycles(relFiles, adj)) {
    violations.push(`[cycle] circular runtime import in ${relDir}: ${comp.join(' -> ')} -> ${comp[0]}`);
  }

  return srcFiles.length;
}

export function checkMonorepoArchitecture(rootDir = MONOREPO_ROOT) {
  const violations = [];
  const packages = discoverPackages(rootDir);
  if (packages.length === 0) {
    violations.push('[workspace] no packages discovered under packages/*');
  }

  const siblingPackageNames = new Set(packages.map((p) => p.packageName));
  const pkgGraph = new Map(packages.map((p) => [p.packageName, new Set()]));

  const rootLicensePath = join(rootDir, 'LICENSE');
  const rootLicense = existsSync(rootLicensePath) ? readFileSync(rootLicensePath) : null;
  if (!rootLicense) {
    violations.push('[license] missing root LICENSE');
  }

  const lockPath = join(rootDir, 'package-lock.json');
  const lockfile = existsSync(lockPath) ? JSON.parse(readFileSync(lockPath, 'utf8')) : null;

  checkMarkdownLinks(rootDir, 'README.md', violations);
  checkMarkdownLinks(rootDir, 'CONTRIBUTING.md', violations);
  checkRootScriptLoc(rootDir, { maxLoc: MAX_ROOT_SCRIPT_LOC, violations });

  let totalSourceFiles = 0;
  for (const entry of packages) {
    checkMemberMetadata(entry, {
      expectedName: `@linearbits/${entry.slug}`,
      expectedLicense: 'MIT',
      expectedKind: 'lib',
      expectedPack: false,
      expectedExports: ['.'],
      requiredFiles: entry.hasBuild ? ['LICENSE', 'README.md', 'dist'] : ['LICENSE', 'README.md', 'src'],
      expectedRepoUrl: EXPECTED_REPO_URL,
      expectedBugsUrl: EXPECTED_BUGS_URL,
      rootLicense,
      lockfile,
      violations,
    });
    checkMarkdownLinks(rootDir, `${entry.relDir}/README.md`, violations);
    totalSourceFiles += checkPackageImports(
      rootDir,
      entry,
      siblingPackageNames,
      pkgGraph,
      violations,
    );
  }

  const pkgAdj = new Map([...pkgGraph.entries()].map(([k, set]) => [k, [...set]]));
  for (const comp of findImportCycles([...pkgGraph.keys()], pkgAdj)) {
    violations.push(`[pkg-cycle] circular workspace dependency: ${comp.join(' -> ')} -> ${comp[0]}`);
  }

  return { packages, totalSourceFiles, violations };
}
