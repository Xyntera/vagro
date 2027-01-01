/* THE PHONE'S MOVEMENT CONTROL IS A PAD THAT EXISTS ONLY UNDER A FINGER (#joy is hidden until pointerdown). A still frame with no
   finger down therefore shows no pad, which is not the same as a missing pad. This holds a touch at the bottom-left and shoots. */
import puppeteer from 'puppeteer-core';
import { markHeaders } from '/home/sandbox/lw-clean/ops/rig/lib/mark.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.URL || 'http://127.0.0.1:9807/play';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
{ const c = await p.target().createCDPSession(); await c.send('Network.enable'); await c.send('Network.setExtraHTTPHeaders', { headers: markHeaders('pad' + Date.now().toString(36).slice(-5)) }); }
await p.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForFunction('window.__lk', { timeout: 45000 });
await p.evaluate(() => { const cb = document.querySelector('input[type=checkbox]'); if (cb && !cb.checked) cb.click(); });
await sleep(300);
await p.evaluate(() => { const b2 = [...document.querySelectorAll('button')].find(x => /^Play$/.test((x.textContent||'').trim())); if (b2) b2.click(); });
await sleep(8000);
await p.evaluate(() => { const btn = [...document.querySelectorAll('button')].find(b => /Continue adventure|Continue/i.test((b.textContent||'').trim()) && b.offsetParent); if (btn) btn.click(); });
await sleep(800);
const before = await p.evaluate(() => { const j = document.getElementById('joy'); return j ? { hidden: j.hidden, box: j.getBoundingClientRect().width } : null; });
/* a finger down in the left half, held while the frame is taken */
await p.touchscreen.touchStart(90, 700);
await sleep(700);
const during = await p.evaluate(() => { const j = document.getElementById('joy'); const k = document.getElementById('joy-knob'); return { joy: j ? { hidden: j.hidden, x: Math.round(j.getBoundingClientRect().x), y: Math.round(j.getBoundingClientRect().y), w: Math.round(j.getBoundingClientRect().width) } : null, knob: k ? !k.hidden : null }; });
await p.screenshot({ path: '/tmp/phone-pad.png' });
await p.touchscreen.touchEnd();
await b.close();
console.log(JSON.stringify({ before, during }));
