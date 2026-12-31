/* #1583t WHICH PANEL SAYS WHAT. He reported Echo Dance showing "Your turn" in the header while the footer said "Watch the moves...".
   "Your turn" is Ludo's status line, so the question is whether switching from Ludo to Echo leaves the Ludo panel standing.
   This opens Ludo, follows the in-panel link to Echo, and reads every visible panel's own text in one frame. Read-only. */
import puppeteer from 'puppeteer-core';
import { markHeaders } from './lib/mark.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = Number(process.env.PORT || 9604);
const TAG = 'echoprobe' + Date.now().toString(36).slice(-5);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
{ const c = await p.target().createCDPSession(); await c.send('Network.enable'); await c.send('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG) }); }
await p.goto('http://127.0.0.1:' + PORT + '/play', { waitUntil: 'domcontentloaded', timeout: 90000 });
await p.waitForFunction('window.__lk', { timeout: 90000 });
await p.evaluate(async () => { const r = await fetch('/api/join', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ name:'EchoProbe', district:'none', adult:true }) }); const d = await r.json(); localStorage.setItem('lk.account.v1', JSON.stringify({ playerId:d.player.id, token:d.token, name:d.player.name, district:d.player.district, look:d.player.look })); });
await p.reload({ waitUntil: 'domcontentloaded' }); await sleep(2500);
await p.evaluate(() => { const el = document.getElementById('ob-join'); if (el) el.click(); });
await sleep(6000);
const read = () => p.evaluate(() => {
  const vis = id => { const e = document.getElementById(id); if (!e) return 'missing'; const cs = getComputedStyle(e); return (e.hidden || cs.display === 'none') ? 'hidden' : 'visible'; };
  const txt = id => { const e = document.getElementById(id); return e ? e.textContent.trim().slice(0, 80) : null; };
  return { ludo: vis('panel-ludo'), echo: vis('panel-echo'), ludoStatus: txt('ludo-status'), echoStatus: txt('echo-status'), echoSub: (document.querySelector('#echo-menu .lk-sub') || {}).textContent };
});
const steps = {};
steps.start = await read();
await p.evaluate(() => { const b2 = document.getElementById('games-ludo'); if (b2) b2.click(); });
await sleep(600);
steps.ludoOpen = await read();
/* the frame that is left: a LIVE game, then the switch. Ludo's status only fills in mid-game. */
await p.evaluate(() => { const b3 = document.getElementById('ludo-bot'); if (b3) b3.click(); });
await sleep(2500);
steps.ludoLive = await read();
await p.evaluate(() => { const a = document.getElementById('ludo-toecho'); if (a) a.click(); });
await sleep(1200);
steps.afterEchoLinkLive = await read();
steps.visibleText = await p.evaluate(() => {
  const out = [];
  for (const el of document.querySelectorAll('.lk-side, #panel-echo, #panel-ludo')) {
    const cs = getComputedStyle(el);
    if (el.hidden || cs.display === 'none') continue;
    out.push({ id: el.id, text: el.innerText.replace(/\n+/g, ' | ').slice(0, 220) });
  }
  return out;
});
await p.screenshot({ path: '/downloads/echo-after-ludo-link.png' });
console.log(JSON.stringify(steps, null, 1));
await b.close();
