/* #517 the sending end of invite attribution. #516 made a ?ref= attribute a join; nothing produced one.

   What a player could already do: the HUD has an Invite button and the panel behind it has Share link and Copy link. What
   that link was: https://www.vagro.xyz/?invite=<code>, the ten-minute co-presence code and nothing else - so it could get
   a friend standing next to you and could not attribute the join of anyone who arrived later, which is the join that
   matters. Two hops were also dropping the query entirely: the bare domain is the landing page, every way in from there is
   a bare /play link, and the landing page did not carry the query across. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const landing = readFileSync(new URL('../public/landing.html', import.meta.url), 'utf8');

/* 1. the link the player shares carries their player id as well as the code */
const line = app.split('\n').find(l => l.includes("_inviteLink = 'https://"));
assert.ok(line, 'the invite link is still built in one place');
assert.match(line, /'&ref=' \+ encodeURIComponent\(state\.account\.playerId\)/, 'the link carries the inviter id: ' + line.trim().slice(0, 140));
assert.match(line, /\?invite=' \+ encodeURIComponent\(r\.code\)/, 'and still carries the ten-minute code, so the live invite still works');

/* 2. the landing page carries the query onto /play, which is the only way in from the bare domain */
assert.match(landing, /document\.querySelectorAll\('a\[href="\/play"\]'\)/, 'the landing page rewrites its /play links');
assert.match(landing, /a\.setAttribute\('href','\/play'\+q\)/, 'with the incoming query attached');

/* 3. the receiving end still reads it (#516), so the two halves meet */
assert.match(app, /String\(qs\.get\('ref'\) \|\| ''\)/, 'the join still captures ?ref='); /* #548 the same query string is read once, for ref and for card */
assert.match(app, /invite: _inviteLinkCode \|\| ''/, 'and still sends it, as the link code (#563)');

/* 4. nothing new was added to the UI: the button and its panel are the ones that were already there */
const ids = ['btn-invite', 'invite-panel', 'invite-share', 'invite-copy'];
for (const id of ids) assert.ok(readFileSync(new URL('../public/index.html', import.meta.url), 'utf8').includes('id="' + id + '"'), 'still one action, already in the HUD: ' + id);
console.log('invite sending end: ok');
