# Mycelial Website Polish — Execution Progress

**Branch:** `refactor/mycelial-polish-v1`
**Manager:** Neon (`gcp/google/gemini-4-neon`)
**Last Updated:** 2026-12-19 (Checkpoint 1 — after Wave 0 + T1.1)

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

### Wave 1 — High-Impact Correctness Fixes (1/2 complete)
- **`T1.1` DONE — Cap Growth-Key Contract & Early Silhouette Fix (`organism/organism.js`):**
  - Unified `capGrowthKey(x, _y, z)`, `capRound(x, _y, z)`, `rimKey(x, y, z)`, `capInKey(x, y, z)`, `growCapBody(mesh, start, end, keyAt, maxY)`, and stroke re-key loop (`:2618-2622`) onto ONE explicit `(x, y, z)` contract (preserving nested `capRound` calls and `0.012` shader inset).
  - Added optional `maxY` lid to `growCapBody` passed ONLY for legacy `!shoot` opaque stem core (`shoot ? null : capThroat.y`), discarding fragments where `uBodyProgress < 1.0 && vBodyY > capThroat.y` without touching macro `SHOOT_GLSL`, shared clone geometry buffers, LCG order, or uniform census.
  - **Verification:** `npm run runtime:build && npm run runtime:check && npm run test:runtime && npm run lint` all PASS (release hash `b612cb53f84440327341169fd0bceeda02a3d77a164ccc8473078f1723191305`). Chromium visual verification (`t11-cap-p56.png`, `t11-cap-p66.png`) confirms **zero dark dome silhouette ahead of ink** and **zero legacy cylindrical stem core stub**.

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

1. **Immediate Next Task:** **`T1.2` [Extra Hard `X` — Neon] — Audio Single-State-Machine & Dim/Still Muted Icon**
   - Pre-scouted exact targets (verified in Wave 0):
     - `journey/audio/soundscape.js` (`L1-417`): collapse `enabled`/`explicitPlay`/`.waiting`/`ctx.state` to `'muted' | 'starting' | 'playing'` with `opId`-serialized `suspend()`/`resume()`; delete `localStorage['mycelial.sound']` auto-restore (`L136-141`), 5 document-capture `gesture()` listeners (`L240-245, L271-272`), `explicitPlay` split (`L145`), dead `.waiting` class (`L155`), and muted `previewBands` 60 fps `rAF` + `getBoundingClientRect` handoff (`L37-100`). Suspend immediately (`0 ms`) + sync `paint()` on `pagehide`/`visibilitychange (hidden)`, coalesce `pageshow`/`visibilitychange`, recreate `ctx` if `closed`, bounded ~400 ms resume probe requiring advancing `ctx.currentTime` + 500 ms zombie watchdog on tab return. Run `AnalyserNode` `rAF` ONLY while `'playing'`.
     - `index.html:108-183`: honor explicit pre-module tap on `.sound-toggle` (set `navigator.audioSession.type = 'playback'` synchronously inside tap), remove CSS `opening-wave` muted animation.
     - `journey/audio/score.js:690-692`: add `cancelScheduledValues` before `setTargetAtTime` in `volume()`.
     - `mycelial.css:1239-1512`: dim & still `.sound-toggle` 7-bar icon when muted (remove `opening-wave`).
     - Update & pass `tests/soundscape.test.mjs` and `tests/navigation-entry.test.mjs` + Chromium visual verification of desktop & mobile `.sound-toggle` muted vs playing.
2. **Wave 2 (can parallelize `T2.1`, `T2.2` [Astra], `T2.3` [Astra], `T2.4`, `T2.5` once T1.2 is committed):**
   - `T2.1` [X — Neon]: Per-frame DOM write->read thrash (`2A-i`) + layer promotion fixes
   - `T2.2` [S — Astra]: Isolate live click-jump placement (`2A-ii`)
   - `T2.3` [S — Astra]: Finite TAA consolidation + 3-target 1x post-processing & fused Grade+Output (`2B`)
   - `T2.4` [X — Neon]: Immediate entry, Owned generator slicing & warm-queue policy (`2C`)
   - `T2.5` [X — Neon]: Trace-driven CPU/GPU speed pass (`spores.js`, chapter hotspots, audio IR)
3. **Wave 3:** `T3.1`, `T3.2`, `T3.3` [Refined — Neon]
4. **Wave 4:** `T4.1` [N — DeepSeek], `T4.2` [S — Astra ACCEPT/HOLD review], `T4.3` [Refined — Neon sign-off]
