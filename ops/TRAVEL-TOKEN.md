# The travel token: what it would prove, and what it would not

Written 2026-12-21, after the movement model shipped. This is a design, not a sprint. It exists because the movement slice
closed one sentence and left the next one standing:

> **The server can now say where a player is. It cannot say how they got there.**

Today the city bound on a payout is a **match check**: `collect` refuses unless the last accepted point is in the city being
paid in (`sameCityOnly`). That is honest and it is small. A player who pings `{city: B, x, z}` is recorded in B and can collect
in B one request later. The step was legal in the sense the model can see - the point is inside the bound - and it was not a
journey. `ops/MOVEMENT-MODEL.md` says this in its own words under "Two holes this slice does not close".

## What `D` is, in one sentence

**`D` has a definition a person can check: it is the length of the crossing for that route, held in a route table the server owns,
and it is not a number the client chooses, because the client sends no duration at all.**

### What `D` is not, and why the first version of this section was wrong

The first version said `D` was the distance between the two cities divided by a stated speed. The arithmetic does not survive the
game's own map. Distances across `CITY_LATLON` run from 1,080 km (Kerala to Mumbai) to 16,994 km (Sydney to London), a 15.7x
range, while the crossing a player watches is a fixed corridor at a fixed pace: air at 20 units/s, about 38 s; sea at 13.5 units/s,
about 57 s. One constant speed cannot land both ends on 38 s. The speed that makes the shortest hop 38 s makes Sydney to London
604 s, ten minutes; the speed that makes the longest hop 38 s makes Kerala to Mumbai 2.4 s.

**So `D` is not distance over speed. It is the crossing's own length, and a crossing here is a ritual rather than a simulation.
Every air crossing and every sea crossing covers the same distance at the same pace, so each takes the same time: about 38 s by air,
about 57 s by sea. A road crossing takes the road's own length, which varies by route.** Real distance is not what a token
measures. It is what `travelerReward(km)` already prices, on a different question.

The three modes, from the geometry and the vehicle each one assigns:

- **air** - the corridor is fixed (`TRANSIT_LIM = 400`, beacon at `z = -400`, spawn at `z = 380`), the vehicle is `flyster` at 20
  units/s: `(380 + 400 - 12) / 20 = 38.4 s`.
- **sea** - the same corridor, `boat` at 9 units/s with the sea pace `run *= 1.5` at `public/app.js:3899`, so 13.5 units/s:
  `768 / 13.5 = 56.9 s`.
- **road** - the beacon is built per destination (`bz = -ROAD_LIM + 10`, `bx = roadX(bz, ph)` with `ph = roadPhase(dest)`,
  `public/transit.js:170-188`, `ROAD_LIM = 420`) and the road curves by that phase, so the distance driven depends on the route; the
  vehicle is `car` at 15 units/s and the straight-line case is already 54.7 s before the curve. **A mode-keyed table cannot cover
  road. `(from_city, to_city, seconds)` can.**

### Who owns `D`, where it lives, and how the server reads it

- **Owner: the server.** A route table in `server.js` - `from_city, to_city, seconds` - seeded once from the client's own geometry:
  the corridor length in `public/transit.js` over the speed of the vehicle that mode assigns in `public/app.js`, so the two agree at
  the moment of seeding. The server's copy is the owner from then on. **There is no transit table in the client to read** -
  `public/transit.js` holds the limits and builds the corridor, the paces are picked in `public/app.js`, and nothing anywhere holds a
  duration per pair. The seed is the formula, not a table lookup.
- **Read: at issue time.** `D` is looked up for the pair and stored on the token row as `arrives_at`. The client does not compute
  it, does not send it, and cannot shorten it. It is returned with the journey, and the animation loop paces to the returned number
  instead of to its own constant.
- **The player-visible change is zero**, because the seeded seconds are the ones the client animates today (38.4 s air, 56.9 s
  sea). No crossing gets longer on the day this ships. What the token proves is correspondingly modest: that the player waited the
  crossing, not that they crossed anything.
- **Seed 38.4, not 39, and round down rather than up.** A seed rounded up refuses every honest straight-line arrival for the
  fraction it is over. That is the whole failure mode of a token in one decimal place: a number 0.6 s too generous rejects every
  player who did the right thing and looks like a bug in the movement rule.

### The Hub

`CITY_LATLON` holds 40 cities and **no `elysiumhub`**, so `kmBetween('elysiumhub', anything)` is null - and the Hub is where every
player starts and where the road network enters, which makes Hub to somewhere the most common first journey in the game. Under a
distance-based `D` that journey would have no `D` at all while `arrives_at` is declared NOT NULL. Under a route table it has a row
like any other, and the table has to be seeded for the Hub explicitly, or the most common first journey in the game is the one that
cannot be taken.

The null from `kmBetween` costs nothing on the payout path, which already handles it: `const pts = km == null ? 20 :
travelerReward(km)`. That is the reward's rule, not the token's, and the two are independent now.

**And there is no travel action to hang the token on.** This plan was first written as if one existed. It does not: `server.js` has
no travel route, the city changes on the client, and the ping reports it afterwards. The issue site is new work, and it is in the
slice.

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

`D` is read from the server's route table for that pair. A person can check it by opening the table and finding the row. The
route returns `D` with the journey and the client paces the crossing to it; if the client and the server disagree, the server's
number is the one that stands and the client is told it.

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

## What would have to be true before anyone builds it

Short, and all three are open:

1. **`D` has an owner and a server-readable source.** One constant in `server.js`, one function call, one column. Written above.
2. **The invite teleport is decided.** `inviteTeleport` (`public/app.js:2424`) and its expired-invite fallback move a player across
   a city boundary with no journey, and end in a ping in the new city. So a tokenless arrival is not evidence of anything until the
   invite is either excluded from the count or given a token of its own. Until that is decided, the measure below condemns the
   design on a legitimate path.
3. **The tokenless count separates the invite from the exploit - and that is work, not a label.** Two counters need two writes,
   and today neither exists. The accept route (`server.js:2872-2883`) looks the code up in an in-memory map, checks the inviter is
   online, deletes the code and returns `{name, city, x, z}`: **nothing is written**, so by the time the arrival ping lands the code
   is gone and no row says this player was placed by an invite. The expired-invite fallback (`public/app.js:2476`) learns a city
   from `GET /players/:id` and loads it, and nothing records that either. So the slice carries one more issue site than it
   budgeted - a placement write at the accept - plus a decision for the fallback: make it a request that places and records, or
   stop it moving the player at all.

4. **The seed is pinned to the geometry, because the drift is asymmetric.** Seeding once and owning it on the server works until the
   client gets faster or the corridor gets shorter: then every arrival is refused for the difference, on the refusal path, silently
   until players complain. So a test imports `TRANSIT_LIM` from `public/transit.js` and asserts the table's air and sea rows equal
   `(380 + TRANSIT_LIM - 12) / speed`, with the road rows asserted against `ROAD_LIM`. **This is the one place where a pin on a
   number is right rather than wrong, because the number is a fact about the geometry and not a name.**

Until all four are answered, the slice below is a set of preconditions rather than a build order.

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
evidence that the room is clean. And it is the `tokenless_other` counter that gets read, because the invite counter is non-zero by
construction the first day an invite is accepted.

## What this plan explicitly does not decide

- **The taxi, which cannot cross a city today.** `state.city` is assigned in exactly one place - `public/app.js:6519`, inside
  `loadCity` - and `startTaxi` (`public/app.js:2983`) never reaches it. The real `loadCity` call sites are 2425 and 2476 (both
  invite), 6301 (transit-abort return), 6401 and 6419 (prebuilds) and 6643 (`enterPlace`); 2443 is `inviteAccept()` calling
  `inviteTeleport(r)`, not a `loadCity` call. None of them is a taxi. So a taxi is a legitimate discontinuity *inside* a city and
  cannot produce a tokenless city change; it comes back only if a taxi ever gains an inter-city drop.
- **The second dyno.** A token in Postgres is shared between processes, which is one small argument for it over an in-memory
  map - but the per-tab position item and the second-dyno work are their own items and this does not close them.
- **What the wait is worth.** `D` is the crossing's length, so a token proves a player waited about 38 s or about 57 s, not that
  they covered 17,000 km. That is the same limit the game already has: a crossing is a ritual, and the reward is what prices the
  distance. **A token proves a wait, and a wait is only as meaningful as the number it is measured against.**
