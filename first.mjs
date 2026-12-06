// The --help guard for an ES module, as an import with nothing to bind:
//
//   import 'help-guard/first';   // the FIRST import of the script
//
// An ES module evaluates all its imports before its first statement, so a guard written as a
// statement runs after dotenv, after every client, after anything an import does on load.
// Imports ARE evaluated in source order, so making this the first one puts the guard ahead of
// all of them. It reads the entry script from process.argv[1].
import { createRequire } from 'node:module';

const helpOrExit = createRequire(import.meta.url)('./index.js');
if (process.argv[1]) helpOrExit(process.argv[1]);
