// #41 Stage events panel: a failed load shows a short line and a Retry control; an empty list stays plain text.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const statesUrl = new URL('../public/events-states.js', import.meta.url);
const {
  eventsStatus,
  EVENTS_LOAD_ERROR,
  EVENTS_EMPTY,
  EVENTS_NO_STAGE,
  EVENTS_BOARD_EMPTY,
  EVENTS_BOARD_ERROR,
} = await import('data:text/javascript;base64,' + Buffer.from(fs.readFileSync(statesUrl)).toString('base64'));

function createDocument() {
  const make = (tag) => {
    const node = {
      tagName: tag.toUpperCase(),
      className: '',
      textContent: '',
      type: '',
      onclick: null,
      children: [],
      attrs: {},
      setAttribute(name, value) { node.attrs[name] = String(value); },
      append(...kids) { node.children.push(...kids); },
    };
    return node;
  };
  return { createElement: make };
}

function walk(node, hit) {
  hit(node);
  for (const child of node.children || []) walk(child, hit);
}

function buttons(node) {
  const found = [];
  walk(node, (n) => { if (n.tagName === 'BUTTON') found.push(n); });
  return found;
}

function note(node) {
  let text = '';
  walk(node, (n) => { if (n.tagName === 'P') text = n.textContent; });
  return text;
}

test('a failed load is a short status and a Retry button that reloads', () => {
  const doc = createDocument();
  let loads = 0;
  const row = eventsStatus(doc, { message: EVENTS_LOAD_ERROR, onRetry: () => { loads += 1; } });
  assert.equal(note(row), 'Shows could not load.');
  assert.ok(note(row).length <= 40, 'error copy stays short');
  const [retry] = buttons(row);
  assert.ok(retry, 'Retry button is present');
  assert.equal(buttons(row).length, 1);
  assert.equal(retry.textContent, 'Retry');
  assert.equal(retry.type, 'button');
  assert.equal(retry.className, 'lk-events-retry');
  assert.equal(retry.className.includes('lk-badge'), false);
  assert.equal(row.children[0].attrs.role, 'status');
  retry.onclick();
  retry.onclick();
  assert.equal(loads, 2, 'each Retry press reloads the list');
});

test('an empty list is a short plain message and offers no control', () => {
  const doc = createDocument();
  for (const message of [EVENTS_EMPTY, EVENTS_NO_STAGE, EVENTS_BOARD_EMPTY]) {
    const row = eventsStatus(doc, { message });
    assert.equal(note(row), message);
    assert.ok(message.length <= 40, message);
    assert.equal(buttons(row).length, 0);
    assert.equal(JSON.stringify(row).includes('lk-badge'), false);
  }
  const boardError = eventsStatus(createDocument(), {
    message: EVENTS_BOARD_ERROR,
    onRetry() {},
  });
  assert.equal(note(boardError), 'Other cities could not load.');
  assert.equal(buttons(boardError)[0].textContent, 'Retry');
});

test('renderEvents and evAllRender use the states, and the retry is 44px at the end of the stylesheet', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
  const all = app.slice(app.indexOf('async function evAllRender'), app.indexOf('async function renderEvents'));
  const render = app.slice(app.indexOf('async function renderEvents'), app.indexOf('let travelSeq'));
  assert.ok(all.length > 80 && render.length > 80, 'both functions were found');
  assert.match(all, /EVENTS_BOARD_ERROR/);
  assert.match(all, /EVENTS_BOARD_EMPTY/);
  assert.match(all, /onRetry: \(\) => \{ if \(!current \|\| current\(\)\) renderEvents\(\); \}/);
  assert.match(render, /EVENTS_LOAD_ERROR/);
  assert.match(render, /EVENTS_EMPTY/);
  assert.match(render, /EVENTS_NO_STAGE/);
  assert.match(render, /onRetry: \(\) => \{ if \(current\(\)\) renderEvents\(\); \}/);
  assert.doesNotMatch(all, /pushToast|alert\(|confirm\(|showModal|<dialog|lk-badge/);
  assert.doesNotMatch(render.slice(render.indexOf('catch {'), render.indexOf('if(!current()')), /pushToast|alert\(|confirm\(|showModal|<dialog|lk-badge/);
  const states = fs.readFileSync(statesUrl, 'utf8');
  assert.equal(states.includes('lk-badge'), false);

  const at = css.lastIndexOf('/* #41 ');
  assert.ok(at > css.length * 0.85, 'the events override is at the end of style.css');
  const tail = css.slice(at);
  assert.equal(css.slice(at + 1).includes('/* #41 '), false);
  assert.match(tail, /#panel-events \.lk-events-retry\{[^}]*\bheight:44px\b/);
  assert.match(tail, /\bmin-height:44px\b/);
  assert.equal(tail.includes('lk-badge'), false);
  assert.equal(/position:\s*fixed/.test(tail), false);
});
