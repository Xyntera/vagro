/* #1582f DOES THE PLAYER WALK THROUGH A BUILDING? A MEASUREMENT, NOT A READING OF THE CODE.

   The ask is "obstacles free": the player should not be stopped by the world's colliders. The resolver is a push-out loop in
   app.js, and the only honest way to know whether it still stops you is to walk into a wall and see where you end up. This puts
   the player three units west of a real box collider, finds the yaw that closes the distance, holds W for three simulated
   seconds through window.__lk.step(), and reports the final position and whether it is inside the footprint.

   BEFORE: the player stops at the collider's face and `inside` is false, `deepest` ~0.
   AFTER:  the player crosses the footprint and `inside` is true, `deepest` > 0.

   Usage: node ops/rig/obstacle-probe.mjs   (needs a server on PORT, default 9553) */
import puppeteer from 'puppeteer-core';
import { markHeaders } from './lib/mark.mjs';
const PORT = Number(process.env.PORT || 9553);
const B = 'http://127.0.0.1:' + PORT;
const TAG = 'obs' + Date.now().toString(36).slice(-5); /* the account this probe joins must carry the rig mark, or its traffic counts as a player */
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--mute-audio'] });
const p = await b.newPage();
await p.setViewport({ width: 900, height: 600 });
const S = (m, params) => p.target().createCDPSession().then(c => c.send(m, params));
await S('Network.enable');
await S('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG) });
await p.goto(B + '/play', { waitUntil: 'domcontentloaded', timeout: 90000 });
await p.waitForFunction('window.__lk', { timeout: 90000 });
await p.evaluate(async () => {
  const r = await fetch('/api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'ObsProbe', district: 'none', adult: true }) });
  const d = await r.json();
  localStorage.setItem('lk.account.v1', JSON.stringify({ playerId: d.player.id, token: d.token, name: d.player.name, district: d.player.district, look: d.player.look }));
});
await p.reload({ waitUntil: 'domcontentloaded' });
await sleep(3500);
await p.evaluate(() => { const el = document.getElementById('ob-join'); if (el) el.click(); });
await sleep(4000);
/* OFFLINE FOR THE WALK. The client adopts the server's position from every ping ack (player.x = at.x), so a walk that pings is
   pinned to wherever the server last accepted it - which reads exactly like a wall. Measured both ways: online, 300 and 1200
   frames gave the identical final position. Offline, no ack arrives and the only thing that can stop the player is the game's own
   resolver, which is what this probe is about. The world is already loaded, so nothing else is needed from the network. */
const cdp = await p.createCDPSession();
await cdp.send('Network.enable');
await cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
const out = await p.evaluate(async () => {
  const lk = window.__lk, wd = lk.worldData, pl = lk.player;
  const boxes = (wd.colliders || []).filter(k => k.hw && !k.off && !k.wallEast && k.hw > 1.5);
  if (!boxes.length) return { error: 'no box collider found' };
  /* walk the way the game walks: W held, stepped through the game's own frame. The direction is whatever the session's aim is,
     which is the honest version - this measures the resolver, not a yaw I picked. */
  /* aim the walk at a chosen building: movement reads cam.yaw, so the yaw that points at the target is atan2(dx, dz) */
  const target = boxes.slice().sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[3] || boxes[0];
  pl.x = target.x - (target.hw + 6); pl.z = target.z;
  const start = { x: +pl.x.toFixed(2), z: +pl.z.toFixed(2) };
  const insideOf = (x, z) => boxes.find(c => Math.abs(x - c.x) < c.hw && Math.abs(z - c.z) < c.hd) || null;
  const before = insideOf(pl.x, pl.z);
  const dx = target.x - pl.x, dz = target.z - pl.z;
  lk.cam.yaw = Math.atan2(dx, dz);
  /* THE PING SNAPS THE PLAYER BACK. The server's position arrives on a ping ack and the client adopts it (player.x = at.x), so a
     long walk that pings ends up wherever the server last saw the player - which reads as a wall and is not one. So the measurement
     is the DEEPEST penetration over the walk, not the final position: if the resolver lets the player through, some frame is inside
     the footprint, whatever a later ping does to the position. */
  let deepestSeen = -99, insideFrames = 0;
  for (let i = 0; i < 1200; i++) {
    lk.keys.w = true; lk.step(1 / 60);
    const d = Math.min(target.hw - Math.abs(pl.x - target.x), target.hd - Math.abs(pl.z - target.z));
    if (d > deepestSeen) deepestSeen = d;
    if (d > 0) insideFrames++;
  }
  lk.keys.w = false;
  const fin = { x: +pl.x.toFixed(2), z: +pl.z.toFixed(2) };
  const inside = insideOf(pl.x, pl.z);
  /* the nearest box face, so a "no" says how close the player got */
  let near = null;
  for (const c of boxes) {
    const dx = Math.max(0, Math.abs(pl.x - c.x) - c.hw), dz = Math.max(0, Math.abs(pl.z - c.z) - c.hd);
    const d = Math.hypot(dx, dz);
    if (!near || d < near.d) near = { d: +d.toFixed(2), x: c.x, z: c.z, hw: c.hw, hd: c.hd };
  }
  /* is the resolver alive at all? put the player INSIDE the footprint and step one frame: an eject means a resolver ran. */
  pl.x = target.x; pl.z = target.z;
  const insideBefore = { x: +pl.x.toFixed(2), z: +pl.z.toFixed(2) };
  lk.step(1 / 60);
  const insideAfter = { x: +pl.x.toFixed(2), z: +pl.z.toFixed(2) };
  const ejected = Math.hypot(insideAfter.x - insideBefore.x, insideAfter.z - insideBefore.z) > 0.05;
  return {
    ejected, insideBefore, insideAfter,
    start, final: fin, moved: +Math.hypot(fin.x - start.x, fin.z - start.z).toFixed(2),
    startedInside: !!before, inside: !!inside, vkind: String(pl.vkind), freeRoamAtRun: String(window.__freeRoam),
    insideFootprint: inside ? { x: inside.x, z: inside.z, hw: inside.hw, hd: inside.hd } : null,
    deepest: inside ? +Math.min(inside.hw - Math.abs(pl.x - inside.x), inside.hd - Math.abs(pl.z - inside.z)).toFixed(2) : null,
    nearestBoxFace: near, boxes: boxes.length, deepestSeen: +deepestSeen.toFixed(2), insideFrames,
    clampProbe: (() => { try { const r = lk.worldData.clamp && lk.worldData.clamp(target.x - target.hw - 0.5, target.z); return r ? [+r[0].toFixed(2), +r[1].toFixed(2)] : 'no clamp'; } catch (e) { return 'clamp threw'; } })(), target: { x: target.x, z: target.z, hw: target.hw, hd: target.hd },
  };
});
console.log(JSON.stringify(out));
await b.close();
