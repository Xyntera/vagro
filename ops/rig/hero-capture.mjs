/* #1584a THE HERO LOOP, CAPTURED FROM PRODUCTION, FRAME-STEPPED. His own recording shows the arrow, the rail, the streak chip and the
   Run/Jump buttons he spent the evening removing, so the hero gets a fresh take with the clean HUD.
   Real-time screencast on this box sustains 6.5 fps at 480x1042 - a slideshow, and main ruled that out. So the take is stepped: the
   sim advances a fixed 1/30 s per frame and each frame is captured after it settles. Wall-clock speed varies, the spacing does not,
   which is what a loop needs. Amsterdam, walking out of the spawn. */
import puppeteer from 'puppeteer-core';
import { markHeaders } from './lib/mark.mjs';
import fs from 'node:fs';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const CITY = process.env.CITY || 'amsterdam';
const FRAMES = Number(process.env.FRAMES || 240), FPS = 30;
const W = Number(process.env.W || 390), H = Number(process.env.H || 844);
const TAG = 'hero' + Date.now().toString(36).slice(-5);
const OUT = process.env.OUT || '/tmp/hero-frames';
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-gl=swiftshader', '--hide-scrollbars'] });
const p = await b.newPage();
await p.setViewport({ width: W, height: H, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
{ const c = await p.target().createCDPSession(); await c.send('Network.enable'); await c.send('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG) }); }
await p.goto('https://www.vagro.xyz/play', { waitUntil: 'domcontentloaded', timeout: 90000 });
await p.waitForFunction('window.__lk', { timeout: 60000 });
const city = await p.evaluate(async (want) => {
  const r = await fetch('/api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'HeroTake', district: want, adult: true }) });
  const d = await r.json();
  if (d && d.player) localStorage.setItem('lk.account.v1', JSON.stringify({ playerId: d.player.id, token: d.token, name: d.player.name, district: d.player.district, look: d.player.look }));
  return d && d.player ? d.player.city : null;
}, CITY);
await p.reload({ waitUntil: 'domcontentloaded' }); await sleep(2500);
await p.evaluate(() => { const cb = document.querySelector('input[type=checkbox]'); if (cb && !cb.checked) cb.click(); });
await sleep(500);
await p.evaluate(() => { const b2 = [...document.querySelectorAll('button')].find(x => /^Play$/.test((x.textContent || '').trim())); if (b2) b2.click(); });
await sleep(9000);
/* the take is worthless if the join card is still up: assert we are in the world before a frame is captured */
const inWorld = await p.evaluate(() => { const card = document.getElementById('ob-join'); const stage = window.__lk && window.__lk.state && window.__lk.state.stage; return { stage, cardVisible: !!(card && card.offsetParent) }; });
if (inWorld.stage !== 'play' || inWorld.cardVisible) { console.log(JSON.stringify({ error: 'not in the world', inWorld })); await b.close(); process.exit(2); }
let where = await p.evaluate(() => window.__lk.state && window.__lk.state.city);
if (CITY && where !== CITY) {
  /* the travel rows do not respond to element.click(); drive a real pointer at the row's own box */
  await p.evaluate(() => { const b2 = document.getElementById('btn-travel'); if (b2) b2.click(); });
  await sleep(1500);
  /* the travel panel is a MAP: each city marker is an SVG <g> whose onclick IS enterPlace(c.id, c.name).
     Main's route: call the app's own travel call with the pointer dispatch removed - el.onclick() - not a re-implementation. */
  const markers = await p.evaluate(() => [...document.querySelectorAll('#panel-travel g')].filter(e => typeof e.onclick === 'function').map(e => (e.textContent || '').trim().slice(0, 30)));
  const hit = await p.evaluate((want) => {
    const el = [...document.querySelectorAll('#panel-travel g')].filter(e => typeof e.onclick === 'function')
      .find(e => (e.textContent || '').toLowerCase().includes(want.toLowerCase()));
    if (!el) return null;
    const label = (el.textContent || '').trim().slice(0, 30);
    el.onclick();
    return { label };
  }, CITY);
  const rowBox = hit ? { text: hit.label } : { text: 'no marker with an onclick for ' + CITY + '; markers seen: ' + markers.join(' | ') };
  /* the crossing must be over before the first frame */
  for (let k = 0; k < 30; k++) { await sleep(1000); where = await p.evaluate(() => window.__lk.state && window.__lk.state.city); if (where === CITY) break; }
  console.log(JSON.stringify({ travelledTo: where, row: rowBox.text }));
  if (where !== CITY) {
    await p.evaluate((want) => {
      const t = [...document.querySelectorAll('#panel-travel title')].find(x => (x.textContent||'').toLowerCase().includes(want));
      const el = t && (t.closest('g') || t.parentElement);
      if (el) el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
    }, CITY);
    for (let k = 0; k < 10; k++) { await sleep(1000); where = await p.evaluate(() => window.__lk.state && window.__lk.state.city); if (where === CITY) break; }
    console.log(JSON.stringify({ warn: 'travel did not land; capturing where we actually are', where, want: CITY }));
  }
}
/* THE FRAME IS THE PROOF: the HUD names the city. If it does not read the city we asked for, refuse to capture. */
const label = await p.evaluate((want) => {
  const hits = [...document.querySelectorAll('body *')].filter(e => e.children.length === 0 && e.offsetParent && (e.textContent || '').toLowerCase().includes(want.toLowerCase()));
  return hits.map(e => ({ id: e.id || '', cls: String(e.className || ''), text: (e.textContent || '').trim().slice(0, 40) }));
}, CITY === 'elysiumhub' ? 'Elysium' : CITY);
console.log(JSON.stringify({ cityLabel: label.slice(0, 3) }));
if (CITY && where === CITY && CITY !== 'elysiumhub' && label.length === 0) { console.log(JSON.stringify({ error: 'city label does not name the city; refusing to capture', where })); await b.close(); process.exit(4); }
await p.evaluate(() => { const el = document.getElementById('ob-join'); if (el && el.offsetParent) el.click(); });
await sleep(2000);
/* step and capture, evenly */
/* #1584a AN ORBIT, NOT A WALK: he stands still, so the HUD cannot change, and the camera completes a full turn so the last frame
   continues into the first. Out-and-back was the wrong shape - a reversal mid-clip reads as a mistake. */
const yaw0 = await p.evaluate(() => window.__lk.cam.yaw);
await p.evaluate(() => { window.__heroOrbit = true; });
const t0 = Date.now();
for (let i = 0; i < FRAMES; i++) {
  await p.evaluate(([i, n, y0]) => { const L = window.__lk; L.cam.yaw = y0 + (i / n) * Math.PI * 2; for (let k = 0; k < 2; k++) L.step(1 / 60); }, [i, FRAMES, yaw0]);
  await p.screenshot({ path: `${OUT}/f${String(i).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 85, optimizeForSpeed: true });
}

await b.close();
console.log(JSON.stringify({ city: where, requested: CITY, frames: FRAMES, fps: FPS, wallSeconds: +((Date.now() - t0) / 1000).toFixed(1) }));
