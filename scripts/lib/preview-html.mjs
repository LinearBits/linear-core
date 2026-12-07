import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const DISPLAY_META = {
  'arch-tools': {
    title: 'Architecture Tools',
    runtime: 'Zero-dep Node ESM (devOnly)',
    category: 'Tooling',
  },
  'credentials-contracts': {
    title: 'Credentials Contracts',
    runtime: 'Zero-dep Node ESM + Solidity',
    category: 'Contracts',
  },
  design: {
    title: 'Design System',
    runtime: 'React 18 / 19 + CSS Tokens',
    category: 'UI Kit',
  },
  realtime: {
    title: 'Realtime Relay Client',
    runtime: 'React 18 / 19 + WebSocket',
    category: 'Realtime',
  },
  sdk: {
    title: 'Platform SDK',
    runtime: 'React 18 / 19 + Module/Addon SDK',
    category: 'SDK',
  },
  shared: {
    title: 'Shared Contracts & Helpers',
    runtime: 'TypeScript / React / React Native',
    category: 'Foundation',
  },
};

export function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

export function extractPublicExports(sourceText) {
  const symbols = new Set();
  for (const match of sourceText.matchAll(/\bexport\s+(?:type\s+)?\{([^}]+)\}/g)) {
    for (const part of match[1].split(',')) {
      const cleaned = part
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/\/\/[^\n]*/g, '')
        .replace(/^\s*type\s+/, '')
        .trim();
      if (!cleaned) continue;
      const asParts = cleaned.split(/\s+as\s+/);
      const exported = (asParts[1] ?? asParts[0]).trim();
      if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(exported)) symbols.add(exported);
    }
  }
  for (const match of sourceText.matchAll(
    /\bexport\s+(?:declare\s+)?(?:async\s+)?(?:function|const|let|var|class|interface|type|enum)\s+([A-Za-z_$][A-Za-z0-9_$]*)/g,
  )) {
    symbols.add(match[1]);
  }
  for (const match of sourceText.matchAll(
    /\bexport\s+\*\s+(?:as\s+([A-Za-z_$][A-Za-z0-9_$]*)\s+)?from\s+['"]([^'"]+)['"]/g,
  )) {
    symbols.add(match[1] ? `* as ${match[1]}` : `* from ${match[2]}`);
  }
  return [...symbols].sort((a, b) => a.localeCompare(b, 'en'));
}

export function collectPackageSurface(entry) {
  const candidates = [
    join(entry.dir, 'src', 'index.ts'),
    join(entry.dir, 'src', 'index.tsx'),
    join(entry.dir, 'src', 'index.mjs'),
    join(entry.dir, 'src', 'verify.mjs'),
  ];
  const entryFile = candidates.find((p) => existsSync(p)) ?? null;
  const entrySymbols = entryFile ? extractPublicExports(readFileSync(entryFile, 'utf8')) : [];
  const readmePath = join(entry.dir, 'README.md');
  const readme = existsSync(readmePath) ? readFileSync(readmePath, 'utf8').trim() : '';
  return { entrySymbols, readme, exportKeys: Object.keys(entry.exports ?? {}) };
}

const SHARED_STYLES = `
  :root {
    color-scheme: light dark;
    --bg: #f8fafc; --surface: #ffffff; --surface-alt: #f1f5f9;
    --border: #e2e8f0; --text: #0f172a; --muted: #475569;
    --accent: #0f766e; --badge-bg: #ecfeff; --badge-text: #0f766e;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #0b1120; --surface: #111827; --surface-alt: #1e293b;
      --border: #1e293b; --text: #f8fafc; --muted: #94a3b8;
      --accent: #2dd4bf; --badge-bg: #134e4a; --badge-text: #99f6e4;
    }
  }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: var(--bg); color: var(--text); line-height: 1.55; }
  main { max-width: 1120px; margin: 0 auto; padding: 2.5rem 1.25rem 4rem; }
  header { margin-bottom: 2rem; }
  header h1 { margin: 0 0 0.5rem; font-size: clamp(1.75rem, 3vw, 2.35rem); letter-spacing: -0.02em; }
  header p { margin: 0; color: var(--muted); max-width: 74ch; }
  code, pre { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
  pre { background: var(--surface-alt); border: 1px solid var(--border); border-radius: 10px; padding: 0.9rem 1rem; overflow-x: auto; font-size: 0.85rem; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 1.25rem; }
  .card, .section { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 1.25rem; }
  .card { display: flex; flex-direction: column; gap: 0.75rem; }
  .section { margin-bottom: 1.25rem; }
  .section h2 { margin: 0 0 0.75rem; font-size: 1.05rem; }
  .card-head { display: flex; justify-content: space-between; align-items: baseline; gap: 0.75rem; flex-wrap: wrap; }
  .card-head h2 { margin: 0; font-size: 1.15rem; }
  .card-head h2 a { color: inherit; text-decoration: none; }
  .card-head h2 a:hover { color: var(--accent); }
  .meta { font-size: 0.78rem; color: var(--muted); white-space: nowrap; }
  .pkg { margin: 0; font-size: 0.82rem; color: var(--muted); }
  .desc { margin: 0; font-size: 0.92rem; color: var(--text); flex: 1; }
  .pills, .symbol-grid { display: flex; flex-wrap: wrap; gap: 0.4rem; }
  .pill { font-size: 0.75rem; padding: 0.2rem 0.55rem; border-radius: 999px; border: 1px solid var(--border); color: var(--text); text-decoration: none; background: var(--surface-alt); }
  .pill-accent { background: var(--badge-bg); color: var(--badge-text); border-color: transparent; font-weight: 600; }
  a.pill:hover { border-color: var(--accent); color: var(--accent); }
  .card-foot { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; padding-top: 0.5rem; border-top: 1px solid var(--border); font-size: 0.88rem; }
  .primary { color: var(--accent); font-weight: 600; text-decoration: none; }
  .secondary { color: var(--muted); text-decoration: none; }
  .primary:hover, .secondary:hover { text-decoration: underline; }
  table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
  th, td { text-align: left; padding: 0.5rem 0.65rem; border-bottom: 1px solid var(--border); vertical-align: top; }
  th { color: var(--muted); font-weight: 600; }
  .nav { display: flex; gap: 0.6rem; flex-wrap: wrap; margin-bottom: 1.5rem; align-items: center; }
`;

export function renderHubHtml(packages, surfacesBySlug = new Map()) {
  const cards = packages
    .map((entry) => {
      const display = DISPLAY_META[entry.slug] ?? {
        title: entry.slug,
        runtime: 'ESM',
        category: 'Library',
      };
      const surface = surfacesBySlug.get(entry.slug) ?? {
        entrySymbols: [],
        exportKeys: Object.keys(entry.exports ?? {}),
      };
      const peerCount = Object.keys(entry.peerDependencies ?? {}).length;
      const badges = [
        `<span class="pill pill-accent">${escapeHtml(display.category)}</span>`,
        `<span class="pill">${escapeHtml(display.runtime)}</span>`,
        `<span class="pill">${surface.exportKeys.length} export${surface.exportKeys.length === 1 ? '' : 's'}</span>`,
        `<span class="pill">${peerCount} peer${peerCount === 1 ? '' : 's'}</span>`,
      ].join('\n          ');

      return `      <article class="card">
        <div class="card-head">
          <h2><a href="./${encodeURIComponent(entry.slug)}/index.html">${escapeHtml(display.title)}</a></h2>
          <span class="meta">v${escapeHtml(entry.version)} · ${escapeHtml(entry.license || 'MIT')}</span>
        </div>
        <p class="pkg"><code>${escapeHtml(entry.packageName)}</code></p>
        <p class="desc">${escapeHtml(entry.description)}</p>
        <div class="pills">
          ${badges}
        </div>
        <div class="card-foot">
          <a class="primary" href="./${encodeURIComponent(entry.slug)}/index.html">API &amp; Exports →</a>
          <a class="secondary" href="${escapeHtml(entry.homepage)}" target="_blank" rel="noreferrer">README ↗</a>
        </div>
      </article>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>LinearBits Core — Catalog &amp; API Hub</title>
  <style>${SHARED_STYLES}</style>
</head>
<body>
  <main>
    <header>
      <h1>LinearBits Core — Catalog &amp; API Hub</h1>
      <p>MIT-licensed foundational UI primitives, shared contracts, realtime client, SDK, credential verifier, and architecture tooling built from <code>linear-core</code> (${packages.length} packages).</p>
    </header>
    <section class="grid">
${cards}
    </section>
  </main>
</body>
</html>
`;
}

export function renderPackagePageHtml(entry, surface, allPackages) {
  const display = DISPLAY_META[entry.slug] ?? {
    title: entry.slug,
    runtime: 'ESM',
    category: 'Library',
  };
  const navLinks = allPackages
    .map((other) => {
      const otherTitle = DISPLAY_META[other.slug]?.title ?? other.slug;
      const cls = other.slug === entry.slug ? 'pill pill-accent' : 'pill';
      return `<a class="${cls}" href="../${encodeURIComponent(other.slug)}/index.html">${escapeHtml(otherTitle)}</a>`;
    })
    .join('\n      ');

  const exportRows = Object.entries(entry.exports ?? {})
    .map(([subpath, target]) => {
      const targetStr =
        typeof target === 'string'
          ? target
          : Object.entries(target)
              .map(([k, v]) => `${k}: ${v}`)
              .join(' · ');
      return `        <tr><td><code>${escapeHtml(subpath)}</code></td><td><code>${escapeHtml(targetStr)}</code></td></tr>`;
    })
    .join('\n');

  const peerRows = Object.entries(entry.peerDependencies ?? {})
    .map(([dep, range]) => `        <tr><td><code>${escapeHtml(dep)}</code></td><td><code>${escapeHtml(range)}</code></td></tr>`)
    .join('\n');

  const symbolChips =
    surface.entrySymbols.length > 0
      ? surface.entrySymbols.map((sym) => `<code class="pill">${escapeHtml(sym)}</code>`).join('\n        ')
      : '<span class="meta">No barrel symbols extracted from root entrypoint.</span>';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(display.title)} (${escapeHtml(entry.packageName)}) — LinearBits Core</title>
  <style>${SHARED_STYLES}</style>
</head>
<body>
  <main>
    <nav class="nav" aria-label="Package navigation">
      <a class="pill" href="../index.html">← All Core Packages</a>
      ${navLinks}
    </nav>
    <header>
      <h1>${escapeHtml(display.title)}</h1>
      <p><code>${escapeHtml(entry.packageName)}</code> · v${escapeHtml(entry.version)} · ${escapeHtml(entry.license || 'MIT')} · ${escapeHtml(display.runtime)}</p>
      <p style="margin-top: 0.5rem;">${escapeHtml(entry.description)}</p>
    </header>
    <section class="section" id="exports">
      <h2>Package Exports (${Object.keys(entry.exports ?? {}).length})</h2>
      <table>
        <thead><tr><th>Subpath</th><th>Target</th></tr></thead>
        <tbody>
${exportRows}
        </tbody>
      </table>
    </section>
    <section class="section" id="symbols">
      <h2>Root Entrypoint Symbols (${surface.entrySymbols.length})</h2>
      <div class="symbol-grid">
        ${symbolChips}
      </div>
    </section>
    <section class="section" id="peers">
      <h2>Peer Dependencies</h2>
      ${
        peerRows
          ? `<table><thead><tr><th>Package</th><th>Range</th></tr></thead><tbody>\n${peerRows}\n</tbody></table>`
          : '<p class="meta">Zero peer dependencies.</p>'
      }
    </section>
    <section class="section" id="readme">
      <h2>README</h2>
      <pre><code>${escapeHtml(surface.readme)}</code></pre>
    </section>
  </main>
</body>
</html>
`;
}
