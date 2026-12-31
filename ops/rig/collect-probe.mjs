/* #1583m WHAT ACTUALLY HAPPENS WHEN YOU WALK THROUGH A COIN. He reported: the label vanished and the goal advanced, but no
   points and no toast. This walks the player over the ground around the spawn until the client's own collect request fires, and
   reports the request, the response, the counter, the goal and the toast stack together - so the fix starts from what happened,
   not from a guess about which branch ran.
   It rides the client's own request instead of calling /api/pickups itself: a direct call answers with an error object, so a
   probe that re-implemented the call would be testing its own spelling, not the game. */
import puppeteer from 'puppeteer-core';
import { markHeaders } from './lib/mark.mjs'; /* #1477g a driver that joins without a marker lands in the real population */

const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = Number(process.env.PORT || 9602);
const TAG = 'colprobe' + Date.now().toString(36).slice(-5);

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-gl=swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
{ const c = await p.target().createCDPSession(); await c.send('Network.enable'); await c.send('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG) }); }
const responses = [];
p.on('response', async r => {
  if (!/\/collect/.test(r.url())) return;
  let body = null; try { body = await r.json(); } catch (e) { body = '<unparsed>'; }
  /* the toast is read at the moment of the answer, not seconds later: a toast that appeared and expired is indistinguishable
     from one that never appeared if you only look at the end */
  let toastsNow = [], ptsNow = null;
  try {
    const s2 = await p.evaluate(() => ({ t: [...document.querySelectorAll('#toasts .lk-toast')].map(x => x.textContent.trim()).slice(0, 3), p: (document.getElementById('points-num') || {}).textContent }));
    toastsNow = s2.t; ptsNow = s2.p;
  } catch (e) { /* page busy */ }
  responses.push({ status: r.status(), gained: body && body.gained, serverPoints: body && body.player && body.player.points, counterAtAnswer: ptsNow, toastsAtAnswer: toastsNow, error: body && body.error });
});
await p.goto('http://127.0.0.1:' + PORT + '/play', { waitUntil: 'domcontentloaded', timeout: 90000 });
await p.waitForFunction('window.__lk', { timeout: 90000 });
await p.evaluate(async () => {
  const r = await fetch('/api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'CollectProbe', district: 'none', adult: true }) });
  const d = await r.json();
  localStorage.setItem('lk.account.v1', JSON.stringify({ playerId: d.player.id, token: d.token, name: d.player.name, district: d.player.district, look: d.player.look }));
});
await p.reload({ waitUntil: 'domcontentloaded' }); await sleep(2500);
await p.evaluate(() => { const el = document.getElementById('ob-join'); if (el) el.click(); });
await sleep(7000);

const snap = () => p.evaluate(() => ({
  pts: (document.getElementById('points-num') || {}).textContent || null,
  goal: (document.getElementById('goal-banner') || {}).textContent || null,
  toasts: [...document.querySelectorAll('#toasts .lk-toast')].map(t => t.textContent.trim()).slice(0, 4),
}));
const before = await snap();

/* walk the player over a grid around the spawn; the client collects on proximity, so this needs no knowledge of the slot list */
const grid = await p.evaluate(async () => {
  const L = window.__lk, player = L.player, world = L.world;
  const x0 = player.x, z0 = player.z;
  let steps = 0;
  for (let r = 4; r <= 60 && steps < 220; r += 4) {
    for (let k = 0; k < 12 && steps < 220; k++) {
      const a = (k / 12) * Math.PI * 2;
      const x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r;
      player.x = x; player.z = z; player.group.position.set(x, world.groundY(x, z), z);
      for (let i = 0; i < 6; i++) L.step(1 / 60);
      steps++;
      await new Promise(res => setTimeout(res, 12));
    }
  }
  return { steps, city: L.state && L.state.city, spawn: { x: +x0.toFixed(1), z: +z0.toFixed(1) } };
});
await sleep(2500);
const after = await snap();
console.log(JSON.stringify({ before, grid, after, collectResponses: responses.slice(0, 4), fired: responses.length }, null, 1));
await b.close();
