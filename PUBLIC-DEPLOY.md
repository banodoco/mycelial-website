# Public deployment boundary

Railway builds the two-stage [Dockerfile](Dockerfile) selected by
[railway.toml](railway.toml). The first stage runs `tools/package-public.py`
against the checkout in `/src` and verifies the result in `/public`.
Only `/public` is copied into the final Python 3.12 slim image. The container
starts `python3 serve.py` from that directory and reads `PORT` and
`DECK_ANGEL_KEYS` at runtime. Restarts reuse the verified artifact.

`PUBLIC_ORIGIN` and `RAILWAY_GIT_COMMIT_SHA` are Docker build arguments.
They default to `https://mycelial.works` and `unknown`, respectively.
Changing the origin or revision requires rebuilding the image.

[deploy/public-files.json](deploy/public-files.json) defines the allowlist.
`tools/check.sh` exercises the same packager locally. It verifies the
allowlisted file set, required URLs, forbidden paths and revision marker.
The packager substitutes `ORIGIN` in the five files listed in
[DEPLOY.md](DEPLOY.md#artifact-only-origin-substitution) and the deck preview
URL in the two deck templates. Other files must match the selected inputs
byte for byte.

The allowlist contains the browser entry files and runtime trees for assets,
content, the journey, journey-v6, the organism, ownership, static
captures/baked geometry, and the locally hosted Three.js modules.
`ownership/reasons.js` is generated
runtime data and is public even though lint correctly classifies it as generated.
The Three.js tree is public vendor code and remains excluded from application
lint/scanning.

The four `compactStyles` entries select generated stylesheets from
`deploy/compact/` at the original asset paths. The packager verifies both
the original and the compact CSS checksums. The manifest and private
build directory stay outside the artifact. The current JS snapshot is
hashed after minification and verified against a separate source digest.

The allowlist also ships `runtime-release.js`, `runtime-source.js` and the
retained `runtime/<sha256>/` snapshots. The Node builder checks the current
graph against source and verifies every retained snapshot. The Python
packager repeats the byte and hash checks during the Docker build.
Run `npm run runtime:build` before publishing changes to runtime inputs.
Commit generated changes, including any pruned directories, with the source.

`MAX_RETAINED_RELEASES = 6` limits the live `?rt=` selector to the current
snapshot and the previous five. Older snapshots from before the cleanup
are preserved in the Git tag `archive/pre-cleanup-2026-12-22`. To inspect
those with `?rt=`, serve a checkout of that tag in release mode.

Repository material is outside the boundary. In particular, `archive/`,
`journey-v6-plan/`, `docs/`, `tools/`, `deploy/`, `.desloppify/`, caches,
developer dependencies, capture `_check` output, and source artwork are not
copied. The capture comparison manifest is QA metadata and is omitted too.
Adding a new top-level runtime file or a new runtime file type requires
an intentional manifest change; the packager also verifies representative
required URLs and forbidden top-level paths.

## Local inspection

To inspect the same image locally, build it from the repository root and
open `http://127.0.0.1:8137/`. The revision marker at `/release-revision.txt`
should equal the supplied commit SHA.

```sh
docker build --build-arg RAILWAY_GIT_COMMIT_SHA="$(git rev-parse HEAD)" -t mycelial-public .
docker run --rm -p 127.0.0.1:8137:8137 mycelial-public
```

To inspect the artifact without Docker, use a temporary directory outside
the checkout.

```sh
artifact="$(mktemp -d /tmp/mycelial-public.XXXXXX)"
python3 tools/package-public.py "$artifact" \
  --origin https://mycelial.works --revision "$(git rev-parse HEAD)"
(cd "$artifact" && PORT=8137 python3 serve.py)
```

Remove the temporary directory after inspection. Running `python3 serve.py`
from the repository root still serves the development checkout on port 8137.
