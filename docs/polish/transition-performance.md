# Mycelial transition performance

[Open the route comparisons and download the measurements](transition-performance.html)

The test covers the seven views on the main site, the eleven-slide presentation and both versions of the Ownership reader. It compares revision `c6db90a` with the candidate built locally. The profiler, report and test load are development tools. They add no requests or listeners on visitors' pages.

## Integration with the published site

The integration starts at `899319a9`. Its newer touch controls, rail waves, spore ignition and territories, chapter preparation budgets, scene render targets, deck copy and clean slide URLs remain in use. The release builder also keeps its shared asset pools and six-snapshot window. The optimization work adds exact scroll stops across resizes, cached route samples, fewer particle collision calculations, idle queue and worker safeguards, lazy reader work and presentation handoff fixes.

Against this base, 960 seeded frames on phone and desktop matched all 4,200 particles’ positions, colours, sizes and fades. A Chromium run visited all eleven slides, reversed through the deck and made four direct jumps. Back and Forward retained the selected slide. Under concurrent test load, a separate reverse pass at 2× renderer slowdown still saw a 1.41-second gap on slide 2 → 1. These runs check behaviour. They do not predict frame rates on other machines.

## Earlier performance investigation

The timing table and component measurements below document the investigation before integration with the newer site. The updated main branch already included independent changes, including arithmetic rail geometry, prelude changes and the newer Agent schematic. Measurements on the older branch cannot quantify the incremental speedup over `899319a9`.

### Results under load

The matrix contains **265 paired visits across seven scenarios**. It compares the initial runtime `9849b141` with the intermediate build `4697e4b0`. It includes all 42 directed chapter pairs, four retargets and an initial rest in each full journey run, plus all 110 ordered slide pairs in the desktop presentation run. Each row below shows the median of the individual routes’ 95th-percentile callback gaps in milliseconds. Lower is better.

| Condition | Transitions | Original | Intermediate build | Routes with smaller p95 |
| --- | ---: | ---: | ---: | ---: |
| Journey, desktop at 2× | 42 | 92.6 | 53.0 | 41 |
| Journey, narrow at 2× | 42 | 77.0 | 45.2 | 40 |
| Journey, touch at 3× | 9 | 129.6 | 75.3 | 8 |
| Journey, busy touch at 3× | 10 | 133.3 | 81.9 | 9 |
| Deck, desktop adjacent at 2× | 20 | 183.9 | 165.4 | 15 |
| Deck, desktop direct at 2× | 90 | 271.0 | 162.0 | 78 |
| Deck, touch adjacent at 3× | 20 | 127.4 | 107.5 | 15 |
| Deck, busy touch adjacent at 3× | 20 | 125.4 | 91.9 | 15 |

Some transitions remained slower. For example, on desktop the deck's median p95 **after** a direct jump rose from 64.8 to 77.3 ms. Direct jumps often land in one callback, so compare the first gap and the following dwell together. The matrix preserves the slower observations as well as the faster ones.

The working-branch build `078e69e5` includes additional changes to the exact scroll stops, particle calculations, card timers, warm-up failure handling, presentation handoffs and video playback. Those received focused checks. The full matrix predates them. The continuous-load commands below are additional stress tests and are outside the seven measured scenarios.

## Changes tested on the working branch

| View or action | Work taken out of the critical path | Guard against changes in behaviour |
| --- | --- | --- |
| First visit and Mission | Submit all three prelude programs before waiting on shader status. Release the detached prelude canvas. End the separate opening spore simulation after its last visible frame. | A partial reversal still animates. The existing recovery timer and visible entry always run. The ordinary 4,200 scene spores continue. |
| Mission ↔ Inspire | Preserve exact chapter stops when mapping route progress to virtual pixels, including after a resize. Compute the 257 distance samples in spare time at the starting view. Use the same exact camera inputs, including the target at handover. | A click finishes any missing samples synchronously. Resize and different starts invalidate the table. |
| Inspire | Reject distant tube segments and cap surfaces before exact collision and brightness work. Reuse vectors and eliminate duplicate coordinate transforms. | Same particle count, random sequence, exact inside and boundary tests, lights and exit behaviour. |
| Equip | Update shared marker ancestry once. Reuse measured heading geometry while its inputs are stable. | Each moving marker still gets its own projection. The heading follows viewport changes. |
| Connect | Reuse authored tendril weights and avoid unchanged motion updates and temporary vectors. | Both the baked and live geometry paths keep their reveal, reverse and redirect timing. |
| Ownership | Separate image decoding, sheet painting and uploading. Paint initial and speculative sheets in workers when available. Pass compressed source photos to the worker. Skip uploads already resident in this context and stagger the rest. | Synchronous completion on early input and a time-sliced fallback for blocked workers. A reshuffle updates open cards and accessible names together. A stalled decode releases a loaded image at the existing deadline. Hover and selection keep their full resolution. A weak reference lets quick returns reuse a completed deal if memory permits. |
| Purpose | Cull hidden additive layers before draw and reuse stable canopy geometry and bounds. Stage the next flight during actual idle time. | Precise bounds still apply near the screen and at the cutaway. Framing, light, density and landing stay the same. |
| Manifesto | Skip the animation on the clipped duplicate heading, localize reading variables, avoid forced scroll writes, reuse text measurements, prepare the colony in slices and reuse the exact travel calculation on exit. | The visible title and accessible heading remain. Active accents keep moving until the panel fades. Resize, early return, reduced motion and retargeting keep their own inputs. |
| Cards and popovers | Reuse the placement read to restart an entrance. Avoid repeated layout reads for a typing console and new Discord topics. Stop the hidden search spinner and unload a closed video only once. | The bottom sheet retains its separate initial measurement. Rapid retargeting restarts the entrance. Pinning the active card preserves it. Discord still restarts the active dot when selected again. |
| All routes | Avoid repeated navigation, callout and marker style writes. Keep the moving rail gradient on its own element. Project before asking for DOM bounds. Keep shared viewport metrics current. Avoid repeating successful shader preparation. Keep idle uploads out of navigation and suspend them during input. | Rail focus, touch, wrapping, pinned profiles, link areas, resized layouts and late chapter arrivals participate in the checks. |
| All WebGL views | Reuse the temporal history target instead of a full-screen copy, keep only the scene multisampled, skip an unused depth resolve and avoid traversing invisible groups during the renderer's automatic update. | Preserve antialiasing, bloom, lens effects, invisible-object queries, target restoration on failure and the existing resolution policy. The resolution governor waits for rest. |

### Presentation

| Slides | Change |
| --- | --- |
| 1 ↔ 2 | Start background sampling after the opening film ring settles. Pause pending reads while the player opens, plays and closes. On slow reads, check a reference frame against the local decoder before using precomputed samples. Keep the original reverse route. Release hidden media and leave unused canvases parked. |
| 2 ↔ 3 | Avoid unused projection and ink work on the workflow transition. Keep the order, geometry and colours of the visible strokes. |
| 3 ↔ 4 | Carry only the visible icon pieces, assign delays when animations start and reuse the geometry of completed strands. |
| 4 ↔ 5 | Draw as soon as the handoff geometry is ready. Reuse completed artwork and skip redundant particle painting. Preserve reversals, including interruptions. |
| 5 ↔ 6 | Let WebKit advance the video in a transparent, noninteractive layer outside the animated panels. Copy the live editor frame once. When playback fails, repaint its still only when the image, size or fade changes. Reserve space for the note pins in both copies to keep line breaks stable. Stop scheduling frames for the 30-second reading hold until a note, media event, resize or replay needs them. Measure connector and heading bounds together before painting. Subtract the current Stack viewport offset when folding back to the editor. |
| 6 ↔ 7 | Measure shared labels only when needed. Limit the scope of animation variables and resume even when the overview pauses the first part of the transfer. |
| 7 ↔ 8 | Measure text before resizing the canvas. Reuse canvas paint state and opacity buckets, remove repeated noise samples and cache finished lens paths. |
| 8 ↔ 9 | Keep the community history and density. Bound the canvas sample pool. Apply the 6,000-item trace limit to finished network branches too. Avoid invalidating the entire slide for unused opacity variables. Preserve a return snapshot without retaining the hidden full-size bitmap. |
| 9 ↔ 10 ↔ 11 | Reuse ring paths, avoid repeated image decodes in a turn, batch card sizing, and update the counter only when the displayed value changes. Place the cards before drawing their spokes on a direct landing. |
| All turns and jumps | Replace a document-wide slide-state selector with the actual state update. Rely on shared CSS for moving text instead of serializing hundreds of computed styles. Combine layout and redraw on resize. Release outgoing canvases on interrupted turns. Pause the animation clock in overview. Sleep until a deadline and adjust it when pace or visibility changes. |

### Ownership reader

The standalone background builds and paints in a worker. If the browser lacks a suitable canvas or worker, the same painter yields between batches on the page. Repeating a resize at the same size, pixel density and motion setting no longer clears hundreds of thousands of segments. A replacement canvas or restored context always gets a fresh drawing. A stopped generation cannot overwrite a later resize. Reduced motion still draws a complete still. At three seeded sizes the old and new implementations agreed on every segment, including the 644,865-segment case. The rendered 390 px and 1,920 px cases matched pixel for pixel in the seeded check.

Closing the article during a download cancels the later geometry build. A quick reopen reuses the pending request. A hidden tab also stops preparing rows. An embedded reader that is still waiting for its article, module or styles after 15 seconds offers the direct page link. It ignores late results after a retry. The standalone and embedded ledgers start with the visible grant months and prepare hidden panels on demand or near the viewport. Sorting moves existing rows, keeping the identity of focused controls where supported. The reader loads the 370 short profile blurbs directly, avoiding the large research module and a second lookup. Initial element count in the reader fixture fell from 3,763 to 719. All 30 compared interaction states matched in each reader, including sorting, filtering, expansion and tab changes.

## How to interpret the timings

The comparison uses local headless Chromium 156 on Linux, device scale factor 1, default motion and the same route order on each side. CPU slowdown uses Chromium's renderer emulation. The two builds run separately on the same machine. The order alternates between scenarios. Narrow means a desktop input model at 390 × 844. Touch uses a mobile viewport and coarse input at that size. These scripted routes exercise the site’s APIs and navigation handlers. The separate control checks use taps, clicks and keys. Desktop is 1440 × 900. Busy runs add an 18 ms task every 180 ms on the tab. Timing includes that work. For Busy touch tests, the timer starts after the command. No artificial task fires during the first 180 ms of that visit. For Continuous load tests, the same timer stays active across navigation boundaries and can interrupt the first callback. Both sets of command timings exclude earlier input queuing. Delayed intervals can fire less often on a busy page. The exported data records how much actually ran.

A gap is elapsed wall time between animation callbacks. The first gap begins at the navigation command. The per-route p95 uses the nearest rank, including that first gap. The comparison gives each route equal weight and shows a median across routes. A route with a short sample can have its maximum as its p95. A gap above 50 ms covers about three refresh periods on a 60 Hz display. There is no assumption that a browser callback delivered a displayed frame. A single slow route needs repeat testing because browser scheduling and shared CPU load vary between runs.

The journey uses its normal navigation API once the page is interactive. The comparison skips the intro and pauses continuous WebGL scene drawing through the existing diagnostic switch because the available GPU is SwiftShader. Camera motion, the simulation, marker and text layout, eligible texture preparation and idle tasks still run. The site normally skips hidden geometry draws and large warm-queue uploads on software WebGL. A first-visible upload that depends on a draw is outside this timing. The common endpoint is camera arrival. The manifesto’s authored 34.82-second ascent follows the reading rhythm. A long arrival time there is expected. After camera arrival the page runs for another second, four seconds under continuous load or eight seconds in the shorter busy tour. Reveals can still be active then. The initial Mission sample lasts at least 3.5 seconds. The script, style and layout estimates cover the whole visit, including travel, dwell, the initial wait for a callback and measurement overhead. Separate graphics checks use real WebGL draws, including the postprocessing passes.

CPU slowdown begins after startup on the journey and before startup on the deck. The deck runs with drawing enabled. Adjacent steps use the forward and back handlers. Other jumps use the URL fragment. A fragment change often completes in one animation callback, so use the first gap for those comparisons. Each destination must have one settled slide, matching history, inert neighbours, no stale overlay, and no recovery or watchdog events. A resize that forces an endpoint before the normal finish also fails the test. The dwell is 750 ms normally, 2.5 seconds for the continuous load test and 4.5 seconds for the shorter busy tour.

## Reproducing the measurements

Run from the root of the version being measured. The local example binds the packaged server to loopback and uses a dummy presentation key. Use a fresh temporary directory for each package.

```sh
npm ci
npm run runtime:check
dest=$(mktemp -d)
export PUBLIC_ORIGIN=http://127.0.0.1:8137
python3 tools/package-public.py "$dest" --origin "$PUBLIC_ORIGIN" --revision local
cd "$dest"
DECK_ANGEL_KEYS=MycelialLocalTestOnly RUNTIME_MODE=release PORT=8137 python3 - <<'PYTHON'
import http.server, runpy
class LocalServer(http.server.ThreadingHTTPServer):
    def server_bind(self):
        self.server_address = ('127.0.0.1', self.server_address[1])
        super().server_bind()
http.server.ThreadingHTTPServer = LocalServer
runpy.run_path('serve.py', run_name='__main__')
PYTHON
```

Use `--legacy-fragments` on the deck commands to replay the old direct-link behaviour against a historical build. By default the profiler now clicks the progress controls and verifies browser history without adding a fragment. Open another terminal in the updated checkout. Use the same profilers against both builds, one run at a time. Point `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` at a local Chromium executable if needed. To keep the baseline and candidate open together, choose a second port for the baseline and update both the origin and test URLs.

```sh
export TEST_URL=http://127.0.0.1:8137/
CPU_RATE=2 node tools/profile-journey.mjs --matrix --camera --cpu-only
CPU_RATE=2 node tools/profile-journey.mjs --matrix --camera --cpu-only --portrait
CPU_RATE=3 node tools/profile-journey.mjs --camera --cpu-only --touch \
  --route=inspire,mission,connect,equip,owned,final,manifesto,final,mission
CPU_RATE=3 BUSY_MS=18 DWELL_MS=8000 node tools/profile-journey.mjs --camera --cpu-only --touch \
  --route=inspire,equip,connect,owned,final,manifesto,final,mission,owned,mission

CPU_RATE=3 BUSY_MS=18 DWELL_MS=4000 node tools/profile-journey.mjs --matrix --camera --cpu-only --touch --continuous

export TEST_URL='http://127.0.0.1:8137/deck/angel/?key=MycelialLocalTestOnly'
CPU_RATE=2 node tools/deck/profile-transitions.mjs --matrix
CPU_RATE=3 node tools/deck/profile-transitions.mjs --touch
CPU_RATE=3 BUSY_MS=18 DWELL_MS=4500 node tools/deck/profile-transitions.mjs --touch
CPU_RATE=3 BUSY_MS=18 DWELL_MS=2500 node tools/deck/profile-transitions.mjs --matrix --touch --continuous
```

The journey’s `restCheck` also samples the virtual scroll rate and displacement on every callback after landing. A speed above 0.00001 route units per second is the same threshold the new idle governor uses. This check is independent of the sway and movement of the artwork. In camera mode the older build’s atRest and the revised build’s cameraAtRest check the same flight conditions. The moving-frame count tests scroll motion separately from those conditions. The revised runtime uses a stricter check before it runs idle work.

To include WebGL drawing on a hardware GPU, omit `--cpu-only`. On the updated build, omit `--camera` to wait through the chapter reveal and any scroll correction. The main site’s matrix adds four redirects, each on the first callback at least 300 ms after the preceding command. The export records when that callback ran and whether the first trip was still in motion. The profilers print one JSON object per visit, including the worst observed gap. Use the original and updated values for the same route and condition. Add `--long-frames` to capture up to five of the longest browser frames over 50 ms for each phase, including script names and forced style and layout costs where available. These are whole long frames overlapping a visit, grouped by the time they started. A WebGL reset invalidates the run. To repeat a deck handoff, use a route such as `--route=4,3,4,3`.

## Independent checks on the working branch

### Checks on the main site

| Focus | Observation |
| --- | --- |
| Simulation | A deterministic 1,100-frame replay kept position, colour and size buffers byte-identical across all 4,200 spores. A separate million randomized collision proposals agreed on both the chosen correction and the resulting coordinates. |
| Scene work | In the sampled Inspire pose, exact segment tests fell from 126,143 to 15,520. Equip's 19 markers shared one refresh of their parent transforms. Connect updated its tendril weights 257 times across 2,896 frames, down from 1,910. |
| Purpose | At the same off-screen camera position the sampled draw count fell from 190 to 41 and submitted vertices from 746,033 to 82,228. The rest pose still submitted 353 draws. |
| Bloom | On Three.js r169’s explicit multisample path the final blend now writes to the resolved colour buffer. On Mission the test counted one resolve instead of two, 15 clears instead of 16 and 41 draws instead of 42. A frozen comparison on four views and a 12-frame history check on Mission and Equip differed by at most one code value per colour channel on the 0–255 scale. Other paths retain the original blend. |
| Exact stops | A placed 0.2 could round-trip as 0.200004849 through the sampled inverse. That tiny offset could miss the warmed return path and repeat all 257 samples during the click. The test now checks all stops through alternating frame lengths, viewport changes and an off-stop deep link. |
| Navigation | The rail's poses, labels and gradient matched in Chromium and WebKit across the desktop and phone probes. The checks include older scripts with the new CSS. Thirty stationary phone frames produced no custom property writes. |
| Reading | Across 4,800 updates at six phone widths the scroll offsets, paragraph positions and visible edges matched. On a 390 × 844 phone the count of scroll writes fell from 202 to 153. |
| Portraits | The worker and reference textures matched across 12 mip levels. The browser probes checked the name, photo and pinned card for all 16 contributors with a late image load. With blocked workers, the ordinary painter remains available. |
| Ownership reader | Across two renderers of the ledger, all 60 observed interaction states agreed. A separate 3× CPU test measured sorting at 3.7 ms down from 25.6 ms. |

The render tests used Chromium's software WebGL implementation. Counts, state and pixel comparisons are useful here. Timing a software GPU cannot establish how a phone GPU schedules frames. As a separate diagnostic, sending the original 1,920 × 960 JPEG bytes to the worker instead of copying a decoded image reduced the median wait for the next callback from 53 ms to 13 ms over five 3× tests. Chromium and WebKit produced matching pixels within each browser.

### Checks on the presentation

- When the Stack had been scrolled by 88 pixels, its panels missed the returning editor by about 88 pixels in both browsers. Positioning them relative to the scrolled surface reduced the largest final error to less than 0.1 pixel on that 320 × 460 screen. The unscrolled checks include portrait, landscape and desktop layouts.
- In a 2.2-second sample of the final film’s reading hold, Chromium made 132 editor callbacks and WebKit made 79 on the original code. Both made zero on the revised code. Pin changes, resize and replay still woke the editor.
- With a fixed random seed, 100 further network releases grew a saturated history past 6,600 items on the original code. The revised history remained at 6,000. The same geometry was retained below the limit.
- The particle checks covered 120,540 mask samples and 16 complete transfers, including their colour, position and start time. The seeded crowd rebuild retained all 4,200 people across 12 geometries.
- Under a fixed clock, the Workflow to Gap comparison matched all 40,227 canvas geometry and colour operations. Repeated fill assignments fell from 38,579 to 10,544.
- Eighteen editor handoffs kept the live preview, chat scroll and copy aligned. A resize probe counted 18 layouts and 18 paints during an 18-step resize, down from 30 layouts and 33 paints.
- On opening the overview during each adjacent turn, the suspended scenes stopped requesting animation frames and clearing their canvases. Interruptions also exercised resize, redirect and reversal.
- The poster optimization is conditional. A slow native read can trigger a deferred download of about 72 KiB compressed, disabled on Save Data and 2G connections. The first poster must match the browser's own pixels. Mismatch, timeout or import failure returns to native sampling.

### Verification and limits

The profilers check for incomplete travel, interrupted redirects, unexpected forced endings and failures loading local assets. The journey profiler also records residual scroll motion after landing. The presentation test checks the optional film samples against the source artwork. None of these probes ship in the runtime.

The original working checkout predates newer changes to navigation on the main branch. Its legacy dwell harness requires a wheel event to advance travel. The positive control observed zero displacement on the click-only path, so there is no valid dwell certification from that harness. Separate input checks exercised clicks, keys, touch, wheel attempts, redirects and the release of momentum at rest.

The original checkout’s unit and contract checks also had baseline failures. In individual comparisons, the same 22 of 66 scripts failed on the original checkout and on the development build. These include stale navigation expectations and a missing historical revision. Some software-rendered WebKit handoffs supplied too few frames for the continuity checks. The tests do not establish stutter-free playback on physical mobile devices or under all competing workloads.
