/* request-error.js - what happens to the answer when a request fails.

   WHY THIS IS ITS OWN FILE. It was five lines inside server.js and its test sliced it out with `new Function`, injecting `send`,
   `isStorageDown` and `STORAGE_DOWN_MESSAGE` as free variables. That copy passed while the real handler threw a ReferenceError on
   every request that reached it (a `url` scoped inside the try), and the first time the handler gained a dependency the copy threw
   for the wrong reason. A copy cannot see its call site and it cannot see the real classifier, so the 503 case in that test proved
   nothing about the shipped code: the classifier it "drove" was a stub the test itself supplied, and the actual classifier was
   missing both pg-pool timeout shapes at the time. Here the handler is built once, with the real dependencies wired in by the
   server, and the test drives the same construction.

   THE TWO HALVES, and why each exists:
     - HEADERS ALREADY SENT: no response is possible, so the client cannot be told. That is the one case where the log and the
       counter are the only record, and the counter is exported to /api/health because a log line dies with the dyno.
     - HEADERS NOT SENT: the client is answered. A storage failure answers with a fixed sentence rather than the driver's message
       (the same disclosure rule as the DM purge), and a body past the limit answers 413 so the client knows what it did wrong. A
       send() that itself throws is logged instead of being swallowed by a bare catch. */
'use strict';

const { str, describe } = require('./safe-read');

function createRequestErrorReporter({ send, isStorageDown, storageMessage, onAfterSent = () => {}, log = (...a) => console.error(...a) }) {
  if (typeof send !== 'function') throw new TypeError('createRequestErrorReporter needs a send function');
  if (typeof isStorageDown !== 'function') throw new TypeError('createRequestErrorReporter needs the storage classifier');
  return function reportRequestError(req, res, path, err) {
    const tooBig = str(err, 'message') === 'body too large';
    const where = `${req && req.method} ${path}`;
    if (res.headersSent) {
      onAfterSent();
      log(`request error after the response was sent: ${describe(err)} (${where})`);
      return tooBig;
    }
    if (isStorageDown(err)) {
      /* the connect bound turns a hang into a rejection, and a rejection must not become a Postgres string in a player's response */
      try { send(res, 503, { error: storageMessage }); }
      catch (e) { log(`could not send the error response: ${describe(e)} (${where})`); }
      return tooBig;
    }
    try { send(res, tooBig ? 413 : 400, { error: str(err, 'message') || 'bad request' }); }
    catch (e) { log(`could not send the error response: ${describe(e)} (${where})`); }
    return tooBig;
  };
}

module.exports = { createRequestErrorReporter };
