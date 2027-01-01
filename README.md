# Vagro

A multiplayer 3D world in the browser. Thirty-seven cities, one shared map each, with other people walking around in them in real time: on foot, swimming, in taxis and scooters, by flight and ferry between cities. Text and voice chat, small games inside the world, and a passport that collects a stamp for every landmark you reach.

- Play: https://www.vagro.xyz/play
- Site: https://www.vagro.xyz
- Docs: https://www.vagro.xyz/docs

## Contract

```
0x5e8c57ab8dcd6aa95201e294853e8b718293e3a1
```

The VAGRO token, on X Layer mainnet. [View it on the launch page](https://xeno.cash/token/0x5e8c57ab8dcd6aa95201e294853e8b718293e3a1).

Vagro is on X Layer. VAGRO is a game coin with in-game utility; this repository does not sell it. The passport, badge and season contracts run on X Layer testnet and are not published here, so the address above is the only one on this page.

## Run it

Node 18 or newer. Nothing else is required to run the game locally:

```
git clone https://github.com/Xyntera/vagro.git
cd vagro
node server.js
```

Open http://localhost:8787/play. The landing page is `/`. With no database configured the server keeps everything in a local `data.json` (git-ignored) and says so at boot; that store is for development only and is not durable.

`npm ci` installs `pg`, which is only needed when you point the server at Postgres.

### With Postgres

Create an empty database and point the server at it. The schema is created on first boot, from nothing - there is no migration step to run:

```
psql -c 'CREATE DATABASE vagro'
export DATABASE_URL=postgres://localhost/vagro
node server.js
```

`PGSSL=false` turns SSL off for a local Postgres. The test that proves a fresh database comes up is `tests/db/fresh-boot.test.mjs`: it creates an empty database, boots the server against it and asserts that it starts. Run it with `TEST_DATABASE_URL` set to a database you can create databases in; `npm run check` skips it when that is unset. CI uses Postgres 16.

| Variable | What it does | Default |
| --- | --- | --- |
| `PORT` | Port to listen on. `0` picks a free port. | `8787` |
| `DATA_FILE` | JSON file used when `DATABASE_URL` is unset. | `data.json` in the repo folder |
| `DATABASE_URL` | Postgres connection string. | not set |
| `PGSSL` | `false` turns SSL off for Postgres. | SSL on |
| `TRUST_PROXY` | Set behind a proxy so client IPs come from the forwarded header. | not set |

## What is in here

- `server.js` - HTTP server, API, storage, rate limits, feature flags.
- `public/` - the client: `app.js` (UI, input, camera, travel, panels), `cities.js` (the procedural city generator), `world.js`, `side-streets.js`, `style.css`, `index.html`, `landing.html`.
- `chain-config.js` - the one place that knows which chain the game runs on.
- `contracts/` - the passport, badge and season contracts and their deploy notes.
- `tests/` - node tests. `dev/` and `ops/` - local tooling and notes.

## Tests

```
npm run check
```

It syntax-checks every `public/*.js` file as an ES module, then runs `node --test`. The same by hand:

```
node --input-type=module --check < public/app.js
node --test
```

Tests that need a database read `TEST_DATABASE_URL` and skip when it is unset. `tests/support/local-server.mjs` starts a server on a free port for API tests.

## Status

Early. The world is walkable and the chain pieces are being finished, which is why the contracts are on testnet. Most accounts in the live database are test rigs rather than people; the number of real players is small. Nothing here promises a date, a price or a return.

## Contributing

See `CONTRIBUTING.md`. Original work and freely licensed assets only. Do not commit secrets: names of settings live in the code, values live in the environment.

## Licence and assets

MIT, see `LICENSE`. Asset sources and licences are listed in `SOURCES.md` and `NOTICE.md`.
