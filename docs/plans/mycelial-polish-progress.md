# Mycelial Website Polish — Execution Progress

**Branch:** `refactor/mycelial-polish-v1`
**Manager:** Neon (`gcp/google/gemini-4-neon`)
**Last Updated:** 2026-12-19 (Checkpoint 2 — Wave 0 + Wave 1 [T1.1, T1.2] 100% DONE; Wave 2 pre-scouted)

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
2. **Wave 1 is 100% DONE (`T1.1` + `T1.2`). Wave 2 targets are pre-scouted and ready to launch in parallel on Turn 1:**
   - **`T2.1` [X — Neon] — Per-frame DOM write->read thrash (`2A-i`) + layer promotion:**
     - `journey/ui/logo-morph.js:14-17`: memoize `--logo-away-u` & `--logo-reading-u`.
     - `journey/rail.js:2151-2290` (`paintHorizontalProgress`), `2379-2809` (`paintPurposeHandoff`), arithmetic `railMask` from `rowLayout()`.
     - `journey/ui/hotspot-frame.js`: memoize per-frame DOM writes, replace `chips.measure()`/`placePop()`/`placeCard()` `getBoundingClientRect`/`offsetWidth` with `ResizeObserver` + `document.fonts.ready` caches.
     - `mycelial.css:79-121`: replace `.ui .logo` `width: calc(...)` with compositor-only `transform` (verify `/` and `/ownership/`).
     - `journey/rail-geometry.js:427`: fix dead `mobileLandingY` `::after` query.
     - `journey/chapters/equip/index.js:200-250`: cache portrait `headingTop()` on size/font changes while preserving 16-step solve.
     - `hero.css`: pre-promote `.scrim`/`.spill` (`will-change: opacity`) + audit `.j-rail` SVG triple `filter: drop-shadow`.
   - **`T2.2` [S — Astra] — Isolate live click-jump placement (`2A-ii`):**
     - `journey/journey.js` (`directJumpTo` `:1018-1478`, `placeAt` `:1882-1897`, `applyFrame` `:1557-1836`, `paintHeroFurniture` `:563-586`) + `journey/transition/controller.js` (`heroGateHold`, `heroField`, `setBlending`).
     - Preserve `cameraStateDisagree` (`publication.js:55-68`, `rail.js:2937-2950`), Final `setBlending` freeze (`final/index.js:1300-1315`), `scroll.js:1304-1333` `bankStall`, `applyHandheld`/`hhLastP`.
   - **`T2.3` [S — Astra] — Finite TAA + 3-target 1x post-processing & fused Grade+Output (`2B`):**
     - Fold `isnan/isinf` history sanitization into `organism/organism.js:293-321`, delete `journey/lens.js:269-297` `hardenTAA`, preserve `?taaclassic`/`?notaa`.
     - Implement 1 dedicated 4x HalfFloat+Depth `sceneApi.sceneTarget` + 2 identical 1x depthless HalfFloat composer targets (retire `pinSceneTarget`). Migrate ALL 6 consumers atomically (`hero-gpu.js`, `journey.js:2386-2412` `warmDraw`, `manifesto/colony.js:805-846`), plus `onSize`, disposal, context recovery, and uniform census / test fixtures.
   - **`T2.4` [X — Neon] — Immediate entry, Owned generator slicing, portrait-remix atomic publish, warm-queue policy (`2C`):**
     - `inspire/index.js:849-853` (`lipHolder` scene-parented second root), `manifesto/colony.js:866-899` (`runJob`), `final/clones-materials.js`, `owned/index.js:73-119` (`createOwned` generator), `owned/portrait-remix.js:157-307` (atomic off-to-side prepare+publish), warm-queue `pointermove` starvation & `deviceMemory <= 8` review + `tools/test-rest-warm-queue.mjs` (W1-W20).
   - **`T2.5` [X — Neon] — Trace-driven CPU/GPU speed pass:**
     - `inspire/spores.js` (prime `colorBase`/`sizeBase`, optimize 4,200-dot `emphasize()`/`dim()` & VBO uploads without breaking uniform census), `journey/audio/score.js:75-108` (decouple 288k-sample ConvolverNode IR synthesis from click frame), `owned/portraits.js:1877-1883`, `connect/tendrils.js:980-1000`, `manifesto/colony.js:318-363`.
3. **Wave 3:** `T3.1`, `T3.2`, `T3.3` [Refined — Neon]
4. **Wave 4:** `T4.1` [N — DeepSeek], `T4.2` [S — Astra ACCEPT/HOLD review], `T4.3` [Refined — Neon sign-off]
