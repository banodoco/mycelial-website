# Mycelial startup and Manifesto performance

Compared the packaged homepage at `32d36e8` with local runtime `f003a6f9`. Both ran through the Railway packaging command and Python server. No production traffic or field telemetry was measured.

## What was slowing down startup

The hero has a sensible head start. A worker can animate spores while the browser loads Three.js and the journey. The hero and journey prepare their shaders separately. Chapter construction yields between chapters and pauses during uninterrupted hero growth. A press can queue early and take the faster handoff when navigation is ready.

The weak point was how those stages lined up on a slower connection. In the original build the geometry loader had to wait for Three.js before requesting a 19 KB compressed manifest. It then needed four uncompressed binaries within the same eight-second deadline. In one run the manifest arrived at 4.59 s, but main-thread work delayed the binary requests until 9.09 s. The deadline fired at 11.53 s. Owned and Final were still in flight, so both fell back to live construction. That added work just as the browser was preparing the animation.

The revised page preloads only the manifest from the selected snapshot, respecting live-build mode. The validated loader still owns the binaries and the fallback. In the corresponding run, the manifest arrived at 0.70 s, binary requests began at 2.78 s and all four finished by 8.44 s. The journey was GPU-ready before growth started, avoiding the wait for a later chapter build.

| Chromium observation | Original | Revised |
| --- | ---: | ---: |
| Full cold subresource transfer, unthrottled | 10.67 MB | 5.80 MB |
| Four geometry response bodies | 6.26 MB | 2.02 MB |
| Opening font response bodies | 680 KB | 167 KB |
| First contentful paint, cold at 6 Mbps | 0.76–0.92 s | 0.60–0.62 s |
| Live spores, cold at 6 Mbps | 2.17–2.20 s | 1.37–1.38 s |
| Journey GPU-ready, cold at 6 Mbps | 21.59–22.25 s | 9.39–9.86 s |
| Journey interactive, cold at 6 Mbps | 21.61–22.26 s | 16.46–17.01 s |
| Journey interactive, repeat at 6 Mbps | 21.54–24.27 s | 14.20–15.19 s |

The throttled ranges cover two cold/repeat pairs per version at 412 × 780, 60 ms latency, using headless Chromium 156 with software WebGL. These are small lab samples with variable CPU contention. The interactive mark includes the authored intro. It measures full navigation activation, well after the first visible motion and early input capture. An unthrottled 800 × 520 pair actually activated later in the revised run (14.64 s versus 13.52 s). Faster downloads do not guarantee faster rendering.

Transfer totals sum Resource Timing entries through activation, excluding the HTML document. Compare complete loads for bytes because Chromium reported zero body bytes for the two aborted downloads. The revised repeat visit transferred 159 KB of subresources with zero transfer for the four binaries. Successful hashed runtime assets can now stay cached for a year. HTML and the runtime pointer stay fresh on each visit. Brand assets and fonts revalidate. The five WOFF2 fonts use the original full faces.

## Why the aerial view can still hitch

In the direct desktop path the first press plans the flight, measures the whole manuscript and reveals the scene. The existing background preparation only runs after resting at Purpose. A direct jump or a quick press can miss it entirely. No additional resource transfer appeared during the observed 800 × 520 flight.

- At 1440 × 900 with WebGL enabled, two direct opens from Mission per build with the intro skipped took 231–250 ms originally and 70–90 ms after the changes. This measures the synchronous button handler. The first painted aerial frame comes later.
- With drawing disabled to isolate CPU work, three runs per build put median text fitting at 131 ms before and 28 ms after. The search now estimates from the available height, verifies real line boxes, and falls back to bisection when wrapping changes. A 17-step viewport sweep preserved line counts and which verses were narrowed for navigation, with a maximum size difference of 0.03 px and no desktop overflow.
- Connected cap construction fell from a median 54 ms to 24 ms in the same CPU runs. It now reuses a typed lookup table and abandons over-budget candidates early. Triangle deduplication and ground endpoint preparation also allocate fewer temporary arrays. At the reduced-motion desktop endpoint the compared index and ground owner buffers matched byte for byte across 34 arrays.
- At 800 × 520 with the full intro the click still took 234 ms versus 225 ms originally. Both software-rendered flights showed multi-second frame gaps. There is no evidence here of a sustained frame-rate improvement.

## Where to invest next

1. **Measure the flight on real GPUs.** The 1440 × 900 endpoint submitted 324 bodies with about 6.95 million triangles, 860,000 line segments and 273,000 points for the instanced layers alone. Compare direct entry, immediate entry from Purpose and a rested entry. Record frame gaps and GPU time separately. If vertex work dominates, test a simpler distant shell against fixed-frame captures. Reducing pixel ratio alone cannot reduce triangle count.
2. **Reduce the first-visit logo cost.** The 1.24 MB, 1254 × 1254 PNG appears at about 61 CSS pixels on desktop. Test a 192 or 256 px derivative against the source at several device pixel ratios. Revalidation now helps repeat visits only.
3. **Investigate delayed work on slow devices.** Measure the hero build and first real draw on mobile Safari and an integrated GPU. Test a small, cancelable flight-planning slice when the Manifesto control receives focus or pointer intent. Avoid another whole-scene warm-up during growth. The current scheduler already limits uploads on constrained machines.
4. **Track the two failure modes independently.** Collect a sampled count of completed baked chapters and the delay from input to first painted movement, alongside frame gaps during ascent. Segment by viewport, cache state and device. Avoid treating the deliberately timed intro as one loading spinner.

## Reproduce

Run the packaged server as described in [PUBLIC-DEPLOY.md](../../PUBLIC-DEPLOY.md). Use a fresh browser context for each pair and the same release URL for both visits.

```sh
TEST_URL=http://127.0.0.1:8137 node tools/profile-journey.mjs
TEST_URL=http://127.0.0.1:8137 node tools/profile-journey.mjs --aerial
```

The first command reports the cold and repeat visits, loading marks and geometry timings. The second runs a direct unthrottled desktop press and samples animation callbacks over the opening eight seconds. A callback is only a proxy for presentation. For production comparisons use hardware acceleration and a frame trace on the target device.

## Verification

The runtime snapshot check, browser release-switch and recovery tests, startup harness, static content tests, Manifesto motion, concepts, return and mobile range tests, and rest-time warming tests passed. Changed JavaScript files passed ESLint.

The original checkout reproduced three wider failures. ESLint reports seven errors across `mycelial/flowers.js` and `tools/test-inspire-departure.mjs`. The dependency checker cannot resolve 16 imports. The navigation test at `tools/test-no-scroll-navigation.mjs:743` expects 0.38 at landing and receives 0. These failures still block a clean aggregate run.
