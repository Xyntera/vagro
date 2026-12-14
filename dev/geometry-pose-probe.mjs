/* Geometry at a fixed pose: draw calls and triangles for every city, measured without moving the camera.
   Run: node dev/geometry-pose-probe.mjs [--out pose.json] [--only lima,tokyo] [--throttle 4] [--dpr 2.75]

   WHY THIS EXISTS. dev/frame-budget.mjs samples `renderer.info` once, after a 20 second timed walk. A faster machine walks
   further in 20 seconds, so it ends up looking at different geometry: the sample is not independent of how fast the machine
   was that day. Measured on this box, same profile, same procedure, a day apart: every one of the 40 cities read 13 to 67
   fewer draw calls, 886 to 4,374 fewer triangles, and roughly half the walk median (delhi 500 -> 217 ms, istanbul 583 -> 250).
   That makes the frame-budget table a snapshot of a machine on a day, not a baseline for a change. Two runs of the same city
   inside one afternoon differed by 1,672 triangles, 25 draw calls and 1,533 ms of median (elysiumhub), which is bigger than
   most regressions worth catching.

   WHAT THIS MEASURES INSTEAD. The city is loaded and left alone: the camera sits at the spawn pose, which is the same pose in
   every run of the same build. Three samples are taken two frames apart so a single dropped frame cannot move the number.
   Measured on this box: the three samples were identical to the triangle in all 40 cities, and a second run of the same commit
   reproduced the first exactly. That is what makes it usable as a before/after check: run it on the old commit and the new one
   on the same machine, minutes apart, and the difference is the change.

   WHAT IT CANNOT SEE. It is one pose per city, not the whole city: geometry that is only in view from another heading is not
   counted, so this is a regression check for what the spawn view draws, not a full city budget. It says nothing about frame
   time at all - the numbers here are hardware-independent counts, and the frame times from dev/frame-budget.mjs are the
   relative-only numbers it already warns about. Software GPU, headless Chrome, CPU throttled: fine for counts, not for
   millisecond claims. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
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
const OUT = arg('--out') || 'geometry-pose.json';
const PORT = 5400 + Math.floor(Math.random() * 300);
const sp = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(PORT), DATA_FILE: '/tmp/pose-probe-' + PORT + '.json' }, stdio: 'ignore' });
const done = code => { try { sp.kill(); } catch {} process.exit(code); };
let b;
try {
  await sleep(2500);
  b = await pp.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
  const p = await b.newPage();
  await p.setViewport({ width: 393, height: 873, deviceScaleFactor: DPR, isMobile: true, hasTouch: true });
  const cdp = await p.createCDPSession();
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  await p.goto('http://localhost:' + PORT + '/play?ref=poseprobe', { waitUntil: 'domcontentloaded' }); await sleep(2000);
  await p.evaluate(() => document.getElementById('intro-skip').click()); await sleep(400);
  await p.evaluate(() => { const c = document.getElementById('ob-adult'); if (c) { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); }
    const n = document.getElementById('ob-name'); if (n) { n.value = 'PoseProbe'; n.dispatchEvent(new Event('input', { bubbles: true })); }
    const j = document.getElementById('ob-join'); if (j) j.click(); });
  for (let i = 0; i < 200; i++) { await sleep(100); if (await p.evaluate(() => !!(window.__lk && window.__lk.state.stage === 'play'))) break; }
  const ids = only || await p.evaluate(async () => Object.keys((await import('/cities.js')).CITY_DEFS));
  const rows = [];
  for (const id of ids) {
    /* The signature is taken in the SAME promise chain as the build resolving, before any frame runs, so nothing dynamic
       (traffic, clouds, waves) has moved or spawned yet. Sampled after a poll instead, it drifts: the drawn-geometry counts
       below change with whatever is on screen at that moment, which is why the acceptance test for a build change is the
       signature and not the drawn counts. */
    const sig = await p.evaluate(async (i) => {
      /* Dec 14: the first city of a run used to be measured against the world the page built at boot - the promise resolved
         before state.city caught up, and with the phase-two prebuild in flight the first ask can be swallowed entirely. Ask
         again until the world really holds the city, and give up loudly rather than measuring the wrong world. */
      for (let attempt = 0; attempt < 3; attempt++) {
        await window.__lk.loadCity(i);
        for (let k = 0; k < 120; k++) { const st = window.__lk.state; if (st.city === i && !st._cityBusy) break; await new Promise(r => setTimeout(r, 100)); }
        if (window.__lk.state.city === i) break;
      }
      let meshes = 0, verts = 0, tris = 0, geoms = new Set();
      /* the city's own group, not the whole scene: traffic, clouds and waves are added to the scene over time and a
         slower build lets more of them exist by the time the promise resolves (measured: a constant +4 meshes / +129
         triangles in every city when the scene was sampled instead) */
      /* Dec 14: this used to fall back to the whole scene when the city group was missing, which silently measured traffic,
         clouds and parked vehicles instead of the city - the same class of error twice in one day. It fails loudly now:
         no city group means no signature, and the row says why. */
      const root = (window.__lk.worldData && window.__lk.worldData.group) || null;
      if (!root) return { error: 'no city group: worldData.group was missing when the signature was taken' };
      /* the group must be the city that was just asked for. Without this the first city in a run measured whatever world the
         page had built at boot (measured Dec 14: capetown reported 616 meshes against 221 from the same traversal). */
      const built = window.__lk.state && window.__lk.state.city;
      if (built !== i) return { error: 'wrong city: asked for ' + i + ', the world holds ' + built };
      /* server-provided and live objects are not the city: the traveller, parked vehicles, other players */
      const dynamic = o => { let q = o; for (let i = 0; i < 6 && q; i++) { if (q.userData && q.userData.dynamic) return true; q = q.parent; } return false; };
      root.traverse(o => {
        if (!o.isMesh || !o.geometry || dynamic(o)) return;
        const g = o.geometry;
        if (!geoms.has(g.uuid)) { geoms.add(g.uuid); const pos = g.attributes && g.attributes.position; if (pos) verts += pos.count; const idx = g.index; tris += idx ? idx.count / 3 : (pos ? pos.count / 3 : 0); }
        meshes++;
      });
      /* Dec 14: counts alone called forty cities clean while Cape Town and Mumbai rebuilt their palms on every load - same
         vertex count, different positions. The hash is over every vertex of every distinct geometry, so a shape change
         with an unchanged count now fails the signature. Cheap: one pass over the position arrays already being counted. */
      let h = 0; const seen2 = new Set();
      root.traverse(o => {
        if (!o.isMesh || !o.geometry || dynamic(o)) return;
        const g = o.geometry; if (seen2.has(g.uuid)) return; seen2.add(g.uuid);
        const pos = g.attributes && g.attributes.position; if (!pos) return;
        const a = pos.array;
        for (let k = 0; k < a.length; k++) h = (h * 31 + Math.round(a[k] * 1000)) % 2147483647;
      });
      return { meshes, verts, tris: Math.round(tris), geoms: geoms.size, posHash: h };
    }, id);
    for (let i = 0; i < 300; i++) { await sleep(100); if (await p.evaluate(() => !window.__lk.state._cityBusy)) break; }
    const s = [];
    for (let k = 0; k < 3; k++) s.push(await p.evaluate(() => new Promise(res => requestAnimationFrame(() => requestAnimationFrame(() => {
      const r = window.__lk.renderer; const i = r && r.info ? r.info.render : null;
      res({ calls: i ? i.calls : null, tris: i ? i.triangles : null });
    })))));
    const row = { city: id, sig, calls: s.map(x => x.calls), tris: s.map(x => x.tris) };
    rows.push(row);
    console.error(id, JSON.stringify(row));
  }
  fs.writeFileSync(OUT, JSON.stringify(rows, null, 1));
  console.error('rows written to ' + OUT);
  await b.close(); done(0);
} catch (e) { console.error('FAIL ' + (e && e.stack || e)); try { await b.close(); } catch {} done(1); }
