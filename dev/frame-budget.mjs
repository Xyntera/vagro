/* Frame budget per city: median and p95 frame time during a fixed 20 s walk plus one drive, with draw calls and
   triangles. An instrument, not a game change: it reads the game and writes a markdown table.
   Run: node dev/frame-budget.mjs [--out table.md] [--only lima,tokyo] [--throttle 4] [--dpr 2.75]
   What this is and is not: it runs headless Chrome on this machine with the CPU throttled to stand in for a mid-range
   phone, and the GPU is software (SwiftShader) because this machine has none. So the frame times are NOT phone frame
   times. Compare cities against each other and against the same city on another day; do not read an absolute number as
   what a phone does. Draw calls and triangles are hardware-independent and are the numbers to trust absolutely. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
/* puppeteer-core is not a dependency of this repo (it is a dev tool), so look in the usual places, and let PUPPETEER_DIR point at one */
let pp;
for (const dir of [process.env.PUPPETEER_DIR, '/tmp/rec', process.cwd()].filter(Boolean)) {
  try { pp = createRequire(dir + '/x.js')('puppeteer-core'); break; } catch (e) {}
}
if (!pp) { console.error('puppeteer-core not found. npm i --no-save puppeteer-core, or set PUPPETEER_DIR to a folder that has it.'); process.exit(2); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const only = arg('--only') ? arg('--only').split(',') : null;
const THROTTLE = +(arg('--throttle') || 4);
const DPR = +(arg('--dpr') || 2.75);
const WALK_MS = +(arg('--walk') || 20000);
const DRIVE_MS = +(arg('--drive') || 8000);
const PORT = 5000 + Math.floor(Math.random() * 300);
const sp = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(PORT), DATA_FILE: '/tmp/frame-budget-' + PORT + '.json' }, stdio: 'ignore' });
let b;
const done = code => { try { sp.kill(); } catch {} process.exit(code); };
try {
  await sleep(2500);
  b = await pp.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
  const p = await b.newPage();
  await p.setViewport({ width: 393, height: 873, deviceScaleFactor: DPR, isMobile: true, hasTouch: true });
  const cdp = await p.createCDPSession();
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  await p.goto('http://localhost:' + PORT + '/play?ref=budget', { waitUntil: 'domcontentloaded' }); await sleep(2000);
  await p.evaluate(() => document.getElementById('intro-skip').click()); await sleep(400);
  await p.evaluate(() => { const c = document.getElementById('ob-adult'); if (c) { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); }
    const n = document.getElementById('ob-name'); if (n) { n.value = 'BudgetProbe'; n.dispatchEvent(new Event('input', { bubbles: true })); }
    const j = document.getElementById('ob-join'); if (j) j.click(); });
  for (let i = 0; i < 150; i++) { await sleep(100); if (await p.evaluate(() => window.__lk.state.stage === 'play')) break; }
  const ids = only || await p.evaluate(async () => Object.keys((await import('/cities.js')).CITY_DEFS));
  const outFile = arg('--out');
  const rows = [];
  /* resumable: a paused sandbox kills the run, so each city is appended as it is measured and a rerun skips what is already there.
     --fresh throws the file away first. */
  if (outFile && process.argv.includes('--fresh')) fs.writeFileSync(outFile, '');
  const seen = new Set();
  if (outFile && fs.existsSync(outFile)) for (const line of fs.readFileSync(outFile, 'utf8').split('\n')) {
    const m = /^\| ([a-z0-9]+) \|/.exec(line); if (m) seen.add(m[1]);
  }
  if (seen.size) console.error('resuming: ' + seen.size + ' cities already measured');
  for (const id of ids) {
    await p.evaluate(i => window.__lk.loadCity(i), id);
    for (let i = 0; i < 200; i++) { await sleep(100); if (await p.evaluate(() => !window.__lk.state._cityBusy)) break; }
    /* sampler: rAF deltas in the page, cleared at each phase start */
    await p.evaluate(() => { window.__ft = { t: [], on: false };
      const tick = ts => { if (window.__ft.on) window.__ft.t.push(ts); requestAnimationFrame(tick); };
      requestAnimationFrame(tick); });
    const phase = async (ms, drive) => {
      await p.evaluate(() => { window.__ft.t = []; window.__ft.on = true; });
      if (drive) await p.evaluate(() => { try { window.__lk.toggleRide('car'); } catch (e) {} });
      await sleep(400);
      await p.keyboard.down('w');
      const until = Date.now() + ms;
      let k = 0;
      while (Date.now() < until) { const key = k++ % 2 ? 'a' : 'd'; await p.keyboard.down(key); await sleep(600); await p.keyboard.up(key); }
      await p.keyboard.up('w');
      await p.evaluate(() => { window.__ft.on = false; });
      if (drive) await p.evaluate(() => { try { window.__lk.toggleRide((window.__lk.player || {}).vkind); } catch (e) {} });
      return p.evaluate(() => { const t = window.__ft.t; const d = []; for (let i = 1; i < t.length; i++) { const v = t[i] - t[i - 1]; if (v > 0.01) d.push(v); }
        d.sort((a, b) => a - b); const q = f => d.length ? +d[Math.min(d.length - 1, Math.floor(f * d.length))].toFixed(1) : null;
        const sum = d.reduce((a, b) => a + b, 0);
        return { n: d.length, median: q(0.5), p95: q(0.95), fps: d.length ? +(1000 / (sum / d.length)).toFixed(1) : null }; });
    };
    const walk = await phase(WALK_MS, false);
    const drive = await phase(DRIVE_MS, true);
    const info = await p.evaluate(() => { const r = window.__lk.renderer; const i = r && r.info ? r.info.render : null;
      return { calls: i ? i.calls : null, triangles: i ? i.triangles : null }; });
    if (seen.has(id)) continue;
    rows.push({ city: id, walk, drive, ...info });
    console.error(id, JSON.stringify(rows[rows.length - 1]));
    if (outFile) fs.appendFileSync(outFile, `| ${id} | ${walk.fps} | ${walk.median} | ${walk.p95} | ${drive.fps} | ${drive.median} | ${drive.p95} | ${info.calls} | ${info.triangles} |\n`);
  }
  const byP95 = rows.slice().sort((a, b) => (b.walk.p95 || 0) - (a.walk.p95 || 0));
  const md = ['# Frame budget per city', '',
    `Headless Chrome, CPU throttled ${THROTTLE}x, viewport 393x873 at DPR ${DPR}, GPU is software (SwiftShader).`,
    `Walk: ${WALK_MS / 1000}s forward with turns. Drive: ${DRIVE_MS / 1000}s in a car with turns. Frame time in ms.`,
    'Read the frame times as relative between cities, not as phone numbers. Draw calls and triangles are hardware-independent.', '',
    '| city | walk fps | median ms | p95 ms | drive fps | drive median | drive p95 | draw calls | triangles |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- |'];
  for (const r of byP95) md.push(`| ${r.city} | ${r.walk.fps} | ${r.walk.median} | ${r.walk.p95} | ${r.drive.fps} | ${r.drive.median} | ${r.drive.p95} | ${r.calls} | ${r.triangles} |`);
  if (outFile) console.error('rows appended to ' + outFile);
  console.log(md.join('\n'));
  await b.close(); done(0);
} catch (e) { console.error('FAIL ' + (e && e.stack || e)); try { await b.close(); } catch {} done(1); }
