/* #1583z After a join, exactly one piece of text is over the world: the mission card. Read at 1s and 4s, because the toast this
   replaced was transient and a single sample cannot tell "never drawn" from "already gone". */
import puppeteer from 'puppeteer-core';
import { markHeaders } from './lib/mark.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = Number(process.env.PORT || 9607);
const TAG = 'jointext' + Date.now().toString(36).slice(-5);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
{ const c = await p.target().createCDPSession(); await c.send('Network.enable'); await c.send('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG) }); }
await p.goto('http://127.0.0.1:' + PORT + '/play', { waitUntil: 'domcontentloaded', timeout: 90000 });
await p.waitForFunction('window.__lk', { timeout: 60000 });
const read = () => p.evaluate(() => ({
  toasts: [...document.querySelectorAll('#toasts .lk-toast')].map(t => t.textContent.trim()),
  card: (() => { const e = document.getElementById('move-hint'); return e && !e.hidden ? (e.querySelector('b') || {}).textContent : null; })(),
  bump: !!document.querySelector('#points-pill.lk-points-bump'),
}));
const sample = [];
await p.evaluate(() => { const cb = document.querySelector('#ob-form input[type=checkbox], input[type=checkbox]'); if (cb && !cb.checked) cb.click(); });
await sleep(400);
await p.evaluate(() => { const el = document.getElementById('ob-join'); if (el) el.click(); });
for (const t of [900, 2000, 4000, 7000]) { await sleep(t === 900 ? 900 : 1500); sample.push({ at: t, ...(await read()) }); }
/* #1583z the priority order, exercised: a refusal while the card is up must take the slot and give it back */
const order = await p.evaluate(async () => {
  const L = window.__lk, card = document.getElementById('move-hint');
  const before = { cardHidden: card.hidden };
  window.__lk.pushToast('That one got away.', 'refuse-test', false);   // a refusal: no deco flag
  await new Promise(r => setTimeout(r, 250));
  const during = { cardHidden: card.hidden, toasts: [...document.querySelectorAll('#toasts .lk-toast')].map(t => t.textContent.trim()) };
  window.__lk.pushToast('+5 points · test', 'deco-test', true);         // a decoration: must be dropped while the card is held
  await new Promise(r => setTimeout(r, 250));
  const deco = { toasts: [...document.querySelectorAll('#toasts .lk-toast')].map(t => t.textContent.trim()) };
  await new Promise(r => setTimeout(r, 4200));
  const after = { cardHidden: card.hidden, toasts: [...document.querySelectorAll('#toasts .lk-toast')].map(t => t.textContent.trim()) };
  return { before, during, deco, after };
});
console.log(JSON.stringify({ sample, order }, null, 1));
await b.close();
