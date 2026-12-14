#!/usr/bin/env python3
"""
Sketchfab connector for Vagro.

Search the Sketchfab Data API by licence, face budget and keyword, print the
fields we care about for each result, and download one named model at a time.

Why it is shaped like this:
  * Sketchfab publishes no rate-limit numbers, so this never parallelises and
    sleeps between calls. One request at a time, small pages, back off on 429.
  * It never mirrors a result set. `search` prints; only `download <uid>` fetches
    a file, and only the one you name. Sketchfab's developer guidelines forbid
    bulk re-distribution, and a 394KB game has no use for a catalogue dump.
  * The token is read from the environment or a file and is never printed,
    logged or echoed.

Auth: Sketchfab personal API token, sent as `Authorization: Token <token>`.
Get one at https://sketchfab.com/settings/password (account-wide, no scopes,
treat it as a password).

Usage:
  export SKETCHFAB_TOKEN=...                 # or pass --token-file PATH
  ./sketchfab_connector.py search --q "psx low poly" --licenses by,cc0 --max-faces 5000
  ./sketchfab_connector.py download <uid> --format gltf --out ./models
  ./sketchfab_connector.py me                # prove the token and show the account

Formats: gltf (a ZIP), glb (single file), usdz. glTF is usually the smallest
of the three for the same model, so it is the default.
"""

import argparse
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

API = "https://api.sketchfab.com/v3"
SITE = "https://sketchfab.com"
USER_AGENT = "vagro-sketchfab-connector/1.0 (+https://vagro.xyz)"

# Politeness: no parallel requests, a pause between calls, bounded retries.
REQUEST_PAUSE = 0.6      # seconds between any two API calls
MAX_RETRIES = 3          # on 429 / 5xx
DEFAULT_PAGE = 12        # well under the API's 24 cap

# Licence slugs this project accepts: CC0 and CC BY, nothing else. Kept here so a typo cannot quietly put a
# NonCommercial model in a commercial game.
#
# The first version of this list also allowed by-sa and by-nd with a warning line. That is wrong for us even though both
# permit commercial use: share-alike would force the whole game under the same licence the moment a model is adapted into
# it, and no-derivatives forbids adapting the model at all, which is the entire point of using one as a design source. A
# warning printed next to a model we then download is not a rule. They are refused like NonCommercial is.
COMMERCIAL_SAFE = ("cc0", "by")
REFUSED = {
    "by-sa": "share-alike: adapting it would force the game under the same licence",
    "by-nd": "no derivatives: adapting the model is the reason we want it",
    "by-nc": "non-commercial: the game is commercial",
    "by-nc-sa": "non-commercial and share-alike",
    "by-nc-nd": "non-commercial and no-derivatives",
}


def die(msg, code=1):
    sys.stderr.write("error: %s\n" % msg)
    sys.exit(code)


def token_from(args):
    if args.token_file:
        try:
            with open(args.token_file, "r", encoding="utf-8") as fh:
                tok = fh.read().strip()
        except OSError as exc:
            die("cannot read token file: %s" % exc)
        if tok:
            return tok
        die("token file is empty")
    tok = os.environ.get("SKETCHFAB_TOKEN", "").strip()
    if tok:
        return tok
    return None


def request(url, token=None, raw=False):
    """One HTTP GET, with a pause before it and bounded retries on 429/5xx."""
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    if token:
        headers["Authorization"] = "Token " + token

    for attempt in range(1, MAX_RETRIES + 1):
        time.sleep(REQUEST_PAUSE)
        req = urllib.request.Request(url, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                body = resp.read()
                if raw:
                    return body
                return json.loads(body.decode("utf-8"))
        except urllib.error.HTTPError as exc:
            if exc.code == 429 or 500 <= exc.code < 600:
                wait = 5 * attempt
                sys.stderr.write("throttled (%s), waiting %ss before retry %d/%d\n"
                                 % (exc.code, wait, attempt, MAX_RETRIES))
                time.sleep(wait)
                continue
            if exc.code == 401:
                die("token refused (401). Check the token, or that it still exists. "
                    "Not retrying.")
            if exc.code == 403:
                die("forbidden (403): this model or endpoint is not available to "
                    "this account. Not retrying.")
            detail = ""
            try:
                detail = exc.read().decode("utf-8", "replace")[:300]
            except Exception:
                pass
            die("HTTP %s for %s %s" % (exc.code, url, detail))
        except urllib.error.URLError as exc:
            if attempt == MAX_RETRIES:
                die("network error for %s: %s" % (url, exc.reason))
            time.sleep(3 * attempt)
    die("gave up after %d attempts: %s" % (MAX_RETRIES, url))


def slug_for(name):
    s = name.lower()
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s


def page_url(model):
    """Canonical Sketchfab page URL: /3d-models/<title-slug>-<uid>."""
    return "%s/3d-models/%s-%s" % (SITE, slug_for(model.get("name", "")), model["uid"])


def human(n):
    if not n:
        return "-"
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1024 or unit == "GB":
            return ("%d%s" % (n, unit)) if unit == "B" else ("%.1f%s" % (n, unit))
        n /= 1024.0


def archive_size(model, kind):
    arch = (model.get("archives") or {}).get(kind) or {}
    return arch.get("size") or 0


def row(model):
    lic = (model.get("license") or {})
    user = (model.get("user") or {})
    return {
        "name": model.get("name", ""),
        "uid": model.get("uid", ""),
        "url": page_url(model),
        "author": user.get("displayName") or user.get("username") or "",
        "licence": lic.get("label", ""),
        "licence_slug": lic.get("slug", ""),
        "faces": model.get("faceCount") or 0,
        "verts": model.get("vertexCount") or 0,
        "gltf": archive_size(model, "gltf"),
        "glb": archive_size(model, "glb"),
        "usdz": archive_size(model, "usdz"),
        "source": archive_size(model, "source"),
    }


def cmd_search(args):
    licences = [s.strip() for s in (args.licenses or "").split(",") if s.strip()]
    for slug in licences:
        if slug not in COMMERCIAL_SAFE:
            why = REFUSED.get(slug, "not a licence this project accepts")
            die("licence %r refused: %s. Allowed: %s"
                % (slug, why, ", ".join(COMMERCIAL_SAFE)))

    params = {"type": "models", "downloadable": "true", "count": str(args.page_size)}
    if args.q:
        params["q"] = args.q
    if licences:
        params["licenses"] = ",".join(licences)
    if args.max_faces:
        params["max_face_count"] = str(args.max_faces)
    if args.min_faces:
        params["min_face_count"] = str(args.min_faces)

    results, url = [], "%s/search?%s" % (API, urllib.parse.urlencode(params))
    while url and len(results) < args.limit:
        payload = request(url)
        results.extend(payload.get("results") or [])
        url = payload.get("next")
        if not args.limit or len(results) >= args.limit:
            break

    results = results[: args.limit]

    if args.max_gltf:
        results = [m for m in results if archive_size(m, "gltf") <= args.max_gltf]

    if args.json:
        print(json.dumps([row(m) for m in results], indent=2))
        return

    if not results:
        print("no matches")
        return

    print("%-42s %-8s %-6s %-9s %-9s %-22s %s"
          % ("NAME", "FACES", "LIC", "GLTF", "GLB", "AUTHOR", "URL"))
    for m in results:
        r = row(m)
        lic = "CC0" if r["licence_slug"] == "cc0" else r["licence"].replace("CC Attribution", "CC BY")
        print("%-42s %-8d %-6s %-9s %-9s %-22s %s"
              % (r["name"][:42], r["faces"], lic[:6], human(r["gltf"]),
                 human(r["glb"]), r["author"][:22], r["url"]))
        if r["licence_slug"] not in COMMERCIAL_SAFE:
            print("%-42s   ! %s - do not download this one"
                  % ("", REFUSED.get(r["licence_slug"], "licence not accepted")))


def cmd_me(args):
    token = token_from(args)
    if not token:
        die("no token. Set SKETCHFAB_TOKEN or pass --token-file.")
    me = request("%s/me" % API, token)
    print(json.dumps({
        "username": me.get("username"),
        "displayName": me.get("displayName"),
        "profileUrl": me.get("profileUrl"),
        "account": me.get("account"),
        "modelCount": me.get("modelCount"),
        "email": me.get("email"),
    }, indent=2))


def cmd_download(args):
    token = token_from(args)
    if not token:
        die("no token. Set SKETCHFAB_TOKEN or pass --token-file.")

    meta = request("%s/models/%s" % (API, args.uid), token)
    name = meta.get("name") or args.uid

    payload = request("%s/models/%s/download" % (API, args.uid), token)
    entry = payload.get(args.format)
    if not entry:
        available = ", ".join(sorted(k for k, v in payload.items() if isinstance(v, dict)))
        die("no %s download for %s. Available: %s" % (args.format, args.uid, available or "none"))

    os.makedirs(args.out, exist_ok=True)
    ext = {"gltf": "zip", "glb": "glb", "usdz": "usdz", "source": "zip"}[args.format]
    safe = re.sub(r"[^A-Za-z0-9._-]+", "_", name)[:60] or args.uid
    path = os.path.join(args.out, "%s-%s.%s" % (safe, args.uid[:8], ext))

    sys.stderr.write("downloading %s (%s) as %s\n" % (name, human(entry.get("size")), args.format))
    # The signed URL needs no auth and expires within minutes: fetch it now.
    data = request(entry["url"], raw=True)
    with open(path, "wb") as fh:
        fh.write(data)

    print(json.dumps({
        "name": name,
        "uid": args.uid,
        "url": page_url(meta),
        "author": (meta.get("user") or {}).get("displayName", ""),
        "licence": (meta.get("license") or {}).get("label", ""),
        "faces": meta.get("faceCount"),
        "format": args.format,
        "reported_size": entry.get("size"),
        "actual_bytes": len(data),
        "path": path,
    }, indent=2))


def main():
    ap = argparse.ArgumentParser(description="Sketchfab connector: search by licence, "
                                             "face budget and keyword; download one model.")
    ap.add_argument("--token-file", help="file holding the API token (or set SKETCHFAB_TOKEN)")
    sub = ap.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("search", help="search downloadable models")
    s.add_argument("--q", default="", help="keyword, e.g. 'psx low poly'")
    s.add_argument("--licenses", default="cc0,by",
                   help="comma-separated licence slugs. Only cc0 and by are accepted; anything "
                        "else is refused before a request is made. Default: cc0,by")
    s.add_argument("--max-faces", type=int, default=0, help="maximum triangles")
    s.add_argument("--min-faces", type=int, default=0, help="minimum triangles")
    s.add_argument("--max-gltf", type=int, default=0,
                   help="drop results whose glTF ZIP exceeds this many bytes")
    s.add_argument("--limit", type=int, default=12, help="results to print (default 12)")
    s.add_argument("--page-size", type=int, default=DEFAULT_PAGE,
                   help="API page size, 24 max (default 12)")
    s.add_argument("--json", action="store_true")
    s.set_defaults(func=cmd_search)

    d = sub.add_parser("download", help="download one model, by uid")
    d.add_argument("uid")
    d.add_argument("--format", default="gltf", choices=["gltf", "glb", "usdz", "source"])
    d.add_argument("--out", default=".", help="output directory")
    d.set_defaults(func=cmd_download)

    m = sub.add_parser("me", help="prove the token and show the account")
    m.set_defaults(func=cmd_me)

    args = ap.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
