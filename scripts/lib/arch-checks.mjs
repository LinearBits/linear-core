import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { MONOREPO_ROOT, discoverPackages } from './packages.mjs';
import {
  extractSpecifiers,
  findImportCycles,
  resolveLocalImport,
  toPosix,
  walkSources,
} from './import-graph.mjs';

export { extractSpecifiers, findImportCycles };

const EXPECTED_REPO_URL = 'git+https://github.com/LinearBits/linear-core.git';
const EXPECTED_BUGS_URL = 'https://github.com/LinearBits/linear-core/issues';
const MAX_ROOT_SCRIPT_LOC = 300;
const HOST_IMPORT_PREFIXES = ['@/', '@erp/', '@job/', '@linearbits/web'];

function isProhibitedHostImport(spec) {
  return HOST_IMPORT_PREFIXES.some((prefix) => spec.startsWith(prefix));
}

function packageBaseName(spec) {
  return spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
}

function checkMarkdownLinks(rootDir, relFile, violations) {
  const abs = join(rootDir, relFile);
  if (!existsSync(abs)) return;
  const text = readFileSync(abs, 'utf8');
  for (const match of text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    const rawTarget = match[1].trim();
    if (!rawTarget || rawTarget.startsWith('#') || /^(?:https?:|mailto:)/i.test(rawTarget)) {
      continue;
    }
    const target = rawTarget.split('#')[0].split('?')[0].trim();
    if (!target) continue;
    if (!existsSync(resolve(dirname(abs), target))) {
      violations.push(`[docs] ${relFile}: broken local link '${target}'`);
    }
  }
}

function checkPackageMetadata(entry, { rootLicense, lockfile, violations }) {
  const { slug, dir, relDir, packageName, version, hasBuild, pkg } = entry;
  const expectedName = `@linearbits/${slug}`;

  if (packageName !== expectedName) {
    violations.push(
      `[metadata] ${relDir}/package.json name is ${JSON.stringify(packageName)} (expected ${JSON.stringify(expectedName)})`,
    );
  }
  if (pkg.license !== 'MIT') {
    violations.push(
      `[metadata] ${relDir}/package.json license is ${JSON.stringify(pkg.license)} (expected "MIT")`,
    );
  }
  if (pkg.linearbits?.kind !== 'lib' || pkg.linearbits?.pack !== false) {
    violations.push(
      `[metadata] ${relDir}/package.json must declare linearbits = { kind: "lib", pack: false }`,
    );
  }
  if (!pkg.exports?.['.']) {
    violations.push(`[metadata] ${relDir}/package.json must declare exports["."]`);
  }
  const requiredFiles = hasBuild ? ['LICENSE', 'README.md', 'dist'] : ['LICENSE', 'README.md', 'src'];
  for (const req of requiredFiles) {
    if (!Array.isArray(pkg.files) || !pkg.files.includes(req)) {
      violations.push(`[metadata] ${relDir}/package.json files must include "${req}"`);
    }
  }
  if (
    pkg.repository?.type !== 'git' ||
    pkg.repository?.url !== EXPECTED_REPO_URL ||
    pkg.repository?.directory !== relDir
  ) {
    violations.push(
      `[metadata] ${relDir}/package.json repository must point to ${EXPECTED_REPO_URL} (directory: ${relDir})`,
    );
  }
  if (pkg.bugs?.url !== EXPECTED_BUGS_URL) {
    violations.push(`[metadata] ${relDir}/package.json bugs.url must be ${EXPECTED_BUGS_URL}`);
  }

  for (const section of ['dependencies', 'devDependencies']) {
    for (const [dep, spec] of Object.entries(pkg[section] ?? {})) {
      if (String(spec).startsWith('file:')) {
        violations.push(
          `[deps] ${relDir}/package.json ${section}.${dep} uses local file spec (${spec}); use npm workspaces instead`,
        );
      }
    }
  }

  if (existsSync(join(dir, 'dev-packs'))) {
    violations.push(`[layout] ${relDir}/dev-packs must not exist (internal packages resolve via workspaces)`);
  }
  if (existsSync(join(dir, 'package-lock.json'))) {
    violations.push(
      `[layout] ${relDir}/package-lock.json must not exist (use root package-lock.json)`,
    );
  }

  const pkgLicensePath = join(dir, 'LICENSE');
  if (!existsSync(pkgLicensePath)) {
    violations.push(`[license] ${relDir}/LICENSE missing (required in published npm tarballs)`);
  } else if (rootLicense && !readFileSync(pkgLicensePath).equals(rootLicense)) {
    violations.push(`[license] ${relDir}/LICENSE drifted from root LICENSE`);
  }

  if (lockfile) {
    const lockedVersion = lockfile.packages?.[relDir]?.version;
    if (lockedVersion !== version) {
      violations.push(
        `[lockfile] package-lock.json packages["${relDir}"].version (${lockedVersion}) does not match package.json (${version})`,
      );
    }
  }
}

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
        if (resolved.escapesPkg) {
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

  for (const scriptFile of walkSources(join(rootDir, 'scripts'))) {
    const rel = toPosix(relative(rootDir, scriptFile));
    const loc = readFileSync(scriptFile, 'utf8').trimEnd().split('\n').length;
    if (loc > MAX_ROOT_SCRIPT_LOC) {
      violations.push(`[size] ${rel}: ${loc} LOC exceeds ${MAX_ROOT_SCRIPT_LOC} limit`);
    }
  }

  let totalSourceFiles = 0;
  for (const entry of packages) {
    checkPackageMetadata(entry, { rootLicense, lockfile, violations });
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
