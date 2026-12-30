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
  /* #1532 the row no longer appends the secondary controls to the li, so the read ends where the row now ends */
  /* #1541 mute holds the open slot now and the star is behind the disclosure, so the row is built by this call */
  const starEnd = app.indexOf('li.append(mb, more, extra);', starAt);
  assert.ok(starEnd > starAt, 'the star handler still ends where this test expects it');
  const star = app.slice(starAt, starEnd);
  assert.ok(!/friend-accept/.test(star), 'the star never accepts on anyone else behalf');
  /* #1530 the device list moved from the voice panel into the people sheet; the property is the same one, asserted where the code is */
  const render = app.slice(app.indexOf('async function starredRows'), app.indexOf('\nfunction ', app.indexOf('async function starredRows') + 10));
  assert.ok(!/friend-request/.test(render), 'drawing the saved rows must not turn them into requests');
  const sheet = app.slice(app.indexOf('async function openFriends'), app.indexOf('\nfunction ', app.indexOf('async function openFriends') + 10));
  assert.match(sheet, /textContent = 'Starred'/, 'the device list is not called Friends any more');
  assert.match(sheet, /not a friend request, and the person listed was not told/, 'and it says so where the rows are');
});
