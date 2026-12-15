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

/* #557 the column has to be readable before it can be quoted. The card half was gated in #548; the other three inputs were
   still free text: an invite wrote `ref:` plus whatever arrived, the body's ref/referrer was written verbatim with no prefix,
   and the Referer header was written as a whole URL including its path and query. So a funnel query could not tell a real
   invite from a pasted sentence.

   Every row is now one of four shapes and nothing else:
     card:<id>       a share card, shape and existence checked by the caller against share_cards
     ref:<slug>      a code we mint or a short tag someone typed, [A-Za-z0-9_-]{1,32}
     host:<hostname> the Referer header reduced to its hostname - a site someone came from, not a URL they visited
     none            nothing said where they came from

   An invite code cannot be checked for existence: invites are in-memory, one-time and live ten minutes (server.js:1190,
   nothing is saved), so shape is the only gate available and that is stated rather than implied. A value that fails its
   shape is dropped rather than stored as free text, and dropping never costs a join. */
const SLUG = /^[A-Za-z0-9_-]{1,32}$/;
/* #563 an invite code is six characters of A-Z0-9 (meetCode in server.js). It is the only thing `ref:` may carry, so a player
   id can no longer sit in that column looking like an invite. Anything else a client tags with goes under `tag:`. */
const CODE = /^[A-Z0-9]{6}$/;
const HOST = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?)+$/;

function hostOf(value) {
  const v = clean(value);
  if (!v) return '';
  try {
    const h = new URL(v).hostname.toLowerCase().replace(/^www\./, '');
    return HOST.test(h) ? h : '';
  } catch { return ''; }
}

function referrerOf(headers, body, url) {
  const h = headers || {};
  const b = body || {};
  /* #545 a card is ranked above the invite, not beside it, because a card landing page carries both: the sharer in ref
     and the card in card. The client stores that ref in the invite slot - the existing path, unchanged - so an invite-first
     order made the card branch unreachable and a card arrival recorded as `ref:<player id>`, indistinguishable from an
     invite. Card first writes `card:<id>`, and share_cards.player_id still resolves the sharer in the same hop, so nothing
     is lost by preferring it. Both are deliberate acts and both outrank the Referer header, which is an accident. */
  const card = clean(b.card);
  if (card) return ('card:' + card).slice(0, CAP);
  /* #516 an invite code is a deliberate act by the person who sent the link, so it is ranked above everything else -
     above the Referer header, which is only an accident of how the browser got here. Without this order an invite
     opened through any site that sets a Referer would be recorded as that site and the invite would measure nothing.
     The stored shape is the same `ref:<slug>` the ?ref= branch below writes, so a funnel query does not care which
     door the code came through. #557 it must have the shape of a code: an invite slot carrying a sentence is not an invite. */
  const invite = clean(b.invite).toUpperCase();
  if (CODE.test(invite)) return ('ref:' + invite).slice(0, CAP);
  const fromHeader = hostOf(h.referer || h.referrer);
  if (fromHeader) return ('host:' + fromHeader).slice(0, CAP);
  /* #557 the body's ref/referrer arrives from the client's own document.referrer, so it can be a URL or a short tag. A URL
     becomes the same host shape the header would have produced; anything else must be a slug or it is dropped. */
  const fromBody = clean(b.ref || b.referrer);
  if (SLUG.test(fromBody)) return ('tag:' + fromBody).slice(0, CAP);
  const bodyHost = hostOf(fromBody);
  if (bodyHost) return ('host:' + bodyHost).slice(0, CAP);
  try {
    const q = clean(new URL(String(url || '/'), 'http://local').searchParams.get('ref'));
    const qu = q.toUpperCase();
    if (CODE.test(qu)) return ('ref:' + qu).slice(0, CAP);
    if (SLUG.test(q)) return ('tag:' + q).slice(0, CAP);
  } catch { /* an unparseable url is not a reason to lose the join */ }
  return 'none';
}

module.exports = { referrerOf };
