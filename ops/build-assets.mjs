#!/usr/bin/env node
/* #403 the asset pipeline's build step. One manifest is the source of truth: this validates it, holds the budgets, and
   generates the credits page from it. A model cannot ship without an author, a licence and a source link, because the
   validator refuses it here rather than in a review nobody runs.
   Fails loudly and writes nothing on any violation. */
import fs from 'node:fs';
import crypto from 'node:crypto';

const root = new URL('..', import.meta.url).pathname;
/* --manifest and --out exist so the validator can be tested on fixtures. The defaults are the real ones. */
const argOf = (name, dflt) => { const i = process.argv.indexOf(name); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt; };
const manifestPath = argOf('--manifest', root + 'public/assets/manifest.json');
const outPath = argOf('--out', root + 'public/credits.html');
const assetDir = manifestPath.includes('/public/assets/') ? root + 'public/' : manifestPath.slice(0, manifestPath.lastIndexOf('/') + 1);
const raw = fs.readFileSync(manifestPath, 'utf8');
const m = JSON.parse(raw);
const fail = msg => { console.error('assets: ' + msg + ' - nothing written'); process.exit(1); };
const ACCEPTED = new Set(['cc0', 'by']);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const budget = m.budget || {};
const maxTris = Number(budget.maxTrianglesPerCity || 0);
const maxBytes = Number(budget.maxModelBytesOnWire || 0);
const ids = new Set();
const packs = new Map((m.packs || []).map(p => [p.id, p]));

for (const p of m.packs || []) {
  if (!ACCEPTED.has(p.licence_slug)) fail('pack ' + p.id + ' uses licence ' + p.licence_slug + ', which this project does not accept');
  if (p.attribution_required && !p.source) fail('pack ' + p.id + ' needs attribution but has no source');
}

let shippedBytes = 0, shippedTris = 0;
const perCity = new Map();
for (const a of m.assets || []) {
  if (!a.id || ids.has(a.id)) fail('asset id missing or duplicated: ' + a.id);
  ids.add(a.id);
  for (const k of ['name', 'author', 'licence_slug']) if (!a[k]) fail('asset ' + a.id + ' is missing ' + k);
  if (!ACCEPTED.has(a.licence_slug)) fail('asset ' + a.id + ' uses licence ' + a.licence_slug + ', which this project does not accept');
  const needsCredit = a.licence_slug !== 'cc0';
  if (Boolean(a.attribution_required) !== needsCredit) fail('asset ' + a.id + ' has attribution_required=' + a.attribution_required + ' but licence ' + a.licence_slug + ' says ' + needsCredit);
  if (a.pack && !packs.has(a.pack)) fail('asset ' + a.id + ' names pack ' + a.pack + ', which is not declared');
  if (a.status !== 'shipped') continue;
  if (!a.source || !/^https:\/\//.test(a.source)) fail('shipped asset ' + a.id + ' has no source link');
  const file = a.file.startsWith('assets/') ? assetDir + a.file : assetDir + a.file;
  if (!fs.existsSync(file)) fail('shipped asset ' + a.id + ' points at ' + a.file + ', which is not on disk');
  const bytes = fs.statSync(file).size;
  if (a.bytes && Math.abs(bytes - a.bytes) > Math.max(64, a.bytes * 0.05)) fail('shipped asset ' + a.id + ' declares ' + a.bytes + ' bytes but the file is ' + bytes);
  if (!a.triangles) fail('shipped asset ' + a.id + ' has no triangle count');
  shippedBytes += bytes;
  shippedTris += a.triangles;
  for (const c of a.cities || ['*']) perCity.set(c, (perCity.get(c) || 0) + a.triangles);
}

for (const [city, tris] of perCity) {
  if (maxTris && tris > maxTris) fail('city ' + city + ' would carry ' + tris + ' triangles of imported assets, over the ' + maxTris + ' budget');
}
if (maxBytes && shippedBytes > maxBytes) fail('shipped models are ' + shippedBytes + ' bytes, over the ' + maxBytes + ' budget');

/* the credits page, generated from the same manifest the loader reads */
const shipped = (m.assets || []).filter(a => a.status === 'shipped' && a.attribution_required);
const shippedPacks = (m.packs || []).filter(p => p.status === 'shipped' && p.attribution_required);
const rows = [...shipped.map(a => ({ name: a.name, by: a.author, licence: a.licence, source: a.source, use: (a.categories || []).join(', ') })),
              ...shippedPacks.map(p => ({ name: p.id, by: '', licence: p.licence, source: p.source, use: 'pack' }))];
const stamp = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
const anySketchfab = [...(m.assets || []), ...(m.packs || [])].some(x => /sketchfab\.com/.test(String(x.source || '')) && x.status === 'shipped');

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<!-- credits-manifest-sha: ${stamp} -->
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>Art credits - Vagro</title>
<meta name="description" content="The imported models Vagro uses, with the author and licence of each." />
<style>
  :root { color-scheme: dark; }
  body { margin: 0; background: #07090b; color: #eef2f4; font: 15px/1.5 system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
  .wrap { max-width: 640px; margin: 0 auto; padding: 20px 16px calc(28px + env(safe-area-inset-bottom)); }
  h1 { font-size: 22px; margin: 6px 0 4px; }
  .kicker { font-size: 11px; letter-spacing: .18em; text-transform: uppercase; color: #ff9a45; margin: 0; }
  p { margin: 0 0 10px; }
  .sub { color: rgba(238,242,244,.72); font-size: 14px; }
  ul { list-style: none; margin: 14px 0 0; padding: 0; display: grid; gap: 10px; }
  .card { background: #0e1016; border: 1px solid rgba(255,138,42,.28); border-radius: 14px; padding: 12px 14px; }
  .t { font-weight: 700; font-size: 15px; margin: 0 0 2px; }
  .by { color: #ffd2ad; font-size: 13.5px; margin: 0 0 4px; }
  .use { color: rgba(238,242,244,.78); font-size: 13.5px; margin: 0 0 4px; }
  .src { margin: 0; font-size: 12.5px; word-break: break-all; }
  a { color: #ffb066; }
  a:focus-visible { outline: 2px solid #ffb066; outline-offset: 2px; border-radius: 4px; }
  .back { display: inline-flex; align-items: center; min-height: 44px; margin-top: 18px; font-weight: 700; text-decoration: none; }
  .rules { margin: 14px 0 0; padding-left: 18px; color: rgba(238,242,244,.78); font-size: 13.5px; list-style: disc; }
  .rules li { margin: 0 0 6px; }
  .rules li::marker { color: #ff9a45; }
  .empty { color: rgba(238,242,244,.72); font-size: 14px; }
</style>
</head>
<body>
  <main class="wrap">
    <p class="kicker">Vagro</p>
    <h1>Art credits</h1>
    <p class="sub">Everything in this world is either made for it or used under a licence that allows it. Here is what came from somewhere else.</p>
    ${rows.length ? `<ul>
${rows.map(r => `      <li class="card">
        <p class="t">${esc(r.name)}</p>
        <p class="by">${r.by ? 'by <b>' + esc(r.by) + '</b> &middot; ' : ''}${esc(r.licence)}</p>
        ${r.use ? `<p class="use">${esc(r.use)}</p>` : ''}
        <p class="src"><a href="${esc(r.source)}" rel="noopener">${esc(String(r.source).replace(/^https:\/\//, ''))}</a></p>
      </li>`).join('\n')}
    </ul>` : '<p class="empty">No imported art is in the game yet. Everything you see was built for it.</p>'}
    ${anySketchfab ? `<ul>
      <li class="card"><p class="t">Sketchfab</p><p class="use">model hosting, and the Data API this project searches with</p><p class="src"><a href="https://sketchfab.com" rel="noopener">sketchfab.com</a></p></li>
    </ul>` : ''}
    <ul class="rules">
      <li>Imported models are used under CC0 or CC BY. Nothing share-alike, nothing no-derivatives, nothing non-commercial.</li>
      <li>CC0 models need no credit line; CC BY models do, and each one here names its author and links to where it came from.</li>
      <li>A model does not ship in the game without an entry on this page.</li>
    </ul>
    <a class="back" href="/play">Back to the game</a>
  </main>
</body>
</html>
`;
fs.writeFileSync(outPath, html);

const pending = (m.assets || []).filter(a => a.status !== 'shipped').length;
console.log('assets: ' + (m.assets || []).length + ' declared (' + pending + ' pending), ' + shipped.length + ' shipped and credited, '
  + shippedTris + ' triangles / ' + shippedBytes + ' bytes in the build, budget ' + maxTris + ' tris per city and ' + maxBytes + ' bytes. Page ' + html.length + ' bytes.');
