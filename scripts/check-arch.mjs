import { checkMonorepoArchitecture } from './lib/arch-checks.mjs';
import { MONOREPO_ROOT } from './lib/packages.mjs';

const { packages, totalSourceFiles, violations } = checkMonorepoArchitecture(MONOREPO_ROOT);

if (violations.length > 0) {
  console.error(`linear-core architecture violations (${violations.length}):`);
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}

console.log(
  `linear-core architecture check passed (${packages.length} packages, ${totalSourceFiles} source files, 0 boundary violations, 0 cycles, 0 broken doc links).`,
);
