# Deploying Mycelial

## Mycelial Railway service

Railway uses the two-stage [Dockerfile](Dockerfile) configured in
[railway.toml](railway.toml). The first stage runs `tools/package-public.py`
to build and verify `/public`. The final Python 3.12 slim image copies only
that directory from the build stage. Its default command starts
`python3 serve.py` in `/public` on Railway's `PORT`. Leave the Railway start
command unset so restarts use the packaged files directly.

- At build time, an unset or empty `PUBLIC_ORIGIN` defaults to
  `https://mycelial.works`. Set the absolute HTTPS origin in Railway at
  build time and runtime. The server uses it to mark deck cookies secure.
  Changing the packaged origin requires rebuilding the image.
- Railway supplies `RAILWAY_GIT_COMMIT_SHA` at build time for
  `release-revision.txt`. Local Docker builds default to `unknown`.
- At runtime, set `DECK_ANGEL_KEYS` to a comma-separated list of 12–128
  character alphanumeric keys. Keep these out of the image.

Share a deck link as `<origin>/deck/angel?key=<key>`. Develop the deck in
`mycelial/` as before; production maps it to `/deck/angel/` and keeps the
source `/mycelial/` view for local development only.

[deploy/public-files.json](deploy/public-files.json) defines the public
allowlist. See [PUBLIC-DEPLOY.md](PUBLIC-DEPLOY.md) for the deployment boundary
and local inspection workflow.

## Preparing a release

Work on a branch. If scene or content changes require new geometry, favicons
or captures, follow [BUILDING.md](BUILDING.md) first. Use `tools/build.sh`
or `tools/build.sh --with-captures`. Run `npm ci` if dependencies changed.

Before publishing changes to runtime inputs, contributor data or the four
homepage stylesheets, run

```sh
npm run runtime:build
npm run runtime:check
npm run test:runtime
```

Stage the changed source and all generated changes together, including
`assets/contributor-portraits/pool.js`, `ownership/blurbs.js`, `deploy/compact/`, `runtime-release.js`,
`runtime-history.json` and additions and removals under `runtime/`.
The builder's `MAX_RETAINED_RELEASES = 6` keeps the current snapshot and
the previous five. Leave the contents of retained snapshots intact.

The builder extracts the four portrait fields for the homepage and writes
the public contributor sentences in a separate module for the ledger.
It compacts application JavaScript with esbuild before hashing the native
module tree. Vendored code, baked geometry and the portrait sprite retain
their original bytes. The Python packager serves the compact CSS at its
existing URLs, so a CSS-only change keeps the same JS snapshot. Pages and
local source mode continue to use the readable stylesheets.

`runtime-release.js` installs the import map before the two inline module
entries run. Its only mutable pointer selects one immutable directory, so
Pages' ten-minute caching may select an older complete release rather than
mix module revisions. `npm run check` and the public packager reject a stale or modified
snapshot. The focused `tools/pre-push-runtime` guard verifies the committed
tree being pushed to `preview/true-union` or `main`; install it with
`ln -s ../../tools/pre-push-runtime .git/hooks/pre-push` when no existing
pre-push hook or custom hooks directory is configured. An existing hook
should invoke this guard rather than be overwritten. The larger pre-commit
hook is optional and is not installed by the snapshot builder.

The builder embeds the retained list from `runtime-history.json` in
`runtime-release.js`. Use `?rt=<8-64 hex prefix>` to select a unique retained
snapshot and show a red badge with older/newer/live links. A prefix outside
the retained list falls back to the live build. For older pre-cleanup
snapshots, check out the Git tag `archive/pre-cleanup-2026-12-22` in a
separate worktree and run its release server locally. Only the module graph
changes under `?rt=`. The HTML, root CSS and classic scripts come from the
checkout being served. Use `?diag=1` or `?diag=quiet` to load the root-level
`diag.js` flight recorder first. Neither parameter persists. See
[the investigation guide](docs/polish/hunt-howto.md).

For local development, `python3 serve.py` supplies `runtime-source.js` in
place of the generated map, including for LAN clients. Source edits appear
immediately. To inspect exactly what Pages will load, use
`RUNTIME_MODE=release PORT=8139 python3 serve.py`. Packaged public directories
default to release mode because they have no developer `tools/` directory.
The HTML always retains a static door; bootstrap or entry failures also show
a static exit and an explicit Reload action.

Run `npm run check` and `tools/check.sh` for the local release checks,
including the public artifact allowlist and byte-roundtrip verification.
The required `runtime-freshness` workflow runs `npm run runtime:check`,
including the owner and evidence checks in `npm run reasons:check`.
Open a pull request against protected `main`. Confirm that the required
`runtime-freshness` check passes and the PR is mergeable before merging.
The legacy `tools/release.sh` script pushes directly to `main`, which the
branch rules prohibit.

## Public boundary

Do not maintain a second file list here. `deploy/public-files.json` is the
executable source of truth for included trees/files, required runtime URLs,
and forbidden repository-only paths. `tools/package-public.py` fails closed
when that boundary is incomplete or leaks an excluded path.

## Host configuration

- **MIME**: `.js` must serve as `text/javascript` (object-store hosts often
  need this set explicitly). No other special types (all GLSL is inline).
- Keep each verified `runtime/<sha256>/` directory intact. The release
  server gives its JS, JSON, geometry and portrait assets one year of
  immutable caching. The HTML and `runtime-release.js` stay uncached. During
  packaging the homepage preload and script receive the same `?v=` suffix
  from the first 16 hex digits of the bootstrap's SHA-256. This prevents
  Safari reusing an earlier runtime after deployment. Keep both source URLs
  as `./runtime-release.js`. Unversioned brand and Mycelial
  font files revalidate. Public card artwork, preview clips, fonts and the
  Discord fallback can be reused for five minutes. Source mode keeps its
  no-store policy.
- Keep gzip enabled for text and raw geometry. The four chapter binaries
  total 6.26 MB and transfer as 2.02 MB with gzip. A proxy should preserve
  `Vary: Accept-Encoding` and leave byte ranges uncompressed.
- The Mycelial font sources are retained alongside their WOFF2 versions.
  To regenerate one, use FontTools with Brotli installed and run
  `fonttools ttLib.woff2 compress assets/fonts/mycelial/dm-sans-regular.ttf`
  or the corresponding source filename.
- **CSP**: if any CSP is applied, the inline `<script type="importmap">` in
  index.html needs a nonce or sha-256 hash or the whole site dies.

## Artifact-only origin substitution

`sitemap.xml` and the three page heads (`index.html`, `static/index.html`,
`ownership/index.html` — their `og:url`/`og:image`/canonical, which must be
absolute, plus the homepage's JSON-LD block) and `404.html` (its home link
and icon — self-contained otherwise, since hosts serve it at arbitrary
depths) use the placeholder `ORIGIN`; robots.txt's `Sitemap:` line
uses a relative path. `tools/package-public.py --origin ...` substitutes
`ORIGIN` in exactly these five files — `PLACEHOLDER_FILES`, the declared
set — inside the public artifact. The packager also replaces
`__OG_IMAGE_URL__` in `mycelial/index.html` and `mycelial/gate.html` with
the absolute deck preview URL. Verification rejects unresolved placeholders
and checks every other selected file against its input, including compact CSS.
The source checkout stays unchanged.

## Verifying the Railway deployment

After merging, check that Railway successfully deployed the merged commit.
Compare the live revision marker with that commit's full SHA. Use the
service's configured origin if different from the default.

```sh
railway status --json
curl -fsS https://mycelial.works/release-revision.txt
```

### Browser cache

Use the release server's cache rules above. To measure a cold and repeat
visit with the real release map, run `TEST_URL=http://127.0.0.1:8137 node tools/profile-journey.mjs`
against the packaged server. The default profile uses a 412 × 780 viewport,
6 Mbps down and 60 ms latency. Set `MBPS=0` for an unthrottled run.
Use `--aerial` to sample the opening and early animation, or `--endpoint` to
count instanced shell triangles at the final pose. Add `--portrait` to
measure at 390 × 844.
See [the startup and aerial investigation](docs/polish/loading-and-aerial.md)
for interpretation and limitations.

## Field monitoring

Load the site with `?debug=1` to render collected page errors on screen
(`window.__pageErrors` counts them; the overlay lists deduped messages).

## Known shipping placeholders (accepted for launch, tracked)

- ~~All outbound links are `href="#"` and 56 `[PLACEHOLDER]` tokens render~~ —
  **resolved 2026-08-16.** Every destination is now one banodoco.ai itself
  uses, and no placeholder token ships. One node deliberately has no link and
  says "Coming soon": `tworp`.
- ~~The Owned portrait field ships procedural~~ — **resolved 2026-08-16.** It
  ships real contributor photographs from Banodoco's own published sprite,
  sixteen dealt at random out of 120 per load. `?photos=0` forces the old
  procedural look if a venue machine struggles with the atlas bake.
- `hivemind` is wired to github.com/banodoco/hivemind. It is absent from
  banodoco.ai entirely, which is why it briefly shipped as "Coming soon" —
  the project lives in its own repository. Only `tworp` is still unbuilt.
