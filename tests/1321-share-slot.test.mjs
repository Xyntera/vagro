/* #1321 the share invite had never rendered. Measured on the live build at 320 in the state it exists for (stamped in
   Mumbai, five items collected, the traveler step given up at 45 s): the chip's text was set to
   "Gateway of India ★ · Share this card" and was not on screen, because the daily line was up with "Say hello in chat 0/1"
   and style.css:1576 hides #landmark-hint-text whenever #daily-line is not [hidden], while syncDailyLine always carries an
   unfinished goal (#256). The words were right and nobody could read them.
   The property this pins: the share line owns the slot for six seconds, once per city per session, and only in that lull -
   never while a mission step, a panel, a card or the walk hint is asking for it. This test fails on 1320: there is no
   shareSlotLive and no armShareSlot. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the two helpers, evaluated as functions rather than matched as text */
const cut = (name) => {
  const at = app.indexOf('function ' + name + '(');
  assert.ok(at > 0, name + ' exists');
  return app.slice(at, app.indexOf('\n}', at) + 2);
};
const liveOf = (state) => new Function('state', cut('shareSlotLive') + '\nreturn shareSlotLive;')(state);
const armOf = (state, opts = {}) => new Function('state', 'missionStep', 'moveHintEl', 'document', cut('armShareSlot') + '\nreturn armShareSlot;')(
  state,
  opts.missionStep || (() => null),
  opts.moveHintEl || (() => ({ hidden: true })),
  opts.document || { body: { classList: { contains: () => false } } });

/* shareSlotLive: this city, and only until its clock runs out */
assert.equal(liveOf({ city: 'mumbai' })(), false, 'no slot, no takeover');
assert.equal(liveOf({ city: 'mumbai', _shareSlot: { city: 'mumbai', until: Date.now() + 3000 } })(), true, 'a live slot in this city takes the slot');
assert.equal(liveOf({ city: 'mumbai', _shareSlot: { city: 'london', until: Date.now() + 3000 } })(), false, 'a slot armed in another city does not follow the player');
assert.equal(liveOf({ city: 'mumbai', _shareSlot: { city: 'mumbai', until: Date.now() - 1 } })(), false, 'an expired slot hands the slot back');
assert.equal(liveOf({ city: 'mumbai', _shareSlot: null })(), false, 'and a cleared slot reads as none');

/* armShareSlot: the lull arms it once, for six seconds, in this city */
{
  const st = { city: 'mumbai', _passport: { mumbai: 1 } };
  const before = Date.now();
  armOf(st)();
  assert.ok(st._shareSlot, 'the lull arms the slot');
  assert.equal(st._shareSlot.city, 'mumbai');
  const span = st._shareSlot.until - before;
  assert.ok(span >= 5900 && span <= 6200, 'six seconds, not a scheduler: got ' + span + ' ms');
  const first = st._shareSlot.until;
  armOf(st)();
  assert.equal(st._shareSlot.until, first, 'a second pass in the same city does not re-arm it');
  st.city = 'london'; st._passport.london = 1;
  armOf(st)();
  assert.equal(st._shareSlot.city, 'london', 'another city gets its own six seconds');
}

/* and it never takes the slot from something that is asking */
for (const [label, opts] of [
  ['a mission step', { missionStep: () => 'collect' }],
  ['a visible walk hint', { moveHintEl: () => ({ hidden: false }) }],
  ['an open panel', { document: { body: { classList: { contains: () => false } } } }],
  ['a card on screen', { document: { body: { classList: { contains: (c) => c === 'lk-card-up' } } } }],
]) {
  const st = { city: 'mumbai', _passport: { mumbai: 1 }, panel: label === 'an open panel' ? 'chat' : 'none' };
  armOf(st, opts)();
  assert.ok(!st._shareSlot, label + ' keeps the slot: nothing armed');
}

/* the wiring: syncDailyLine both stands down while the slot is live and arms it on the same pass */
assert.ok(/function syncDailyLine\(\) \{[\s\S]{0,400}?if \(shareSlotLive\(\)\) \{ el\.hidden = true; return; \}[\s\S]{0,220}?armShareSlot\(\)/.test(app),
  'syncDailyLine stands down while the share slot is live, and arms it on the same pass');
assert.ok(app.includes("else { lh.hidden = false; lh.classList.add('is-share'); setChip(landmarkPlaceName("),
  'the share branch is unchanged: the words are still written in one place');
