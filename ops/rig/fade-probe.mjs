import puppeteer from 'puppeteer-core';
import { markHeaders } from '/home/sandbox/lw-clean/ops/rig/lib/mark.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.URL || 'http://127.0.0.1:9644/play';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
{ const c = await p.target().createCDPSession(); await c.send('Network.enable'); await c.send('Network.setExtraHTTPHeaders', { headers: markHeaders('fade' + Date.now().toString(36).slice(-5)) }); }
await p.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
await p.waitForFunction('window.__lk', { timeout: 45000 });
await p.evaluate(() => { const cb = document.querySelector('input[type=checkbox]'); if (cb && !cb.checked) cb.click(); });
await sleep(300);
await p.evaluate(() => { const b2 = [...document.querySelectorAll('button')].find(x => /^Play$/.test((x.textContent||'').trim())); if (b2) b2.click(); });
await sleep(7000);
const read = () => p.evaluate(() => {
  const L = window.__lk, g = L.player.group; let mn = 9, n = 0, tr = 0;
  g.traverse(o => { if (!o.isMesh || !o.material) return; const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { if (!m) continue; n++; mn = Math.min(mn, typeof m.opacity === 'number' ? m.opacity : 1); if (m.transparent) tr++; } });
  let sil = 0, silDepth = 0, flat = 0, kinds = new Set(), colors = new Set();
  L.scene.traverse(o => { if (o.isMesh && o.renderOrder === 999) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { if (!m) continue; sil++; if (m.depthTest === false) silDepth++; if (m.type === 'MeshBasicMaterial' && !m.map && m.vertexColors !== true) flat++; kinds.add(m.type); colors.add(m.color ? m.color.getHexString() : 'none'); } } });
  return { minOpacity: +mn.toFixed(3), meshes: n, transparent: tr, silhouette: sil, silDepthTestOff: silDepth, flatUnlit: flat, kinds: [...kinds], colors: [...colors], x: +L.player.x.toFixed(2), z: +L.player.z.toFixed(2), city: L.state.city };
});
const tree = await p.evaluate(() => {
  const L = window.__lk, cs = (L.worldData.colliders || []).filter(c => c.tree && !c.off);
  let best = null, bd = 1e9;
  for (const c of cs) { const d = Math.hypot(c.x - L.player.x, c.z - L.player.z); if (d < bd) { bd = d; best = c; } }
  return best ? { x: +best.x.toFixed(2), z: +best.z.toFixed(2), r: best.r, h: best.h, trees: cs.length, dist: +bd.toFixed(2) } : null;
});
console.log('TREE ' + JSON.stringify(tree));
console.log('BEFORE ' + JSON.stringify(await read()));
await p.screenshot({ path: '/tmp/fade-before.png' });
await p.evaluate((t) => { const L = window.__lk; L.player.x = t.x + 0.1; L.player.z = t.z + 0.1; L.player.moving = false; }, tree);
for (let i = 0; i < 45; i++) await p.evaluate(() => { for (let k = 0; k < 2; k++) window.__lk.step(1/60); });
const inside = await read(); console.log('INSIDE ' + JSON.stringify(inside));
/* the proof frame: put the tree between the camera and him, so the tree covers him and only the x-ray shows where he is */
for (const [i, dy] of [[0, 0], [1, Math.PI / 2], [2, Math.PI], [3, -Math.PI / 2]]) {
  await p.evaluate((a) => { const L = window.__lk; L.cam.yaw = a; for (let k = 0; k < 3; k++) L.step(1 / 60); }, dy);
  await p.screenshot({ path: `/tmp/xray-${i}.png` });
}
await p.evaluate(() => { window.__lk.player.x += 4.5; });
for (let i = 0; i < 45; i++) await p.evaluate(() => { for (let k = 0; k < 2; k++) window.__lk.step(1/60); });
const after = await read(); console.log('AFTER ' + JSON.stringify(after));
await p.screenshot({ path: '/tmp/fade-after.png' });
await b.close();
/* THE CONTRACT, inverted from the first attempt: the REAL model is never touched (opacity 1 at every sample), and the x-ray copy
   exists only inside the tree's footprint, with depthTest off on every one of its materials. */
console.log(JSON.stringify({ pass: inside.minOpacity === 1 && inside.silhouette > 0 && inside.silDepthTestOff === inside.silhouette && inside.flatUnlit === inside.silhouette && inside.kinds.length === 1 && inside.kinds[0] === 'MeshBasicMaterial' && after.silhouette === 0 && after.minOpacity === 1 && away.silhouette === 0 }));
