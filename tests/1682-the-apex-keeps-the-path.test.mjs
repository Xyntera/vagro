/* #1682 A REDIRECT THAT DROPS THE PATH IS INVISIBLE UNTIL SOMEONE SHARES A LINK.

   https://vagro.xyz/play answers 301 Location: https://www.vagro.xyz - the path and the query are gone - so a shared or typed
   /play link lands on the landing page instead of the game. The hop in front of the app today is a Heroku URL redirect (the
   response carries z-urlredirect-redirected-for and the apex does not resolve to this app's domain), and that redirect cannot
   preserve a path, so the app answers for the apex itself: a 301 to the same path and query on www. It is inert until the apex
   points at the app, which is the one change left and it belongs to the domain's owner.

   This drives a real server: the apex keeps its path and its query, and the real host is untouched. */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { localServerDetailed } from './support/local-server.mjs';

/* fetch cannot set Host - it is a forbidden header - so the hop is driven with a raw request, which is what the DNS edge does */
const get = (base, path, host) => new Promise((resolve, reject) => {
  const u = new URL(base);
  const req = http.request({ hostname: u.hostname, port: u.port, path, method: 'GET', headers: { host } }, (res) => {
    res.resume();
    res.on('end', () => resolve({ status: res.statusCode, location: res.headers.location, cache: res.headers['cache-control'] }));
  });
  req.on('error', reject);
  req.end();
});

test('the apex keeps its path and its query, and the real host is served as before', async (t) => {
  const { base } = await localServerDetailed(t);
  for (const [path, want] of [['/play', 'https://www.vagro.xyz/play'], ['/play?ref=abc', 'https://www.vagro.xyz/play?ref=abc'], ['/credits', 'https://www.vagro.xyz/credits'], ['/', 'https://www.vagro.xyz/']]) {
    const r = await get(base, path, 'vagro.xyz');
    assert.equal(r.status, 301, 'the apex answers with a redirect: ' + path);
    assert.equal(r.location, want, 'and it carries the whole path and query: ' + path);
    assert.equal(r.cache, 'no-cache', 'and it is not cached, so a corrected hop cannot be pinned in a browser');
  }
  /* www is the real host: it must be served, not redirected - a redirect loop here would be worse than the bug */
  const w = await get(base, '/play', 'www.vagro.xyz');
  assert.equal(w.status, 200, 'the real host still serves the game');
});
