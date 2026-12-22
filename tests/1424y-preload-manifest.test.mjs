/* The build writes dist/preload.json, and the bundle's own record of where it came from travels inside it.

   WHY THE SHAPE IS PINNED. The manifest used to be a bare array of chunk names, written by a python heredoc inside
   ops/deploy/deploy-pr.sh. A bare array can say what to preload and nothing about where the bytes came from, and the liveness
   proof we had - the raw sha256 of the live /dist/app.js against the merged commit's - decays, because the chunk hash includes the
   build's staging path and #488 gives every gate run its own suffix. So the manifest became an object carrying `built_from` and
   `built_at`, and the writer moved out of the heredoc into a file a test can run. A heredoc can be read; it cannot be exercised.

   WHAT THIS PINS, and what it deliberately does not: the shape, the filtering, the order, and that a build with no git and no
   GIT_COMMIT says "unknown" rather than inventing a sha. It does not pin the exact timestamp or the sha, because those are facts
   about the run. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const script = new URL('../ops/deploy/preload-manifest.mjs', import.meta.url).pathname;

const meta = {
  outputs: {
    'app.js': { imports: [
      { path: 'chunk-B.js', kind: 'import-statement' },
      { path: 'chunk-A.js', kind: 'import-statement' },
      { path: 'x.css', kind: 'import-statement' },
      { path: 'chunk-Z.js', kind: 'dynamic-import' },
    ] },
    'chunk-A.js': { imports: [{ path: 'chunk-C.js', kind: 'import-statement' }] },
    'chunk-B.js': { imports: [] },
    'chunk-C.js': { imports: [{ path: 'chunk-A.js', kind: 'import-statement' }] },
    'chunk-Z.js': { imports: [] },
    'x.css': {},
  },
};

const root = mkdtempSync(join(tmpdir(), 'preload-manifest-'));
mkdirSync(join(root, 'dist'));
const metap = join(root, 'meta.json');
writeFileSync(metap, JSON.stringify(meta));

const out = execFileSync(process.execPath, [script, root, metap], { encoding: 'utf8', cwd: new URL('..', import.meta.url).pathname });
const manifest = JSON.parse(readFileSync(join(root, 'dist', 'preload.json'), 'utf8'));

assert.ok(manifest && typeof manifest === 'object' && !Array.isArray(manifest), 'the manifest is an object, not a bare array');
assert.deepEqual(manifest.chunks, ['chunk-A.js', 'chunk-B.js', 'chunk-C.js'],
  'the entry\'s static import graph, followed transitively, deduplicated, and sorted');
assert.ok(!manifest.chunks.includes('chunk-Z.js'), 'a dynamic import is not announced - the entry does not fetch it up front');
assert.ok(!manifest.chunks.some(f => f.endsWith('.css')), 'only chunk-*.js is announced');
/* built_from is the commit the build ran in. The gate runs the suite in a clean export with no .git, so the same test has to hold
   there too: it is either that commit or the word "unknown", never a plausible-looking sha that names nothing. */
let head = null;
try { head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { head = null; }
assert.equal(manifest.built_from, head || 'unknown', 'built_from is the commit the build ran in, or "unknown" when there is none to name');
assert.ok(!Number.isNaN(Date.parse(manifest.built_at)), 'built_at parses as a date');
assert.match(out, /preload manifest: 3 chunk\(s\) from \S+ at \d{4}-/, 'the step says what it wrote and from where');

/* A tree with no git and no GIT_COMMIT says so. "unknown" is a fact; a plausible-looking sha would be a lie, and liveness.sh
   treats it as a FAIL rather than a pass with a caveat. */
const bare = mkdtempSync(join(tmpdir(), 'preload-bare-'));
mkdirSync(join(bare, 'dist'));
writeFileSync(join(bare, 'meta.json'), JSON.stringify(meta));
const env = { ...process.env, GIT_CEILING_DIRECTORIES: bare };
delete env.GIT_COMMIT;
/* nothing here needs a database, and a child that inherited DATABASE_URL could reach the live one if it ever grew a store */
delete env.DATABASE_URL;
/* the suite's NODE_OPTIONS points at ./tests/support/no-remote-db.mjs RELATIVE TO THE CALLER'S CWD, and this child runs in a temp
   directory, so inheriting it makes the child die on a module it cannot resolve. It is a build step, not a server: it needs no guard. */
delete env.NODE_OPTIONS;
execFileSync(process.execPath, [script, bare, join(bare, 'meta.json')], { encoding: 'utf8', cwd: bare, env });
assert.equal(JSON.parse(readFileSync(join(bare, 'dist', 'preload.json'), 'utf8')).built_from, 'unknown',
  'no git, no GIT_COMMIT, no invented sha');

/* No arguments is a usage error, not a silent empty manifest. */
let code = 0;
try { execFileSync(process.execPath, [script], { stdio: 'pipe' }); } catch (e) { code = e.status; }
assert.equal(code, 2, 'the step refuses to run without a dist root and a metafile');
