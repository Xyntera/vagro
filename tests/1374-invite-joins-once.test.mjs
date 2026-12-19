/* #1374 a join link places you once, not on every reload.

   ?join=<id> stays in the URL, and the old guard was a bare in-memory boolean, so a page load after a successful join ran
   the join again and pulled the player back to their friend's live position. A player who joined, walked away and had a
   mobile tab reloaded lost the walk; and because the link reports the friend's position now, it doubled as a way to cross a
   city without travelling.

   The guard is per inviter and survives a reload: the in-memory copy is the fast path within a load, sessionStorage is the
   copy a reload reads, and the mark is written only when the player was actually placed.

   This test runs the real inviteJoin, extracted by brace matching, against stubs - so it measures what the function does
   rather than matching its text. It fails on #1373, where a fresh load with the same link places the player again. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const code = app.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

const braceAt = (from) => {
  const open = code.indexOf('{', from);
  let depth = 0, i = open;
  for (; i < code.length; i++) {
    if (code[i] === '{') depth++;
    else if (code[i] === '}') { depth--; if (!depth) break; }
  }
  return [open, i];
};

/* the declaration of the in-memory flag is part of what is being tested, so it comes with the function */
const from = code.indexOf('let _inviteDone');
const at = code.indexOf('async function inviteJoin(', from);
assert.ok(from > 0 && at > from, 'inviteJoin and its flag exist');
const [, close] = braceAt(at);
const src = code.slice(from, close + 1);

const store = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m };
};

/* one page load: fresh memory, the storage the browser kept */
const load = (search, session, opts = {}) => {
  const placed = [];
  const toasts = [];
  const state = { account: { playerId: 'p_self000000' } };
  const fn = new Function('location', 'sessionStorage', 'boundedRead', 'inviteTeleport', 'pushToast', 'state',
    src + '\nreturn inviteJoin;');
  const join = fn({ search }, session,
    async () => (opts.near === null ? null : { city: 'mumbai', x: 5, z: 7 }),
    async (r) => { if (opts.teleport === false) return false; placed.push(r); return true; },
    (t) => toasts.push(t),
    state);
  return { join, placed, toasts };
};

const LINK = '?join=p_friend000001';
const OTHER = '?join=p_other000002';

/* 1. the first load places the player */
const s1 = store();
const a = load(LINK, s1);
await a.join();
assert.equal(a.placed.length, 1, 'the first visit places the player beside their friend');
assert.equal(a.toasts.length, 1, 'and says so once');

/* 2. a second call in the same load does nothing */
await a.join();
assert.equal(a.placed.length, 1, 'a second call in the same load does not place them again');

/* 3. the reload: fresh memory, the same storage - this is the bug */
const b = load(LINK, s1);
await b.join();
assert.equal(b.placed.length, 0, 'a reload of the same link does not pull the player back');
assert.equal(b.toasts.length, 0, 'and does not say it joined again');
assert.equal(s1.getItem('vagro_joined_p_friend000001'), '1', 'because the first load recorded the join where a reload can read it');

/* 4. a different friend's link still works in the same tab */
const c = load(OTHER, s1);
await c.join();
assert.equal(c.placed.length, 1, 'a new invite from a different friend still places the player');

/* 5. a join that did not happen is not remembered: nothing placed, nothing marked */
const s2 = store();
const d = load('?join=p_friend000003', s2, { teleport: false });
await d.join();
assert.equal(d.placed.length, 0, 'the stub refused the placement');
assert.equal(s2.getItem('vagro_joined_p_friend000003'), null, 'a failed join is not marked as done');
await d.join();
assert.equal(d.placed.length, 0, 'and a retry that fails again is still not marked');

/* 6. a link with nothing to place is not marked either */
const s3 = store();
const e = load('?join=p_friend000004', s3, { near: null });
await e.join();
assert.equal(s3.getItem('vagro_joined_p_friend000004'), null, 'a link that resolved to nothing is not marked as done');

/* 7. blocked storage fails toward the old behaviour for the reload, but the in-memory copy still holds the load */
const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => {} };
const f = load(LINK, blocked);
await f.join();
assert.equal(f.placed.length, 1, 'with storage blocked the first join still happens');
await f.join();
assert.equal(f.placed.length, 1, 'and the in-memory copy still stops a second one in the same load');

console.log('1374 invite joins once: reload, second click, new friend, failed join, blocked storage');
