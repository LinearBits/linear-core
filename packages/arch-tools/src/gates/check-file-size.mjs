import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { walkFiles } from '../lib/walkFiles.mjs';

const IS_TEST = /(?:\.test\.|\.spec\.|(?:^|\/)__tests__\/)/;

export function isExcludedFromFileSizeRatchet(rel, extraPredicates = []) {
  if (
    IS_TEST.test(rel) ||
    rel.endsWith('.d.ts') ||
    rel.includes('/_generated/') ||
    rel.startsWith('_generated/') ||
    /\.generated\.(ts|tsx)$/.test(rel) ||
    rel.startsWith('surfaces/learning/article-studio/generated/') ||
    rel.startsWith('content/') ||
    rel.startsWith('styles/themes/sources/') ||
    rel.startsWith('lib/run/harness/') ||
    /(?:Data|Catalog|Templates|Presets|Stubs|Profiles)\.ts$/.test(rel) ||
    /(?:^|\/)localAuthor[^/]*\.ts$/.test(rel) ||
    rel.includes('/illustrations/') ||
    rel.endsWith('/MemorySceneSvg.tsx') ||
    rel.endsWith('/DataStructureMemoryScene.tsx') ||
    rel.endsWith('/PatternMemoryTableaus.tsx')
  ) {
    return true;
  }
  return extraPredicates.some((fn) => fn(rel));
}

export function measureProductionFileLines(
  srcDir,
  { isExcluded = isExcludedFromFileSizeRatchet, skipDirs = ['node_modules', '_generated'] } = {},
) {
  const counts = {};
  for (const file of walkFiles(srcDir, (_path, name) => /\.(ts|tsx)$/.test(name), { skipDirs })) {
    const rel = relative(srcDir, file).replace(/\\/g, '/');
    if (isExcluded(rel)) continue;
    counts[rel] = readFileSync(file, 'utf8').split('\n').length;
  }
  return counts;
}

export function evaluateFileSizeRatchet({
  fileLines,
  ratchet = {},
  maxLines = 600,
  shrinkThreshold = 20,
}) {
  const newViolations = [];
  const grew = [];
  const shrank = [];
  const stale = [];

  for (const [rel, lines] of Object.entries(fileLines).sort(([a], [b]) => a.localeCompare(b))) {
    const recorded = ratchet[rel];
    if (recorded === undefined) {
      if (lines > maxLines) newViolations.push({ file: rel, lines, maxLines });
      continue;
    }
    if (lines > recorded) {
      grew.push({ file: rel, recorded, measured: lines });
    } else if (lines <= maxLines) {
      stale.push({ file: rel, recorded, measured: lines });
    } else if (lines <= recorded - shrinkThreshold) {
      shrank.push({ file: rel, recorded, measured: lines });
    }
  }

  for (const [rel, recorded] of Object.entries(ratchet).sort(([a], [b]) => a.localeCompare(b))) {
    if (!Object.hasOwn(fileLines, rel)) {
      stale.push({ file: rel, recorded, measured: 0 });
    }
  }

  return { newViolations, grew, shrank, stale };
}

export function runFileSizeGate({
  srcDir,
  ratchet = {},
  maxLines = 600,
  shrinkThreshold = 20,
  isExcluded = isExcludedFromFileSizeRatchet,
  ratchetFileLabel = 'fileSizeRatchet.mjs',
  argv = process.argv,
  log = console.log,
  error = console.error,
}) {
  const fileLines = measureProductionFileLines(srcDir, { isExcluded });

  if (argv.includes('--print-ratchet')) {
    const entries = Object.entries(fileLines)
      .filter(([, lines]) => lines > maxLines)
      .sort(([a], [b]) => a.localeCompare(b));
    for (const [rel, lines] of entries) {
      log(`  '${rel}': ${lines},`);
    }
    return true;
  }

  const { newViolations, grew, shrank, stale } = evaluateFileSizeRatchet({
    fileLines,
    ratchet,
    maxLines,
    shrinkThreshold,
  });
  let bad = false;

  if (newViolations.length) {
    bad = true;
    error(`\n✗ ${newViolations.length} production file(s) exceed ${maxLines} LOC:\n`);
    for (const v of newViolations) {
      error(`  ${v.file} (${v.lines} LOC > ${v.maxLines})`);
    }
    error('\n  Split into cohesive hooks, view components, and pure helpers.\n');
  }
  if (grew.length) {
    bad = true;
    error(`\n✗ ${grew.length} grandfathered file(s) grew above recorded ceiling:\n`);
    for (const g of grew) {
      error(`  ${g.file}: ${g.measured} LOC (ceiling ${g.recorded})`);
    }
    error('');
  }
  if (stale.length) {
    bad = true;
    error(
      `\n✗ ${stale.length} stale FILE_SIZE_RATCHET entry(ies) (now <= ${maxLines} LOC or deleted):\n`,
    );
    for (const s of stale) {
      error(
        `  ${s.file}: measured ${s.measured} LOC (recorded ${s.recorded}) — remove from ${ratchetFileLabel}`,
      );
    }
    error('');
  }
  if (shrank.length) {
    bad = true;
    error(
      `\n✗ ${shrank.length} FILE_SIZE_RATCHET entry(ies) shrank by >=${shrinkThreshold} LOC — lower ceiling in ${ratchetFileLabel}:\n`,
    );
    for (const s of shrank) {
      error(`  ${s.file}: ${s.measured} LOC (recorded ${s.recorded})`);
    }
    error('');
  }

  if (bad) return false;
  log(
    `✓ production file-size ratchet clean (${Object.keys(ratchet).length} grandfathered >${maxLines} LOC, shrinking)`,
  );
  return true;
}
