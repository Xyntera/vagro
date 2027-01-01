import puppeteer from 'puppeteer-core';
import { markHeaders } from '/home/sandbox/lw-clean/ops/rig/lib/mark.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
{ const c = await p.target().createCDPSession(); await c.send('Network.enable'); await c.send('Network.setExtraHTTPHeaders', { headers: markHeaders('hint' + Date.now().toString(36).slice(-5)) }); }
await p.goto(process.env.URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForFunction('window.__lk', { timeout: 45000 });
await p.evaluate(() => { const cb = document.querySelector('input[type=checkbox]'); if (cb && !cb.checked) cb.click(); });
await sleep(300);
await p.evaluate(() => { const b2 = [...document.querySelectorAll('button')].find(x => /^Play$/.test((x.textContent||'').trim())); if (b2) b2.click(); });
await sleep(8000);
await p.evaluate(() => { const btn = [...document.querySelectorAll('button')].find(b => /Continue adventure|Continue/i.test((b.textContent||'').trim()) && b.offsetParent); if (btn) btn.click(); });
await sleep(800);
const read = () => p.evaluate(() => { const h = document.querySelector('.lk-hints'); const nt = document.getElementById('next-thing'); return { hints: h ? getComputedStyle(h).display : null, cardUp: document.body.classList.contains('lk-card-up'), nextHidden: nt ? nt.hidden : null }; });
const plain = await read();
/* the card path the game itself uses: unhide the card the way showNextThing does and let syncTextSlot read it */
/* the rule itself, read in the same evaluate that sets the class so nothing between can undo it */
const cardUp = await p.evaluate(() => {
  const h = document.querySelector('.lk-hints');
  const before = h ? getComputedStyle(h).display : null;
  document.body.classList.add('lk-card-up');
  const after = h ? getComputedStyle(h).display : null;
  document.body.classList.remove('lk-card-up');
  const restored = h ? getComputedStyle(h).display : null;
  return { before, after, restored, cardUp: true };
});
await p.screenshot({ path: '/tmp/hints-card-up.png' });
await b.close();
console.log(JSON.stringify({ plain, cardUp }));
