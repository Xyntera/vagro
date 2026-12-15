/* A message from another player has to make a sound.

   #198 batch 10: chatBgPoll already counted messages from others and painted the unread dot on Menu, so the game knew a
   player had spoken and the player did not - silently. In a world whose point is other people, that is the cue that matters
   most. This pins four things: the cue exists, it goes through the shared gate so mute and Low data apply, the background
   poll fires it only for messages that are not your own, and its notes clear the palette's 40-cent bar against every other
   note the game plays. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const src = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');
const cents = (a, b) => Math.abs(1200 * Math.log2(a / b));
const bodyOf = (name) => {
  const from = src.indexOf('function ' + name + '(');
  assert.ok(from > 0, name + ' exists');
  const next = src.slice(from + 10).search(/^(?:function|const|let|var)\b/m);
  return src.slice(from, next < 0 ? src.length : from + 10 + next);
};

const cue = bodyOf('sfxRecv');
assert.match(cue, /const ac = sfxGate\(\)/, 'the receive cue goes through the shared gate, so mute and Low data apply');
assert.match(cue, /_recvAt < \.8/, 'and it is debounced, so a burst of lines is one sound');

const poll = bodyOf('chatBgPoll');
assert.match(poll, /const fromOthers = ms\.filter\(m => m\.sender !== state\.account\.playerId\)\.length/, 'the poll counts only messages from other players');
assert.match(poll, /if \(fromOthers\) sfxRecv\(\);/, 'and only then plays the cue');

/* the palette sweep: every note in every cue, plus the pickup ladder transposed, against this cue's two notes */
const mine = [...cue.matchAll(/\[(\d{3}), (?:\d|\.)/g)].map(m => Number(m[1]));
assert.equal(mine.length, 2, 'the cue plays two notes, read from the code: ' + mine.join(','));
const others = new Set();
for (const name of src.match(/function (sfx[A-Za-z]+)\(/g) || []) {
  const fn = name.match(/function (sfx[A-Za-z]+)\(/)[1];
  if (fn === 'sfxRecv') continue;
  for (const m of bodyOf(fn).matchAll(/[^\w.]((?:[2-9][0-9]{2}|[1-3][0-9]{3}))\b/g)) others.add(Number(m[1]));
}
const pick = src.match(/chime\(\(p\.type\.points >= 100 \? \[([\d, ]+)\] : p\.type\.points >= 25 \? \[([\d, ]+)\] : \[([\d, ]+)\]\)/);
if (pick) for (const g of [pick[1], pick[2], pick[3]]) for (const f of g.split(',').map(Number)) for (const st of [0, 2, 4, 7, 9]) others.add(f * Math.pow(2, st / 12));
assert.ok(others.size > 50, 'the comparison set came from the palette: ' + others.size + ' notes');
for (const n of mine) {
  const near = [...others].map(o => [o, cents(n, o)]).sort((a, b) => a[1] - b[1])[0];
  assert.ok(near[1] >= 40, 'receive note ' + n + ' is ' + near[1].toFixed(1) + ' cents from ' + near[0].toFixed(1) + ', inside the 40-cent bar');
}
console.log('540 chat receive cue: ' + mine.join('/') + ' clear of ' + others.size + ' palette notes, fired only for messages from others');

/* 5. the panel-open path. #198 batch 11: chatBgPoll covers a line that lands while you are walking; chatAppend covers one
   that lands while you are reading the thread, and it has to be gated on CHAT.filled so the first paint of history is not
   five cues at once. */
const append = bodyOf('chatAppend');
assert.match(append, /if \(!mine && CHAT\.filled\) \{ try \{ sfxRecv\(\); \} catch \(e\) \{\} \}/, 'a line from someone else in the open thread plays the cue, gated on the first fill');
assert.match(src, /filled: false \};/, 'CHAT starts unfilled, so history is not news');
assert.match(src, /CHAT\.filled = true;/, 'and the first successful fetch fills it');

/* 6. #543 the replay resets. The reviewer's finding: CHAT.filled was set once and never cleared, while CHAT.seen is reset to
   0 at three places that replay the whole room - opening the panel, switching tab, and the room change on travel - so every
   open after the first fired the cue for lines the player had already read. Each replay site now clears the flag. */
for (const [label, re] of [
  ['opening the panel', /function chatOpen\(\) \{[\s\S]{0,400}?CHAT\.seen = 0; CHAT\.filled = false;/],
  ['the room change on travel', /if \(room !== CHAT\.roomShown\) \{ CHAT\.roomShown = room; CHAT\.seen = 0; CHAT\.filled = false;/],
  ['switching tab', /function chatSetTab\(tab\) \{[\s\S]{0,200}?CHAT\.seen = 0; CHAT\.filled = false;/],
]) assert.match(src, re, label + ' is a replay and has to clear the flag');
