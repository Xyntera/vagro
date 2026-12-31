/* #1583w WHAT SHOUTS AT ONCE. He asked for one mission-style line and nothing else over the play area. This lists every visible
   element that carries text while a player is standing in the world, with its position and size, so the cut is a deletion of
   named things rather than a shorter set of strings. Read-only. */
import puppeteer from 'puppeteer-core';
import { markHeaders } from './lib/mark.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = Number(process.env.PORT || 9606);
const TAG = 'txtinv' + Date.now().toString(36).slice(-5);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
{ const c = await p.target().createCDPSession(); await c.send('Network.enable'); await c.send('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG) }); }
await p.goto('http://127.0.0.1:' + PORT + '/play', { waitUntil: 'domcontentloaded', timeout: 90000 });
await p.waitForFunction('window.__lk', { timeout: 90000 });
await p.evaluate(async () => { const r = await fetch('/api/join', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ name:'TextInv', district:'none', adult:true }) }); const d = await r.json(); localStorage.setItem('lk.account.v1', JSON.stringify({ playerId:d.player.id, token:d.token, name:d.player.name, district:d.player.district, look:d.player.look })); });
await p.reload({ waitUntil: 'domcontentloaded' }); await sleep(2500);
await p.evaluate(() => { const el = document.getElementById('ob-join'); if (el) el.click(); });
await sleep(7000);
const inv = await p.evaluate(() => {
  const out = [];
  const seen = new Set();
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) continue;
    if (el.closest('#mmenu, .lk-side, #panel-chat, #panel-echo, #panel-ludo, #panel-look, #panel-travel')) continue; // panels are not over the world
    const own = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join(' ').trim();
    const txt = own || '';
    if (!txt) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > innerHeight) continue;
    const key = (el.id || el.className || el.tagName) + '|' + txt.slice(0, 24);
    if (seen.has(key)) continue; seen.add(key);
    out.push({ el: el.id || (el.className || '').toString().slice(0, 28), text: txt.slice(0, 60), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) });
  }
  return out;
});
console.log(JSON.stringify({ count: inv.length, items: inv }, null, 1));
await p.screenshot({ path: '/downloads/text-before.png' });
await b.close();
