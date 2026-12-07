import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';

export const SOURCE_EXTS = new Set(['.ts', '.tsx', '.mts', '.js', '.jsx', '.mjs']);
const RESOLVE_EXTS = ['.ts', '.tsx', '.mts', '.mjs', '.js', '.jsx'];

export function toPosix(p) {
  return p.replaceAll('\\', '/');
}

export function walkSources(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'preview') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSources(full, out);
    } else if (entry.isFile() && SOURCE_EXTS.has(extname(entry.name))) {
      out.push(full);
    }
  }
  return out;
}

function stripComments(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

export function extractSpecifiers(content, { ignoreTypeOnly = false } = {}) {
  const stripped = stripComments(content);
  const specs = [];
  const staticPattern = /\b(?:import|export)\s+(type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  const dynamicPattern = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const match of stripped.matchAll(staticPattern)) {
    if (ignoreTypeOnly && match[1]) continue;
    specs.push(match[2]);
  }
  for (const match of stripped.matchAll(dynamicPattern)) {
    specs.push(match[1]);
  }
  return specs;
}

function statSafeIsFile(p) {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

export function resolveLocalImport(fromFile, spec, pkgRoot) {
  const base = resolve(dirname(fromFile), spec);
  if (base !== pkgRoot && !base.startsWith(`${pkgRoot}/`)) {
    return { escapesPkg: true };
  }
  const attempts = [];
  const ext = extname(base);
  if (ext) {
    attempts.push(base);
    if (base.endsWith('.js')) {
      const stem = base.slice(0, -3);
      attempts.push(`${stem}.ts`, `${stem}.tsx`, `${stem}.mts`);
    }
    if (!SOURCE_EXTS.has(ext) && statSafeIsFile(base)) {
      return { nonSource: true };
    }
  }
  if (!ext || !SOURCE_EXTS.has(ext)) {
    for (const candidateExt of RESOLVE_EXTS) attempts.push(base + candidateExt);
    for (const candidateExt of RESOLVE_EXTS) attempts.push(join(base, `index${candidateExt}`));
  }
  for (const attempt of attempts) {
    if (statSafeIsFile(attempt)) return { path: attempt };
  }
  return { unresolved: true };
}

export function findImportCycles(nodes, adj) {
  let index = 0;
  const indices = new Map();
  const lowlink = new Map();
  const onStack = new Set();
  const stack = [];
  const cycles = [];

  function strongConnect(v) {
    indices.set(v, index);
    lowlink.set(v, index);
    index += 1;
    stack.push(v);
    onStack.add(v);
    for (const w of adj.get(v) ?? []) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v), lowlink.get(w)));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v), indices.get(w)));
      }
    }
    if (lowlink.get(v) === indices.get(v)) {
      const comp = [];
      let w;
      do {
        w = stack.pop();
        onStack.delete(w);
        comp.push(w);
      } while (w !== v);
      if (comp.length > 1 || (adj.get(v) ?? []).includes(v)) cycles.push(comp.reverse());
    }
  }

  for (const v of nodes) {
    if (!indices.has(v)) strongConnect(v);
  }
  return cycles;
}
