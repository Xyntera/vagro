/* Where a player came from, recorded at join, and the difference between "we did not record it" and "there was nothing to
   record".

   #368 started storing ua and referrer on the player row. The referrer came from the Referer header alone, and a request
   without that header wrote an empty string - which reads exactly like a row written before the column existed. On 14 Dec
   that made 382 of 397 accounts unclassifiable: no user agent (the column is newer), no referrer, no way to tell a direct
   visit from an unrecorded one.

   So: the header still wins when it is there, the client's own document.referrer is the fallback (it survives some
   client-side navigations the header does not), a ?ref= in the join URL is the last real signal, and when none of them says
   anything the word 'none' is stored. Absence becomes a fact instead of a blank. An empty string now means only one thing:
   this row predates the column. */
const CAP = 300;
const clean = v => String(v == null ? '' : v).trim().slice(0, CAP);

function referrerOf(headers, body, url) {
  const h = headers || {};
  const fromHeader = clean(h.referer || h.referrer);
  if (fromHeader) return fromHeader;
  const b = body || {};
  const fromBody = clean(b.ref || b.referrer);
  if (fromBody) return fromBody;
  try {
    const q = clean(new URL(String(url || '/'), 'http://local').searchParams.get('ref'));
    if (q) return ('ref:' + q).slice(0, CAP);
  } catch { /* an unparseable url is not a reason to lose the join */ }
  return 'none';
}

module.exports = { referrerOf };
