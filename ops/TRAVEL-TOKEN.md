# The travel token: what it would prove, and what it would not

Written 2026-12-21, after the movement model shipped. This is a design, not a sprint. It exists because the movement slice
closed one sentence and left the next one standing:

> **The server can now say where a player is. It cannot say how they got there.**

Today the city bound on a payout is a **match check**: `collect` refuses unless the last accepted point is in the city being
paid in (`sameCityOnly`). That is honest and it is small. A player who pings `{city: B, x, z}` is recorded in B and can collect
in B one request later. The step was legal in the sense the model can see - the point is inside the bound - and it was not a
journey. `ops/MOVEMENT-MODEL.md` says this in its own words under "Two holes this slice does not close".

## What `D` is, in one sentence

**`D` has a definition a person can check: it is the distance between the two cities - which the server already holds in
`CITY_LATLON` and already prices a journey from, through `kmBetween()` and `travelerReward(km)` - divided by a stated speed; and
it is not a number the client chooses, because the client sends no duration at all.** The crossing a player watches is a walk to a
beacon in a schematic world that only the client draws, and the server learns of the arrival from the next ping's `city` field
with no time attached to it.

Two consequences follow, and both are in the slice below:

- **There is no travel action to hang a token on.** This plan was first written as if one existed. It does not: `server.js` has no
  travel route, the city changes on the client, and the ping reports it afterwards. The issue site is new work.
- **`D` must be the server's number, told to the client, not read from the client.** The client paces the crossing to `D` it is
  given. A client that can send its own `D` has not been given a deadline, it has been asked for one.

## What a token would be

A row, issued by the server, that says: *this player declared a journey from city A to city B at time T, and the crossing takes
until T + D.* It is not a position. It is a **claim with a deadline**, and the only thing it changes is which requests are
allowed while the deadline is open.

```
travel_tokens(
  id           text primary key,
  player_id    text not null,
  from_city    text not null,
  to_city      text not null,
  issued_at    timestamptz not null default now(),
  arrives_at   timestamptz not null,          -- issued_at + the crossing time for that pair
  consumed_at  timestamptz                     -- set when the arrival ping uses it
)
```

## When it is issued

**Only by a travel action the server owns.** Today there is none to hang it on: the client changes `state.city` and the next ping
reports it. So the issue site is a new route - a small `POST` that takes a destination and nothing else - and the city change on
the ping becomes the consume site. Not a ping carrying arbitrary arguments, not a join, not the taxi.

`D` is computed server-side from `CITY_LATLON` through `kmBetween()`, at a speed written down in one place in `server.js`. A person
can check it with a map and a division, and the same table already prices the traveller reward, so a journey cannot be worth one
distance for money and another for the clock. The route returns `D` with the journey and the client paces the crossing to it; if
the client and the server disagree, the server's number is the one that stands and the client is told it.

## What it proves, in one sentence, and what it does not

**It proves that a player declared a journey and waited the crossing. It does not prove that they are physically there.**

That sentence is the whole value of the thing and it must not be softened in any surface that describes it:

- A player can declare a journey, wait the crossing, and never open the game in between. The token is satisfied.
- A player can declare a journey and hand the phone to someone else. The token is satisfied.
- A player with two devices can run a journey on one and play in the origin city on the other. The token is satisfied, and the
  per-tab position item is what that needs, not this.
- A player who forges a **position** still cannot forge an **arrival**: the arrival is the token, and the token was issued by the
  server to that account.

What it closes is the specific hole the movement plan named: **converting a one-request exploit into a two-request one**. Today a
flipper needs two requests; with a token they need two requests *and the crossing time*, and the second request is refused until
the clock has run. That is a real cost and it is the only cost it imposes.

## How it is consumed, and how it expires

- **Consumed once.** The arrival ping that lands in `to_city` marks `consumed_at`. A second arrival on the same token is refused.
- **Expires.** A token that is not consumed within `D + grace` (proposal: 10 minutes) is dead. A player who closes the tab
  mid-journey and comes back an hour later declares a new journey; that is honest, because the server has no way to know whether
  they made the one they declared.
- **Refused on mismatch.** A token for A→B does not authorise an arrival in C. A token is not a wildcard.
- **Never deleted early.** Consumed and expired tokens are retained with the rest of the funnel data (30 days), because the
  question "did this player travel or did they appear" is answerable only from them.

## What a legitimate player experiences

Nothing new, if the token is issued by the action they already take:

1. They pick a destination and tap travel. The server issues a token and returns it with the journey.
2. They watch the crossing, or they close the tab.
3. They arrive. The arrival ping carries the token, the server sees it is for this city and this account, and records the arrival.
4. If they arrive early - a slow clock, a fast connection, a retry - the ping is refused **with the time remaining**, and the
   client waits rather than snapping them back. That is the one player-visible behaviour and it needs a sentence, not an error.

**The failure that must not happen:** a player who genuinely travelled is refused because the token expired while the tab was
asleep, or because the token was consumed by a retry. Both are recoverable by declaring the journey again, and both must say so.

## The cheapest first slice that would catch a forged journey

Not the whole table. The first slice is:

1. **Issue a token on the travel action, store it, return it.** No enforcement.
2. **Record the arrival with the token id when one is sent**, and count the arrivals that arrive without one.
3. **One database test**: a token issued for A→B, an arrival ping in B before `arrives_at` is refused; after it is accepted once
   and refused the second time; an arrival in C with an A→B token is refused.

That is a row, a column, an issue site, a consume site and three assertions. It does not change a single payout, and it makes the
next slice - enforcing it on the collect - a one-line change instead of a rewrite.

**And it is measurable before it is enforced:** after step 2 the count of arrivals without a token tells you how much of the
current traffic would be refused by the rule. If that number is not near zero, the rule is wrong and the token is not the fix.

**This count reads nothing until people arrive; its first job is to be in place before they do, not to tell us anything today.**
The game has no players, so the number it prints this week is zero for a reason that has nothing to do with journeys. It is an
instrument waiting for traffic, and it must be labelled that way wherever it is reported - a zero from an empty room is not
evidence that the room is clean.

## What this plan explicitly does not decide

- **The taxi.** A taxi is a legitimate discontinuity with its own timing. Either it issues a token with `D` = the ride, or it is
  exempt and the exemption is written down. Not decided here.
- **The second dyno.** A token in Postgres is shared between processes, which is one small argument for it over an in-memory
  map - but the per-tab position item and the second-dyno work are their own items and this does not close them.
- **The speed in `D`.** `D` is not the animation's length: it is the distance over a speed, both server-side. What a token proves
  is that a player waited the distance between two cities at the speed written in `server.js` - so the speed is the one number
  anyone can argue with, and it is one line to change. **A token proves a wait, and a wait is only as meaningful as the number it
  is measured against.**
