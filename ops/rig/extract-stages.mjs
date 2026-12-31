/* #1581 REGENERATE public/stages.json FROM THE CLIENT THAT BUILDS THE STAGES.

   `stages.json`'s own header named `scripts/extract-stages.mjs`, which is not in this repository and never was - so the file had
   been partly hand-maintained since the day it was written, and the hub's rect had to be read by hand. This is that generator,
   living where the browser dependency already lives.

   HOW IT READS: the client exposes `window.__lk.loadCity(city)` and `window.__lk.worldData`, so the generator loads each city in
   the real page and reads the stage the builder actually placed - the same numbers the client uses for `onStage`, not a
   re-derivation of the siting loop.

   WHAT IT WRITES: every city the client can build that has a stage, plus the existing entries it cannot re-read (kept and marked,
   never silently dropped). Usage: node extract-stages.mjs [--write] */
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const puppeteer = (await import('puppeteer-core')).default;
const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const WRITE = process.argv.includes('--write');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const PORT = 9481 + (process.pid % 15), DATA = '/tmp/lk-ex-' + process.pid + '.json';
const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false' }); delete env.DATABASE_URL;
const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
const B = 'http://127.0.0.1:' + PORT;
for (let i = 0; i < 100; i++) { const ok = await fetch(B + '/api/health').then(r => r.ok).catch(() => false); if (ok) break; await sleep(100); }
const cities = [...new Set([...fs.readFileSync(ROOT + '/public/cities.js', 'utf8').matchAll(/^ {2}([a-z][a-z0-9]*): \{/gm)].map(m => m[1]))];
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--mute-audio'] });
const p = await b.newPage();
await p.setViewport({ width: 900, height: 600 });
await p.goto(B + '/play', { waitUntil: 'domcontentloaded', timeout: 90000 });
await p.waitForFunction('window.__lk', { timeout: 90000 });
await p.evaluate(async () => {
  const r = await fetch('/api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'ExStages', district: 'none', adult: true }) });
  const d = await r.json();
  localStorage.setItem('lk.account.v1', JSON.stringify({ playerId: d.player.id, token: d.token, name: d.player.name, district: d.player.district, look: d.player.look }));
  localStorage.removeItem('lk.lastCity');
});
await p.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
await sleep(3000);
await p.evaluate(() => { const el = document.getElementById('ob-join'); if (el) el.click(); });
await sleep(5000);
const out = {}; const noStage = [];
for (const city of cities) {
  try {
    /* READ IN THE SAME EVALUATE THAT AWAITS THE LOAD. A separate wait-for-city poll can miss: the next ping's reply adopts the
       city the SERVER has for the account, so a page parked in the hub reverts the moment a ping lands - which is why mumbai and
       bangkok timed out here while 38 others were read in the gap. Awaiting the load and reading worldData in one turn is the
       only moment the stage is guaranteed to be the city just built. */
    const s = await p.evaluate(async (c) => {
      await window.__lk.loadCity(c, { silent: true });
      const st = window.__lk.worldData && window.__lk.worldData.stage;
      return JSON.stringify(st ? { city: window.__lk.state.city, x: st.x, z: st.z, w: st.w, d: st.d } : null);
    }, city);
    const st = JSON.parse(s || 'null');
    /* READ AND FOUND NOTHING IS NOT THE SAME AS COULD NOT READ. A city that builds without a stage is a city where a show
       cannot be hosted, so its entry is REMOVED rather than kept: mumbai is listed in the file at (-58, 11) and the client
       builds no stage there at all, which is a phantom stage - Events.create would accept a show at a rect where nothing is. */
    if (!st) { noStage.push(city); console.log('NOSTAGE ' + city); continue; }
    out[city] = { x: st.x, z: st.z, w: st.w, d: st.d };
    console.log('STAGE ' + city + ' ' + JSON.stringify(out[city]));
  } catch (e) { console.log('SKIP ' + city + ' ' + String(e).slice(0, 80)); }
}
await b.close(); srv.kill();
if (WRITE) {
  const file = ROOT + '/public/stages.json';
  const cur = JSON.parse(fs.readFileSync(file, 'utf8'));
  const merged = Object.assign({}, cur.stages, out);
  for (const c of noStage) delete merged[c];
  /* #1582d A STAGE IN A CITY THE CLIENT CANNOT BUILD IS A STAGE NOBODY CAN STAND ON. The merge keeps entries it could not re-read,
     which is right for a city that failed to load, and wrong for a city the client has never had: kerala sat in this file with a
     rect while public/cities.js has no kerala at all, so Events.create would accept a show in a world the client cannot draw. The
     city list is the authority for what exists, so anything outside it is dropped and named. */
  const buildable = new Set(cities);
  const dropped = [];
  for (const c of Object.keys(merged)) if (!buildable.has(c)) { delete merged[c]; dropped.push(c); }
  if (noStage.length) console.log('DROPPED ' + noStage.join(',') + ' (built without a stage)');
  if (dropped.length) console.log('DROPPED ' + dropped.join(',') + ' (not a city the client can build)');
  const body = {
    _comment: 'Generated by ops/rig/extract-stages.mjs from the client city generator: each city is loaded in the real page and the stage rect the builder placed is read from window.__lk.worldData.stage. Regenerate when cities.js/world.js stage placement changes. Entries the generator could not read are kept from the previous file rather than dropped.',
    stages: merged,
  };
  fs.writeFileSync(file, JSON.stringify(body, null, 2) + '\n');
  console.log('WROTE ' + Object.keys(merged).length + ' stages');
}
