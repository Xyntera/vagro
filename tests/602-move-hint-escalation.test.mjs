/* #599 the walk card's escalation. #366 shipped an eight-second nudge meant to swap the card's second line, and it queried
   a <span> the card has never had, so the one thing a stuck player is ever told never changed: measured live, a marked
   account at phone size that touched nothing read "Drag the pad to walk." at 2, 8, 14, 20, 26, 32, 40, 50, 60 and 70
   seconds. The nudge now names what to walk to, from the same name the chip computes.
   This test fails on the shipped build: there is no moveHintEscalation, and idleNudgeOn still writes to a span.

   #1424k moved the distance out of this line. The chip prints "Stamp - 9 m" and this line prints "Drag the pad to walk to
   <place>", so the two never print the same measurement twice; the signature lost dist with it, and the property this file
   guards is unchanged - the escalation names the goal, in one sentence, on the card's own <b>. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

/* the card has one <b> and no span: that is why the old swap could never fire */
const card = html.slice(html.indexOf('<div id="move-hint"'), html.indexOf('</div>', html.indexOf('<div id="move-hint"')));
assert.ok(card.includes('<b>'), 'the card has its one line in a <b>');
assert.ok(!card.includes('<span'), 'and no span for a second line, which is what the old nudge wrote to');

/* the escalation, evaluated as the function it is rather than matched as text */
const at = app.indexOf('function moveHintEscalation(');
assert.ok(at > 0, 'the escalation exists');
const body = app.slice(at, app.indexOf('\n}', at) + 2);
const moveHintEscalation = new Function(body + '\nreturn moveHintEscalation;')();
/* #1424m the sentence changed from "Drag the pad to walk to <name>" to "Walk to the spire.", so this asserts the properties
   the escalation has to keep rather than the literal: it names a destination, it carries no distance, and it does not repeat
   the pad instruction the base sentence already taught. The height property cannot be seen here - a Node test cannot lay out a
   card - and it was measured on the deployed build at 320 and 390: 2 lines / 36 px of text / 56 px card at 320, identical to
   the base sentence, and 1 line / 18 px / 38 px at 390, shorter than the base. Frames /downloads/padcand-N1-320.png and
   /downloads/padcand-N1-390.png. */
/* #1424u the sentence prints the landmark's own name, so the property is containment plus invariance and it lives in
   tests/escalation-names-the-landmark.test.mjs, per city. What this file keeps is the shape of the sentence itself. */
/* #1641 THE LINE CARRIES THE DISTANCE NOW, AND THE CHIP DOES NOT. This block used to assert the opposite ("it carries no distance
   of its own, because the chip prints one"), which was true until #1510 hid the chip on phones and a phone printed no distance at
   all. The rule is one surface prints the distance at every width, and that surface is this line. */
const esc = moveHintEscalation('X Layer Spire', 40);
assert.equal(esc, 'Walk to X Layer Spire · 40 m.', 'the line names the destination and the distance on one line');
assert.ok(!/drag/i.test(esc), 'and does not repeat the pad instruction the base sentence teaches: ' + esc);
assert.equal(moveHintEscalation('X Layer Spire', 4, 'stamp'), 'You are here. Stamp X Layer Spire.', 'and it changes when the player arrives');
assert.equal(moveHintEscalation('the gem', 2, 'collect'), 'You are here. Pick it up.', 'with the verb for the thing: a gem is picked up, not stamped');
assert.equal(moveHintEscalation('X Layer Spire', null, 'stamp'), 'Walk to X Layer Spire.', 'with no distance yet it still names the place');
assert.equal(moveHintEscalation('Big Ben', 12, 'stamp'), 'Walk to Big Ben · 12 m.', 'the name is used as it comes');
assert.equal(moveHintEscalation(''), null, 'no landmark known, no claim');
assert.equal(moveHintEscalation(null), null, 'and a null name does not throw');
assert.equal(moveHintEscalation.length, 3, 'and takes the name, the distance and the step');

/* the name comes from where the chip computes it, so the card and the chip cannot name different places */
assert.ok(app.includes('const nmPlace = landmarkPlaceName(nmShort); state._lmName = nmPlace;'), 'the card reads the chip\'s own name');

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
