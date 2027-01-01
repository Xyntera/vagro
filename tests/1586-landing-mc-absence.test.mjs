/* #1586 THE ABSENCE RULE ON THE MARKETING PATH.
   #1585 taught the Hub board that an absent value is silence, not a sentence. The landing page's token strip kept printing
   "mc unavailable" for any row without a market cap, and OKB's row is mcUsd: null by construction, so the strip printed it for
   OKB permanently - live on vagro.xyz while the board was clean.
   THIS PIN RUNS THE PAGE'S OWN CODE against a stubbed DOM and a stubbed /api/hub/prices, rather than matching a string in the
   source: a pin on the literal goes green the moment someone rebuilds the same sentence from pieces, which is exactly how the
   #1118 pin failed. What is asserted is the rule - a card for a row with no market cap carries no market-cap text at all, and a
   card for a row that has one still carries it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../public/landing.html', import.meta.url), 'utf8');
const start = html.indexOf("(function(){var el=document.getElementById('hubtok')");
const endMarker = 'setInterval(load,60000)})();';
const end = html.indexOf(endMarker, start);
assert.ok(start > 0 && end > start, 'the landing page still carries the hub token strip script');

const snippet = html.slice(start, end + endMarker.length);

function mkNode() {
  return { className: '', textContent: '', children: [], style: { setProperty() { } }, appendChild(n) { this.children.push(n); } };
}

async function run(rows) {
  const host = mkNode();
  const document = { getElementById: id => (id === 'hubtok' ? host : null), createElement: () => mkNode() };
  const fetch = async () => ({ json: async () => ({ tokens: rows }) });
  const setInterval = () => 0;
  // eslint-disable-next-line no-new-func
  new Function('document', 'fetch', 'setInterval', snippet)(document, fetch, setInterval);
  await new Promise(r => setTimeout(r, 25));
  return host.children;
}

const texts = card => {
  const out = [];
  const walk = n => { if (n.textContent) out.push(n.textContent); (n.children || []).forEach(walk); };
  walk(card);
  return out;
};

test('a token with no market cap carries no market-cap text', async () => {
  const cards = await run([
    { sym: 'OKB', name: 'OKB \u00b7 X Layer gas', usd: 90.43, change24hPct: 1.5, mcUsd: null },
  ]);
  assert.equal(cards.length, 1);
  const t = texts(cards[0]);
  assert.ok(t.includes('$OKB'), 'the strip still draws the symbol');
  assert.ok(t.includes('$90.430'), 'the strip still draws the price');
  for (const line of t) {
    assert.ok(!/mc/i.test(line), 'no market-cap line for a row without one, found: ' + JSON.stringify(line));
    assert.ok(!/unavailab/i.test(line), 'no placeholder sentence for an absent value, found: ' + JSON.stringify(line));
  }
});

test('a token with a market cap still shows it', async () => {
  const cards = await run([
    { sym: 'MONTRA', name: 'X Layer', usd: 0.0112, change24hPct: 2.1, mcUsd: 1234567 },
  ]);
  const t = texts(cards[0]);
  assert.ok(t.some(l => /^MC \$1\.23M$/.test(l)), 'the market cap line is still drawn when there is one, got: ' + JSON.stringify(t));
});

test('the strip is not empty when every row is missing a market cap', async () => {
  const cards = await run([
    { sym: 'OKB', name: 'OKB \u00b7 X Layer gas', usd: 90.43, change24hPct: 1.5, mcUsd: null },
    { sym: 'ICE', name: 'Iceberg', usd: 0.000095, change24hPct: -0.4, mcUsd: null },
  ]);
  assert.equal(cards.length, 2);
  for (const c of cards) assert.ok(texts(c).length >= 3, 'a card with no market cap still has its symbol, name and price');
});
