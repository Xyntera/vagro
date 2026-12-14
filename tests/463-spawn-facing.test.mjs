/* The player spawns facing down the city, away from the camera, not at it.

   Main, 7:04pm: "The avatar is facing the camera in all four frames ... So the spawn orientation is 180 degrees from where it
   should be: a player who lands facing the camera is looking at himself with the city at his back, and pressing forward walks
   him toward the lens." spawnPlayer built the avatar with a hard 0, which faces +z whatever the camera is doing; the camera
   rests behind the player along cam.yaw, so a player at 0 faces the lens whenever cam.yaw is not 0.

   This is a source assertion, and it can only see the line, not the frame. The frame is checked on the live URL. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const at = app.indexOf('function spawnPlayer(');
assert.ok(at > 0, 'spawnPlayer is still in app.js');
const body = app.slice(at, at + 900);

assert.ok(/player\s*=\s*\{[^}]*dir:\s*cam\.yaw/.test(body), 'the player is built facing where the camera looks: dir comes from cam.yaw, not 0. body starts: ' + body.slice(0, 220));
assert.ok(!/player\s*=\s*\{[^}]*dir:\s*0\b/.test(body), 'and not with a hard 0, which faces the lens');
