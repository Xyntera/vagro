/* Surface 3, the side panels: frames at both widths with a real panel open, so the surface is judged on what a player opens. */
import puppeteer from 'puppeteer-core';
import { markHeaders } from '/home/sandbox/lw-fresh/ops/rig/lib/mark.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.URL || 'http://127.0.0.1:9871/play';
const TAG = 'pnl' + Date.now().toString(36).slice(-5);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=swiftshader'] });
async function shot(w, h, name) {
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
  await sleep(600);
  /* the travel panel: a real side panel a player opens, with a heading, a list and a button */
  await p.evaluate(() => { const t = document.getElementById('btn-travel'); if (t) t.click(); });
  await sleep(2500);
  const cs = await p.evaluate(() => {
    const panel = [...document.querySelectorAll('.lk-panel')].find(e => e.offsetParent);
    const h1 = panel && panel.querySelector('.lk-h1, .lk-h1-sm');
    const g = e => e ? getComputedStyle(e) : null;
    return { open: panel ? panel.id : null, bg: panel ? g(panel).backgroundColor : null, border: panel ? g(panel).borderTopColor : null, shadow: panel ? g(panel).boxShadow : null, radius: panel ? g(panel).borderTopLeftRadius : null, h1: h1 ? { weight: g(h1).fontWeight, track: g(h1).letterSpacing, size: g(h1).fontSize } : null };
  });
  await p.screenshot({ path: `/tmp/${name}.png` });
  await p.close();
  return cs;
}
console.log('PHONE ' + JSON.stringify(await shot(390, 844, 'panel-390')));
console.log('DESK ' + JSON.stringify(await shot(1440, 900, 'panel-1440')));
await b.close();
