/* #1522 #1521 made `goal_done` the server's answer from kept_days against a fixed set, and left the panel drawing the client's own
   list - so a player could be shown a goal the server was not counting, which is the two-surface divergence moved rather than
   removed. The rows arrive with every ping now and the panel draws them. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const raw = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const app = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

test('#1522 the ping keeps the server rows and the panel draws them first', () => {
  assert.match(app, /state\._serverGoals = pr\.goals/, 'the reply is stored where the panel can read it');
  const start = app.indexOf('function renderGoals()');
  assert.ok(start > 0, 'renderGoals not found');
  const rest = app.slice(start + 10);
  const m = rest.search(/\nfunction /);
  const body = m > 0 ? app.slice(start, start + 10 + m) : app.slice(start);
  const server = body.indexOf('state._serverGoals');
  const client = body.indexOf('goalState()');
  assert.ok(server > 0, 'the panel reads the server rows');
  assert.ok(server < client, 'and reads them before the client list, which is only the pre-first-ping fallback');
  for (const field of ['g.label', 'g.n', 'g.need', 'g.done']) assert.ok(body.includes(field), 'the row is drawn from the server field ' + field);
});

test('#1522 the panel no longer claims progress is kept on the device when the server answered', () => {
  const start = app.indexOf('function renderGoals()');
  const rest = app.slice(start + 10);
  const m = rest.search(/\nfunction /);
  const body = m > 0 ? app.slice(start, start + 10 + m) : app.slice(start);
  const srvBranch = body.slice(0, body.indexOf('goalState()'));
  assert.ok(!/kept on this device/.test(srvBranch), 'the server branch must not tell the player the counts live on their device');
  assert.match(srvBranch, /Counted on the server/, 'it says where the number came from');
});
