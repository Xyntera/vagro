/* #1458 WHAT IS DEPLOYED, READABLE BY ANYONE - the field, and the branch where it cannot be measured.

   On 23 Dec the only way to know which commit was live was `ops/deploy/liveness.sh`, which reads the page and compares the bundle
   to a sha the caller already had. A check whose answer can only be read by the thing that produced it is not a check: the
   reviewer could not see deployment state at all, and a person with a browser had to take a report's word for what was running.

   THE FUNCTION IS DRIVEN, not inspected: `readBuild(dir)` is the shipped reader, and it is called against the real bundle manifest
   and against a directory with no manifest in it. The values are compared to `public/dist/preload.json` itself rather than to
   constants copied here, so a manifest that changes shape fails this test instead of agreeing with a stale copy of itself.

   A RED HERE MEANS: the health body stopped carrying the build, the fields stopped matching the manifest, or the unmeasurable case
   started reporting something that reads like a healthy answer. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const root = dirname(here);
const require = createRequire(import.meta.url);
const { readBuild } = require(join(root, 'build-info.js'));

const KEYS = ['builtFrom', 'builtAt', 'chunks', 'source', 'note'];

/* the real manifest, compared to the real manifest */
{
  const manifest = JSON.parse(readFileSync(join(root, 'public/dist/preload.json'), 'utf8'));
  const b = readBuild(root);
  assert.deepEqual(Object.keys(b).sort(), [...KEYS].sort(), 'every field exists on the readable branch: ' + Object.keys(b));
  assert.equal(b.builtFrom, manifest.built_from, 'the sha is the manifest\'s, not a copy');
  assert.match(b.builtFrom, /^[0-9a-f]{40}$/, 'and it is the full sha, so it can be resolved: ' + b.builtFrom);
  assert.equal(b.builtAt, manifest.built_at);
  assert.deepEqual(b.chunks, manifest.chunks, 'the chunks are the ones the page preloads, in order');
  assert.equal(b.source, 'public/dist/preload.json');
}

/* no manifest: every field still exists, and the note says what that means rather than leaving a null to be read as fine */
{
  const empty = mkdtempSync(join(tmpdir(), 'buildinfo-'));
  const b = readBuild(empty);
  assert.deepEqual(Object.keys(b).sort(), [...KEYS].sort(), 'every field exists on the unmeasurable branch too: ' + Object.keys(b));
  assert.equal(b.builtFrom, null);
  assert.equal(b.builtAt, null);
  assert.equal(b.chunks, null);
  assert.equal(b.source, null);
  assert.match(b.note, /could not be read/, 'the note names the cause');
  assert.match(b.note, /not a claim that nothing is deployed/, 'and refuses the reading a null invites');
  rmSync(empty, { recursive: true, force: true });
}

/* A MANIFEST THAT PARSES AND CARRIES NO built_from - the path between "readable" and "unreadable", and the one that used to fall
   through to the ordinary note. A null there arrived with reassurance next to it, which is the reading the note exists to prevent. */
{
  const half = mkdtempSync(join(tmpdir(), 'buildinfo-half-'));
  mkdirSync(join(half, 'public', 'dist'), { recursive: true });
  writeFileSync(join(half, 'public/dist/preload.json'), JSON.stringify({ chunks: ['chunk-A.js'] }));
  const b = readBuild(half);
  assert.deepEqual(Object.keys(b).sort(), [...KEYS].sort());
  assert.equal(b.builtFrom, null);
  assert.deepEqual(b.chunks, ['chunk-A.js'], 'what it does carry is still reported');
  assert.match(b.note, /carries no built_from/, 'the note names the missing key');
  assert.match(b.note, /NOT MEASURED/, 'and refuses the reading a null invites');
  assert.doesNotMatch(b.note, /^builtFrom is the commit/, 'and does not fall through to the ordinary sentence');
  rmSync(half, { recursive: true, force: true });
}

/* the wiring: the field is in the object both statuses are built from, so a 503 carries it too */
{
  const server = readFileSync(join(root, 'server.js'), 'utf8');
  /* #1689 THE PROPERTY, NOT THE FIELD ORDER. This pinned the literal `{ build: BUILD_INFO,` and broke the moment an honest change
     put a field in front of it - a pin on a string that says nothing about the property it was written for. What matters is that
     the build is inside the shared object, wherever it sits in it. */
  assert.match(server, /const shared = \{[^;]*?build: BUILD_INFO/, 'the build is in the shared body');
  assert.match(server, /const BUILD_INFO = require\('\.\/build-info\.js'\)\.readBuild\(\)/, 'read once at boot, from the shipped reader');
  const failing = server.slice(server.indexOf('if (!db.ok) {'), server.indexOf('if (!db.ok) {') + 400);
  assert.match(failing, /\.\.\.shared/, 'and the failing body spreads it rather than listing fields by hand');
}

console.log('health carries the build: ok');
