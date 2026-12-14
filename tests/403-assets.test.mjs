/* #403 the asset pipeline. One manifest is the source of truth: the loader reads it, the credits page is generated from it,
   and the build refuses to write anything if a model would ship without an author, a licence this project accepts, or a
   source link - or if the library would push a city past its triangle budget. These are the rules that get forgotten at
   the moment a deadline exists, so they are a build failure rather than a review note. */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import crypto from 'node:crypto';

const root = new URL('../', import.meta.url);
const raw = readFileSync(new URL('public/assets/manifest.json', root), 'utf8');
const m = JSON.parse(raw);
const page = readFileSync(new URL('public/credits.html', root), 'utf8');
const index = readFileSync(new URL('public/index.html', root), 'utf8');
const server = readFileSync(new URL('server.js', root), 'utf8');
const ACCEPTED = new Set(['cc0', 'by']);

/* the manifest itself */
assert.ok(m.budget && m.budget.maxTrianglesPerCity > 0 && m.budget.maxModelBytesOnWire > 0, 'the manifest carries a budget');
for (const a of m.assets) {
  assert.ok(ACCEPTED.has(a.licence_slug), 'licence accepted: ' + a.id + ' is ' + a.licence_slug);
  assert.equal(Boolean(a.attribution_required), a.licence_slug !== 'cc0', 'attribution matches the licence: ' + a.id);
  for (const k of ['id', 'name', 'author', 'licence']) assert.ok(a[k], a.id + ' has ' + k);
  if (a.status === 'shipped') assert.ok(/^https:\/\//.test(a.source || ''), 'a shipped model has a source link: ' + a.id);
}
for (const p of m.packs) assert.ok(ACCEPTED.has(p.licence_slug), 'pack licence accepted: ' + p.id);

/* the page is generated from this manifest and cannot drift from it */
const stamp = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
assert.ok(page.includes('credits-manifest-sha: ' + stamp), 'the credits page was built from the current manifest');
for (const a of m.assets.filter(x => x.status === 'shipped' && x.attribution_required)) {
  assert.ok(page.includes(a.author), 'the page names the author of ' + a.id);
  assert.ok(page.includes(a.source), 'the page links the source of ' + a.id);
}

/* a player can reach it, and the route exists */
assert.ok((index.match(/href="\/credits"/g) || []).length >= 2, 'the game links to /credits from more than one place');
assert.ok(/pathname === '\/credits'/.test(server), 'the server serves /credits');

/* the build refuses the things that must never ship */
const run = (manifest, extra = {}) => {
  const dir = mkdtempSync(tmpdir() + '/assets-');
  mkdirSync(dir + '/assets', { recursive: true });
  for (const [name, bytes] of Object.entries(extra)) writeFileSync(dir + '/assets/' + name, Buffer.alloc(bytes));
  writeFileSync(dir + '/manifest.json', JSON.stringify(manifest));
  try {
    execFileSync(process.execPath, [new URL('ops/build-assets.mjs', root).pathname, '--manifest', dir + '/manifest.json', '--out', dir + '/credits.html'], { stdio: 'pipe' });
    return { ok: true, out: dir + '/credits.html' };
  } catch (e) {
    return { ok: false, msg: String(e.stderr || e.message) };
  }
};
/* the fixtures are their own minimal manifest. They used to clone the real one and ship its first asset, which only worked
   while the real manifest shipped nothing; the library now ships 46, so a clone would point 46 assets at files that are not
   in the temp dir. The real manifest's own completeness is asserted above, against the real files. */
const clone = () => ({
  version: 2,
  budget: { maxTrianglesPerCity: 5000, maxModelBytesOnWire: 50000, why: 'fixture' },
  packs: [{ id: 'kenney-city-kit', source: 'https://kenney.nl/assets', licence: 'CC0', licence_slug: 'cc0', attribution_required: false, atlas: null, status: 'shipped' }],
  assets: [{ id: 'bench', name: 'bench', pack: 'kenney-city-kit', source: 'https://kenney.nl/assets', author: 'Kenney',
    licence: 'CC0', licence_slug: 'cc0', attribution_required: false, file: 'assets/bench.glb', bytes: 2048,
    triangles: 100, cities: ['*'], categories: ['Street'], status: 'pending' }],
});
const ship = x => Object.assign(x, { status: 'shipped', source: 'https://sketchfab.com/3d-models/x-abc', file: 'assets/bench.glb' });

const good = clone(); ship(good.assets[0]);
const r1 = run(good, { 'bench.glb': good.assets[0].bytes });
assert.ok(r1.ok && existsSync(r1.out), 'a complete, in-budget manifest builds');

const badLicence = clone(); ship(badLicence.assets[0]); badLicence.assets[0].licence_slug = 'by-sa'; badLicence.assets[0].attribution_required = true;
assert.match(run(badLicence, { 'bench.glb': 100 }).msg, /does not accept/, 'a share-alike model is refused');

const noSource = clone(); ship(noSource.assets[0]); noSource.assets[0].source = null;
assert.match(run(noSource, { 'bench.glb': 100 }).msg, /no source link/, 'a shipped model with no source is refused');

const noFile = clone(); ship(noFile.assets[0]);
assert.match(run(noFile).msg, /not on disk/, 'a shipped model whose file is missing is refused');

const overBudget = clone(); ship(overBudget.assets[0]); overBudget.assets[0].triangles = overBudget.budget.maxTrianglesPerCity + 1;
assert.match(run(overBudget, { 'bench.glb': overBudget.assets[0].bytes }).msg, /over the .* budget/, 'a city over its triangle budget is refused');

const lyingBytes = clone(); ship(lyingBytes.assets[0]);
assert.match(run(lyingBytes, { 'bench.glb': Math.round(lyingBytes.assets[0].bytes * 2) }).msg, /declares .* bytes but the file is/, 'a declared size that does not match the file is refused');
