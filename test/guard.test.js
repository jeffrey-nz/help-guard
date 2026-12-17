'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const help = require('..');
const { inspect } = require('../check.js');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'help-guard-'));
const write = (name, src) => { const p = path.join(tmp, name); fs.writeFileSync(p, src); return p; };

// helpOrExit calls process.exit, so the exit is trapped rather than taken.
function runGuard(file, argv) {
  const realExit = process.exit;
  const realLog = console.log;
  let exited = false;
  let out = '';
  process.exit = () => { exited = true; throw new Error('__EXIT__'); };
  console.log = (s) => { out += `${s}\n`; };
  try { help(file, argv); } catch (e) { if (e.message !== '__EXIT__') throw e; } finally { process.exit = realExit; console.log = realLog; }
  return { exited, out };
}

const docblock = write('with-doc.js', `#!/usr/bin/env node
'use strict';

/**
 * npm run thing -- <filter>   do the thing to the matching apps
 *
 * Longer explanation on a second line.
 */
require('dotenv').config();
`);
const slashes = write('with-slashes.js', `'use strict';
// thing: one line of usage.
// A second line.

//[[ A NOTE BLOCK that explains a decision and must not be printed as usage. ]]
const fs = require('fs');
`);
const noHeader = write('bare.js', "'use strict';\nconst fs = require('fs');\n");
const laterDoc = write('later-doc.mjs', `#!/usr/bin/env node
// npm run thing -- <url>   the real usage

import fs from 'fs';
/** A helper's docblock, not the usage. */
function helper() {}
`);
const notesOnly = write('notes-only.js', `'use strict';
//[[ THE TITLE OF THE NOTE.
//
//   A paragraph of reasoning that is not usage.
//
//   npm run thing -- --lang cy    one language
//   node scripts/thing.js \\
//     --site ru ]]
const fs = require('fs');
`);

test('--help and -h exit; anything else does not', () => {
  assert.strictEqual(runGuard(docblock, ['--help']).exited, true);
  assert.strictEqual(runGuard(docblock, ['-h']).exited, true);
  assert.strictEqual(runGuard(docblock, []).exited, false);
  assert.strictEqual(runGuard(docblock, ['--apply', 'x']).exited, false);
});

test('a /** */ docblock is the usage, without its asterisks', () => {
  const { out } = runGuard(docblock, ['--help']);
  assert.match(out, /npm run thing -- <filter>/);
  assert.match(out, /Longer explanation/);
  assert.doesNotMatch(out, /\*/);
});

test('leading // lines are the usage; a //[[ note is not', () => {
  const { out } = runGuard(slashes, ['--help']);
  assert.match(out, /one line of usage/);
  assert.match(out, /A second line/);
  assert.doesNotMatch(out, /A NOTE BLOCK/);
});

test('no header still says something and still exits', () => {
  const { exited, out } = runGuard(noHeader, ['--help']);
  assert.strictEqual(exited, true);
  assert.match(out, /bare\.js/);
});

test('only the OPENING comment is the header', () => {
  const { out } = runGuard(laterDoc, ['--help']);
  assert.match(out, /the real usage/);
  assert.doesNotMatch(out, /helper's docblock/);
});

test('notes-only header prints the title and usage lines, not the essay', () => {
  const { out } = runGuard(notesOnly, ['--help']);
  assert.match(out, /THE TITLE OF THE NOTE\./);
  assert.match(out, /npm run thing -- --lang cy/);
  assert.match(out, /--site ru/);
  assert.doesNotMatch(out, /A paragraph of reasoning/);
});

test('a real ES module stops at the guard import, before a later import runs', () => {
  const pkgDir = path.join(tmp, 'node_modules', 'help-guard');
  fs.mkdirSync(pkgDir, { recursive: true });
  for (const f of ['index.js', 'first.mjs', 'package.json']) fs.copyFileSync(path.join(__dirname, '..', f), path.join(pkgDir, f));
  write('side-effect.mjs', "console.log('SIDE EFFECT RAN');\n");
  const script = write('cmd.mjs', "// cmd: does a dangerous thing\nimport 'help-guard/first';\nimport './side-effect.mjs';\nconsole.log('COMMAND RAN');\n");
  const helped = execFileSync(process.execPath, [script, '--help'], { encoding: 'utf8' });
  assert.match(helped, /does a dangerous thing/);
  assert.doesNotMatch(helped, /SIDE EFFECT RAN|COMMAND RAN/);
  const ran = execFileSync(process.execPath, [script], { encoding: 'utf8' });
  assert.match(ran, /SIDE EFFECT RAN/);
});

test('the checker passes guarded files and names what runs first in the rest', () => {
  const ok = write('ok.js', "#!/usr/bin/env node\n// usage\n'use strict';\nrequire('help-guard')(__filename);\nrequire('dotenv');\n");
  const okEsm = write('ok.mjs', "// usage\nimport 'help-guard/first';\nimport fs from 'fs';\n");
  const late = write('late.mjs', "// usage\nimport 'dotenv/config';\nimport 'help-guard/first';\n");
  const none = write('none.js', "// usage\nrequire('dotenv').config();\n");
  assert.strictEqual(inspect(ok).guarded, true);
  assert.strictEqual(inspect(okEsm).guarded, true);
  assert.strictEqual(inspect(late).guarded, false);
  assert.match(inspect(late).first, /dotenv/);
  assert.strictEqual(inspect(none).guarded, false);
  const bin = path.join(__dirname, '..', 'bin', 'help-guard-check.js');
  const r = spawnSync(process.execPath, [bin, ok, okEsm, late, none], { encoding: 'utf8' });
  assert.strictEqual(r.status, 1);
  assert.match(r.stdout, /2\/4 scripts/);
});

test('an ES module may import Node built-ins before a statement-form guard, nothing else', () => {
  const ok = write('builtins.mjs', "// usage\nimport fs from 'node:fs';\nimport { createRequire } from 'node:module';\nconst require = createRequire(import.meta.url);\nrequire('help-guard')(new URL(import.meta.url).pathname);\nimport('dotenv');\n");
  const bad = write('dotenv-first.mjs', "// usage\nimport 'dotenv/config';\nimport { createRequire } from 'node:module';\nconst require = createRequire(import.meta.url);\nrequire('help-guard')(new URL(import.meta.url).pathname);\n");
  assert.strictEqual(inspect(ok).guarded, true);
  assert.strictEqual(inspect(bad).guarded, false);
  assert.match(inspect(bad).first, /dotenv/);
});

test('--package finds the script behind node flags that take a separate value', () => {
  const dir = fs.mkdtempSync(path.join(tmp, 'pkg-'));
  fs.mkdirSync(path.join(dir, 'scripts'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts: {
    a: 'node -r dotenv/config scripts/a.js',
    b: 'node --require ./preload.js scripts/b.js',
    c: 'node --inspect scripts/c.js other.js',
  } }));
  for (const f of ['scripts/a.js', 'scripts/b.js', 'scripts/c.js']) fs.writeFileSync(path.join(dir, f), "require('dotenv').config();\n");
  fs.writeFileSync(path.join(dir, 'preload.js'), "require('help-guard')(__filename);\n");
  fs.writeFileSync(path.join(dir, 'other.js'), "require('help-guard')(__filename);\n");
  const bin = path.join(__dirname, '..', 'bin', 'help-guard-check.js');
  const r = spawnSync(process.execPath, [bin, '--package'], { cwd: dir, encoding: 'utf8' });
  assert.strictEqual(r.status, 1);
  assert.match(r.stdout, /0\/3 scripts/);
  for (const f of ['a', 'b', 'c']) assert.match(r.stdout, new RegExp(`scripts[\\\\/]${f}\\.js`));
});

test('a static import BELOW a statement-form guard still runs before it', () => {
  const hoisted = write('hoisted.mjs', "// usage\nimport { createRequire } from 'node:module';\nconst require = createRequire(import.meta.url);\nrequire('help-guard')(new URL(import.meta.url).pathname);\nimport 'dotenv/config';\n");
  const reexport = write('reexport.mjs', "// usage\nimport { createRequire } from 'node:module';\nconst require = createRequire(import.meta.url);\nrequire('help-guard')(new URL(import.meta.url).pathname);\nexport { client } from './client.mjs';\n");
  assert.strictEqual(inspect(hoisted).guarded, false);
  assert.match(inspect(hoisted).first, /dotenv/);
  assert.strictEqual(inspect(reexport).guarded, false);
  assert.match(inspect(reexport).first, /client\.mjs/);
});

test('a built-in import written over several lines is still a built-in', () => {
  const multi = write('multi-line.mjs', "// usage\nimport {\n  readFileSync,\n  writeFileSync,\n} from 'node:fs';\nimport { createRequire } from 'node:module';\nconst require = createRequire(import.meta.url);\nrequire('help-guard')(new URL(import.meta.url).pathname);\nconst { x } = await import('dotenv');\n");
  assert.strictEqual(inspect(multi).guarded, true);
});
