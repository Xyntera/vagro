/* #1585 HUD surface frames: 390 phone and 1440 desktop, same city, same pose, so the theme is judged on the HUD and not on the view. */
import puppeteer from 'puppeteer-core';
import { markHeaders } from '/home/sandbox/lw-clean/ops/rig/lib/mark.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.URL || 'http://127.0.0.1:9771/play';
const TAG = 'hud' + Date.now().toString(36).slice(-5);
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
  await sleep(9000);
  /* a returning card covers the HUD: put it away first, so the frame shows the HUD and not a card */
  await p.evaluate(() => { const btn = [...document.querySelectorAll('button')].find(b => /Continue adventure|Continue|Play/i.test((b.textContent||'').trim()) && b.offsetParent); if (btn) btn.click(); });
  await sleep(1200);
  for (let k = 0; k < 30; k++) await p.evaluate(() => { for (let j = 0; j < 2; j++) window.__lk.step(1/60); });
  const hud = await p.evaluate(() => {
    const cs = e => e ? getComputedStyle(e) : null;
    const brand = document.querySelector('.lk-brand'), pill = document.querySelector('.lk-pill'), num = document.getElementById('points-num');
    return { brand: brand ? { bg: cs(brand).backgroundColor, border: cs(brand).borderTopColor, radius: cs(brand).borderTopLeftRadius, shadow: cs(brand).boxShadow, weight: cs(brand).fontWeight, track: cs(brand).letterSpacing } : null,
      pill: pill ? { bg: cs(pill).backgroundColor, border: cs(pill).borderTopColor, shadow: cs(pill).boxShadow, weight: cs(pill).fontWeight } : null,
      points: num ? cs(num).color : null };
  });
  await p.screenshot({ path: `/tmp/${name}.png` });
  await p.close();
  return hud;
}
const phone = await shot(390, 844, 'hud-390');
const desk = await shot(1440, 900, 'hud-1440');
console.log(JSON.stringify({ phone, desk }));
await b.close();
