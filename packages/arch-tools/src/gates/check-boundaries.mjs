import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { walkFiles } from '../lib/walkFiles.mjs';
import * as defaultLayersConfig from '../lib/layers.mjs';

const IMPORT_RE =
  /(?:import|export)\b[^;'"]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)|\bimport\s*['"]([^'"]+)['"]/g;
const IS_TEST = /(?:\.test\.|\.spec\.|(?:^|\/)__tests__\/)/;

export function runBoundariesGate({
  srcDir,
  layersConfig = defaultLayersConfig,
  appEntryImporter = 'shell/routing/routes.tsx',
  knownViolations = new Set(),
  argv = process.argv,
}) {
  const {
    ACCEPTED_EDGES,
    APPS_DIR,
    buildForbiddenMap,
    buildSubLayerForbiddenMap,
    checkLayerOrder,
    checkRelocatedModules,
    COMPONENT_MODULES,
    DECLARED_SRC_DIRS,
    FORBIDDEN_COMPONENT_MODULES,
    LAYER_ALLOW,
    LAYER_CYCLE_EXCEPTIONS,
    LIB_GENERATED_DIRS,
    LIB_LOOSE_MODULES,
    LIB_MODULES,
    MODULE_DOMAINS,
    moduleFolderOf,
    RELOCATED_MODULES,
    SEALED_APP_NAMES,
    SEALED_APPS,
    sealedAppSubLayer,
    SHELL_BARREL_ONLY_ZONES,
    SHELL_FEATURE_GROUPS,
    SHELL_FEATURES,
    SHELL_SLICE_EDGES,
    slicePathOf,
    SURFACE_DOMAINS,
    SURFACE_SLICE_DIRS,
    SURFACES_DIR,
  } = layersConfig;

  const FORBIDDEN = buildForbiddenMap();
  const APP_FORBIDDEN = Object.fromEntries(
    SEALED_APP_NAMES.map((app) => [
      app,
      buildSubLayerForbiddenMap(SEALED_APPS[app].layerAllow, SEALED_APPS[app].universal),
    ]),
  );

  const appOf = (srcRel) =>
    SEALED_APP_NAMES.find(
      (app) => srcRel === SEALED_APPS[app].root || srcRel.startsWith(`${SEALED_APPS[app].root}/`),
    ) ?? null;

  const appRest = (srcRel, app) => srcRel.slice(`${SEALED_APPS[app].root}/`.length);

  const layerOf = (srcRel) => {
    const app = appOf(srcRel);
    if (app) return `${APPS_DIR}/${app}`;
    if (srcRel.startsWith(`${SURFACES_DIR}/`)) return 'shell';
    return srcRel.split('/')[0];
  };

  const SLICES_BY_DEPTH = [...SHELL_FEATURES].sort((a, b) => b.length - a.length);
  const SURFACE_PREFIXES = Object.entries(SURFACE_SLICE_DIRS).sort(([a], [b]) => b.length - a.length);

  function sliceOf(srcRel) {
    let normalized = null;
    if (srcRel.startsWith('shell/')) {
      normalized = srcRel.slice('shell/'.length);
    } else {
      for (const [surfaceDir, slicePrefix] of SURFACE_PREFIXES) {
        if (srcRel === surfaceDir || srcRel.startsWith(`${surfaceDir}/`)) {
          normalized = `${slicePrefix}${srcRel.slice(surfaceDir.length)}`;
          break;
        }
      }
    }
    if (!normalized) return null;
    return (
      SLICES_BY_DEPTH.find((slice) => normalized === slice || normalized.startsWith(`${slice}/`)) ??
      null
    );
  }

  function resolveTarget(spec, fileDir) {
    let abs;
    const app = SEALED_APP_NAMES.find(
      (name) => spec === SEALED_APPS[name].alias || spec.startsWith(`${SEALED_APPS[name].alias}/`),
    );
    if (spec.startsWith('@/')) abs = join(srcDir, spec.slice(2));
    else if (app)
      abs = join(srcDir, SEALED_APPS[app].root, spec.slice(SEALED_APPS[app].alias.length + 1));
    else if (spec.startsWith('./') || spec.startsWith('../')) abs = resolve(fileDir, spec);
    else return null;
    const rel = relative(srcDir, abs);
    if (rel.startsWith('..')) return null;
    return rel.replace(/\\/g, '/');
  }

  const dirsIn = (dir) =>
    existsSync(dir)
      ? readdirSync(dir, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => entry.name)
      : [];

  function checkDeclaredDirs() {
    const onDisk = dirsIn(srcDir);
    const declared = new Set(DECLARED_SRC_DIRS);
    return {
      undeclared: onDisk.filter((name) => !declared.has(name)),
      missing: DECLARED_SRC_DIRS.filter((name) => !onDisk.includes(name)),
    };
  }

  function checkModuleDomains() {
    const modulesDir = join(srcDir, 'modules');
    const declared = new Set(MODULE_DOMAINS);
    const stray = [];
    for (const entry of readdirSync(modulesDir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      if (!entry.isDirectory() || !declared.has(entry.name)) {
        stray.push(entry.name);
        continue;
      }
      for (const child of readdirSync(join(modulesDir, entry.name), { withFileTypes: true })) {
        if (!child.isDirectory() && !child.name.startsWith('.'))
          stray.push(`${entry.name}/${child.name}`);
      }
    }
    return stray;
  }

  function checkDeclaredApps() {
    const missingApps = SEALED_APP_NAMES.filter(
      (name) => !existsSync(join(srcDir, SEALED_APPS[name].root)),
    );
    const declaredSurfaceDomains = new Set(SURFACE_DOMAINS);
    const surfacesRoot = join(srcDir, SURFACES_DIR);
    const undeclaredApps = [];
    const looseAppFiles = [];
    if (existsSync(surfacesRoot)) {
      for (const entry of readdirSync(surfacesRoot, { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue;
        if (entry.isFile() && /\.(ts|tsx|js|jsx|css)$/.test(entry.name)) {
          looseAppFiles.push(entry.name);
          continue;
        }
        if (entry.isDirectory() && !declaredSurfaceDomains.has(entry.name)) {
          undeclaredApps.push(entry.name);
        }
      }
    }
    return { undeclaredApps, missingApps, looseAppFiles };
  }

  function checkDeclaredShellFeatures() {
    const onDisk = [];
    for (const name of dirsIn(join(srcDir, 'shell'))) {
      if (SHELL_FEATURE_GROUPS.includes(name)) {
        for (const child of dirsIn(join(srcDir, 'shell', name))) onDisk.push(`${name}/${child}`);
      } else {
        onDisk.push(name);
      }
    }
    for (const [surfaceDir, slicePrefix] of Object.entries(SURFACE_SLICE_DIRS)) {
      const abs = join(srcDir, surfaceDir);
      if (!existsSync(abs)) continue;
      if (SHELL_FEATURE_GROUPS.includes(slicePrefix)) {
        for (const child of dirsIn(abs)) onDisk.push(`${slicePrefix}/${child}`);
      } else {
        onDisk.push(slicePrefix);
      }
    }
    const declared = new Set(SHELL_FEATURES);
    const sealedRoots = new Set(SEALED_APP_NAMES.map((app) => SEALED_APPS[app].root));
    const undeclaredSurfaces = [];
    const surfacesRoot = join(srcDir, SURFACES_DIR);
    if (existsSync(surfacesRoot)) {
      for (const dom of dirsIn(surfacesRoot)) {
        for (const surf of dirsIn(join(surfacesRoot, dom))) {
          const rel = `${SURFACES_DIR}/${dom}/${surf}`;
          if (!sealedRoots.has(rel) && !(rel in SURFACE_SLICE_DIRS)) {
            undeclaredSurfaces.push(rel);
          }
        }
      }
    }
    return {
      undeclaredFeatures: [...onDisk.filter((name) => !declared.has(name)), ...undeclaredSurfaces],
      missingFeatures: SHELL_FEATURES.filter((name) => !onDisk.includes(name)),
    };
  }

  function checkBarrelOnlyZones() {
    const declared = new Set(SHELL_FEATURES);
    const unknown = [];
    for (const { slice, importers } of SHELL_BARREL_ONLY_ZONES) {
      if (!declared.has(slice)) unknown.push(`zone target src/shell/${slice}`);
      for (const importer of importers) {
        if (!declared.has(importer)) unknown.push(`zone importer src/shell/${importer}`);
      }
    }
    return unknown;
  }

  function checkDeclaredLibModules() {
    const libDir = join(srcDir, 'lib');
    const entries = readdirSync(libDir, { withFileTypes: true });
    const generated = new Set(LIB_GENERATED_DIRS);
    const dirsOnDisk = entries
      .filter((entry) => entry.isDirectory() && !generated.has(entry.name))
      .map((entry) => entry.name);
    const filesOnDisk = entries
      .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name) && !IS_TEST.test(entry.name))
      .map((entry) => entry.name);
    const declaredDirs = new Set(LIB_MODULES);
    const declaredFiles = new Set(LIB_LOOSE_MODULES);
    return {
      undeclaredLib: [
        ...dirsOnDisk.filter((name) => !declaredDirs.has(name)).map((name) => `${name}/`),
        ...filesOnDisk.filter((name) => !declaredFiles.has(name)),
      ],
      missingLib: [
        ...LIB_MODULES.filter((name) => !dirsOnDisk.includes(name)).map((name) => `${name}/`),
        ...LIB_LOOSE_MODULES.filter((name) => !filesOnDisk.includes(name)),
      ],
    };
  }

  function checkDeclaredComponentModules() {
    const componentsDir = join(srcDir, 'components');
    const entries = readdirSync(componentsDir, { withFileTypes: true });
    const dirsOnDisk = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
    const looseOnDisk = entries
      .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name) && !IS_TEST.test(entry.name))
      .map((entry) => entry.name);
    const declared = new Set(COMPONENT_MODULES);
    return {
      undeclaredComponents: [
        ...dirsOnDisk.filter((name) => !declared.has(name)).map((name) => `${name}/`),
        ...looseOnDisk,
      ],
      missingComponents: COMPONENT_MODULES.filter((name) => !dirsOnDisk.includes(name)).map(
        (name) => `${name}/`,
      ),
      forbiddenComponents: dirsOnDisk
        .filter((name) => Object.hasOwn(FORBIDDEN_COMPONENT_MODULES, name))
        .map((name) => `${name}/ — ${FORBIDDEN_COMPONENT_MODULES[name]}`),
    };
  }

  const { undeclared, missing } = checkDeclaredDirs();
  const strayModuleEntries = checkModuleDomains();
  const { undeclaredApps, missingApps, looseAppFiles } = checkDeclaredApps();
  const { undeclaredFeatures, missingFeatures } = checkDeclaredShellFeatures();
  const { undeclaredComponents, missingComponents, forbiddenComponents } =
    checkDeclaredComponentModules();
  const unknownZoneSlices = checkBarrelOnlyZones();
  const { undeclaredLib, missingLib } = checkDeclaredLibModules();

  const violations = [];
  const subLayerViolations = [];
  const appSealViolations = [];
  const crossModuleViolations = [];
  const barrelZoneViolations = [];
  const used = new Set();
  const sliceEdges = new Set();
  const layerEdgeFiles = new Map();
  const relocatedImporters = Object.fromEntries(RELOCATED_MODULES.map(({ from }) => [from, []]));
  const barrelZoneMap = new Map(
    SHELL_BARREL_ONLY_ZONES.map(({ slice, importers }) => [slice, new Set(importers)]),
  );

  for (const file of walkFiles(
    srcDir,
    (_path, name) => /\.(ts|tsx)$/.test(name) && !name.endsWith('.d.ts'),
    { skipDirs: ['node_modules', '_generated'] },
  )) {
    const srcRel = relative(srcDir, file).replace(/\\/g, '/');
    if (IS_TEST.test(srcRel)) continue;
    const srcLayer = layerOf(srcRel);
    const forbidden = FORBIDDEN[srcLayer];

    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(IMPORT_RE)) {
      const spec = m[1] || m[2] || m[3];
      if (!spec) continue;
      const targetRel = resolveTarget(spec, dirname(file));
      if (!targetRel) continue;

      const relocatedUses = relocatedImporters[targetRel.replace(/\.tsx?$/, '')];
      if (relocatedUses && targetRel.replace(/\.tsx?$/, '') !== srcRel.replace(/\.tsx?$/, '')) {
        relocatedUses.push({ file: srcRel, layer: srcLayer, spec });
      }

      const srcApp = appOf(srcRel);
      const targetApp = appOf(targetRel);

      if (targetApp && targetApp !== srcApp) {
        const isLazyRouteEdge = !srcApp && srcRel === appEntryImporter && Boolean(m[2]);
        const runtimeSubLayers = SEALED_APPS[targetApp].moduleRuntimeSubLayers;
        const isAllowedModuleRuntimeEdge =
          srcLayer === 'modules' &&
          Array.isArray(runtimeSubLayers) &&
          runtimeSubLayers.includes(sealedAppSubLayer(targetApp, appRest(targetRel, targetApp)));
        if (!isLazyRouteEdge && !isAllowedModuleRuntimeEdge) {
          appSealViolations.push({
            srcRel,
            spec,
            from: srcApp ? `${APPS_DIR}/${srcApp}` : srcLayer,
            to: `${APPS_DIR}/${targetApp}`,
          });
        }
        continue;
      }

      if (srcLayer === 'modules' && layerOf(targetRel) === 'modules') {
        const fromModule = moduleFolderOf(srcRel);
        const toModule = moduleFolderOf(targetRel);
        if (fromModule && toModule && fromModule !== toModule) {
          crossModuleViolations.push({ srcRel, spec, fromModule, toModule });
        }
        continue;
      }

      if (srcApp) {
        const { compositionRoots, pureSubLayers, sdkImports } = SEALED_APPS[srcApp];
        const rest = appRest(srcRel, srcApp);
        const viaSdk = sdkImports?.[spec];
        if (viaSdk) {
          subLayerViolations.push({
            srcRel,
            spec,
            srcLayer: `${srcApp}/${sealedAppSubLayer(srcApp, rest)}`,
            targetLayer: `${spec} (import it from ${viaSdk})`,
          });
          continue;
        }
        if (compositionRoots.includes(rest)) continue;
        const fromSub = sealedAppSubLayer(srcApp, rest);
        if (targetApp === srcApp) {
          const toSub = sealedAppSubLayer(srcApp, appRest(targetRel, srcApp));
          const subForbidden = APP_FORBIDDEN[srcApp][fromSub];
          if (subForbidden && toSub !== fromSub && subForbidden.includes(toSub)) {
            subLayerViolations.push({
              srcRel,
              spec,
              srcLayer: `${srcApp}/${fromSub}`,
              targetLayer: `${srcApp}/${toSub}`,
            });
          }
        } else if (pureSubLayers[fromSub]?.includes(layerOf(targetRel))) {
          subLayerViolations.push({
            srcRel,
            spec,
            srcLayer: `${srcApp}/${fromSub}`,
            targetLayer: layerOf(targetRel),
          });
        }
        continue;
      }

      if (!forbidden) continue;

      const fromSlice = sliceOf(srcRel);
      const toSlice = sliceOf(targetRel);
      if (fromSlice && toSlice && fromSlice !== toSlice) {
        sliceEdges.add(`${fromSlice} -> ${toSlice}`);
        const guardedImporters = barrelZoneMap.get(toSlice);
        const targetSlicePath = slicePathOf(toSlice);
        if (
          guardedImporters?.has(fromSlice) &&
          targetRel !== targetSlicePath &&
          targetRel !== `${targetSlicePath}/index` &&
          targetRel !== `${targetSlicePath}/index.ts`
        ) {
          barrelZoneViolations.push({ srcRel, spec, fromSlice, toSlice });
        }
      }

      const targetLayer = layerOf(targetRel);
      if (targetLayer === srcLayer) continue;
      const layerEdge = `${srcLayer} -> ${targetLayer}`;
      if (!layerEdgeFiles.has(layerEdge)) layerEdgeFiles.set(layerEdge, new Set());
      layerEdgeFiles.get(layerEdge).add(srcRel);
      if (!forbidden.includes(targetLayer)) continue;

      const key = `${srcRel} :: ${spec}`;
      if (ACCEPTED_EDGES.has(key)) continue;
      if (knownViolations.has(key)) {
        used.add(key);
        continue;
      }
      violations.push({ srcRel, spec, srcLayer, targetLayer });
    }
  }

  const declaredSliceEdges = new Set(SHELL_SLICE_EDGES);
  const newSliceEdges = [...sliceEdges].filter((edge) => !declaredSliceEdges.has(edge)).sort();
  const staleSliceEdges = SHELL_SLICE_EDGES.filter((edge) => !sliceEdges.has(edge));
  const stale = [...knownViolations].filter((k) => !used.has(k));
  const importingFiles = Object.fromEntries(
    [...layerEdgeFiles].map(([edge, files]) => [edge, files.size]),
  );
  const { cycles: layerCycles, exceptionProblems } = checkLayerOrder({
    allow: LAYER_ALLOW,
    exceptions: LAYER_CYCLE_EXCEPTIONS,
    importingFiles,
  });
  const { violations: relocatedViolations, problems: relocatedProblems } = checkRelocatedModules({
    relocated: RELOCATED_MODULES,
    importers: relocatedImporters,
    exists: (module) => ['.ts', '.tsx'].some((ext) => existsSync(join(srcDir, `${module}${ext}`))),
  });

  const relocatedProblemText = {
    'missing-target': (detail) => `its new home src/${detail} is not on disk — fix \`to\``,
    gone: () => 'the old path is gone — delete this entry',
    'stale-importer': (detail) =>
      `no file in ${detail} imports the old path any more — remove '${detail}' from legacyImporters (and delete the re-export with the entry once none are left)`,
  };
  const exceptionProblemText = {
    duplicate: () => 'listed twice — delete the duplicate',
    unknown: () => 'LAYER_ALLOW does not allow this edge — delete the exception',
    'not-cyclic': () => 'closes no cycle in LAYER_ALLOW, so there is nothing to except — delete it',
    stale: ({ edge }) => {
      const [from, to] = edge.split(' -> ');
      return `no file imports it any more — delete the exception and remove '${to}' from LAYER_ALLOW.${from}`;
    },
    grew: ({ recorded, measured }) =>
      `${measured} importing file(s), ${recorded} recorded — the count may only fall; move the shared code down instead of importing up`,
    shrank: ({ recorded, measured }) =>
      `${measured} importing file(s), ${recorded} recorded — lower \`files\` to ${measured}`,
  };

  let bad = false;
  const failList = (heading, items) => {
    if (!items.length) return;
    bad = true;
    console.error(`\n✗ ${items.length} ${heading}:\n`);
    for (const item of items) console.error(`  ${item}`);
    console.error('');
  };

  failList('undeclared src/ directory(ies)', undeclared.map((n) => `src/${n}`));
  failList('declared layer(s) missing from disk', missing.map((n) => `src/${n}`));
  failList('entr(ies) under src/modules outside a domain folder', strayModuleEntries.map((n) => `src/modules/${n}`));
  failList('undeclared sub-application(s) under src/surfaces', undeclaredApps.map((n) => `src/surfaces/${n}`));
  failList('SEALED_APPS entry(ies) missing from disk', missingApps.map((n) => `src/${SEALED_APPS[n].root}`));
  failList('file(s) directly in src/surfaces', looseAppFiles.map((n) => `src/surfaces/${n}`));
  if (appSealViolations.length) {
    bad = true;
    console.error(`\n✗ ${appSealViolations.length} sealed-app violation(s):\n`);
    for (const v of appSealViolations) {
      console.error(`  ${v.from} ⇏ ${v.to}   ${v.srcRel}`);
      console.error(`      imports '${v.spec}'`);
    }
    console.error('');
  }
  if (crossModuleViolations.length) {
    bad = true;
    console.error(`\n✗ ${crossModuleViolations.length} cross-module violation(s):\n`);
    for (const v of crossModuleViolations) {
      console.error(`  modules/${v.fromModule} ⇏ modules/${v.toModule}   ${v.srcRel}`);
      console.error(`      imports '${v.spec}'`);
    }
    console.error('');
  }
  failList('undeclared src/shell feature slice(s)', undeclaredFeatures.map((n) => `src/shell/${n}`));
  failList('declared shell feature(s) missing from disk', missingFeatures.map((n) => `src/shell/${n}`));
  failList('unknown barrel-only zone slice(s)', unknownZoneSlices);
  failList('undeclared src/lib module(s)', undeclaredLib.map((n) => `src/lib/${n}`));
  failList('declared src/lib module(s) missing from disk', missingLib.map((n) => `src/lib/${n}`));
  failList('forbidden src/components directory(ies)', forbiddenComponents.map((n) => `src/components/${n}`));
  failList('undeclared src/components module(s)', undeclaredComponents.map((n) => `src/components/${n}`));
  failList('declared src/components module(s) missing from disk', missingComponents.map((n) => `src/components/${n}`));
  failList('new shell slice dependency(ies)', newSliceEdges);
  failList('stale SHELL_SLICE_EDGES entry(ies)', staleSliceEdges);
  if (violations.length) {
    bad = true;
    console.error(`\n✗ ${violations.length} module-boundary violation(s):\n`);
    for (const v of violations.sort((a, b) => a.srcRel.localeCompare(b.srcRel) || a.spec.localeCompare(b.spec))) {
      console.error(`  ${v.srcLayer} ⇏ ${v.targetLayer}   ${v.srcRel}`);
      console.error(`      imports '${v.spec}'`);
    }
    console.error('');
  }
  if (subLayerViolations.length) {
    bad = true;
    console.error(`\n✗ ${subLayerViolations.length} sub-app boundary violation(s):\n`);
    for (const v of subLayerViolations) {
      console.error(`  ${v.srcLayer} ⇏ ${v.targetLayer}   ${v.srcRel}`);
      console.error(`      imports '${v.spec}'`);
    }
    console.error('');
  }
  if (barrelZoneViolations.length) {
    bad = true;
    console.error(`\n✗ ${barrelZoneViolations.length} shell barrel-only zone violation(s):\n`);
    for (const v of barrelZoneViolations) {
      console.error(`  shell/${v.fromSlice} ⇏ deep shell/${v.toSlice}   ${v.srcRel}`);
      console.error(`      imports '${v.spec}'`);
    }
    console.error('');
  }
  if (layerCycles.length) {
    bad = true;
    console.error(`\n✗ LAYER_ALLOW is not an order — ${layerCycles.length} cycle group(s):\n`);
    for (const { layers, edges } of layerCycles) {
      console.error(`  ${layers.join(' ⇄ ')}`);
      for (const edge of edges) console.error(`      ${edge}   (${importingFiles[edge] ?? 0} importing file(s))`);
    }
    console.error('');
  }
  if (exceptionProblems.length) {
    bad = true;
    console.error(`\n✗ ${exceptionProblems.length} LAYER_CYCLE_EXCEPTIONS entry(ies) out of step:\n`);
    for (const p of exceptionProblems) console.error(`  ${p.edge}   ${exceptionProblemText[p.kind](p)}`);
    console.error('');
  }
  if (relocatedViolations.length) {
    bad = true;
    console.error(`\n✗ ${relocatedViolations.length} relocated module violation(s):\n`);
    for (const v of relocatedViolations) {
      console.error(`  ${v.layer} ⇏ ${v.from}   ${v.file}`);
      console.error(`      imports '${v.spec}' — use '@/${v.to}'`);
    }
    console.error('');
  }
  if (relocatedProblems.length) {
    bad = true;
    console.error(`\n✗ ${relocatedProblems.length} RELOCATED_MODULES entry(ies) out of step:\n`);
    for (const p of relocatedProblems) console.error(`  ${p.from}   ${relocatedProblemText[p.kind](p.detail)}`);
    console.error('');
  }
  failList('stale KNOWN_VIOLATIONS entry(ies)', stale);

  if (argv.includes('--print-slice-edges')) {
    for (const edge of [...sliceEdges].sort()) console.log(`  '${edge}',`);
    process.exit(bad ? 1 : 0);
  }
  if (argv.includes('--print-layer-cycle-debt')) {
    for (const { edge } of LAYER_CYCLE_EXCEPTIONS) {
      console.log(`  ${edge}: ${importingFiles[edge] ?? 0} file(s)`);
    }
    process.exit(bad ? 1 : 0);
  }

  if (bad) process.exit(1);
  console.log(`✓ module boundaries clean (${knownViolations.size} tracked, shrinking)`);
  console.log(
    `  layer order: ${LAYER_CYCLE_EXCEPTIONS.length} upward edge(s) excepted, ${LAYER_CYCLE_EXCEPTIONS.reduce((sum, { files }) => sum + files, 0)} importing file(s), shrinking`,
  );
  return true;
}
