/* What a bigger city costs to BUILD. NOT a feature: a measurement.
   Run: node dev/city-size-probe.mjs [--city newyork] [--sizes 110,165,220] [--throttle 4]
   For each size it asks the city generator for that square (public/cities.js setCitySize), loads the city, and reports:
     build time      - the game's own city-load clock, first frame to playable
     peak JS heap    - sampled every 50 ms during the build, max, after a forced GC before each size
     draw calls and triangles - what the finished city draws
   Same profile as dev/frame-budget.mjs (CPU throttled, 393x873 at DPR 2.75) so the numbers compare with that table.

   WHAT THIS IS NOT: the heap here is a desktop Chrome heap. A phone has a tighter budget and a different GC, so read it as a
   proxy and a relative comparison between sizes, not as a guarantee that a phone will hold the same number. The player clamp,
   the taxi grid and the pickup bounds still assume the shipped size, so a larger city here is a build-cost measurement, not a
   playable map. */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pp;
for (const dir of [process.env.PUPPETEER_DIR, '/tmp/rec', process.cwd()].filter(Boolean)) {
  try { pp = createRequire(dir + '/x.js')('puppeteer-core'); break; } catch (e) {}
}
if (!pp) { console.error('puppeteer-core not found. npm i --no-save puppeteer-core, or set PUPPETEER_DIR.'); process.exit(2); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const CITY = arg('--city') || 'newyork';
const SIZES = (arg('--sizes') || '110,165,220').split(',').map(Number);
const THROTTLE = +(arg('--throttle') || 4);
const DPR = +(arg('--dpr') || 2.75);
const PORT = 5600 + Math.floor(Math.random() * 200);
const sp = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(PORT), DATA_FILE: '/tmp/city-size-' + PORT + '.json' }, stdio: 'ignore' });
let b;
const done = code => { try { sp.kill(); } catch {} process.exit(code); };
try {
  await sleep(2500);
  b = await pp.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage',
      '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
  const p = await b.newPage();
  await p.setViewport({ width: 393, height: 873, deviceScaleFactor: DPR, isMobile: true, hasTouch: true });
  const cdp = await p.createCDPSession();
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  await p.goto('http://localhost:' + PORT + '/play?ref=sizeprobe', { waitUntil: 'domcontentloaded' }); await sleep(2000);
  await p.evaluate(() => document.getElementById('intro-skip').click()); await sleep(400);
  await p.evaluate(() => { const c = document.getElementById('ob-adult'); if (c) { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); }
    const n = document.getElementById('ob-name'); if (n) { n.value = 'SizeProbe'; n.dispatchEvent(new Event('input', { bubbles: true })); }
    const j = document.getElementById('ob-join'); if (j) j.click(); });
  for (let i = 0; i < 150; i++) { await sleep(100); if (await p.evaluate(() => window.__lk.state.stage === 'play')) break; }
  const rows = [];
  for (const size of SIZES) {
    await cdp.send('HeapProfiler.collectGarbage'); await sleep(400);
    const before = await p.evaluate(() => performance.memory ? performance.memory.usedJSHeapSize : null);
    /* set the size through the module the game already loaded, then load the city */
    /* through the bundle's own copy of the module (the app exposes it on __lk); a dynamic import('/cities.js') would load a
       second copy and change nothing in the running game - measured, that is exactly what the first run did. */
    const set = await p.evaluate((n) => { try { if (!window.__lk.setCitySize) return 'no setter on __lk'; window.__lk.setCitySize(n); return 'ok'; } catch (e) { return 'ERR ' + e.message; } }, size);
    if (set !== 'ok') { console.error('size ' + size + ': ' + set); rows.push({ size, set }); continue; }
    /* sample heap while the city builds */
    await p.evaluate(() => { window.__heap = { peak: 0 };
      const t = setInterval(() => { const m = performance.memory; if (m && m.usedJSHeapSize > window.__heap.peak) window.__heap.peak = m.usedJSHeapSize; }, 50);
      window.__heapTimer = t; });
    /* a warm-up load first: the very first build in a page pays shader compilation and allocator warm-up, and the first run of
       this probe showed exactly that - 110 read slower than 165 - so the measured load is the second one at that size */
    await p.evaluate(i => window.__lk.loadCity(i), CITY);
    for (let i = 0; i < 400; i++) { await sleep(100); if (await p.evaluate(() => !window.__lk.state._cityBusy)) break; }
    const t0 = Date.now();
    await p.evaluate(i => window.__lk.loadCity(i), CITY);
    for (let i = 0; i < 400; i++) { await sleep(100); if (await p.evaluate(() => !window.__lk.state._cityBusy)) break; }
    const buildMs = Date.now() - t0;
    const heap = await p.evaluate(() => { clearInterval(window.__heapTimer); return window.__heap.peak; });
    const info = await p.evaluate(() => { const r = window.__lk.renderer.info.render; const s = window.__lk.state;
      const mk = s._cityLoadMark || null;
      return { calls: r.calls, triangles: r.triangles, city: s.city, gameLoadMs: mk && mk.tPlay ? Math.round(mk.tPlay - mk.t0) : null }; });
    rows.push({ size, buildMs, peakMB: heap ? +(heap / 1048576).toFixed(1) : null, beforeMB: before ? +(before / 1048576).toFixed(1) : null, ...info });
    console.error(JSON.stringify(rows[rows.length - 1]));
  }
  const md = ['# What a bigger city costs to build - ' + CITY, '',
    'Headless Chrome, CPU throttled ' + THROTTLE + 'x, 393x873 at DPR ' + DPR + ', software GPU. Same profile as the frame-budget table.', '',
    'The heap is a desktop Chrome heap: read it as a proxy and a comparison between sizes, not as a phone measurement.', '',
    '| city size (half-width) | ground area vs shipped | build ms (wall) | game load ms | peak JS heap MB | draw calls | triangles |', '| --- | --- | --- | --- | --- | --- | --- |'];
  for (const r of rows) md.push(`| ${r.size} | ${((r.size / 110) ** 2).toFixed(2)}x | ${r.buildMs} | ${r.gameLoadMs} | ${r.peakMB} | ${r.calls} | ${r.triangles} |`);
  console.log(md.join('\n'));
  await b.close(); done(0);
} catch (e) { console.error('FAIL ' + (e && e.stack || e)); try { await b.close(); } catch {} done(1); }
