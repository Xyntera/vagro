/* #1424y the page announces the module graph the build produced, and it announces exactly it.

   Measured on the live build at 4x CPU and 1.6 Mbps: /dist/app.js starts at 465 ms and the four world chunks all start at ~2,753 ms -
   the moment app.js has parsed enough to discover its imports. Announcing them up front, in the same browser under the same
   throttling: ready 5,361 -> 4,065 ms, first frame 5,479 -> 4,123 ms.

   The first two versions of this were wrong in opposite directions, and both are pinned here:
     - preloading every chunk-*.js in dist pulled eight chunks the entry never imports (6 scripts -> 14, parse 3,323 -> 7,370 ms);
     - walking app.js's import lines at request time was a parse of a build artifact, and a guess that goes wrong silently when the
       bundler changes how it emits imports.
   So the list is a BUILD ARTIFACT: esbuild's metafile produces dist/preload.json in the same step that produces the bundle, and the
   server only reads it. No manifest, no announcement - the page works, just slower, and the measurement says so.

   Fails on 6552e06e, where the server read the directory and preloaded everything. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyAt, bodyOf } from './support/read-source.mjs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const build = readFileSync(new URL('../ops/deploy/deploy-pr.sh', import.meta.url), 'utf8');

const at = server.indexOf('function distPreloadLinks(');
assert.ok(at > 0, 'distPreloadLinks is in the server');
const src = 'let PRELOAD_CACHE = { at: 0, links: "" };\n' + server.slice(at, server.indexOf('{', at)) + bodyAt(server, at, 'distPreloadLinks') + '\nreturn distPreloadLinks;';

/* the reader takes the manifest, filters it, and caches on the file's mtime */
let reads = 0;
const make = (list, mtime) => new Function('path', 'fs', 'PUBLIC_DIR', src)(
  { join: (...p) => p.join('/') },
  { statSync: () => ({ mtimeMs: mtime }), readFileSync: () => { reads++; return JSON.stringify(list); } },
  '/public');
const fn = make(['chunk-B2.js', 'chunk-A1.js', 'app.js', '../evil.js'], 1000);
const links = fn();
assert.match(links, /modulepreload" href="\/dist\/chunk-A1\.js"/, 'a chunk from the manifest is announced');
assert.match(links, /modulepreload" href="\/dist\/chunk-B2\.js"/, 'and the other one');
assert.ok(!/app\.js/.test(links), 'the entry is not announced again - the page already preloads it');
assert.ok(!/evil/.test(links), 'and anything that is not a chunk name is refused, whatever the manifest says');
assert.ok(links.indexOf('chunk-A1') < links.indexOf('chunk-B2'), 'sorted, so the output is stable between builds');
const before = reads; fn();
assert.equal(reads, before, 'the manifest is read once per build, not once per request');

/* #1424y the manifest is an object now ({chunks, built_from, built_at}) because the bundle should be able to say what it was built
   from. The reader takes both shapes: an object serves its `chunks`, and a bare array - an older dist - still serves the same
   links, so a rolled-back bundle does not lose its preloads. Anything else announces nothing rather than throwing. */
const obj = make({ chunks: ['chunk-B2.js', 'chunk-A1.js', 'app.js'], built_from: 'a'.repeat(40), built_at: '2026-12-22T00:00:00.000Z' }, 2000);
const objLinks = obj();
assert.match(objLinks, /modulepreload" href="\/dist\/chunk-A1\.js"/, 'an object manifest announces its chunks');
assert.ok(!/app\.js/.test(objLinks), 'and filters exactly as the array shape did');
const junk = make({ nothing: [] }, 3000);
assert.equal(junk(), '', 'a manifest with no chunk list announces nothing instead of throwing');

/* no manifest: no announcement, and no throw - the page must still load */
assert.equal(make(null, 1)(), '', 'a missing manifest announces nothing rather than failing the page');

/* the build writes the manifest from the bundler's own graph, in the step that writes the bundle */
assert.match(build, /--metafile=\/tmp\/esbuild-meta\.json/, 'esbuild writes its metafile');
/* #1424y the manifest is written by ops/deploy/preload-manifest.mjs, not by a heredoc in the gate, so the shape it writes can be
   exercised by a test (tests/1424y-preload-manifest.test.mjs). The gate's job is only to call it in the same step as the bundle. */
assert.match(build, /preload-manifest\.mjs" "\$T" \/tmp\/esbuild-meta\.json/, 'and the same step calls the manifest writer with the metafile it just produced');
const writer = readFileSync(new URL('../ops/deploy/preload-manifest.mjs', import.meta.url), 'utf8');
assert.match(writer, /preload\.json/, 'the writer names the manifest it writes');
assert.match(writer, /kind !== 'import-statement'/, 'only static imports are followed - a dynamic import is not a chunk that will be fetched');

/* and the page only gets them when it is the game page */
/* #1682 the 3,000-character window was a guessed length and the apex redirect pushed the html branch past it: read the function. */
const svc = bodyOf(server, 'function serveStatic(');
/* #1537 the chain injection split this condition in two: the html branch now injects the chain tag and then the preload links,
   as two statements rather than one &&. The property this line guards is unchanged - both injections happen only for html - so the
   assertion moves with the code instead of being dropped. */
assert.match(svc, /if \(ext === '\.html'\) \{[\s\S]{0,600}?chainScriptTag\(\)[\s\S]{0,600}?distPreloadLinks\(\)/, 'both injections are inside the html branch, and html is still the only branch that gets them');
assert.ok(svc.includes('html.includes(' + String.fromCharCode(39) + '<link rel="modulepreload" href="/dist/app.js"' + String.fromCharCode(39) + ')'), 'and only for a page that loads the game bundle');
assert.match(svc, /replace\('<\/head>', distPreloadLinks\(\) \+ '<\/head>'\)/, 'inserted into the head, before any module runs');

console.log('page announces its chunks: from the build manifest, chunks only, once per build, on the game page only');
