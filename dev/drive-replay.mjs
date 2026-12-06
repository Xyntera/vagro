/* #18 seeded drive replay: joins as a guest, puts the player in a fixed spot, holds W for 4 s of fixed 1/60 s steps per vehicle, and records speed and position.
   It runs the same drive twice and fails if the runs differ (determinism), and compares against dev/drive-replay.golden.json (fails on drift over 1%).
   Needs Chrome (CHROME env or /usr/bin/google-chrome) and puppeteer-core (npm i --no-save puppeteer-core). Run: node dev/drive-replay.mjs [--update] */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const pp = require('puppeteer-core');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const GOLD = new URL('./drive-replay.golden.json', import.meta.url).pathname;
const PORT = 4890 + Math.floor(Math.random() * 90);
const sp = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(PORT), DATA_FILE: '/tmp/drive-replay-' + PORT + '.json' }, stdio: 'ignore' });
await sleep(2500);
const b = await pp.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.goto('http://localhost:' + PORT + '/play', { waitUntil: 'domcontentloaded' }); await sleep(1000);
await p.evaluate(() => document.getElementById('intro-skip').click()); await sleep(300);
await p.evaluate(() => document.getElementById('ob-adult').click()); await sleep(200);
await p.evaluate(() => document.getElementById('ob-join').click()); await sleep(9000);
const drive = kind => p.evaluate(async k => {
  const l = window.__lk, P = l.player;
  const run = async () => {
    l.setVehicle(P, null, 0); l.setVehicle(P, k, 0); await new Promise(r => setTimeout(r, 1200)); /* fresh vehicle state for every run */
    P.x = 0; P.z = -95; P.alt = 0; P._kmh = 0; P._vx = 0; P._vz = 0; l.cam.yaw = 0; for (const key of Object.keys(l.keys)) delete l.keys[key];
    l.keys['w'] = true; const out = [];
    for (let i = 1; i <= 240; i++) { l.updatePlayer(1 / 60); if (i % 40 === 0) out.push([+P.x.toFixed(2), +P.z.toFixed(2), +(P._kmh || 0).toFixed(2)]); }
    delete l.keys['w']; return out;
  };
  const a = await run(), c = await run(); return { a, c };
}, kind);
const result = {}; let bad = 0;
for (const k of ['car', 'taxi', 'suv', 'pickup', 'van', 'roadster', 'supercar', 'scooter', 'bike']) {
  const r = await drive(k);
  if (JSON.stringify(r.a) !== JSON.stringify(r.c)) { console.log('NOT DETERMINISTIC', k, JSON.stringify(r.a.at(-1)), JSON.stringify(r.c.at(-1))); bad++; }
  result[k] = r.a;
}
await b.close(); sp.kill();
if (process.argv.includes('--update') || !fs.existsSync(GOLD)) { fs.writeFileSync(GOLD, JSON.stringify(result, null, 1)); console.log('golden written'); process.exit(bad ? 1 : 0); }
const gold = JSON.parse(fs.readFileSync(GOLD, 'utf8'));
for (const k of Object.keys(gold)) for (let i = 0; i < gold[k].length; i++) for (let j = 0; j < 3; j++) {
  const g = gold[k][i][j], v = result[k][i][j], tol = Math.max(.05, Math.abs(g) * .01);
  if (Math.abs(g - v) > tol) { console.log('DRIFT', k, 'sample', i, 'axis', j, 'golden', g, 'now', v); bad++; }
}
console.log(bad ? 'FAIL ' + bad : 'OK drive replay matches golden');
process.exit(bad ? 1 : 0);
