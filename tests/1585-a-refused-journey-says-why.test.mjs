/* #1585 THE JOURNEY SILENCE. A player taps a city, the travel panel closes, and nothing on screen says why. Reproduced on the
   live site before the fix: the map marker's own onclick ran enterPlace, the city did not change, the panel closed, and no toast
   appeared - while the reason ("stay a minute where you are before you leave") was written into the panel that had just gone.

   THE PROPERTY: when the journey is refused, the reason reaches the player AFTER the panel is closed, in the one text slot. The
   reason is carried out of beginJourney (journeyRefusal) because say() only writes into the panel while the panel is up.

   PROVEN BY A RIG, not only by this file: ops/rig/journey-refusal-probe.mjs asks for a crossing the way the app does and samples
   the toast for five seconds. With the refuse() line removed it reports spoke:false; with it in place it samples the sentence
   three times. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the reason is kept, not just drawn into a panel that is about to close */
assert.match(app, /let journeyRefusal = '';/, 'the last thing beginJourney said is kept');
assert.match(app, /const say = \(msg\) => \{ const line = spoken\(msg\); journeyRefusal = line;/, 'and every refusal inside the journey records it, already capitalised');
assert.match(app, /journeyRefusal = '';\n  const say =/, 'it is cleared at the start of each attempt, so a stale reason cannot be spoken');

/* and it is spoken after the panel is gone, not before it */
const branch = app.slice(app.indexOf('const ok = await beginJourney(id, name);'), app.indexOf('const ok = await beginJourney(id, name);') + 400);
assert.ok(branch.length > 100, 'the journey branch was found');
assert.match(branch, /if \(!ok\) \{ setPanel\('none'\); if \(journeyRefusal\) refuse\(journeyRefusal\); return false; \}/,
  'a refused journey closes the panel AND puts the reason in the text slot');

/* the other silent exit in the same function: the city was granted but would not build */
assert.match(branch, /if \(!okLoad \|\| state\.city !== id\) \{ setPanel\('none'\); refuse\(/,
  'a city that will not open says so rather than closing silently too');

/* THE SENTENCE STARTS WITH A CAPITAL. The refusal this file is about arrived as "stay a minute where you are before you leave" -
   lowercase, because the server wrote it and the client drew it raw. A lowercase sentence in a styled card is the tell of text
   that came out of a code path. The fix is one helper at the point the sentence is spoken, so every refusal and error is covered,
   not this one string. */
assert.match(app, /function spoken\(text\) \{/, 'one helper capitalises the sentence');
/* #1585 CORRECTED: capitalising at the sink was too broad. pushToast also carries COMPOSED strings - "«trail name» complete.
   Badge earned in your Passport." - where the first character is a player's data rather than prose, so a trail whose name
   started lowercase would have had its name changed. The helper now sits in refuse(), where the text is a server sentence. */
assert.match(app, /function refuse\(text, key\) \{ pushToast\(spoken\(text\), key, false, 'refusal'\); \}/, 'refusals are capitalised where they are made');
assert.ok(!/function pushToast\(text, key, deco, kind\) \{\n  text = spoken\(text\);/.test(app), 'and the sink no longer rewrites composed strings');
assert.match(app, /const line = spoken\(msg\);/, 'and so does the travel panel line the journey speaks into');
assert.match(app, /return \/\[a-z\]\/\.test\(first\) \? first\.toUpperCase\(\) \+ s\.slice\(1\) : s;/, 'only a lowercase first letter is touched - a line starting with a number, a symbol or a capital is left alone');

console.log('1585 a refused journey says why: ok');
