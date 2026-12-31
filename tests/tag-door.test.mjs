/* #1424y a player you can see is a player you can open.

   The name plate IS the tap target for a remote player's card: dataset.pid, role=button, tabIndex=0, click and Enter all call
   openPlayerCard. placeNameTag hides that plate for layout reasons - the anchor is clamped more than 48px from its body, no free
   lane exists above the body, the HUD band takes it - and while the plate is hidden the only way to open that player's card is
   gone for that frame, on a body that is plainly on screen. It never looks wrong in a frame, which is why it survived every
   visual review: the symptom is a missing interaction.

   The fix keeps the hit target separate from the plate: a transparent 44px element carrying the same handler, shown only by the
   layout paths of placeNameTag. When the body itself is off screen - the head or the feet fail to project into the frame - the
   early returns leave it hidden, because then there is nothing to tap. Two properties, deliberately not one rule: the name is
   visible exactly when the thing it names is visible, and the body is tappable exactly when it is visible.

   WHAT THIS CANNOT SEE: that a tap actually opens the card. This reads source; the proof is a frame in which the plate is
   suppressed by the HUD band and the card still opens on tap, which is a rig, not a test. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

/* the hit element exists, carries the same door, and is reachable without a mouse */
assert.ok(app.includes("hit.className = 'lk-tag-hit'"), 'the hit element is created with the remote');
assert.match(app, /hit\.setAttribute\('role', 'button'\)/, 'and announces itself as a button');
assert.match(app, /hit\.dataset\.pid = rp\.id/, 'and carries the player id the card is opened with');
assert.match(app, /hit\.addEventListener\('click', op\)/, 'and clicks through the same handler the plate uses');
assert.match(app, /hit\.addEventListener\('keydown', ev => \{ if \(ev\.key === 'Enter' \|\| ev\.key === ' '\)/, 'and Enter and Space, like the plate');
assert.match(app, /R\.hit = hit;/, 'and the remote keeps a reference so placement can move it');

/* placement: hidden by default, shown only once the body is known to be on screen */
/* #1424y READ THE FUNCTION, NOT A WINDOW. The first version of this test bounded placeNameTag by the next comment it could see
   and then read the block by guessed lengths; the gate's own ratchet (tests/1400) caught it, which is what the ratchet is for.
   bodyOf brace-matches, so the body is the body however long it grows. */
const place = bodyOf(app, 'function placeNameTag(');
assert.ok(place.length > 500, 'the placement function was found');
const entry = place.slice(0, place.indexOf('_v.set(x,y,z).project(camera)'));
assert.ok(entry.includes("tag.hit.style.display='none'"), 'every frame starts with the hit hidden, so a stale hit cannot outlive the body');
const headAt = place.indexOf('if(_v.z>1||_v.z< -1');
const feetAt = place.indexOf('_v2.set(x, baseY, z).project(camera)');
const showHitAt = place.indexOf('const showHit=');
assert.ok(headAt > 0 && feetAt > headAt && showHitAt > feetAt, 'the two body checks come before the door, in order');
/* bounded by the NEXT check, not by a guessed length: the head check runs until the feet check, the feet check until the door */
const headReturn = place.slice(headAt, feetAt);
assert.ok(headReturn.includes("tag.el.style.display='none';return;") && !headReturn.includes('showHit'), 'a head off screen hides both the plate and the door');
const feetReturn = place.slice(feetAt, showHitAt);
assert.ok(feetReturn.includes("tag.el.style.display='none';return;"), 'and so do feet off screen');
assert.ok(place.indexOf('const showHit=') > feetAt, 'the hit is only ever shown past the body-on-screen checks');
/* #1424y the door is not a function of layout: three predicates, deliberately different.
   bodyVisible = on screen (the two returns) and, once the occlusion sweep lands, not occluded;
   plateVisible = bodyVisible and the layout fits;
   doorLive = bodyVisible alone. */
assert.equal((place.match(/showHit\(/g) || []).length, 1, 'the door is placed exactly once, at the one point where the body is known to be on screen');
const bodyVisibleAt = place.indexOf('_v2.set(x, baseY, z).project(camera)');
assert.ok(place.indexOf('showHit(anchorX,anchorY)') > bodyVisibleAt, 'and that point is after both body checks, so an off-screen body has no door');
const afterDoor = place.slice(place.indexOf('showHit(anchorX,anchorY)'));
assert.ok(!/showHit/.test(afterDoor.slice('showHit(anchorX,anchorY)'.length)), 'nothing after it places the door again, so no layout path can take it away');
assert.ok(!/if\(Math\.abs\(px-anchorX\)>48\)\{tag\.el\.style\.display='none';showHit/.test(place), 'the 48px clamp hides the plate and leaves the door alone');
assert.ok(!/no free lane for the plate: the body is still there/.test(place), 'and lane exhaustion no longer decides the door either');

/* two bodies close together give two targets that can overlap, and the nearer one must win: DOM order would open whichever
   remote was created last, which is a wrong-person defect in a social feature */
assert.match(place, /const stack=stackValue\(x,y,z,camera,/, 'the stacking value comes from stackValue, which orders by depth at sub-unit resolution and breaks an exact tie by id');
assert.match(place, /tag\.el\.style\.zIndex=stack;/, 'the plate and the hit target share one stacking value, so the name you see and the target you tap are the same player when two overlap');
assert.match(place, /h\.style\.zIndex=stack;/, 'and the hit target takes it rather than computing its own');
assert.ok(!/appendChild\(hit\)[\s\S]{0,200}zIndex/.test(app.slice(0, app.indexOf('function placeNameTag('))), 'the order is set at placement time, not once at creation, because the bodies move');

/* #1424y the door is placed from the UNCLAMPED projection, so it sits on the body it belongs to rather than on the spot the plate
   was pushed to. anchorX is the projection; px is that anchor after the 48px clamp. */
assert.ok(place.indexOf('showHit(anchorX,anchorY)') < place.indexOf('const px='), 'the door is placed from the raw projection, before the plate is clamped');

/* #1424y the door goes with the player: a hit element outliving its remote would open a card for someone who is not there */
assert.match(app, /R\.tag\.el\.remove\(\); if \(R\.hit\) R\.hit\.remove\(\)/, 'the hit element is removed with the tag when the remote leaves the city');

/* #1424y the structural reason, recorded where the element is created: two of the five returns in placeNameTag are about the body
   and three are about the plate, and one function answering both is what let the door be deleted along with the plate */
/* #1585 SWEEP, deleted: this matched a COMMENT. What it used to claim: that the structural reason for the tag/door defect - two
   of placeNameTag's five returns being about the body and three about the plate - is written down where the element is created.
   The removal itself is pinned on the line above, on the code. */

/* the ordering that makes lane exhaustion safe, which nothing else protects: controls claim their lanes first, then remotes are
   walked NEAREST FIRST, so a player loses their name to chrome and never to a farther player. A future re-sort would break it
   silently, so it is pinned here. */
const controlsAt = app.indexOf("for(const id of ['world-connection'");
const boundsAt = app.indexOf('occupied.push(...labelControlBounds())');
const orderedAt = app.indexOf('const ordered=[...remotes.entries()]');
assert.ok(controlsAt > 0 && boundsAt > controlsAt && orderedAt > boundsAt, 'controls claim their lanes before any remote is placed');
/* the sort is one statement, so its end is the end of its line - not a guessed length */
const orderedLine = app.slice(orderedAt, app.indexOf('\n', orderedAt));
assert.ok(orderedLine.includes('distanceToSquared(camera.position)'), 'and remotes are walked nearest-first, so lane exhaustion never drops a near name for a far one');
assert.ok(orderedLine.includes('localeCompare'), 'with the id as the tie-break, so the order is stable between frames');

/* the target is big enough to hit and cannot be mistaken for a second chip */
assert.match(css, /\.lk-tag-hit \{[^}]*width: 44px; height: 44px;[^}]*display: none;/, 'the hit is a 44px target that is invisible until placed');
assert.match(css, /\.lk-tag-hit \{[^}]*background: transparent/, 'and it draws nothing, so it never reads as a second name');

console.log('tag door: the body stays tappable when the plate is hidden by layout, and only then');
