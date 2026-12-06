#!/usr/bin/env node
/**
 * help-guard-check: fail when a script does not call the --help guard first.
 *
 *   npx help-guard-check scripts/*.js bin/*.mjs
 *   npx help-guard-check --package        every file the package.json "scripts" and "bin" run
 *
 * Exits 1 and lists each unguarded file with the line that runs before the guard.
 */
require('../index.js')(__filename);

const fs = require('fs');
const path = require('path');
const { inspect } = require('../check.js');

const args = process.argv.slice(2);
let files = args.filter((a) => !a.startsWith('--'));

if (args.includes('--package')) {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  const run = Object.values(pkg.scripts || {})
    .flatMap((cmd) => [...cmd.matchAll(/\bnode\s+(?:--\S+\s+)*([\w./-]+\.(?:c|m)?js)\b/g)].map((m) => m[1]));
  const bins = typeof pkg.bin === 'string' ? [pkg.bin] : Object.values(pkg.bin || {});
  files.push(...run, ...bins);
}
files = [...new Set(files)].filter((f) => fs.existsSync(f));
if (!files.length) {
  console.error('help-guard-check: no files to check (pass paths, or --package)');
  process.exit(2);
}

const bad = [];
for (const f of files) {
  const r = inspect(f);
  if (!r.guarded) bad.push({ f, ...r });
}
for (const b of bad) {
  console.log(`✗ ${path.relative(process.cwd(), b.f)}\n    runs first: ${b.first.slice(0, 100)}\n    add: ${b.esm ? "import 'help-guard/first';" : "require('help-guard')(__filename);"}`);
}
console.log(`${files.length - bad.length}/${files.length} scripts call the --help guard first`);
process.exit(bad.length ? 1 : 0);
