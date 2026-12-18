/* #1323 three things in 1322 reached a player: the window was nine seconds rather than six, the stored flag failed open, and
   the anchor between the writer and the refusal was pinned nowhere.

   1. THE SPAN IS MEASURED ON THE CADENCE, NOT ON THE DEADLINE. The window closes on a pass, so a deadline of arm + 7500 let
      the passes at 0, 3000 and 6000 draw and handed the slot back only at 9000. This pins the passes: draw at 0, draw at
      3000, closed at 6000 - six seconds - and it pins the deadline to the pass interval so the arithmetic cannot drift again.
      "At least six" is the assertion that let nine seconds through; the span is now checked on both edges.
   2. THE STORED FLAG CANNOT FAIL OPEN. prefSet swallows a failed write (private mode, quota, storage off). With only the pref,
      shareSeen stayed false and every pass re-armed: the daily line hidden almost continuously. The memory list is the
      fallback, and this test runs it with a store that refuses every write.
   3. THE ANCHOR IS PINNED IN BOTH DIRECTIONS. The refusal reads /Share this card\s*$/ against the chip and the writer emits
      that line; if either wording moves, the mechanic dies silently and the suite stays green. This asserts the writer's own
      literal satisfies the reader's pattern.

   It fails on the 1322 tree: no SHARE_SLOT_UNTIL_MS, no memory fallback, no anchor pin. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const from = app.indexOf('const SHARE_SLOT_MS');
const to = app.indexOf('function syncDailyLine(');
assert.ok(from > 0 && to > from, 'the share-slot helpers are one contiguous region');
const region = app.slice(from, to);

const CLEAN = 'none';
const DIRTY = ['mission step', 'panel', 'walk hint', 'card', 'goal pill', 'another writer'];

/* a store that refuses every write, the way Safari private mode does */
const deadStore = () => ({ get: () => { throw new Error('storage disabled'); }, set: () => { throw new Error('storage disabled'); } });
function env(dirty = CLEAN, store = null) {
  return {
    $: (id) => (id === 'first-goal' ? { hidden: dirty !== 'goal pill' }
      : id === 'landmark-hint-text' ? { textContent: dirty === 'another writer' ? 'Stamp · Big Ben · 9 m' : 'Gateway of India ★ · Share this card' }
        : null),
    missionStep: () => (dirty === 'mission step' ? 'collect' : null),
    moveHintEl: () => ({ hidden: dirty !== 'walk hint' }),
    document: { body: { classList: { contains: (c) => dirty === 'card' && c === 'lk-card-up' } } },
    prefGet: store ? (k, d) => { try { return store.get(k); } catch (e) { return d; } } : (k, d) => d,
    prefSet: store ? (k, v) => { store.set(k, v); } : () => {},
  };
}
const load = (state, e) => new Function('state', '$', 'missionStep', 'moveHintEl', 'document', 'prefGet', 'prefSet',
  region + '\nreturn { shareSeen, markShareSeen, shareRefusals, shareSlotLive, armShareSlot, SHARE_SLOT_MS, SHARE_PASS_MS, SHARE_SLOT_UNTIL_MS };')(
  state, e.$, e.missionStep, e.moveHintEl, e.document, e.prefGet, e.prefSet);
const fresh = (extra = {}) => Object.assign({ city: 'mumbai', _passport: { mumbai: 1 }, panel: 'none' }, extra);

/* 1. the span, on the cadence: draw at 0, draw at 3000, closed at 6000 */
{
  const st = fresh(), api = load(st, env());
  assert.equal(api.armShareSlot(0), true, 'the lull arms the slot on a clock that starts at zero');
  assert.equal(api.shareSlotLive(0), true, 'and the arming pass draws it');
  assert.equal(api.shareSlotLive(api.SHARE_PASS_MS), true, 'the pass at one interval still draws');
  assert.equal(api.shareSlotLive(2 * api.SHARE_PASS_MS), false, 'the pass at two intervals closes it: six seconds, not nine');
  assert.equal(api.SHARE_SLOT_MS, 6000, 'the window is the six seconds we promised');
  assert.equal(api.SHARE_SLOT_UNTIL_MS, api.SHARE_SLOT_MS - api.SHARE_PASS_MS / 2, 'and the deadline sits half a pass short of it, so a pass cannot land on the edge');
  assert.ok(api.SHARE_SLOT_UNTIL_MS > api.SHARE_PASS_MS, 'the second pass still draws');
  assert.ok(api.SHARE_SLOT_UNTIL_MS < 2 * api.SHARE_PASS_MS, 'and the third closes it');
}

/* 2. a store that refuses every write still stops the repeat inside the session */
{
  const store = deadStore(), st = fresh(), api = load(st, env(CLEAN, store));
  assert.equal(api.armShareSlot(0), true, 'the slot arms even with no storage');
  api.markShareSeen('mumbai');
  assert.equal(api.shareSeen('mumbai'), true, 'and the city is remembered in memory when the write fails');
  st._shareSlot = null;
  assert.equal(api.armShareSlot(100000), false, 'so it cannot re-arm on a later pass: the flag does not fail open');
}

/* and a write that works survives the page load */
{
  const store = new Map([['shareSeen', JSON.stringify([])]]);
  const first = load(fresh(), env(CLEAN, { get: (k) => store.get(k) ?? '[]', set: (k, v) => store.set(k, v) }));
  first.markShareSeen('mumbai');
  const second = load(fresh(), env(CLEAN, { get: (k) => store.get(k) ?? '[]', set: (k, v) => store.set(k, v) }));
  assert.equal(second.shareSeen('mumbai'), true, 'a stored city is still spent after a reload');
  assert.equal(second.armShareSlot(0), false, 'and the reload does not re-offer it');
  assert.equal(load(fresh({ city: 'london', _passport: { london: 1 } }), env()).armShareSlot(0), true, 'another city is its own');
}

/* 3. the anchor: the writer's own line satisfies the reader's pattern */
{
  const writer = app.match(/\+ ' ★ · Share this card', true\)/);
  assert.ok(writer, 'the chip still writes the share line');
  const line = 'Gateway of India' + writer[0].replace(/^\+ '/, '').replace(/', true\)$/, '');
  assert.ok(/Share this card\s*$/.test(line), 'and the refusal that asks whether the chip holds the share line still recognises it: ' + line);
  const refusal = app.match(/\/Share this card\\s\*\$\//);
  assert.ok(refusal, 'the reader is still anchored on that suffix');
}

/* the refusals still all refuse, walked from the source */
{
  const list = load(fresh(), env()).shareRefusals();
  assert.ok(list.length >= 5, 'the refusal list is not empty: got ' + list.length);
  for (const dirty of DIRTY) {
    const api = load(fresh({ panel: dirty === 'panel' ? 'chat' : 'none' }), env(dirty));
    const caught = api.shareRefusals().filter(([, refuses]) => refuses()).map(([name]) => name);
    assert.ok(caught.length > 0, 'the source list catches "' + dirty + '"');
    assert.equal(api.armShareSlot(0), false, '"' + dirty + '" refuses the slot');
  }
  assert.equal(load(fresh(), env()).armShareSlot(0), true, 'and the clean lull still arms');
}

/* the wiring: arm first, draw in that pass, spend the city on the render, give back a window that never drew */
assert.ok(/armShareSlot\(\);\s*if \(shareSlotLive\(\)\) \{[\s\S]{0,200}?markShareSeen\(state\.city\)/.test(app),
  'syncDailyLine arms first, draws in that same pass, and marks the city seen on the render');
assert.ok(/if \(state\._shareSlot && !state\._shareSlot\.rendered\) state\._shareSlot = null;/.test(app),
  'a window that never drew is given back');
