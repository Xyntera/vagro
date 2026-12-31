/* #1583u WHAT CLOSES THE CHAT PANEL. He reported the chat input disappearing from the HUD and having to reopen it from the Menu.
   `panel-chat` is visible only while state.panel === 'chat' (app.js:1163), so anything that moves state.panel closes it. This does
   not guess at the trigger: it wraps the element's own `hidden` setter, records the call stack of every change, and holds a chat
   open through the actions a player takes - opening the Menu, Escape, walking, travelling. Read-only apart from driving the UI. */
import puppeteer from 'puppeteer-core';
import { markHeaders } from './lib/mark.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = Number(process.env.PORT || 9605);
const TAG = 'chattrace' + Date.now().toString(36).slice(-5);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
{ const c = await p.target().createCDPSession(); await c.send('Network.enable'); await c.send('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG) }); }
await p.goto('http://127.0.0.1:' + PORT + '/play', { waitUntil: 'domcontentloaded', timeout: 90000 });
await p.waitForFunction('window.__lk', { timeout: 90000 });
await p.evaluate(async () => { const r = await fetch('/api/join', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ name:'ChatTrace', district:'none', adult:true }) }); const d = await r.json(); localStorage.setItem('lk.account.v1', JSON.stringify({ playerId:d.player.id, token:d.token, name:d.player.name, district:d.player.district, look:d.player.look })); });
await p.reload({ waitUntil: 'domcontentloaded' }); await sleep(2500);
await p.evaluate(() => { const el = document.getElementById('ob-join'); if (el) el.click(); });
await sleep(6000);

await p.evaluate(() => {
  window.__chatLog = [];
  const el = document.getElementById('panel-chat');
  let v = el.hidden;
  Object.defineProperty(el, 'hidden', {
    configurable: true,
    get() { return v; },
    set(nv) {
      if (nv !== v) {
        const st = (new Error().stack || '').split('\n').slice(2, 5).map(s => s.trim().replace(/^at /, '')).join(' | ');
        window.__chatLog.push({ t: Date.now(), hidden: !!nv, stack: st });
      }
      v = nv;
      if (nv) el.setAttribute('hidden', ''); else el.removeAttribute('hidden');
    }
  });
});
const step = async (name, fn) => { await fn(); await sleep(700); const st = await p.evaluate(() => ({ panel: window.__lk.state && window.__lk.state.panel, hidden: document.getElementById('panel-chat').hidden, log: window.__chatLog.slice(-3) })); console.log(name, JSON.stringify(st)); };

await step('open chat', async () => { await p.evaluate(() => { const b2 = [...document.querySelectorAll('button')].find(x => /chat/i.test(x.getAttribute('aria-label') || '') || x.id === 'btn-chat'); if (b2) b2.click(); }); });
await step('open menu', async () => { await p.evaluate(() => { const m = document.getElementById('btn-menu'); if (m) m.click(); }); });
await step('close menu', async () => { await p.evaluate(() => { const m = document.getElementById('menu-close'); if (m) m.click(); }); });
await step('escape', async () => { await p.keyboard.press('Escape'); });
await step('walk', async () => { await p.evaluate(() => { const L = window.__lk; for (let i = 0; i < 60; i++) L.step(1 / 60); }); });
await step('after 3s idle', async () => { await sleep(3000); });
await b.close();
