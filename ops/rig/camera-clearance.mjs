/* #1583f DOES THE CAMERA EVER END UP INSIDE THE PLAYER? His 75-second recording shows the character filling the whole
   frame for seconds at a time. A third-person camera is only usable while it stays outside the body it is following, so
   this measures the distance from the look target (the head, 1.55u up) to the camera, at points where geometry sits right
   behind the player - the case the pull-in path exists for. Under 1.6u the model is at or inside the lens.
   Reads only: it moves the player between samples and steps the sim, it does not write anything. */
import puppeteer from 'puppeteer-core';
import { markHeaders } from './lib/mark.mjs';

const PORT = Number(process.env.PORT || 9591);
const B = 'http://127.0.0.1:' + PORT;
const TAG = 'cam' + Date.now().toString(36).slice(-5);
const sleep = ms => new Promise(r => setTimeout(r, ms));

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-gl=swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const S = m => p.target().createCDPSession().then(c => c.send('Network.enable').then(() => c.send('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG) })));
await S();
await p.goto(B + '/play', { waitUntil: 'domcontentloaded', timeout: 90000 });
await p.waitForFunction('window.__lk', { timeout: 90000 });
await p.evaluate(async () => {
  const r = await fetch('/api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'CamProbe', district: 'none', adult: true }) });
  const d = await r.json();
  localStorage.setItem('lk.account.v1', JSON.stringify({ playerId: d.player.id, token: d.token, name: d.player.name, district: d.player.district, look: d.player.look }));
});
await p.reload({ waitUntil: 'domcontentloaded' }); await sleep(3000);
await p.evaluate(() => { const el = document.getElementById('ob-join'); if (el) el.click(); });
await sleep(6000);

const res = await p.evaluate(async () => {
  const L = window.__lk, cam = L.cam, player = L.player, world = L.world, camera = L.camera;
  if (!cam || !player || !world) return { error: 'no cam/player/world' };
  const cols = (world.colliders || []).filter(c => c && c.r >= 1.5 && (c.h || 0) > 2.5);
  const step = n => { for (let i = 0; i < n; i++) L.step(1 / 60); };
  const samples = [];
  const startX = player.x, startZ = player.z;
  const picks = cols.slice(0, 60);
  for (const c of picks) {
    // stand just outside one edge of the footprint, so the wall is right behind the player for half the yaws
    const px = c.x + c.r + 0.9, pz = c.z;
    player.x = px; player.z = pz;
    player.group.position.set(px, world.groundY(px, pz), pz);
    for (let k = 0; k < 12; k++) {
      cam.yaw = (k / 12) * Math.PI * 2; cam.pitch = 0.12;
      step(22);
      const d = camera.position.distanceTo(cam.target);
      samples.push({ x: +px.toFixed(2), z: +pz.toFixed(2), yaw: +cam.yaw.toFixed(2), d: +d.toFixed(2) });
    }
  }
  player.x = startX; player.z = startZ;
  const ds = samples.map(s => s.d).sort((a, b) => a - b);
  const inside = samples.filter(s => s.d < 1.6);
  return {
    samples: samples.length,
    min: ds[0], p05: ds[Math.floor(ds.length * .05)], median: ds[Math.floor(ds.length / 2)],
    insideBody: inside.length, insidePct: +(100 * inside.length / samples.length).toFixed(1),
    worst: inside.slice(0, 5)
  };
});
console.log(JSON.stringify(res, null, 1));
await b.close();
