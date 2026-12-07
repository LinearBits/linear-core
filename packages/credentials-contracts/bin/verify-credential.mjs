#!/usr/bin/env node
import { runCli } from '../src/verify.mjs';

runCli().catch((err) => {
  console.error(`FAIL: ${err.message}`);
  process.exit(1);
});
