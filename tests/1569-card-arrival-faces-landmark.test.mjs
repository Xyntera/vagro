/* #1569 the card visitor lands facing the landmark, and nobody else does.

   Measured on the arrival rig before this change: with the default yaw of pi the landmark projected to x=45 of 412 in mumbai,
   tokyo and amsterdam - in view, in every city, but 78% of the way to the left margin of the one screen a shared card asks a
   stranger to look at. After: x=206 of 412, the horizontal centre, at both 915 and 640, in all three cities.

   The properties that must hold together:
     1. a card landing turns the camera to the landmark's own bearing;
     2. it happens once per session, so a visitor who then crosses to another city arrives like anyone else;
     3. a player who came from nowhere in particular is untouched - the guard reads the card ref, not the city.
   Structural: the frame is a WebGL canvas and this suite has no renderer. The rig measures the pixels; this pins the rule. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf } from './support/read-source.mjs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const body = bodyOf(app, 'async function loadCityBody(');
const at = body.indexOf('if (_cardRef && !state._cardAimed && worldData && worldData.landmarkBase && player)');
assert.ok(at > 0, 'the landing aims the camera only for a card visitor, only once, only where there is a landmark to aim at');

const block = body.slice(at, body.indexOf('camera.position.set(cam.target.x', at));
assert.match(block, /state\._cardAimed = true;/, 'and marks the session as aimed');
assert.match(block, /cam\.yaw = bearingTo\(worldData\.landmarkBase\.x, worldData\.landmarkBase\.z\)/, 'to the landmark\'s own bearing, not to a hardcoded angle');

/* the pose is snapped after the turn: the first frame must be the turned one, not the sweep into it (#529) */
const poseAt = body.indexOf('camera.position.set(cam.target.x - Math.sin(cam.yaw)', at);
assert.ok(poseAt > at, 'the camera pose is written after the yaw changes, in the same step');

/* 2. ONCE. The flag is set in the same statement that reads it, and nothing clears it on a city change. */
assert.ok(!/state\._cardAimed = false/.test(app), 'nothing re-arms the aim inside a session');
assert.match(app, /let _inviteRef = '', _cardRef = ''/, 'the card ref is the session-scoped value the guard reads');

console.log('1569 card arrival: faces the landmark, once, card visitors only');
