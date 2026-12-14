# What the player rows can and cannot tell you

Written 14 December, after a classification pass over 397 unmarked accounts answered two of the four signals and could not
answer the other two. The point of this file is that nobody reads a blank as a fact.

## Referrer

`players.referrer` is written at join. Since #446 the value is the word `none` when nothing said where the player came from,
so:

| value | means |
| --- | --- |
| `https://...` or `ref:<token>` | the Referer header, the client's `document.referrer`, or a `?ref=` on the join url, in that order of preference |
| `none` | the join carried no referrer at all: a direct visit, a no-referrer policy, or a redirect that stripped it |
| empty string | the row predates the column. Nobody recorded anything. It is NOT a direct visit |

A redirect that strips the referrer is the ordinary case for links posted in most apps, so `none` is common and is not a
signal of anything by itself.

## Funnel sessions

`funnel_sessions` rows exist for 10 of the 397 unmarked accounts as of 14 December, because the funnel started recording on
13 December. So for any account older than that:

* no `funnel_sessions` row means **not measured**, never "arrived and did nothing"
* "zero moves" for an October account is a statement about the instrumentation, not about a person

## User agent

`players.ua` arrived at the same time as the funnel. 382 of the 397 unmarked accounts have no user agent because they predate
the column, and an absent user agent therefore cannot be read as "not a browser" or as "a probe".

## The rule this file exists to protect

An empty field is a statement about our recording, not about the player. If a field was not recorded when a row was written,
say so; do not let it aggregate into a number that reads like behaviour.

## The classification is positive evidence, not the absence of a marker

Added 14 December, after four scripted joins (user agent `node`, no load sample, no first move, all inside thirty seconds)
joined the set that was standing in for "people", because none of them carried a test marker.

**Unmarked means no rule matched. That is a fact about the rules, not about the visitor.** So an account counts as human-looking
only when it has positive evidence:

* a browser user agent,
* the headers a browser sends (`accept-language`, `sec-fetch-mode`), and
* a session that moved (`funnel_sessions.first_move_ms` not null).

Everything else is **unproven**, which is the honest word for it. A new probe pattern does not join the human set; it simply
fails to join it.

Two kinds of mark, and they mean different things:

| column | meaning | consequence |
| --- | --- | --- |
| `players.test_marker` | the request proved itself with the server's rig key | exempt from the join rate limit (#396), excluded from player counts |
| `players.join_suspect` | this looked automated, and here is which rule said so | excluded from the human set; **no** exemption, no other effect |

`join_suspect` is written by `join-suspect.js`: `ua:node`, `ua:curl`, `ua:wget`, `ua:python`, `ua:go`, `ua:headless`,
`ua:empty`, `no-browser-headers`. Storing the reason is what makes a wrong rule reversible - every account it touched can be
found and cleared - and that is the whole point of marking rather than blocking.
