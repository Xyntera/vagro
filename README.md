# Vagro

A free multiplayer 3D world that runs in the browser. Thirty-seven cities on one shared map each, people walking around in real time, text and voice chat, mini-games, a passport that records the landmarks you visit, and leaderboards by city and country. One Node server serves the game from `public/` and the JSON API under `/api`; the client is plain ES modules and three.js.

The world, the cities and the client are this repository's own work. Asset sources and licences are in `SOURCES.md` and `NOTICE.md`.

The game is moving to X Layer (chain id 196), and the VAGRO coin is on X Layer mainnet. Which chain the game runs on is one file, `chain-config.js`.

## Run it locally

Needs Node 18 or newer (the steps below were run on Node 22).

```
npm ci
node server.js
```

Open http://localhost:8787/play. The landing page is at `/`. A quick check that the server is up: http://localhost:8787/api/health returns `{"ok":true,...}`. With no `DATABASE_URL` it stores data in a local `data.json` (git-ignored) and prints a "development only" note. That is expected.

| Variable | What it does | Default |
| --- | --- | --- |
| `PORT` | Port the server listens on. `0` picks a free port. | `8787` |
| `DATA_FILE` | JSON file used for storage when `DATABASE_URL` is not set. Local development only. | `data.json` in the repo folder (git-ignored) |
| `DATABASE_URL` | Use Postgres for storage instead of the JSON file. | not set |
| `PGSSL` | Set to `false` to turn off SSL for the Postgres connection. | SSL on |
| `TRUST_PROXY` | Set when running behind a proxy, so client IPs come from the forwarded header. | not set |

Tip: for a throwaway run, use `DATA_FILE=/tmp/vagro.json node server.js`.

To look at the game on a phone-sized screen, open `/play` in a browser and use the device toolbar at 390x844. Add `?capture=1` to the URL only for local capture tooling.

## Run the tests

Before a PR, run:

```
npm run check
```

It syntax-checks every `public/*.js` file as an ES module, then runs `node --test`, and exits non-zero if anything fails. The same thing by hand:

```
node --input-type=module --check < public/app.js
node --test
```

Run the syntax check on any other client file you touched the same way. Client code in `public/` is ES modules. Test files are in `tests/`; `tests/support/local-server.mjs` starts a server on a free port for API tests.

## Dev tools (optional)

`dev/` has scripts that drive the game in headless Chrome. They are not needed to run the game or `npm run check`. They need Chrome (set `CHROME`, or it uses `/usr/bin/google-chrome`) and `puppeteer-core`, which is not in `package.json`: install it once with `npm i --no-save puppeteer-core`.

- `npm run drive-replay` - runs the same drive twice (must match) and compares it with `dev/drive-replay.golden.json`.
- `node dev/city-budget.mjs [--only a,b] [--out file.md]` - triangle, mesh and load-time table per city.

## Project layout

- `server.js` - HTTP server, API, storage, rate limits and feature flags.
- `public/app.js` - the client: UI, input, camera, travel, panels.
- `public/cities.js` - the procedural city generator (`buildCity`) and city definitions.
- `public/world.js` - small helpers for building meshes.
- `public/side-streets.js` - scenery-only side streets, a post-pass on the city.
- `public/style.css` - styles. Put new overrides at the end.
- `public/index.html` - the game page. `public/landing.html` - the landing page.
- `tests/` - node tests. `dev/` - local dev tools and notes. `contracts/` - contract sources and notes (owner only).

## Contributing rules

See `CONTRIBUTING.md` for the PR checklist.

- Original work and free-licensed assets only (CC0 or Kenney). No copied code or art.
- Style: dark and orange, premium, phone-first (test at 390x844), minimal text, pop-ups off by default.
- Keep the bottom-left joystick area clear.
- Never reuse the CSS class `lk-badge`.
- City generator changes must be post-passes: no RNG draws and no collider changes to existing placements.
- Run the checks above. Look at visual changes in a real browser at 390px.
- Open a PR from a branch to `main`. `main` deploys, so it is reviewed first. In the PR, say what you ran and what you did not verify.
- Never commit secrets or keys. Do not put hostnames of private services in the repo.
- Owner only: anything on-chain or spending, wallet signatures, token launch, turning on DMs or the `SOCIAL` flag, hosting or account settings.

## Feature flags and settings

Names only. Set values in the environment, never in the repo.

Off unless set to `1`:

- `SOCIAL` - text DMs, blocks and reports. Off means those endpoints return 404 and no social tables are created.
- `SOCIAL_PAIR_VOICE` - 1:1 voice rooms. Only works when `SOCIAL` is also on.
- `SHARED_TAXI` - player-to-player taxi rides (request, driver accepts, ride along). In memory only.
- `VOICE_ENABLED` - turns on the voice chat beta.
- `HASH_TOKENS` - store player tokens hashed.

Voice settings:

- `VOICE_TRANSPORT` - `livekit` or `p2p`. Default is `livekit` when the three `LIVEKIT_*` variables are set, otherwise `p2p`.
- `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` - media server connection for `livekit`.
- `TURN_STATIC_SECRET` - relay credentials for `p2p`.
- `VOICE_MAX` - room size cap. `VOICE_HEAR` - how many people one member hears. `VOICE_INBOUND` - cap on connections per member.

Other settings:

- `LEGACY_COLLECT` - how old clients score pickups: `full` (default), `flat` or `off`.
- `DM_RETENTION_DAYS`, `DM_RATE_MAX`, `DM_PURGE_SWEEP_MS` - DM retention, rate cap and cleanup interval (only matter with `SOCIAL`).
- `EVENT_PURGE_SWEEP_MS` - cleanup interval for city stage events.
- `PING_RL_IP`, `PING_RL_PLAYER`, `PING_RL_WIN` - presence ping rate limits.
- `DEV_PRAGUE` - local development only, adds a preview city. Never set in production.
- On-chain and wallet settings (`PRIVY_*`, `*_ADDRESS`, `BADGE_ATTESTOR_KEY`, `ELY_RPC_UPSTREAM`) are owner only. You do not need them to run the game.
