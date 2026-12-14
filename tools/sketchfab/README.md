# Sketchfab connector

A build tool, not part of the game. It searches Sketchfab's Data API for models by licence, face budget and keyword, and
downloads one named model at a time. Python 3 standard library only, no dependencies, nothing to install.

It exists because the browser route hit a captcha: getting design source out of Sketchfab by hand does not scale, and a
tool that follows the rules is better than a person trying to remember them.

## The rules, which are not optional

1. **Licences: CC0 and CC BY only.** The tool refuses anything else before it makes a request. Share-alike is refused
   because adapting a model into the game would force the game under the same licence. No-derivatives is refused because
   adapting the model is the reason to want it. Non-commercial is refused because the game is commercial. A warning
   printed beside a model that then gets downloaded is not a rule, so these are errors, not notes.
2. **Credit the author and Sketchfab** wherever the asset is used. Sketchfab's developer guidelines require both. The
   in-game credits page (`/credits`, generated from `public/credits.json`) is where that lives, and a model cannot ship
   without an entry there.
3. **No bulk re-distribution.** `search` prints results and never stores them. Only `download <uid>` fetches a file, and
   only the one you name. There is no "download all", deliberately: Sketchfab's guidelines forbid mirroring the catalogue,
   and a 394KB game has no use for one.
4. **Keep the politeness.** Sketchfab publishes no rate limits, so the tool never parallelises, pauses 0.6s between calls,
   asks for small pages, and backs off on 429 and 5xx with bounded retries. Do not raise those numbers because a run felt
   slow.
5. **The token is a password.** It is read from `SKETCHFAB_TOKEN` or `--token-file`, never printed, never logged. A
   personal token from <https://sketchfab.com/settings/password> is account-wide with no scopes.

## Usage

```sh
export SKETCHFAB_TOKEN=...                                    # or --token-file PATH
./sketchfab_connector.py me                                   # prove the token
./sketchfab_connector.py search --q "psx low poly" --licenses cc0,by --max-faces 5000
./sketchfab_connector.py download <uid> --format gltf --out ./models
```

`search` prints name, face count, licence, glTF and GLB archive sizes, author and the canonical page URL, and can emit
JSON with `--json` for scripting. `download` prints the model's metadata plus `reported_size` and `actual_bytes` side by
side, so a truncated transfer is visible rather than silent.

## Face counts are a floor, not a triangle count

Sketchfab counts **faces**. A quad counts as one face and arrives as two triangles, so a model listed at 324 faces arrived
as 640 triangles. Treat the API's `faceCount` as a lower bound and budget roughly double for quad-built models. The
search flag is `--max-faces` because that is the API's own unit; when deciding what fits a frame budget, convert first.

## What this tool does not do

It does not import anything into the game, convert formats, decimate meshes, or write credits entries. Those are separate
steps, and the credits entry is the one that must not be skipped.
