# help-guard

**Asking a script what it does should never make it do it.**

A Node script that never reads `argv` treats an unknown flag as an ignored one. So
`node deploy.js --help` deploys, and `npm run publish -- --help` publishes. This
happened twice in one day in the project this came from: one `--help` rebuilt a whole
dataset, and another published pages and queued social posts that went out by themselves.

`help-guard` is one line at the top of a script. On `--help` or `-h` it prints the
script's **own header comment** and exits 0, before dotenv, before any client, before
anything else runs. With any other arguments it does nothing.

```js
#!/usr/bin/env node
/**
 * deploy: push the site to production.
 *
 *   node deploy.js [--dry-run]
 */
require('help-guard')(__filename);   // FIRST statement
require('dotenv').config();
// …
```

```js
// sync: copy the catalogue to the store.
//
//   node sync.mjs <store>
import 'help-guard/first';            // FIRST import
import 'dotenv/config';
import { client } from './client.mjs';
```

```
$ node deploy.js --help

deploy: push the site to production.

  node deploy.js [--dry-run]
```

## Why the header

The usage text is the file's own opening comment, so there is one copy of it and it
can't drift from the code. In order, help-guard prints:

1. a leading `/** … */` block, without its asterisks;
2. otherwise, the leading run of `//` lines, up to a blank line;
3. a file that opens with code falls back to its first docblock.

Comments written as `//[[ … ]]` are *notes*, explanations of a decision for whoever
edits the file. They're skipped, apart from any line in them that looks like usage
(`npm run …`, `node …`, `usage …`).

## Why an import, in an ES module

An ES module evaluates **all** its imports before its first statement runs. A guard
written as a statement runs after `dotenv`, after every client, and after anything an
imported module does when it loads. Imports are evaluated in source order, though, so
`import 'help-guard/first'` as the first import stops the script before any of them.
It reads the script's path from `process.argv[1]`.

## Checking a whole project

```
npx help-guard-check --package        # every script package.json "scripts" and "bin" run
npx help-guard-check scripts/*.js     # or name the files
```

It exits 1 and lists each script whose first statement (or first import) is not the
guard, with the line that runs instead. Put it in CI and a new script can't forget.

## API

- `require('help-guard')(file, argv?)` prints and exits on `--help`/`-h`, otherwise returns.
- `require('help-guard').headerOf(file)` returns the header text, or `null`.
- `require('help-guard/check').inspect(file)` returns `{ guarded, esm, first }`.

No dependencies. Node 18+.

## Licence

MIT: see [LICENSE](LICENSE).
