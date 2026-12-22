#!/usr/bin/env node
/* #1424y THE ANNOUNCEMENT IS A BUILD ARTIFACT, NOT A RUNTIME GUESS. The server used to walk dist/app.js's import lines on every
   boot to decide which chunks to modulepreload - a parse of a build artifact, and a guess that would quietly go wrong the day the
   bundler changed how it emits imports. esbuild already knows the static import graph, so it writes it here and the server reads
   it: one step produces both the bundle and the list of what the bundle will fetch, so they cannot disagree.

   WHY THIS IS A NODE STEP AND NOT A PYTHON HEREDOC IN THE GATE: the same step now also records what the bundle was built from, and
   that record is only worth having if it can be tested. A heredoc inside deploy-pr.sh can be read but not exercised; this file is
   run by tests/1424y-preload-manifest.test.mjs against a fixture metafile, so the shape is pinned by a test rather than by a grep.

   WHY THE MANIFEST IS AN OBJECT AND NOT A BARE ARRAY: a bare array can say what to preload and nothing about where it came from.
   The liveness question - "is the served bundle the merged code?" - was being answered by comparing raw hashes of dist/app.js, and
   that answer decays: the chunk hash includes the build's staging path, and #488 gives every gate run its own suffix, so identical
   source produces new chunk names and a new bundle hash. `built_from` and `built_at` travel inside the artifact, so the answer
   travels with the thing it describes. The server's reader accepts both shapes, so an older manifest still serves.

   usage: node ops/deploy/preload-manifest.mjs <dist-root> <metafile>   (both paths, as the gate calls it) */
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const [root, metap] = process.argv.slice(2);
if (!root || !metap) {
  console.error('usage: node ops/deploy/preload-manifest.mjs <dist-root> <metafile>');
  process.exit(2);
}

const outputs = JSON.parse(readFileSync(metap, 'utf8')).outputs || {};
const entry = Object.entries(outputs).find(([k]) => k.split('/').pop() === 'app.js');
const seen = new Set();
const order = [];
const walk = (node) => {
  for (const imp of node.imports || []) {
    if (imp.kind !== 'import-statement') continue;
    const base = String(imp.path || '').split('/').pop();
    if (!base.startsWith('chunk-') || seen.has(base)) continue;
    seen.add(base);
    order.push(base);
    if (outputs[imp.path]) walk(outputs[imp.path]);
  }
};
if (entry) walk(entry[1]);

/* The commit the build ran from. The gate commits the source change, then builds, then commits the dist it just produced, so HEAD
   here is the source commit and not the sha that finally merges. That is the honest value: it says which source produced these
   bytes. A tree without a git directory (an export) falls back to GIT_COMMIT, and then to "unknown" rather than inventing one. */
let builtFrom = 'unknown';
try {
  /* stderr ignored on purpose: a tree without git is an expected case, not something to shout about in the gate's log */
  builtFrom = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', cwd: process.cwd(), stdio: ['ignore', 'pipe', 'ignore'] }).trim();
} catch {
  builtFrom = String(process.env.GIT_COMMIT || 'unknown');
}

/* A bundle built from a tree that is not a commit names a commit that does not contain it. That is not a hypothetical: the live
   manifest said c4d70944 while the served bundle was built from a later tree, because the gate built before it committed. The
   gate now commits the source first, and this refuses to write a manifest for anything else - a recorded provenance that is
   wrong is worse than none, because liveness.sh would pass on it. */
let dirty = '';
try {
  /* Only the paths the bundle is BUILT FROM count. A modified package-lock.json, a doc, a test - none of them enter the bundle, and
     a CI checkout has a dirty lock file before anything runs. Restricting the pathspec to public/ outside dist is the same rule
     liveness.sh uses, so the two cannot disagree about what "the source" means. */
  const st = execFileSync('git', ['status', '--porcelain', '--', 'public', ':!public/dist'], { encoding: 'utf8', cwd: process.cwd(), stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  dirty = st.split('\n').filter(Boolean).map(l => l.slice(3).trim()).slice(0, 5).join(', ');
} catch { /* not a repo: built_from is already "unknown" and liveness treats that as a FAIL */ }
if (dirty) {
  console.error(`BLOCKED: the bundle would be built from a tree that is not a commit (${dirty}). Commit the source first.`);
  process.exit(1);
}

const manifest = { chunks: order.sort(), built_from: builtFrom, built_at: new Date().toISOString() };
writeFileSync(join(root, 'dist', 'preload.json'), JSON.stringify(manifest));
console.log(`preload manifest: ${manifest.chunks.length} chunk(s) from ${builtFrom.slice(0, 8)} at ${manifest.built_at}`);
