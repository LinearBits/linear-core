import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { walkFiles } from '../lib/walkFiles.mjs';

const IMPORT_RE =
  /(?:import|export)\b[^;'"]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)|\bimport\s*['"]([^'"]+)['"]/g;
const IS_TEST = /(?:\.test\.|\.spec\.|(?:^|\/)__tests__\/)/;

function sliceOf(srcRel, slicesByDepth, surfacePrefixes) {
  let normalized = null;
  if (srcRel.startsWith('shell/')) {
    normalized = srcRel.slice('shell/'.length);
  } else {
    for (const [surfaceDir, slicePrefix] of surfacePrefixes) {
      if (srcRel === surfaceDir || srcRel.startsWith(`${surfaceDir}/`)) {
        normalized = `${slicePrefix}${srcRel.slice(surfaceDir.length)}`;
        break;
      }
    }
  }
  if (!normalized) return null;
  return (
    slicesByDepth.find((slice) => normalized === slice || normalized.startsWith(`${slice}/`)) ??
    null
  );
}

function resolveTarget(srcDir, spec, fileDir, sealedAppNames, sealedApps) {
  let abs;
  const app = sealedAppNames.find(
    (name) => spec === sealedApps[name].alias || spec.startsWith(`${sealedApps[name].alias}/`),
  );
  if (spec.startsWith('@/')) abs = join(srcDir, spec.slice(2));
  else if (app)
    abs = join(srcDir, sealedApps[app].root, spec.slice(sealedApps[app].alias.length + 1));
  else if (spec.startsWith('./') || spec.startsWith('../')) abs = resolve(fileDir, spec);
  else return null;
  const rel = relative(srcDir, abs);
  if (rel.startsWith('..')) return null;
  return rel.replace(/\\/g, '/');
}

/**
 * Counts how many non-test files in each slice import at least one file in
 * another slice (`"from -> to": count`).
 */
export function measureSliceEdgeFileCounts(srcDir, layersConfig) {
  const { SEALED_APP_NAMES, SEALED_APPS, SHELL_FEATURES, SURFACE_SLICE_DIRS } = layersConfig;
  const slicesByDepth = [...SHELL_FEATURES].sort((a, b) => b.length - a.length);
  const surfacePrefixes = Object.entries(SURFACE_SLICE_DIRS).sort(
    ([a], [b]) => b.length - a.length,
  );
  const edgeFiles = new Map();

  for (const file of walkFiles(
    srcDir,
    (_path, name) => /\.(ts|tsx)$/.test(name) && !name.endsWith('.d.ts'),
    { skipDirs: ['node_modules', '_generated'] },
  )) {
    const srcRel = relative(srcDir, file).replace(/\\/g, '/');
    if (IS_TEST.test(srcRel)) continue;
    const fromSlice = sliceOf(srcRel, slicesByDepth, surfacePrefixes);
    if (!fromSlice) continue;
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(IMPORT_RE)) {
      const spec = match[1] || match[2] || match[3];
      if (!spec) continue;
      const targetRel = resolveTarget(srcDir, spec, dirname(file), SEALED_APP_NAMES, SEALED_APPS);
      if (!targetRel) continue;
      const toSlice = sliceOf(targetRel, slicesByDepth, surfacePrefixes);
      if (toSlice && fromSlice !== toSlice) {
        const key = `${fromSlice} -> ${toSlice}`;
        if (!edgeFiles.has(key)) edgeFiles.set(key, new Set());
        edgeFiles.get(key).add(srcRel);
      }
    }
  }
  return Object.fromEntries([...edgeFiles].map(([edge, files]) => [edge, files.size]));
}

export function runSliceCyclesGate({
  srcDir,
  layersConfig,
  layersHint = 'layers.mjs',
  argv = process.argv,
  log = console.log,
  error = console.error,
}) {
  const { checkBidirectionalSliceEdges, SHELL_SLICE_BIDIRECTIONAL_DEBT, SHELL_SLICE_EDGES } =
    layersConfig;
  const edgeFileCounts = measureSliceEdgeFileCounts(srcDir, layersConfig);

  if (argv.includes('--print-debt')) {
    const edgeSet = new Set(SHELL_SLICE_EDGES);
    const pairs = [];
    for (const edge of edgeSet) {
      const [a, b] = edge.split(' -> ');
      if (a && b && a < b && edgeSet.has(`${b} -> ${a}`)) {
        pairs.push([
          `${a} <-> ${b}`,
          edgeFileCounts[`${a} -> ${b}`] ?? 0,
          edgeFileCounts[`${b} -> ${a}`] ?? 0,
        ]);
      }
    }
    pairs.sort(([x], [y]) => x.localeCompare(y));
    for (const [pair, aToB, bToA] of pairs) {
      log(`  '${pair}': { aToB: ${aToB}, bToA: ${bToA} },`);
    }
    return true;
  }

  const { newPairs, problems } = checkBidirectionalSliceEdges({
    edges: SHELL_SLICE_EDGES,
    debt: SHELL_SLICE_BIDIRECTIONAL_DEBT,
    edgeFileCounts,
  });

  let bad = false;
  if (newPairs.length) {
    bad = true;
    error(`\n✗ ${newPairs.length} new bidirectional shell slice cycle(s):\n`);
    for (const { pair, aToB, bToA } of newPairs) {
      error(`  ${pair}  (${aToB ?? '?'} <-> ${bToA ?? '?'} importing files)`);
    }
    error(
      '\n  Break the cycle by extracting shared code down to lib/store/components/hooks/platform instead of adding bidirectional edges.\n',
    );
  }
  if (problems.length) {
    bad = true;
    error(`\n✗ ${problems.length} SHELL_SLICE_BIDIRECTIONAL_DEBT entry(ies) out of step:\n`);
    for (const p of problems) {
      if (p.kind === 'stale') {
        error(
          `  ${p.pair}   one direction is gone — delete this entry from SHELL_SLICE_BIDIRECTIONAL_DEBT`,
        );
      } else if (p.kind === 'grew') {
        error(
          `  ${p.pair}   grew from (${p.recorded.aToB}, ${p.recorded.bToA}) to (${p.measured.aToB}, ${p.measured.bToA}) — shrink-only`,
        );
      } else {
        error(
          `  ${p.pair}   shrank from (${p.recorded.aToB}, ${p.recorded.bToA}) to (${p.measured.aToB}, ${p.measured.bToA}) — lower recorded counts in ${layersHint}`,
        );
      }
    }
    error('');
  }

  if (bad) return false;
  const pairCount = Object.keys(SHELL_SLICE_BIDIRECTIONAL_DEBT).length;
  log(`✓ slice cycle ratchet clean (${pairCount} bidirectional pair(s), shrinking)`);
  return true;
}
