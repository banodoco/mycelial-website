# Mycelial Deck UX & Aesthetic Polish — Multi-Tier Execution Brief

Target repo: `banodoco/mycelial-website`
Target branch: `feat/mycelial-deck-ux-polish` (branched from `main` at `22be9573b786d2516018625695da7f51ae6cf460`)
Deck entry: `mycelial/index.html` (11 slides, served by `python3 serve.py`)

---

## Operating Model — Neon Manager + 4-Tier Subagent Split

You are the **Neon Manager** running on this AWS EC2 worker. You own end-to-end execution, aesthetic cohesion, visual verification in headless Chromium, integration, and pushing a clean, tested branch `feat/mycelial-deck-ux-polish` (deleting this temporary `PLAN_MYCELIAL_UX.md` file in the final cleanup commit before pushing).

Delegate work cleanly across the 4 model tiers (using native OMP `task` subagents or CLI invocations according to the available provider/agent configs discovered on this host; if a specific subagent alias isn't configured locally on this VM, spawn/route using the exact verified provider/model IDs or fall back cleanly while logging which model executed each slice):

1. **Astra (`astra` / `aws/us.openai.gpt-6.3-astra`) — Mega Big-Picture Engineering & Architecture Execution:**
   - **Slice 1 (Load-bearing transition pacing engine & lifecycle contracts)** + final cross-system integration / architecture audit.
2. **Neon (`neon` / `gcp/google/gemini-4-neon`) — Highly Refined, Taste-Driven Craft & Manager Integration:**
   - **Slice 2 (Slide 1→2 `.step.nw` convergence + fast circular SVG `<mask>` sweep on landing AND every study switch)**
   - **Slice 4A (Cultural Potential split copy + footer stat strip matching Economic's `$480B`)**
   - **Slice 5A (Slide 09 `.fw-stat` visual hierarchy below `<h1>` + `OUR COMMUNITY` seam polish)**
   - **Visual QA & Taste Refinement Loop** (capturing real Chromium screenshots/frames of every changed slide and animation phase, inspecting them visually, and iterating until genuinely refined).
3. **Helium (`helium` / `gcp/google/gemini-helium`) — 3D Scene, Geometry & Spatial Choreography:**
   - **Slice 3 (Globe `globe.js:78` Southern Hemisphere bug fix, Cultural Potential 3D segmented "population stacks" with analytical far-side limb clipping & wave lift, distinct 3D artwork topologies across Creative / Economic / Cultural, and identity-preserving lens flights)**.
4. **DeepSeek (`N` / `modal-deepseek-nf/deepseek-ai/DeepSeek-V4.1-1216`) — Run-of-the-Mill Plumbing, Assets, Test Fixtures & Checks:**
   - **Slice 1B (Updating the 2 stale probes in `check-rapid-navigation.py` & `check-scenes-1-3.mjs` + adding 600/1000/1500 ms cadence tests)**
   - **Slice 4B (Downloading/normalizing the 3 artist avatars to 96×96 JPEGs, wiring `{ url }` support in `potential.js:portrait()`, fixing `initials` bounds, upgrading monogram styling, updating `assets/cards/PROVENANCE.md`)**
   - **Slice 5B (Updating Slide 09 coupled test selectors/fixtures in `check-copy-lifecycle.mjs`, `check-copy-ownership.py`, `check-copy-surfaces.py`, `tests/deck-copy-surfaces.test.mjs`, and running the full serial verification suite)**.

---

## Locked User Product Decisions (Non-Negotiable)

1. **Cultural Potential Copy (Split Architecture — Option 3):**
   - Left column `.vc-copy .body` (`data-summary` on `cultural` button at `mycelial/index.html:2021`): concise 2-line statement so `.lens-next` does not jump — e.g.:
     `A film made in one place can find an audience anywhere.`
   - Separate non-link Cultural footer caption beneath the globe (`data-mode="2"`, mirroring `.world-forecast` at `mycelial/index.html:2001-2004`, NOT nested inside Goldman Sachs' `<a>`):
     Main line: `Work by artists in our community has been viewed ` + `<em>hundreds of billions of times.</em>`
     Subline (`<small>`): `Estimated aggregate reach across platforms · illustrative locations`
2. **Slide 2 Study Switches:**
   - User explicitly requires a **fast circular re-sweep on EVERY study switch**, not just on initial landing!
   - Make the landing sweep crisp (`~320ms` clockwise SVG `<mask>` sweep after Node 0 ignites) AND make every study switch (`.wf-next` / `.wf-prev` / clicking a study) run a **tight, crisp, fast re-sweep** (`~220–260ms`, clockwise on Next / counter-clockwise on Previous, cleanly cancelling any in-flight sweep on rapid clicks, unveiling the ring track, center `.inside`, and step labels in rotary order so it feels snappy, rhythmic, and alive).
3. **Slide 09 (`09 The community`) Stat Placement:**
   - Move `<p class="fw-stat">` (`23,932 people · Banodoco Discord · Join →`) from the top edge (`top: max(26px, 3.5vh)`) to **below the header and headline (`09 The community` → `<h1>` → `.fw-stat`)** inside Slide 09's bottom copy lockup (`.split > :first-child`), styled in upright `EB Garamond` with `font-variant-numeric: lining-nums tabular-nums` to eliminate count-up jitter and match Slide 11's `.fw-sub` register.
4. **3 Missing Artist Avatars (Verified Live Sources):**
   - Download, convert to crisp square `96×96` JPEGs in `assets/contributor-portraits/filmmakers/`, document in `assets/cards/PROVENANCE.md`, and wire via `{ url: '../assets/contributor-portraits/filmmakers/<slug>.jpg' }` in `potential.js` (do NOT modify the provenance-locked 198/200 `profile-sprite.jpg`!):
     1. **Calvin Herbst** (`calvin-herbst.jpg`, index 1): `https://cdn-avatars.huggingface.co/v1/production/uploads/674a2964e7a6831167481045/Rc0GhWb_QhuLSgq3z7w7A.png`
     2. **schmede** (`schmede.jpg`, index 5): `https://schmede-ai.github.io/schmede_ai_mark_outline.png` (composite onto warm dark circular ground `#221710` if transparent PNG so it looks crisp inside the circular portrait frame!)
     3. **davidmaruscsak00** (`davidmaruscsak00.jpg`, index 6): `https://i.vimeocdn.com/portrait/43211697_360x360?sig=fccf6c5f84a84a74313c99ddce6f259cd691a163a93fdf33ee1de3cd3f0d36dd&v=1&region=us`
   - Keep graceful monogram fallback if an image ever fails to decode, and fix the `initials` array bug (`potential.js:17`, `globe.js:97-100`) so `others` pins can never render `"undefined"`.

---

## Detailed Engineering & Craft Specifications by Slice

### SLICE 1 (Astra + DeepSeek): Load-Bearing Transition Pacing Fix

**Root cause verified in `mycelial/index.html:2643-2657, 2923-3105` & `mycelial/dot-transitions.js:1072-1097, 1741-1759`:**
- `turn` stays non-null until scene exit + network + copy reveal ALL finish (`~2.7–3.5s` on 1→2 because of `copyExtra` `+1500ms`).
- `step()` (`index.html:3092-3105`) treats ANY step while `turn !== null` as `superseded = true` with `stepPace = 0`, setting `data-deck-snap` (`transition-duration: 0s !important`) and jumping straight to `settle()` + `ripen()`, AND re-arming `BURST_MS = 450ms`.

**Required fix (`mycelial/index.html`, `mycelial/LIFECYCLE.md`):**
1. Record monotonic `performance.now()` on each accepted `startTurn` (after boot/bounds/no-op checks, including first entry and `go()`). Compare `elapsed = now - lastSelectionAt` *before* updating `lastSelectionAt`. Never use paced `deckNow()` for human input cadence.
2. Clear expired hurry state synchronously (timer may repaint `showMotion()` but must never extend the 450 ms deadline if delayed).
3. In `step()`:
   - Check bounds → if `motionOff`, delegate to `go(target, mode)`.
   - Compute `rapid = (Boolean(turn) || hurryArmed) && elapsed < BURST_MS` (`BURST_MS = 450`).
   - If **NOT rapid**: clear hurry and call `startTurn(target, mode, dir < 0 ? BACK_PACE : 1, false)` **even if a previous turn's tail is still active**. This performs a **paced animated replacement** (`abort → fresh animated transfer`, preserving 8↔9 geometry capture before abort, `context.close()`, partial masks in `cancelOverlay`/`gather`). Do NOT force `finish`/`recover` or draw an abandoned endpoint.
   - If **rapid**: keep existing burst re-arm + `startTurn(target, mode, morph ? MORPH_PACE : 0, true)` and preserve the 3-scene shared wheel identity & `supersede` check (`3099-3104`) and 400 ms wheel reversal assertion (`tools/deck/check-scenes-8-11.mjs:19`).
4. Do NOT remove `rest` on ordinary reverse (`back = true` already bypasses `rest && !back` and plays reverse at `BACK_PACE = 1.6`). Preserve `prefers-reduced-motion` and stored `deck-motion=off` semantics.
5. Guard incomplete source scenes during paced replacement (e.g., if leaving a partially built slide 3 where `gap.js:598-606` hasn't finished placing all tools, fall back to its local fade/available geometry cleanly without global snap or scene fault).
6. Update `mycelial/LIFECYCLE.md:27-35` to document paced replacement vs rapid supersession.
7. Fix the two stale probes (DeepSeek):
   - `tools/deck/check-rapid-navigation.py:52-62, 91-102, 125-133, 146-151` (clean URL on return to #1 instead of expecting `#1`; settled #2 has `.workflow-box.wf-ready` + parked 1×1 canvas).
   - `tools/deck/check-scenes-1-3.mjs:39-44` (check live workflow playhead/stage on settled #2 instead of expecting changing legacy canvas pixels).
   - Add cadence tests proving normal-pace steps at `600ms`, `1000ms`, `1500ms` during an active turn play animated transitions (no `data-deck-snap`, `superseded === false`, real intermediate frames) while `125ms` bursts still snap cleanly in `<1000ms` with zero recoveries.

---

### SLICE 2 (Neon + Astra clock sync): Slide 1 → Slide 2 & Circular Workflow Ring Reveal

**Target files:** `mycelial/index.html:2040-2200`, `mycelial/opening.css:194-265, 744-849`, `mycelial/workflow.js`, `mycelial/scatter-field.js`, `mycelial/dot-transitions.js` (`copyExtra` 1→2 branch).

**Choreography:**
1. **SVG structure (`mycelial/index.html:2042-2067`):**
   - Add `<mask id="wf-sweep-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="600" height="600">` containing `<circle id="wf-sweep-arc" cx="300" cy="300" r="164" fill="none" stroke="#fff" stroke-width="28" stroke-linecap="butt" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1" transform="rotate(-135 300 300)"/>`.
   - Wrap `#remaining`, `<use href="#track">`, and `#progress` inside `<g id="ring-shell">`. Apply `mask="url(#wf-sweep-mask)"` ONLY during active sweep, removing `mask` attribute on `settle()` (zero steady-state mask cost, zero dash-crawl on dashed `#remaining`).
   - Split the merged 4-tick path (`index.html:2052`) into 4 individual `<path class="tick" pathLength="1" .../>` inside each `#nodes > g` so each dot + aura + tick reveals as one physical unit.
2. **Slide 1 → Slide 2 landing (`~1000ms` total):**
   - Compute exact canvas-local coordinates of Node 0 (`.step.nw`, SVG `(184.0345, 184.0345)`) via `#route` SVG screen CTM relative to `root`.
   - **Phase 0 (`0–680ms`):** Forward `enter-collage` motes curl clockwise tangentially into Node 0 (`nwTarget`) instead of spraying all 360°; warm glow condenses at Node 0. Keep `root.snapshot()` full-ring (60/260) untouched for 2→1 reverse and 2→3 `gap.js`.
   - **Phase 1 (`540–680ms`):** Node 0 ignites (dot pop, aura, NW tick draw) AND `.step.nw` label + `.wf-detail` fade up first (`opacity 0→1`, `translateY 3px→0`).
   - **Phase 2 (`680–1000ms`, `320ms` "blink of an eye" CW sweep):** Single rAF sweep drives `#wf-sweep-arc` `stroke-dashoffset: 1 → 0` (`s = 1 - Math.pow(1 - t, 3.4)`) with `#traveler` riding the leading edge. Sequential triggers:
     - `s ≥ 0.22`: center `.inside` (study graphic + `#goal`) blooms in & starts its study SVG animation immediately.
     - `s ≥ 0.25 / 0.50 / 0.75`: NE, SE, SW nodes + ticks + step labels ignite in clockwise order.
   - **Phase 3 (`1000ms`):** `settle()` unmasks `#ring-shell`, parks `ff-canvas`, clears temporary phase attrs, and invokes the owner-bound forward completion callback.
3. **Every Study Switch (`change(by)` in `workflow.js`) — Fast Re-Sweep (User Requirement):**
   - On every study switch (Next / Prev / select), cancel any prior in-flight sweep cleanly, swap study content, and run a **fast `240–280ms` circular mask re-sweep** around `#ring-shell` (clockwise for forward `by > 0`, counter-clockwise for backward `by < 0`):
     - Node 0 + `.step.nw` anchor immediately (`0ms`), `#wf-sweep-arc` sweeps rapidly around the ring (`240ms`), igniting center `.inside` (`s ≥ 0.20`) and the remaining step labels/nodes sequentially in sweep order, then cleanly detaches `mask` on completion.
     - Under `window.deckStill()` / `prefers-reduced-motion`, skip sweep and swap immediately.
4. **Clock & Copy Synchronization (Astra Blocking Catches #3 & #4):**
   - Replace `scatter-field.js`'s 2.5 s completion clock for forward `enter-collage` with an owner-bound callback triggered once by `workflow.js`'s `settle()` (preserving reverse and legacy clocks, and resolving on still/motion-off/no-artwork paths).
   - Remove ONLY the `+1500ms` `copyExtra` branch for 1→2 in `dot-transitions.js:1072-1097`.
   - Keep Slide 2 study controls inert and auto-cycle paused until BOTH workflow settle AND `copy.completion(slide)` (or same-generation `deck-transaction` settle) complete so clicks at `1050ms` never mutate live `.wf-copy` while a copy clone is still visible.

---

### SLICE 3 (Helium + Astra projection contract): Globe Southern Hemisphere Fix, Cultural 3D Population Stacks & Distinct Artwork Trajectories

**Target files:** `mycelial/globe.js`, `mycelial/potential.js`, `mycelial/collage.js`, `mycelial/opening.css`, `mycelial/scatter-field.js` (particle stratification).

1. **Fix `globe.js:78` Southern Hemisphere Bug (first, isolated commit/check):**
   - Fix `Math.asin((2 * (i + 0.5)) / 38900) / rad` → `Math.asin((2 * (i + 0.5)) / 38900 - 1) / rad` (keep `lat > -64`). Restores ~2,629 southern land dots across South America, Southern Africa, Australia, NZ, Indonesia.
   - Quantize land-dot alpha into 6–8 bins per color bucket to keep frame times super lean.
2. **Unified Projection & Backdrop Cache (Astra Blocking Catch #5):**
   - Single source of truth for current rendered `{ R, tilt, longitude, X, Y, scale }` shared by `render()`, sphere backdrop cache (invalidate on lens/radius change or separate static stars from sphere), hub stacks, pin/halo transforms, and `globeParticles()`.
   - Keep `globe.js`'s 31 ms frame cadence unless Chromium profiling proves 60 fps stays well under budget.
3. **Cultural Potential 3D "Population Stacks" (`lens = 2`):**
   - Smoothly transition globe framing from Economic (`R = 202, tilt = 12°`) → Cultural (`R = 178, tilt = 18°`) with deeper obsidian core and crisp thin golden Fresnel rim.
   - ~180–210 illustrative global viewing hubs packed in a flat `Float32Array` (South Asia, East Asia, SE Asia, Europe, North America, Latin America, MENA, Sub-Saharan Africa, Oceania; power-law heights clamped so **wave-boosted** total height `<= 0.36` — never overflowing layout/caption bounds).
   - Surface-normal radial extrusion (`v0 = n`, `v1 = n * (1 + h_cur)`):
     - **Analytical far-side limb clipping:** for `z0 <= 0` where tip clears `R`, solve exact quadratic circle intersection `t_clip` and draw `t ∈ [t_clip, 1]` **before** the sphere body so the dark limb crisply occludes lower stalks!
     - **3-layer painter's depth sort:** far-side limb tips → backdrop + graticule + land dots + base AO → near-side columns (`z0 > 0`) sorted by `z_mid`.
     - **Segmented strata craft:** discrete luminous ticks with dark obsidian gaps, 2-facet directional key lighting (`L = normalize(-0.45, 0.55, 0.70)`) from a precomputed 12-step color LUT (zero per-frame gradient allocations), ground collar ring, luminous tip cap, cached `wash` additive bloom on top-tier / wave-excited peaks.
     - **Staggered rise & physical wave lift:** stacks rise smoothly when entering Cultural mode and physically lift + brighten when `spread()` ripples pass over them.
4. **Distinct 3D Artwork Topologies & Identity-Preserving Lens Transitions:**
   - **Creative (`0`):** `collage.js` Studio 3D carousel ring.
   - **Economic (`1`):** 14 surface-anchored circular collaborator tokens on short vertical surface stems (`r = 1.0 → 1.07`) + real **3D spherical `slerp` great-circle trade arcs** (`(1 + 0.14 * sin(πt))`) with traveling golden value pulses (replacing flat screen-space Béziers).
   - **Cultural (`2`):** 7 filmmaker artworks detach radially outward into an **inclined 3D orbital halo** hovering outside the population stacks with subtle nadir light tethers down to their origin viewing hubs.
     - **No DOM reparenting (Astra Catch #5):** Keep one `.world-pins` container and toggle z-order around `.earth` (ensure wrapper does not isolate stacking context, tooltip always above, occluded rear pins `z_orbit < 0` dimmed and non-focusable/non-ambient-video). Do NOT apply antipodal site flip to orbital positions.
     - **Responsive / Mobile Fit (Astra Catch #6):** Compute orbital radius and card scale dynamically against actual viewport, copy column, footer, and caption bounds (falling back smoothly to tighter orbit or elevated surface beacons on narrow mobile viewports so nothing ever clips horizontally or collides with the caption).
   - **Identity-preserving lens transitions (fixing flat `fly()` and static `1 ↔ 2`):**
     - `1 ↔ 2`: Filmmaker pins visibly detach radially outward from coastlines (`r: 1.07 → orbit`) while morphing from circular portrait tokens into full cinematic artwork frames into the orbital halo (and extra `others` pins retract into seed dots triggering stack eruption); reverse smoothly on `2 → 1`.
     - `0 ↔ 1` & `0 ↔ 2`: Smooth identity-preserving 3D curved flight (or upgraded coordinated card + particle flight; if retiring `.vc-flight`, update `tools/deck/check-filament-journey.mjs:239,262` accordingly!).
   - **`globeParticles()` Slide 1 → 2 Contract:** Freeze last visible pose before hiding on crossing, export stratified visible points (land + rim + bounded visible stack tips + visible orbital card points, excluding occluded samples) in client px with finite `depth ∈ [0,1]` so `scatter-field.js`'s `ceil(len/1350)` stride stays rich and balanced.

---

### SLICE 4 (Neon + DeepSeek): Cultural Copy & 3 Missing Artist Avatars

1. **Copy (`mycelial/index.html:2001-2022`, `mycelial/potential.js`, `mycelial/globe.js`, `mycelial/opening.css`):**
   - Implement locked Split Architecture (Option 3) above.
   - Show `.world-forecast` when `lens === 1` and show the new `.world-cultural-stat` (same visual language, non-link `<p>`) when `lens === 2`, keeping `.world` box geometry stable across modes (`check-filament-journey.mjs:161-168, 247-258`).
2. **Avatars (`assets/contributor-portraits/filmmakers/`, `assets/cards/PROVENANCE.md`, `mycelial/potential.js`, `mycelial/globe.js`, `mycelial/opening.css`):**
   - Download & convert the 3 verified avatars (`calvin-herbst.jpg`, `schmede.jpg`, `davidmaruscsak00.jpg`, `96×96` square, warm dark backing for `schmede` transparent PNG).
   - Extend `portrait(el, src, fallback)` in `potential.js:18-24` to support `[col, row]` sprite coords OR `{ url: '...' }` local portrait URL OR `null` fallback (with decode-error fallback to initials).
   - Unify `.vc-portrait` and `.world .portrait` border/shadow/saturation framing (`filter: saturate(0.88) contrast(1.04)`), container-relative monogram sizing, and safe initials fallback for all 14 pins.
   - Document provenance of all 3 portraits in `assets/cards/PROVENANCE.md`.

---

### SLICE 5 (Neon + DeepSeek + Astra geometry): Slide 09 (`09 The community`) Lockup

1. **Markup & CSS (`mycelial/index.html:1115-1152, 1308-1312, 1419, 1854-1859, 1879-1880, 2340-2348`):**
   - Move `<p class="fw-stat">` inside Slide 09's `.split > :first-child` immediately **after `<h1>`** (`09 The community` → `<h1>` → `23,932 people · Banodoco Discord · Join →`).
   - Switch `.fw-stat` to in-flow, upright `EB Garamond`, `font-variant-numeric: lining-nums tabular-nums`, scoped strictly so Slides 10 (`fw-top`) & 11 (`fw-raise`) are 100% untouched. Preserve `Join →` expanded hit area (`index.html:1196-1197`).
   - Update `.fw-spreading` ink selectors (`index.html:1124-1136`) to `.fw-host .fw-spreading .fw-stat` descendants and retire obsolete direct-child exceptions (`440, 446, 1145`).
   - Nudge `labels.community` (`OUR COMMUNITY`) in `mycelial/community-expansion.js:63` slightly inside the lower inner-ring bowl to eliminate the `OUR COMMUNITY` / `09 The community` seam collision.
2. **Flywheel & Copy-Engine Coupling (`mycelial/flywheel.js`, `mycelial/dot-transitions.js`):**
   - Fix `flywheel.js:316-343, 412-422`: replace `stat.getBoundingClientRect().bottom` as top bound with a clean Slide-09 top viewport inset (`short: 8, portrait: 20, desktop: max(24, 0.035 * H)`), preserving separate bottom clearances from the enlarged copy column (`c.top`).
   - Update `dot-transitions.js:714-722`: remove separate `:scope > .fw-stat` root from `textOf(s)` (one copy root now that `.fw-stat` is nested).
   - Update `flywheel.js:1244-1251`: read `--fw-outer` on the copy column (not the stat element), timing the `18,932 → 23,932` count-up to ink arrival at `.fw-stat` while preserving immediate final count for direct/reduced-motion.
   - Update debug hooks at `index.html:3505, 3645`.
3. **Coupled Tests & Fixtures (DeepSeek):**
   - Update `tools/deck/check-copy-lifecycle.mjs:29-40`, `tools/deck/check-copy-ownership.py:13`, `tools/deck/check-copy-surfaces.py:27, 73-86`, `tests/deck-copy-surfaces.test.mjs:35`.
   - Verify desktop AND constrained viewports: `1440×900`, `760×1024`, `390×844`, `667×350`, `568×320` (zero overlap across rings, role-orbs, labels, `.num`, `<h1>`, `.fw-stat`, `Join →`, and chrome).

---

## Visual Validation & Automated Gate (MUST PASS BEFORE PUSH)

Serve locally on the EC2 host (`PORT=8240 python3 serve.py &`, `URL=http://127.0.0.1:8240/mycelial/index.html`, `CHROME_PATH=$(which chromium || which google-chrome-stable)`):

1. **Automated test suite (run serially, never stacked):**
   - `npm run test:deck` and `npm test`
   - `node tools/deck/check-controller-lifecycle.mjs "$URL"`
   - `node tools/deck/check-url-history.mjs "$URL"`
   - `python3 tools/deck/check-rapid-navigation.py "$URL"`
   - `node tools/deck/check-reverse-handoffs.mjs "$URL"`
   - `node tools/deck/check-canonical-paint.mjs "$URL"`
   - `node tools/deck/check-filament-journey.mjs`
   - `node tools/deck/check-scenes-1-3.mjs "$URL"`
   - `node tools/deck/check-scenes-4-7.mjs "$URL"`
   - `node tools/deck/check-scenes-8-11.mjs "$URL"`
   - `node tools/deck/check-community-expansion.mjs`
   - `node tools/deck/check-copy-lifecycle.mjs "$URL"`
   - `python3 tools/deck/check-copy-ownership.py --base "$URL"`
   - `python3 tools/deck/check-copy-surfaces.py`
   - `node tools/deck/check-copy-parity.mjs "$URL" desktop`
   - `node tools/deck/check-carousel.mjs "$URL"`
   - `node tools/deck/check-mobile-layout.mjs "$URL"`
   - `node tools/deck/check-idle-resources.mjs "$URL"`
   *(Note: adapt any hardcoded macOS `/Applications/Google Chrome.app/...` paths in scripts to respect `CHROME_PATH`/`CHROMIUM_PATH` cleanly without breaking macOS defaults!)*

2. **Visual Chromium Capture & Neon Taste Inspection (save PNGs to `$OMP_OUT/visual-qa/`):**
   Capture and visually inspect screenshots across `1440×900` AND `390×844` (plus `667×350` for Slide 09):
   - Slide 1 Creative (verifying all 7 real artist avatars including Calvin Herbst, schmede, davidmaruscsak00)
   - Slide 1 Economic (globe with restored Southern Hemisphere + surface stems + 3D great-circle arcs + `$480B` strip)
   - Slide 1 Cultural (globe with restored Southern Hemisphere + 3D segmented population stacks poking past horizon limb + inclined orbital artwork halo + Cultural "hundreds of billions" footer strip)
   - Slide 1 → Slide 2 mid-transition frames (`t ≈ 450ms` converging into NW dot, `t ≈ 600ms` Node 0 lit, `t ≈ 820ms` mid-CW sweep, `t ≈ 1050ms` settled)
   - Slide 2 study-switch mid-sweep frame (`t ≈ 120ms` after clicking Next)
   - Slide 09 (`1440×900`, `390×844`, `667×350`) showing clean flywheel top margin, `OUR COMMUNITY` separated from `09 The community`, and `.fw-stat` cleanly below `<h1>`
   - Slide 10 & Slide 11 confirming zero unintended regressions.

3. **Progress Reporting & Clean Delivery:**
   - Send concise milestone updates via `omp-send` after each slice completes and after visual QA.
   - Delete temporary `PLAN_MYCELIAL_UX.md` before final push (or keep clean commit history on `feat/mycelial-deck-ux-polish`).
   - Refresh deck previews (`tools/deck/refresh-previews.mjs`) if appropriate, commit cleanly, and push `feat/mycelial-deck-ux-polish` to `origin` (`GH_TOKEN="$(omp-secret get omp-astrid-github)"`).
   - If push auth fails for any reason, ALSO save a full `git format-patch origin/main --stdout > "$OMP_OUT/mycelial-deck-ux-polish.patch"` and a bundle `git bundle create "$OMP_OUT/mycelial-deck-ux-polish.bundle" origin/main..HEAD` in `$OMP_OUT` so nothing is ever lost.
