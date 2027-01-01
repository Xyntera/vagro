/* #1585 THE JOURNEY SILENCE: a player taps a city, the panel closes, and nothing says why. This probe reproduces the refusal the
   real site gives a player who tries to leave too soon, and reads back what the player would actually see afterwards.
   The crossing is started the way the app starts it - the map marker's own onclick, which is enterPlace - not by re-implementing
   the request. */
import puppeteer from 'puppeteer-core';
import { markHeaders } from '/home/sandbox/lw-clean/ops/rig/lib/mark.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.URL || 'http://127.0.0.1:9721/play';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
{ const c = await p.target().createCDPSession(); await c.send('Network.enable'); await c.send('Network.setExtraHTTPHeaders', { headers: markHeaders('jrn' + Date.now().toString(36).slice(-5)) }); }
await p.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForFunction('window.__lk', { timeout: 45000 });
await p.evaluate(() => { const cb = document.querySelector('input[type=checkbox]'); if (cb && !cb.checked) cb.click(); });
await sleep(300);
await p.evaluate(() => { const b2 = [...document.querySelectorAll('button')].find(x => /^Play$/.test((x.textContent||'').trim())); if (b2) b2.click(); });
await sleep(8000);
const city0 = await p.evaluate(() => window.__lk.state.city);
await p.evaluate(() => { const t = document.getElementById('btn-travel'); if (t) t.click(); });
await sleep(1800);
const asked = await p.evaluate(() => {
  const el = [...document.querySelectorAll('#panel-travel g')].filter(e => typeof e.onclick === 'function')
    .find(e => !(e.textContent || '').toLowerCase().includes('elysium') && (e.textContent || '').trim().length > 2);
  if (!el) return null;
  const label = (el.textContent || '').trim().slice(0, 24);
  el.onclick();
  return { label };
});
/* a refusal is transient: sample it rather than reading once, so "never drawn" and "already gone" cannot be confused */
let seen = []; let shotTaken = false;
for (let k = 0; k < 12; k++) {
  await sleep(400);
  const t = await p.evaluate(() => [...document.querySelectorAll('#toasts .lk-toast')].map(n => (n.textContent || '').trim()).filter(Boolean));
  if (t.length) {
    seen.push(t.join(' | '));
    /* THE FRAME HAS TO BE TAKEN WHILE THE SENTENCE IS UP: a refusal is transient, and a frame taken after it clears proves nothing */
    if (!shotTaken) { shotTaken = true; await p.screenshot({ path: '/tmp/journey-refusal.png' }); }
  }
}
await sleep(600);
const after = await p.evaluate(() => ({
  city: window.__lk.state.city,
  panelOpen: !!(document.getElementById('panel-travel') && document.getElementById('panel-travel').offsetParent),
  refusal: [...document.querySelectorAll('#toasts .lk-toast')].map(t => (t.textContent || '').trim()).filter(Boolean).slice(0, 3),
  panelLine: (document.getElementById('travel-results') || {}).textContent || '',
}));
const presence = await p.evaluate(() => ({ pill: (document.getElementById('presence-pill') || {}).hidden === false ? (document.getElementById('presence-num') || {}).textContent : null, remotes: (window.__lk.remotes && window.__lk.remotes.size) || 0 }));
console.log(JSON.stringify({ presence, shotTaken }));
await b.close();
const spoke = seen.length > 0 || after.refusal.length > 0;
/* #1585 the sentence must also start with a capital: a lowercase line is the tell of text drawn raw from a code path */
const capitalised = seen.length ? /^[A-Z]/.test(seen[0]) : false;
console.log(JSON.stringify({ asked, cityBefore: city0, cityAfter: after.city, panelOpenAfter: after.panelOpen, refusalShown: seen.slice(0, 3), panelLine: after.panelLine.slice(0, 80), spoke, capitalised }));
