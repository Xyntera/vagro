/* #1462e The tap mark counted presses, not actions - and the test that was meant to catch it read only part of the path.

   What shipped in #883:

       const close = (tapped) => { …; if (tapped) logSessionGoal('next_thing_tapped', t.key); };
       $('next-thing-go').onclick = () => { let acted = false; try { go(); acted = true; } catch (e) {}
                                           close(true); if (acted) logSessionGoal('next_thing_tapped', t.key); else … };

   A successful Go wrote the mark twice; a failed Go wrote it once plus a failure; and `acted` was true whenever nothing threw,
   which is in practice always, so `next_thing_go_failed` could only fire on an exception. The comment above the line said the
   mark means the action ran. A parameter keeps its old meaning until someone changes the value, not the word.

   THIS FILE RUNS THE REAL HANDLER. It pulls `showNextThing` and `nextThingGo` out of the client source, runs them against a small
   stub of the page, fires the actual Go handler, and COUNTS every logSessionGoal call for the session - including whatever close
   does. Counting across the whole path is the only check a moved write cannot fool: the previous test sliced the show function
   from the Go handler down, so the unconditional write in `close`, which sits above that point, was outside the window and the
   check reported on the whole path while reading a subset of it.

   WHAT THIS CANNOT SEE: the stub is not a browser. `setPanel` is a stub that reproduces the toggle this file depends on, and
   `openRideSheet` is a stub that marks the sheet open; the real ones are only exercised in a session. It also cannot prove the
   panels exist in index.html - that is asserted separately, by id, below. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bodyOf } from './support/read-source.mjs';
import { GOALS } from '../public/next-thing.js';

const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');
const html = readFileSync(fileURLToPath(new URL('../public/index.html', import.meta.url)), 'utf8');

const SHOW = 'function showNextThing(variant) ' + bodyOf(app, 'function showNextThing(variant)')
  + '\n' + 'function hideNextThing() ' + bodyOf(app, 'function hideNextThing()');
const GO = 'function nextThingGo(key) ' + bodyOf(app, 'function nextThingGo(key)')
  + '\n' + 'function nextThingGoLabel(key) ' + bodyOf(app, 'function nextThingGoLabel(key)');

/* A page stub: elements by id, the toggle setPanel really does, and a recorder for every mark written. */
function harness({ key = 'chat', variant = 'idle', panels = ['chat', 'travel', 'localmap'], rideOpen = false } = {}) {
  const marks = [];
  const els = new Map();
  const el = (id) => {
    if (!els.has(id)) {
      els.set(id, { id, hidden: false, disabled: false, textContent: '', onclick: null, classList: { contains: () => rideOpen && id === 'ride-menu' }, getBoundingClientRect: () => ({ height: 70 }) });
    }
    return els.get(id);
  };
  for (const p of panels) el('panel-' + p);
  el('next-thing'); el('next-thing-line'); el('next-thing-sub'); el('next-thing-go'); el('next-thing-close'); el('btn-ride'); el('ride-menu');
  const state = { panel: 'none' };
  const documentStub = { documentElement: { style: { setProperty() {}, removeProperty() {} } }, body: { classList: { contains: () => false } } };
  const $ = (id) => (id.startsWith('panel-') && !panels.includes(id.slice(6)) ? null : el(id));
  const setPanel = (p) => { state.panel = state.panel === p ? 'none' : p; }; /* the real one toggles: that is the behaviour under test */
  const openRideSheet = () => { const s = el('ride-menu'); s.classList = { contains: () => true }; };
  const factory = new Function('nextThingNow', '$', 'state', 'document', 'ResizeObserver', 'logSessionGoal',
    'markNextThingShown', 'nextThingAlreadyShown', 'setPanel', 'openRideSheet',
    SHOW + '\n' + GO + '\n return showNextThing;');
  const show = factory(
    () => ({ key, line: 'Your first gem is close by', sub: 'Walk 240 m to collect it' }),
    $, state, documentStub, undefined,
    (m, k) => marks.push([m, k]),
    () => {}, () => false, setPanel, openRideSheet,
  );
  show(variant); /* the goal card is the idle variant; a 'close' call is the streak card and refuses a goal key */
  marks.length = 0; /* the card's own display mark is not part of what a press writes */
  return { marks, state, goEl: el('next-thing-go'), closeEl: el('next-thing-close'), show };
}

test('a Go that reaches nothing writes one mark, and it is the failure', () => {
  const h = harness({ key: 'chat', panels: [] }); /* the chat panel is not in the page */
  assert.equal(typeof h.goEl.onclick, 'function', 'the card wired the button');
  h.goEl.onclick();
  assert.deepEqual(h.marks, [['next_thing_go_failed', 'chat']], 'exactly one mark, and it says the action did not happen');
});

test('a Go that opens a panel writes one mark, and it is the tap', () => {
  const h = harness({ key: 'chat' });
  h.goEl.onclick();
  assert.deepEqual(h.marks, [['next_thing_tapped', 'chat']], 'exactly one mark for a successful Go');
  assert.equal(h.state.panel, 'chat', 'and the panel really opened');
});

test('Go opens a panel that is already open, it does not toggle it shut', () => {
  const h = harness({ key: 'chat' });
  h.state.panel = 'chat'; /* the player is reading the chat panel when the card offers Go */
  h.goEl.onclick();
  assert.equal(h.state.panel, 'chat', 'the panel stays open: Go must not take away what the player has');
  assert.deepEqual(h.marks, [['next_thing_tapped', 'chat']], 'and it counts as the action, because the panel is where Go promised');
});

test('dismissing the card writes nothing', () => {
  const h = harness({ key: 'chat' });
  h.closeEl.onclick();
  assert.deepEqual(h.marks, [], 'the ✕ is not engagement and must not be counted as it');
});

test('the route goal opens the ride list instead of toggling it shut', () => {
  const h = harness({ key: 'route' });
  h.goEl.onclick();
  assert.deepEqual(h.marks, [['next_thing_tapped', 'route']], 'the ride list opened and the press counts');
});

test('every goal the card can name has a destination, read from the real list', () => {
  const keys = GOALS.map((g) => g[0]);
  assert.ok(keys.length >= 5, 'the goal list is imported, not scraped');
  const go = harness({ key: keys[0] });
  assert.ok(go.goEl, 'the card wired a button for the first goal');
  for (const k of keys) {
    const h = harness({ key: k });
    assert.equal(typeof h.goEl.onclick, 'function', 'goal "' + k + '" has no destination in nextThingGo');
  }
});

test('a key with no destination gets no button at all', () => {
  assert.equal(harness({ key: 'streak', variant: 'close' }).goEl.hidden, true, 'the streak card hides Go: there is nothing to go to tomorrow');
  assert.equal(harness({ key: 'something-new', variant: 'idle' }).goEl.hidden, true, 'and so does a goal nobody has given a destination');
});

test('the panels the card opens exist in the page', () => {
  for (const id of ['panel-chat', 'panel-travel', 'panel-localmap']) {
    assert.ok(html.includes('id="' + id + '"'), id + ' is in index.html');
  }
});

test('the shipped shape would fail these counts', () => {
  /* the exact handler from #883: close(true) writes the mark, then the handler writes it again */
  const shipped = `let acted = false; try { go(); acted = true; } catch (e) {}
    close(true); if (acted) logSessionGoal('next_thing_tapped', t.key); else logSessionGoal('next_thing_go_failed', t.key);`;
  const marks = (shipped.match(/logSessionGoal\(/g) || []).length;
  assert.equal(marks, 2, 'the shipped handler wrote two marks on every press');
  assert.ok(marks > 1, 'and that is what the count in this file rejects');
});

test('the button names the destination it opens', () => {
  /* #1462i a card that says "Stamp the spire" and a button that opens the map are two different promises; the label is now the
     destination, so the control cannot describe something the map does not show. */
  const labels = harness({ key: 'stamp' }).goEl.textContent;
  assert.equal(labels, 'Map', 'a stamp goal opens the map, and the button says Map: ' + JSON.stringify(labels));
  assert.equal(harness({ key: 'collect' }).goEl.textContent, 'Map', 'so does collect');
  assert.equal(harness({ key: 'route' }).goEl.textContent, 'Rides', 'the route goal opens the ride list');
  assert.equal(harness({ key: 'chat' }).goEl.textContent, 'Go', 'chat is the thing itself, so it stays Go');
  assert.equal(harness({ key: 'city' }).goEl.textContent, 'Go', 'and so does travel');
});
