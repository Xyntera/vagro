/* No direct read of an error's message, name, code or stack anywhere in the tree the server runs from.

   WHY A WHOLE-TREE SCAN AND NOT A FILE LIST. This is the fourth round on one defect: a guard that covered one property and left the
   next one bare, then a lint that covered four files and called it a class fix. A file list stops at the edge of the evidence that
   produced it, and every round found the next file. So this walks the repository, skips only what is vendored, generated or not
   JavaScript, and matches everywhere.

   WHERE THE RULE DOES NOT APPLY, it is written here as an exclusion with a reason, not achieved by leaving a file off a list:
     - tests/            a throw here fails the test that wrote it, not a player's request
     - *.test.js         same, for the ones that sit at the repo root
     - dev/              developer probes and one-off scripts, never shipped
     - public/           browser code: a caught Error there is one this code created (a failed fetch), and the page has no request
                         wrapper to break
     - contracts/verify/ hand-run contract checks against a local chain, not the server
     - node_modules, .git, dist, vendor   vendored or generated
   The excluded hits are COUNTED AND PRINTED, so an exclusion is visible in the result rather than silent.

   The way through is safe-read: `str(err, 'message')` for a value, `describe(err)` for a log line. The two process handlers at the
   top of server.js run before any require, so they carry the same rule inline as `describeEarly`. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'vendor']);
const EXCLUDED = [
  ['tests/', 'test code: a throw here fails the test that wrote it, not a player request'],
  ['dev/', 'developer probes and one-off scripts, never shipped'],
  ['public/', 'browser code: a caught Error here is one this code created, and the page has no request wrapper to break'],
  ['contracts/verify/', 'hand-run contract checks against a local chain, not the server'],
];

const BAD = /\b(err|e|error|ex|cause)\s*(?:&&|\|\||\?\.|\.)\s*(?:message|name|code|stack)\b/;
const GUARDED = /\b(?:str|describe|describeEarly)\(\s*(?:err|e|error|ex)\b/;

function walk() {
  const out = [];
  (function rec(dir) {
    for (const name of readdirSync(dir)) {
      if (SKIP_DIRS.has(name)) continue;
      const p = join(dir, name);
      if (statSync(p).isDirectory()) rec(p);
      else if (/\.(js|mjs|cjs)$/.test(name)) out.push(relative(ROOT, p));
    }
  })(ROOT);
  return out;
}

const exclusionFor = (f) => {
  if (/^[^/]+\.test\.js$/.test(f)) return 'a test file at the repo root';
  const hit = EXCLUDED.find(([prefix]) => f.startsWith(prefix));
  return hit ? hit[1] : null;
};

/* strip comments before matching: a header explaining the old bug is not a read */
function codeLines(src) {
  const out = [];
  let inBlock = false;
  src.split('\n').forEach((line, i) => {
    let code = line;
    if (inBlock) { const end = code.indexOf('*/'); if (end === -1) return; code = code.slice(end + 2); inBlock = false; }
    const open = code.lastIndexOf('/*');
    if (open !== -1 && code.indexOf('*/', open) === -1) { inBlock = true; code = code.slice(0, open); }
    out.push([i + 1, code.replace(/\/\/.*$/, '')]);
  });
  return out;
}

test('no direct read of an error property, anywhere the server runs from', () => {
  const files = walk();
  const hits = [];
  const excludedHits = {};
  const guardedByFile = {};
  let inScope = 0;
  for (const f of files) {
    const why = exclusionFor(f);
    const src = readFileSync(join(ROOT, f), 'utf8');
    let guarded = 0;
    for (const [n, code] of codeLines(src)) {
      if (BAD.test(code)) {
        if (why) { excludedHits[why] = (excludedHits[why] || 0) + 1; continue; }
        hits.push(`${f}:${n}: ${code.trim().slice(0, 110)}`);
      }
      if (GUARDED.test(code)) guarded++;
    }
    if (why) continue;
    inScope++;
    if (guarded) guardedByFile[f] = guarded;
  }
  const summary = `walked ${files.length} files, ${inScope} in scope, ${files.length - inScope} excluded; ` +
    `guarded reads: ${JSON.stringify(guardedByFile)}; excluded hits (counted, not failures): ${JSON.stringify(excludedHits)}`;
  console.log(summary);
  assert.ok(files.length > 100, 'the walk actually walked the repository: ' + files.length);
  assert.ok(inScope >= 20, 'and a real number of files are in scope: ' + inScope);
  assert.deepEqual(hits, [], 'every read of an error property goes through the guarded reader:\n' + hits.join('\n') + '\n\n' + summary);
});

test('the reader survives an object that throws on every property', () => {
  const { str, describe } = createRequire(import.meta.url)('../safe-read.js');
  const hostile = new Proxy({}, { get() { throw new Error('every property throws'); } });
  assert.equal(str(hostile, 'message'), '', 'a hostile message reads as empty');
  assert.equal(str(hostile, 'stack'), '', 'and so does a hostile stack');
  assert.equal(describe(hostile), 'an error with nothing readable on it', 'a log line still has something to say');
  assert.equal(describe(new Error('plain')), 'plain', 'and a normal error reads normally');
});
