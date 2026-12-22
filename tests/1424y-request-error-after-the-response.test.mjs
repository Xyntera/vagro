/* An error after the response was sent must leave a record; an error before it must answer the client.

   WHY. The request wrapper's catch did nothing when headers were already on the wire - no response could be sent, so the error
   vanished. That is the one case where the client cannot be told, so it is the case where the log is the only record. And when
   headers were NOT sent, a send() that itself threw was swallowed by a bare `catch {}`, so the request ended with no response and
   nothing saying why. Both halves are named now, and the count is exported to /api/health because a log line dies with the dyno. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const server = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const start = server.indexOf('let RES_AFTER_SENT = 0;');
assert.ok(start > 0, 'the counter exists in the server');
const end = server.indexOf('\n}', server.indexOf('function reportRequestError(', start)) + 2;
const src = server.slice(start, end);

const make = (send) => new Function('send', src + '\nreturn { reportRequestError, get after() { return RES_AFTER_SENT; } };')(send);
const req = { method: 'GET' };
const url = { pathname: '/api/ping' };

/* headers already sent: no response is possible, so the record is the log and the counter */
{
  const sent = [];
  const logged = [];
  const r = make((res, code, body) => sent.push({ code, body }));
  const original = console.error;
  console.error = (...a) => logged.push(a.join(' '));
  try {
    const tooBig = r.reportRequestError(req, { headersSent: true }, url, new Error('boom after send'));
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
    assert.equal(r.reportRequestError(req, { headersSent: false }, url, new Error('body too large')), true, 'body too large is reported as such');
    assert.deepEqual(sent, [{ code: 413, body: { error: 'body too large' } }], 'and the client gets the 413');
    assert.match(logged.join('\n'), /could not send the error response: socket gone/, 'a send that throws is recorded, not swallowed');
    assert.equal(r.after, 0, 'and it is not counted as a post-response error');
  } finally { console.error = original; }
}

console.log('request errors: answered before the headers, recorded after them, and never swallowed');
