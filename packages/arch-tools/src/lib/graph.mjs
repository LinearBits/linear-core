import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';

export const SOURCE_EXTS = new Set(['.ts', '.tsx', '.mts', '.js', '.jsx', '.mjs']);
const RESOLVE_EXTS = ['.ts', '.tsx', '.mts', '.mjs', '.js', '.jsx'];
const DEFAULT_SKIP_DIRS = new Set(['node_modules', 'dist', 'preview']);

/** Normalizes platform path separators to POSIX forward slashes. */
export function toPosix(p) {
  return p.replaceAll('\\', '/');
}

/** Returns true when a relative path looks like a unit, integration, or e2e test file. */
export function isTestFile(relPath) {
  return (
    /\.(?:test|spec|e2e)\.[^.]+$/.test(relPath) ||
    relPath.includes('/tests/') ||
    relPath.includes('/__tests__/')
  );
}

/**
 * Recursively collects source files sorted lexicographically while skipping
 * hidden directories, build output, and configured directory names.
 */
export function walkSources(
  dir,
  { exts = SOURCE_EXTS, skipDirs = DEFAULT_SKIP_DIRS, skipHidden = true } = {},
  out = [],
) {
  if (!existsSync(dir)) return out;
  const skip = skipDirs instanceof Set ? skipDirs : new Set(skipDirs);
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if ((skipHidden && entry.name.startsWith('.')) || skip.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSources(full, { exts, skipDirs: skip, skipHidden }, out);
    } else if (entry.isFile() && exts.has(extname(entry.name))) {
      out.push(full);
    }
  }
  return out.sort();
}

/**
 * Strips `//` and block comments while preserving line breaks and string/template
 * literals so URLs or regexes inside quotes are not truncated.
 */
export function stripCommentsPreserveLines(source) {
  let out = '';
  let i = 0;
  let state = 'code';
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (state === 'code') {
      if (ch === '/' && next === '/') {
        state = 'lineComment';
        out += '  ';
        i += 2;
        continue;
      }
      if (ch === '/' && next === '*') {
        state = 'blockComment';
        out += '  ';
        i += 2;
        continue;
      }
      if (ch === "'") state = 'single';
      else if (ch === '"') state = 'double';
      else if (ch === '`') state = 'template';
      out += ch;
      i += 1;
    } else if (state === 'lineComment') {
      if (ch === '\n') {
        state = 'code';
        out += '\n';
      } else {
        out += ' ';
      }
      i += 1;
    } else if (state === 'blockComment') {
      if (ch === '*' && next === '/') {
        state = 'code';
        out += '  ';
        i += 2;
      } else {
        out += ch === '\n' ? '\n' : ' ';
        i += 1;
      }
    } else {
      out += ch;
      if (ch === '\\' && next) {
        out += next;
        i += 2;
      } else {
        if (
          (state === 'single' && ch === "'") ||
          (state === 'double' && ch === '"') ||
          (state === 'template' && ch === '`')
        ) {
          state = 'code';
        }
        i += 1;
      }
    }
  }
  return out;
}

/**
 * Extracts unique ES module import/export/dynamic-import specifiers from source text.
 */
export function extractSpecifiers(source, { ignoreTypeOnly = false } = {}) {
  const clean = stripCommentsPreserveLines(source);
  const specs = new Set();
  const staticRe =
    /(?:^|[\n;])\s*(?:import|export)\s+(type\s+)?(?:[\s\S]*?\bfrom\s+|)['"]([^'"]+)['"]/g;
  const dynamicRe = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  for (const match of clean.matchAll(staticRe)) {
    if (ignoreTypeOnly && match[1]) continue;
    specs.add(match[2]);
  }
  for (const match of clean.matchAll(dynamicRe)) {
    specs.add(match[1]);
  }
  return [...specs];
}

function statSafeIsFile(p) {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

/**
 * Resolves a relative import/export specifier inside `boundaryRoot`, reporting
 * boundary escapes, unresolved targets, non-source assets, or the resolved path.
 */
export function resolveLocalImport(fromFile, spec, boundaryRoot) {
  const cleanSpec = spec.split('?')[0].split('#')[0];
  const base = resolve(dirname(fromFile), cleanSpec);
  const normalizedRoot = resolve(boundaryRoot);
  if (base !== normalizedRoot && !base.startsWith(`${normalizedRoot}/`)) {
    return { escapesBoundary: true };
  }
  const ext = extname(cleanSpec);
  if (ext && !SOURCE_EXTS.has(ext) && statSafeIsFile(base)) {
    return { nonSource: true };
  }
  const attempts = [];
  if (ext) {
    attempts.push(base);
    if (base.endsWith('.js')) {
      const stem = base.slice(0, -3);
      for (const candidateExt of ['.ts', '.tsx', '.mts', '.jsx']) {
        attempts.push(stem + candidateExt);
      }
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

/**
 * Returns directed strongly connected components (length > 1 or self-loop)
 * in `adj` using Tarjan's algorithm.
 */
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

/** Returns the bare npm package root (`@scope/pkg` or `pkg`) for a module specifier. */
export function packageBaseName(spec) {
  return spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
}
