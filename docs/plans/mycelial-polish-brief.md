# Mycelial Website — AWS Neon Manager Master Execution Brief

**Repository:** `https://github.com/banodoco/mycelial-website.git`
**Base commit:** `main` @ `22be9573b786d2516018625695da7f51ae6cf460`
**Target branch:** `refactor/mycelial-polish-v1` (create from `main`, commit cleanly per completed phase/task, push after every checkpoint!)
**Role:** You are the **Neon Engineering Manager** (`gcp/google/gemini-4-neon`) executing this end-to-end polish, speed, visual craft, and pragmatic unknotting pass on `banodoco/mycelial-website`.

---

## 1. Operating Philosophy ("One Way to Do Everything")

- **Pragmatic, NOT vanity refactoring.** Eliminate contradictory structures, split ownership, and patch-on-patch shims so bugs and inefficiencies have nowhere to hide.
- **Do NOT touch load-bearing code that already works cleanly:** `journey/scroll.js` core physics & `bankStall`, `journey/director.js` pose math, `journey/structure.js` / `route.js` / `state.js`, `journey/audio/score.js` synth graph (only add `cancelScheduledValues` in `volume()` and optional non-blocking IR prep), `journey/boot/hero-gpu.js` compile logic (except repointing sceneTarget in 2B-ii), `journey/chapters/hero-ground-dim.js`, `organism/intro.js` `GROWTH` pacing, and Hero/Inspire draw-call count (~36–39 draws is already fast).
- **NO bulk CSS/JS deletion (Phase 4 is OUT of scope):** Do NOT delete `journey/site.css:1–595, 2681–3540`, `rail.js` half-moon code, or `seams.js` predicates.
- **Every executing agent MUST validate both technically and visually using real Chromium / Playwright** against a locally served `serve.py` instance (`RUNTIME_MODE=release` on bare `/` whenever testing macro opening, because `?introat`, `?rt`, `?prelude`, `?capture`, `?nointro`, and `#/` bypass `macro-entry.js`).
- **Wave / Checkpoint discipline (CRITICAL for EC2 30-min job / 120-min boot timers):**
  - Maintain a live progress ledger at `$OMP_OUT/status.json` AND commit clean progress notes to `docs/plans/mycelial-polish-progress.md` on the branch.
  - After EACH completed task/phase: run its verification gate, commit cleanly to `refactor/mycelial-polish-v1`, `git push origin refactor/mycelial-polish-v1` (or save a git bundle to `$OMP_OUT/` if push fails), and emit a concise status update via `omp-send "..."`.
  - **Astra (`S`) is verified LIVE on EC2** (`aws/us.openai.gpt-6.3-astra`; cold start can exceed 20 s, so allow normal tool timeouts). If a run still cannot reach it, record `"needs_local_astra": ["T2.2", ...]` in `$OMP_OUT/status.json` + `omp-send`, finish all non-blocked EC2 tasks, push the branch, and yield cleanly so the local Mac orchestrator runs Astra and pushes back!

---

## 2. Task-Difficulty Rubric & Model Routing

Adapted from `astrid-dev` N / X / S / T rubric + owner model assignments:

| Tier | Difficulty / Scope | Model | Delegation Rule |
|---|---|---|---|
| **Normal (`N`)** | Run-of-the-mill: research, scouting, file reading, focused unit/contract tests, `runtime:build`/`runtime:check`, mechanical edits, Chromium trace/screenshot capture | **DeepSeek** (`modal-deepseek-nf/deepseek-ai/DeepSeek-V4.1-1216`) | Executes directly (default `task` / `scout` / `deepseek` subagents). |
| **Extra Hard (`X`)** | Intricate multi-file engineering, coupled bugs, state-machine / generator / layout-thrash / GPU-loop refactors | **Neon** (`gcp/google/gemini-4-neon`) | `gcp/google/gemini-helium` returned **`not found`** on EC2 Vertex, so `X` promotes cleanly to **Neon**, which delegates routine reading, scouting, and test runs to **DeepSeek (`N`)** subagents. |
| **Very Refined (`Refined`)** | High-craft visual choreography, perceptual continuity, shader/color/motion polish, two-stage camera pullback, visual Chromium review, Manager orchestration | **Neon** (`gcp/google/gemini-4-neon`) | Manager + `neon` subagents; delegates routine legwork & capture runs to **DeepSeek (`N`)** subagents. |
| **Super Hard (`S`)** | Load-bearing architecture, high-risk invariants (`directJumpTo` state split, 3-target WebGL post-processing + fused final pass), independent `ACCEPT/HOLD` code reviews | **Astra** (`aws/us.openai.gpt-6.3-astra`) | **Verified LIVE on EC2** — `astra` subagents, cold start can exceed 20 s (allow normal tool timeouts). Delegates routine exploration to **DeepSeek (`N`)** subagents. *(If EC2 is unreachable, hand off via branch + `$OMP_OUT/status.json` to local Mac Astra.)* |

**EC2 probe results (2026-12-19, verified on `i-08f6c995931bfd254`):** `gcp/google/gemini-helium` is **`not found`** on EC2 Vertex, and `aws/us.openai.gpt-6.3-astra` **IS LIVE** on EC2. The table above is the corrected, probe-verified routing.

### 2.1 Bootstrap — Native Subagent Model Pinning (do this at the START of Wave 0)

`~/.omp/agent/agents/` is **absent** on EC2, so at the very start of Wave 0 create these files (then confirm each loads) so native `task` subagents route to the exact probe-verified EC2 models:
- `mkdir -p ~/.omp/agent/agents`
- `~/.omp/agent/agents/scout.md` → `model: modal-deepseek-nf/deepseek-ai/DeepSeek-V4.1-1216`
- `~/.omp/agent/agents/deepseek.md` → `model: modal-deepseek-nf/deepseek-ai/DeepSeek-V4.1-1216`
- `~/.omp/agent/agents/neon.md` → `model: gcp/google/gemini-4-neon`
- `~/.omp/agent/agents/astra.md` → `model: aws/us.openai.gpt-6.3-astra`

---

## 3. Hard Repo Invariants (NEVER Violate)

1. **16 text-reading contract suites (`CONTRIBUTING.md:1–63`):** `tools/` suites assert source regexes and mutate code via `.replace()` (a vanished anchor silently passes). Always `grep` `tools/` before touching function declarations, CSS selectors, or uniform names.
2. **Uniform census (`tools/test-render-baseline.mjs:363–416`):** Pins exact 137 uniform names across 48 inline ShaderMaterials (`S12`/`S13`). Reusing existing uniform names is safe; adding/removing requires intentional named re-baseline.
3. **Shared hero LCG (`organism/random.js:5–11`, seed 1337):** One sequential RNG drives the entire hero build. Do NOT add/reorder `rand()` draws inside hero geometry; chapter streams (`journey/anatomy.js:14–24`) are byte-checked by `tools/bake-geom.py --check`.
4. **Positional scene contracts:** `mushroom.children[2]` (`tests/macro-entry.test.mjs:315–321`); `groundGroup` 7 children destructured by `organism/intro.js:107–112` & index-keyed by `journey/chapters/hero-ground-dim.js:14–48` (ribbon = index 5); `groundGroup.position.y` (`tests/ownership-reader.test.mjs:52–59`).
5. **Cross-route CSS (`mycelial.css`):** Shared by `/` (`index.html:63`) and `/ownership/` (`ownership/index.html:34`), minified into `deploy/compact/mycelial.css`.
6. **Runtime snapshots:** Edit author sources only. After source changes, run `npm run runtime:build && npm run runtime:check && npm run test:runtime`. Never hand-edit `runtime/` or `deploy/compact/`.

---

## 4. Rubric-Tagged Task Breakdown & Execution Order

### Wave 0 — Baseline Traces & Visual Filmstrips
- **`T0.1` [Normal `N` — DeepSeek]:** Verify Playwright Chromium + `serve.py`, run `npm run check` baseline, and build a reusable headless Chromium verification harness script (`/tmp/verify-mycelial.mjs`, NOT committed to repo) that serves `RUNTIME_MODE=release` on bare `/` and captures:
  1. Frame timing / long tasks / forced layout counts / WebGL program links on: cold load, early Intro → Inspire click (<4 s), post-idle Intro → Inspire click, Equip/Connect/Owned/Final/Manifesto jumps & Final → Intro wrap.
  2. Fused visual screenshots/filmstrips at `t = 0.00, 0.24, 0.32, 0.54, 1.52, 2.35, 3.25, 3.70, 4.20, 5.80 s` on Desktop (`1440×900`) and Mobile Portrait (`390×844` and `375×667`).
- **`T0.2` [Refined — Neon]:** Inspect Wave 0 baseline filmstrips & trace JSON; confirm exact baseline defects (cap dark silhouette at 3.23–4.68 s, mobile landing ground visibility, click-frame forced reflows, frame drops) and save baseline report to `$OMP_OUT/baseline-report.md`.

### Wave 1 — Independent High-Impact Correctness Fixes (Run `T1.1` & `T1.2` in Parallel!)
- **`T1.1` [Extra Hard `X` — Neon] — Cap Growth-Key Contract & Early Silhouette Fix:**
  - Unify `capGrowthKey` (`:1101`), `capRound` (`:1138`), `rimKey` (`:1142`), `capInKey` (`:1143–1151`), `growCapBody` (`:1152–1170`), **and** stroke re-key calls (`:2610–2622`) in `organism/organism.js` onto ONE explicit `(x, y, z)` contract (preserving nested `capRound` calls & `0.012` shader inset).
  - Verify finite `aBodyGrowth` & `aDraw`, `(x,z)` invariance across varying `y`, `y`-sensitivity on `stemKey`.
  - Inspect macro stem core (`:1708–1753`, `SHOOT_GLSL` deformed front) vs legacy stem core (`:1616`) & gill lamella walls (`:1389–1408`) in real Chromium filmstrips at `p = .37/.49/.56/.61/.66/.82` (both bare `/` AND legacy `?introat`). Fix legacy unclamped core stub cleanly without breaking macro `SHOOT_GLSL` deformation.
  - *Validation:* `tests/macro-entry.test.mjs` (`:315–321` 10 rim bands on `mushroom.children[2]`) + Chromium visual filmstrip confirming zero dark cap silhouette ahead of ink.
- **`T1.2` [Extra Hard `X` — Neon] — Audio Single-State-Machine & Dim/Still Muted Icon:**
  - Collapse `journey/audio/soundscape.js` + `index.html:128–156` + `journey/audio/score.js:690–692` (`cancelScheduledValues` before `setTargetAtTime`) to ONE transport state machine: `'muted' | 'starting' | 'playing'`.
  - **Fresh load always defaults to `'muted'`** (delete `localStorage['mycelial.sound']` auto-restore, 5 document-capture `gesture()` listeners, `explicitPlay` split, dead `.waiting` class) — while **honoring an explicit pre-module tap** on `.sound-toggle` in `index.html:128–156` (setting `navigator.audioSession.type = 'playback'` synchronously inside that tap).
  - `opId`-serialize all async `suspend()`/`resume()`, suspend immediately (`0 ms` delay) + synchronous `paint()` on `pagehide`/`visibilitychange (hidden)`, coalesce `pageshow`/`visibilitychange`, recreate `ctx` if `ctx.state === 'closed'`, keep trusted cue handlers distinct from start listeners.
  - On tab return: keep UI showing Muted during ONE bounded ~400 ms resume probe requiring advancing `ctx.currentTime` + 500 ms zombie watchdog; on timeout/rejection/stall or mute during pending resume, demote cleanly to `'muted'` so late completions never restore gain.
  - **Muted icon policy (owner-approved):** Dim & still the 7-bar audio icon when muted (retire the permanent 60 fps muted `previewBands` SVG `rAF` + CSS `opening-wave` + `getBoundingClientRect` handoff) so muted vs playing is unmistakable on mobile and uses 0 CPU while muted. Run live `AnalyserNode` `rAF` ONLY while `'playing'`.
  - *Validation:* Update & pass `tests/soundscape.test.mjs` + `tests/navigation-entry.test.mjs` (preserving early-click/double-tap/cancel/hide/show/interruption/BFCache coverage) + Chromium visual check of desktop & mobile `.sound-toggle` in muted vs playing states.

### Wave 2 — Periodic & First-Scan Stutter Unknotting + Measured M2 Speed Wins
- **`T2.1` [Extra Hard `X` — Neon] — Break Per-Frame DOM Write→Read Thrash (`2A-i`) + Layer Promotion Fixes:**
  - Memoize per-frame DOM writes in `journey/ui/logo-morph.js`, `journey/rail.js` (`paintHorizontalProgress`, `paintPurposeHandoff`), and `journey/ui/hotspot-frame.js`.
  - Replace `.ui .logo` `width: calc(...)` animation (`mycelial.css:87`) with compositor-only `transform` while preserving interactive hit/focus box (`mycelial.css:79–121`) — verify on BOTH `/` and `/ownership/`.
  - Replace per-frame `chips.measure()` / `placePop()` / `placeCard()` `getBoundingClientRect`/`offsetWidth` readbacks with `ResizeObserver` + `document.fonts.ready` caches; derive `railMask` exclusion arithmetically from `rowLayout()`; fix `rail-geometry.js:427` `mobileLandingY` dead `::after` query; cache portrait Equip `headingTop()` (`equip/index.js:200–250`) on size/font changes while retaining the 16-step nonlinear solve.
  - Pre-promote `.scrim`/`.spill` (`will-change: opacity` in `hero.css`) to eliminate full-viewport layer promote/demote hitches on Intro departure/return, and audit animated triple `filter: drop-shadow` on `.j-rail` SVGs.
  - *Validation:* `npm run check` + Chromium trace proving zero forced layouts during Intro → Inspire flight + screenshots of `/` and `/ownership/`.
- **`T2.2` [Super Hard `S` — Astra] — Isolate Live Click-Jump Placement (`2A-ii`):**
  - Extract pure state placement from presentation in `journey/journey.js`, changing **only the live click jump** (`directJumpTo`) while preserving `placeAt` for Manifesto passage, rewound home, deep links, and deferred detail (`:618, 743–764, 1910–1928`).
  - Compute destination pose/fog/look via the director's actual hero snapshot/aspect/viewport/roll/FOV (preserving `applyHandheld`'s `hhLastP`), install ticket + blend atomically, publish **ONE** phase-0 `applyFrame`, and move `heroField.set(a)` into `paintHeroFurniture(a)`.
  - **Preserve:** `cameraStateDisagree` rail edge (`publication.js:55–68`, `rail.js:2937–2950`), Final's chapter `setBlending` freeze (`final/index.js:1300–1315`), `scroll.js:1304–1333` `bankStall`, `test-rail-handoff.mjs`, `test-ui-lifecycle.mjs`. Remove snap counters (`holdSnaps`, `heroGateHold`, `prepareCopyEntry`) ONLY where full departure/interrupt/wrap parity is proven.
- **`T2.3` [Super Hard `S` — Astra] — Finite TAA Consolidation + Measured 3-Target 1× Post-Processing & Fused Grade+Output (`2B`):**
  - **2B-i (Always ship):** Fold `isnan/isinf` history sanitization & output checks into **both** classic and 9-tap guarded branches of `organism/organism.js:293–321`; delete `journey/lens.js:269–297` `hardenTAA`; preserve `?taaclassic`/`?notaa`.
  - **2B-ii (Measured M2 TBDR speed win):** Implement 1 dedicated 4× HalfFloat+Depth scene target (`sceneApi.sceneTarget`) + 2 identical 1× depthless HalfFloat composer targets (relying on Three's built-in MSAA resolve at `three.module.js:30018`; retire `pinSceneTarget`). Migrate **ALL 6 scene-target consumers atomically**: `hero-gpu.js` (`compileForFrame`, `renderShellVariants`, `verifyFrameDraw`, `warmOnce`), `journey.js:2385–2405` (`warmDraw`), **AND `journey/manifesto/colony.js:805–846` (Manifesto warm draw)**, plus `onSize` (Bloom stays CSS px), disposal, context recovery, and test fixtures (`test-gpu-preparation.mjs`, `test-rest-warm-queue.mjs`, `test-initial-render-target-size.mjs`). Also evaluate fusing `GradePass` + `OutputPass` (ACES + sRGB tonemap in one final pass) to cut an extra full-screen HalfFloat DRAM round-trip every frame on M2. Test all TAA × `[g]` combinations; ship only if traces show net frame-time/hitch win!
- **`T2.4` [Extra Hard `X` — Neon] — Immediate Entry, Owned Generator Slicing & Warm-Queue Policy (`2C`):**
  - Add Inspire's scene-parented `lipHolder` (`inspire/index.js:849–853`) to boot/rest warmup; ensure direct Purpose/Manifesto entry without Final rest avoids unbounded `runJob(job, Infinity)` (`colony.js:866–899`) and warms `final/clones-materials.js` + `manifesto/colony.js` lazy `onBeforeCompile` programs.
  - Convert `createOwned` (`owned/index.js:73–119`) into a `function*` generator yielding between heavy units without exposing partial geometry.
  - Refactor `portrait-remix.js:157–307` to prepare off-to-the-side and atomically publish matching variant/names/maps (preserving manual Remix, synchronous `pending` contract, `?nowarm`, and cached 2-cell `paintActive()` hover repaint).
  - Fix warm-queue `pointermove` starvation & review `deviceMemory <= 8` conservative gating while preserving safety guards & migrating `tools/test-rest-warm-queue.mjs` (W1–W20) cleanly.
- **`T2.5` [Extra Hard `X` — Neon] — Trace-Driven CPU/GPU Speed Pass (`spores.js` + Chapter Hotspots + Audio IR):**
  - Prime `spores.js` `colorBase`/`sizeBase` in `prime()` (eliminating first-Inspire-crossing lazy 67 KB allocation) and optimize (or GPU-offload via uniforms if uniform-census-safe) the 4,200-dot Inspire `emphasize()`/`dim()` nested CPU loops & redundant per-frame `color`/`psize` VBO uploads.
  - Decouple `score.js:75–108` 288k-sample ConvolverNode IR synthesis from the click frame (slice/defer cleanly without altering sound).
  - Address any other chapter hotspot proven >2 ms in Wave 0 traces (`owned/portraits.js:1877–1883` 25-attr re-place storm, `connect/tendrils.js:980–1000`, `manifesto/colony.js:318–363` `cullBodies`/`updateViewFrustum`).

### Wave 3 — Mobile Ground Continuity, Seed → Ground Craft & Two-Stage Landing Zoom
- **`T3.1` [Refined — Neon] — Single Landing Contact, Single Post-Impact Clock & Mobile Ground Continuity (`3A`):**
  - Add `mix-blend-mode: screen; mix-blend-mode: plus-lighter;` fallback on `#macro-entry` (`macro-entry.js:12`).
  - Freeze ONE transfer snapshot at `releaseIntro()` (last painted root age, origin, paths, units, normalized measured contact) and feed that **same contact** into `main.js:382–404`, `hero-mode.js:342–359`, and `hero-spores.js:3121–3131` (resolving the ~120–160 px `mobileLandingY` vs `__macroEntry.landingY` split, with fallback when no macro exists; reproject against live visible viewport after resize).
  - Derive ALL post-release timings (`paintThreads` gate, `#stage`, `threads`/`contact`, `bed`, `spark`, `site`, `root`/stop, `landing-filaments` opacity & disposal) from ONE growth schedule (`intro`/`GROWTH`); leave WAAPI descent (`fall`) untouched.
  - In `landing-filaments` (`organism.js:2585–2592`): reject invalid/near-horizontal rays AND break the segment chain (no cross-gap stitching via `index - 1`, no `multiplyScalar` blowup). Ensure pre-strike dismissal/navigation never leaks `#macro-entry` DOM.
  - Measure projected mobile ground coverage (`390×844`, `375×667`, `430×932`); if center continuity needs strands, extend existing root segments deterministically (preserving `organism/random.js` LCG order, 7-child `groundGroup` / `hero-ground-dim.js` positional indices, `groundGroup.position.y`, and `radFall`/`quietMul`). Only touch `groundAdosDelta` if round-trip testing proves a real Intro leak (and invalidate Connect's dock solve if so).
- **`T3.2` [Refined — Neon] — Seed → Ground Network Visual Craft Polish (`3B`):**
  - Unify ground entry envelope across lines + points (`injectDraw` + `makePoints` `GROUND_MOTES`) without lifting macro `groundEntryLead` prematurely, keeping leading ember tips `> 1.0` from `r = 0` outward.
  - Match `landing-filaments` RGB to `heat()` (replacing burnt-orange `(heat, heat*0.48, heat*0.14)`) + subtle growing-tip embers; clean up `SHOOT_GLSL` settle light jump & reversed-edge `smoothstep` (`shaders.js:10, 99–136`).
  - Separately fix Manifesto runner arrival lead (`journey/manifesto/colony.js:513–522`) with an endpoint visual check.
- **`T3.3` [Refined — Neon] — Two-Stage Landing Camera Pullback Choreography (Exact Neon Blueprint — touches ONLY `organism/macro-entry.js` and `main.js`):**
  - **Stage 1 (`organism/macro-entry.js`, `t = 0 → fall`, 4750 ms desktop / 4950 ms portrait):**
    - Curve: `e1(u) = 0.78 * s5(u) + 0.22 * (1 - (1 - u)^3)` where `s5(u) = u^3 * (10 - 15*u + 6*u^2)` (`e1'(1) = e1''(1) = 0`, exact C2 arrival into touchdown), sampled into 61 WAAPI keyframes (`fill: 'both'`, compositor-thread).
    - Scale decay `S(u) = S0^(1 - e1(u))`, pan `(1 - e1(u)) * pan0`:
      - Desktop: `S_site = 1.26`, `pan0 = (+2.6vw, -2.8vh)`, 3 dust depth layers `S0 = [1.07, 1.17, 1.32]`, `panWeights = [0.35, 0.72, 1.20]`, `rise = [90, 120, 156]`.
      - Portrait (`innerHeight > innerWidth && innerWidth <= 900`): `S_site = 1.20`, `pan0 = (+1.8vw, -1.6vh)`, `S0 = [1.06, 1.14, 1.26]`, `panWeights = [0.35, 0.72, 1.20]`, `rise = [78, 116, 152]`.
    - **Critical DOM wrappers (NEVER put WAAPI transform directly on `field` or `site` — breaks `entry.grow()`):** wrap each dust `current` inside `zoomLayer` inside `field` (sync `transformOrigin` to `${landingX*100}% ${landingY*100}%` inside `position()`), wrap `soil`/`ground`/`above` inside `cameraRig` inside `site`, keep `sky` as `root.firstElementChild`, animate `air` `scale(1.06) → scale(1)`, sync `horizon` across `0.42*fall → fall` via 41 keyframes `translateY((panY(u) + S_site(u)*approachY(v))vh)`, and remove redundant linear directional bias from `mover`'s `route` keeping pure organic wind-bob damped to 0 at endpoints.
  - **Touchdown Breath (`t = fall → strike`, 1.2 s):** Camera holds dead-still at exact identity (`scale = 1.000`, `offset = 0`, `v = 0`, `a = 0`) while contact blooms & roots fan out.
  - **Stage 2 (`main.js:380–405`, `openingView`, unified `pullback = 0.82` = 4.74 s across desktop/tablet/mobile):**
    - In macro mode (`heroSpores.mode === 'macro'`), bypass `growthView()` and interpolate directly from `startZ = narrow ? 5.60 : 4.60`, `startY = narrow ? 1.72 : 0.95` to `rest = heroMode.viewFor(mode)` via C2-warped quintic `w = 1 - (1 - u)^1.48`, `ease = w^3*(10 - 15*w + 6*w^2)`, logarithmic `camZ = startZ * (rest.camZ / startZ)^ease`, depth-coupled `depthMix = (camZ - startZ)/(rest.camZ - startZ)` on `panX` and `camY` (eliminates sideways S-hook!), and `ease` on `targetY`. Leaves `hero-spores.js`, `hero-mode.js`, `organism.js`, and `tests/macro-entry.test.mjs` untouched with verified `<0.1 px` contact parity and `<= 3.50x` cumulative zoom ratio.
  - Validate visually via Chromium filmstrips on Desktop (`1440×900`) and Mobile (`390×844`, `375×667`, `430×932`) + full `tests/macro-entry.test.mjs` pass.

### Wave 4 — Final Integration, Runtime Packaging, Independent Review & Sign-Off
- **`T4.1` [Normal `N` — DeepSeek]:** Rebuild & verify all derived runtime outputs (`npm run runtime:build && npm run runtime:check && npm run test:runtime`), run `npm run check`, `npm run test:gpu:browser`, `npm run test:browser`, `npm run test:mobile`, focused suites (`tests/macro-entry.test.mjs`, `tests/soundscape.test.mjs`, `tests/navigation-entry.test.mjs`), and `npm run check:captures` (inspecting any golden drift carefully before updating references). Run final Chromium comparison trace + filmstrips vs Wave 0 baseline.
- **`T4.2` [Super Hard `S` — Astra]:** Independent read-only `ACCEPT / HOLD` completion review of the full diff on `refactor/mycelial-polish-v1`, test results, and before/after Chromium traces & screenshots. Fix any blocking finding until `ACCEPT`.
- **`T4.3` [Refined — Neon Manager]:** Push final verified `refactor/mycelial-polish-v1` branch, save final summary + before/after metrics + screenshot filenames to `$OMP_OUT/final-report.md`, and send completion notice via `omp-send`.
