# Agent instructions

## Runtime rebuild is mandatory before publishing

The site does not ship raw source directly. It ships an immutable packaged
runtime snapshot plus compact stylesheets and a generated portrait pool. Any
change that can affect those inputs must rebuild and stage the generated
outputs before opening a pull request.

Runtime inputs include (non-exhaustively):

- any module reachable from `main.js`, `organism/hero-spores.js`,
  `organism/hero-spores-worker.js`, or `hero-deco.js` (including `organism/`,
  `journey/`, `content/`, `vendor/three/`, the geometry manifest/bins, and
  `assets/contributor-portraits/profile-sprite.jpg`)
- any stylesheet listed in `deploy/public-files.json`'s `compactStyles`
  (`hero.css`, `journey/site.css`, `journey/cards/cards.css`, `mycelial.css`)
- `content/contributors.js` (generates `assets/contributor-portraits/pool.js`)

Required workflow for any such change:

```sh
npm run runtime:build   # writes the new runtime snapshot and all derived outputs
npm run runtime:check   # verifies committed bytes, compact CSS and history
npm run test:runtime    # runtime packaging regression suite
```

Stage every generated output in the same commit:

- `runtime/<new-sha256>/` (new snapshot directory; never delete or edit older merged snapshots)
- `runtime-release.js`
- `runtime-history.json`
- `deploy/compact/*` (especially `deploy/compact/manifest.json` and changed `deploy/compact/**/*.css`)
- `assets/contributor-portraits/pool.js` when `content/contributors.js` changes

Do not hand-edit generated files. Never revert a source change to make
packaging pass; rebuild the runtime instead. A source change that leaves the
packaged runtime stale is incomplete and will fail CI.

## Publishing protocol

- `main` is protected by an active repository ruleset: no direct pushes, no
  bypass actors (including administrators and integrations), and the required
  `runtime-freshness` check must pass before merge.
- Work on a branch and open a pull request against `main`.
- The GitHub Actions check `runtime-freshness` runs
  `npm run runtime:check` and is the authoritative gate. It must be green.
- Local hooks (`tools/pre-commit` and `tools/pre-push-runtime`) are helpful
  local guards only if installed, but they are not enforcement. The CI check
  and branch ruleset are the authority and also cover the GitHub file-update
  API and agents that never run local hooks.
- Before declaring a publish done, verify the PR's `runtime-freshness` check
  passed, the PR is mergeable, and the deployment for the merged commit
  succeeds.

If CI reports `runtime sources are stale` or `Compact artifact is stale`, run
`npm run runtime:build`, stage every generated output, commit, push, and
re-run the checks.
