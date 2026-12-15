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
  const b = body || {};
  /* #516 an invite code is a deliberate act by the person who sent the link, so it is ranked above everything else -
     above the Referer header, which is only an accident of how the browser got here. Without this order an invite
     opened through any site that sets a Referer would be recorded as that site and the invite would measure nothing.
     The stored shape is the same `ref:<code>` the ?ref= branch below writes, so a funnel query does not care which
     door the code came through. */
  const invite = clean(b.invite);
  if (invite) return ('ref:' + invite).slice(0, CAP);
  /* #545 a card is the same deliberate act as an invite and is ranked with it: a stranger who arrives from a share card is
     attributed to the card, and the prefix keeps the two doors apart in the one column both write to. */
  const card = clean(b.card);
  if (card) return ('card:' + card).slice(0, CAP);
  const fromHeader = clean(h.referer || h.referrer);
  if (fromHeader) return fromHeader;
  const fromBody = clean(b.ref || b.referrer);
  if (fromBody) return fromBody;
  try {
    const q = clean(new URL(String(url || '/'), 'http://local').searchParams.get('ref'));
    if (q) return ('ref:' + q).slice(0, CAP);
  } catch { /* an unparseable url is not a reason to lose the join */ }
  return 'none';
}

module.exports = { referrerOf };
