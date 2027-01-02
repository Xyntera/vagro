/* #1690 ONE LINE AT THE TOP, VISIBLE WHILE MOVING.

   The walk card is gated on touch and the first movement hides it, so a player who moves immediately - which is most of them - is
   never told what the game is for. The objective pill that would have said it is off by default because Glaqz asked for it to be
   (#1465). What he asked for instead, on 9 Dec: "hide most on-screen text, no small floating text - make it like mission, one line
   at the top". So: one plain line, top of the HUD, no card, no pill, no arrow, no setting, not gated on touch.

   The words are the mission's own step rather than a second description of it, so the pure decision is tested on its own and the
   shape is pinned where it matters: no background (a box is the card he refused), no touch gate, and it stands down when a card
   owns the screen. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

const text = new Function('step', 'city', 'landmark',
  bodyOf(app, 'function missionLineText(').replace(/^\{/, '').replace(/\}$/, ''));

test('the line says what the mission says, in one sentence', () => {
  assert.equal(text('stamp', 'mumbai', 'Gateway of India'), 'Stamp Gateway of India');
  assert.equal(text('stamp', 'elysiumhub', ''), 'Stamp the spire', 'the hub names its own landmark');
  assert.equal(text('stamp', 'mumbai', ''), 'Stamp the landmark', 'and a city with no name still gets a sentence');
  assert.equal(text('collect', 'mumbai', 'Gateway of India'), 'Collect what is nearby');
});

test('there is no line when there is nothing to do', () => {
  for (const step of [null, undefined, '', 'trail', 'traveler', 'done']) {
    assert.equal(text(step, 'mumbai', 'Gateway of India'), '', 'step ' + String(step) + ' has no line: an objective that has been done is not an objective');
  }
});

test('it is a line, not a card: no background, no arrow, no pill, nothing to dismiss', () => {
  const rule = css.slice(css.indexOf('#mission-line{'), css.indexOf('#mission-line{') + 900);
  assert.match(rule, /background:\s*none/, 'no background - a box is the card he asked us not to put over the world');
  assert.doesNotMatch(rule, /background(-color)?:\s*#/, 'and no colour either');
  assert.match(rule, /pointer-events:\s*none/, 'it cannot be tapped, so it is not a button or a dismissal');
  assert.match(html, /<div id="mission-line"[^>]*hidden>/, 'the element exists, and starts hidden');
  assert.doesNotMatch(html.slice(html.indexOf('id="mission-line"') - 400, html.indexOf('id="mission-line"')), /role="button"|tabindex/, 'it is not a control');
});

test('it is not phone-only, and it stands down when a card owns the screen', () => {
  const body = bodyOf(app, 'function syncMissionLine(');
  assert.doesNotMatch(body, /helpUsesTouch|ontouchstart|maxTouchPoints/, 'a stranger on a laptop is as lost as a stranger on a phone');
  assert.match(body, /_nextThingUp/, 'a card that is up owns the screen: one line at a time');
  assert.match(body, /state\.panel !== 'none'/, 'and a panel hides it too');
  assert.match(body, /state\.stage !== 'play'/, 'it is the game, not the card in front of it');
});

test('the three-second reading is sent, not held until ten', () => {
  const body = bodyOf(app, 'function armFirstTouchProbe(');
  const at3 = body.indexOf('}, 3000);');
  assert.ok(at3 > -1, 'there is a three-second sample');
  const open3 = body.lastIndexOf('setTimeout(', at3);
  const three = body.slice(open3, at3);
  assert.match(three, /logSessionGoal\('first_touch'/, 'and it sends its own reading, so a session that ends at four seconds still has one');
  assert.match(three, /probe: \{ hintAt3s: c\.hintAt3s \}/, 'carrying only the hint: the pointer counts and frame sample are cumulative and the server keeps the first value it sees');
  assert.doesNotMatch(three, /downs:|frameP50:/, 'nothing cumulative rides the three-second write');
});
