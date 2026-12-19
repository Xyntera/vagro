/* #1327 the world poll going stale and coming back was a banner and a toast with no sound, in the one state where a player
   needs to know before they blame the game for being broken.

   The property: losing the connection falls, coming back rises, the two are different shapes (different events, different
   cues), and only a real change speaks - the banner also toggles with stage and transit, so a cue on every call would fire
   when a panel opens. It goes through chime(), which carries mute, the volume pref, Low data and the unlocked-context rule.

   It fails on 1326: there is no sfxNet and worldConnectionStatus is silent. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf('function sfxNet(');
assert.ok(at > 0, 'sfxNet exists');
const body = app.slice(at, app.indexOf('\n}', at) + 2);

const calls = [];
const net = new Function('chime', body + '\nreturn sfxNet;')((...args) => calls.push(args));

calls.length = 0; net(false);
const lost = calls[0];
calls.length = 0; net(true);
const back = calls[0];

assert.equal(lost[0].length, 2, 'two notes when the connection goes');
assert.ok(lost[0][1] < lost[0][0], 'and they fall: ' + JSON.stringify(lost[0]));
assert.equal(back[0].length, 2, 'two notes when it returns');
assert.ok(back[0][1] > back[0][0], 'and they rise: ' + JSON.stringify(back[0]));
assert.notDeepEqual(lost[0], back[0], 'losing and returning are not the same cue');
assert.equal(lost[2], 'sine', 'through the shared synth');
assert.ok(/chime\(/.test(body), 'through chime()');
assert.ok(!/AudioContext|createOscillator/.test(body), 'and no context of its own');

/* only a change speaks, and the call site compares before it overwrites */
assert.ok(/if \(stale !== worldSnapshotStale\) \{ try \{ sfxNet\(!stale\); \} catch \(e\) \{\} \}/.test(app),
  'the status function speaks only when the stale flag actually changes');
assert.ok(/worldSnapshotStale=stale;/.test(app), 'and still records the new state');
