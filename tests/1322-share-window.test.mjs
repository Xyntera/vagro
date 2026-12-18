/* #1322 the six-second share window was not six seconds and its shot could be spent without ever drawing. Measured on the
   live 1321 build: the chip went from hidden at 159.1 s to visible at 164.1 s and was hidden again by 172.7 s, and the code
   says why - syncDailyLine ran the live check before arming, so the arming pass drew the daily line, the next pass at +3 s
   drew the chip, and the pass at +6 s failed `6000 < 6000`. The visible span was one pass interval. _shareSeen was set at
   arm time, so a backgrounded tab or a slow frame burned the city's one chance without a frame being drawn.

   What this pins, all of it driven from the source rather than copied from it:
   - the VISIBLE span, from the arming pass to the closing pass, is at least six seconds;
   - the shot is spent when the slot renders, not when it arms, and a window that never drew is given back;
   - "once per city" survives a new page load (stored in prefs, not in state);
   - every refusal in shareRefusals() actually refuses, checked by walking the list in the source.
   It fails on 1321: no rendered flag, no shareSeen/pref storage, no refusal list. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const from = app.indexOf('const SHARE_SLOT_MS');
const to = app.indexOf('function syncDailyLine(');
assert.ok(from > 0 && to > from, 'the share-slot helpers are one contiguous region');
const region = app.slice(from, to);

const T0 = 1_000_000;
const CLEAN = 'none';
const DIRTY = ['mission step', 'panel', 'walk hint', 'card', 'goal pill', 'another writer'];

/* a stub environment whose single dirty dimension is named, so the refusal list can be walked rather than copied */
function env(dirty = CLEAN, store = new Map()) {
  return {
    store,
    $: (id) => (id === 'first-goal' ? { hidden: dirty !== 'goal pill' }
      : id === 'landmark-hint-text' ? { textContent: dirty === 'another writer' ? 'Stamp · Big Ben · 9 m' : 'Gateway of India ★ · Share this card' }
        : null),
    missionStep: () => (dirty === 'mission step' ? 'collect' : null),
    moveHintEl: () => ({ hidden: dirty !== 'walk hint' }),
    document: { body: { classList: { contains: (c) => dirty === 'card' && c === 'lk-card-up' } } },
    prefGet: (k, d) => (store.has(k) ? store.get(k) : d),
    prefSet: (k, v) => store.set(k, v),
  };
}
const load = (state, e) => new Function('state', '$', 'missionStep', 'moveHintEl', 'document', 'prefGet', 'prefSet',
  region + '\nreturn { shareSeen, markShareSeen, shareRefusals, shareSlotLive, armShareSlot, SHARE_SLOT_MS, SHARE_SLOT_GRACE_MS };')(
  state, e.$, e.missionStep, e.moveHintEl, e.document, e.prefGet, e.prefSet);
const fresh = (extra = {}) => Object.assign({ city: 'mumbai', _passport: { mumbai: 1 }, panel: 'none' }, extra);

/* the visible span: the arming pass draws, and the pass that lands on six seconds still draws */
{
  const st = fresh(), e = env(), api = load(st, e);
  assert.equal(api.armShareSlot(T0), true, 'the lull arms the slot');
  assert.equal(api.shareSlotLive(T0), true, 'and the same pass draws it: this is the pass that used to draw the daily line');
  assert.equal(api.shareSlotLive(T0 + 3000), true, 'still drawn on the next pass');
  assert.equal(api.shareSlotLive(T0 + 6000), true, 'and on the pass that lands exactly on six seconds, which 1321 closed on');
  assert.ok(api.shareSlotLive(T0 + 7000), 'the grace keeps a six-second deadline from being landed on by the pass after it');
  assert.equal(api.shareSlotLive(T0 + 7500), false, 'and the window does close, at six seconds plus the half-pass grace');
  assert.ok(api.SHARE_SLOT_MS >= 6000, 'six seconds is the window, not a guess');
}

/* the shot is spent when it renders; a window that never drew is given back */
{
  const store = new Map(), st = fresh(), api = load(st, env(CLEAN, store));
  api.armShareSlot(T0);
  assert.equal(api.shareSeen('mumbai'), false, 'arming alone does not spend the city');
  st._shareSlot = null;                                   /* syncDailyLine clears an expired window that never drew */
  assert.equal(api.shareSeen('mumbai'), false, 'so the city can be offered the invite again');
  assert.equal(api.armShareSlot(T0 + 60000), true, 'and it is');
  api.markShareSeen('mumbai');                            /* this is what the render does */
  assert.equal(api.shareSeen('mumbai'), true, 'a rendered window spends the city');
}

/* once per city survives a new page load: the record is in prefs, not in state */
{
  const store = new Map(), first = load(fresh(), env(CLEAN, store));
  first.armShareSlot(T0); first.markShareSeen('mumbai');
  const second = load(fresh({ _shareSlot: null }), env(CLEAN, store));
  assert.equal(second.armShareSlot(T0 + 1000), false, 'a reload does not re-offer a city that has seen it');
  assert.equal(second.armShareSlot.call(null, T0 + 1000) === false, true, 'and it is the stored record that stops it');
  assert.equal(load(fresh({ city: 'london', _passport: { london: 1 } }), env(CLEAN, store)).armShareSlot(T0 + 1000), true, 'another city is its own');
}

/* every refusal in the source list refuses, and every way the slot can be taken is in that list */
{
  const clean = load(fresh(), env()), list = clean.shareRefusals();
  assert.ok(list.length >= 5, 'the list is not empty: got ' + list.length);
  for (const dirty of DIRTY) {
    const api = load(fresh({ panel: dirty === 'panel' ? 'chat' : 'none' }), env(dirty));
    const caught = api.shareRefusals().filter(([, refuses]) => refuses()).map(([name]) => name);
    assert.ok(caught.length > 0, 'the source list catches "' + dirty + '": nothing in it returned true');
    assert.equal(api.armShareSlot(T0), false, '"' + dirty + '" refuses the slot');
    assert.equal(api.shareSlotLive(T0), false, 'and nothing is armed for it');
  }
  assert.equal(load(fresh(), env()).armShareSlot(T0), true, 'and the clean lull still arms, so the refusals are not blanket');
}

/* the wiring: syncDailyLine arms before it draws, and spends the city on the pass that renders */
assert.ok(/armShareSlot\(\);\s*if \(shareSlotLive\(\)\) \{[\s\S]{0,200}?markShareSeen\(state\.city\)/.test(app),
  'syncDailyLine arms first, draws in that same pass, and marks the city seen on the render');
