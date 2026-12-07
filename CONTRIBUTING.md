# Contributing

Short checklist for a change to Vagro. The rules come from the README. Read it first.

## Before you start

- Original work and free-licensed assets only (CC0 or Kenney). No copied code or art.
- Never commit secrets or keys. Do not put hostnames of private services in the repo.

## Branch names

One branch per issue, branched from the latest `main`. Use a short name that ends with the issue number, for example `readme-fresh-clone-issue-36`.

## Checks to run

```
npm ci
npm run check
```

`npm run check` syntax-checks every `public/*.js` file as an ES module, then runs `node --test`. It exits non-zero on any failure. The same by hand:

```
node --input-type=module --check < public/app.js
node --test
```

For a visual change, also look at it in a real browser at 390px.

## House rules for code

- Style: dark and orange, premium, phone-first, minimal text, pop-ups off by default.
- Keep the bottom-left joystick area clear.
- Never reuse the CSS class `lk-badge`.
- Put new CSS overrides at the end of `public/style.css`.
- City generator changes must be post-passes: no RNG draws and no collider changes to existing placements.

## The PR

Open a PR from your branch to `main`. In the description, say:

- What you changed, in plain words.
- What you ran (the exact commands and what they printed).
- What you did NOT verify. Be specific, for example "not tested on a real phone".

## Reviews and deploys

`main` deploys, so every change is reviewed by the owner before it is merged. Open a PR instead of pushing to `main`.

## Owner only

Leave these to the owner:

- Anything on-chain or spending, and wallet signatures.
- Token launch.
- Turning on DMs or the `SOCIAL` flag.
- Hosting or account settings.

Feature flags and settings are listed by name in the README. Set their values in the environment, never in the repo.
