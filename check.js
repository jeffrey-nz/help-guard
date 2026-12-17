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

// Every static import and re-export, in source order, with the line it starts on. Spans lines,
// so `import {\n  a,\n} from 'node:fs'` is one import. `import(` and `import.meta` are not.
const STATIC_DEP = /^(?:import\s*(?:[\w*{][^'"]*?\bfrom\s*)?|export\s*(?:\*|\{)[^'"]*?\bfrom\s*)['"]([^'"]+)['"]\s*;?/gm;

/**
 * { guarded, esm, first } for one file.
 *  - CommonJS: the first statement must be the guard.
 *  - ES module: the first import must be `help-guard/first`, OR every static import in the file
 *    must be a Node built-in (they run nothing of yours) and the first statement the guard,
 *    e.g. `import { createRequire } from 'node:module'` then `require('help-guard')(…)`.
 *    "In the file", not "before the guard": a static import written below the guard is still
 *    evaluated before it, so `import 'dotenv/config'` on the last line runs first.
 * `first` is the line that runs before the guard when it is not guarded.
 */
function inspect(file) {
  const lines = code(fs.readFileSync(file, 'utf8'));
  const esm = /\.mjs$/.test(file) || lines.some((l) => /^(import|export)\s/.test(l));
  if (!esm) return { esm, guarded: CJS_GUARD.test(lines[0] || ''), first: lines[0] || '' };

  if (ESM_GUARD.test(lines[0] || '')) return { esm, guarded: true, first: lines[0] };
  const text = lines.join('\n');
  for (const m of text.matchAll(STATIC_DEP)) {
    if (ESM_GUARD.test(m[0])) return { esm, guarded: false, first: lines[0] }; // guard import, but not first
    if (!BUILTIN.has(m[1])) return { esm, guarded: false, first: m[0].split('\n')[0] };
  }
  // The first statement once the (built-in) imports are set aside, past any binding of
  // `require` from createRequire.
  const rest = text.replace(STATIC_DEP, '').split('\n').map((l) => l.trim()).filter(Boolean);
  let i = 0;
  while (i < rest.length && /^(const|let|var)\s+\w+\s*=\s*createRequire\(/.test(rest[i])) i++;
  return { esm, guarded: CJS_GUARD.test(rest[i] || ''), first: rest[i] || lines[0] || '' };
}

module.exports = { inspect, code };
