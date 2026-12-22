/* An error after the response was sent must leave a record; an error before it must answer the client.

   WHY. The request wrapper's catch did nothing when headers were already on the wire - no response could be sent, so the error
   vanished. That is the one case where the client cannot be told, so it is the case where the log is the only record. And when
   headers were NOT sent, a send() that itself threw was swallowed by a bare `catch {}`, so the request ended with no response and
   nothing saying why. Both halves are named now, and the count is exported to /api/health because a log line dies with the dyno. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const start = server.indexOf('let RES_AFTER_SENT = 0;');
assert.ok(start > 0, 'the counter exists in the server');
const end = server.indexOf('\n}', server.indexOf('function reportRequestError(', start)) + 2;
const src = server.slice(start, end);

/* the copy needs the two names the handler now uses, injected explicitly. This is the pattern's failure mode in the safe
   direction: the moment reportRequestError gained a dependency, the sliced copy threw instead of quietly passing. */
const DOWN = 'storage is unavailable, try again shortly';
const make = (send, isDown = () => false) => new Function('send', 'isStorageDown', 'STORAGE_DOWN_MESSAGE', src +
  '\nreturn { reportRequestError, get after() { return RES_AFTER_SENT; } };')(send, isDown, DOWN);
const req = { method: 'GET' };
const path = '/api/ping';

/* headers already sent: no response is possible, so the record is the log and the counter */
{
  const sent = [];
  const logged = [];
  const r = make((res, code, body) => sent.push({ code, body }));
  const original = console.error;
  console.error = (...a) => logged.push(a.join(' '));
  try {
    const tooBig = r.reportRequestError(req, { headersSent: true }, path, new Error('boom after send'));
    assert.equal(tooBig, false, 'an ordinary error is not a body-too-large');
    assert.deepEqual(sent, [], 'nothing is sent once the headers are gone');
    assert.equal(r.after, 1, 'the case is counted');
    assert.match(logged.join('\n'), /request error after the response was sent: boom after send \(GET \/api\/ping\)/, 'and named in the log');
  } finally { console.error = original; }
}

/* headers not sent: the client is answered, and a send that throws is recorded rather than swallowed */
{
  const sent = [];
  const logged = [];
  const r = make((res, code, body) => { sent.push({ code, body }); if (code === 413) throw new Error('socket gone'); });
  const original = console.error;
  console.error = (...a) => logged.push(a.join(' '));
  try {
    assert.equal(r.reportRequestError(req, { headersSent: false }, path, new Error('body too large')), true, 'body too large is reported as such');
    assert.deepEqual(sent, [{ code: 413, body: { error: 'body too large' } }], 'and the client gets the 413');
    assert.match(logged.join('\n'), /could not send the error response: socket gone/, 'a send that throws is recorded, not swallowed');
    assert.equal(r.after, 0, 'and it is not counted as a post-response error');
  } finally { console.error = original; }
}

/* a connect failure is not a 400 with the driver's string in it */
{
  const sent = [];
  const r = make((res, code, body) => sent.push({ code, body }), () => true);
  const original = console.error; console.error = () => {};
  try {
    assert.equal(r.reportRequestError(req, { headersSent: false }, path, Object.assign(new Error('connect ECONNREFUSED 10.0.0.7:5432'), { code: 'ECONNREFUSED' })), false, 'a connect failure is not a body-too-large');
    assert.deepEqual(sent, [{ code: 503, body: { error: DOWN } }], 'the client gets a fixed sentence, not the driver string');
    assert.ok(!JSON.stringify(sent).includes('10.0.0.7'), 'and no address reaches the response');
  } finally { console.error = original; }
}

/* AND THE INTEGRATION, which the unit test above could not see: the catch used to pass a `url` that is scoped INSIDE the try, so
   calling the helper from the catch threw a ReferenceError inside the error handler and the client got no response at all - the
   request hung until the client gave up. That is the failure this whole test file is about, one level up: an error handler that
   errors. So a real server, a real malformed body, and a bounded wait for a real answer. */
test('a malformed body is answered, not hung', async (t) => {
  const { localServer } = await import('./support/local-server.mjs');
  const base = await localServer(t);   /* t.after kills the child, which is why this needs a real test context */
  const r = await fetch(base + '/api/join', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{not json', signal: AbortSignal.timeout(5000) });
  assert.ok(r.status >= 400 && r.status < 500, 'a malformed body gets a 4xx, not a hang: ' + r.status);
  const too = await fetch(base + '/api/join', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'x'.repeat(6000) }), signal: AbortSignal.timeout(5000) });
  assert.ok(too.status >= 400 && too.status < 500, 'and so does a body past the limit: ' + too.status);
});

console.log('request errors: answered before the headers, recorded after them, never swallowed, and never a hang');
