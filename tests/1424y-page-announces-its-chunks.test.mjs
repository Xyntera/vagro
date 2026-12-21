/* #1424y the page announces its module graph instead of letting the browser discover it.

   Measured on the live build at 4x CPU and 1.6 Mbps: /dist/app.js starts at 465 ms and the four world chunks all start at ~2,753 ms -
   the moment app.js has parsed enough to discover its imports. That gap is about 2.3 seconds of the first load. With the chunks
   announced up front, in the same browser under the same throttling: ready 5,361 -> 4,065 ms, first frame 5,479 -> 4,123 ms.

   The chunk names are content-hashed per build, so the server reads them from the dist directory rather than the HTML carrying them.
   This pins the reader: every chunk file, sorted, nothing else, and a cache keyed on the directory's mtime so it is not a readdir per
   request. Fails on 387a7a8b, where the function does not exist and only the entry was preloaded. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyAt } from './support/read-source.mjs';

const app = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const at = app.indexOf('function distPreloadLinks(');
assert.ok(at > 0, 'distPreloadLinks is in the server');
const src = 'let PRELOAD_CACHE = { at: 0, links: "" };\n' + app.slice(at, app.indexOf('{', at)) + bodyAt(app, at, 'distPreloadLinks') + '\nreturn distPreloadLinks;';

let reads = 0;
const make = (mtime) => new Function('path', 'fs', 'PUBLIC_DIR', src)(
  { join: (a, b) => a + '/' + b },
  { statSync: () => ({ mtimeMs: mtime }), readdirSync: () => { reads++; return ['chunk-B2.js', 'app.js', 'chunk-A1.js', 'chunk-x.css', 'chunk-A1.js.map']; } },
  '/public');

const fn = make(1000);
const links = fn();
assert.match(links, /<link rel="modulepreload" href="\/dist\/chunk-A1\.js">/, 'a chunk is announced');
assert.match(links, /<link rel="modulepreload" href="\/dist\/chunk-B2\.js">/, 'and so is the other one');
assert.ok(!/app\.js/.test(links), 'the entry is not announced again - the page already preloads it');
assert.ok(!/\.css/.test(links) && !/\.map/.test(links), 'and nothing that is not a chunk');
assert.ok(links.indexOf('chunk-A1') < links.indexOf('chunk-B2'), 'sorted, so the output is stable between builds');
const before = reads; fn();
assert.equal(reads, before, 'the directory is read once per build, not once per request');

/* and the page only gets them when it is the game page: the injection keys on the entry preload the HTML already carries */
const svc = app.slice(app.indexOf('function serveStatic('), app.indexOf('function serveStatic(') + 3000);
assert.match(svc, /ext === '\.html' && distPreloadLinks\(\)/, 'the injection is for html only');
assert.ok(svc.includes("html.includes('<link rel=\"modulepreload\" href=\"/dist/app.js\"')"), 'and only for a page that loads the game bundle');
assert.match(svc, /replace\('<\/head>', distPreloadLinks\(\) \+ '<\/head>'\)/, 'inserted into the head, before any module runs');

console.log('page announces its chunks: every chunk, sorted, once per build, on the game page only');
