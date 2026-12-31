/* #1582h A PICKUP SPOT BELONGS IN WALKABLE SPACE, NOT WHERE COLLISION HAPPENS TO HIDE IT.

   Measured by ops/rig/collider-audit.mjs: 23 of 1575 pickup slots sat inside a collider footprint. They were invisible only because
   the resolver would not let a player stand there - so the correctness of the slot list depended on FREE_ROAM, which is backwards.
   This reads each city's colliders from the real page and moves any spot that sits inside a footprint to the nearest point that
   does not, searching outward in half-unit rings and refusing a candidate that is still inside anything. Spots that are already
   clear are not touched, so the file only changes where it must.

   Usage: node ops/rig/fix-spots.mjs [--write]   (needs a server on PORT, default 9580) */
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import { markHeaders } from './lib/mark.mjs';

const PORT = Number(process.env.PORT || 9580);
const B = 'http://127.0.0.1:' + PORT;
const WRITE = process.argv.includes('--write');
const TAG = 'fsp' + Date.now().toString(36).slice(-5);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const FILE = '/home/sandbox/lw-fresh/public/spots.json';
const spots = JSON.parse(fs.readFileSync(FILE, 'utf8'));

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
  const r = await fetch('/api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'SpotFix', district: 'none', adult: true }) });
  const d = await r.json();
  localStorage.setItem('lk.account.v1', JSON.stringify({ playerId: d.player.id, token: d.token, name: d.player.name, district: d.player.district, look: d.player.look }));
});
await p.reload({ waitUntil: 'domcontentloaded' });
await sleep(3500);
await p.evaluate(() => { const el = document.getElementById('ob-join'); if (el) el.click(); });
await sleep(3000);

const inside = (c, x, z) => {
  if (c.off || c.wallEast) return false;
  if (c.hw !== undefined) return Math.abs(x - c.x) < c.hw && Math.abs(z - c.z) < c.hd;
  return typeof c.r === 'number' && Math.hypot(x - c.x, z - c.z) < c.r;
};
const moved = [];
for (const city of Object.keys(spots)) {
  const w = await p.evaluate(async (c) => {
    try { await window.__lk.loadCity(c, { silent: true }); } catch (e) { return null; }
    const wd = window.__lk.worldData; if (!wd) return null;
    return { colliders: (wd.colliders || []).map(k => ({ x: k.x, z: k.z, hw: k.hw, hd: k.hd, r: k.r, off: !!k.off, wallEast: !!k.wallEast })),
      land: wd.inLand ? null : null };
  }, city);
  if (!w) { console.log('SKIP ' + city); continue; }
  const clear = (x, z) => !w.colliders.some(c => inside(c, x, z));
  spots[city] = spots[city].map(([x, z], i) => {
    if (clear(x, z)) return [x, z];
    for (let r = 0.5; r <= 14; r += 0.5) {
      for (let a = 0; a < 16; a++) {
        const nx = +(x + Math.cos(a / 16 * 2 * Math.PI) * r).toFixed(2), nz = +(z + Math.sin(a / 16 * 2 * Math.PI) * r).toFixed(2);
        if (clear(nx, nz)) { moved.push({ city, i, from: [x, z], to: [nx, nz] }); return [nx, nz]; }
      }
    }
    moved.push({ city, i, from: [x, z], to: null });
    return [x, z];
  });
}
await b.close();
console.log('moved ' + moved.length + ' spots' + (moved.some(m => !m.to) ? ' (' + moved.filter(m => !m.to).length + ' with no clear point found)' : ''));
for (const m of moved.slice(0, 30)) console.log(JSON.stringify(m));
if (WRITE) { fs.writeFileSync(FILE, JSON.stringify(spots)); console.log('WROTE ' + FILE); }
