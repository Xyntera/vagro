/* #1582g DOES FREE ROAM PUT ANY GAMEPLAY POINT INSIDE A BUILDING? A COUNT PER CITY, NOT A VERDICT.

   A walking player can now stand inside geometry (#1078). Every gameplay distance the game samples from player.x/z therefore
   accepts a position inside a building: pickups (the collect radius), the landmark a stamp is taken at, and the stage a show is
   hosted on. This loads each city the client can build, reads that city's colliders, and asks of every pickup spot, the landmark
   and the stage rect whether it sits inside a collider footprint - and whether its clearances still work.

   Reachable BEFORE means "not inside a collider": the resolver kept a player out of that footprint, so a point inside it could not
   be stood on. Reachable AFTER is yes for everything, because nothing pushes a walking player out any more. So the interesting
   number is how many points were inside a footprint all along. */
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import { markHeaders } from '/home/sandbox/lw-fresh/ops/rig/lib/mark.mjs';

const PORT = Number(process.env.PORT || 9570);
const B = 'http://127.0.0.1:' + PORT;
const TAG = 'aud' + Date.now().toString(36).slice(-5);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cities = [...new Set([...fs.readFileSync('/home/sandbox/lw-fresh/public/cities.js', 'utf8').matchAll(/^ {2}([a-z][a-z0-9]*): \{/gm)].map(m => m[1]))];

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--mute-audio'] });
const p = await b.newPage();
await p.setViewport({ width: 900, height: 600 });
const S = (m, params) => p.target().createCDPSession().then(c => c.send(m, params));
await S('Network.enable');
await S('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG) });
await p.goto(B + '/play', { waitUntil: 'domcontentloaded', timeout: 90000 });
await p.waitForFunction('window.__lk', { timeout: 90000 });
const who = await p.evaluate(async () => {
  const r = await fetch('/api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'CollAudit', district: 'none', adult: true }) });
  const d = await r.json();
  localStorage.setItem('lk.account.v1', JSON.stringify({ playerId: d.player.id, token: d.token, name: d.player.name, district: d.player.district, look: d.player.look }));
  return { id: d.player.id, token: d.token };
});
await p.reload({ waitUntil: 'domcontentloaded' });
await sleep(3500);
await p.evaluate(() => { const el = document.getElementById('ob-join'); if (el) el.click(); });
await sleep(3500);

const inside = (c, x, z) => {
  if (c.off || c.wallEast) return false;
  if (c.hw !== undefined) return Math.abs(x - c.x) < c.hw && Math.abs(z - c.z) < c.hd;
  return typeof c.r === 'number' && Math.hypot(x - c.x, z - c.z) < c.r;
};
const rows = [], flagged = { pickups: [], landmarks: [], stages: [] };
let pickTotal = 0, pickIn = 0, stageTotal = 0, stageIn = 0, landTotal = 0, landIn = 0;
for (const city of cities) {
  let slots = [];
  try {
    const r = await fetch(B + '/api/players/' + who.id + '/pickups?city=' + city, { headers: { authorization: 'Bearer ' + who.token, ...markHeaders(TAG) } });
    if (r.ok) slots = (await r.json()).slots || [];
  } catch {}
  const w = await p.evaluate(async (c) => {
    try { await window.__lk.loadCity(c, { silent: true }); } catch (e) { return null; }
    const wd = window.__lk.worldData; if (!wd) return null;
    return {
      colliders: (wd.colliders || []).map(k => ({ x: k.x, z: k.z, hw: k.hw, hd: k.hd, r: k.r, off: !!k.off, wallEast: !!k.wallEast })),
      stage: wd.stage ? { x: wd.stage.x, z: wd.stage.z, w: wd.stage.w, d: wd.stage.d } : null,
      landmark: wd.landmarkBase ? { x: wd.landmarkBase.x, z: wd.landmarkBase.z } : null,
    };
  }, city);
  if (!w) { rows.push({ city, skipped: 'could not read' }); continue; }
  const pickInCity = slots.filter(s => w.colliders.some(c => inside(c, s.x, s.z)));
  pickTotal += slots.length; pickIn += pickInCity.length;
  for (const s of pickInCity) flagged.pickups.push({ city, item: s.item, x: s.x, z: s.z });
  let stageHit = false;
  if (w.stage) {
    stageTotal++;
    const pts = [[w.stage.x, w.stage.z], [w.stage.x - w.stage.w / 2, w.stage.z - w.stage.d / 2], [w.stage.x + w.stage.w / 2, w.stage.z + w.stage.d / 2]];
    stageHit = pts.some(([x, z]) => w.colliders.some(c => inside(c, x, z)));
    if (stageHit) { stageIn++; flagged.stages.push({ city, ...w.stage }); }
  }
  let landHit = false;
  if (w.landmark) {
    landTotal++;
    /* THE LANDMARK SITS INSIDE ITS OWN COLLIDER BY CONSTRUCTION, so its own footprint is not a finding: skip the collider centred on
       it and ask whether anything ELSE covers it. Measured the naive way, 40 of 40 landmarks read "inside" - a number that would
       have been reported as a problem and is not one. */
    landHit = w.colliders.some(c => inside(c, w.landmark.x, w.landmark.z) && Math.hypot(c.x - w.landmark.x, c.z - w.landmark.z) > 2);
    if (landHit) { landIn++; flagged.landmarks.push({ city, ...w.landmark }); }
  }
  rows.push({ city, pickups: slots.length, pickupsIn: pickInCity.length, stage: !!w.stage, stageIn: stageHit, landmark: !!w.landmark, landmarkIn: landHit, colliders: w.colliders.length });
}
await b.close();
console.log(JSON.stringify({ cities: cities.length, pickTotal, pickIn, stageTotal, stageIn, landTotal, landIn, flagged, perCity: rows.filter(r => r.skipped || r.pickupsIn || r.stageIn || r.landmarkIn) }, null, 1));
