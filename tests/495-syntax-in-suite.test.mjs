/* #495 the parse check belongs in the suite, not only in the gate.

   Main, 5:07am: "node --check lives only in the gate. A developer running node --test locally never gets it, so the syntax
   error you hit is still discoverable only at push."

   And the distinction worth keeping: the const-inside-a-block bug that broke every ping was a runtime ReferenceError, which
   node --check passes and the suite caught. Both detectors are needed; this is the cheap one. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
/* #1462 THIS SWEEP NOW OWNS public/dist. The page loads /dist/app.js, not /app.js, and neither sweep parsed it: this one
   hand-listed three files, and the gate's check covers `public/*.js` without recursing into `public/dist/`. So the file the
   browser actually executes could be syntactically broken while every check stayed green - the one failure that stops the game
   loading for a player while production reports healthy. Every chunk is parsed, not just the entry, because the entry imports
   them and a broken chunk breaks the page the same way. */
import { readdirSync } from 'node:fs';
const dist = readdirSync(join(root, 'public/dist')).filter((f) => f.endsWith('.js')).map((f) => 'public/dist/' + f);
const files = ['public/app.js', 'public/cities.js', 'server.js', ...dist];
const dir = mkdtempSync(join(tmpdir(), 'syntax-'));
try {
  for (const f of files) {
    /* ES module syntax with no .mjs extension and no "type": "module", so the copy is the only way node --check reads it as a
       module rather than failing on the first import of good code */
    const tmp = join(dir, f.replace(/\W/g, '_') + '.mjs');
    writeFileSync(tmp, readFileSync(join(root, f)));
    execFileSync(process.execPath, ['--check', tmp], { stdio: 'pipe' });
  }
} finally { rmSync(dir, { recursive: true, force: true }); }

/* and the check has to be able to fail: a file with a broken brace must not pass */
assert.throws(() => {
  const bad = join(dir, 'bad.mjs');
  writeFileSync(bad, 'export function x() { if (1) { return 1; }\n');
  execFileSync(process.execPath, ['--check', bad], { stdio: 'pipe' });
}, 'a file that does not parse fails the check');
console.log('syntax in suite: ok (' + files.length + ' files, including ' + dist.length + ' built chunks)');
