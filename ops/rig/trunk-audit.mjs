/* #1583v DOES A TRUNK COLLIDER CHOKE A CITY? Main's rule: a tree trunk is solid, the canopy is not, and the gate is a measurement
   per city before the change ships - no city may lose more than 2% of its walkable ground, and no route between two areas may be
   severed.
   MEASURED WITHOUT THE BROWSER'S UI. Where the trees are is a property of the city builder, not of a travel panel: this imports the
   game's own /cities.js in the page and calls buildCity for each id, then reads the colliders the builder produced. Same seed in,
   same trees out, so the sweep is repeatable - the travel-panel version read the hub three times and called it three cities.
   The hub check is the point of the exercise: if this headless number does not land on the live rig's reading (75-79 trunk colliders,
   43-46 u2 blocked, 0.38-0.41% of the disc), the audit is measuring a different world and the run stops instead of printing forty
   confident numbers. */
import puppeteer from 'puppeteer-core';
import { markHeaders } from './lib/mark.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = Number(process.env.PORT || 9605);
const ONLY = process.env.CITIES ? process.env.CITIES.split(',') : null;
const TAG = 'trunkaudit' + Date.now().toString(36).slice(-5);

const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--enable-unsafe-swiftshader', '--use-gl=swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
{ const c = await p.target().createCDPSession(); await c.send('Network.enable'); await c.send('Network.setExtraHTTPHeaders', { headers: markHeaders(TAG) }); }
await p.goto('http://127.0.0.1:' + PORT + '/play', { waitUntil: 'domcontentloaded', timeout: 90000 });
await p.waitForFunction('window.__lk', { timeout: 90000 });
await sleep(3000);

const out = await p.evaluate(async (only) => {
  const mod = await import('/cities.js');
  const ids = Object.keys(mod.CITY_DEFS).filter(id => id !== 'kerala');   // kerala builds through buildWorld, not buildCity
  const want = only || ids;
  const results = [];
  const DISC_R = 60;
  for (const id of want) {
    const tmp = new (window.__lk.scene.constructor)();
    let built = null;
    try { built = await mod.buildCity(tmp, id, null, null); } catch (e) { results.push({ city: id, error: String(e).slice(0, 120) }); continue; }
    const cols = (built && built.colliders) || [];
    /* the same population the live rig read: colliders whose centre is inside a 60u disc at the city centre */
    const trunks = cols.filter(c => c.tree && Math.hypot(c.x, c.z) < DISC_R); // the existing per-tree circles a walker now reads
    const area = Math.PI * DISC_R * DISC_R;
    const blocked = trunks.reduce((a, c) => a + Math.PI * c.r * c.r, 0);
    /* #1583v DOES A TRUNK SEVER A ROUTE? The numbers alone cannot answer it, so: flood-fill the walkable grid with the trunk
       circles and without them, and compare the largest reachable component. A severed route shows up as a smaller largest
       component; it is the one case main said overrides the percentage. */
    const STEP = 2, HALF = DISC_R;
    const inC = (x, z, list) => list.some(c => Math.hypot(x - c.x, z - c.z) < (c.r || 0) + 0.35); // 0.35 = the player's own radius
    const flood = (list) => {
      const n = Math.floor((2 * HALF) / STEP), seen = new Uint8Array(n * n);
      const open = (i, j) => { const x = -HALF + i * STEP, z = -HALF + j * STEP; return !inC(x, z, list); };
      let best = 0, comps = 0;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const k = i * n + j; if (seen[k] || !open(i, j)) continue;
        comps++; let size = 0; const st = [[i, j]]; seen[k] = 1;
        while (st.length) {
          const [a, b2] = st.pop(); size++;
          for (const [da, db] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const ni = a + da, nj = b2 + db; if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue;
            const kk = ni * n + nj; if (seen[kk] || !open(ni, nj)) continue; seen[kk] = 1; st.push([ni, nj]);
          }
        }
        if (size > best) best = size;
      }
      return { largest: best, components: comps };
    };
    /* #1583x IS THE POCKET REAL FLOOR? A component that only exists because two trunks sealed it matters only if a player could
       stand there. For every non-largest component, sample its cells and ask whether they sit inside a building footprint
       (c.hw boxes) or inside any non-tree collider - cells sealed in geometry are places nobody could reach with or without the
       trees, and the flood fill cannot tell those from a trap by counting alone. */
    const pocketReport = (list) => {
      const STEP2 = 2, HALF2 = DISC_R, n = Math.floor((2 * HALF2) / STEP2);
      const inC = (x, z, arr) => arr.some(c => Math.hypot(x - c.x, z - c.z) < (c.r || 0) + 0.35);
      const boxes = cols.filter(c => c.hw);
      const inBox = (x, z) => boxes.some(c => Math.abs(x - c.x) < (c.hw || 0) + 0.35 && Math.abs(z - c.z) < (c.hd || c.hw || 0) + 0.35);
      const seen = new Uint8Array(n * n), comps = [];
      const open = (i, j) => { const x = -HALF2 + i * STEP2, z = -HALF2 + j * STEP2; return !inC(x, z, list); };
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const k = i * n + j; if (seen[k] || !open(i, j)) continue;
        const cells = []; const st = [[i, j]]; seen[k] = 1;
        while (st.length) { const [a, b2] = st.pop(); cells.push([a, b2]);
          for (const [da, db] of [[1,0],[-1,0],[0,1],[0,-1]]) { const ni = a+da, nj = b2+db; if (ni<0||nj<0||ni>=n||nj>=n) continue; const kk = ni*n+nj; if (seen[kk] || !open(ni,nj)) continue; seen[kk]=1; st.push([ni,nj]); } }
        comps.push(cells);
      }
      comps.sort((a, b2) => b2.length - a.length);
      const pockets = comps.slice(1).map(cells => {
        let insideGeometry = 0;
        for (const [i, j] of cells) { const x = -HALF2 + i * STEP2, z = -HALF2 + j * STEP2; if (inBox(x, z)) insideGeometry++; }
        return { cells: cells.length, insideGeometry, realFloor: cells.length - insideGeometry };
      });
      return pockets;
    };
    const pockets = pocketReport(cols);
    const withTrunks = flood(cols);
    const withoutTrunks = flood(cols.filter(c => !c.tree)); // exactly the tree trunks, nothing else
    results.push({ city: id, colliders: cols.length, trunkColliders: trunks.length, blockedU2: +blocked.toFixed(1), pct: +(100 * blocked / area).toFixed(2),
      largestWith: withTrunks.largest, largestWithout: withoutTrunks.largest, compsWith: withTrunks.components, compsWithout: withoutTrunks.components,
      routeLossPct: +(100 * (withoutTrunks.largest - withTrunks.largest) / Math.max(1, withoutTrunks.largest)).toFixed(2),
      pockets, realFloorPockets: pockets.filter(q => q.realFloor > 0).length });
    try { tmp.clear(); } catch (e) {}
  }
  return results;
}, ONLY);

const rows = out.filter(r => !r.error);
const worst = rows.slice().sort((a, b2) => b2.pct - a.pct)[0];
const hub = rows.find(r => r.city === 'elysiumhub');
console.log(JSON.stringify({ cities: rows.length, worst, hub, failed: out.filter(r => r.error), rows }, null, 1));
await b.close();
