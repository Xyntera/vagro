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
  ['voice join', /voiceScopeRender\(\); sfxVoice\(true\)/],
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
for (const c of ['sfxTick', 'sfxThud', 'sfxMount', 'sfxEmote', 'sfxStamp', 'sfxTaxi', 'sfxSend', 'sfxVoice', 'sfxThunder', 'sfxShutter']) {
  const at = app.indexOf(`function ${c}(`);
  const body = stripComments(app.slice(at, app.indexOf('\n}', at) > at ? app.indexOf('\n}', at) : at + 400));
  assert.ok(/state\.muted/.test(body), `${c} respects Sound off`);
  /* #490 Low data is the synth's policy now, and the UI tick is the one cue that asks to be heard anyway */
  if (c === 'sfxTick') assert.ok(!/lowData\(\)/.test(body), `${c} is the named exception to the Low data policy`);
  else assert.ok(/lowData\(\)/.test(body), `${c} respects Low data`);
}
console.log('sound cues: ok');
