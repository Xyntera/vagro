/* #599 the walk card's escalation. #366 shipped an eight-second nudge meant to swap the card's second line, and it queried
   a <span> the card has never had, so the one thing a stuck player is ever told never changed: measured live, a marked
   account at phone size that touched nothing read "Drag the pad to walk." at 2, 8, 14, 20, 26, 32, 40, 50, 60 and 70
   seconds. The nudge now names what to walk to, from the same two numbers the chip uses.
   This test fails on the shipped build: there is no moveHintEscalation, and idleNudgeOn still writes to a span. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

/* the card has one <b> and no span: that is why the old swap could never fire */
const card = html.slice(html.indexOf('<div id="move-hint"'), html.indexOf('</div>', html.indexOf('<div id="move-hint"')));
assert.ok(card.includes('<b>'), 'the card has its one line in a <b>');
assert.ok(!card.includes('<span'), 'and no span for a second line, which is what the old nudge wrote to');

/* the escalation, evaluated as the function it is rather than matched as text */
/* #604 the line prints its distance through metres(), so the helper comes with it: the unit is glued to the number and the
   expected strings below carry a non-breaking space. */
const mAt = app.indexOf('function metres(');
assert.ok(mAt > 0, 'the distance helper exists');
const metres = new Function(app.slice(mAt, app.indexOf('\n}', mAt) + 2) + '\nreturn metres;')();
const at = app.indexOf('function moveHintEscalation(');
assert.ok(at > 0, 'the escalation exists');
const body = app.slice(at, app.indexOf('\n}', at) + 2);
const moveHintEscalation = new Function('metres', body + '\nreturn moveHintEscalation;')(metres);
assert.equal(moveHintEscalation('Elysium Spire', 9), 'Drag the pad · Elysium Spire · 9\u00a0m', 'it names the place and the distance');
assert.equal(moveHintEscalation('Eiffel Tower', 36.9), 'Drag the pad · Eiffel Tower · 37\u00a0m', 'and rounds the distance the way the chip does');
assert.equal(moveHintEscalation('Big Ben, Elizabeth Tower', 12), 'Drag the pad · Big Ben, Elizabeth Tower · 12\u00a0m', 'a name with a comma needs no article');
assert.equal(moveHintEscalation('', 9), null, 'no name, no claim');
assert.equal(moveHintEscalation('Elysium Spire', NaN), null, 'no distance, no claim');

/* the two numbers come from where the chip computes them, so the card and the chip cannot disagree */
/* #601 the card now takes the chip's short place name rather than its full landmark name, which is the same number from the
   same statement, so the intent of this pin is unchanged. */
assert.ok(app.includes('const nmPlace = landmarkPlaceName(nmShort); state._lmName = nmPlace; state._lmDist = dist;'), 'the card reads the chip\'s own numbers');

/* and it only speaks to a player who has not walked and still has the stamp to do */
const nudge = app.slice(app.indexOf('function idleNudgeOn('), app.indexOf('function idleNudgeOff('));
assert.ok(nudge.includes('state._mvSeen'), 'a player who has moved is not nudged');
assert.ok(nudge.includes("missionStep() !== 'stamp'"), 'and a player who has stamped here is not told to go and stamp');
assert.ok(nudge.includes("querySelector('b')"), 'the nudge writes the line the card actually shows');
assert.ok(!nudge.includes("querySelector('span')"), 'and no longer writes to an element the card does not have');
/* #600 the stylesheet kept a rule for that same span. It is dead style for an element that does not exist, and leaving it
   there is how the next reader concludes the card has a second line. The property: nothing styles a span inside the card. */
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
assert.ok(!/#move-hint\s+span\b/.test(css), 'no rule styles a second line the card does not have');
assert.ok(nudge.includes('moveHintEscalation('), 'it builds the line in one place');
console.log('move hint escalation: ok');
