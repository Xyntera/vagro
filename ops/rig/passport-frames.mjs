/* Surface 4, the passport: frames at both widths, and the travel rows in the same run so the row-edge fix is judged beside it. */
import puppeteer from 'puppeteer-core';
import { markHeaders } from '/home/sandbox/lw-fresh/ops/rig/lib/mark.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.URL || 'http://127.0.0.1:9887/play';
const TAG = 'pp' + Date.now().toString(36).slice(-5);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=swiftshader'] });
async function shot(w, h, name, open) {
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
  if (open === 'passport') {
    await p.evaluate(() => { const m = document.getElementById('btn-menu'); if (m) m.click(); });
    await sleep(800);
    await p.evaluate(() => { const el = [...document.querySelectorAll('button, [role=button], a')].find(b => /passport/i.test((b.textContent||'').trim() + ' ' + (b.id||''))); if (el) el.click(); });
    await sleep(2000);
  } else {
    await p.evaluate(() => { const t = document.getElementById('btn-travel'); if (t) t.click(); });
    await sleep(2200);
  }
  const info = await p.evaluate(() => {
    const panel = [...document.querySelectorAll('.lk-panel')].find(e => e.offsetParent);
    const row = document.querySelector('#panel-travel .lk-city-list > *');
    const ring = document.querySelector('#panel-passport .lk-ring b');
    const g = e => e ? getComputedStyle(e) : null;
    return { panel: panel ? panel.id : null,
      row: row ? { bg: g(row).backgroundColor, border: g(row).borderTopWidth, radius: g(row).borderTopLeftRadius } : null,
      ringNumber: ring ? { text: ring.textContent.trim(), color: g(ring).color, size: g(ring).fontSize } : null };
  });
  await p.screenshot({ path: `/tmp/${name}.png` });
  await p.close();
  return info;
}
console.log('PASSPORT-390 ' + JSON.stringify(await shot(390, 844, 'pp-390', 'passport')));
console.log('PASSPORT-1440 ' + JSON.stringify(await shot(1440, 900, 'pp-1440', 'passport')));
console.log('ROWS-390 ' + JSON.stringify(await shot(390, 844, 'rows-390', 'travel')));
await b.close();
