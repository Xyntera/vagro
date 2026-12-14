/* #402 a credits surface that exists before a single model ships, because an attribution nobody can find is not an
   attribution. The JSON is the source of truth, the page is generated from it, and the page carries a hash of the file it
   was built from - so editing the data without rebuilding fails here instead of shipping a page that credits the wrong
   thing. Licences are checked here as well as in the tool, because the rule has to hold at the place assets enter the game,
   not only at the place they are downloaded. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import crypto from 'node:crypto';

const root = new URL('../', import.meta.url);
const raw = readFileSync(new URL('public/credits.json', root), 'utf8');
const data = JSON.parse(raw);
const page = readFileSync(new URL('public/credits.html', root), 'utf8');
const index = readFileSync(new URL('public/index.html', root), 'utf8');
const server = readFileSync(new URL('server.js', root), 'utf8');

/* the page is in step with the data it claims to render */
const stamp = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
assert.ok(page.includes('credits-json-sha: ' + stamp), 'the page was built from the current credits.json (rebuild with node ops/build-credits.mjs)');

/* only the two licences this project accepts */
const ACCEPTED = new Set(['cc0', 'by']);
for (const a of data.assets) {
  assert.ok(ACCEPTED.has(a.licence_slug), 'asset licence must be cc0 or by, got ' + a.licence_slug + ' for ' + a.name);
  for (const k of ['name', 'author', 'licence', 'source']) assert.ok(a[k], 'asset is missing ' + k);
  assert.ok(/^https:\/\/sketchfab\.com\//.test(a.source), 'each model links to its own Sketchfab page: ' + a.source);
  assert.ok(page.includes(a.author), 'the page names the author: ' + a.author);
  const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  assert.ok(page.includes(esc(a.source)), 'the page links the source: ' + a.source);
}

/* Sketchfab itself is credited, as its developer guidelines require alongside the author */
assert.ok(data.always.some(a => /sketchfab/i.test(a.name) && /sketchfab\.com/.test(a.url)), 'Sketchfab is credited as well as the author');
assert.ok(/sketchfab\.com/.test(page), 'and that credit reaches the page');

/* a player can reach it without hunting: from the join card and from the passport, and the route exists */
assert.ok((index.match(/href="\/credits"/g) || []).length >= 2, 'the game links to /credits from more than one place');
assert.ok(/pathname === '\/credits'/.test(server), 'the server serves /credits');
