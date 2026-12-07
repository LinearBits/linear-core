import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

export const REQUIRED_OSS_FILES = [
  'LICENSE',
  'ATTRIBUTIONS.md',
  'CONTRIBUTING.md',
  'CODE_OF_CONDUCT.md',
  'SECURITY.md',
  '.github/CODEOWNERS',
  'docs/EXTENDING.md',
  'docs/README.md',
];

export const EXCLUDED_EXPORT_PATHS = [
  '.railway',
  '.railwayignore',
  '.local',
  'Claude outputs',
  'agent-queue',
  'output',
  'backend/private/books',
  'backend/private/memory-language',
  'backend/cmd/server/railway_contract_test.go',
  'docs/ACQUISITION.md',
  'docs/LAUNCH_STATE.md',
  'docs/MAINTAINERS.md',
  'docs/MONETIZATION_PLAYBOOK.md',
  'docs/ONBOARDING.md',
  'scripts/assets-remote-proof.mjs',
  'scripts/assets-remote-proof.test.mjs',
  'scripts/check-launch-state.mjs',
  'scripts/check-launch-state.test.mjs',
  'scripts/google-analytics-auth.sh',
  'scripts/ship.sh',
  'scripts/stage-app-context.sh',
  'linear-services/piston/scripts/railway-deploy.sh',
  'web/scripts/data/company-interviews/snapshot.json',
  'web/scripts/data/company-interviews/coverage.json',
  'web/src/content/companyInterviews.data.json',
  'web/src/surfaces/career/jobs/shell/hub/workSearch/assets',
];

export const DEFAULT_SOURCE_CODE_ROOTS = [
  'web/src',
  'packages/plugin-sdk/src',
  'packages/anim-runtime/src',
  'packages/anim-animations/src',
  'backend/cmd',
  'backend/internal',
  'linear-services/hocuspocus',
  'linear-services/ai-apply-worker',
];

export const DEFAULT_EXTRA_SECRET_SCAN_ROOTS = ['backend/db', '.github/workflows', 'ml'];

const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  '.local',
  'coverage',
  '.turbo',
  '.venv',
  'venv',
  '__pycache__',
]);

const CODE_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.mts', '.go', '.py']);

const SECRET_PATTERNS = [
  { name: 'private key block', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/ },
  { name: 'live Stripe secret key', re: /\b[sr]k_live_[0-9a-zA-Z]{16,}\b/ },
  {
    name: 'GitHub personal access token',
    re: /\b(?:gh[po]_[0-9a-zA-Z]{20,}|github_pat_[0-9a-zA-Z_]{20,})\b/,
  },
  { name: 'AWS access key ID', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'Slack API token', re: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/ },
];

export const DEFAULT_REFERENCE_RAILWAY_ALLOWLIST = new Set([
  'packages/shared/src/api/config.ts',
  'packages/shared/src/api/referenceHosts.ts',
]);

function isTestFile(relPath) {
  return (
    relPath.includes('.test.') ||
    relPath.includes('.spec.') ||
    relPath.endsWith('_test.go') ||
    relPath.includes('/__fixtures__/') ||
    relPath.includes('testSupport') ||
    relPath.includes('/testdata/')
  );
}

function walkDir(root, dir, visitor) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    const rel = relative(root, full).replace(/\\/g, '/');
    visitor(full, rel, entry);
    if (entry.isDirectory()) walkDir(root, full, visitor);
  }
}

export function checkOssProof(
  root,
  {
    sourceExport = false,
    assertPublicReportMigrations,
    requiredFiles = REQUIRED_OSS_FILES,
    excludedPaths = EXCLUDED_EXPORT_PATHS,
    sourceRoots = DEFAULT_SOURCE_CODE_ROOTS,
    extraSecretRoots = DEFAULT_EXTRA_SECRET_SCAN_ROOTS,
    referenceRailwayAllowlist = DEFAULT_REFERENCE_RAILWAY_ALLOWLIST,
  } = {},
) {
  const errors = [];

  for (const required of requiredFiles) {
    if (!existsSync(join(root, required))) {
      errors.push(`missing required open-source file: ${required}`);
    }
  }

  if (sourceExport) {
    if (assertPublicReportMigrations) {
      try {
        assertPublicReportMigrations(root);
      } catch (error) {
        errors.push(error.message);
      }
    }
    for (const forbidden of excludedPaths) {
      if (existsSync(join(root, forbidden))) {
        errors.push(`excluded maintainer/private path present in source export: ${forbidden}`);
      }
    }

    walkDir(root, root, (_full, rel, entry) => {
      if (entry.isDirectory()) return;
      const base = entry.name;
      if (
        base === '.DS_Store' ||
        base === '.env' ||
        base === '.env.local' ||
        /\.pem$|\.key$/i.test(base)
      ) {
        if (!rel.includes('/testdata/') && !rel.endsWith('.env.example')) {
          errors.push(`sensitive or local-only file present in source export: ${rel}`);
        }
      }
    });
  }

  for (const subRoot of sourceRoots) {
    const absSubRoot = join(root, subRoot);
    if (!existsSync(absSubRoot)) continue;
    walkDir(root, absSubRoot, (full, rel, entry) => {
      if (!entry.isFile()) return;
      const ext = rel.slice(rel.lastIndexOf('.'));
      if (!CODE_EXTS.has(ext) || isTestFile(rel)) return;
      if (statSync(full).size > 512 * 1024) return;
      const text = readFileSync(full, 'utf8');

      for (const secret of SECRET_PATTERNS) {
        if (secret.re.test(text)) errors.push(`${rel}: potential ${secret.name} detected`);
      }

      if (
        /adminEmailAllowed\([^)]*['"]linearbits\.com['"]/.test(text) ||
        /endsWith\(['"]@linearbits\.com['"]\)/.test(text)
      ) {
        errors.push(
          `${rel}: hardcoded @linearbits.com admin check (use adminEmailAllowedForProfile or PLATFORM_ADMIN_DOMAIN)`,
        );
      }

      if (/ahmed-amer-samir|ahmed\.amer\.samir|ahmed-abdelmaaboud/i.test(text)) {
        errors.push(`${rel}: personal maintainer identifier present in runtime source`);
      }

      if (
        (rel === 'web/src/content/publicProblemPreviewAssets.ts' ||
          rel === 'web/src/content/_generated/publicProblemPreviews.ts') &&
        /https:\/\/assets\.linearbits\.com/.test(text)
      ) {
        errors.push(`${rel}: hardcoded https://assets.linearbits.com URL (use relative /catalog/ paths)`);
      }

      if (!referenceRailwayAllowlist.has(rel) && /[a-z0-9-]+\.up\.railway\.app/i.test(text)) {
        errors.push(`${rel}: hardcoded *.up.railway.app host URL (use env configuration)`);
      }
    });
  }

  for (const extraRoot of extraSecretRoots) {
    const absRoot = join(root, extraRoot);
    if (!existsSync(absRoot)) continue;
    walkDir(root, absRoot, (full, rel, entry) => {
      if (!entry.isFile() || isTestFile(rel)) return;
      if (statSync(full).size > 1024 * 1024) return;
      const text = readFileSync(full, 'utf8');

      for (const secret of SECRET_PATTERNS) {
        if (secret.re.test(text)) errors.push(`${rel}: potential ${secret.name} detected`);
      }

      if (
        rel.startsWith('.github/workflows/') &&
        (rel.endsWith('.yml') || rel.endsWith('.yaml'))
      ) {
        if (/pull_request_target/.test(text) && /actions\/checkout/.test(text)) {
          errors.push(
            `${rel}: unsafe pull_request_target workflow uses actions/checkout (fork PR security risk)`,
          );
        }
      }

      if (/^backend\/db\/seeds\/.*seed.*\.sql$/i.test(rel)) {
        for (const match of text.matchAll(/\b[A-Za-z0-9._%+-]+@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g)) {
          const domain = match[1].toLowerCase();
          if (
            domain !== 'example.com' &&
            domain !== 'example.org' &&
            domain !== 'example.net' &&
            !domain.endsWith('.example') &&
            !domain.endsWith('.test')
          ) {
            errors.push(`${rel}: non-synthetic email domain "${domain}" in seed fixture`);
          }
        }
      }
    });
  }

  return errors;
}

export function runOssProofCli({ defaultRoot, argv = process.argv, ...options }) {
  const sourceExport = argv.includes('--source-export');
  const targetIdx = argv.indexOf('--root');
  const root =
    targetIdx >= 0 && argv[targetIdx + 1] ? resolve(argv[targetIdx + 1]) : defaultRoot;

  const errors = checkOssProof(root, { ...options, sourceExport });
  if (errors.length > 0) {
    console.error(`OSS-proof check failed (${errors.length}):`);
    for (const err of errors) console.error(`- ${err}`);
    process.exit(1);
  }
  console.log(
    `OSS-proof check passed (${sourceExport ? 'source-export' : 'workspace'} mode).`,
  );
}
