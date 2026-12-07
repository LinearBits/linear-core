import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { walkFiles } from '../lib/walkFiles.mjs';

const IMPORT_RE =
  /(?:import|export)\b[^;'"]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)|\bimport\s*['"]([^'"]+)['"]|@import\s+(?:url\(\s*)?['"]([^'"]+)['"]/g;
const IS_TEST = /(?:\.test\.|\.spec\.|(?:^|\/)__tests__\/)/;

export function runStylesCharterGate({
  rootDir,
  srcDir = join(rootDir, 'src'),
  stylesDir = join(srcDir, 'styles'),
  layersConfig,
  globalStylesheets = {},
  layerImportBaseline = {},
}) {
  const { SHELL_FEATURES, SURFACE_SLICE_DIRS, UNIVERSAL_LAYERS } = layersConfig;
  const SLICES_BY_DEPTH = [...SHELL_FEATURES].sort((a, b) => b.length - a.length);
  const SURFACE_PREFIXES = Object.entries(SURFACE_SLICE_DIRS).sort(([a], [b]) => b.length - a.length);
  const relPath = (file) => relative(rootDir, file).replace(/\\/g, '/');
  const srcRelOf = (file) => relative(srcDir, file).replace(/\\/g, '/');

  function resolveTarget(spec, fileDir) {
    let abs;
    if (spec.startsWith('@/')) abs = join(srcDir, spec.slice(2));
    else if (spec.startsWith('./') || spec.startsWith('../')) abs = resolve(fileDir, spec);
    else return null;
    const rel = relative(srcDir, abs);
    if (rel.startsWith('..')) return null;
    return rel.replace(/\\/g, '/');
  }

  function ownerOf(srcRel) {
    let within = null;
    if (srcRel.startsWith('shell/')) {
      within = srcRel.slice('shell/'.length);
    } else {
      for (const [surfaceDir, slicePrefix] of SURFACE_PREFIXES) {
        if (srcRel.startsWith(`${surfaceDir}/`)) {
          within = `${slicePrefix}${srcRel.slice(surfaceDir.length)}`;
          break;
        }
      }
    }
    if (within !== null) {
      const slice = SLICES_BY_DEPTH.find((candidate) => within.startsWith(`${candidate}/`));
      return slice ? `shell/${slice}` : 'shell';
    }
    return srcRel.includes('/') ? srcRel.split('/')[0] : 'src (app entry)';
  }

  const failures = [];
  for (const name of Object.keys(globalStylesheets)) {
    if (!existsSync(join(stylesDir, name))) {
      failures.push(`GLOBAL_STYLESHEETS names ${name}, which is not in src/styles`);
    }
  }
  for (const rel of Object.keys(layerImportBaseline)) {
    if (!existsSync(join(rootDir, rel))) {
      failures.push(`LAYER_IMPORT_BASELINE names ${rel}, which is not on disk`);
    }
  }

  const globalSheets = readdirSync(stylesDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.css'))
    .map((entry) => entry.name)
    .sort();
  const ownersBySheet = new Map(globalSheets.map((name) => [name, new Set()]));

  for (const file of walkFiles(srcDir, (_p, name) => /\.(tsx?|css)$/.test(name))) {
    const srcRel = srcRelOf(file);
    if (IS_TEST.test(srcRel)) continue;
    const owner = ownerOf(srcRel);
    if (owner === 'styles') continue;

    const text = readFileSync(file, 'utf8');
    IMPORT_RE.lastIndex = 0;
    let match;
    while ((match = IMPORT_RE.exec(text)) != null) {
      const spec = match[1] || match[2] || match[3] || match[4];
      if (!spec) continue;
      const target = resolveTarget(spec, dirname(file));
      if (!target?.startsWith('styles/')) continue;
      const sheet = target.slice('styles/'.length);
      ownersBySheet.get(sheet)?.add(owner);
    }
  }

  for (const [sheet, owners] of ownersBySheet) {
    const reason = globalStylesheets[sheet];
    if (reason && owners.size >= 2) {
      failures.push(
        `src/styles/${sheet} now has ${owners.size} owners (${[...owners].sort().join(', ')}) — ` +
          'it passes on its own; drop its GLOBAL_STYLESHEETS entry',
      );
      continue;
    }
    if (reason || owners.size >= 2) continue;
    const where = owners.size === 1 ? `only owner is src/${[...owners][0]}` : 'no importer at all';
    failures.push(
      `src/styles/${sheet} is not a shared stylesheet — ${where}. ` +
        'Move it next to its owner, or add a GLOBAL_STYLESHEETS entry saying why it is global.',
    );
  }

  const escapingImports = new Map();
  for (const file of walkFiles(stylesDir, (_p, name) => /\.(tsx?|css)$/.test(name))) {
    const srcRel = srcRelOf(file);
    if (IS_TEST.test(srcRel)) continue;
    const text = readFileSync(file, 'utf8');
    IMPORT_RE.lastIndex = 0;
    let match;
    while ((match = IMPORT_RE.exec(text)) != null) {
      const spec = match[1] || match[2] || match[3] || match[4];
      if (!spec) continue;
      const target = resolveTarget(spec, dirname(file));
      if (!target) continue;
      const targetLayer = target.split('/')[0];
      if (UNIVERSAL_LAYERS.includes(targetLayer)) continue;
      const found = escapingImports.get(relPath(file)) ?? [];
      found.push(spec);
      escapingImports.set(relPath(file), found);
    }
  }

  for (const [rel, specs] of escapingImports) {
    const allowed = layerImportBaseline[rel] ?? 0;
    if (specs.length <= allowed) continue;
    for (const spec of specs.slice(allowed)) {
      failures.push(
        `${rel} imports ${spec} — src/styles is a universal layer and must never import out of itself`,
      );
    }
  }

  for (const [rel, allowed] of Object.entries(layerImportBaseline)) {
    const actual = escapingImports.get(rel)?.length ?? 0;
    if (actual < allowed) {
      failures.push(
        `LAYER_IMPORT_BASELINE for ${rel} is stale: allows ${allowed}, found ${actual} — ` +
          'lower it in scripts/gates/check-styles-charter.mjs',
      );
    }
  }

  if (failures.length) {
    console.error('✗ src/styles charter violated:');
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
  }

  console.log(
    `✓ src/styles charter holds (${globalSheets.length} stylesheets, ` +
      `${Object.keys(globalStylesheets).length} declared global, no imports out of the layer).`,
  );
  return true;
}
