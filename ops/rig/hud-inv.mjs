import puppeteer from 'puppeteer-core';
import { markHeaders } from '/home/sandbox/lw-fresh/ops/rig/lib/mark.mjs';
const PORT = 9590, B = 'http://127.0.0.1:' + PORT, TAG = 'hud' + Date.now().toString(36).slice(-5);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--mute-audio'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const S = (m, params) => p.target().createCDPSession().then(c => c.send(m, params));
await S('Network.enable'); await S('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG) });
await p.goto(B + '/play', { waitUntil: 'domcontentloaded', timeout: 45000 });
await p.waitForFunction('window.__lk', { timeout: 45000 });
await p.evaluate(async () => {
  const r = await fetch('/api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'HudInv', district: 'none', adult: true }) });
  const d = await r.json();
  localStorage.setItem('lk.account.v1', JSON.stringify({ playerId: d.player.id, token: d.token, name: d.player.name, district: d.player.district, look: d.player.look }));
});
await p.reload({ waitUntil: 'domcontentloaded' }); await sleep(3500);
await p.evaluate(() => { const el = document.getElementById('ob-join'); if (el) el.click(); });
await sleep(5000);
const inv = await p.evaluate(() => {
  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.position !== 'fixed' && cs.position !== 'sticky') continue;
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) continue;
    if (r.bottom < 0 || r.top > innerHeight) continue;
    out.push({ id: el.id || null, cls: (el.className || '').toString().slice(0, 40), tag: el.tagName, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), text: (el.innerText || '').replace(/\s+/g, ' ').slice(0, 40) });
  }
  return out;
});
console.log(JSON.stringify(inv, null, 1).slice(0, 3000));
await p.screenshot({ path: '/downloads/hud-390-after.png' });
await b.close();
