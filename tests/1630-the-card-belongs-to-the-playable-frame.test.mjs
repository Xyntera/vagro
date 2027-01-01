/* #1630 A PLAYER WHO TAPPED PLAY EARLY IS STILL A PLAYER WHO NEEDS TO BE TOLD HOW TO WALK.

   The walk card is asked for by the handler that handles the tap. A player who taps Play while the bundle is still loading
   comes up through the replay path, and that handler ran before there was a world to put a card on, so it is never asked
   again: the player stands in the world with no instruction and no way to know the pad exists. Huu rendered at 60fps for
   forty-five seconds, tapped Play at 22.4s, and never moved.

   The rule these pins hold: the ask happens at the playable frame, whichever path got there; asking twice does not draw
   twice; and a player who has dismissed the card never sees it again on either path. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const lines = app.split('\n');

test('the playable frame asks for the walk card', () => {
  const at = lines.findIndex(l => l.includes("touch('_firstPlayMs')"));
  assert.ok(at > 0, 'the first-playable mark is still in the play path');
  const near = lines.slice(at, at + 12).join('\n');
  assert.match(near, /moveHintWant = true/, 'the playable frame asks for the card, so the replay path is not left without one');
});

test('asking twice does not draw twice', () => {
  const body = bodyOf(app, 'function maybeShowMoveHint()');
  assert.match(body, /if \(!el\.hidden\) return true;/, 'a card that is already up is left alone rather than re-shown');
  assert.ok(body.indexOf('if (!el.hidden) return true;') < body.indexOf('el._t0 = Date.now();'), 'and the guard comes before the card clock is restarted');
});

test('a dismissed card stays dismissed on both paths', () => {
  const body = bodyOf(app, 'function maybeShowMoveHint()');
  assert.match(body, /prefGet\('seenmove', ''\) === '1'\) return true;/, 'the dismissed flag is honoured before anything is drawn');
  assert.ok(body.indexOf("seenmove") < body.indexOf('el.hidden = false'), 'and it is checked before the card is made visible');
  /* the frame loop still only shows it once per attempt, so the new ask cannot fight the old one */
  assert.match(app, /moveHintWant && !moveHintTried/, 'the frame loop keeps its once-per-attempt guard');
});
