/* #392 the join card must show the place the player will actually stand in. It did not: the pre-reveal player sat at a
   placeholder (-18, -105) while play starts them at the city's spawn (0, -17 in the hub), so the card previewed a spot
   nobody occupies - a wall and a slab of sky. The player is now moved to the reveal's own spawn coordinates as soon as the
   prebuild's world is in, so the card and the post-tap view are the same frame.
   This test fails on the build that shipped, where nothing moves the player before the reveal. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

/* the move happens while the card is up, once, and uses the same spawn function the reveal uses */
assert.ok(/if \(state\.stage === 'onboard' && player && worldData && worldData\.spawn && !state\._cardSpawn\)/.test(app),
  'the card-era move is gated on the card, the player and a built world, and runs once');
assert.ok(/const sp = firstRunSpawn\(worldData\.spawn\.x, worldData\.spawn\.z\);/.test(app),
  'it uses the same spawn point the reveal uses');
/* it moves the avatar rather than rebuilding it: rebuilding cost about 0.46 s of tap-to-playable in an A/B */
const block = app.slice(app.indexOf("if (state.stage === 'onboard' && player && worldData && worldData.spawn"), app.indexOf('updateCamera(dtRaw);'));
assert.ok(block.length > 100 && block.length < 900, 'the block under test is the block');
assert.ok(block.includes('player.x = sp[0]; player.z = sp[1];'), 'the avatar is moved');
assert.ok(!block.includes('spawnPlayer(sp[0], sp[1])'), 'and not rebuilt');
/* the reveal still spawns exactly as before, so the tap path is unchanged */
assert.ok(app.includes('if (!earlyHandedOff) spawnPlayer(sp[0], sp[1]);'), 'the reveal spawn is untouched');
console.log('the join card shows the real spawn: ok');
