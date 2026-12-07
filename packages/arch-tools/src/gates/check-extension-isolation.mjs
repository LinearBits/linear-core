#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const MODULES_DIR = join(frontendRoot, 'src', 'modules');
export const EXTENSIONS_DIR = MODULES_DIR;

export const ALLOWED_PACKAGES = [
  '@linearbits/sdk',
  '@linear-pad/plugin-sdk',
  '@linearbits/plugin-sdk',
  'react',
  'lucide-react',
];
export const ALLOWED_TEST_PACKAGES = ['vitest', '@testing-library/react'];
const IS_TEST_FILE = /(?:\.test\.|\.spec\.)[cm]?[jt]sx?$/;

const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
const SPECIFIERS = [
  /\bimport\s+(?:type\s+)?(?:[\w*{}\s,$]+\s+from\s+)?['"]([^'"]+)['"]/g,
  /\bexport\s+(?:type\s+)?(?:\*(?:\s+as\s+\w+)?|\{[^}]*\})\s+from\s+['"]([^'"]+)['"]/g,
  /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g,
  /\brequire\(\s*['"]([^'"]+)['"]\s*\)/g,
];

function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(path);
    return SOURCE.test(entry.name) ? [path] : [];
  });
}

export function importSpecifiers(text) {
  const found = new Set();
  for (const pattern of SPECIFIERS) {
    for (const match of text.matchAll(pattern)) found.add(match[1]);
  }
  return [...found];
}

function allowedPackage(specifier, allowed, allowedTest, isTestFile = false) {
  const list = isTestFile ? [...allowed, ...allowedTest] : allowed;
  return list.some((name) => specifier === name || specifier.startsWith(`${name}/`));
}

function moduleFolders(root) {
  return readdirSync(root, { withFileTypes: true }).flatMap((domain) => {
    if (!domain.isDirectory()) return [];
    return readdirSync(join(root, domain.name), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => `${domain.name}/${entry.name}`);
  });
}

const moduleOf = (relPath) => relPath.split('/').slice(0, 2).join('/');

function isPureSdkModuleDir(packDir, entry, excludedModules) {
  if (entry && excludedModules.has(entry)) return false;
  const manifestPath = join(packDir, 'module.ts');
  if (!existsSync(manifestPath)) return false;
  const manifest = readFileSync(manifestPath, 'utf8');
  if (!manifest.includes('@linearbits/sdk')) return false;
  const specs = importSpecifiers(manifest);
  if (specs.some((s) => s.startsWith('@erp/') || s.startsWith('@/'))) return false;
  for (const file of sourceFiles(packDir)) {
    if (IS_TEST_FILE.test(file)) continue;
    const text = readFileSync(file, 'utf8');
    const fileSpecs = importSpecifiers(text);
    if (fileSpecs.some((s) => s.startsWith('@erp/'))) return false;
  }
  return true;
}

/** Every disallowed import under `root`, as `{ file, specifier, reason }`. */
export function extensionImportViolations(root = MODULES_DIR, options = {}) {
  if (!existsSync(root)) return [];
  const allowed = options.allowedPackages ?? ALLOWED_PACKAGES;
  const allowedTest = options.allowedTestPackages ?? ALLOWED_TEST_PACKAGES;
  const excludedModules = new Set(options.excludedModules ?? []);
  const enforcePureCheck = options.checkPureSdk ?? (existsSync(join(root, '..', '..', 'package.json')) && root.endsWith(`${sep}src${sep}modules`));
  const violations = [];
  for (const entry of moduleFolders(root)) {
    const packDir = join(root, entry);
    const enforceStrictSdkOnly = !enforcePureCheck || isPureSdkModuleDir(packDir, entry, excludedModules);
    for (const file of sourceFiles(packDir)) {
      const isTestFile = IS_TEST_FILE.test(file);
      for (const specifier of importSpecifiers(readFileSync(file, 'utf8'))) {
        const where = relative(root, file).split(sep).join('/');
        if (specifier.startsWith('.')) {
          const target = resolve(dirname(file), specifier);
          const outsideOwn = target !== packDir && !target.startsWith(`${packDir}${sep}`);
          if (outsideOwn) {
            const targetModule = moduleOf(relative(resolve(root), target).split(sep).join('/'));
            const insideOtherModule =
              target.startsWith(`${resolve(root)}${sep}`) && targetModule !== entry;
            if (enforceStrictSdkOnly || insideOtherModule) {
              violations.push({
                file: where,
                specifier,
                reason: insideOtherModule
                  ? `imports sibling module "${targetModule}"`
                  : 'reaches outside its own module folder',
              });
            }
          }
        } else if (specifier.startsWith('@/modules/')) {
          const targetModule = moduleOf(specifier.slice('@/modules/'.length));
          if (targetModule && targetModule !== entry) {
            violations.push({
              file: where,
              specifier,
              reason: `imports sibling module "${targetModule}"`,
            });
          }
        } else if (enforceStrictSdkOnly && !allowedPackage(specifier, allowed, allowedTest, isTestFile)) {
          violations.push({
            file: where,
            specifier,
            reason: `is not one of ${allowed.join(', ')}`,
          });
        }
      }
    }
  }
  return violations;
}

export function runExtensionIsolationGate({
  root = MODULES_DIR,
  allowedPackages = ALLOWED_PACKAGES,
  allowedTestPackages = ALLOWED_TEST_PACKAGES,
  excludedModules = [],
  checkPureSdk,
} = {}) {
  const violations = extensionImportViolations(root, {
    allowedPackages,
    allowedTestPackages,
    excludedModules,
    checkPureSdk,
  });
  if (!violations.length) {
    console.log(
      '✓ platform modules stay isolated from siblings and pure SDK modules import only @linearbits/sdk',
    );
    return true;
  }
  console.error(`✗ ${violations.length} module import(s) break isolation:\n`);
  for (const { file, specifier, reason } of violations) {
    console.error(`  src/modules/${file}: "${specifier}" ${reason}`);
  }
  console.error(
    '\nUse usePlatformHost() for app services. If a module needs something the host does\n' +
      'not offer, propose an addition to @linearbits/sdk (docs/EXTENDING.md).\n' +
      'A module that needs another npm dependency ships as an external pack.',
  );
  process.exit(1);
}

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
) {
  runExtensionIsolationGate();
}
