/* #1593 THE STRIP HAS TO SAY WHICH THING IS ON MAINNET, AND THE HERO STAT IS NOT A DASH.
   The token is deployed on X Layer mainnet (chainId 196, verified on chain) and the game's contracts sit on X Layer testnet
   (window.__CHAIN chainId 1952). The strip read "VAGRO on X Layer mainnet", which a visitor reads as the product being on
   mainnet - the one claim on that page that could cost someone real money. This pin runs the page's own strip code against a
   stubbed window.__CHAIN and asserts the rendered label scopes the claim to the token, and that the chain name comes from the
   server's record rather than a string in the file. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../public/landing.html', import.meta.url), 'utf8');

function node() {
  return { textContent: '', title: '', href: '', style: {}, hidden: true, children: [], appendChild(n) { this.children.push(n); }, setAttribute() { }, addEventListener() { }, focus() { }, select() { }, removeAttribute() { } };
}

function runStrip(chain) {
  const at = html.indexOf("var bar = document.getElementById('ca-bar');");
  assert.ok(at > 0, 'the page still fills the contract strip');
  /* the strip is a nested IIFE that closes over `C` from the outer one, so C is passed in rather than sliced around */
  const start = html.lastIndexOf('(function', at);
  const end = html.indexOf('})();', at) + 5;
  const block = html.slice(start, end);
  const els = {};
  const document = {
    getElementById: id => (els[id] = els[id] || node()),
    querySelectorAll: () => [],
    body: { classList: { add() { }, remove() { }, toggle() { } } },
  };
  const window = { __CHAIN: chain, innerWidth: 1280 };
  // eslint-disable-next-line no-new-func
  new Function('document', 'window', 'innerWidth', 'C', block)(document, window, 1280, chain);
  return els;
}

const chain = {
  chainId: 1952, chainName: 'X Layer testnet', explorer: 'https://explorer.test',
  contracts: {}, token: { address: '0x5e8c57ab8dcd6aa95201e294853e8b718293e3a1', symbol: 'VAGRO', chainName: 'X Layer mainnet', launcher: 'https://xeno.cash/token/0x5e8c' },
};

test('the strip scopes the mainnet claim to the token', () => {
  const els = runStrip(chain);
  const label = els['ca-sym'].textContent;
  assert.match(label, /VAGRO/, 'the symbol is shown');
  assert.match(label, /token live on X Layer mainnet/, 'the label says the TOKEN is on mainnet, got: ' + label);
  assert.ok(!/^VAGRO on /.test(label), 'the strip no longer says the product is on mainnet: ' + label);
});

test('the chain name comes from the server record, not from the file', () => {
  const other = JSON.parse(JSON.stringify(chain));
  other.token.chainName = 'Somewhere Else';
  const els = runStrip(other);
  assert.match(els['ca-sym'].textContent, /token live on Somewhere Else/, 'a different chain name in the record changes the label');
});

test('the hero stat is out of the row until the number arrives', () => {
  assert.match(html, /<div id="st-f-row" style="display:none">/, 'the founders stat starts hidden');
  assert.ok(!/<b id="st-f">-<\/b>/.test(html), 'no dash placeholder is rendered in the hero');
  assert.match(html, /var sfr = document\.getElementById\('st-f-row'\); if \(sfr\) sfr\.style\.display = '';/, 'the stat is revealed only when the count is known');
});

/* #1600 THE LAUNCHER CANNOT DISAGREE WITH THE ADDRESS. Both were typed literals in chain-config.js, so a redeploy that edited
   the address and missed the launcher would show the new token in the strip while the launch link opened the old one - stale
   beside fresh, and invisible in a screenshot because the launcher is a link. The launcher is built from the address now, and
   this pin holds both halves of that: the module's own values agree, and the address appears exactly once in the file so there
   is no second copy to drift. */
import { createRequire } from 'node:module';
const require_ = createRequire(import.meta.url);
const cfg = require_('../chain-config.js');
const cfgSrc = fs.readFileSync(new URL('../chain-config.js', import.meta.url), 'utf8');

test('the launcher is built from the token address', () => {
  const a = cfg.TOKEN.address;
  assert.ok(/^0x[0-9a-fA-F]{40}$/.test(a), 'the token address is a 20-byte hex address, got: ' + a);
  assert.equal(cfg.TOKEN.launcher, 'https://xeno.cash/token/' + a, 'the launcher opens the token this file publishes');
});

test('the address appears once in the config, so there is no second copy to drift', () => {
  const hits = cfgSrc.split(cfg.TOKEN.address).length - 1;
  assert.equal(hits, 1, 'the address is typed once in chain-config.js, got ' + hits + ' occurrences');
});
