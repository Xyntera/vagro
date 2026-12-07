/* #17 city load budget report: loads every city in headless Chrome and prints a markdown table of
   triangles, meshes, draw calls and load time, heaviest first. Reads the game only, changes nothing.
   Needs Chrome (CHROME env or /usr/bin/google-chrome) and puppeteer-core (npm i --no-save puppeteer-core).
   Run: node dev/city-budget.mjs [--out table.md] [--only lima,tokyo]
   Load time is software-rendered (SwiftShader) wall time for buildCity plus scene swap, so compare cities with each other, not with a phone. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const pp = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
const only = arg('--only') ? arg('--only').split(',') : null;
const PORT = 4890 + Math.floor(Math.random() * 90);
const sp = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(PORT), DATA_FILE: '/tmp/city-budget-' + PORT + '.json' }, stdio: 'ignore' });
let b;
const done = code => { try { sp.kill(); } catch {} process.exit(code); };
try {
  await sleep(2500);
  b = await pp.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844 });
  await p.goto('http://localhost:' + PORT + '/play?capture=1', { waitUntil: 'domcontentloaded' }); await sleep(1000);
  await p.evaluate(() => document.getElementById('intro-skip').click()); await sleep(300);
  await p.evaluate(() => document.getElementById('ob-adult').click()); await sleep(200);
  await p.evaluate(() => document.getElementById('ob-join').click()); await sleep(6000);
  const ids = await p.evaluate(async () => Object.keys((await import('/cities.js')).CITY_DEFS));
  const rows = [];
  for (const id of ids) {
    if (only && !only.includes(id)) continue;
    const r = await p.evaluate(async id => {
      const l = window.__lk, t0 = performance.now();
      l.loadCity(id);
      for (let i = 0; i < 200 && (l.state.city !== id || l.state.transit || !l.world || !l.world.group); i++) await new Promise(r => setTimeout(r, 50));
      const ms = Math.round(performance.now() - t0);
      if (l.state.city !== id) return { id, error: 'did not load' };
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      let meshes = 0, tris = 0;
      l.world.group.traverse(o => {
        if (!o.isMesh || !o.geometry) return;
        const g = o.geometry, n = (g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0)) / 3;
        meshes++; tris += n * (o.isInstancedMesh ? o.count : 1);
      });
      const info = l.renderer.info.render;
      return { id, ms, meshes, tris: Math.round(tris), calls: info.calls };
    }, id);
    rows.push(r); console.error(r.error ? id + ': ' + r.error : id + ' ' + r.tris + ' tris');
  }
  rows.sort((a, c) => (c.tris || 0) - (a.tris || 0));
  const out = ['| City | Triangles | Meshes | Draw calls | Load ms |', '| --- | ---: | ---: | ---: | ---: |']
    .concat(rows.map(r => r.error ? `| ${r.id} | ${r.error} | | | |` : `| ${r.id} | ${r.tris} | ${r.meshes} | ${r.calls} | ${r.ms} |`)).join('\n');
  console.log(out);
  if (arg('--out')) fs.writeFileSync(arg('--out'), out + '\n');
  await b.close(); done(0);
} catch (e) { console.error(e); try { await b?.close(); } catch {} done(1); }
