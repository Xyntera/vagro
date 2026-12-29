// #304 visit streak: the day rules are pure and tested directly, then the endpoint is checked end to end
// (a first visit counts once, a second call the same day does not count again, and the value survives a restart of the session).
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import streakMod from '../streak.js';
const { visitStreak, dayOf, dayBefore } = streakMod;
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = 8963;
const DATA = '/tmp/lk-streak-' + process.pid + '.json';
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };

ok(visitStreak(0, null, '2026-12-11').streak === 1, 'first ever visit is day 1');
ok(visitStreak(0, null, '2026-12-11').returned === false, 'first ever visit is not a return');
ok(visitStreak(4, '2026-12-11', '2026-12-11').streak === 4, 'same day keeps the number');
ok(visitStreak(4, '2026-12-11', '2026-12-11').changed === false, 'same day writes nothing');
ok(visitStreak(4, '2026-12-11', '2026-12-11').returned === false, 'same day is not a return');
ok(visitStreak(4, '2026-12-10', '2026-12-11').streak === 5, 'yesterday grows the streak');
ok(visitStreak(4, '2026-12-10', '2026-12-11').returned === true, 'yesterday is a return');
ok(visitStreak(4, '2026-12-09', '2026-12-11').streak === 1, 'a missed day resets to one');
ok(visitStreak(4, '2026-12-09', '2026-12-11').returned === true, 'after a gap they are still returning');
ok(dayBefore('2026-03-01') === '2026-02-28', 'dayBefore crosses a month end');
ok(dayBefore('2026-01-01') === '2025-12-31', 'dayBefore crosses a year end');
ok(dayOf(Date.UTC(2026, 11, 11, 23, 59)) === '2026-12-11', 'dayOf is a UTC calendar day');

const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_FILE: DATA, PGSSL: 'false' });
delete env.DATABASE_URL; delete env.TRUST_PROXY;
const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
const cleanup = () => { try { srv.kill(); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} };
process.on('exit', cleanup);
const B = 'http://127.0.0.1:' + PORT;
let up = false;
for (let i = 0; i < 200 && !up; i++) { await new Promise(r => setTimeout(r, 100)); up = await fetch(B + '/api/health').then(r => r.ok).catch(() => false); }
ok(up, 'server started');
if (up) {
  const jr = await fetch(B + '/api/join', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'StreakOne', district: 'none', adult: true }) }).then(r => r.json());
  const id = jr.player && jr.player.id;
  ok(!!id, 'player joined');
  const first = await fetch(B + '/api/players/' + id).then(r => r.json());
  /* #1477 A VISIT NO LONGER COUNTS A DAY. The rule is that a day counts when a goal was finished in it, so a first session that has
     done nothing reports 0 - which is the behaviour change the design rests on, and the reason this assertion moved rather than the
     code. The number is still shown from 1 upward (the pill hides below 1), so nothing on screen reads "0 day streak". */
  ok(first.visit && first.visit.streak === 0, 'a first visit with nothing finished is not day one');
  ok(first.visit && first.visit.returned === false, 'first session is not a return');
  const second = await fetch(B + '/api/players/' + id).then(r => r.json());
  ok(second.visit && second.visit.streak === 0, 'and a second call the same day does not advance it either');
  ok(second.visit && second.visit.returned === false, 'second call the same day is not a return');
  ok(second.player && second.player.streak === undefined, 'the streak is not leaked onto the public player object');
}
console.log((fail ? 'FAIL' : 'PASS') + ' visit-streak ' + pass + ' pass ' + fail + ' fail');
cleanup();
process.exit(fail ? 1 : 0);
