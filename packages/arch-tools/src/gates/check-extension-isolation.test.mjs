import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { extensionImportViolations, importSpecifiers } from './check-extension-isolation.mjs';

function fixture(files) {
  const root = mkdtempSync(join(tmpdir(), 'ext-isolation-'));
  for (const [path, text] of Object.entries(files)) {
    const full = join(root, path);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, text);
  }
  return root;
}

test('reads static, re-export, dynamic, and side-effect specifiers', () => {
  assert.deepEqual(
    importSpecifiers(`import a from 'a';
import type { B } from "b";
import './c.css';
export { d } from './d';
export * from './e';
const f = import('./f');`).sort(),
    ['./c.css', './d', './e', './f', 'a', 'b'],
  );
});

test('allows own files and the SDK, rejects core, other extensions, and packages', (t) => {
  const root = fixture({
    'workspace/acme/index.ts': `import { defineModule } from '@linearbits/sdk';
import { SectionCard } from '@linearbits/sdk/ui';
import { Puzzle } from 'lucide-react';
import { jsx } from 'react/jsx-runtime';
import './styles.css';
export { stats } from './parts/stats';`,
    'workspace/acme/index.test.tsx': `import { describe, it } from 'vitest';
import { render } from '@testing-library/react';
import { createTestPlatformHost } from '@linearbits/sdk/testing';`,
    'workspace/acme/parts/stats.tsx': `import { useAuth } from '@/platform/session/authContext';
import { helper } from '../../beta/helper';
import { other } from '../../../learning/gamma/other';
import { theme } from '../index';
import dayjs from 'dayjs';`,
    'workspace/beta/helper.ts': 'export const helper = 1;',
    'learning/gamma/other.ts': 'export const other = 1;',
  });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.deepEqual(
    extensionImportViolations(root).map(({ file, specifier }) => `${file} ${specifier}`),
    [
      'workspace/acme/parts/stats.tsx @/platform/session/authContext',
      'workspace/acme/parts/stats.tsx ../../beta/helper',
      'workspace/acme/parts/stats.tsx ../../../learning/gamma/other',
      'workspace/acme/parts/stats.tsx dayjs',
    ],
  );
});
