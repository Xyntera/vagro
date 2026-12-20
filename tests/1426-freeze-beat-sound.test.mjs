/* #1426 Freeze Beat is described as musical statues, and it started with no music.

   Measured on the live build at 390 on a first session: menu, Games, Freeze Beat, Play the computer. The panel reads
   "Round 1 - dance! Freeze the instant the beat stops." and the sound button under it reads "Sound: off". The games card the
   player tapped a second earlier says "Musical statues: dance, then freeze the instant the beat stops." So a first-timer is
   told to listen for a beat that is not playing, and the only cue they actually get is the word changing on screen.

   Two causes, both in the same three lines:
   - freezeSound defaulted to false and was only ever true if the player had once turned it on;
   - freezeBeatStart wrote its oscillators straight into its own AudioContext, so the beat ignored the site's own Sound
     toggle - a player who had muted the site would still have heard it if the game's switch was on.

   The fix: the beat defaults on, an explicit off is kept, the start respects state.muted, and muting the site stops the beat.
   A rhythm game that is silent by default is a game whose description is false; a rhythm game that ignores the mute button is
   worse. Both are the same property - the beat plays when the player has sound on and only then.

   WHAT THIS TEST CANNOT SEE: it reads the source. It cannot prove the beat is audible on a given device (autoplay policy,
   a suspended AudioContext, a muted phone), and it cannot prove the timing of the stop matches the audio - that is the game's
   own clock and would need a recording to check. It also cannot see the "Sound: off" label at runtime; the frame does that. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');
const html = readFileSync(fileURLToPath(new URL('../public/index.html', import.meta.url)), 'utf8');

test('the games card still promises a beat, so the beat has to exist', () => {
  assert.match(html, /Musical statues: dance, then freeze the instant the beat stops/, 'the promise on the card');
});

test('the beat is on unless the player turned it off', () => {
  assert.match(app, /let freezeActx = null, freezeBeatIt = null, freezeSound = true;/, 'the default is on');
  assert.match(app, /const s = localStorage\.getItem\('lk_freeze_sound'\); freezeSound = s == null \? true : s === '1';/, 'an explicit off is kept, and only an explicit one');
});

test('the beat obeys the site Sound toggle in both directions', () => {
  const at = app.indexOf('function freezeBeatStart()');
  assert.ok(at > 0, 'freezeBeatStart exists');
  const body = app.slice(at, app.indexOf('\n}', at));
  assert.match(body, /if \(!freezeSound \|\| state\.muted \|\| freezeBeatIt\) return;/, 'it will not start on a muted site');
  const mute = app.indexOf("$('btn-mute').onclick = () =>");
  assert.ok(mute > 0, 'the Sound toggle exists');
  const line = app.slice(mute, app.indexOf('\n', mute));
  assert.match(line, /freezeBeatStop\(\)/, 'and muting stops a beat already playing');
});
