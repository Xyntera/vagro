// #37 icon buttons and panels: every HUD icon button has an accessible name,
// side panels are named dialogs, and Escape closes the open panel.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

function attr(tag, name) {
  const m = tag.match(new RegExp('\\b' + name + '="([^"]*)"'));
  return m ? m[1].trim() : '';
}
function textOf(fragment) {
  return fragment.replace(/<[^>]+>/g, ' ').replace(/&times;/gi, ' ').replace(/\s+/g, ' ').trim();
}
function accessibleName(button, doc) {
  const open = button.slice(0, button.indexOf('>') + 1);
  const by = attr(open, 'aria-labelledby');
  if (by) {
    const parts = by.split(/\s+/).map(id => {
      const hit = doc.match(new RegExp('id="' + id + '"[^>]*>([\\s\\S]*?)</'));
      return hit ? textOf(hit[1]) : '';
    }).filter(Boolean);
    if (parts.length) return parts.join(' ');
  }
  const label = attr(open, 'aria-label');
  if (label) return label;
  const text = textOf(button.slice(open.length, button.lastIndexOf('</')));
  if (text) return text;
  return attr(open, 'title');
}
function classList(open) {
  const m = open.match(/\bclass="([^"]*)"/);
  return m ? m[1].split(/\s+/) : [];
}

const buttons = [...html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/gi)].map(m => m[0]);

test('every button.lk-icon has an accessible name', () => {
  const icons = buttons.filter(b => classList(b.slice(0, b.indexOf('>') + 1)).includes('lk-icon'));
  assert.ok(icons.length >= 20, 'expected the HUD icon buttons, found ' + icons.length);
  for (const button of icons) {
    const name = accessibleName(button, html);
    assert.ok(name && /[A-Za-z]/.test(name), 'icon button has no name: ' + button.slice(0, 140));
  }
});

test('every button in the HUD markup has an accessible name', () => {
  // #143: icon-only buttons must carry a name in the markup itself, not only
  // after JS fills them in (wallet-badge gets its text at runtime).
  assert.ok(buttons.length >= 100, 'expected the HUD buttons, found ' + buttons.length);
  for (const button of buttons) {
    const name = accessibleName(button, html);
    assert.ok(name && /[A-Za-z]/.test(name), 'button has no accessible name: ' + button.slice(0, 140));
  }
});

test('script-built lk-icon buttons set an accessible name', () => {
  const creates = [...app.matchAll(/className=(['"])lk-icon\1/g)];
  assert.ok(creates.length >= 2, 'expected the recenter and scene-text icon buttons');
  for (const created of creates) {
    assert.match(app.slice(created.index, created.index + 700), /setAttribute\('aria-label'/);
  }
});

test('runtime-built colour swatches set an accessible name', () => {
  // #143 follow-up: the Look-panel skin/hair swatches are created by chipRow
  // at runtime, so the markup-only tests above cannot see them; each swatch
  // render callback must set an aria-label on the button it builds.
  for (const id of ['look-skins', 'look-haircolors']) {
    const at = app.indexOf(`chipRow($('${id}')`);
    assert.ok(at !== -1, 'missing chipRow call for ' + id);
    assert.match(app.slice(at, at + 400), /setAttribute\('aria-label'/, id + ' swatches have no aria-label');
  }
});

test('close and quick-move icon buttons have names', () => {
  const icons = buttons.filter(b => {
    const open = b.slice(0, b.indexOf('>') + 1);
    return classList(open).includes('lk-close') || b.includes('data-emote=') || b.includes('id="btn-moves"');
  });
  assert.ok(icons.length >= 20);
  for (const button of icons) {
    const name = accessibleName(button, html);
    assert.ok(name && /[A-Za-z]/.test(name), 'unnamed icon: ' + button.slice(0, 140));
  }
});

test('side panels are named dialogs', () => {
  const panels = [...html.matchAll(/<aside\b[^>]*class="[^"]*\blk-side\b[^"]*"[^>]*>/g)].map(m => m[0]);
  assert.ok(panels.length >= 15, 'expected the side panels, found ' + panels.length);
  for (const open of panels) {
    assert.match(open, /\brole="dialog"/, open);
    assert.match(open, /\baria-modal="true"/, open);
    const by = attr(open, 'aria-labelledby');
    assert.ok(by, 'dialog missing aria-labelledby: ' + open);
    assert.match(html, new RegExp('\\bid="' + by + '"'), 'missing label target ' + by);
    const name = accessibleName(open.replace(/>$/, '></aside>'), html);
    assert.ok(name && /[A-Za-z]/.test(name), 'dialog has no name: ' + by);
  }
});

test('tab order follows the screen: quick moves sit before the lower ride controls', () => {
  const hud = html.indexOf('class="lk-hud"');
  const emotes = html.indexOf('class="lk-emotes"');
  const ride = html.indexOf('id="ride-bar"');
  assert.ok(hud !== -1 && emotes !== -1 && ride !== -1);
  assert.ok(hud < emotes && emotes < ride, 'focus should move from the top HUD to quick moves, then the ride controls');
  assert.equal(html.indexOf('class="lk-emotes"'), html.lastIndexOf('class="lk-emotes"'));
});

test('Escape closes the open panel before world keys take over', () => {
  const esc = app.indexOf("e.key==='Escape'&&state.panel&&state.panel!=='none'");
  const owned = app.indexOf('if(worldInputOwned())return;');
  assert.ok(esc !== -1, 'missing Escape handler for the open panel');
  assert.ok(owned !== -1 && esc < owned, 'Escape must run before world shortcuts');
  assert.match(app.slice(esc, esc + 160), /setPanel\('none'\)/);
});
