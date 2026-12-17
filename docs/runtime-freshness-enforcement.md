# Runtime freshness incident and enforcement (2026-12-17)

## What happened

Two commits were pushed directly to `main` without regenerating the packaged
runtime:

- `b9cf4065` — extended sidebar chapter header highlights to the panel edges
  (`journey/site.css` changed).
- `9011b4fa` — lengthened the initial mushroom growth choreography by 50%
  (`main.js` changed).

The first change made the deployable compact stylesheet stale, so `30bfec4f`
reverted the `journey/site.css` change instead of rebuilding it. That restored
deployability temporarily but dropped the intended visual change. `17ab9b13`
then added the `Runtime freshness` workflow, but no branch rule required it.
When `9011b4fa` was pushed, the check ran after the push and failed:

```
Runtime freshness run 50170596955 (push, 9011b4fa)
Error: Compact artifact is stale: manifest.json; run npm run runtime:build
```

The Railway deployment for `9011b4fa` also failed (`Deployment failed`).

## Root cause, with evidence

GitHub accepted the direct pushes because `main` had no protection that could
stop them:

- `GET repos/banodoco/mycelial-website/branches/main/protection` returned
  HTTP 404 `Branch not protected` (before the fix).
- `GET repos/banodoco/mycelial-website/rulesets` returned `[]` (before the fix).
- `GET repos/banodoco/mycelial-website/rules/branches/main` returned `[]`
  (no effective repository rules; before the fix).
- Repository permissions for the pushing account included `admin: true`, and
  no required status checks or bypass restrictions existed.

Consequently there was nothing to reject a direct push, a direct GitHub
file-update API commit, or an administrator/integration push. The
`Runtime freshness` workflow only triggered after the push (`on: push`) and was
not a required check on any pull request or protection rule, so it was purely
advisory. The local hooks in `tools/pre-commit` and `tools/pre-push-runtime`
are optional local installs (`ln -s ... .git/hooks/...`) and do not run for
GitHub API commits or for clones where they were never installed.

Deployment evidence for the affected commits:

- `b9cf4065` deployment `8646766468`: final status `failure`
- `30bfec4f` deployment `8646874793`: `success` (after reverting the CSS)
- `17ab9b13` deployment `8646885545`: `success`
- `9011b4fa` deployment `8647159478`: final commit status `failure`
  (`Deployment failed`)

## Repair

`af66bfc` (PR #11, merge commit `2892407d`) restored the `journey/site.css`
change from `b9cf4065` and ran `npm run runtime:build`. The new runtime hash is
`3686fb61a2200e5f36666ee3ab58cb6a59a178c2c42ee726d2c8aaa7dca330a8`.

Verification of the committed and deployed bytes:

- `runtime/3686.../main.js` contains both intro durations `5.775` and `5.025`
  (the 50% longer `INTRO_S` values from `9011b4fa`).
- `deploy/compact/journey/site.css` (and the deployed
  `https://www.mycelial.works/journey/site.css`) contains the 12
  `--menu-inline-padding` declarations, including the full-bleed header tint.
- `runtime-release.js` points at the new hash and the deployed
  `release-revision.txt` equals `2892407d630e818ae7513a256bb53ed6aeefbfc8`.
- `npm run runtime:check`, `npm run test:runtime`, and
  `tools/package-public.py` packaging passed.
- Main `Runtime freshness` run `50172886425` succeeded; deployment
  `8647440748` succeeded (`Success - www.mycelial.works`).

## Enforcement now in place

Repository ruleset `29855121` — **Protect main: PR and runtime freshness** —
is active for `~DEFAULT_BRANCH` (`main`) with `bypass_actors: []`:

- `deletion`
- `non_fast_forward`
- `pull_request` (merge/squash/rebase, stale review dismissal, conversation
  resolution required, 0 required approvals so normal self-service PRs work;
  `require_extra_approval_for_unattributed_changes: true`)
- `required_status_checks`: context `runtime-freshness`, GitHub Actions app
  integration id `15368`, with `strict_required_status_checks_policy: true`
  (branch must be up to date before merging)

There is no administrator or integration bypass actor, so direct pushes,
GitHub file-update API commits to `main`, and merges with stale runtime sources
are rejected by GitHub regardless of origin.

Negative test: PR #12 (`test/stale-runtime`, source-only change with no
runtime rebuild) ran `runtime-freshness` to `FAILURE` (run `50172914110`),
showed `mergeStateStatus: BLOCKED`, and `gh pr merge 12 --merge` was rejected
with "the base branch policy prohibits the merge". The test PR and branch were
then closed/deleted.

Positive test: PR #11, with a freshly rebuilt runtime, passed
`runtime-freshness` and merged normally through the same protected branch.
