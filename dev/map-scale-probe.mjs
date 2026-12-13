/* What a larger map costs. NOT shipped: a measurement, not a feature.
   Run: node dev/map-scale-probe.mjs [--city newyork] [--factor 1.5]
   It loads one city and measures triangles, draw calls and frame time three ways:
     as shipped
     layout scaled by --factor (the same buildings spread over factor^2 the ground: a bigger map at the same density of
       content per building, which is what "scale the layout" literally means)
     content cloned factor^2 times (same buildings per square unit, so a bigger map at the same density - the case that
       actually adds triangles)
   Same caveat as dev/frame-budget.mjs: the GPU here is software, so the milliseconds are relative, and draw calls and
   triangles are the numbers that transfer.

   What the first run already showed, and what the third row is for: scaling the layout by 1.5 (2.25x the ground) left the
   median frame time at 100 ms both times and LOWERED the triangles on screen, because rendering is view-dependent - content
   outside the view costs nothing. The third row clones the city 2.25x and stands inside one copy; its cities OVERLAP the
   original's view, so it is confounded and should not be read as "a bigger map at the same density". What a genuinely larger
   map costs is load time and memory, which this probe does not measure. */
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
const F = +(arg('--factor') || 1.5);
const WALK_MS = +(arg('--walk') || 12000);
const PORT = 5300 + Math.floor(Math.random() * 200);
const sp = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(PORT), DATA_FILE: '/tmp/map-scale-' + PORT + '.json' }, stdio: 'ignore' });
let b;
const done = code => { try { sp.kill(); } catch {} process.exit(code); };
const measure = async (p) => {
  await p.evaluate(() => { window.__ft = { t: [], on: true };
    const tick = ts => { if (window.__ft.on) window.__ft.t.push(ts); requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  await p.keyboard.down('w');
  const until = Date.now() + WALK_MS; let k = 0;
  while (Date.now() < until) { const key = k++ % 2 ? 'a' : 'd'; await p.keyboard.down(key); await sleep(600); await p.keyboard.up(key); }
  await p.keyboard.up('w');
  await p.evaluate(() => { window.__ft.on = false; });
  return p.evaluate(() => {
    const t = window.__ft.t, d = [];
    for (let i = 1; i < t.length; i++) { const v = t[i] - t[i - 1]; if (v > .01) d.push(v); }
    d.sort((a, b) => a - b);
    const q = f => d.length ? +d[Math.min(d.length - 1, Math.floor(f * d.length))].toFixed(1) : null;
    const info = (window.__lk.renderer && window.__lk.renderer.info) ? window.__lk.renderer.info.render : {};
    return { frames: d.length, median: q(.5), p95: q(.95), calls: info.calls, triangles: info.triangles };
  });
};
try {
  await sleep(2500);
  b = await pp.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'] });
  const p = await b.newPage();
  await p.setViewport({ width: 393, height: 873, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await p.goto('http://localhost:' + PORT + '/play?ref=mapscale', { waitUntil: 'domcontentloaded' }); await sleep(2000);
  await p.evaluate(() => document.getElementById('intro-skip').click()); await sleep(400);
  await p.evaluate(() => { const c = document.getElementById('ob-adult'); if (c) { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); }
    const n = document.getElementById('ob-name'); if (n) { n.value = 'MapProbe'; n.dispatchEvent(new Event('input', { bubbles: true })); }
    const j = document.getElementById('ob-join'); if (j) j.click(); });
  for (let i = 0; i < 150; i++) { await sleep(100); if (await p.evaluate(() => window.__lk.state.stage === 'play')) break; }
  await p.evaluate(i => window.__lk.loadCity(i), CITY);
  for (let i = 0; i < 200; i++) { await sleep(100); if (await p.evaluate(() => !window.__lk.state._cityBusy)) break; }
  /* the city group: the scene child that carries most of the triangles */
  const found = await p.evaluate(() => {
    let best = null, bestT = -1;
    window.__lk.scene.children.forEach((o, i) => { let t = 0; o.traverse(m => { if (m.isMesh && m.geometry && m.geometry.index) t += m.geometry.index.count / 3; else if (m.isMesh && m.geometry && m.geometry.attributes.position) t += m.geometry.attributes.position.count / 3; });
      if (t > bestT) { bestT = t; best = i; } });
    window.__mapGroup = window.__lk.scene.children[best];
    return { index: best, triangles: Math.round(bestT), children: window.__mapGroup.children.length };
  });
  console.error('city group: ' + JSON.stringify(found));
  const base = await measure(p);
  console.error('as shipped ' + JSON.stringify(base));
  /* 1. layout scaled: same content, factor^2 the ground */
  await p.evaluate(f => { window.__mapGroup.scale.set(f, 1, f); }, F);
  await sleep(600);
  const scaled = await measure(p);
  console.error('layout x' + F + ' ' + JSON.stringify(scaled));
  /* 2. same density over the larger ground: clone the content factor^2 times, offset in a ring */
  await p.evaluate(([f]) => {
    window.__mapGroup.scale.set(1, 1, 1);
    const g = window.__mapGroup; const copies = Math.round(f * f) - 1;
    const span = 110 * f;
    for (let i = 0; i < copies; i++) {
      const c = g.clone(true);
      const a = (i / Math.max(1, copies)) * Math.PI * 2;
      c.position.set(Math.cos(a) * span, 0, Math.sin(a) * span);
      window.__lk.scene.add(c);
    }
  }, [F]);
  await sleep(800);
  const dense = await measure(p);
  console.error('density x' + (F * F) + ' ' + JSON.stringify(dense));
  /* 3. stand inside one of the copies: the same density of content on screen, only the map is bigger */
  await p.evaluate(() => { const g = window.__lk.scene.children.filter(o => o !== window.__mapGroup && o.type === 'Group').pop();
    const pl = window.__lk.player; const q = pl.position || pl;
    if (g) { q.x = g.position.x; q.z = g.position.z; } });
  await sleep(900);
  const inside = await measure(p);
  console.error('inside a copy ' + JSON.stringify(inside));
  const row = (name, m) => `| ${name} | ${m.frames} | ${m.median} | ${m.p95} | ${m.calls} | ${m.triangles} |`;
  const md = ['# What a larger map costs - ' + CITY + ', factor ' + F + ' (ground area x' + (F * F).toFixed(2) + ')', '',
    'Software GPU on this machine, DPR 1, CPU unthrottled. Frame times are relative, not phone numbers. Draw calls and triangles transfer.', '',
    '| case | frames | median ms | p95 ms | draw calls | triangles |', '| --- | --- | --- | --- | --- | --- |',
    row('as shipped', base), row('layout x' + F + ' (same buildings, ' + (F * F).toFixed(2) + 'x ground)', scaled),
    row('same density (' + Math.round(F * F) + 'x content)', dense),
    row('standing inside a copy (same content on screen)', inside)];
  console.log(md.join('\n'));
  await b.close(); done(0);
} catch (e) { console.error('FAIL ' + (e && e.stack || e)); try { await b.close(); } catch {} done(1); }
