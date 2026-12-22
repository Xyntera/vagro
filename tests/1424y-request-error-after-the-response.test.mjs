/* An error after the response was sent must leave a record; an error before it must answer the client; a storage failure must not
   answer with the driver's message.

   WHY THIS FILE CHANGED SHAPE. It used to slice reportRequestError out of server.js and run the copy through `new Function`,
   injecting `send`, `isStorageDown` and `STORAGE_DOWN_MESSAGE`. Two things were wrong with that. The copy could not see its call
   site, which is how a `ReferenceError` in the real handler shipped while this test passed. And the 503 case "drove" a stub
   classifier the test itself supplied, so when the real classifier turned out to miss both of pg-pool's timeout shapes - the case
   that reaches a player - this test could not have noticed. The handler is now a module built with the real dependencies, and this
   test builds it the same way the server does.

   The integration test at the bottom is the one that catches an error handler that errors: a real server, a real malformed body,
   a bounded wait for a real answer. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const { createRequestErrorReporter } = require('../request-error.js');
const { isStorageDown, STORAGE_DOWN_MESSAGE } = require('../db-error-code.js');

const req = { method: 'GET' };
const path = '/api/ping';

/* built exactly as server.js builds it: the real send, the real classifier, the real sentence, a counter */
const make = (send) => {
  let afterSent = 0;
  const logged = [];
  const report = createRequestErrorReporter({
    send, isStorageDown, storageMessage: STORAGE_DOWN_MESSAGE,
    onAfterSent: () => { afterSent++; },
    log: (...a) => logged.push(a.join(' ')),
  });
  return { report, logged, get afterSent() { return afterSent; } };
};

test('headers already sent: nothing is sent, and the record is the log and the counter', () => {
  const sent = [];
  const r = make((res, code, body) => sent.push({ code, body }));
  const tooBig = r.report(req, { headersSent: true }, path, new Error('boom after send'));
  assert.equal(tooBig, false, 'an ordinary error is not a body-too-large');
  assert.deepEqual(sent, [], 'nothing is sent once the headers are gone');
  assert.equal(r.afterSent, 1, 'the case is counted');
  assert.match(r.logged.join('\n'), /request error after the response was sent: boom after send \(GET \/api\/ping\)/, 'and named in the log');
});

test('headers not sent: the client is answered, and a send that throws is recorded rather than swallowed', () => {
  const sent = [];
  const r = make((res, code, body) => { sent.push({ code, body }); if (code === 413) throw new Error('socket gone'); });
  assert.equal(r.report(req, { headersSent: false }, path, new Error('body too large')), true, 'body too large is reported as such');
  assert.deepEqual(sent, [{ code: 413, body: { error: 'body too large' } }], 'and the client gets the 413');
  assert.match(r.logged.join('\n'), /could not send the error response: socket gone/, 'a send that throws is recorded, not swallowed');
  assert.equal(r.afterSent, 0, 'and it is not counted as a post-response error');
});

test('a real pg-pool timeout answers the fixed sentence, through the real classifier', () => {
  /* the two shapes pg-pool actually throws, taken from its source rather than invented: index.js:205 (queue wait) and :247
     (connect timeout). Neither carries a code, which is why the first version of the classifier missed both. */
  for (const err of [new Error('timeout exceeded when trying to connect'), new Error('Connection terminated due to connection timeout')]) {
    const sent = [];
    const r = make((res, code, body) => sent.push({ code, body }));
    r.report(req, { headersSent: false }, path, err);
    assert.deepEqual(sent, [{ code: 503, body: { error: STORAGE_DOWN_MESSAGE } }], 'a connect timeout is a 503 with the fixed sentence: ' + err.message);
    assert.ok(!JSON.stringify(sent).includes('timeout exceeded'), 'and the driver text does not reach the client');
  }
});

test('a refused connect answers the fixed sentence too', () => {
  const sent = [];
  const r = make((res, code, body) => sent.push({ code, body }));
  r.report(req, { headersSent: false }, path, Object.assign(new Error('connect ECONNREFUSED 10.0.0.7:5432'), { code: 'ECONNREFUSED' }));
  assert.deepEqual(sent, [{ code: 503, body: { error: STORAGE_DOWN_MESSAGE } }]);
  assert.ok(!JSON.stringify(sent).includes('10.0.0.7'), 'no address reaches the response');
});

test('an ordinary request error keeps its own message and its 400', () => {
  const sent = [];
  const r = make((res, code, body) => sent.push({ code, body }));
  r.report(req, { headersSent: false }, path, new Error('unknown city'));
  assert.deepEqual(sent, [{ code: 400, body: { error: 'unknown city' } }], 'the client still learns what was wrong with its request');
});

test('a hostile error still gets an answer, and the handler does not throw', () => {
  const hostile = new Proxy({}, { get() { throw new Error('every property throws'); } });
  const sent = [];
  const r = make((res, code, body) => sent.push({ code, body }));
  assert.doesNotThrow(() => r.report(req, { headersSent: false }, path, hostile), 'the handler survives an object that throws on every read');
  assert.deepEqual(sent, [{ code: 400, body: { error: 'bad request' } }], 'and the client still gets an answer');
  const after = make(() => {});
  assert.doesNotThrow(() => after.report(req, { headersSent: true }, path, hostile), 'and the post-response path survives it too');
  assert.equal(after.afterSent, 1, 'while still recording that it happened');
});

/* AND THE INTEGRATION, which none of the above can see: an error handler that errors leaves the client with no response at all.
   A real server, a real malformed body, a bounded wait for a real answer. */
test('a malformed body is answered, not hung', async (t) => {
  const { localServer } = await import('./support/local-server.mjs');
  const base = await localServer(t);
  const r = await fetch(base + '/api/join', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{not json', signal: AbortSignal.timeout(5000) });
  assert.ok(r.status >= 400 && r.status < 500, 'a malformed body gets a 4xx, not a hang: ' + r.status);
  const too = await fetch(base + '/api/join', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'x'.repeat(6000) }), signal: AbortSignal.timeout(5000) });
  assert.ok(too.status >= 400 && too.status < 500, 'and so does a body past the limit: ' + too.status);
});

console.log('request errors: answered before the headers, recorded after them, a storage failure named in a fixed sentence, and never a hang');
