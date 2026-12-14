# The per-asset record the converter emits

This is the one coupling between the conversion lane and the repo lane. The converter produces it; `public/assets/manifest.json`
consumes it; the loader, the credits page and the budgets all read from there. If the converter emits exactly this, nothing
has to be reshaped later.

One JSON object per converted asset, and the same object may be appended to an array. Nothing else is needed.

```json
{
  "id": "bench",
  "name": "Bench",
  "source": "https://sketchfab.com/3d-models/bench-<uid>",
  "author": "JustBlender",
  "licence": "CC BY",
  "licence_slug": "by",
  "pack": null,
  "file": "assets/bench.glb",
  "bytes": 3174,
  "triangles": 200,
  "faces_source": 100,
  "height_m": 0.85,
  "transform": { "scale": 0.4231, "rotate_y_deg": 0, "translate": [0, 0, 0] },
  "grounded": true,
  "materials": 1,
  "texture_bytes": 0,
  "categories": ["street"],
  "cities": ["*"]
}
```

## What each field means, and what the pipeline does with it

| field | meaning | used by |
| --- | --- | --- |
| `id` | stable slug, unique in the manifest | loader, placements, credits |
| `name` | the human title shown on the credits page | credits |
| `source` | the page the asset came from, `https://` | credits, validator (refuses a shipped asset without one) |
| `author` | the author's display name | credits, validator |
| `licence` / `licence_slug` | `CC0`/`cc0` or `CC BY`/`by` only | validator refuses anything else |
| `pack` | pack id when the asset belongs to a pack, else `null` | licence inheritance: a pack is declared once, its models inherit source, licence and atlas |
| `file` | path under `public/`, e.g. `assets/bench.glb` | loader, validator (must exist, must be a `.glb`) |
| `bytes` | exact size of that file on disk | budget, validator (a mismatch over 5% is refused) |
| `triangles` | triangles **in the emitted file**, after decimation | per-city budget |
| `faces_source` | the source's face count, for the record | nothing yet; keeps the "faces are not triangles" fact visible |
| `height_m` | the emitted model's real height in metres | scale sanity: a bench near 0.85m, a crate near 0.5m, a tower 8-20m |
| `transform` | what the converter applied to get there | loader applies nothing extra if `grounded` is true |
| `grounded` | true when the lowest point of the emitted model sits at y = 0 | loader places at ground height with no per-asset offset |
| `materials` | material count in the emitted file | palette: one material per asset is what per-city tint needs |
| `texture_bytes` | bytes of texture inside the file, 0 if untextured | budget; a pack atlas is declared on the pack instead |
| `categories` | `street`, `yard`, `landmark`, ... | placement rules |
| `cities` | `["*"]` for every city, or explicit city ids | per-city budget |

## The four things the pipeline needs to be true, which are the converter's job

1. **Metres.** Scaled so `height_m` is real, measured against a 1.7m human. Not "looks right".
2. **Grounded.** Lowest vertex at y = 0 in the emitted file, and `grounded: true`. The loader then places at ground height
   with no per-asset correction, which is the difference between a bench on a plaza and a bench sunk to its seat.
3. **One material per asset where possible.** Per-city tint multiplies a material colour; an asset with four materials and
   baked colours cannot be re-tinted into the palette without looking pasted on. If a model cannot be made to sit in the
   palette, say so in the record with a `"palette_note"` field rather than shipping it and hoping.
4. **Decimated to the per-asset budget** and the result counted, not estimated. `triangles` is the number in the file.

## What the repo side does with it

`ops/build-assets.mjs` validates the record, refuses anything that breaks the licence or attribution rules, sums triangles
per city and bytes across the library against the budget in the manifest, and regenerates the credits page from the same
data. A record that fails any of that stops the build with the asset id in the message.
