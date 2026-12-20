/* #1404 a marked account is not a person in the room. #428 hides marked accounts from the world - the city count and the
   player list both filter them - but the chat room kept every sender, so one message from a rig was readable by every real
   player in it. The rule is the #428 one: the writer stamps the sender's marker and the reader drops it, and a marked reader
   still sees marked senders so two rigs can test a conversation with each other.

   Read the chat block and pin the two halves together. A test that pinned only the reader would pass with no writer (every
   message unmarked, nothing filtered); one that pinned only the writer would pass with no filter. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bodyOf, canary } from './support/read-source.mjs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const chat = bodyOf(server, "if (action === 'chat')");

test('the chat block was actually read', () => {
  canary(chat.length, 800, 'chat block length');
});

test('a stored message carries its sender marker', () => {
  assert.match(chat, /const m = \{[^}]*marked:\s*!!player\.testMarker/, 'the message no longer records whether its sender was a marked account');
});

test('a reader only sees a marked sender if the reader is marked too', () => {
  assert.match(chat, /const viewerMarked = !!player\.testMarker/, 'the reader does not work out whether it is marked');
  assert.match(chat, /m\.id > after && \(!m\.marked \|\| viewerMarked\)/, 'the room no longer filters a marked sender out for an unmarked reader');
});
