/* Surface 2, the join screen: frames at both widths, before and after the restyle. */
import puppeteer from 'puppeteer-core';
import { markHeaders } from '/home/sandbox/lw-clean/ops/rig/lib/mark.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.URL || 'http://127.0.0.1:9855/play';
const TAG = 'join' + Date.now().toString(36).slice(-5);
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=swiftshader'] });
async function shot(w, h, name) {
  const p = await b.newPage();
  await p.setViewport({ width: w, height: h, deviceScaleFactor: 1, isMobile: w < 600, hasTouch: w < 600 });
  { const c = await p.target().createCDPSession(); await c.send('Network.enable'); await c.send('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG + w) }); }
  await p.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await p.waitForFunction('window.__lk', { timeout: 45000 });
  await sleep(2500);
  const cs = await p.evaluate(() => {
    const card = document.querySelector('.lk-onboard'), h1 = document.querySelector('.lk-onboard .lk-h1'), btn = document.getElementById('ob-join');
    const g = e => e ? getComputedStyle(e) : null;
    return { card: card ? { bg: g(card).backgroundColor, border: g(card).borderTopColor, radius: g(card).borderTopLeftRadius, shadow: g(card).boxShadow } : null,
      h1: h1 ? { weight: g(h1).fontWeight, size: g(h1).fontSize, track: g(h1).letterSpacing } : null,
      play: btn ? { bg: g(btn).backgroundColor, radius: g(btn).borderTopLeftRadius, color: g(btn).color, weight: g(btn).fontWeight } : null };
  });
  await p.screenshot({ path: `/tmp/${name}.png` });
  await p.close();
  return cs;
}
console.log('PHONE ' + JSON.stringify(await shot(390, 844, 'join-390')));
console.log('DESK ' + JSON.stringify(await shot(1440, 900, 'join-1440')));
await b.close();
