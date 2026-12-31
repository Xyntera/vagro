/* #1521 `goal_done` was `body.goalDone`: the client's own claim that it had finished the day, on the field the retention question is
   read from. The set was defined in the client too, and filtered by whether other players were online - so two players on the same
   day could be set different tasks, and one who finished the four they were shown never closed the day.
   The set is the server's now, fixed and the same for everyone, and the counts come from kept_days, which the collect, stamp and
   chat routes already write. This drives it through the ping. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const TZ = 330;
const day = (ts) => new Date(ts).toISOString().slice(0, 10);

async function boot(port, dataFile) {
  const env = Object.assign({}, process.env, { PORT: String(port), DATA_FILE: dataFile, PGSSL: 'false' });
  delete env.DATABASE_URL;
  const srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  const B = 'http://127.0.0.1:' + port;
  let up = false;
  for (let i = 0; i < 200 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(B + '/api/health').then((r) => r.ok).catch(() => false); }
  assert.ok(up, 'the dev-store server started');
  return { srv, B };
}

test('#1521 the day is closed by the server counters, not by the client', async () => {
  const PORT = 9131 + (process.pid % 20);
  const DATA = '/tmp/lk-1521-' + process.pid + '.json';
  let live = null; /* #1581 THE CLEANUP COVERS THE ASSERTIONS, NOT ONLY THE JOIN. The old finally wrapped the join block, so a failed
    assertion below left its server running - and the next suite waited on that port for the rest of the run. One failure became
    a timeout in two separate gates. Every boot is recorded here and killed in the outer finally. */
  const kill = async (s) => { try { s.kill(); } catch {} await new Promise((r) => setTimeout(r, 200)); };
  const cleanup = async () => { try { await kill(live); } catch {} try { fs.rmSync(DATA, { force: true }); } catch {} };
  try {
    let srv, B, id, token, city0;
    ({ srv, B } = await boot(PORT, DATA)); live = srv;
    try {
      const J = { 'content-type': 'application/json' };
      const b = await fetch(B + '/api/join', { method: 'POST', headers: J, body: JSON.stringify({ name: 'G' + Math.random().toString(36).slice(2, 8), district: 'none', adult: true, tz: TZ }) }).then((r) => r.json());
      id = b.player.id; token = b.token; city0 = b.player.city; /* #1581 the ping names the city the account has, not a literal: a hardcoded city is a city change the route refuses */
    } finally { await kill(srv); live = null; }

    const ping = async () => {
      const r = await fetch(B + '/api/players/' + id + '/ping', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify({ tz: TZ, x: 0, z: 0, city: city0 }) });
      return r.json();
    };
    const today = day(Date.now() + TZ * 60000);
    const seed = (row) => { const d = JSON.parse(fs.readFileSync(DATA, 'utf8')); d.keptDays = d.keptDays || {}; d.keptDays[id] = d.keptDays[id] || {}; d.keptDays[id][today] = row; fs.writeFileSync(DATA, JSON.stringify(d)); };

    /* a partial day: three of five collected, no stamp, no chat, 120 m. NOTHING SEEDS `cities` ANY MORE (#1526): the fixture used
       to seed a column no route writes, which is how the suite passed while the set held a goal that could never advance. */
    seed({ collects: 3, stamps: 0, chats: 0, metres: 120 });
    ({ srv, B } = await boot(PORT, DATA)); live = srv;
    let reply = await ping();
    assert.ok(reply.goals && Array.isArray(reply.goals.rows), 'the ping carries the day\'s goals: ' + JSON.stringify(reply.goals));
    assert.equal(reply.goals.done, false, 'a partial day is not done');
    const collect = reply.goals.rows.find((g) => g.key === 'collect');
    assert.equal(collect.n, 3, 'the count comes from kept_days: ' + JSON.stringify(collect));
    assert.equal(collect.need, 5, 'and the need is the server\'s definition');
    assert.equal(reply.goals.day, today, 'the day is the player\'s own');
    try { srv.kill(); } catch {} await new Promise((r) => setTimeout(r, 200));

    /* a finished day: only the counters the collect, stamp, chat and route paths actually write - no seeded column, nothing invented */
    seed({ collects: 5, stamps: 1, chats: 1, metres: 400 });
    ({ srv, B } = await boot(PORT, DATA)); live = srv;
    reply = await ping();
    assert.equal(reply.goals.done, true, 'the server closes the day from its own counters: ' + JSON.stringify(reply.goals.rows));
    /* #1526 THE LAST STEP IS REACHABLE, which is the thing this fixture could not prove before: `mark('goal_done')` fires on
       done, and done can only be true if every row in the set can be finished. Four rows, and every one of them finished here. */
    assert.equal(reply.goals.rows.length, 4, 'the day is four goals: ' + JSON.stringify(reply.goals.rows.map((g) => g.key)));
    assert.ok(reply.goals.rows.every((g) => g.done), 'and each one is done from a counter a route writes: ' + JSON.stringify(reply.goals.rows));
    assert.ok(!reply.goals.rows.some((g) => g.key === 'city'), 'the city goal is gone: nothing writes kept_days.cities');
    try { srv.kill(); } catch {}
  } finally { cleanup(); }
});

test('#1521 the client no longer claims it', async () => {
  /* comments are stripped first: the fix's own comment names `body.goalDone` to explain what it replaced */
  const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  assert.ok(!/body\.goalDone/.test(src), 'the ping must not read the client\'s claim that it finished the day');
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  assert.ok(!/goalDone:/.test(app), 'and the client must not send it');
});
