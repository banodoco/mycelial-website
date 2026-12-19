# Mycelial Website Polish — Execution Progress

**Branch:** `refactor/mycelial-polish-v1`
**Manager:** Neon (`gcp/google/gemini-4-neon`)
**Last Updated:** 2026-12-19 (Checkpoint 5 — Wave 0 + Wave 1 [T1.1, T1.2] + Wave 2 [T2.1, T2.2] DONE; next job starts on T2.2 Chromium nav-matrix confirmation + T2.3)

---

## Completed Tasks

### Wave 0 — Baseline Traces & Visual Filmstrips
- **Bootstrap:** Created `~/.omp/agent/agents/{scout.md,deepseek.md,neon.md,astra.md}` pinning verified EC2 models (`modal-deepseek-nf/deepseek-ai/DeepSeek-V4.1-1216`, `gcp/google/gemini-4-neon`, `aws/us.openai.gpt-6.3-astra`). Verified Chromium (`160.0.8195.19` at `~/.local/bin/chromium`) and installed `playwright-core` `chromium-headless-shell`.
- **`T0.1` DONE:** Built uncommitted verification harness `/tmp/verify-mycelial.mjs` serving `RUNTIME_MODE=release` on bare `/` with SwiftShader WebGL2, `linkProgram` wrapping, rAF deltas, `longtask`, and CDP `LayoutCount`/`RecalcStyleCount`. Captured 31 real WebGL baseline PNGs and `/tmp/baseline-trace.json` (`0` console errors, `31` program links).
  - Baseline cold load layouts/recalcs: Desktop `1440x900` (`66`/`98`), Mobile `390x844` (`53`/`68`), Mobile `375x667` (`67`/`82`).
  - Baseline desktop chapter jumps (`early Inspire`, `idle Inspire`, `Equip`, `Connect`, `Owned`, `Final`, `Manifesto`, `Manifesto->Final`, `Final->Intro`): **3–4 layouts and 3–5 style recalcs per jump**; early Inspire triggers `3` extra `linkProgram` calls.
- **`T0.2` DONE:** Visually inspected baseline filmstrips and saved `$OMP_OUT/baseline-report.md` + baseline PNGs. Confirmed:
  1. Premature dark cap dome silhouette above dome wireframe ink (`baseline-cap-p66.png`, `baseline-desktop-t05800.png`).
  2. Legacy unclamped stem core cylindrical stub protruding above gills (`baseline-cap-p49.png`, `baseline-cap-p56.png`).
  3. Bright animated muted audio icon (`baseline-*-settled.png`).
  4. Mobile landing ground footprint (`baseline-mobile-375x667-settled.png`, `baseline-mobile-390x844-settled.png`).

### Wave 1 — High-Impact Correctness Fixes (2/2 DONE!)
- **`T1.1` DONE — Cap Growth-Key Contract & Early Silhouette Fix (`organism/organism.js`):**
  - Unified `capGrowthKey(x, _y, z)`, `capRound(x, _y, z)`, `rimKey(x, y, z)`, `capInKey(x, y, z)`, `growCapBody(mesh, start, end, keyAt, maxY)`, and stroke re-key loop (`:2618-2622`) onto ONE explicit `(x, y, z)` contract (preserving nested `capRound` calls and `0.012` shader inset).
  - Added optional `maxY` lid to `growCapBody` passed ONLY for legacy `!shoot` opaque stem core (`shoot ? null : capThroat.y`), discarding fragments where `uBodyProgress < 1.0 && vBodyY > capThroat.y` without touching macro `SHOOT_GLSL`, shared clone geometry buffers, LCG order, or uniform census.
  - **Verification:** `npm run runtime:build && npm run runtime:check && npm run test:runtime && npm run lint` all PASS (release hash `b612cb53f84440327341169fd0bceeda02a3d77a164ccc8473078f1723191305`). Chromium visual verification (`t11-cap-p56.png`, `t11-cap-p66.png`) confirms **zero dark dome silhouette ahead of ink** and **zero legacy cylindrical stem core stub**.
- **`T1.2` DONE — Audio Single-State-Machine & Dim/Still Muted Icon (`journey/audio/soundscape.js`, `journey/audio/score.js`, `index.html`, `mycelial.css`, `tests/soundscape.test.mjs`, `tests/navigation-entry.test.mjs`):**
  - Collapsed `soundscape.js` to ONE transport state machine (`'muted' | 'starting' | 'playing'`) with `opId`-serialized async `suspend()`/`resume()`.
  - Fresh load always defaults to `'muted'` (deleted `localStorage['mycelial.sound']` auto-restore, 5 document-capture `gesture()` listeners, `explicitPlay` split, dead `.waiting` class).
  - Honored explicit pre-module tap on `.sound-toggle` in `index.html` (setting `navigator.audioSession.type = 'playback'` synchronously inside that tap and releasing on pre-module cancel).
  - Added `master.gain.cancelScheduledValues(t)` before `setTargetAtTime` in `journey/audio/score.js:690-693`.
  - Suspended immediately (`0 ms` delay) + synchronous `paint()` on `pagehide`/`visibilitychange (hidden)`, coalesced `pageshow`/`visibilitychange`, recreated `ctx` if `ctx.state === 'closed'`, demoted cleanly on external OS interruption (`onstatechange`), kept trusted `cue` handlers distinct.
  - Implemented tab-return bounded `400 ms` resume probe requiring advancing `ctx.currentTime` + `500 ms` zombie watchdog while keeping UI showing Muted during the probe.
  - Dimmed & stilled the 7-bar audio icon when muted (deleted `previewBands`, permanent muted 60 fps `rAF`, `opening-wave` CSS animation, and `getBoundingClientRect` handoff); live `AnalyserNode` `rAF` runs ONLY while `'playing'`.
  - **Verification:** `tests/navigation-entry.test.mjs` **6/6 PASS**; `tests/soundscape.test.mjs` **15/15 PASS** (including new state-machine test covering double-tap cancel, closed-context recreation, OS interruption, and stalled 400 ms tab-return probe); `npm run runtime:build && npm run runtime:check && npm run test:runtime && npm run lint` all PASS (`0` errors, release hash `b0b697eb685afea4bd6a0a26f0adf78fac3230e9547e11e753feda76cc120de8`); Chromium visual verification (`$OMP_OUT/t12-desktop-muted.png`, `t12-desktop-playing.png`, `t12-mobile-muted.png`, `t12-mobile-playing.png`) confirms unmistakable dim/still muted vs bright/live playing states on desktop and mobile.

### Wave 2 — Periodic & First-Scan Stutter Unknotting (2/5 DONE)
- **`T2.1` DONE — Per-Frame DOM Write->Read Thrash (`2A-i`) & Layer Promotion (`hero.css`, `mycelial.css`, `journey/ui/logo-morph.js`, `journey/ui/hotspot-frame.js`, `journey/ui/popover-tier.js`, `journey/ui.js`, `journey/layout/rail-geometry.js`, `journey/rail.js`, `journey/chapters/equip/index.js`):**
  - Memoized per-frame DOM/CSS variable/class/opacity writes across `logo-morph.js` (`--logo-away-u`, `--logo-reading-u`, `logo-compact`), `rail.js` (`memoVar`/`purposeVar` across `paintHorizontalProgress` and `paintPurposeHandoff`, `ringLastOpacity`, `lastLabelStage`, `purposeArrivingOn`, `branchDotOn`, `followingClassOn`, `betweenClassOn`, per-slot `lastGatherX`/`lastGatheredAway`), `hotspot-frame.js` (`lastTransform`, `lastOp`, `lastPe`, `lastVis`, `setVar`), `popover-tier.js` (`lastPopSide`, `lastPopTransform`), and `ui.js` (`placeCard` `lastCardSide`/`lastCardTransform`/`lastCardFx`/`lastCardFy`).
  - Replaced `.ui .logo` `width: calc(...)` animation (`mycelial.css:87`) with fixed `width: var(--control-d)` + compositor-only `transform: translateY(-50%) scaleX(calc(1 - var(--brand-away)))` on `.ui .logo::before` and explicit `.logo-compact` focus ring on `::after`, preserving hit/focus box on both `/` and `/ownership/`.
  - Replaced per-frame `chips.measure()` / `placePop()` / `placeCard()` `getBoundingClientRect`/`offsetWidth` readbacks with `ResizeObserver` + `document.fonts.ready` caches; derived `createRailExclusion()` (`rail-geometry.js`) arithmetically from `rowLayout()` and root inline vars; fixed `mobileLandingY` dead `::after` query using `row.majorRingD`; cached portrait Equip `headingTop()` (`equip/index.js:206-238`) with `ResizeObserver` + `document.fonts.ready` while preserving the 16-step bisection solve; added `will-change: opacity` on `.scrim`/`.spill` (`hero.css`).
  - **Verification:** `npm run runtime:build && npm run runtime:check && npm run test:runtime` PASS (release hash `3cd3feaa792cc6454fea09102e5bc7b78b218a25d086ecbc570c0c5e29a1ba69`); `npm run lint` (0 errors); `npm run test:unit`, `test:harness`, `test:static`, `test:deck`, `test-ui-lifecycle.mjs` (25/25), `test-frame-order.mjs` (26/26), `test-transition.mjs` (30/30), `test-mobile-stability.mjs` (ALL PASS), `tests/navigation-entry.test.mjs` (6/6) PASS. Chromium (`RUNTIME_MODE=release`) verified 0 console/page errors, `/` (`t21-home-intro.png`) and `/ownership/` (`t21-ownership-desktop.png`) logo hit/focus geometry (`aRect: 44x44`, `beforeTransform: matrix(1,0,0,1,0,-22)`, `hitAtWordmark: true`), and `steadyIdle1s: { layouts: 0, recalcs: 0 }` on bare `/` desktop (down from baseline ~1.0 layout/frame). Note: live Intro->Inspire post-ready flight trace on SwiftShader timed out waiting for `prepareChapter` rAF slices under ~0.4 fps software WebGL; next job should run a fast `?nointro` or higher-timeout trace alongside T2.2 nav matrix.
- **`T2.2` DONE — Isolate Live Click-Jump Placement (`2A-ii`) (`journey/journey.js`, `journey/transition/controller.js`):**
  - Separated state-only placement (`present = snap`) from presentation in `placeAt(p, { detail, snap, present })`: live click jumps (`directJumpTo`) call `placeAt(targetP, { snap: false })` (preserving `tools/test-no-scroll-navigation.mjs:456` regex), commit `director.setOwned(targetP > HERO_OWNED_P)`, sample destination pose/fog/roll/FOV via `restPoseOf(chapterId)` using `director.heroPose` + live aspect/visible width without perturbing `applyHandheld`/`hhLastP`, install ticket + blend atomically (`beginBlend`), arm copy/hero wrap tickets (`armHeroEntry(..., { deferPaint: true })`), publish ONE phase-0 `applyFrame(targetP, 0)`, and call `transition.setBlending(true, cam.position.x, dur)` after phase-0 drive so Final's `setBlending` freeze latches the armed seam.
  - Preserved `placeAt` full presentation for Manifesto passages (`placeAt(targetP, { snap: false, present: true })`), deep links, `?p=`/`?pose=`/`?capture=`, rewound home, and deferred detail; preserved `cameraStateDisagree` rail edge, `scroll.js` `bankStall`, and narrowed `heroExit.holdSnaps` / `heroGateHold` to `Math.min(..., 1)` in `beginBlend` for the single phase-0 direct-launch tick while preserving Manifesto's 2-pass window.
  - Moved `heroField = createHeroFieldGate(sceneApi)` and `heroField.set(a)` into `paintHeroFurniture(a)` in `journey/journey.js` (same-frame DOM + spore field gating; kept `controller.js` import count within `test-page-lifetime`).
  - **Verification:** `npm run runtime:build && npm run runtime:check && npm run test:runtime && npm run lint` all PASS (release hash `e69de0f54a6613e5a672950d52c98a11b169f4870e98c359fdb4ab412168e466`, 0 lint errors). All 87 individual `npm run check` suite entries executed and diffed against pristine `f8e8d4d`: 62 PASS / 25 FAIL (all 25 identical pre-existing baseline failures at `f8e8d4d`; **0 T2.2-introduced regressions**; `test-transition` 30/30, `test-frame-order` 26/26, `test-ui-lifecycle` 25/25, `test-page-lifetime` PASS). Chromium nav matrix (`/tmp/verify-t22-nav.mjs`, `RUNTIME_MODE=release` bare `/`) executed 16 jumps with **0 console/page errors** (note: script's DOM chapter-reached oracle was unreliable and should be corrected in a quick smoke pass at start of Checkpoint 6 before `T2.3`).
---

## Pre-Existing Baseline Failures on `main` @ `22be957` (Unrelated to Our Changes)
- `tools/check-cycles.mjs` (`madge` skips 16 `/...` imports)
- `tools/test-no-scroll-navigation.mjs:743` (`0 !== 0.38`)
- `tools/test-gate-capture.py` (no `PIL` in EC2 system python3)
- `tools/test-gate-composition.mjs` (pre-existing chain drift)
- `tools/test-render-baseline.mjs` (pre-existing missing baked `connect/strands`)
- Note for `tests/macro-entry.test.mjs` on headless EC2 without GPU: pass `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/home/ec2-user/.local/bin/chromium`; test 5 (`phone grows a stalk`) needs SwiftShader flags if running without GPU (6/8 pass out of the box on release server, including test 8 cold release).

---

## Exact Resume State (Next Job Starts Here)

1. **Git Auth Note:** This EC2 worker has no GitHub push credentials (`github-worker.py` absent, `gh auth status` logged out). All commits live cleanly on `refactor/mycelial-polish-v1` AND are backed up to `$OMP_OUT/mycelial-polish-v1.bundle` (`git fetch <bundle> refactor/mycelial-polish-v1`).
2. **Wave 1 (`T1.1`, `T1.2`) + `T2.1` + `T2.2` are DONE and committed cleanly. Full prior Wave 2 WIP diff is backed up at `/tmp/prior-wave2-wip.patch` for reference when executing `T2.3`–`T2.5`. Next job starts by fixing the DOM reached-chapter oracle in `/tmp/verify-t22-nav.mjs` for a quick T2.2 nav confirmation, then proceeds directly to `T2.3` (note: do NOT feed PNG images to `astra` on Bedrock — HTTP 400):**
   - **`T2.3` [S — Astra] — Finite TAA + 3-target 1x post-processing & fused Grade+Output (`2B`):**
     - Fold `isnan/isinf` history sanitization into `organism/organism.js:293-321`, delete `journey/lens.js:269-297` `hardenTAA`, preserve `?taaclassic`/`?notaa`.
     - Implement 1 dedicated 4x HalfFloat+Depth `sceneApi.sceneTarget` + 2 identical 1x depthless HalfFloat composer targets (retire `pinSceneTarget`). Migrate ALL 6 consumers atomically (`hero-gpu.js`, `journey.js:2386-2412` `warmDraw`, `manifesto/colony.js:805-846`), plus `onSize`, disposal, context recovery, and uniform census / test fixtures.
   - **`T2.4` [X — Neon] — Immediate entry, Owned generator slicing, portrait-remix atomic publish, warm-queue policy (`2C`):**
     - `inspire/index.js:849-853` (`lipHolder` scene-parented second root), `manifesto/colony.js:866-899` (`runJob`), `final/clones-materials.js`, `owned/index.js:73-119` (`createOwned` generator), `owned/portrait-remix.js:157-307` (atomic off-to-side prepare+publish), warm-queue `pointermove` starvation & `deviceMemory <= 8` review + `tools/test-rest-warm-queue.mjs` (W1-W20).
   - **`T2.5` [X — Neon] — Trace-driven CPU/GPU speed pass:**
     - `inspire/spores.js` (prime `colorBase`/`sizeBase`, optimize 4,200-dot `emphasize()`/`dim()` & VBO uploads without breaking uniform census), `journey/audio/score.js:75-108` (decouple 288k-sample ConvolverNode IR synthesis from click frame), `owned/portraits.js:1877-1883`, `connect/tendrils.js:980-1000`, `manifesto/colony.js:318-363`.
3. **Wave 3:** `T3.1`, `T3.2`, `T3.3` [Refined — Neon]
4. **Wave 4:** `T4.1` [N — DeepSeek], `T4.2` [S — Astra ACCEPT/HOLD review], `T4.3` [Refined — Neon sign-off]
