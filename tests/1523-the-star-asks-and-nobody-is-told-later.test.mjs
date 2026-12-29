/* #1523 The star wrote a private row into lk.friends and told nobody: a player who tapped "Friend" reasonably believed the other
   person had agreed, and the other person never heard about it. It sends a real request through the route that already exists now,
   the accept stays the other player's act, and the old rows are not replayed as requests - nobody is told today that they were
   added months ago by a tap they never saw. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

test('#1523 the star sends a request and shows the server\'s answer', () => {
  const at = app.indexOf("fb.onclick = async () =>");
  assert.ok(at > 0, 'the star handler is found');
  const handler = app.slice(at, app.indexOf('li.appendChild(mb)', at));
  assert.match(handler, /\/friend-request/, 'the star asks the server');
  assert.ok(!/friendsSet\(/.test(handler), 'and does not save a private row instead');
  assert.match(handler, /status === 'requested'/, 'the label is the server\'s answer');
  assert.match(handler, /status === 'friends' \|\| r\.status === 'already friends'/, 'and so is "friends", once the other player accepted');
});

test('#1523 nothing auto-accepts, and the old rows are not replayed', () => {
  const starAt = app.indexOf('fb.onclick = async () =>');
  const star = app.slice(starAt, app.indexOf('li.appendChild(mb)', starAt));
  assert.ok(!/friend-accept/.test(star), 'the star never accepts on anyone else behalf');
  const render = app.slice(app.indexOf('async function friendsRender'), app.indexOf('\nfunction ', app.indexOf('async function friendsRender') + 10));
  assert.ok(!/friend-request/.test(render), 'drawing the saved rows must not turn them into requests');
  assert.match(render, /textContent = 'Starred'/, 'the device list is not called Friends any more');
  assert.match(render, /not a friend request, and the person listed was not told/, 'and it says so where the rows are');
});
