/* WHAT IS ON THE PHONE HUD, and what is only there on a desktop. Lists every visible control with its box, so a claim about a
   control appearing or disappearing is a measurement rather than a memory of a frame. */
import puppeteer from 'puppeteer-core';
import { markHeaders } from '/home/sandbox/lw-clean/ops/rig/lib/mark.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.URL || 'http://127.0.0.1:9787/play';
const TAG = 'inv' + Date.now().toString(36).slice(-5);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=swiftshader'] });
async function inv(w, h) {
  const p = await b.newPage();
  await p.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: w < 600, hasTouch: w < 600 });
  { const c = await p.target().createCDPSession(); await c.send('Network.enable'); await c.send('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG + w) }); }
  await p.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await p.waitForFunction('window.__lk', { timeout: 45000 });
  await p.evaluate(() => { const cb = document.querySelector('input[type=checkbox]'); if (cb && !cb.checked) cb.click(); });
  await sleep(300);
  await p.evaluate(() => { const b2 = [...document.querySelectorAll('button')].find(x => /^Play$/.test((x.textContent||'').trim())); if (b2) b2.click(); });
  await sleep(8000);
  await p.evaluate(() => { const btn = [...document.querySelectorAll('button')].find(b => /Continue adventure|Continue/i.test((b.textContent||'').trim()) && b.offsetParent); if (btn) btn.click(); });
  await sleep(800);
  for (let k = 0; k < 30; k++) await p.evaluate(() => { for (let j = 0; j < 2; j++) window.__lk.step(1/60); });
  const list = await p.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('button, [role=button], .lk-hints, #joy, #joy-knob')) {
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      if (!r.width || !r.height || cs.visibility === 'hidden' || cs.display === 'none' || el.hidden) continue;
      out.push({ id: el.id || '', text: (el.textContent || '').trim().slice(0, 28), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) });
    }
    return out.sort((a, b) => a.y - b.y || a.x - b.x);
  });
  await p.screenshot({ path: `/tmp/inv-${w}.png` });
  await p.close();
  return list;
}
const phone = await inv(390, 844);
const desk = await inv(1440, 900);
console.log('PHONE ' + JSON.stringify(phone));
console.log('DESK ' + JSON.stringify(desk));
await b.close();
