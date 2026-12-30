/* #1416 The credits paragraph said three things the same panel contradicts.

   Read on the live build at 390 px in the Help panel, as a first-timer sees it, every string with its tag and id:
     - the credits paragraph said the voice beta lets "others in the room ... see your IP address", while the voice how-to
       two elements above it says audio goes through LiveKit Cloud and "other players cannot see your network IP address
       (LiveKit can)". One of the two had to be wrong, and it is the credits line: LiveKit relays the audio, so a player never
       learns another player's address from it.
     - it listed "text chat" as not included, while the line directly above it says "the Chat button opens global and area
       text rooms", and the Chat button is in the menu.
     - it listed "friend lists" as not included, while the menu's Friends button renders one (friendsRender, app.js 2349,
       kept in localStorage under lk.friends with no server storage).

   The fix states what each thing actually is: LiveKit relays so players cannot see addresses, text rooms are included, and
   the friends list is included but kept on the device only. What is genuinely absent stays named: Google sign-in, and a
   friend list stored on the server.

   WHAT THIS TEST CANNOT SEE: it proves the shipped sentences do not contradict each other or the controls they describe. It
   cannot prove the claims are true of the world - whether LiveKit really hides addresses, or whether localStorage is really
   the only place a friend is written, are facts about LiveKit and about friendsGet, and this test reads them as sources
   rather than testing them. A green run here means the panel is consistent, not that the architecture is as described. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const html = readFileSync(fileURLToPath(new URL('../public/index.html', import.meta.url)), 'utf8');
const app = readFileSync(fileURLToPath(new URL('../public/app.js', import.meta.url)), 'utf8');
const server = readFileSync(fileURLToPath(new URL('../server.js', import.meta.url)), 'utf8');

/* the <p> that contains a needle, cut at its own tags so it cannot end mid-sentence */
function para(needle) {
  const at = html.indexOf(needle);
  assert.ok(at > 0, 'the paragraph carrying "' + needle + '" exists');
  const open = html.lastIndexOf('<p', at), close = html.indexOf('</p>', at);
  assert.ok(open > 0 && close > open, 'the paragraph has both of its tags');
  return html.slice(open, close);
}

const credits = para('Not included:');
const voiceHow = para('How voice works');

test('the credits paragraph does not claim players can see each other\'s address', () => {
  assert.doesNotMatch(credits, /others in the room can see your IP/i,
    'the voice how-to says LiveKit relays and players cannot see addresses; the credits line cannot say the opposite');
  assert.match(voiceHow, /cannot see your network IP address/i, 'and the how-to is still the one that says it');
  assert.match(credits, /LiveKit Cloud, so other players cannot see your IP address/i,
    'the credits line says why, so a reader of either one gets the same answer');
});

test('the credits paragraph does not call text chat absent', () => {
  const notIncluded = credits.slice(credits.indexOf('Not included:'));
  assert.doesNotMatch(notIncluded, /text chat/i, 'the same panel says the Chat button opens global and area text rooms');
  assert.match(credits, /global and area text rooms/, 'and the included list names them');
});

test('the credits paragraph says where a friend list lives', () => {
  /* two lists exist and the paragraph names both: server.js 1824 stores one in each player's facts (request, accept,
     decline, remove, by exact username), and friendsRender keeps a second one on the device for the online dot and city. A
     first draft of this fix said the server list was absent; the route check below is what caught it, which is why it is a
     positive assertion now rather than a claim about what is missing. */
  const notIncluded = credits.slice(credits.indexOf('Not included:'));
  assert.doesNotMatch(notIncluded, /friend lists/i, 'the menu has a Friends button that renders a list');
  assert.match(credits, /friends by exact username with the list saved on the server/, 'the server list is named as included');
  assert.match(credits, /plus a list kept on this device/, 'and the device list is named beside it, not instead of it');
  assert.ok(/\[\s*'friends', 'friend-request', 'friend-accept'/.test(server), 'the server route the sentence describes is still there');
});

test('the controls the paragraph describes still exist', () => {
  /* a canary for the whole file: if the panel or the friends renderer moves, this test says so instead of passing on strings
     that no longer describe anything */
  assert.ok(html.includes('id="btn-chat"'), 'the Chat button is still in the menu');
  /* #1530 the device list moved out of the voice panel and into the people sheet, so the canary follows it: the paragraph still
     describes a real second list, it just lives in the sheet now */
  assert.ok(/fr-starred/.test(app), 'the device list still has a home, in the people sheet');
  assert.ok(!/id="friends-box"/.test(html), 'and the old box in the voice panel is gone with it');
  assert.ok(/localStorage\.setItem\('lk\.friends'/.test(app), 'and a friend is still written to this device only');
  assert.ok(/api\('\/players\/' \+ id \+ '\/friends'\)/.test(app), 'and the sheet reads the server list, so the paragraph is describing a real list');
});
