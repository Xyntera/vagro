/* #1583k He reported: the destination banner overlaps the Menu button and the Menu is unclickable until the banner clears.
   Measured at 390x844: the Menu occupies x 313-378, y 60-104; the banner spanned the full row from x 12 to x 378 at y 66-120,
   so it sat on top of the button. A banner that blocks a control is a control you do not have.
   This pins the geometry, not a screenshot: the banner stops short of the Menu's column, and the Menu is stacked above every
   canvas overlay so no future banner can cover it. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

/* the rule is read by property, not by declaration order: swapping two declarations with no layout effect must not turn the
   suite red, because a false red is how a real red gets ignored. */
function declarations(selector) {
  const re = new RegExp(selector.replace(/[#.]/g, m => '\\' + m) + '\\s*\\{([^}]*)\\}', 'g');
  const out = [];
  let m;
  while ((m = re.exec(css))) out.push(m[1]);
  return out;
}
const props = block => {
  const o = {};
  for (const part of block.split(';')) {
    const k = part.indexOf(':');
    if (k > 0) o[part.slice(0, k).trim()] = part.slice(k + 1).trim();
  }
  return o;
};

/* the narrow-screen rule that puts the banner in the top lane: top 66, and a right inset that clears the Menu's column */
const bannerBlocks = declarations('#map-marker').map(props).filter(p => p.top === '66px');
assert.ok(bannerBlocks.length, 'the top-lane banner rule exists');
for (const p of bannerBlocks) {
  const right = Number(String(p.right || '').replace('px', ''));
  assert.ok(Number.isFinite(right) && right >= 90, 'the banner stops short of the Menu column (right ' + p.right + '; the Menu is 65px wide plus its 12px edge)');
}

/* and the Menu outranks the banner's stacking level */
const menuBlocks = declarations('#btn-menu').map(props).filter(p => p['z-index']);
assert.ok(menuBlocks.length, 'the Menu carries its own stacking level');
for (const p of menuBlocks) {
  assert.ok(Number(p['z-index']) > 14, 'the Menu sits above the destination banner (z ' + p['z-index'] + ' vs 14)');
}
console.log('destination banner clears the menu: ok');
