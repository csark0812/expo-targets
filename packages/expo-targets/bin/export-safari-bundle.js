#!/usr/bin/env node
// Deprecated: Xcode phases written by expo-targets < 2.1 call this. Re-run
// prebuild (or `expo-targets sync`) to switch to `expo-targets export-safari`.
// Kept as a shim onto the same code path; remove in the next major.
const process = require('node:process');

const argv = process.argv.slice(2);
const flag = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const projectRoot = flag('--project-root') || process.cwd();
const path = require('node:path');
const entry = flag('--entry');
const { runExportSafari } = require('../cli/build/exportSafari.js');

process.exit(
  runExportSafari(projectRoot, {
    entryFile: entry ? path.relative(projectRoot, entry) : undefined,
  })
);
