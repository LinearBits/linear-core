import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { walkFiles } from '../lib/walkFiles.mjs';

const IS_TEST = /(?:\.test\.|\.spec\.|(?:^|\/)__tests__\/)/;

function selectorPreludes(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, ' ');
  const preludes = [];
  let cut = 0;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '{') {
      preludes.push(text.slice(cut, i));
      cut = i + 1;
    } else if (char === '}') {
      cut = i + 1;
    }
  }
  return preludes;
}

function classesInPrelude(prelude) {
  const cleaned = prelude.replace(/'[^']*'|"[^"]*"/g, "''");
  const selector = cleaned.slice(cleaned.lastIndexOf(';') + 1);
  if (selector.trimStart().startsWith('@')) return [];
  return [...selector.matchAll(/(^|[^\\\w-])\.(-?[A-Za-z_][A-Za-z0-9_-]*)/g)].map(
    (match) => match[2],
  );
}

export function runDeadCssGate({
  rootDir,
  srcDir = join(rootDir, 'src'),
  packagesDir = join(rootDir, '../packages'),
  externalSourceGroups = [],
  vendorPrefixes = [],
  deadClassBaseline = {},
  argv = process.argv,
}) {
  const relPath = (file) => relative(rootDir, file).replace(/\\/g, '/');
  const usedTokens = new Set();
  const templateHeads = new Set();

  const resolvedExternals = externalSourceGroups.map((candidates) =>
    candidates.map((candidate) => join(rootDir, candidate)).find(existsSync),
  );
  const sourceFiles = [
    ...walkFiles(srcDir, (_p, name) => /\.(tsx?|html)$/.test(name)),
    ...resolvedExternals.flatMap((path) =>
      path ? walkFiles(path, (_p, name) => /\.[jt]sx?$/.test(name)) : [],
    ),
    ...(existsSync(join(rootDir, 'index.html')) ? [join(rootDir, 'index.html')] : []),
    ...(existsSync(packagesDir)
      ? walkFiles(packagesDir, (_p, name) => /\.tsx?$/.test(name), {
          skipDirs: ['node_modules', 'dist'],
        })
      : []),
  ];

  for (const file of sourceFiles) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/[A-Za-z0-9_-]+/g)) usedTokens.add(match[0]);
    for (const match of text.matchAll(/([A-Za-z0-9_-]{3,})\$\{/g)) {
      if (/[A-Za-z]/.test(match[1])) templateHeads.add(match[1]);
    }
  }

  const headsByLength = [...templateHeads].sort((a, b) => b.length - a.length);
  const isReachable = (className) => {
    if (usedTokens.has(className)) return true;
    if (vendorPrefixes.some((prefix) => className.startsWith(prefix))) return true;
    return headsByLength.some((head) => className.startsWith(head));
  };

  const deadByFile = new Map();
  for (const file of walkFiles(srcDir, (_p, name) => name.endsWith('.css'))) {
    const rel = relPath(file);
    if (IS_TEST.test(rel)) continue;
    const defined = new Set();
    for (const prelude of selectorPreludes(readFileSync(file, 'utf8'))) {
      for (const className of classesInPrelude(prelude)) defined.add(className);
    }
    const dead = [...defined].filter((className) => !isReachable(className)).sort();
    if (dead.length) deadByFile.set(rel, dead);
  }

  if (argv.includes('--print-baseline')) {
    const entries = [...deadByFile.entries()].sort(([a], [b]) => a.localeCompare(b));
    for (const [rel, dead] of entries)
      console.log(`  '${rel}': ${dead.length}, // ${dead.join(' ')}`);
    console.log(`// total ${entries.reduce((sum, [, dead]) => sum + dead.length, 0)}`);
    return true;
  }

  const failures = [];
  for (const rel of Object.keys(deadClassBaseline)) {
    if (!existsSync(join(rootDir, rel))) {
      failures.push(`DEAD_CLASS_BASELINE names ${rel}, which is not on disk — fix or remove it`);
    }
  }
  for (const [rel, dead] of deadByFile) {
    const allowed = deadClassBaseline[rel] ?? 0;
    if (dead.length <= allowed) continue;
    for (const className of dead.slice(allowed)) {
      failures.push(`${rel}: .${className} is defined but never named by any .ts/.tsx/.html`);
    }
  }
  for (const [rel, allowed] of Object.entries(deadClassBaseline)) {
    const actual = deadByFile.get(rel)?.length ?? 0;
    if (actual < allowed) {
      failures.push(
        `${rel}: dead-class baseline is stale — allows ${allowed}, found ${actual}; ` +
          'lower it in scripts/gates/check-dead-css.mjs',
      );
    }
  }

  if (failures.length) {
    console.error('✗ Unreachable CSS classes:');
    for (const failure of failures) console.error(`  - ${failure}`);
    console.error(
      '\n  Delete the rules, or — if the class is written by something this scan cannot see —' +
        '\n  say so: add the vendor prefix to VENDOR_PREFIXES in scripts/gates/check-dead-css.mjs.',
    );
    process.exit(1);
  }

  const tracked = Object.values(deadClassBaseline).reduce((sum, count) => sum + count, 0);
  console.log(
    `✓ No new unreachable CSS classes (${tracked} tracked in ${Object.keys(deadClassBaseline).length} files).`,
  );
  return true;
}
