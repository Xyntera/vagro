/* #1583m WHAT ACTUALLY HAPPENS WHEN YOU WALK THROUGH A COIN. He reported: the label vanished and the goal advanced, but no
   points and no toast. This walks the player onto the nearest pickup, waits for the client's own collect path, and reports
   what the counter, the goal and the toast stack say - so the fix starts from the response, not from a guess. */
import puppeteer from 'puppeteer-core';
import { markHeaders } from './lib/mark.mjs'; /* #1477g a driver that joins without a marker lands in the real population */
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = Number(process.env.PORT || 9602);
const TAG = 'colprobe' + Date.now().toString(36).slice(-5);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
{ const c = await p.target().createCDPSession(); await c.send('Network.enable'); await c.send('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG) }); }
const responses = [];
p.on('response', async r => { const u = r.url(); if (/\/collect/.test(u)) { let body = null; try { body = await r.json(); } catch (e) { body = '<unparsed>'; } responses.push({ status: r.status(), body }); } });
await p.goto('http://127.0.0.1:' + PORT + '/play', { waitUntil: 'domcontentloaded', timeout: 90000 });
await p.waitForFunction('window.__lk', { timeout: 90000 });
await p.evaluate(async () => { const r = await fetch('/api/join', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ name:'CollectProbe', district:'none', adult:true }) }); const d = await r.json(); localStorage.setItem('lk.account.v1', JSON.stringify({ playerId:d.player.id, token:d.token, name:d.player.name, district:d.player.district, look:d.player.look })); });
await p.reload({ waitUntil: 'domcontentloaded' }); await sleep(2500);
await p.evaluate(() => { const el = document.getElementById('ob-join'); if (el) el.click(); });
await sleep(7000);
const before = await p.evaluate(() => ({ pts: (document.getElementById('points-num') || {}).textContent || null, goal: (document.getElementById('goal-banner') || {}).textContent || null }));
const walked = await p.evaluate(async () => {
  const L = window.__lk, player = L.player, world = L.world;
  const city = L.state && L.state.city;
  const acc = JSON.parse(localStorage.getItem('lk.account.v1') || '{}');
  const r = await fetch('/api/pickups?city=' + encodeURIComponent(city), { headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + acc.token } });
  const d = await r.json();
  const list = d.pickups || d.slots || [];
  if (!list.length) return { moved: false, why: 'no pickups served', city, rawKeys: Object.keys(d), raw: JSON.stringify(d).slice(0, 300) };
  if (!list.length) return { moved: false, why: 'no pickups served', city };
  const q = list[0];
  player.x = q.x; player.z = q.z;
  player.group.position.set(q.x, world.groundY(q.x, q.z), q.z);
  for (let i = 0; i < 40; i++) L.step(1 / 60);
  return { moved: true, city, target: { x: q.x, z: q.z, item: q.item || q.type }, count: list.length };
});
await sleep(2500);
const after = await p.evaluate(() => ({ pts: (document.getElementById('points-num') || {}).textContent || null, goal: (document.getElementById('goal-banner') || {}).textContent || null,
  toasts: [...document.querySelectorAll('#toasts .lk-toast')].map(t => t.textContent.trim()).slice(0, 4) }));
console.log(JSON.stringify({ before, walked, after, collectResponses: responses.slice(0, 3) }, null, 1));
await b.close();
