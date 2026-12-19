/* #1342 saving a look was silent on success while saving the calendar file confirms, so "a save confirms" was a case rather
   than a rule.

   The property: every successful save answers with the same confirmation note, and it sits on the save rather than on one of
   the toasts, so a save that does not toast (the panel stays open because there were newer changes) is still confirmed. Fails
   on 1341. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const i = app.indexOf("lookSaveStatus(account?.token?'Look saved.'");
assert.ok(i > 0, 'the look save still reports success');
const line = app.slice(i, app.indexOf('\n', i) + 200);
assert.ok(/sfxSaved\(\)/.test(line), 'the save confirmation plays on success');

/* on the save, not inside the toast branch: the branch that closes the panel is not the only way a save can succeed */
const after = app.slice(i, i + 700);
const cueAt = after.indexOf('sfxSaved()');
const toastAt = after.indexOf("'look-save'");
assert.ok(cueAt > 0 && cueAt < toastAt, 'the cue comes before the toast branch');

/* and a failed save still refuses, in the other note */
const fail = app.slice(app.indexOf('Could not save. Your preview is kept here.'), app.indexOf('Could not save. Your preview is kept here.') + 260);
assert.ok(/sfxNo\(\)/.test(fail), 'the failure still refuses');
assert.ok(!/sfxSaved\(\)/.test(fail), 'and does not confirm');

/* every save site uses the same confirmation: the calendar file and the look are the same event */
assert.ok((app.match(/sfxSaved\(\)/g) || []).length >= 3, 'one definition, and both save paths');
