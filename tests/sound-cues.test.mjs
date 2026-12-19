/* #198 cues: every cue that was added must stay wired to the moment it belongs to.
   A cue that is defined but never called is silence, and a call site that quietly disappears is
   the kind of regression nobody hears until a player says the game feels dead. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const cues = ['sfxTick', 'sfxThud', 'sfxMount', 'sfxEmote', 'sfxStamp', 'sfxTaxi', 'sfxSend', 'sfxVoice', 'sfxThunder', 'sfxShutter'];

for (const c of cues) {
  assert.ok(app.includes(`function ${c}(`), `${c} is defined`);
  const calls = app.split('\n').filter(l => new RegExp(`\\b${c}\\(`).test(l) && !l.includes(`function ${c}(`));
  assert.ok(calls.length >= 1, `${c} is called somewhere`);
}

/* the moments, each one checked where it happens */
const wired = [
  ['chat send', /chatAppend\(\[r\.message\]\);.*sfxSend\(\)/],
  ['direct message send', /await dmApi\('\/dm'.*sfxSend\(\)/],
  /* #1359 the join cue moved off the render line and behind the await, so this points at the two places it can now play:
     the synchronous transport, and the success path of the LiveKit join */
  ['voice join', /if \(V\.transport !== 'livekit'\) sfxVoice\(true\)/],
  ['voice join (livekit)', /await voiceLiveKitJoin\(session, listenOnly\); sfxVoice\(true\)/],
  ['voice leave', /if\(wasOn\)sfxVoice\(false\)/],
  ['rain starts', /if \(on\) sfxThunder\(\)/],
  ['clip starts', /if \(ok\) \{ sfxShutter\(true\)/],
  ['clip stops', /\{ sfxShutter\(false\); clipRec\.stop\(\); \}/],
  ['postcard left', /if \(r && r\.ok\) \{ sfxSend\(\)/],
];
for (const [what, re] of wired) assert.ok(re.test(app), `${what} plays its cue`);

/* every cue respects the two switches: Sound off and Low data. The assertions read code, not the comment beside it: a cue
   whose explanation grew past the slice would otherwise fail for its prose (#490). */
const stripComments = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
/* #492 the list is derived, not typed: a hardcoded list of cues that must all obey a rule does not look at the next cue,
   which is the one that will forget. Every sfx* definition in the file is checked. */
const cueNames = [...app.matchAll(/^function (sfx[A-Za-z]+)\(/gm)].map(m => m[1]);
assert.ok(cueNames.length >= 10, 'the scan found the cues, got ' + cueNames.length + ': ' + cueNames.join(' '));
/* #547 sfxMute is the second named exception, and the only kind that may be: it is the confirmation of the Sound switch
   itself, so a cue that consulted state.muted could never confirm muting, and the one control that governs every other
   cue would stay the one you cannot hear land. It still obeys Low data and a running context. Pinned in both directions:
   exempt from the mute gate, and still required to be exempt, so a later edit cannot quietly drop the bypass either. */
const MUTE_EXEMPT = ['sfxMute'];
for (const c of cueNames) {
  const at = app.indexOf(`function ${c}(`);
  const body = stripComments(app.slice(at, app.indexOf('\n}', at) > at ? app.indexOf('\n}', at) : at + 400));
  /* #490 the policy lives on the two paths: chime() for cues that use the synth, sfxGate() for cues that build their own
     oscillator. A cue that does neither is a named exception. */
  const gated = /lowData\(\)/.test(body) || /sfxGate\(\)/.test(body) || /chime\(/.test(body);
  if (c === 'sfxTick') assert.ok(!gated, `${c} is the named exception to the Low data policy, and it must stay the only one`);
  else assert.ok(gated, `${c} respects Low data, through chime, sfxGate or its own check`);
  if (MUTE_EXEMPT.includes(c)) assert.ok(!/state\.muted/.test(body), `${c} deliberately does not consult the mute gate`);
  else assert.ok(/state\.muted/.test(body) || /sfxGate\(\)/.test(body) || /chime\(/.test(body), `${c} respects Sound off`);
}
const exceptions = cueNames.filter(c => {
  const at = app.indexOf(`function ${c}(`);
  const body = stripComments(app.slice(at, app.indexOf('\n}', at) > at ? app.indexOf('\n}', at) : at + 400));
  return !(/lowData\(\)/.test(body) || /sfxGate\(\)/.test(body) || /chime\(/.test(body));
});
assert.deepEqual(exceptions, ['sfxTick'], 'exactly one cue is exempt from the Low data policy, got ' + JSON.stringify(exceptions));
/* #548 the mute exception is pinned the same way the Low data one is: a second name typed into MUTE_EXEMPT would otherwise
   pass every assertion above while playing with Sound off. */
assert.deepEqual(MUTE_EXEMPT, ['sfxMute'], 'exactly one cue is exempt from the mute gate, and it is the mute confirmation: got ' + JSON.stringify(MUTE_EXEMPT));
console.log('sound cues: ok');
