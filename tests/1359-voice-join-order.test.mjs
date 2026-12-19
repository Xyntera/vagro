/* #1359 the join cue played before the join was attempted, so a failed LiveKit join played "you joined" and then the refusal
   note from the failure: yes and no for one tap.

   The property: the cue that says a join worked plays only on the path where it did. Fails on 1358, where sfxVoice(true) sits
   above the await. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const at = app.indexOf('await voiceLiveKitJoin(');
assert.ok(at > 0, 'the livekit join is still awaited');
const line = app.slice(at, app.indexOf('\n', at));
assert.ok(/sfxVoice\(true\)/.test(line), 'the join cue plays on the success path of the await');
assert.ok(line.indexOf('sfxVoice(true)') > line.indexOf('voiceLiveKitJoin('), 'and after it, not before');

/* #1378 removed the transport with no await, because it was never a media path - it rang the join cue for a player who
   could hear nobody. The property this test holds is unchanged: the cue plays only where a join worked. So the old
   assertion is replaced by the one that says the same thing about the path that replaced it - the join refuses, and the
   refusal is not a confirmation. */
const before = app.slice(Math.max(0, app.lastIndexOf('V.on = true;', at) - 900), at);
assert.ok(/transport !== 'livekit'\) \{ voiceCleanup\(\); refuse\('Voice is unavailable right now/.test(before),
  'a transport that cannot carry media refuses instead of ringing the join cue');

/* the failure path still refuses and does not confirm */
const catchBlock = app.slice(app.indexOf('} catch (e) {', at), app.indexOf('} catch (e) {', at) + 400);
assert.ok(/refuse\(msg\)/.test(catchBlock), 'a failed join refuses');
assert.ok(!/sfxVoice\(true\)/.test(catchBlock), 'and does not also say it joined');
