/* #1583q WHAT A REFUSED COLLECT SAYS OUT LOUD. He reported: walked through a coin, the label vanished, the goal advanced, no points
   and no toast. An award is measured working (ops/rig/collect-probe.mjs), so the remaining shape is a refusal - and the 409 branch
   only speaks if THIS pickup's praise line is still the newest thing in the toast slot. This forces that refusal and watches the
   screen: the first two collects pass through, the third is answered 409 after a delay, which is the case where the praise has
   already been replaced. */
import puppeteer from 'puppeteer-core';
import { markHeaders } from './lib/mark.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = Number(process.env.PORT || 9603);
const TAG = 'refprobe' + Date.now().toString(36).slice(-5);
const REFUSE_AFTER = Number(process.env.REFUSE_AFTER || 2);   // let this many through, refuse the next
const REFUSE_DELAY_MS = Number(process.env.REFUSE_DELAY || 1200);

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-gl=swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
{ const c = await p.target().createCDPSession(); await c.send('Network.enable'); await c.send('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG) }); }
let seen = 0, refused = 0;
const log = [];
await p.setRequestInterception(true);
p.on('request', async req => {
  if (!/\/collect/.test(req.url())) return req.continue();
  seen++;
  if (seen !== REFUSE_AFTER + 1) return req.continue();
  refused++;
  const before = await p.evaluate(() => [...document.querySelectorAll('#toasts .lk-toast')].map(t => t.textContent.trim()).slice(0, 3)).catch(() => []);
  await sleep(REFUSE_DELAY_MS);
  await req.respond({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'too far from that pickup' }) });
  log.push({ collectNo: seen, toastsBeforeRefusal: before });
  await sleep(400);
  log[log.length - 1].toastsAfterRefusal = await p.evaluate(() => [...document.querySelectorAll('#toasts .lk-toast')].map(t => t.textContent.trim()).slice(0, 3)).catch(() => []);
  await p.evaluate(() => { window.__refused = true; }).catch(() => {});
  log[log.length - 1].pointsAfter = await p.evaluate(() => (document.getElementById('points-num') || {}).textContent).catch(() => null);
});

await p.goto('http://127.0.0.1:' + PORT + '/play', { waitUntil: 'domcontentloaded', timeout: 90000 });
await p.waitForFunction('window.__lk', { timeout: 90000 });
await p.evaluate(async () => {
  const r = await fetch('/api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'RefProbe', district: 'none', adult: true }) });
  const d = await r.json();
  localStorage.setItem('lk.account.v1', JSON.stringify({ playerId: d.player.id, token: d.token, name: d.player.name, district: d.player.district, look: d.player.look }));
});
await p.reload({ waitUntil: 'domcontentloaded' }); await sleep(2500);
await p.evaluate(() => { const el = document.getElementById('ob-join'); if (el) el.click(); });
await sleep(7000);
const before = await p.evaluate(() => ({ pts: (document.getElementById('points-num') || {}).textContent, toasts: [...document.querySelectorAll('#toasts .lk-toast')].map(t => t.textContent.trim()) }));
const grid = await p.evaluate(async () => {
  const L = window.__lk, player = L.player, world = L.world;
  const x0 = player.x, z0 = player.z;
  for (let r = 4; r <= 60; r += 4) {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r;
      player.x = x; player.z = z; player.group.position.set(x, world.groundY(x, z), z);
      for (let i = 0; i < 6; i++) L.step(1 / 60);
      await new Promise(res => setTimeout(res, 12));
      if (window.__refused) return { stoppedAfter: r };
    }
  }
  return { stoppedAfter: null };
});
await sleep(1500);
const after = await p.evaluate(() => ({ pts: (document.getElementById('points-num') || {}).textContent, toasts: [...document.querySelectorAll('#toasts .lk-toast')].map(t => t.textContent.trim()) }));
console.log(JSON.stringify({ before, grid, requests: seen, refusals: refused, log, after }, null, 1));
await b.close();
