'use strict';
/**
 * help-guard: asking a command what it does must never be the command.
 *
 *   require('help-guard')(__filename);   // CommonJS: the FIRST statement
 *   import 'help-guard/first';           // ES module: the FIRST import
 *
 * On --help or -h it prints the script's own header comment and exits 0. Otherwise it
 * returns and does nothing.
 */

const fs = require('fs');
const path = require('path');

// A script that never reads argv treats an unknown flag as an ignored flag, so
// `deploy --help` deploys. The guard runs before dotenv, before any client, before
// anything an import does on load, and the usage it prints is the file's own header:
// one copy of the text, which cannot drift from the code beneath it.

const stripDoc = (block) => block
  .replace(/^\s*\/\*\*?/, '')
  .replace(/\*\/\s*$/, '')
  .replace(/^[ \t]*\* ?/gm, '')
  .trim();

// A usage line says how to run the thing. Kept from inside notes (see below).
const USAGE_LINE = /^(npm run |npx |node |usage\b|pnpm |yarn |bun |\$ )/i;

/**
 * The file's header, as plain text: the comment block it OPENS with, never one further down.
 *   1. a leading `/** … *\/` block;
 *   2. the leading run of `//` lines, up to a blank line or a `//[[` note;
 *   3. when the file opens with `//[[ … ]]` notes only: the first note's title line plus
 *      every usage line inside them (notes explain a decision to whoever edits the file;
 *      they are not usage for whoever runs it);
 *   4. a file that opens with code: its first docblock anywhere.
 * Returns null when the file cannot be read or has no comment at all.
 */
function headerOf(file) {
  let src;
  try { src = fs.readFileSync(file, 'utf8'); } catch { return null; }
  const lines = src.split('\n');

  const plain = [];
  const notes = [];
  let inNote = false;
  let plainDone = false;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t.startsWith('#!') || t === "'use strict';" || t === '"use strict";') continue;
    if (t === '') {
      if (plain.length) plainDone = true;
      continue;
    }
    if (t.startsWith('/*')) {
      if (plain.length || notes.length) break;
      const start = lines.slice(0, i).join('\n').length + (i ? 1 : 0) + lines[i].indexOf('/*');
      const end = src.indexOf('*/', start);
      return end < 0 ? null : stripDoc(src.slice(start, end + 2));
    }
    if (!t.startsWith('//')) break;
    const body = t.replace(/^\/\/ ?/, '');
    if (t.startsWith('//[[')) inNote = true;
    if (inNote) {
      notes.push(body.replace(/^\[\[\s*/, '').replace(/\s*\]\]\s*$/, ''));
      if (/\]\]\s*$/.test(t)) inNote = false;
      plainDone = plainDone || plain.length > 0;
      continue;
    }
    if (!plainDone) plain.push(body);
  }

  if (plain.length) return plain.join('\n').trim();
  if (notes.length) {
    const usage = [];
    notes.map((l) => l.trim()).forEach((l, i, all) => {
      if (USAGE_LINE.test(l) || (i && usage.length && /\\$/.test(all[i - 1]) && usage[usage.length - 1] === all[i - 1])) usage.push(l);
    });
    return [notes[0].trim(), ...(usage.length ? ['', ...usage] : [])].join('\n').trim();
  }

  const doc = src.match(/\/\*\*[\s\S]*?\*\//);
  return doc ? stripDoc(doc[0]) : null;
}

/**
 * Print usage and exit 0 when the caller asked for help; otherwise return.
 * @param {string} file     the calling script, i.e. `__filename`
 * @param {string[]} [argv] defaults to the real arguments
 */
function helpOrExit(file, argv = process.argv.slice(2)) {
  if (!argv.includes('--help') && !argv.includes('-h')) return;
  const header = headerOf(file);
  if (header) console.log(`\n${header}\n`);
  else console.log(`\n${path.basename(file)} has no usage header: read ${path.relative(process.cwd(), file) || file}.\n`);
  process.exit(0);
}

module.exports = helpOrExit;
module.exports.helpOrExit = helpOrExit;
module.exports.headerOf = headerOf;
