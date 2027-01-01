/* AN EMPTY EXPECTATION IS A FAILURE, NOT A SKIP.
   The served-stylesheet guard compared the archive's style.min.css with what the site serves - but only when the archive had
   one. A tree where the rebuilt stylesheet was never committed has no file to hash, so the comparison was skipped, the script
   printed "stylesheet: served hash matches the archive" and exited 0: the guard saying the opposite of the truth on the one
   day it exists for. A reviewer found it by deleting the file.

   WHAT THIS PINS: run the guard with the file absent - non-zero exit, and a message that names public/style.min.css. Run it
   with the file present - exit 0 and the hash. And the deploy script must go through it rather than doing its own comparison,
   and must not print "matches" on a path where no comparison happened. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const guard = path.join(root, 'ops/deploy/stylesheet-want.sh');
const deploy = readFileSync(path.join(root, 'ops/deploy/deploy-sha.sh'), 'utf8');

function run(dir) {
  try { return { code: 0, out: execFileSync('bash', [guard, dir], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; }
  catch (e) { return { code: e.status, out: String(e.stdout || '') + String(e.stderr || '') }; }
}

test('a tree without the stylesheet fails, and names the file', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'nowant-'));
  mkdirSync(path.join(dir, 'public'), { recursive: true });
  const r = run(dir);
  assert.notEqual(r.code, 0, 'a missing stylesheet is a failed deploy, not a skipped check');
  assert.match(r.out, /public\/style\.min\.css/, 'the message names the file that is missing: ' + r.out);
  assert.ok(!/matches/.test(r.out), 'and never says it matches anything');
});

test('a tree with the stylesheet answers its hash', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'want-'));
  mkdirSync(path.join(dir, 'public'), { recursive: true });
  writeFileSync(path.join(dir, 'public/style.min.css'), 'body{color:#000}\n');
  const r = run(dir);
  assert.equal(r.code, 0, 'a real file answers');
  assert.match(r.out.trim(), /^[0-9a-f]{64}$/, 'with the sha256 of that file: ' + r.out.trim());
});

test('the deploy goes through the guard, and only claims a match after a comparison', () => {
  assert.match(deploy, /CSS_WANT=\$\(bash "\$\(dirname "\$0"\)\/stylesheet-want\.sh" "\$BG"\)/, 'the expectation comes from the guard');
  assert.ok(!/\[ -n "\$CSS_WANT" \]/.test(deploy), 'and an empty expectation is no longer a reason to skip the comparison');
  const mismatch = deploy.indexOf('STYLESHEET MISMATCH');
  const match = deploy.indexOf('stylesheet: served hash matches the archive');
  assert.ok(mismatch > -1 && match > mismatch, 'the mismatch branch comes before the success line, so success is only reached after comparing');
});
