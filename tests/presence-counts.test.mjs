// Exact presence counting past the old 200-row cap: 250 recently-active players must be counted exactly.
import { freePort } from './support/port.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
/* #1664 a port from the kernel, and a store in its own temp directory: the data file is written below and read by the server, so the
   two must be the same path - the first version of this changed one and not the other. */
const P = await freePort();
const DATA = path.join(mkdtempSync(path.join(tmpdir(), 'lk-pcount-')), 'world.json');
process.on('exit', () => { try { rmSync(path.dirname(DATA), { recursive: true, force: true }); } catch {} });
const B = 'http://localhost:' + P; let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
import { spawn } from 'child_process';
import fs from 'fs';
delete process.env.DATABASE_URL; /* #601 before any spawn in this file: a strip that runs after boot() is a strip that runs too late */
const now = Date.now();
const players = {};
for (let i = 0; i < 150; i++) players['pc_k' + i] = { token: i === 0 ? 'tk-pcount' : ('tk-' + i), id: 'pc_k' + i, name: 'K' + i, district: 'none', city: 'kerala', points: 0, look: {}, pos: { x: i % 50, z: 0, dir: 0 }, lastSeen: now - 1000, createdAt: now };
for (let i = 0; i < 80; i++) players['pc_t' + i] = { id: 'pc_t' + i, name: 'T' + i, district: 'none', city: 'tokyo', points: 0, look: {}, pos: null, lastSeen: now - 1000, createdAt: now };
for (let i = 0; i < 20; i++) players['pc_n' + i] = { id: 'pc_n' + i, name: 'N' + i, district: 'none', points: 0, look: {}, pos: null, lastSeen: now - 1000, createdAt: now }; // no city -> kerala
for (let i = 0; i < 5; i++) players['pc_s' + i] = { id: 'pc_s' + i, name: 'S' + i, district: 'none', city: 'tokyo', points: 0, look: {}, pos: null, lastSeen: now - 3600000, createdAt: now }; // stale
fs.writeFileSync(DATA, JSON.stringify({ players, districts: {}, cities: {} }));
const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT: String(P), DATA_FILE: DATA }, stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));


let up = false;
for (let i = 0; i < 40; i++) { await sleep(500); try { const r = await fetch(B + '/api/health'); if (r.ok) { up = true; break; } } catch {} }
if (!up) { console.log('server did not start'); process.exit(1); }
const cities = (await (await fetch(B + '/api/cities')).json()).cities;
const ker = cities.find(c => c.id === 'kerala'), tok = cities.find(c => c.id === 'tokyo'), lon = cities.find(c => c.id === 'london');
/* #1581 a player with no city is in the landing city the client can build, not in kerala: the server's fallback moved with the
   join default, so the 20 cityless players count under elysiumhub and kerala is exactly the 150 who name it. */
ok(ker && ker.online === 150, 'kerala exact 150 (the 20 cityless players are elysiumhub now), got ' + (ker && ker.online));
const hub = cities.find(c => c.id === 'elysiumhub');
ok(hub && hub.online === 20, 'elysiumhub exact 20 (the cityless players), got ' + (hub && hub.online));
ok(tok && tok.online === 80, 'tokyo exact 80 (stale excluded), got ' + (tok && tok.online));
ok(lon && lon.online === 0, 'london 0, got ' + (lon && lon.online));
const pres = await (await fetch(B + '/api/presence')).json();
ok(pres.exploringTogether === 250, 'exploringTogether exact 250, got ' + pres.exploringTogether);
/* #1520 the world read asks who is asking: one seeded player carries a token for this read */
const world = await (await fetch(B + '/api/world?city=kerala&near=pc_k0', { headers: { authorization: 'Bearer tk-pcount' } })).json();
ok(world.online === 150, 'world kerala online exact 150, got ' + world.online);
ok(world.exploringTogether === 250, 'world exploringTogether exact 250, got ' + world.exploringTogether);
ok(world.players.length === 60, 'world list capped at 60 for the city, got ' + world.players.length);
const wtok = await (await fetch(B + '/api/world?city=tokyo&near=pc_k0', { headers: { authorization: 'Bearer tk-pcount' } })).json();
ok(wtok.online === 80 && wtok.players.length === 0, 'tokyo online 80, no pos -> empty list, got ' + wtok.online + '/' + wtok.players.length);
const lb = await (await fetch(B + '/api/leaderboards')).json();
const lbk = lb.cities.find(c => c.id === 'kerala');
ok(lbk && lbk.online === 150, 'leaderboards kerala online exact 150, got ' + (lbk && lbk.online));
srv.kill();
console.log('presence-counts: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
