import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';

const IMPORT_RE =
  /(?:import\s+(?:type\s+)?[^'";]+?\s+from\s+|export\s+(?:type\s+)?[^'";]*?\s+from\s+|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g;
const EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.css'];

function tryFile(base) {
  const candidates = [
    base,
    ...EXTENSIONS.map((e) => base + e),
    ...EXTENSIONS.map((e) => join(base, 'index' + e)),
  ];
  for (const c of candidates) {
    if (existsSync(c) && !c.endsWith('/')) {
      if (EXTENSIONS.includes(extname(c)) || existsSync(c)) {
        try {
          if (readFileSync(c)) return { kind: 'file', id: resolve(c) };
        } catch {
          /* not a file */
        }
      }
    }
  }
  return null;
}

export function runBootImportsGate({
  rootDir,
  srcDir = join(rootDir, 'src'),
  sharedPackage = '@linearbits/shared',
  sharedRoot,
  entries = [resolve(srcDir, 'main.tsx'), resolve(srcDir, 'App.tsx')],
  forbidden = [],
}) {
  function resolveImport(fromFile, spec) {
    if (spec.startsWith('@/')) return tryFile(join(srcDir, spec.slice(2)));
    if (spec.startsWith('.')) return tryFile(resolve(dirname(fromFile), spec));
    if (sharedRoot && spec === sharedPackage) return tryFile(join(sharedRoot, 'index'));
    if (sharedRoot && spec.startsWith(`${sharedPackage}/`)) {
      return tryFile(join(sharedRoot, spec.slice(sharedPackage.length + 1)));
    }
    return { kind: 'external', id: spec };
  }

  const queue = [...entries];
  const seen = new Set();
  const hits = [];

  while (queue.length) {
    const file = queue.pop();
    if (!file || seen.has(file)) continue;
    seen.add(file);

    for (const rule of forbidden) {
      if (rule.re.test(file)) hits.push({ file, label: rule.label, via: 'module' });
    }
    if (!/\.(tsx?|jsx?|mjs)$/.test(file)) continue;
    let text;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }

    const code = text
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '')
      .replace(/(?:import|export)\s+type\b[\s\S]*?\bfrom\s*['"][^'"]+['"];?/g, '');

    IMPORT_RE.lastIndex = 0;
    let m;
    while ((m = IMPORT_RE.exec(code))) {
      const statement = m[0];
      const spec = m[1];
      if (spec.includes('?') || spec.startsWith('virtual:')) continue;

      for (const rule of forbidden) {
        if (rule.re.test(spec)) {
          hits.push({ file, label: rule.label, via: `import ${spec}` });
        }
      }
      if (/import\s*\(/.test(statement)) continue;
      const resolved = resolveImport(file, spec);
      if (resolved?.kind === 'file') queue.push(resolved.id);
    }
  }

  if (hits.length) {
    console.error('✗ Boot import graph still reaches heavy modules:');
    for (const h of hits) {
      console.error(
        `  - ${relative(rootDir, h.file)} → ${h.label}${h.via !== 'module' ? ` (${h.via})` : ''}`,
      );
    }
    process.exit(1);
  }

  console.log(
    `✓ Boot import graph clean (${seen.size} modules from main/App; no registry/animations/theme CSS/runtime barrel).`,
  );
  return { seen, hits };
}
