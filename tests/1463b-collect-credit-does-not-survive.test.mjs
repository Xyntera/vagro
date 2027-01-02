/* #1463b a refused collect's optimistic credit does not survive a resync that cannot run.

   The collect adds the pickup's points to the score before the POST, and the only thing that takes them back is the resync in
   the catch. Measured on the rig with the collect answered 429 and every player read failed at the transport: one refusal, one
   optimistic +10, and ten seconds after the network came back the counter still read 25 against the server's 15 - while the
   recovery panel said "your saved points are kept". The 429 branch never sets apiDown, so the ping-ack recovery that reverses
   the offline case never runs on that path: nothing would ever have corrected it.

   The property: when the resync after a refusal cannot run, exactly what this collect credited is taken back, and only that -
   no guess at the server's total, and never over a number a newer collect has already applied from the server.

   Structural, like tests/1382: onCollect is bound to the DOM, the camera and the world, so the honest unit is the shape of its
   branches, brace-matched with bodyOf. It fails on 3686b357, where the credit is recorded nowhere and nothing takes it back. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const body = bodyOf(app, 'async function onCollect(');

/* 1. THE CREDIT IS RECORDED where it is made, with the sequence it belongs to. */
const creditAt = body.indexOf('state._collectCredit = { seq: collectSeq, points: p.type.points }');
assert.ok(creditAt > 0, 'the optimistic credit is recorded with its collect sequence');
assert.ok(creditAt > body.indexOf('setPoints(state.points + p.type.points)'), 'recorded at the credit, not before it');
assert.ok(creditAt < body.indexOf('p.slot === null && !!state.account') || creditAt < body.indexOf('await api('), 'recorded before the request that can refuse it');

/* 2. THE CORRECTION IS AFTER THE RESYNC, and it is the resync's own result that decides. */
const okAt = body.indexOf('const okSync = await resyncPoints();');
assert.ok(okAt > 0, 'the resync result is kept, not discarded');
const fixAt = body.indexOf('state._collectCredit;', okAt);
assert.ok(fixAt > okAt, 'the correction runs after that resync');
const fix = body.slice(fixAt);
assert.match(fix, /if \(!okSync && account === state\.account && c && c\.seq === collectSeq/, 'only when the read really failed, for this account, for this collect');
/* #1700 THE MUTATION THIS PIN MISSED: clearing `state._collectCredit` before the correction block leaves every quoted line in place and
   nothing to take back. The property is that the first time this code touches the credit, it reads it. */
{
  const rec = body.indexOf('state._collectCredit = {');
  const read = body.indexOf('const c = state._collectCredit');
  assert.ok(rec > 0 && read > rec, 'the credit is recorded before the correction reads it');
  assert.ok(!/state\._collectCredit\s*=\s*null/.test(body.slice(rec, read)),
    'and nothing clears it between the credit and the correction: the correction has something to take back');
}
assert.match(fix, /setPoints\(Math\.max\(0, state\.points - c\.points\)\)/, 'it takes back exactly what this collect credited, and cannot go below zero');
assert.match(fix, /!\(collectSeq < \(state\._collectApplied \|\| 0\)\)/, 'and never over a number a newer collect has applied from the server');
assert.ok(fix.indexOf('!okSync') < fix.indexOf('setPoints('), 'the guard is what reaches the subtraction');

/* 3. THE OFFLINE BRANCH IS NOT SWEPT IN: it sets apiDown, and the ping ack reverses that credit by re-reading the server. */
const offlineAt = body.indexOf('state.apiDown = true;');
assert.ok(offlineAt > 0, 'the offline branch still marks the session');
assert.ok(offlineAt < okAt, 'and it is a different branch from the correction');

/* 4. NO CLOCK. The correction is a fact about the read, not a timer. */
assert.ok(!/setTimeout\([^)]*_collectCredit/.test(body), 'nothing schedules the correction on a timer');

console.log('1463b collect credit: a refused credit is taken back when the resync cannot run, and only that credit');
