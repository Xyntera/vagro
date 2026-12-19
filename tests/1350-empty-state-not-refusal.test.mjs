/* #1350 #1347 swept "Nobody has walked in here yet" into the refusal class because of its words. It is not a refusal: the
   player tapped the arrival chip and got the true state of a quiet city (#334). The door-shut note told them they had been
   turned down for asking a question.

   The property: the cue follows the act, not the vocabulary. A line that reports a state is a toast; a line that refuses an
   action is a refusal. Fails on 1349, where this line plays the refusal note. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const i = app.indexOf("Nobody has walked in here yet");
assert.ok(i > 0, 'the empty-state line still exists');
const line = app.slice(app.lastIndexOf('\n', i) + 1, app.indexOf('\n', i));
assert.ok(/pushToast\(/.test(line), 'it is a plain toast, not a refusal');
assert.ok(!/refuse\(/.test(line), 'and it does not play the refusal note');

/* and the sweep's own word list no longer claims to cover the class */
const test = readFileSync(new URL('./1347-refusal-one-place.test.mjs', import.meta.url), 'utf8');
assert.ok(/A WORD LIST, NOT A PROOF/.test(test), 'the scan says what it is');
assert.ok(!/Nobody has walked/.test(test.split('const failureWords')[1].split(';')[0]), 'and no longer lists this line as a failure');
