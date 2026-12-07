#!/usr/bin/env node
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const repositoryRoot = fileURLToPath(new URL('..', import.meta.url));
const REPORT_MIGRATION = 'backend/db/migrations/009_platform_defaults_and_cms.sql';
const PUBLIC_REPORT_SHA = '78c3d2609d86feed7655d8b5f7503801252939080667962889880dcfe62520ad';

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function sanitizeReportMigration(bytes) {
  const checksum = sha256(bytes);
  if (checksum === PUBLIC_REPORT_SHA) return bytes;
  throw new Error('Unexpected platform report migration 009 revision. Review the export before updating its accepted digest.');
}

export function assertPublicReportMigrations(root) {
  const path = join(root, REPORT_MIGRATION);
  if (!existsSync(path) || sha256(readFileSync(path)) !== PUBLIC_REPORT_SHA) {
    throw new Error(`${REPORT_MIGRATION}: expected the public migration with disabled reports and no default recipients.`);
  }
}

function git(cwd, args, options = {}) {
  return execFileSync('git', args, { cwd, ...options });
}

function gitText(cwd, args, options = {}) {
  return git(cwd, args, { ...options, encoding: 'utf8' }).trim();
}

function childExit(child, label) {
  return new Promise((resolveExit, reject) => {
    child.once('error', reject);
    child.once('close', (code, signal) => {
      if (code === 0) resolveExit();
      else reject(new Error(`${label} failed (${signal ?? code}).`));
    });
  });
}

async function extractTree(repository, revision, destination, env) {
  mkdirSync(destination, { recursive: true });
  if (readdirSync(destination).length) {
    throw new Error(`Export directory is not empty: ${destination}`);
  }

  const archive = spawn('git', ['archive', '--format=tar', revision], {
    cwd: repository,
    env,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const extract = spawn('tar', ['--ignore-zeros', '-xf', '-', '-C', destination], {
    stdio: ['pipe', 'ignore', 'inherit'],
  });
  const results = await Promise.allSettled([
    childExit(archive, 'git archive'),
    childExit(extract, 'tar extraction'),
    pipeline(archive.stdout, extract.stdin),
  ]);
  const failure = results.find(({ status }) => status === 'rejected');
  if (failure) throw failure.reason;
}

function writeArchive(repository, revision, destination, env) {
  mkdirSync(dirname(destination), { recursive: true });
  const staging = mkdtempSync(join(dirname(destination), '.archive-'));
  try {
    const temporary = join(staging, 'source.tar.gz');
    git(repository, [
      'archive', '--format=tar.gz', '--prefix=linear-pad/', '--output', temporary, revision,
    ], { env });
    linkSync(temporary, destination);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

export async function prepareSourceExport({ repository = repositoryRoot, revision = 'HEAD', directory, archive }) {
  if (Boolean(directory) === Boolean(archive)) {
    throw new Error('Specify exactly one of --directory or --archive.');
  }
  directory = directory && resolve(directory);
  archive = archive && resolve(archive);
  if (archive && existsSync(archive)) throw new Error(`Archive already exists: ${archive}`);

  const source = gitText(repository, ['rev-parse', '--verify', '--end-of-options', `${revision}^{commit}`]);
  const format = gitText(repository, ['rev-parse', '--show-object-format']);
  const sourceObjects = gitText(repository, ['rev-parse', '--path-format=absolute', '--git-path', 'objects']);
  const scratch = mkdtempSync(join(tmpdir(), 'pad-source-tree-'));

  try {
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
    Object.assign(env, {
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_ATTR_NOSYSTEM: '1',
    });
    git(scratch, ['init', '--quiet', '--bare', '--template=', `--object-format=${format}`], { env });
    writeFileSync(join(scratch, 'objects', 'info', 'alternates'), `${sourceObjects}\n`);

    const migrationBytes = git(scratch, ['cat-file', 'blob', `${source}:${REPORT_MIGRATION}`], { env });
    const sanitized = sanitizeReportMigration(migrationBytes);

    // Use a temporary object store so a private migration checksum in an existing
    // database and the maintainer repository both continue to refer to their original bytes.
    let exported = source;
    if (!migrationBytes.equals(sanitized)) {
      git(scratch, ['read-tree', source], { env });
      const blob = gitText(scratch, ['hash-object', '-w', '--stdin'], { env, input: sanitized });
      git(scratch, ['update-index', '--cacheinfo', `100644,${blob},${REPORT_MIGRATION}`], { env });
      const tree = gitText(scratch, ['write-tree'], { env });
      const timestamp = gitText(scratch, ['show', '--no-patch', '--format=%ct', source], { env });
      const author = {
        GIT_AUTHOR_NAME: 'Linear Pad Source Export',
        GIT_AUTHOR_EMAIL: 'source-export@example.invalid',
        GIT_AUTHOR_DATE: `@${timestamp} +0000`,
        GIT_COMMITTER_NAME: 'Linear Pad Source Export',
        GIT_COMMITTER_EMAIL: 'source-export@example.invalid',
        GIT_COMMITTER_DATE: `@${timestamp} +0000`,
      };
      exported = gitText(scratch, ['commit-tree', tree, '-m', 'Linear Pad source export'], {
        env: { ...env, ...author },
      });
    }

    if (directory) {
      await extractTree(scratch, exported, directory, env);
      assertPublicReportMigrations(directory);
    } else {
      writeArchive(scratch, exported, archive, env);
    }
    return source;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({
      options: { revision: { type: 'string' }, directory: { type: 'string' }, archive: { type: 'string' } },
    });
    const revision = await prepareSourceExport(values);
    console.log(`Exported ${revision} to ${values.directory ?? values.archive}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
