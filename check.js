'use strict';
// Is the guard the first thing a script does? Used by bin/help-guard-check.js and the tests.

const fs = require('fs');
const { builtinModules } = require('module');

const CJS_GUARD = /^(?:const\s+\w+\s*=\s*)?(?:require|\w+|createRequire\(import\.meta\.url\))\(\s*['"]([^'"]*help-guard|\.{1,2}\/[^'"]*help)(\/index(\.js)?)?['"]\s*\)\s*\(/;
const ESM_GUARD = /^import\s+['"]([^'"]*help-guard\/first(\.mjs)?|\.{1,2}\/[^'"]*help-first\.mjs)['"]\s*;?/;
const BUILTIN = new Set(builtinModules.flatMap((m) => [m, `node:${m}`]));

/** The source with its shebang, comments and 'use strict' removed, so line 1 is the first code. */
function code(src) {
  return src
    .replace(/^#!.*\n/, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/^\s*['"]use strict['"];?\s*$/gm, '')
    .split('\n').map((l) => l.trim()).filter(Boolean);
}

const specifier = (line) => (line.match(/^import\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/) || [])[1];

/**
 * { guarded, esm, first } for one file.
 *  - CommonJS: the first statement must be the guard.
 *  - ES module: the first import must be `help-guard/first`, OR every import before the first
 *    statement must be a Node built-in (they run nothing of yours) and that statement the guard,
 *    e.g. `import { createRequire } from 'node:module'` then `require('help-guard')(…)`.
 * `first` is the line that runs before the guard when it is not guarded.
 */
function inspect(file) {
  const lines = code(fs.readFileSync(file, 'utf8'));
  const esm = /\.mjs$/.test(file) || lines.some((l) => /^(import|export)\s/.test(l));
  if (!esm) return { esm, guarded: CJS_GUARD.test(lines[0] || ''), first: lines[0] || '' };

  if (ESM_GUARD.test(lines[0] || '')) return { esm, guarded: true, first: lines[0] };
  let i = 0;
  for (; i < lines.length && lines[i].startsWith('import '); i++) {
    const spec = specifier(lines[i]);
    if (ESM_GUARD.test(lines[i])) return { esm, guarded: false, first: lines[0] }; // guard import, but not first
    if (!spec || !BUILTIN.has(spec)) return { esm, guarded: false, first: lines[i] };
  }
  // Statements a guard may follow: binding `require` from createRequire.
  while (i < lines.length && /^(const|let|var)\s+\w+\s*=\s*createRequire\(/.test(lines[i])) i++;
  return { esm, guarded: CJS_GUARD.test(lines[i] || ''), first: lines[i] || lines[0] || '' };
}

module.exports = { inspect, code };
