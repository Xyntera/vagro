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
