/* #570 a small list, not a framework: the sentences in the panel and the toasts that make a factual claim, each pinned next
   to the fact in the code that makes it true. If the fact goes away, this fails and somebody has to re-read the sentence
   before a player does. Every claim here was measured on 15 Dec; anything that cannot be pinned to a key, a route or a
   stored fact is deliberately not in this list. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const elysium = readFileSync(new URL('../public/elysium.js', import.meta.url), 'utf8');
const copy = app + html;

const claims = [
  {
    sentence: 'Stamps are kept with this explorer.',
    fact: 'the server stores stamps per player id and hands them back to an authenticated caller, and the client seeds them',
    holds: /CREATE TABLE IF NOT EXISTS stamps \(player_id text not null, city text not null/.test(server)
        && /stampedCities\(playerId\)/.test(server)
        && /seedPassport\(r\.player\)/.test(app)
  },
  {
    sentence: 'Mint one on X Layer to keep them across devices.',
    fact: 'the on-chain stamps are read from the connected wallet, so the same wallet on another device sees them',
    holds: /function stampsOf\(address player\)/.test(elysium) && /stampsOf\(account\)/.test(elysium)
  },
  {
    sentence: 'Sign in with an email to get the explorer itself back on another phone.',
    fact: 'email sign-in exists as a link and a recover route, and nothing recovers a player by wallet alone',
    holds: /privy\/verify/.test(app) || /privy\/verify/.test(server)
  },
  {
    sentence: 'Travelers met reset when you refresh.',
    fact: 'travelers are client-only: found in this page and never seeded from the server',
    holds: /_travFound\[state\.city\]/.test(app) && !/seedTrav|travFound = r\.player/.test(app)
  },
  {
    sentence: 'Their invite has expired. They were last in ',
    fact: 'the fallback reads the city from the public player route and refuses anyone not seen in 30 days',
    holds: /recent/.test(server) && /boundedRead\('\/players\/' \+ encodeURIComponent\(id\)\)/.test(app) && /p\.player\.recent !== false/.test(app)
  }
];

for (const c of claims) {
  test('the sentence and its fact stay together: ' + c.sentence.trim(), () => {
    assert.ok(copy.includes(c.sentence), 'the sentence is gone from the panel or the page: ' + c.sentence);
    assert.ok(c.holds, 'the fact behind it changed, so the sentence needs re-reading: ' + c.fact);
  });
}

test('no sentence claims a stamp is lost on refresh', () => {
  assert.ok(!/(stamps?|landmark stamps?)[^.]{0,80}reset when you refresh/i.test(copy), 'the old false sentence is back');
});
