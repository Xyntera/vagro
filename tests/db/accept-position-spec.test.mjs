/* #1424zf THE SPECIFICATION, ASSERTION BY ASSERTION.

   The reviewer's list, built against the real HTTP path rather than the store, because the store is unreachable without booting the
   server (server.js exports nothing) and the route is what a player's request actually meets. Where a spec item cannot be reached
   through the route at all, the test says so and asserts the route's real behaviour instead of pretending.

   Every assertion reads the DATABASE afterwards, so a wrong predicate fails here. Skips without TEST_DATABASE_URL (the deploy gate has
   no database); the workflow fails the job if these skip, and if zero of them run. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

delete process.env.DATABASE_URL; /* #601: the child must not be able to reach the live database - stripped at module load, before any spawn */
const URL_ = process.env.TEST_DATABASE_URL;
const skip = URL_ ? false : 'TEST_DATABASE_URL is not set: no database in this environment';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const { DEFAULT_MAX_SPEED, SPEEDS } = require('../../movement.js'); /* #1494/#1606 the speed the gate judges a ping at, taken from the table the server reads */
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function boot(port, rigKey) {
  const env = { ...process.env, DATABASE_URL: URL_, PORT: String(port), VAGRO_RIG_KEY: rigKey, NODE_ENV: 'test' };
  const srv = spawn(process.execPath, ['server.js'], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  srv.stdout.on('data', d => { out += d; });
  srv.stderr.on('data', d => { out += d; });
  const base = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 750; i++) {
    try { const r = await fetch(base + '/api/health'); if (r.ok) return { srv, base }; } catch (e) { /* not up yet */ }
    await sleep(200);
  }
  srv.kill('SIGKILL');
  /* the child's own words, because "it did not boot" is not a finding: a migration error, a missing module and a port clash all
     look the same from here and only the child knows which one it is. */
  throw new Error('the server did not boot. Its output was:\n' + out.slice(-4000));
}

test('acceptPosition: the specification', { skip, timeout: 300000 }, async () => {
  const port = 9300 + Math.floor(Math.random() * 400);
  const rigKey = 'spec-key-' + port;
  const { srv, base } = await boot(port, rigKey);
  const headers = { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (Macintosh) Chrome/120', 'x-vagro-test': 'qa-dbspec', 'x-vagro-rig-key': rigKey };
  const { Client } = require('pg');
  const db = new Client({ connectionString: URL_ }); await db.connect();
  const sql = (q, p) => db.query(q, p);

  try {
    /* a fresh player per test: the same helper the first database test uses */
    let n = 0;
    const fresh = async () => {
      const r = await fetch(base + '/api/join', { method: 'POST', headers, body: JSON.stringify({ name: 'Spec' + port + '_' + (++n), district: 'none', adult: true, look: {}, tz: 330 }) });
      assert.ok(r.status === 200 || r.status === 201, 'join answered ' + r.status);
      const d = await r.json();
      const auth = { ...headers, authorization: 'Bearer ' + d.token };
      const id = d.player.id;
      return {
        id,
        /* #1424zf THE HELPER READS THE STATUS, because a ping that answers 404 or 429 carries no positionAccepted at all, and
           `notEqual(undefined, false)` passes. That is how this file was wrong in fact while reading as right: every assertion after
           it was about a row the request had never touched. */
        /* #1424zf THE PING HAS ITS OWN CLOCK. A route that does not answer used to show up as the JOB dying at fifteen minutes with
           an empty step, which is a slow alarm rather than a test. Ten seconds is this test's number, not the runner's: a ping that
           has not answered by then has not answered, and the failure names the body that was sent. */
        ping: async (b) => {
          const sent = { tz: 330, city: 'elysiumhub', ...b };
          let rr;
          try { rr = await fetch(base + '/api/players/' + id + '/ping', { method: 'POST', headers: auth, body: JSON.stringify(sent), signal: AbortSignal.timeout(10000) }); }
          catch (e) { assert.fail('the ping did not answer within 10 s: ' + JSON.stringify(sent) + ' - ' + (e && e.message)); }
          const txt = await rr.text(); assert.equal(rr.status, 200, 'the ping answered ' + rr.status + ' to ' + JSON.stringify(sent) + ': ' + txt.slice(0, 300));
          let j = null; try { j = JSON.parse(txt); } catch { /* a body that is not json is not a ping ack */ } return { status: rr.status, body: j };
        },
        row: async () => (await sql('SELECT last_x, last_z, last_city, last_ts FROM players WHERE id=$1', [id])).rows[0],
      };
    };
    const moved = (a, b) => (a.last_x !== b.last_x || a.last_z !== b.last_z || a.last_city !== b.last_city || String(a.last_ts) !== String(b.last_ts));

    /* 1. the first ping is free and stores everything */
    { const p = await fresh(); const r = await p.ping({ x: 1, z: -16 });
      assert.notEqual(r.body.positionAccepted, false, '1. the first step is accepted');
      const row = await p.row();
      assert.equal(Number(row.last_x), 1, '1. the stored point is the one that was accepted; the ping answered ' + JSON.stringify(r.body)); assert.equal(Number(row.last_z), -16); assert.equal(row.last_city, 'elysiumhub'); assert.ok(row.last_ts, '1. and last_ts is stored'); }

    /* 2. a legal walk: 20 units in 4 s */
    { const p = await fresh(); await p.ping({ x: 0, z: 0 }); await sleep(4000);
      const r = await p.ping({ x: 20, z: 0 });
      assert.notEqual(r.body.positionAccepted, false, '2. 20 units in 4 s is a walk'); }

    /* 3. a teleport: 200 units in about a second, refused, row byte-identical */
    { const p = await fresh(); await p.ping({ x: 0, z: 0 }); const before = await p.row(); await sleep(1000);
      const r = await p.ping({ x: 200, z: 0 });
      assert.equal(r.body.positionAccepted, false, '3. 200 units in 1 s is refused');
      assert.ok(r.body.at && Number.isFinite(Number(r.body.at.x)), '3. the refusal carries the stored point');
      assert.equal(moved(before, await p.row()), false, '3. a refusal writes nothing - the row is unchanged'); }

    /* 4. the boundary: just inside the allowance accepted, just outside refused (dt is read, not assumed) */
    /* #1424zf THE ELAPSED TIME IS READ FROM THE CLOCK THAT JUDGES IT. This block used to compute dt as Date.now() minus the row's
       last_ts, which mixes the runner's clock with the database's: a runner 0.25 s ahead of the Postgres container ate the 5-unit
       margin and the "inside" step was refused. On the first real run this was the failure. now() - last_ts is the same quantity the
       statement will use, so there is no second clock in the arithmetic at all. */
    /* #1606 THE CONSTANTS COME FROM THE SERVER, NOT FROM A COPY IN THIS FILE. This block computed the allowance as 24 m/s - the
       supercar - for a ping that names no vehicle. #1494 changed the default to the walking class, 5 m/s, so a player on foot was no
       longer judged at a car's speed; the test kept the old number and could not see the change because until the database step ran
       in CI this file had never executed. The gate was right and the test was stale: 55 m was a legal step only under the default
       that had been removed. The numbers are now read from movement.js, so the test follows the table, and the vehicle case below is
       what proves the table is consulted at all. */
    { const p = await fresh(); await p.ping({ x: 0, z: 0 }); await sleep(2000);
      const elapsed = async () => Number((await sql('SELECT EXTRACT(EPOCH FROM (now() - last_ts))::float8 AS dt FROM players WHERE id=$1', [p.id])).rows[0].dt);
      const dt = await elapsed();
      const inside = Math.max(1, DEFAULT_MAX_SPEED * dt + 12 - 5), outside = DEFAULT_MAX_SPEED * dt + 12 + 60;
      const a = await p.ping({ x: inside, z: 0 });
      assert.notEqual(a.body.positionAccepted, false, '4. a step inside speed*dt+slack is accepted at the walking default (dt=' + dt.toFixed(3) + ', step=' + inside.toFixed(1) + ')');
      await sleep(2000);
      const t1 = await p.row();
      const dt2 = await elapsed();
      const b = await p.ping({ x: Number(t1.last_x) + DEFAULT_MAX_SPEED * dt2 + 12 + 60, z: 0 });
      assert.equal(b.body.positionAccepted, false, '4. a step outside it is refused'); }

    /* 5. the allowance follows the vehicle class: the same step the walking default refuses is legal in a supercar */
    { const p = await fresh(); await p.ping({ x: 0, z: 0 }); await sleep(2000);
      const dt = Number((await sql('SELECT EXTRACT(EPOCH FROM (now() - last_ts))::float8 AS dt FROM players WHERE id=$1', [p.id])).rows[0].dt);
      const carStep = SPEEDS.supercar * dt + 12 - 5;
      assert.ok(carStep > DEFAULT_MAX_SPEED * dt + 12, 'the supercar allowance is wider than the walking one, or this case proves nothing');
      const r = await p.ping({ x: carStep, z: 0, veh: 'supercar' });
      assert.notEqual(r.body.positionAccepted, false, '4b. a step inside the supercar allowance is accepted when the ping names the vehicle (step=' + carStep.toFixed(1) + ')'); }

    /* 5. the sixty-second cap: after two minutes a big step is fine, after thirty seconds it is not */
    { const p = await fresh(); await p.ping({ x: 0, z: 0 });
      await sql("UPDATE players SET last_ts = now() - interval '120 seconds' WHERE id=$1", [p.id]);
      /* #1606 THE CAP'S NUMBERS COME FROM THE SPEED TABLE TOO. Every figure below used to be written for 24 m/s, the default before
         #1494 set it to walking: at 5 m/s two minutes of silence buys 312 units, not 1452, so the 500-unit step this block called
         "fine" was refused by a correct gate. The steps are derived now, and each one is asserted to sit on the side of the
         allowance it is meant to test, so a future change to the table moves the test with the code instead of breaking it. */
      const capped = DEFAULT_MAX_SPEED * 60 + 12;      /* the allowance after the cap bites */
      const uncapped = DEFAULT_MAX_SPEED * 120 + 12;   /* what two minutes would buy without it */
      const insideCap = capped - 5;
      assert.ok(insideCap < uncapped, 'the capped allowance is the smaller one, or this block proves nothing');
      const a = await p.ping({ x: insideCap, z: 0 });
      assert.notEqual(a.body.positionAccepted, false, '5. after two minutes of silence a step inside the capped allowance is accepted (step=' + insideCap.toFixed(1) + ')');
      await sql("UPDATE players SET last_ts = now() - interval '30 seconds' WHERE id=$1", [p.id]);
      const lastX = Number((await p.row()).last_x);
      /* #1424zf THE STEP HAS TO BE BIGGER THAN THE ALLOWANCE IT IS MEANT TO EXCEED. This ping was 500 units after thirty seconds,
         and thirty seconds of allowance is 24*30+12 = 732 units, so the server was right to accept it and the assertion was wrong.
         The step is now the allowance plus the slack plus a margin, from the point the last accepted ping stored: 792 against 732. */
      const b = await p.ping({ x: lastX + DEFAULT_MAX_SPEED * 30 + 12 + 60, z: 0 });
      assert.equal(b.body.positionAccepted, false, '5. after thirty seconds a step past the allowance is refused - the cap is a cap, not a bypass');
      /* #1424zf THE CAP, WITH NO WAITING. Two minutes of silence buys 24*60+12 = 1452 units, not 24*120+12 = 2892: a 2000-unit step
         is refused while the cap holds and accepted the moment LEAST is dropped from the statement. The clock is set in the row, so
         this is deterministic and cannot flake. */
      await sql("UPDATE players SET last_x = 0, last_z = 0, last_ts = now() - interval '120 seconds' WHERE id=$1", [p.id]);
      const overCap = Math.round((capped + uncapped) / 2); /* inside what two uncapped minutes would buy, outside what the cap allows */
      assert.ok(overCap > capped && overCap < uncapped, 'the step straddles the cap, which is the only way this case tests it');
      const c = await p.ping({ x: overCap, z: 0 });
      assert.equal(c.body.positionAccepted, false, '5. two minutes of silence does not buy ' + overCap + ' units: the allowance stops growing at sixty seconds'); }

    /* 6. A DIFFERENT CITY TWO SECONDS AFTER THE LAST ACCEPTED POINT IS REFUSED (#1507).
       These two blocks used to assert the opposite, and they were the tests that would have kept the teleport alive: a ping naming
       another city was accepted at any distance AND reset the movement anchor with it, so one request from Kerala to Tokyo's origin
       defeated the whole gate. The route refuses before it reaches here, and the SQL no longer has the branch that accepted it - so
       what is driven now is the refusal, including that the stored point and city do not move. */
    { const p = await fresh(); await p.ping({ x: 0, z: 0 }); await sleep(2000);
      const before = await p.row();
      const r = await p.ping({ x: 5, z: 5, city: 'mumbai' });
      assert.equal(r.body.positionAccepted, false, '6. a ping naming another city is refused');
      assert.equal(r.body.at && r.body.at.city, before.last_city, '6. and the refusal names the city the server believes');
      const row = await p.row();
      assert.equal(row.last_city, before.last_city, '6. the stored city did not move'); }

    /* 7. AND THE ANCHOR DOES NOT RESET: the refused point is not where the next step is measured from */
    { const p = await fresh(); await p.ping({ x: 0, z: 0 }); await sleep(1200);
      const before = await p.row();
      const r = await p.ping({ x: 90, z: -60, city: 'delhi' });
      assert.equal(r.body.positionAccepted, false, '7. a city change over a distance is refused, not accepted as a teleport');
      const row = await p.row();
      assert.equal(Number(row.last_x), Number(before.last_x), '7. the stored x is still the last accepted point, so the anchor did not reset');
      assert.equal(Number(row.last_z), Number(before.last_z), '7. nor z');
      assert.equal(row.last_city, before.last_city, '7. nor the city'); }

    /* 8. the vehicle class reaches the statement: 30 units in a second refused for a bicycle, accepted for a supercar */
    { const p = await fresh(); await p.ping({ x: 0, z: 0 }); await sleep(1000);
      const b = await p.ping({ x: 30, z: 0, veh: 'bicycle' });
      assert.equal(b.body.positionAccepted, false, '8. 30 units in 1 s is not a bicycle');
      const q = await fresh(); await q.ping({ x: 0, z: 0 }); await sleep(1000);
      const s = await q.ping({ x: 30, z: 0, veh: 'supercar' });
      assert.notEqual(s.body.positionAccepted, false, '8. the same step is a supercar'); }

    /* 9. a clock that went backwards clamps dt to zero, so only the slack is allowed */
    { const p = await fresh(); await p.ping({ x: 0, z: 0 });
      await sql("UPDATE players SET last_ts = now() + interval '30 seconds' WHERE id=$1", [p.id]);
      const a = await p.ping({ x: 5, z: 0 });
      assert.notEqual(a.body.positionAccepted, false, '9. five units is inside the slack even with no time passed');
      await sql("UPDATE players SET last_ts = now() + interval '30 seconds' WHERE id=$1", [p.id]);
      const b = await p.ping({ x: 50, z: 0 });
      assert.equal(b.body.positionAccepted, false, '9. fifty is not');
      /* #1424zf THE BOUNDARY, WITH NO WAITING. A last_ts in the future clamps the elapsed time to zero, so the allowance is exactly
         the slack - 12 units, whatever the wall clock does between the UPDATE and the request. Exactly 12 is accepted (that is the
         `<=` in the statement: 12 <= 12) and 12.5 is not. Waiting for a boundary can only ever approach it; this one lands on it. */
      await sql("UPDATE players SET last_x = 0, last_z = 0, last_ts = now() + interval '30 seconds' WHERE id=$1", [p.id]);
      const c = await p.ping({ x: 12, z: 0 });
      assert.notEqual(c.body.positionAccepted, false, '9. exactly the slack is inside the bound: distance 12, allowance 12, so 12 <= 12');
      await sql("UPDATE players SET last_x = 0, last_z = 0, last_ts = now() + interval '30 seconds' WHERE id=$1", [p.id]);
      const d = await p.ping({ x: 12.5, z: 0 });
      assert.equal(d.body.positionAccepted, false, '9. half a unit past the slack is not'); }

    /* 10 and 11. two connections: the same point twice, then a legal step against a teleport */
    { const p = await fresh(); await p.ping({ x: 0, z: 0 }); await sleep(2000);
      const [a, b] = await Promise.all([p.ping({ x: 1, z: 0 }), p.ping({ x: 1, z: 0 })]);
      assert.notEqual(a.body.positionAccepted, false, '10. one of two identical concurrent steps is accepted');
      assert.notEqual(b.body.positionAccepted, false, '10. and so is the other - the same point twice is inside the slack');
      const q = await fresh(); await q.ping({ x: 0, z: 0 }); await sleep(2000);
      const [c, d] = await Promise.all([q.ping({ x: 4, z: 0 }), q.ping({ x: 400, z: 0 })]);
      const refused = [c, d].filter(r => r.body.positionAccepted === false).length;
      assert.equal(refused, 1, '11. exactly one of a legal step and a teleport is refused');
      const row = await q.row();
      assert.ok(Math.abs(Number(row.last_x)) < 10, '11. and a refusal never overwrites an acceptance'); }

    /* 12. a refused step writes nothing, for the distance reason */
    { const p = await fresh(); await p.ping({ x: 0, z: 0 }); const before = await p.row(); await sleep(800);
      await p.ping({ x: 900, z: 900 });
      assert.equal(moved(before, await p.row()), false, '12. the row is untouched after a refusal'); }

    /* 13. coordinates that are not numbers: the route never reaches the store, and nothing moves */
    { const p = await fresh(); await p.ping({ x: 0, z: 0 }); const before = await p.row();
      const r = await p.ping({ x: 'abc', z: null });
      assert.equal(r.status, 200, '13. the ping answers rather than failing');
      assert.equal(moved(before, await p.row()), false, '13. and the stored point does not move'); }

    /* 14. a player that does not exist: the route refuses before the store, and creates nothing */
    { const p = await fresh(); const id = p.id; await sql('DELETE FROM players WHERE id=$1', [id]);
      const r = await fetch(base + '/api/players/' + id + '/ping', { method: 'POST', headers: { ...headers, authorization: 'Bearer nope' }, body: JSON.stringify({ x: 1, z: 1, city: 'elysiumhub' }) });
      assert.ok(r.status === 401 || r.status === 404, '14. a missing player is refused by the route, got ' + r.status);
      const after = await sql('SELECT count(*)::int AS n FROM players WHERE id=$1', [id]);
      assert.equal(after.rows[0].n, 0, '14. and nothing is created'); }

    /* 15. a success returns the point it stored */
    { const p = await fresh(); const r = await p.ping({ x: 2, z: -16 });
      const row = await p.row();
      assert.equal(Number(row.last_x), 2); assert.equal(Number(row.last_z), -16);
      if (r.body.at) assert.equal(Number(r.body.at.x), Number(row.last_x), '15. when a reply carries at, it is the stored point'); }

    /* 16. the migration is idempotent: a second boot against the same database does not throw */
    /* #1424zf TWO DEFECTS IN THIS BLOCK, BOTH FOUND BY THE STREAMED STEP. (a) The column count asked for `last\_%`, which is every
       column starting with `last_`: last_seen, last_day and last_open as well as the four movement columns, so the answer was 7 and
       the assertion was wrong about what it was counting. (b) The second server was killed after the assertions, so the moment one
       of them threw, a live child process kept the event loop open and node never exited - the step then sat there until the
       per-file clock killed it at four minutes and the whole job looked hung. A failing test that cannot exit is a check that
       reports silence, which is the same shape as every other finding today. The kill is in a finally now. */
    { const second = await boot(port + 1, rigKey);
      try {
        const r = await fetch(second.base + '/api/health'); assert.ok(r.ok, '16. a second boot against the same database is healthy');
        const cols = await sql("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name='players' AND column_name IN ('last_x','last_z','last_ts','last_city')");
        assert.equal(cols.rows[0].n, 4, '16. and the four movement columns exist');
        const dup = await sql("SELECT count(*)::int AS n FROM (SELECT column_name FROM information_schema.columns WHERE table_name='players' GROUP BY 1 HAVING count(*) > 1) d");
        assert.equal(dup.rows[0].n, 0, '16. and a second boot did not add a column twice');
      } finally { second.srv.kill('SIGKILL'); } }
  } finally {
    await db.end().catch(() => {});
    srv.kill('SIGKILL');
  }
});
