#!/usr/bin/env node
/* #402 the credits page, generated from public/credits.json so the two cannot drift apart.
   Fails loudly and writes nothing if an entry is incomplete or carries a licence this project does not accept: an
   attribution nobody can find, or one with the wrong licence on it, is worse than none. */
import fs from 'node:fs';
import crypto from 'node:crypto';
const root = new URL('..', import.meta.url).pathname;
const raw = fs.readFileSync(root + 'public/credits.json', 'utf8');
const src = JSON.parse(raw);
/* the page carries the hash of the file it was built from, so a test can prove the two are in step without regenerating
   anything: edit credits.json and forget to rebuild, and the hash in the page no longer matches. */
const stamp = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16);
const ACCEPTED = new Set(['cc0', 'by']);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

for (const [i, a] of (src.assets || []).entries()) {
  for (const k of ['name', 'author', 'licence', 'licence_slug', 'source']) {
    if (!a[k]) { console.error('credits: asset ' + i + ' is missing ' + k + ', nothing written'); process.exit(1); }
  }
  if (!ACCEPTED.has(a.licence_slug)) { console.error('credits: asset ' + i + ' uses licence ' + a.licence_slug + ', which this project does not accept. Nothing written.'); process.exit(1); }
  if (!/^https:\/\/sketchfab\.com\//.test(a.source)) { console.error('credits: asset ' + i + ' does not link to its Sketchfab page, nothing written'); process.exit(1); }
}

const rows = (src.assets || []).map(a => `      <li class="card${a.example ? ' ex' : ''}">
        <p class="t">${esc(a.name)}${a.example ? ' <span class="badge">example</span>' : ''}</p>
        <p class="by">by <b>${esc(a.author)}</b> &middot; ${esc(a.licence)}</p>
        ${a.used_for ? `<p class="use">${esc(a.used_for)}</p>` : ''}
        <p class="src"><a href="${esc(a.source)}" rel="noopener">${esc(a.source.replace(/^https:\/\//, ''))}</a></p>
      </li>`).join('\n');

const always = (src.always || []).map(a => `      <li class="card"><p class="t">${esc(a.name)}</p><p class="use">${esc(a.what)}</p><p class="src"><a href="${esc(a.url)}" rel="noopener">${esc(a.url.replace(/^https:\/\//, ''))}</a></p></li>`).join('\n');

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<!-- credits-json-sha: ${stamp} -->
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>Art credits - Vagro</title>
<meta name="description" content="The models and art Vagro is made of, with the author and licence of each." />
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
  .card.ex { border-style: dashed; border-color: rgba(255,138,42,.55); }
  .t { font-weight: 700; font-size: 15px; margin: 0 0 2px; }
  .by { color: #ffd2ad; font-size: 13.5px; margin: 0 0 4px; }
  .use { color: rgba(238,242,244,.78); font-size: 13.5px; margin: 0 0 4px; }
  .src { margin: 0; font-size: 12.5px; word-break: break-all; }
  .badge { font-size: 10.5px; letter-spacing: .1em; text-transform: uppercase; color: #ff9a45; border: 1px solid rgba(255,138,42,.5); border-radius: 999px; padding: 1px 7px; vertical-align: 2px; }
  a { color: #ffb066; }
  a:focus-visible { outline: 2px solid #ffb066; outline-offset: 2px; border-radius: 4px; }
  .back { display: inline-flex; align-items: center; min-height: 44px; margin-top: 18px; font-weight: 700; text-decoration: none; }
  .rules { margin: 14px 0 0; padding-left: 18px; color: rgba(238,242,244,.78); font-size: 13.5px; list-style: disc; }
  .rules li::marker { color: #ff9a45; }
  .rules li { margin: 0 0 6px; }
</style>
</head>
<body>
  <main class="wrap">
    <p class="kicker">Vagro</p>
    <h1>Art credits</h1>
    <p class="sub">Everything in this world is either made for it or used under a licence that allows it. Here is what came from somewhere else.</p>
    <ul>
${rows}
    </ul>
    <ul>
${always}
    </ul>
    <ul class="rules">
${(src.rules || []).map(r => `      <li>${esc(r)}</li>`).join('\n')}
    </ul>
    <a class="back" href="/play">Back to the game</a>
  </main>
</body>
</html>
`;

fs.writeFileSync(root + 'public/credits.html', html);
console.log('credits: ' + (src.assets || []).length + ' asset entries (' + (src.assets || []).filter(a => a.example).length + ' marked example), ' + (src.always || []).length + ' always-credited, page ' + html.length + ' bytes');
