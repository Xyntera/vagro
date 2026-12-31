/* #1583s WHAT STANDS IN WALKABLE SPACE AT PICKUP SCALE. Main's rule: anything at pickup scale standing in walkable ground is either
   interactive or it is not there. A player clicked a parcel-shaped prop and got nothing - the defect is that scenery reads as an item.
   This counts PROPS, not meshes: a prop is one direct child of the scene, and its size is the box around its whole subtree, so a
   barrel built from three meshes counts once. Pickups are excluded by their own band (the client adds them straight to the scene at
   groundY + 1.25), and anything inside a collider is excluded because a player cannot stand there.
   Read-only. CITY=... picks the city; default the hub. */
import puppeteer from 'puppeteer-core';
import { markHeaders } from './lib/mark.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = Number(process.env.PORT || 9604);
const CITY = process.env.CITY || 'elysiumhub';
const TAG = 'propaudit' + Date.now().toString(36).slice(-5);

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-gl=swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
{ const c = await p.target().createCDPSession(); await c.send('Network.enable'); await c.send('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG) }); }
await p.goto('http://127.0.0.1:' + PORT + '/play', { waitUntil: 'domcontentloaded', timeout: 90000 });
await p.waitForFunction('window.__lk', { timeout: 90000 });
await p.evaluate(async () => {
  const r = await fetch('/api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'PropAudit', district: 'none', adult: true }) });
  const d = await r.json();
  localStorage.setItem('lk.account.v1', JSON.stringify({ playerId: d.player.id, token: d.token, name: d.player.name, district: d.player.district, look: d.player.look }));
});
await p.reload({ waitUntil: 'domcontentloaded' }); await sleep(2500);
await p.evaluate(() => { const el = document.getElementById('ob-join'); if (el) el.click(); });
await sleep(7000);

const out = await p.evaluate((city) => {
  const L = window.__lk, scene = L.scene, world = L.world;
  const cols = world.colliders || [];
  const insideCollider = (x, z) => cols.some(c => Math.hypot(x - c.x, z - c.z) < (c.r || 0));
  /* a box around a whole subtree, without relying on THREE being a global */
  const subBox = (root) => {
    let min = null, max = null;
    const v = new (root.position.constructor)();
    root.updateMatrixWorld(true);
    root.traverse(o => {
      if (!o.geometry || !o.geometry.boundingBox) { if (o.geometry && o.geometry.computeBoundingBox) o.geometry.computeBoundingBox(); }
      const gb = o.geometry && o.geometry.boundingBox; if (!gb) return;
      for (let i = 0; i < 8; i++) {
        v.set(i & 1 ? gb.max.x : gb.min.x, i & 2 ? gb.max.y : gb.min.y, i & 4 ? gb.max.z : gb.min.z).applyMatrix4(o.matrixWorld);
        if (!min) { min = { x: v.x, y: v.y, z: v.z }; max = { x: v.x, y: v.y, z: v.z }; }
        else { min.x = Math.min(min.x, v.x); min.y = Math.min(min.y, v.y); min.z = Math.min(min.z, v.z); max.x = Math.max(max.x, v.x); max.y = Math.max(max.y, v.y); max.z = Math.max(max.z, v.z); }
      }
    });
    return min ? { min, max, size: Math.max(max.x - min.x, max.y - min.y, max.z - min.z), cx: (min.x + max.x) / 2, cy: (min.y + max.y) / 2, cz: (min.z + max.z) / 2 } : null;
  };
  const props = [];
  for (const ch of scene.children || []) {
    if (!ch.visible) continue;
    const bx = subBox(ch); if (!bx) continue;
    const gy = world.groundY ? world.groundY(bx.cx, bx.cz) : 0;
    const above = bx.min.y - gy;                       // how far the bottom of the prop sits above the ground
    const pickupBand = bx.cy - gy > 1.0 && bx.cy - gy < 1.5 && bx.size < 1.2;
    const walkable = !insideCollider(bx.cx, bx.cz);
    if (bx.size > 0.25 && bx.size < 1.8 && above > -0.2 && above < 1.2 && walkable && !pickupBand) {
      props.push({ name: ch.name || 'unnamed', size: +bx.size.toFixed(2), above: +above.toFixed(2), x: +bx.cx.toFixed(1), z: +bx.cz.toFixed(1) });
    }
  }
  const bySize = {};
  for (const q of props) { const k = q.size.toFixed(1); bySize[k] = (bySize[k] || 0) + 1; }
  return { city, props: props.length, sceneChildren: (scene.children || []).length, bySize, sample: props.slice(0, 12) };
}, CITY);
console.log(JSON.stringify(out, null, 1));
await b.close();
