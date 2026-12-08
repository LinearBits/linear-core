import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { toPosix, walkSources } from '../lib/graph.mjs';

export const DEFAULT_HOST_IMPORT_PREFIXES = ['@/', '@erp/', '@job/', '@linearbits/web'];

/** Returns true when a specifier reaches back into a host web application alias. */
export function isProhibitedHostImport(spec, prefixes = DEFAULT_HOST_IMPORT_PREFIXES) {
  return prefixes.some((prefix) => spec.startsWith(prefix));
}

/** Counts non-trailing-newline lines in a UTF-8 file. */
export function countLoc(filePath) {
  const content = readFileSync(filePath, 'utf8');
  return content === '' ? 0 : content.trimEnd().split('\n').length;
}

/** Verifies all relative local links in a Markdown document resolve on disk. */
export function checkMarkdownLinks(rootDir, relFile, violations) {
  const abs = join(rootDir, relFile);
  if (!existsSync(abs)) return;
  const text = readFileSync(abs, 'utf8');
  for (const match of text.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
    const rawTarget = match[1].trim();
    if (!rawTarget || rawTarget.startsWith('#') || /^(?:https?:|mailto:)/i.test(rawTarget)) {
      continue;
    }
    const target = rawTarget.split('#')[0].split('?')[0].trim();
    if (target && !existsSync(resolve(dirname(abs), target))) {
      violations.push(`[docs] ${relFile}: broken local link '${target}'`);
    }
  }
}

/** Enforces a line-count ceiling on workspace helper scripts under `scripts/`. */
export function checkRootScriptLoc(
  rootDir,
  { maxLoc = 300, dir = 'scripts', skipDirs = ['node_modules', 'dist', 'preview'], violations },
) {
  for (const scriptFile of walkSources(join(rootDir, dir), { skipDirs })) {
    const rel = toPosix(relative(rootDir, scriptFile));
    const loc = countLoc(scriptFile);
    if (loc > maxLoc) {
      violations.push(`[size] ${rel}: ${loc} LOC exceeds ${maxLoc} limit`);
    }
  }
}

/**
 * Validates common package.json, LICENSE, lockfile, and layout invariants for
 * a workspace member in a LinearBits monorepo.
 */
export function checkMemberMetadata(
  entry,
  {
    expectedName,
    expectedLicense,
    expectedRepoUrl,
    expectedBugsUrl,
    expectedKind,
    expectedPack,
    expectedTargetModulePattern,
    expectedSideEffects,
    expectedExports,
    requiredFiles,
    requiredPeerDeps,
    checkLicense = true,
    rootLicense,
    lockfile,
    violations,
  },
) {
  const { dir, relDir, packageName, version, pkg } = entry;

  if (expectedName && packageName !== expectedName) {
    violations.push(
      `[metadata] ${relDir}/package.json name is ${JSON.stringify(packageName)} (expected ${JSON.stringify(expectedName)})`,
    );
  }
  if (expectedLicense && pkg.license !== expectedLicense) {
    violations.push(
      `[metadata] ${relDir}/package.json license is ${JSON.stringify(pkg.license)} (expected ${JSON.stringify(expectedLicense)})`,
    );
  }
  if (expectedKind && pkg.linearbits?.kind !== expectedKind) {
    violations.push(
      `[metadata] ${relDir}/package.json must declare linearbits.kind = ${JSON.stringify(expectedKind)}`,
    );
  }
  if (expectedPack !== undefined && pkg.linearbits?.pack !== expectedPack) {
    violations.push(
      `[metadata] ${relDir}/package.json must declare linearbits.pack = ${JSON.stringify(expectedPack)}`,
    );
  }
  if (
    expectedTargetModulePattern &&
    !expectedTargetModulePattern.test(String(pkg.linearbits?.targetModule ?? ''))
  ) {
    violations.push(
      `[metadata] ${relDir}/package.json must declare a valid linearbits.targetModule`,
    );
  }
  if (expectedSideEffects !== undefined && pkg.sideEffects !== expectedSideEffects) {
    violations.push(
      `[metadata] ${relDir}/package.json must declare sideEffects: ${JSON.stringify(expectedSideEffects)}`,
    );
  }
  for (const expKey of expectedExports ?? []) {
    if (!pkg.exports?.[expKey]) {
      violations.push(`[metadata] ${relDir}/package.json must declare exports[${JSON.stringify(expKey)}]`);
    }
  }
  for (const peerDep of requiredPeerDeps ?? []) {
    if (!pkg.peerDependencies?.[peerDep]) {
      violations.push(
        `[metadata] ${relDir}/package.json must declare ${JSON.stringify(peerDep)} in peerDependencies`,
      );
    }
  }
  for (const reqFile of requiredFiles ?? []) {
    if (!Array.isArray(pkg.files) || !pkg.files.includes(reqFile)) {
      violations.push(`[metadata] ${relDir}/package.json files must include ${JSON.stringify(reqFile)}`);
    }
  }
  if (
    expectedRepoUrl &&
    (pkg.repository?.type !== 'git' ||
      pkg.repository?.url !== expectedRepoUrl ||
      pkg.repository?.directory !== relDir)
  ) {
    violations.push(
      `[metadata] ${relDir}/package.json repository must point to ${expectedRepoUrl} (directory: ${relDir})`,
    );
  }
  if (expectedBugsUrl && pkg.bugs?.url !== expectedBugsUrl) {
    violations.push(`[metadata] ${relDir}/package.json bugs.url must be ${expectedBugsUrl}`);
  }

  for (const section of ['dependencies', 'devDependencies']) {
    for (const [dep, spec] of Object.entries(pkg[section] ?? {})) {
      if (String(spec).startsWith('file:')) {
        violations.push(
          `[deps] ${relDir}/package.json ${section}.${dep} uses local file spec (${spec}); hoist dev-packs to root package.json`,
        );
      }
    }
  }

  if (existsSync(join(dir, 'dev-packs'))) {
    violations.push(`[layout] ${relDir}/dev-packs must not exist (use root dev-packs/)`);
  }
  if (existsSync(join(dir, 'package-lock.json'))) {
    violations.push(`[layout] ${relDir}/package-lock.json must not exist (use root package-lock.json)`);
  }

  if (checkLicense) {
    const pkgLicensePath = join(dir, 'LICENSE');
    if (!existsSync(pkgLicensePath)) {
      violations.push(`[license] ${relDir}/LICENSE missing (required in published npm tarballs)`);
    } else if (rootLicense && !readFileSync(pkgLicensePath).equals(rootLicense)) {
      violations.push(`[license] ${relDir}/LICENSE drifted from root LICENSE`);
    }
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

/** Validates shrink-only legacy file-size ratchets against tracked files on disk. */
export function checkRatchetEntries(
  rootDir,
  { trackedFiles, ratchets, maxLoc = 600, violations },
) {
  for (const [ratchetRel, baseline] of Object.entries(ratchets)) {
    if (!trackedFiles.has(ratchetRel)) {
      violations.push(
        `[ratchet] missing grandfathered file ${ratchetRel} (remove from FILE_SIZE_RATCHETS)`,
      );
      continue;
    }
    const loc = countLoc(join(rootDir, ratchetRel));
    if (loc <= maxLoc) {
      violations.push(
        `[ratchet] ${ratchetRel}: ${loc} <= ${maxLoc} LOC (remove from FILE_SIZE_RATCHETS)`,
      );
    } else if (loc > baseline) {
      violations.push(`[size] ${ratchetRel}: ${loc} > ${baseline} LOC`);
    }
  }
}
