import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

export async function runCircularGate({
  madge,
  rootDir,
  srcDir = resolve(rootDir, 'src'),
  tsconfigPath = resolve(rootDir, 'tsconfig.json'),
  maxCycles = 0,
  animPackages = {},
  workspacePackages = [],
  excludeRegExp = [/^\.\.\//],
}) {
  let result;
  try {
    result = await madge(srcDir, {
      fileExtensions: ['ts', 'tsx'],
      tsConfig: tsconfigPath,
      detectiveOptions: { ts: { skipTypeImports: true } },
      excludeRegExp,
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }

  const skipped = result.warnings().skipped;
  const unresolvedAliases = skipped.filter((id) => id.startsWith('@/'));
  if (unresolvedAliases.length > 0) {
    console.error('✗ Madge could not resolve app path aliases:');
    for (const id of unresolvedAliases) console.error(`  ${id}`);
    process.exit(1);
  }

  const cycles = result.circular();
  const scanned = ['src'];

  for (const { dir, label } of workspacePackages) {
    if (!existsSync(dir)) continue;
    try {
      const pkgResult = await madge(dir, {
        fileExtensions: ['ts', 'tsx'],
        detectiveOptions: { ts: { skipTypeImports: true } },
      });
      cycles.push(...pkgResult.circular());
      scanned.push(label);
    } catch (error) {
      console.error(`✗ could not scan ${label}:`);
      console.error(error instanceof Error ? error.message : String(error));
      process.exit(1);
    }
  }

  for (const [pkg, dirName] of Object.entries(animPackages)) {
    const dir = resolve(rootDir, '..', 'packages', dirName, 'src');
    if (!existsSync(dir)) continue;
    try {
      const pkgResult = await madge(dir, {
        fileExtensions: ['ts', 'tsx'],
        detectiveOptions: { ts: { skipTypeImports: true } },
      });
      cycles.push(...pkgResult.circular());
      scanned.push(`@linear-anim/${pkg}`);
    } catch (error) {
      console.error(`✗ could not scan @linear-anim/${pkg}:`);
      console.error(error instanceof Error ? error.message : String(error));
      process.exit(1);
    }
  }

  const count = cycles.length;
  if (count > 0) {
    console.warn('Remaining runtime circular dependencies:');
    cycles.forEach((cycle, index) => console.warn(`  ${index + 1}) ${cycle.join(' > ')}`));
  }

  if (count > maxCycles) {
    console.error(`\n✗ circular dependencies ${count} exceeds baseline ${maxCycles}`);
    process.exit(1);
  }

  console.log(`✓ circular dependencies ${count} (baseline ≤ ${maxCycles})`);
  console.log(`  scanned: ${scanned.join(', ')}`);
  console.log(`  app aliases resolved; ${skipped.length} external/virtual imports excluded`);
  return { count, cycles, scanned };
}
