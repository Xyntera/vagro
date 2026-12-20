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
    sentence: 'Mint one on Elysium to keep them across devices.',
    fact: 'a stamp is WRITTEN on chain by the connected wallet and read back from the same wallet, so the sentence needs both halves',
    holds: /function stampsOf\(address player\)/.test(elysium) && /stampsOf\(account\)/.test(elysium)
        && /function stamp\(uint8 cityId\)/.test(elysium) && /c\.stamp\(cityId\)/.test(elysium)
  },
  {
    /* #1403 the sentence now names where the email is added, so the fact has two halves: the email is linked to a player id and
       looked up on the way back, and the menu is where a player without one adds it. Either half going away makes it false. */
    sentence: 'Add your email in the menu to get the explorer itself back on another phone.',
    fact: 'the email is LINKED to a player id and looked up on the way back, and the menu panel is where an explorer without one adds it',
    holds: /async privyLinkOfPlayer\(playerId\)/.test(server) && /async getPrivyLink\(privyId\)/.test(server)
        && /privy\/verify/.test(server)
        && /id="acct-sub">Add your email so you can get this explorer back on any phone/.test(html)
        && /id="acct-tab-link"/.test(html)
  },
  {
    sentence: 'Travelers met reset when you refresh.',
    fact: 'travelers are client-only: found in this page and never seeded from the server',
    holds: /_travFound\[state\.city\]/.test(app) && !/seedTrav|travFound = r\.player/.test(app)
  },
  {
    sentence: 'The world is where you left\\u00a0it.',
    fact: 'the card is only shown once the server answers with that same player (a saved id alone is not proof), and its one tap restores that account rather than creating a new one',
    holds: /const acc = loadAccount\(\);/.test(app)
        && /fetch\('\/api\/players\/' \+ encodeURIComponent\(acc\.playerId\)/.test(app)
        && /resumable = !!\(j && j\.player && j\.player\.id === acc\.playerId\)/.test(app)
        && /if \(!resumable\) return;/.test(app)
        && /head\.textContent = 'The world is where you left\\u00a0it\.'/.test(app)
        && /\$\('ob-join'\)\.textContent = 'Continue adventure';/.test(app)
        && /if \(acc && acc\.playerId\) \{\s*state\.account = acc;/.test(app)
        && /setPoints\(acc\.points \|\| 15\);/.test(app)
  },
  {
    sentence: 'Their invite has expired. They were last in ',
    fact: 'the fallback reads the city from the public player route and refuses anyone not seen in 30 days',
    holds: /const recent = seen > 0 && Date\.now\(\) - seen < 30 \* 86400000;/.test(server) && /recent,/.test(server)
        && /boundedRead\('\/players\/' \+ encodeURIComponent\(id\)\)/.test(app) && /p\.player\.recent !== false/.test(app)
  }
];

/* The other way this sentence can be false: a brand-new player shown the card that says the world remembers them, when it
   has never met them. The branch is gated on a saved account, and this pins the gate itself rather than trusting the read. */
test('the returning card is not shown to a player whose save the server does not answer for', () => {
  const i = app.indexOf('/* #587 the returning card is a claim');
  assert.ok(i > 0, 'the returning-card gate exists');
  const end = app.indexOf('})(); }', i);
  assert.ok(end > i, 'the gate is one block');
  const block = app.slice(i, end);
  assert.match(block, /if \(acc && acc\.playerId\) \(async \(\) => \{/, 'the gate is a saved id AND a read');
  const readAt = block.indexOf("fetch('/api/players/'");
  const claimAt = block.indexOf("head.textContent = 'The world is where you left\\u00a0it.'");
  assert.ok(readAt > 0 && claimAt > readAt, 'the copy sits after the read, so an unproven save never shows it');
  assert.match(block, /if \(!resumable\) return;/, 'and a save the server does not answer for leaves the new-player card');
  assert.ok(!/head\.textContent = 'The world is where you left/.test(app.slice(0, i)), 'no earlier line sets that copy for everyone');
});

for (const c of claims) {
  test('the sentence and its fact stay together: ' + c.sentence.trim(), () => {
    assert.ok(copy.includes(c.sentence), 'the sentence is gone from the panel or the page: ' + c.sentence);
    assert.ok(c.holds, 'the fact behind it changed, so the sentence needs re-reading: ' + c.fact);
  });
}

/* The strings a player can actually read. A global scan for string literals is not usable here: one apostrophe inside a
   double-quoted string and the matcher swallows half the file. Instead, take the two shapes that put text on screen - a
   toast, and an assignment to .textContent - as whole expressions, so a concatenation is scanned in full, and then take the
   text nodes out of the html. */
const strip = (src) => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');
const literalsIn = (expr) => [...expr.matchAll(/'((?:\\.|[^'\\])*)'|"((?:\\.|[^"\\])*)"|`((?:\\.|[^`\\])*)`/g)].map(m => m[1] ?? m[2] ?? m[3] ?? '');
const spokenCopy = () => {
  const src = strip(app);
  const out = [];
  for (const m of src.matchAll(/pushToast\(([^;]*?)\)\s*;/g)) out.push(...literalsIn(m[1]));
  for (const m of src.matchAll(/\.(?:textContent|innerHTML|innerText)\s*=\s*([^;]*);/g)) out.push(...literalsIn(m[1]));
  /* half the panel's rows are built with innerHTML and its labels with setAttribute, and a claim written into one of those
     is just as readable as a toast */
  for (const m of src.matchAll(/setAttribute\(\s*['"](?:aria-label|title)['"]\s*,\s*([^;]*?)\)\s*;/g)) out.push(...literalsIn(m[1]));
  for (const m of html.matchAll(/>([^<>]{8,300})</g)) out.push(m[1]);
  return out;
};

test('the scanner can see the sentence it was written for', () => {
  /* without this, a refactor that stops seeing concatenations would leave the negative below passing on nothing */
  const spoken = spokenCopy();
  assert.ok(spoken.some(t => /Stamps are kept with this explorer/.test(t)), 'the passport line is visible to the scanner');
  assert.ok(spoken.length > 40, 'the scanner found a plausible number of strings, not two: ' + spoken.length);
  /* and it can see inside an innerHTML row, which is where most of the panel is built */
  /* #595 the witness moved: 'District of' used to sit inside the travel row's innerHTML and now sits in a const the row reads,
     which the scanner does not scan - so it stopped proving anything about innerHTML. These strings only exist inside innerHTML
     expressions, so one of them is the witness now. */
  assert.ok(spoken.some(t => /lk-stamp|pts earned by everyone here|lk-live/.test(t)), 'the scanner can see an innerHTML row');
});

test('no sentence claims a stamp is lost on refresh, close or reload', () => {
  /* the shape, not the literal: "your stamps reset when you close the game" and "stamps do not survive a reload" both say
     the false thing and neither uses the old phrase */
  const bad = spokenCopy().filter(t => /stamps?/i.test(t)
    && /\b(reset|resets|lost|gone|cleared|disappear|not survive|do not survive)\b/i.test(t)
    && /\b(refresh|refreshing|reload|reloading|close|closing|session)\b/i.test(t));
  assert.deepEqual(bad, [], 'a string a player can read claims stamps are lost: ' + bad.join(' / '));
});

test('the three-part test would catch the old sentence', () => {
  const planted = 'Stamps reset when you refresh or close the game.';
  assert.ok(/stamps?/i.test(planted) && /\b(reset|resets|lost|gone|cleared)\b/i.test(planted) && /\b(refresh|reload|close|session)\b/i.test(planted));
});
