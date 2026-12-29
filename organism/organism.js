import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { buildSpores } from './spores.js';
import { capOcclusionFor } from '../journey/cap-occlusion.js';
import { heroSpores, createHeroSporeField } from './hero-spores.js';
import { buildIntro, GROWTH } from './intro.js';
import { createHighlights, registerTrackers } from './furniture.js';
import { createRandomGeometryHelpers } from './random.js';
import { createAnimationLifecycle } from './animation.js';
import { createAdaptiveResolution, createCpuReliefPolicy } from './performance.js';
import { DRAW_GLSL, PULSE_GLSL, SPORE_WAVE_GLSL, SHOOT_GLSL } from './shaders.js';
import { createHubNeighbors } from './neighbors.js';
import { createRendererSetup, createViewportSync, renderSceneFrame } from './renderer.js';
import { NOTAA, TAA_CLASSIC, NOFADE, DBG, PIN_PR, CAPTURE } from '../flags.js';
import { createRestCadence } from './rest-cadence.js';
import { visibleViewport, visibleSize } from '../visible-viewport.js';
import { desktopShift, getTuning } from '../journey/boot/tune.js';

// =====================================================================
// TABLE OF CONTENTS (order as they appear below; M2 split the marked
// sections into sibling modules — they are still CALLED at their original
// positions, so construction order, the deterministic RNG stream, and
// animator registration order are unchanged)
//   1. RNG / palette utils
//   2. Engine            — scene, camera, renderer, composer, controls
//   3. Builders           — glow texture, makePoints, makeLines
//   4. Cap                — form language, mushroom group, cap surface, rim
//   5. Occlusion shells   — opaque shells that occlude far-side wires
//   6. Gills              — dense radial filaments under the cap
//   7. Stem                — fibrous tapering mesh
//   8. Ground network     — mycelium web, moss, roots, ribbons
//   9. Ambient motes      — faint dust in the air volume
//  10. Spore cloud        — ./spores.js (creation, drift, shed, driver seat)
//  10b. Breeze            — one air current: sways the body, carries the spores
//  10c. Tap               — a poke tips the stalk with a local shiver of
//                           light; a floor tap pulses the mycelium web
//  11. Region highlights  — ./furniture.js (with the tracker projection)
//  12. Frame loop         — animator registry + render loop
//      Entry choreography — ./intro.js (draw windows, shells, 'intro-draw')
//  13. Public API         — the object returned by createScene()
// =====================================================================

/* ================================================================
   createScene — THE LIFETIME CLASSIFICATION.
   ================================================================
   The same three classes `main.js`'s page-lifetime register uses (PAGE /
   GATED / BOUNDED). This is the entry that register never had, and it is the
   one that matters most for resources: createScene owns the largest GPU
   allocation on the page.

   THE CLASSIFICATION: **PAGE**. One instance is constructed per document, by
   `main.js`, and lives until the document does. Nothing in production disposes
   it, and — unlike a journey, which is genuinely recreated — nothing is
   designed to. There is no second organism, no re-entry, and no path that
   would construct one.

   That is a claim about callers, not a claim that teardown is impossible, so
   the capability was built anyway, piecewise, and is listed here because a
   capability nobody can find is a capability nobody will use:

     ./renderer.js      createRendererSetup().dispose() — the WebGL context,
                        OrbitControls' DOM listeners, and the canvas this
                        library appended.
     ./animation.js     start() returns a stop handle for the rAF loop, and
                        addAnimator() returns a per-registration remover.
     ./intro.js         teardown() — reachable today as sceneApi.intro.teardown().
     ./spores.js        dispose() — the drift animator and its pointer listeners.

   And one registration that is classified PAGE and deliberately has NO
   disposer: the visible-viewport subscription this file installs beside
   createViewportSync. A page-lifetime listener legitimately never detaches
   (`runtime-design/lifecycle.md` §5.3, and main.js's register says the same of
   its own resize hook); building a remover for it would be insurance for a
   caller that does not exist. It is registered at the call site rather than
   inside the factory precisely so it stays visible to a lifetime audit.

   WHAT WOULD HAVE TO BE TRUE BEFORE THAT LIST BECOMES A `dispose()` ON THIS
   FUNCTION — i.e. what is NOT built, and is the actual work:

     · The scene graph itself. The world-build below allocates on the order of
       30 geometries, 35 materials and 6 textures directly into `scene`, none
       of them individually owned. Disposing the renderer frees the GL context
       and with it the driver-side objects, but the JS-side graph is reclaimed
       only by dropping every reference to `scene` — which the public API,
       held by main.js, is precisely what prevents.
     · SceneComposer.dispose() owns all three frame targets and the passes,
       including TAA history. There is still no scene-wide teardown caller.
     · A caller. `sceneApi` is handed to the journey layer, which holds it for
       the page's life; there is no generation counter and no revocation, so a
       disposed scene would stay reachable and still be driven — the same
       `readyState` hazard main.js records on its own side.

   So the honest status is: PAGE by design, with the leaf disposers built and
   proven idempotent, the aggregate one deliberately absent, and no caller for
   it. Building the aggregate before a caller exists would be insurance for a
   caller that does not exist — which this program has explicitly declined to
   keep buying.
   ================================================================ */

/**
 * Build the glowing mycelium-mushroom scene: engine, mushroom, stem, ground
 * network, motes, and spores, plus a small public API for driving it (see
 * the returned object's JSDoc at the bottom of this file).
 *
 * @param {object} [opts]
 * @param {number} [opts.panX=0]         World-space X the camera/target are offset by (frames the specimen off-center).
 * @param {HTMLElement|null} [opts.container=null] Element the renderer's canvas is appended to (defaults to document.body).
 * @param {number} [opts.camY=2.05]      Initial camera height.
 * @param {number} [opts.camZ=8.8]       Initial camera distance from the origin.
 * @param {number} [opts.targetY=2.5]    Initial OrbitControls target height (what the camera looks at).
 * @param {number} [opts.tiltX=-0.05]    Cap/stem group tilt about X (frames the gill fan).
 * @param {number} [opts.camAzimuth=0]   Camera orbit angle in degrees, for a 3/4 view.
 * @param {number} [opts.leanZ=-0.03]    Cap/stem group lean about Z.
 * @param {?{x:number,z:number,rx:number,rz:number,strength:number}} [opts.quiet=null]
 *        Elliptical world-space zone where the ground web is dimmed, so UI text over it stays readable.
 * @param {number} [opts.bg=0x000000]    Background/fog color.
 * @param {number} [opts.fov=38]         Initial camera vertical field of view.
 * @param {Array<{pos:[number,number,number], el:HTMLElement}>} [opts.trackers=[]]
 *        HUD annotations: each frame the world point is projected to screen space and `el` gets
 *        `translate(sx, sy)`, so annotations stay glued to the mushroom through orbit/zoom.
 * @param {number} [opts.intro=0]        Seconds for the entry reveal: the organism grows out of the
 *        soil, bottom to top (web -> stalk -> cap -> plume). 0 skips it — the scene starts complete.
 * @param {() => boolean} [opts.wantsFastEntry] Skip the landing wait on explicit navigation.
 * @param {boolean} [opts.deferIntro=false] Hold the reveal on its real empty frame until intro.start().
 * @returns {Promise<object>} See the public API JSDoc near the bottom of this file.
 */
const nextBuildFrame = () => new Promise((resolve) => {
  let finished = false;
  let frameId = null;
  const finish = () => {
    if (finished) return;
    finished = true;
    resolve();
  };
  // Continue in a fresh task after the browser has had the rendering step
  // following rAF. Hidden documents do not receive rAF reliably, so bound the
  // wait and let their throttled preload continue after at most 100 ms.
  const fallback = setTimeout(() => {
    if (frameId !== null) cancelAnimationFrame(frameId);
    finish();
  }, 100);
  frameId = requestAnimationFrame(() => {
    frameId = null;
    setTimeout(() => {
      clearTimeout(fallback);
      finish();
    }, 0);
  });
});

/* THE ONE TUNING READ (journey/boot/tune.js). The scene needs two things
   from it and no more: the mobile-contact half of the desktop composition
   rule (`desktopShift`, exposed on the public API for main.js's opening
   solve) and the `?tune=1` flag that arms the transport hooks below. Its
   timing values are the origin/main choreography's own constants — this
   module reads none of them, so nothing here can drift from the landing. */
const TUNING = getTuning();

export async function createScene({ panX = 0, container = null,
                              camY = 2.05, camZ = 8.8, targetY = 2.5,
                              tiltX = -0.05, camAzimuth = 0, leanZ = -0.03,
                              quiet = null, bg = 0x000000,
                              fov = 38, trackers = [], intro = 0,
                              deferIntro = false, wantsFastEntry = null, soundscape = null } = {}) {

// Even during native flight the ground reveal, input and layout need a
// rendering opportunity. A task yield alone can run many slices per frame.
// Start after the import's paint, then amortize cheap checkpoints together.
const buildBudget = deferIntro ? 8 : 6;
let buildSliceStartedAt = -Infinity;
async function yieldBuildFrame() {
  if (performance.now() - buildSliceStartedAt < buildBudget) return;
  await nextBuildFrame();
  buildSliceStartedAt = performance.now();
}
async function runBuild(steps) {
  let step = steps.next();
  while (!step.done) {
    await yieldBuildFrame();
    step = steps.next();
  }
  return step.value;
}
await yieldBuildFrame();

// =====================================================================
// 1. RNG / PALETTE UTILS
// =====================================================================
// ---------- deterministic RNG ----------
const { rand, randRange, gauss, heat } = createRandomGeometryHelpers();

// =====================================================================
// 2. ENGINE — scene, camera, renderer, composer, controls
// =====================================================================
const {
  scene, camera, renderer, controls, pixelRatioPolicy, FOG_NEAR, FOG_FAR,
  rendererName,
} = createRendererSetup({
  panX, container, camY, camZ, targetY, camAzimuth, bg, fov, pinPr: PIN_PR,
});
await yieldBuildFrame();
// Depth attenuation: glowing geometry dims with distance so near/far reads
// unambiguously (the far rim, far gills, and deep floor recede properly).
// ?pr=<n> pins the ratio and (below) disables the adaptive governor — the
// QA discriminator for "was that the resolution system?" (flags.js PIN_PR).
//
// THE CALIBRATION IS REMEMBERED (2026-08-17 — Hannah, the brightness switch
// returning after the fluidity retune: a 2 -> 1.5 calibration step at 6.8s
// reads as "a filter placed on it" — one brighter frame from the TAA flush,
// then a lasting softening — and no choreography masks a step that size).
// The decision the governor calibrates to is a property of the MACHINE, not
// of the visit: once decided, it is stored per-display and applied here, at
// the first frame of every later load — so the visible switch can happen at
// most ONCE per machine, on the very first visit, and never again. Storage
// failures (private mode) simply fall back to calibrate-per-visit.

// EffectComposer renders offscreen, which bypasses the canvas's own antialiasing
// entirely — so the target has to be multisampled itself. Without this the fine
// gill lines crawl across the pixel grid as the mushroom sways.
const _cssSize = renderer.getSize(new THREE.Vector2());
const _dbSize = renderer.getDrawingBufferSize(new THREE.Vector2());
/* THE DEPTH RESOLVE IS PURE COST HERE (2026-12-21). `samples: 4` makes this a
   MULTISAMPLED render target, and three blits the MSAA depth attachment back
   into the resolve framebuffer at the end of every render() — a full-resolution
   depth blit per frame, for a buffer NOTHING in the post chain samples: the
   only depth consumers are the passes that DRAW with the depth test (their own
   depth attachment), and no material here samples a depth texture. `r169`
   gates that blit on exactly this flag (three.module.js: `if
   (renderTarget.resolveDepthBuffer)`), and it also lets the driver DISCARD the
   multisampled depth attachment after the resolve. `depthBuffer: true` stays —
   the scene still depth-tests — and the MSAA resolve path is untouched. */
const sceneTarget = new THREE.WebGLRenderTarget(_dbSize.width, _dbSize.height,
  { type: THREE.HalfFloatType, depthBuffer: true, resolveDepthBuffer: false, samples: 4 });
class SceneComposer extends EffectComposer {
  // The held frame skips accumulation (the camera has just moved) and
  // precedes the async lens. Prime both on their real half-float targets
  // behind the falling spore, without another scene draw or buffer swap.
  warmQuad(target, draw) {
    const previous = renderer.getRenderTarget();
    const scissor = target.scissor.clone();
    const test = target.scissorTest;
    try {
      target.scissor.set(0, 0, 1, 1);
      target.scissorTest = true;
      draw();
    } finally {
      target.scissor.copy(scissor);
      target.scissorTest = test;
      renderer.setRenderTarget(previous);
    }
  }
  warmPost() {
    // OutputPass swapped the buffers after the held frame. Next frame's
    // bloom input may never have been bound, even with TAA disabled.
    renderer.initRenderTarget(this.readBuffer);
    if (NOTAA) return;
    renderer.initRenderTarget(taaPass.prev);
    this.warmQuad(taaPass.next, () => taaPass.blend(renderer, this.readBuffer, taaPass.next));
  }
  // Only the first enabled finishing pass consumes TAA's private result.
  // Subsequent passes read the composer's normal swap (the graded image).
  insertFinishingPass(pass) {
    const render = pass.render;
    if (this.warming) {
      this.warmQuad(this.writeBuffer, () => render.call(pass, renderer, this.writeBuffer, this.readBuffer));
    }
    pass.render = function (renderer, write, read, dt, mask) {
      render.call(this, renderer, write, taaPass.outputSurface(read), dt, mask);
    };
    this.insertPass(pass, this.passes.indexOf(taaPass) + 1);
  }
  dispose() {
    sceneTarget.dispose();
    for (const pass of this.passes) pass.dispose();
    super.dispose();
  }
}
// EffectComposer clones this target. Both sides of the post chain are
// single-sample and depthless, regardless of TAA or grade swap parity.
const composer = new SceneComposer(renderer, new THREE.WebGLRenderTarget(
  _dbSize.width, _dbSize.height, { type: THREE.HalfFloatType, depthBuffer: false }));
// A supplied target makes EffectComposer assume its dimensions are logical
// CSS pixels. This target is already in physical drawing-buffer pixels, so
// normalize the composer's logical size before adding any passes; otherwise it
// multiplies the TAA history by DPR a second time until the first resize.
composer.setSize(_cssSize.width, _cssSize.height);
class SceneRenderPass extends RenderPass {
  render(renderer, writeBuffer, readBuffer) {
    super.render(renderer, writeBuffer, sceneTarget);
    // WebGLRenderer resolves MSAA at the end of render(). Seed the current
    // post buffer for bloom's in-place additive blend, without another 4x draw.
    if (!this.renderToScreen) composer.copyPass.render(renderer, readBuffer, sceneTarget);
  }
}
composer.addPass(new SceneRenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(_cssSize.width, _cssSize.height), 0.56, 0.45, 0.1);
composer.addPass(bloom);
// Keep first construction identical to syncRenderSizes(): the bloom spread is
// intentionally authored in CSS pixels rather than drawing-buffer pixels.
bloom.setSize(_cssSize.width, _cssSize.height);
// Its eleven targets only ever take full-screen passes: no depth buffers
// (three allocates one per target by default — 3 MB that nothing tests).
for (const t of [bloom.renderTargetBright, ...bloom.renderTargetsHorizontal, ...bloom.renderTargetsVertical]) {
  t.depthBuffer = false;
}

// Temporal accumulation (TAA). MSAA and the coverage fade can't fully stop
// near-parallel lines a couple of pixels apart from beating against the pixel
// grid (moiré) — and the sway makes the fringes crawl. So the projection is
// jittered by a subpixel offset each frame and the frames are averaged: the
// moiré pattern lands somewhere different every frame and integrates away,
// exactly like supersampling spread over time. Blending happens here in
// linear HDR space, before the OutputPass tonemaps.
/* THREE SURFACES, ROTATED — NEVER TWO, NEVER A COPY (2026-12-21). The frame
   this pass renders is a blend of ONE read (cur) and ONE read (hist), and the
   result has to be readable by the NEXT frame's blend and by the lens. With
   a single owned history target that arithmetic has only two surfaces to work
   with, so the pass resolved it by COPYING the composed writeBuffer into the
   history every frame — a full-resolution, full-screen copy purely to buy a
   third surface. Owning TWO history targets gives it that third surface
   outright: `histA`/`histB` ping-pong, `out` alternates with them, and
   current scene+bloom (the composer's readBuffer), history-in and history-out
   ALWAYS land on three DIFFERENT textures. No feedback loop, no copy.
   THE ROTATION. `next` is this frame's output surface, `prev` the one it
   read; after the draw they swap, so the NEXT frame's `prev` is this frame's
   OUTPUT — the blend is a two-surface read that can never alias its own
   output. Nothing is copied and, crucially, NOTHING ON `EffectComposer` IS
   MOVED: the next pass gets `prev` by reference (see `outputSurface`), so
   the composer's own read/write state — which `copyPass` and UnrealBloomPass
   also render through, bloom additively IN PLACE — is left exactly as it was.
   `needsSwap` IS OFF: the two owned surfaces are this pass's own ping-pong
   state and the composer's blanket swap has nothing to contribute. */
class TemporalAccumulatePass extends Pass {
  constructor(width, height) {
    super();
    // See the header: the rotation is internal, so the composer has nothing
    // to swap.
    this.needsSwap = false;
    const historyOpts = { type: THREE.HalfFloatType, depthBuffer: false };
    this.histA = new THREE.WebGLRenderTarget(width, height, historyOpts);
    this.histB = new THREE.WebGLRenderTarget(width, height, historyOpts);
    this.next = this.histA;   // this frame's output surface
    this.prev = this.histB;   // last frame's accumulated output
    this.validHistory = false;
    this.pending = false;
    this.weight = 0; // share of history in the blend; driven per-frame below
    const vsh = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    /* WHAT MOVES IS NOT AVERAGED WITH WHERE IT WAS (2026-10-04 — Hannah: "it
       feels like a filter is put on the starting spores after like 3
       seconds"). The plain blend below kept 60% of last frame everywhere.
       For the sway's couple of pixels that reads as gentle motion blur, as
       intended — but a spore is a point a few pixels wide travelling a few
       pixels a frame, and averaging it with its own past did two things to
       every one of them: it left a short dim streak behind it, and it held
       its light at ~40% where it actually is. The load prelude
       (organism/hero-spores.js) draws the same spores with no accumulation
       at all, so the moment the scene adopted them they visibly smeared and
       dimmed — measured on the seam frames: the brightest 0.1% of the
       stream fell from 182 to 122, pixels over 140 from 548 to 78, and the
       round sprites became streaks along their own direction of travel.
       Two standard guards, which leave the job this pass exists for alone:
         · the history is CLAMPED to the current frame's 3x3 neighbourhood,
           so a light that has left a pixel cannot linger in it as a trail;
         · where the light at a pixel jumps (a spore arriving, or leaving),
           the history's share falls away with the size of the jump, so a
           moving point is drawn at its own brightness, where it is.
       The jittered moiré on the fine gill lines is a small, local wobble in
       brightness, well inside both guards, so it still integrates away.
       ?taaclassic restores the plain blend for an A/B. */
    this.blendMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null }, tHistory: { value: null }, uW: { value: 0 },
        uTexel: { value: new THREE.Vector2(1 / width, 1 / height) },
        uGuard: { value: TAA_CLASSIC ? 0 : 1 },
      },
      vertexShader: vsh,
      fragmentShader: `
        uniform sampler2D tDiffuse; uniform sampler2D tHistory; uniform float uW;
        uniform vec2 uTexel; uniform float uGuard;
        varying vec2 vUv;
        // Even mix(cur, NaN, 0) can poison every subsequent history frame.
        bool nonFinite(vec4 v) { return any(isnan(v)) || any(isinf(v)); }
        float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
        void main() {
          vec4 cur = texture2D(tDiffuse, vUv);
          vec4 hist = texture2D(tHistory, vUv);
          if (nonFinite(hist)) hist = cur;
          vec4 result;
          if (uGuard < 0.5) {
            result = mix(cur, hist, uW);
          } else {
            /* lo/hi are seeded FROM cur, which IS the (0,0) tap — so the
               centre of the 3x3 is already accounted for and re-sampling it
               was one wasted fetch and two wasted min/max per pixel. The
               clamp that uses lo/hi is unchanged: same 9-tap window, same
               finite-value guard, one fewer texture read. */
            vec3 lo = cur.rgb, hi = cur.rgb;
            for (int y = -1; y <= 1; y++) {
              for (int x = -1; x <= 1; x++) {
                if (x == 0 && y == 0) continue;
                vec4 s = texture2D(tDiffuse, vUv + uTexel * vec2(float(x), float(y)));
                if (nonFinite(s)) continue;
                lo = min(lo, s.rgb); hi = max(hi, s.rgb);
              }
            }
            vec3 h = clamp(hist.rgb, lo, hi);
            float lc = luma(cur.rgb), lh = luma(h);
            float jump = abs(lc - lh) / max(max(lc, lh), 0.02);
            float w = uW * (1.0 - smoothstep(0.45, 0.9, jump));
            result = vec4(mix(cur.rgb, h, w), mix(cur.a, hist.a, w));
          }
          gl_FragColor = nonFinite(result) ? vec4(0.0, 0.0, 0.0, 1.0) : result;
        }`,
      depthTest: false, depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.blendMat);
  }
  /* KEEP THE OWNED SURFACES' VIEWPORTS TRUTHFUL. Called from render() and from
     every resize. DELIBERATELY DOES NOT TOUCH `composer.readBuffer` /
     `composer.writeBuffer`: those are EffectComposer's OWN ping-pong state, and
     aliasing them onto a TAA surface is what bloom's in-place additive blend
     reads — mutate them and bloom accumulates onto its own output into an
     unbounded HDR blowup (caught live, 2026-12-21). The pass owns the two
     surfaces the frame alternates between, and the next pass is pointed at the
     right one by reference (see `outputSurface`). */
  onComposerSurfaceSwap() {
    for (const t of [this.histA, this.histB]) t.viewport.set(0, 0, t.width, t.height);
  }
  blend(renderer, readBuffer, out) {
    this.blendMat.uniforms.tDiffuse.value = readBuffer.texture;
    this.blendMat.uniforms.tHistory.value = this.prev.texture;
    this.blendMat.uniforms.uW.value = this.validHistory ? this.weight : 0;
    this.quad.material = this.blendMat;
    renderer.setRenderTarget(out);
    this.quad.render(renderer);
  }
  render(renderer, writeBuffer, readBuffer) {
    // Only a presented blend rotates the history. The warm pixel must
    // never become an input to the live average.
    this.blend(renderer, readBuffer, this.renderToScreen ? null : this.next);
    const justDrawn = this.next;
    this.validHistory = true;
    // The frame just accumulated is now next frame's history; the surface it
    // replaced becomes next frame's destination. Nothing is copied.
    this.next = this.prev;
    this.prev = justDrawn;
    this.pending = true;
    this.onComposerSurfaceSwap();
  }
  // A disabled lens never calls this, so the raw toggle and a scene without
  // a lens both hand the accumulation straight to OutputPass.
  outputSurface(fallback) {
    if (!this.pending) return fallback;
    this.pending = false;
    return this.prev;
  }
  setSize(width, height) {
    // TWO reallocations at most, and none when the size is already right —
    // the rotation may swap them mid-flight, but never between sizes.
    if (this.histA.width !== width || this.histA.height !== height) this.histA.setSize(width, height);
    if (this.histB.width !== width || this.histB.height !== height) this.histB.setSize(width, height);
    this.blendMat.uniforms.uTexel.value.set(1 / width, 1 / height);
    this.validHistory = false; // stale-size history would smear a resize
  }
  dispose() {
    this.histA.dispose();
    this.histB.dispose();
    this.blendMat.dispose();
    this.quad.dispose();
  }
}
// below this history share the pass is skipped outright (taaFrame)
const TAA_MIN_WEIGHT = 0.02;
const taaPass = new TemporalAccumulatePass(_dbSize.width, _dbSize.height);
// ?notaa=1 disables the accumulation, for A/B measuring it
// (parsed once, in ../flags.js — THE flag registry)
if (NOTAA) taaPass.enabled = false;
composer.addPass(taaPass);
composer.insertFinishingPass(new OutputPass());
// CSS size times DPR can be fractional (727 x 1.5 = 1090.5 rows).
// Match the renderer's integer drawing buffer before the first frame.
sceneTarget.setSize(_dbSize.width, _dbSize.height);
composer.renderTarget1.setSize(_dbSize.width, _dbSize.height);
composer.renderTarget2.setSize(_dbSize.width, _dbSize.height);
taaPass.setSize(_dbSize.width, _dbSize.height);
// The histories are handed straight to the GPU, never through the composer,
// so their viewports are ours to keep truthful (three only refreshes a
// target's viewport inside setRenderTarget, which is not used for these).
taaPass.onComposerSurfaceSwap();

// Halton(2,3) offsets: a low-discrepancy walk over the pixel, so even a short
// history covers the pixel area evenly instead of clumping like random would
function _halton(i, b) {
  let f = 1, r = 0;
  while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); }
  return r;
}
const _jitterSeq = Array.from({ length: 8 }, (_, i) => [_halton(i + 1, 2) - 0.5, _halton(i + 1, 3) - 0.5]);
let _jitterI = 0;
const _taaDb = new THREE.Vector2();
const _taaPrevPos = new THREE.Vector3();
const _taaViewPos = new THREE.Vector3();
const _taaPrevQuat = new THREE.Quaternion();
// The projection EXACTLY as it stood before this frame's jitter went in —
// captured here rather than reconstructed downstream, because this is the one
// place in the program where the clean matrix actually exists. Published for
// anything that pins a DOM element to a world point (steadyProject() below).
// Seeded from the camera's current projection so the very first frame — whose
// animators run BEFORE taaFrame() has ever executed — projects through a real
// lens rather than through an identity matrix.
const _steadyProj = new THREE.Matrix4().copy(camera.projectionMatrix);
/* A TOOLBAR SETTLING IS EASED, NOT SNAPPED (fix/visible-canvas). On a touch
   device the visible height changes by the browser bars' height (~140 px on
   an iPhone) with nothing else moving — at load, when Chrome iOS settles from
   its large viewport, and whenever the bars collapse or return. The canvas
   takes the new size at once (nothing may sit hidden under a toolbar), but at
   a fixed vertical fov a new height is a new frame: the whole scene would
   rescale and jump ~70 px in one frame. So for VIEW_EASE_S the camera keeps
   rendering the OLD frame through a view offset — full frame = the old
   height, window = the new canvas, shifted by however far the canvas top
   moved — which is pixel-for-pixel the picture that was on screen, then eases
   the full frame to the new one. camera.aspect rides the same ease, so
   everything that composes against it (the director's portrait field, the
   steady projection the DOM pins through) moves with the picture, and the
   last frame clears the offset: the rest pose is exactly what a fresh load at
   the new size renders. Desktop, fine pointers, width changes and anything
   larger than a toolbar take the old immediate path, untouched. */
const VIEW_EASE_S = 0.6;
const VIEW_EASE_MAX_DH = 260;
const coarsePointer = typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)') : null;
let viewEase = null;   // { w, h, H0, Y0, u, last }
// Progress is advanced per drawn frame and capped at VIEW_EASE_STEP_S a frame,
// so a long frame (the reallocation itself, a busy main thread) slows the
// ease instead of skipping it: the picture never moves more than ~1/18 of the
// re-frame between two frames.
const VIEW_EASE_STEP_S = 1 / 45;
function viewEaseProgress(e) {
  const t = performance.now();
  e.u = Math.min(1, e.u + Math.min(t - e.last, VIEW_EASE_STEP_S * 1000) / (VIEW_EASE_S * 1000));
  e.last = t;
  return e.u;
}
function viewEaseState(e, u) {
  const k = u * u * (3 - 2 * u);
  return { H: e.H0 + (e.h - e.H0) * k, Y: e.Y0 * (1 - k) };
}
function applyViewEase() {
  if (!viewEase) return false;
  const u = viewEaseProgress(viewEase);
  if (u >= 1) {
    camera.aspect = viewEase.w / viewEase.h;
    camera.clearViewOffset();
    viewEase = null;
    return false;
  }
  const { H, Y } = viewEaseState(viewEase, u);
  camera.aspect = viewEase.w / H;
  camera.setViewOffset(viewEase.w, H, 0, Y, viewEase.w, viewEase.h);
  return true;
}
function taaFrame() {
  // a toolbar-height ease (see VIEW_EASE_S) sets this frame's aspect + offset
  const easing = applyViewEase();
  // rebuild the clean projection, then push it off-centre by a subpixel step
  camera.updateProjectionMatrix();
  const db = sceneTarget.viewport;
  // Frozen (M5 ?capture=): one fixed jitter sample. The accumulation then
  // blends identical frames and converges to a single exact image — pixel-
  // stable across any two shutter times — instead of orbiting the 8-sample
  // Halton cycle forever.
  const j = animationLifecycle.isFrozen() ? _jitterSeq[0] : _jitterSeq[_jitterI++ % _jitterSeq.length];
  // Last look at the clean matrix before it is perturbed — everything that
  // pins DOM to a world point projects through this copy (steadyProject()).
  _steadyProj.copy(camera.projectionMatrix);
  // ±0.4px, not the full ±0.5: accumulated jitter is a blur kernel over the
  // whole image, and the last tenth of a pixel buys almost no extra moiré
  // suppression while visibly softening static detail
  // History weight backs off with CAMERA motion so orbit drags stay crisp
  // instead of smearing. The sway is object motion and keeps full weight —
  // its couple-px-per-frame drift reads as gentle motion blur, not ghosting.
  // Ownership scroll moves the world under a fixed camera. Measure the
  // relative motion so old frames do not trail the portraits and roots.
  _taaViewPos.subVectors(camera.position, scene.position);
  const dPos = _taaViewPos.distanceTo(_taaPrevPos);
  const dAng = _taaPrevQuat.angleTo(camera.quaternion);
  const motion = dPos + dAng * camera.position.distanceTo(controls.target);
  // ~2.5 frames of history: the lightest touch that still holds the moiré
  // down, keeping the sway's motion trail well under a pixel
  const weight = easing ? 0 : 0.6 * Math.exp(-motion * 150);
  // NO PASS WHILE IT CANNOT CONTRIBUTE (2026-11 — Manifesto stutter, esp.
  // phones). Through a flight the weight sits near 0, yet the pass still ran
  // its 10-tap blend at full resolution every frame. Below TAA_MIN_WEIGHT
  // it stands aside; its history is then stale, so the first frame back
  // starts a fresh average (validHistory false: blend weight 0, history
  // seeded from this frame) — the same restart a resize or a lost context
  // takes. Any rest (frozen ?capture= included) has weight 0.6: unchanged.
  // Fade both history and jitter to zero at the cutoff, without changing
  // the rest weight or the motion curve above twice the cutoff.
  const taaLive = !NOTAA && weight > TAA_MIN_WEIGHT;
  taaPass.weight = taaLive ? Math.min(weight, 2 * (weight - TAA_MIN_WEIGHT)) : 0;
  if (taaLive && !taaPass.enabled) taaPass.validHistory = false;
  taaPass.enabled = taaLive;
  // Jitter only as much as history can resolve. During the aerial orbit,
  // motion rejects almost all history; a full Halton offset then becomes
  // visible frame-to-frame shaking of the fine mushroom outlines. Restore
  // the sampling spread smoothly as the camera settles, with no threshold.
  const jitterGain = taaPass.weight / 0.6;
  camera.projectionMatrix.elements[8] += j[0] * 1.6 * jitterGain / db.width;
  camera.projectionMatrix.elements[9] += j[1] * 1.6 * jitterGain / db.height;
  _taaPrevPos.copy(_taaViewPos);
  _taaPrevQuat.copy(camera.quaternion);
}

// =====================================================================
// STEADY PROJECTION — the lens the DOM is allowed to measure through
// =====================================================================
// taaFrame() runs LAST in the frame, after every animator and before
// composer.render(). That ordering is right for rendering and wrong for
// anything that PINS a DOM element to a world point: those consumers run
// during the animator phase, so they read a projection matrix still carrying
// the PREVIOUS frame's Halton offset. The offset changes every frame, so a
// bit-static camera looking at a bit-static world point still produced a DOM
// position that moved — a period-8 sub-pixel tremor at the frame rate.
//
// Measured (2026-08-12, 1440x900, 12 s traces at all three chapter rests, on
// the live path with breeze/spores/handheld running):
//
//   camera.position   range <= 3.2e-7 world units      -> < 1e-5 px
//   camera.fov        range 0                          -> 0 px
//   camera.quaternion range <= 1.0e-8                  -> < 1e-4 px
//   projectionMatrix  e[8] range 9.028e-4, e[9] 1.383e-3
//
// and the whole of the tremor falls out of that last line alone:
//   e[8]: Halton(2) spans 0.8125 over its 8 samples, x 1.6 / 1440 = 9.028e-4
//   e[9]: Halton(3) spans 0.7778 over its 8 samples, x 1.6 /  900 = 1.383e-3
// Screen x is (ndc.x * 0.5 + 0.5) * w and clip.x carries e[8] * viewZ, so the
// perspective divide turns d(e[8]) straight into -d(ndc.x): 9.028e-4 * 720 =
// 0.650 px across, 1.383e-3 * 450 = 0.622 px down. Confirmed empirically —
// chip x against the previous frame's e[8] correlates -1.0007 with a slope of
// -720.0 px per unit, i.e. exactly -(innerWidth / 2), and the trace autocorr-
// elates +1.00 at lag 8 with exactly 8 distinct positions.
//
// So this is the whole budget, not a floor: nothing else contributes.
//
// The undo is `_steadyProj`, snapshotted in taaFrame() one line before the
// jitter goes in — the genuine pre-jitter matrix, so there is no subtraction
// to be approximate about and no assumption that the true skew is zero (a
// camera that one day wants a real view offset keeps it). Everything else the
// projection carries — a live orbit, a setView() fov ease, an anchor that is
// genuinely travelling — is still fully present, because the snapshot is taken
// after updateProjectionMatrix() and nothing but the two jitter terms is
// dropped. Labels track a moving camera faithfully; they just stop shivering
// when it is still.
//
// Taken once per frame rather than rebuilt per call, and that is load-bearing
// rather than tidiness: a per-call version (Matrix4 copy x 16 chips x 60 Hz)
// measurably shifted the frozen TAA accumulation and moved owned@430x932 by
// MAE 0.13/255 against its golden. Per frame, all ten goldens stay 0.00.
/** World point -> NDC through the jitter-free projection. Same contract as
 *  THREE's `Vector3.project(camera)` (mutates `v`, returns it), so it is a
 *  drop-in at any DOM-pinning call site. */
function steadyProject(v) {
  // matrixWorldInverse is affine (w stays 1); the second applyMatrix4 does the
  // perspective divide — exactly the two steps project() itself takes.
  return v.applyMatrix4(camera.matrixWorldInverse).applyMatrix4(_steadyProj);
}

/* ================================================================
   THE WORLD-BUILD, AND WHY IT IS ONE PIECE — the recorded cohesion
   justification. Sections 3 through 11 below are deliberately not split.
   ================================================================
   The elegance criterion this program measures is "no closure holding more
   than ~15 mutable variables WITHOUT a recorded cohesion justification." This
   is the justification, and it is a claim about what the code IS, not a plea
   for the code it happens to be.

   Everything from here to the frame loop is ONE SEEDED ARTISTIC CONSTRUCTION.
   It executes exactly once, top to bottom, and its output is a single
   specimen. Three properties make it one piece rather than several:

     1. ONE RNG STREAM, CONSUMED IN ORDER. `rand()` is seeded once (1337, see
        ./random.js) and every builder below draws from it in source order.
        The specimen's whole appearance — every filament's angle, every mote's
        position, every spore's seat — is a function of that draw order. Move
        a builder and you do not get the same organism rendered differently;
        you get a DIFFERENT ORGANISM. The order is the artwork, and a module
        boundary that can be reordered is a boundary that can silently destroy
        it. This is pinned: `tools/test-render-baseline.mjs` R1-R3 pin the seed
        and the stream digest precisely because it is this fragile.

     2. THE FORM LANGUAGE IS SHARED, NOT LAYERED. `capTopPt`, `beadM`,
        `rimRad` and their neighbours are not utilities — they are the
        specimen's anatomy, the parametric surface that the cap, the gills,
        the rim, the occlusion shells and the stem all sample so they MEET.
        A gill that computed its own cap curve would detach from the cap on
        the first tuning change. Splitting them into a "geometry utils" module
        would move the definitions and leave the coupling exactly where it is,
        while adding an import boundary that implies an independence that does
        not exist. That is the decorative split, and it is refused here by
        name.

     3. THE MUTABLE STATE IS CONSTRUCTION SCAFFOLDING, NOT A STATE MACHINE.
        The bindings this region holds are accumulators being filled during a
        single pass (vertex arrays, the material list, group handles). They
        have one writer, in one straight line, and are frozen in practice the
        moment construction ends. The census counts them; they are not modes,
        there are no transitions between them, and no two sub-owners contend
        for one. That is the thing the ~15 bar exists to catch, and it is
        absent here.

   WHAT IS NOT COVERED BY THIS JUSTIFICATION, and was therefore composed out:
   the engine's runtime concerns. Renderer construction, sizing and the
   pixel-ratio governor are not part of the specimen — they are how it is
   PHOTOGRAPHED, they run every frame rather than once, and they hold real
   mode state. They live in ./renderer.js and ./performance.js. The
   justification above is for the construction, and only for the construction.
   ================================================================ */

// =====================================================================
// 3. BUILDERS — glow texture, makePoints, makeLines
// =====================================================================
// ---------- glow sprite for points ----------
function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0.0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.6)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
const glowTex = makeGlowTexture();

// The preload canvas already owns the visible loading scene. Give it a paint
// after WebGL/composer allocation, then between the dense geometry families,
// so first load never turns the remainder of this build into one long task.
await yieldBuildFrame();

// ---------- entry draw: the scene inks itself in, stroke by stroke ---------
// Geometry buffers are filled in construction order — thread by thread, fibre
// by fibre — so a per-vertex `aDraw` (0..1 through the buffer) IS the drawing
// order. One master progress (drawU) sweeps 0..1; each object claims a window
// [uWin.x, uWin.y] of it and strokes itself in during that slice, with a hot
// ember riding the stroke tip while it draws. Parked at 2, everything is
// fully drawn and the ember term is switched off.
const drawU = { value: 2 };
const groundEntryLead = { value: 0 };
/* The outward ground crawl's time-ramp (Astra R2). `momentum(u, k)` in the
 * shader: the geometric reach is `aDraw` unchanged, but the front's pace is
 * bent so the creep starts unhurried and gathers as it goes. Published as a
 * uniform so a tuning draft moves it live; the default comes from the ONE
 * tuning read below. */
const groundRamp = { value: 0 };
// The ground creep's ramp, from the ONE tuning read. A tuning draft can
// re-publish it live (setGroundRamp below); a bare `/` keeps the default.
groundRamp.value = Number.isFinite(TUNING.groundRamp) ? TUNING.groundRamp : 0;
// Gentle causal subsurface pulse across the 2D -> 3D landing handoff.
// x: radial reach (world units), y: broad Gaussian width, z: crest amp, w: active (0 when settled).
// Warp and softness give the wake nonzero coverage even at radius zero.
// Gate both line and mote wakes on the first .60 units of actual travel.
// Amplitude alone controls only the extra crest/core brightness.
const landingPulse = { value: new THREE.Vector4(0, 1, 0, 0) };
// The landing front's release-relative seconds, written by evaluateLanding()
// and read by main.js's soundscape animator (landingPulseSec()). -1 until the
// front has begun.
let landingPulseSec = -1;
const sporeDrawU = { value: 2 };
let sporeRevealSec = -1;
function drawAttr(geo, n) {
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = i / (n - 1);
  geo.setAttribute('aDraw', new THREE.BufferAttribute(a, 1));
}

// ---------- tap pulse: one radial wave shared by every glowing material ------
// A tap plants uPulseC at the touched point and rewinds uPulseT to zero;
// every strand and mote then answers by distance: an expanding ring that
// BROADENS and dims as it travels (diffusion, not a hard wavefront), with a
// range falloff so only the tapped neighbourhood responds. uPulseP shapes
// the wave per tap: a floor tap sends a far-travelling swell through the
// web; a tap on the mushroom itself makes a tiny local shiver of the same
// family. Parked at a large uPulseT the ring has long since died — the
// standing cost is a few vertex ops.
const pulseC = { value: new THREE.Vector3(0, 0, 0) };
const pulseT = { value: 1e3 };
const pulseP = { value: new THREE.Vector3(2.6, 0.33, 1.4) };
// Authored introductions have independent waves: the gill welcome must not
// cut off the stalk's expanding light, nor replace an ordinary pointer tap.
const welcomeUniforms = {
  uWelcomeC0: { value: new THREE.Vector3() }, uWelcomeC1: { value: new THREE.Vector3() },
  uWelcomeP0: { value: new THREE.Vector3() }, uWelcomeP1: { value: new THREE.Vector3() },
  uWelcomeT: { value: new THREE.Vector2(1e3, 1e3) },
};
// Connect's ADOS destination is staged over a deterministic hero-ground
// junction.  Keep the displacement in one shared uniform so every ground
// layer (web, node glow, beads and ribbons) deforms around that junction in
// exactly the same frame. Geometries outside the ground group have no
// aGroundAdosW attribute, so WebGL's default attribute value leaves them put.
const groundAdosDelta = { value: new THREE.Vector3() };
// Final/Purpose can ask the hero's own floor strokes for the same soft
// screen-space absence as its chapter bed. Only ground line/ribbon carriers
// opt in below; points and body geometry never see these uniforms.
const groundNavPocketPx = { value: new THREE.Vector4(0, 0, 1, 1) };
const groundNavPocketAmount = { value: 0 };
// Handle for setting an object's draw window whether its material is a
// ShaderMaterial (uniforms live on the material) or a built-in one (uniforms
// are grafted at compile time, so the shared object lives in userData).
function drawWin(obj) {
  const m = obj.material;
  return (m.uniforms && m.uniforms.uWin) || m.userData.uWin;
}

// Built-in materials (the plain-line webs, the glowing root ribbons) get the
// same stroke-in fade injected into their stock shaders.
function injectDraw(mat, navPocket = false) {
  const uWin = { value: new THREE.Vector2(-2, -1) };
  mat.userData.uWin = uWin;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uProg = drawU;
    sh.uniforms.uGroundEntryLead = groundEntryLead;
    sh.uniforms.uGroundRamp = groundRamp;
    sh.uniforms.uWin = uWin;
    sh.uniforms.uPulseC = pulseC;
    sh.uniforms.uPulseT = pulseT;
    sh.uniforms.uPulseP = pulseP;
    Object.assign(sh.uniforms, welcomeUniforms);
    sh.uniforms.uGroundAdosDelta = groundAdosDelta;
    if (navPocket) {
      sh.uniforms.uGroundNavPocketPx = groundNavPocketPx;
      sh.uniforms.uGroundNavPocketAmount = groundNavPocketAmount;
      sh.uniforms.uLandingPulse = landingPulse;
    }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>',
        '#include <common>\n' +
        'uniform float uProg;\nuniform vec2 uWin;\nuniform float uGroundEntryLead;\nuniform float uGroundRamp;\n' +
        (navPocket ? 'uniform vec4 uLandingPulse;\n' : '') +
        'uniform vec3 uGroundAdosDelta;\nattribute float aGroundAdosW;\n' +
        'attribute float aDraw;\nvarying float vDraw;\n' +
        PULSE_GLSL + 'varying float vPulse;')
      .replace('#include <begin_vertex>',
        '#include <begin_vertex>\n' +
        'transformed += uGroundAdosDelta * aGroundAdosW;\n' +
        '{ float dp = clamp((uProg - uWin.x) / (uWin.y - uWin.x), 0.0, 1.0);\n' +
        // THE GROUND CREEP'S OWN RAMP (Astra R2). `uGroundRamp` bends the
        // outward crawl's TIME (momentum: slower start, faster finish, never
        // stalling), leaving `aDraw` — the geometric reach — untouched, so
        // the fingers still arrive in the same ORDER and the same shape.
        `  dp = dp * (1.0 - uGroundRamp + uGroundRamp * dp);\n` +
        '  float head = smoothstep(0.0, 0.012, dp - aDraw);\n' +
        '  float tip = (1.0 - smoothstep(0.0, 0.03, abs(dp - aDraw))) * smoothstep(0.0, 0.01, dp) * (1.0 - step(0.999, dp));\n' +
        (navPocket
          ? `  float entry = smoothstep(0.0, 3.0, uProg * ${(intro > 0 ? intro : 5.4).toFixed(3)} + uGroundEntryLead);\n` +
            '  float lpW = uLandingPulse.w;\n' +
            '  float lpR = length(transformed.xz);\n' +
            '  float lpAng = atan(transformed.z, transformed.x);\n' +
            '  float lpWr = lpR + 0.32 * sin(lpAng * 3.0 + 0.7 + 0.25 * lpR) + 0.20 * cos(lpAng * 5.0 - 1.1 - 0.18 * lpR);\n' +
            '  float lpSoft = max(0.55, uLandingPulse.y * 0.62);\n' +
            '  float lpWake = (1.0 - smoothstep(uLandingPulse.x - lpSoft, uLandingPulse.x + lpSoft, lpWr)) * smoothstep(0.0, 0.60, uLandingPulse.x);\n' +
            '  float lpFront = (lpWr - uLandingPulse.x) / max(0.45, uLandingPulse.y);\n' +
            '  float lpCrest = exp(-(lpFront * lpFront)) * (0.45 + 0.55 * exp(-lpR * 0.16));\n' +
            '  float lpCore = exp(-(lpR * lpR) / 1.85) * (1.0 - smoothstep(0.8, 4.8, uLandingPulse.x));\n' +
            '  float baseDraw = head * entry + tip * 1.7 * mix(0.65, 1.0, entry);\n' +
            '  float burstDraw = lpWake * (0.76 + 0.24 * entry + uLandingPulse.z * (0.38 * lpCrest + 0.22 * lpCore));\n' +
            '  vDraw = mix(baseDraw, burstDraw, lpW);\n' +
            '  float lpBoost = lpW * uLandingPulse.z * (0.68 * lpCrest + 0.62 * lpCore);\n' +
            '  vPulse = pulseAt((modelMatrix * vec4(transformed, 1.0)).xyz) * (1.0 + lpBoost); }'
          : '  vDraw = head + tip * 1.7;\n' +
            '  vPulse = pulseAt((modelMatrix * vec4(transformed, 1.0)).xyz); }'));
    const pocketDecl = navPocket
      ? '\nuniform vec4 uGroundNavPocketPx;\nuniform float uGroundNavPocketAmount;'
      : '';
    const pocketPaint = navPocket
      ? '\nvec2 navD = (gl_FragCoord.xy - uGroundNavPocketPx.xy) / max(uGroundNavPocketPx.zw, vec2(1.0));\n' +
        'float navPocket = mix(1.0, smoothstep(0.68, 1.08, length(navD)), uGroundNavPocketAmount);\n' +
        // A ribbon intersecting the lens becomes a screen-wide triangle.
        'diffuseColor.a *= smoothstep(0.10, 0.65, 1.0 / gl_FragCoord.w);\n' +
        'diffuseColor.rgb *= navPocket;'
      : '';
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vDraw;\nvarying float vPulse;' + pocketDecl)
      .replace('#include <color_fragment>',
        // Unrevealed additive geometry must not reach the later fog stage:
        // fog would add its brown colour back even when RGB was zeroed.
        'if (vDraw <= 0.0) discard;\n#include <color_fragment>\n' +
        'diffuseColor.rgb *= max(1.0, vDraw) * vPulse;\n' +
        'diffuseColor.a *= min(1.0, vDraw);' + pocketPaint);
  };
  mat.customProgramCacheKey = () => navPocket
    ? 'draw-injected-ground-ados-nav-pocket'
    : 'draw-injected-ground-ados';
}

// ---------- point cloud builder (per-point size + color, additive) ----------
function makePoints(positions, colors, sizes, opacity = 1.0, dists = null) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('psize', new THREE.Float32BufferAttribute(sizes, 1));
  geo.setAttribute('pseed', new THREE.Float32BufferAttribute(
    sizes.map(() => rand() * Math.PI * 2), 1));
  geo.setAttribute('pdist', new THREE.Float32BufferAttribute(
    dists && dists.length ? dists : sizes.map(() => 0), 1));
  drawAttr(geo, sizes.length);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      map: { value: glowTex },
      time: { value: 0 },
      uOpacity: { value: opacity },
      uProg: drawU,
      uWin: { value: new THREE.Vector2(-2, -1) },
      uClampY: { value: 1e3 },
      uPulseC: pulseC,
      uPulseT: pulseT,
      uPulseP: pulseP,
      ...welcomeUniforms,
      uGroundAdosDelta: groundAdosDelta,
      uGroundEntryLead: groundEntryLead,
      uLandingPulse: landingPulse,
      fogNear: { value: FOG_NEAR },
      fogFar: { value: FOG_FAR },
    },
    vertexShader: `
      #define MIN_PT 1.7
      attribute float psize;
      attribute float pseed;
      attribute float pdist;
      attribute float aGroundAdosW;
      varying vec3 vColor;
      varying float vShrink;
      varying float vTw;
      varying float vFogDepth;
      varying float vBlur;
      uniform float time;
      #ifdef OPENING_DUST
        // xy = settled position, signed diameter distinguishes soft flecks,
        // w = plane index + the grain's original alpha.
        attribute vec4 aFleck;
        uniform vec3 uCurrents[3];
        uniform mat4 uAirToWorld;
        uniform vec2 uAirDepth;
        uniform float uHeroAir;
        uniform float uAirRatio;
      #endif
      uniform vec3 uGroundAdosDelta;
      uniform float uGroundEntryLead;
      uniform vec4 uLandingPulse;
      #ifdef SPORE_PLUME
        ${SPORE_WAVE_GLSL}
      #else
        ${DRAW_GLSL}
      #endif
      ${PULSE_GLSL}
      void main() {
        vec3 placed = position + uGroundAdosDelta * aGroundAdosW;
        #ifdef OPENING_DUST
          bool carried = aFleck.z != 0.0 && uHeroAir > 0.15 && uCurrents[0].z > 0.0;
          if (carried) {
            vec3 current = uCurrents[int(aFleck.w)];
            vec2 uv = current.xy + aFleck.xy * current.z;
            vec4 world = uAirToWorld * vec4(uv * vec2(2.0, -2.0) + vec2(-1.0, 1.0), uAirDepth.x, 1.0);
            placed = world.xyz / world.w;
          }
        #endif
        #ifdef AIR_DRIFT
          // The hanging dust is never quite still: each mote rides two slow,
          // unequal swells, sharing a broad current with its neighbours.
          float airA = time * 0.71 + position.x * 0.32 + position.z * 0.47;
          float airB = time * 0.47 + pseed;
          vec3 driftOffset = vec3(
            0.11 * sin(airA) + 0.06 * sin(airB),
            0.06 * sin(airA * 0.83 + 1.9) + 0.035 * cos(airB * 1.21),
            0.05 * cos(airA) );
          #ifdef OPENING_DUST
            if (carried) driftOffset *= smoothstep(0.30, 0.60, uProg);
          #endif
          placed += driftOffset;
        #endif
        vColor = color;
        #ifdef SPORE_PLUME
          vColor *= aSporeFade;
        #endif
        #ifdef OPENING_DUST
          // Crossfade the motes into the descending sky without a
          // drawn stroke's bright moving tip.
          float drift = (uProg - uWin.x) / (uWin.y - uWin.x);
          vDraw = smoothstep(0.0, 0.68, drift - 0.32 * aDraw);
          if (aFleck.z != 0.0) {
            // Fade through zero as a chapter takes over the original dust.
            vDraw = carried ? smoothstep(0.15, 1.0, uHeroAir) * smoothstep(0.0, 0.36, uProg)
                            : vDraw * (1.0 - smoothstep(0.0, 0.15, uHeroAir));
          }
        #else
          vDraw = drawAt(placed);
        #endif
        vTw = 0.85 + 0.15 * sin(time * 1.4 + pseed * 7.0);
        // energy pulses travel outward along the network from the mushroom
        if (pdist > 0.01) {
          float w = sin(time * 1.25 - pdist * 0.85 + pseed * 0.3);
          vTw *= 1.0 + 0.45 * max(0.0, w) * max(0.0, w);
        }
        // a root tap answers here too: motes glint as the wave passes them
        vTw *= pulseAt((modelMatrix * vec4(placed, 1.0)).xyz);
        vec4 mv = modelViewMatrix * vec4(placed, 1.0);
        vFogDepth = -mv.z;
        // fake depth of field: outside the focal band, points grow soft and dim
        vBlur = clamp(abs(vFogDepth - 9.5) / 8.0, 0.0, 1.0);
        // A sprite smaller than a pixel cannot be drawn faithfully — it just
        // blinks on and off as it crosses the sample grid, which is what makes
        // a drifting, swaying particle field sparkle. Hold every sprite at a
        // floor size and dim it by the area it lost, so the light it carries
        // stays the same while the flicker goes away.
        float sz = psize * vTw * (300.0 / -mv.z) * (1.0 + 1.35 * vBlur);
        #ifdef GROUND_MOTES
          float gEntry = smoothstep(0.0, 3.0, uProg * ${(intro > 0 ? intro : 5.4).toFixed(3)} + uGroundEntryLead);
          float gDp = clamp((uProg - uWin.x) / (uWin.y - uWin.x), 0.0, 1.0);
          float gHead = smoothstep(0.0, 0.012, gDp - aDraw);
          float gTip = (1.0 - smoothstep(0.0, 0.03, abs(gDp - aDraw))) * smoothstep(0.0, 0.01, gDp) * (1.0 - step(0.999, gDp));
          float gLpW = uLandingPulse.w;
          float gR = length(placed.xz);
          float gAng = atan(placed.z, placed.x);
          float gWr = gR + 0.32 * sin(gAng * 3.0 + 0.7 + 0.25 * gR) + 0.20 * cos(gAng * 5.0 - 1.1 - 0.18 * gR);
          float gSoft = max(0.55, uLandingPulse.y * 0.62);
          float gWake = (1.0 - smoothstep(uLandingPulse.x - gSoft, uLandingPulse.x + gSoft, gWr)) * smoothstep(0.0, 0.60, uLandingPulse.x);
          float gFront = (gWr - uLandingPulse.x) / max(0.45, uLandingPulse.y);
          float gCrest = exp(-(gFront * gFront)) * (0.45 + 0.55 * exp(-gR * 0.16));
          float gCore = exp(-(gR * gR) / 1.85) * (1.0 - smoothstep(0.8, 4.8, uLandingPulse.x));
          float gBaseDraw = gHead * gEntry + gTip * 1.7 * mix(0.65, 1.0, gEntry);
          float gBurstDraw = gWake * (0.78 + 0.22 * gEntry + uLandingPulse.z * (0.40 * gCrest + 0.24 * gCore));
          vDraw = mix(gBaseDraw, gBurstDraw, gLpW);
          sz *= 1.0 + gLpW * uLandingPulse.z * (0.24 * gCrest + 0.20 * gCore);
          vTw *= 1.0 + gLpW * uLandingPulse.z * (0.72 * gCrest + 0.66 * gCore);
          // focus before their sprites fill the frame or hit the near plane.
          float ground = smoothstep(0.18, 1.45, vFogDepth);
          vDraw *= ground;
          sz *= ground;
        #endif
        gl_Position = projectionMatrix * mv;
        #ifdef OPENING_DUST
          // Carry a soft core through the pullback. Keep the same world
          // positions, drift, fog and lens falloff as the underlying dust.
          vec2 uv = gl_Position.xy / max(vFogDepth, 0.01) * 0.5 + 0.5;
          float portrait = smoothstep(0.9, 1.2, projectionMatrix[0][0] / projectionMatrix[1][1]);
          float edge = smoothstep(0.08, 0.42, abs(uv.x - 0.5));
          float openSky = mix(smoothstep(0.27, 0.52, uv.x),
            1.0 - (1.0 - edge) * smoothstep(0.40, 0.61, uv.y), portrait);
          float light = uHeroAir * (0.06 + 0.94 * openSky);
          float grain = pseed / 6.2831853;
          // A few of the larger grains diffuse into warm, softer flecks.
          float soft = smoothstep(0.89, 1.0, grain) * (1.0 - 0.72 * portrait);
          float core = (3.3 + 5.8 * grain * grain + 5.0 * soft) * (1.0 - 0.25 * portrait) * uAirRatio * vTw;
          sz = mix(sz, core + 0.55 * min(sz, 6.0), light);
          vColor = mix(vColor, vec3(1.0, 0.53, 0.19) * (0.46 + 0.43 * grain - 0.48 * soft), light);
          if (carried) {
            float zoom = uAirDepth.y / max(0.1, vFogDepth);
            float diameter = abs(aFleck.z) * zoom;
            float halo = aFleck.z < 0.0 ? 1.0 : 0.0;
            sz = max(2.65, diameter * (0.81 + 0.15 * halo)) * uAirRatio;
            float lightAtDepth = mix(0.72, 1.5, smoothstep(0.32, 0.94, zoom));
            vColor = vec3(1.0, 0.55, 0.21) * fract(aFleck.w) * lightAtDepth * (1.0 - 0.32 * halo);
          }
        #endif
        #ifdef AIR_MOTES
          // On the orbit into Inspire, nearby dust can cross the whole
          // frame in a few ticks. Dissolve it before it fills the lens.
          float air = smoothstep(1.75, 3.75, vFogDepth);
          vDraw *= air;
          sz *= air;
        #endif
        vShrink = 1.0;
        if (sz < MIN_PT) { vShrink = (sz * sz) / (MIN_PT * MIN_PT); sz = MIN_PT; }
        gl_PointSize = sz;
      }
    `,
    fragmentShader: `
      uniform sampler2D map;
      uniform float uOpacity;
      uniform float fogNear;
      uniform float fogFar;
      varying vec3 vColor;
      varying float vTw;
      varying float vFogDepth;
      varying float vBlur;
      varying float vShrink;
      varying float vDraw;
      void main() {
        vec4 t = texture2D(map, gl_PointCoord);
        float fogF = clamp((fogFar - vFogDepth) / (fogFar - fogNear), 0.0, 1.0);
        gl_FragColor = vec4(vColor * t.a * vTw * uOpacity * fogF * vShrink * (1.0 - 0.55 * vBlur) * vDraw, 1.0);
      }
    `,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  return new THREE.Points(geo, mat);
}

// ---------- line builder ----------
function makeLines(positions, colors, opacity = 1.0, navPocket = false) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  drawAttr(geo, positions.length / 3);
  const mat = new THREE.LineBasicMaterial({
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    transparent: true,
    opacity,
    depthWrite: false,
  });
  injectDraw(mat, navPocket);
  return new THREE.LineSegments(geo, mat);
}

// ---------- dense line builder: coverage-faded so packed lines can't flicker --
// Where a family of parallel lines (gills, stem fibres, cap mesh) turns edge-on,
// neighbours pack closer than one pixel and no amount of MSAA can resolve them —
// they beat against the pixel grid and crawl. Each vertex therefore carries
// `tang`, the offset to the SAME point on the neighbouring line, and the shader
// dims the line by how far apart the two land on screen. Below a pixel of
// spacing each line contributes proportionally less, so N lines sharing a pixel
// still sum to the brightness of one — steady instead of sparkling.
const _denseMats = [];
function makeDenseLines(positions, colors, tangents, opacity = 1.0, tangents2 = null) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('tang', new THREE.Float32BufferAttribute(tangents, 3));
  geo.setAttribute('tang2', new THREE.Float32BufferAttribute(tangents2 || tangents, 3));
  drawAttr(geo, positions.length / 3);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: opacity },
      uRes: { value: renderer.getDrawingBufferSize(new THREE.Vector2()) },
      // ?nofade=1 disables the coverage fade, for A/B measuring it
      // (parsed once, in ../flags.js — THE flag registry)
      uFadeOn: { value: NOFADE ? 0 : 1 },
      uCapSweep: { value: 0 },
      uProg: drawU,
      uWin: { value: new THREE.Vector2(-2, -1) },
      uClampY: { value: 1e3 },
      uPulseC: pulseC,
      uPulseT: pulseT,
      uPulseP: pulseP,
      ...welcomeUniforms,
      fogNear: { value: FOG_NEAR },
      fogFar: { value: FOG_FAR },
    },
    vertexShader: `
      attribute vec3 tang;
      attribute vec3 tang2;
      uniform vec2 uRes;
      uniform float uFadeOn;
      uniform float uCapSweep;
      varying vec3 vColor;
      varying float vFogDepth;
      varying float vFade;
      ${DRAW_GLSL}
      ${PULSE_GLSL}
      void main() {
        vColor = color * pulseAt((modelMatrix * vec4(position, 1.0)).xyz);
        vDraw = drawAt(position);
        // Keep the growing edge lit as the stalk meets the gills and
        // their radial sweep gives way to the much brighter rim. Never
        // light an unbuilt segment or change the finished specimen.
        if (uProg < 1.0) {
          float phase = (uProg - uWin.x) / (uWin.y - uWin.x);
          if (uClampY < 1e3) {
            // The stalk alone is clipped at the throat. As its tip
            // crosses the clip plane, leave a short afterglow behind it.
            float collar = smoothstep(0.86, 0.96, aDraw) * smoothstep(0.956, 1.0, phase);
            vDraw *= 1.0 + 0.85 * collar * (1.0 - smoothstep(1.0, 1.16, phase));
          } else if (uCapSweep > 0.0) {
            float ink = smoothstep(0.0, 0.012, phase - aDraw);
            float throat = (1.0 - smoothstep(0.07, 0.27, aDraw))
                         * (1.0 - smoothstep(0.15, 0.45, phase));
            // All 230 gill tips used to extinguish on the same frame.
            // Spread that light back along each filament as the rim opens.
            float edge = smoothstep(0.53, 0.91, aDraw) * smoothstep(0.81, 1.0, phase)
                       * (1.0 - smoothstep(1.0, 1.24, phase));
            vDraw = mix(vDraw, ink * (1.0 + 1.32 * edge), smoothstep(0.74, 0.97, phase));
            vDraw += ink * throat * 0.9;
          } else if (uCapSweep < 0.0) {
            vDraw *= mix(0.72, 1.0, smoothstep(0.0, 0.4, phase));
          }
        }
        vec4 mv  = modelViewMatrix * vec4(position, 1.0);
        vFogDepth = -mv.z;
        vec4 c0 = projectionMatrix * mv;
        vec2 s0 = c0.xy / max(abs(c0.w), 1e-4) * uRes * 0.5;
        vec4 c1 = projectionMatrix * (modelViewMatrix * vec4(position + tang, 1.0));
        vec4 c2 = projectionMatrix * (modelViewMatrix * vec4(position + tang2, 1.0));
        vec2 s1 = c1.xy / max(abs(c1.w), 1e-4) * uRes * 0.5;
        vec2 s2 = c2.xy / max(abs(c2.w), 1e-4) * uRes * 0.5;
        // the tighter of the two neighbour families is what decides coverage
        float gap = min(length(s1 - s0), length(s2 - s0));
        // saturate smoothly rather than clamping at one pixel: lines spaced
        // 1–3px still beat against the pixel grid (MSAA can't resolve a
        // quasi-periodic family there), so the fade must tail off through
        // that band — and the old clamp's kink at exactly 1px made the
        // brightness pop as sway carried a line family across it
        vFade = mix(1.0, 1.0 - exp(-gap), uFadeOn);
        gl_Position = c0;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform float fogNear;
      uniform float fogFar;
      varying vec3 vColor;
      varying float vFogDepth;
      varying float vFade;
      varying float vDraw;
      void main() {
        float fogF = clamp((fogFar - vFogDepth) / (fogFar - fogNear), 0.0, 1.0);
        gl_FragColor = vec4(vColor * uOpacity * fogF * vFade * vDraw, 1.0);
      }
    `,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  _denseMats.push(mat);
  return new THREE.LineSegments(geo, mat);
}

const tmpC = new THREE.Color();
function pushC(arr, t) { heat(t, tmpC); arr.push(tmpC.r, tmpC.g, tmpC.b); }

// ---- shared context for the extracted modules (merge step M2) ----
// Before M2 the whole organism was one closure; spores.js / intro.js /
// furniture.js closed over these very references. `ctx` hands them the same
// objects, so behaviour is unchanged. Function declarations hoist, so
// forward references (capUnderPt §4, groundY §8, breeze §10b) are safe here;
// TDZ-bound consts (groups, animators) are assigned onto ctx right after
// their declarations below. Mutable per-frame sway state lives ON ctx: the
// 'breeze' animator writes swayCos/swaySin, 'spore-drift' and shedSpores
// read them — same frame, breeze first (registration order, load-bearing).
let windOffset = 0;
const ctx = {
  rand, randRange, gauss, heat, pushC,
  makePoints, makeLines, makeDenseLines,
  drawU, drawWin,
  capUnderPt, capUnderY, groundY, breeze,
  // cap form language the spore system's braid modes are authored against:
  // the organism's OWN functions — the journey's anatomy.js mirror exists
  // for chapter geometry, but spore behaviour reads the one truth here.
  // (rimRad/rimYoff are hoisted function declarations; the TDZ-bound consts
  // LEAN_DIR/CAP_Y are assigned onto ctx right after §4 declares them.)
  rimRad, rimYoff, LEAN_DIR: 0, CAP_Y: 0,
  scene, camera, renderer, controls, steadyProject,
  tiltX, leanZ, trackers, intro, deferIntro,
  swayCos: 1, swaySin: 0,
  // assigned when they come into existence below:
  mushroom: null, stemGroup: null, groundGroup: null, swayGroup: null,
  sporePts: null, animators: null, addAnimator: null,
};

// =====================================================================
// 4. CAP — organic, asymmetric mushroom cap (form language, group, beads)
// =====================================================================
const CAP_Y = 3.15;      // nominal rim height
const CAP_R = 2.35;      // nominal rim radius
const CAP_H = 1.22;      // dome height above rim
const STEM_TOP = 3.9; // extends into the cap interior so the joint is buried, not butted

// Cap form language — one deliberate gesture, not uniform noise:
// the cap leans and droops toward the front-left, lifts at the back-right
// (exposing the gills there), the margin rolls downward like a real cap
// edge, and there is exactly one sharper fold accent. Every part of the
// cap (wires, gills, rim, occlusion shell) reads these same functions,
// so the asymmetry stays coherent.
const LEAN_DIR = 3.6; // azimuth the cap droops toward (back-left, so the front fan stays visible)
function angWrap(d) { return Math.atan2(Math.sin(d), Math.cos(d)); }
function rimRad(a) {
  const lean = Math.cos(a - LEAN_DIR);
  return CAP_R * (1 + 0.09 * lean
                    + 0.045 * Math.cos(2 * a - 1.1)
                    + 0.018 * Math.sin(3 * a + 4.1));
}
function rimYoff(a) {
  const lean = Math.cos(a - LEAN_DIR);
  const fold = Math.exp(-Math.pow(angWrap(a - 5.3) / 0.35, 2)); // one crisp fold
  return -0.16 * lean
       + 0.05 * Math.cos(2 * a + 0.7)
       - 0.13 * fold;
}
function marginDroop(u, a) { // the edge rolls down, harder on the lean side
  const m = Math.max(0, (u - 0.78) / 0.22);
  return -(0.11 + 0.05 * Math.cos(a - LEAN_DIR)) * m * m;
}
function capLump(u, a) { // faint dents and swells — alive, not crumpled
  return (0.038 * Math.sin(u * 6.3 + a * 2.1 + 1.0)
        + 0.026 * Math.sin(u * 9.7 - a * 3.3 + 2.0)) * Math.sin(Math.PI * Math.min(u, 1));
}
function capTopPt(u, a) { // u in [0,1] from apex to rim
  const uc = Math.min(u, 1);
  const r = u * rimRad(a);
  const dome = CAP_H * Math.pow(Math.cos(uc * Math.PI / 2), 1.15); // soft bell
  const y = CAP_Y + dome + rimYoff(a) * Math.pow(uc, 1.6) + marginDroop(uc, a) + capLump(u, a);
  const x = Math.cos(a) * r - 0.15 * (1 - uc * uc); // apex nudged off-center
  return new THREE.Vector3(x, y, Math.sin(a) * r);
}
function capUnderY(u, a) { // scalar underside height — capUnderPt(...).y with no Vector3
  const edge = Math.pow(Math.max(0, (u - 0.8) / 0.2), 2);
  return CAP_Y + 0.5 * Math.pow(Math.max(0, 1 - u), 1.8) + 0.03
       + rimYoff(a) * Math.pow(u, 1.6) + marginDroop(u, a)
       - 0.11 * edge // the margin has thickness
       - 0.36 * Math.exp(-Math.pow(u / 0.22, 2)); // rounded throat into the stem
}
function capUnderPt(u, a) { // gill skirt underside — shallow, so the cap keeps its flesh
  const r = Math.max(u * rimRad(a), 0.2);
  const x = Math.cos(a) * r - 0.075 * (1 - u * u);
  return new THREE.Vector3(x, capUnderY(u, a), Math.sin(a) * r);
}

// form-language consts for the extracted spore system (see the ctx note)
ctx.LEAN_DIR = LEAN_DIR;
ctx.CAP_Y = CAP_Y;
ctx.CAP_R = CAP_R;
ctx.CAP_H = CAP_H;

const mushroom = new THREE.Group();
scene.add(mushroom);
ctx.mushroom = mushroom;

// bead collector: the mushroom's surfaces are studded with light-motes so
// particles, not lines, carry the form (lines recede to connective tissue)
const mbP = [], mbC = [], mbS = [];
function beadM(x, y, z, h, s) {
  mbP.push(x, y, z);
  heat(h, tmpC);
  mbC.push(tmpC.r, tmpC.g, tmpC.b);
  mbS.push(s);
}

// =====================================================================
// 5. OCCLUSION SHELLS — opaque shells that occlude far-side wires
// =====================================================================
// Low, directional body color gives the emissive fibers something solid to
// sit on. Vertex colors keep this quiet shading independent of scene lights.
function bodyColor(a, u, stem = false) {
  const key = 0.5 + 0.5 * Math.cos(a - 2.3);
  const fill = stem ? 0.012 + 0.060 * key * key * key
    : (0.005 + 0.040 * key * key) * (0.55 + 0.45 * Math.sin(Math.PI * u));
  return [fill, fill * 0.46, fill * 0.16];
}
// The same radial key drives both the ink and the opaque tissue beneath it.
// A transparent depth-writing shell still hides the rising stalk, so unbuilt
// fragments must be discarded, rather than just faded to black.
function capGrowthKey(x, _y, z) {
  const a = Math.atan2(z, x + 0.075);
  const radial = Math.hypot(x + 0.075, z) / rimRad(a);
  const t = Math.min(1, Math.max(0, radial));
  // The underside grows out from the throat as a living lip, not a perfect
  // ring: nearby gills lead and lag a little, and the irregularity settles
  // out at both the throat and the rim so the closing ring still meets the
  // edge cleanly. Without the fingers this front reads as one straight
  // horizontal line across the top of the growing stalk, edge-on.
  const edges = Math.sin(Math.PI * t);
  const finger = 0.085 * Math.sin(3 * a + 0.8 + 0.9 * radial)
               + 0.045 * Math.sin(5 * a - 1.6 - 0.6 * radial)
               + 0.025 * Math.sin(9 * a + 2.2);
  return Math.max(0, Math.min(0.985, radial + finger * edges));
}
/* THE TOP GROWS IN FROM THE RING LIKE A TIDE, NOT A COMB (2026-10-04 —
   Hannah: once the ring is in, "the edge of the mushroom gets built out in
   a weird way that feels glitchy"). The inward key was 1 - capGrowthKey,
   and that key is CAPPED at 0.985: the whole outer band — the last 1.5% to
   the rim and the rolled margin beyond it — shared one key, so every
   stroke all the way round the edge appeared on the same frame. Seen from
   the hero camera that was a fence of short ticks hanging off the rim,
   preceded by stray dashes from the shell's first ring of triangles.
   Now the front is continuous: depth from the rim is uncapped and the
   rolled margin past the rim fills a beat AFTER the front passes it
   (rather than leading it). And the edge KNITS ROUND instead of popping:
   each azimuth starts at its own moment, over the first ~30% of the
   window, with a little irregularity — then grows inward from there, so
   the band that used to appear on one frame zips round from the back
   (CAP_START_AZ — the far side, the only part of the top this camera sees,
   and where the rim's own sweep begins) to meet at the front. Every sector still closes at the apex together (the
   key is monotonic in depth at every angle). Ink and opaque shell read
   this one key, so the body never runs ahead of its strokes. */
// Experimental cap growth choreography (clockwise rim -> left-to-right dome):
// CAP_START_AZ is the EXACT extreme screen-left edge of the cap rim under the
// desktop Mission camera — the azimuth whose projected ndcX is smallest — so
// the sweep opens on the silhouette's own leftmost point instead of inside the
// front-left. Solved numerically over rimRad(a) through the real frame
// (panX/target -1.65/-1.65 + the hero truck, camY 2.78, camZ 11.2, fov 38,
// tilt -0.14 / lean -0.03): min ndcX -0.0176 at 185.02 deg, and the minimum's
// own skirt inside the 96-segment rim (3.75 deg) costs under 0.5 px there.
// Sweeping clockwise (decreasing azimuth) it crosses the front 140 -> 50 deg,
// wraps the right edge (~23 deg), runs behind (347 -> 207 deg) and returns to
// this edge to launch the dome wave.
const CAP_START_AZ = 3.2292;
const CAP_TAU = Math.PI * 2;
// Perspective-exact screen-right unit axis in mushroom local XZ (desktop Hero)
const CAP_RIGHT_X = 0.9781;
const CAP_RIGHT_Z = 0.2083;
const CAP_SPAN_MIN = -2.69;
const CAP_SPAN_MAX = 2.19;
/** 0 at CAP_START_AZ (the extreme screen-left rim edge) .. 1 after a full clockwise 360° sweep. */
const capRound = (x, _y, z) => {
  const d = (CAP_START_AZ - Math.atan2(z, x + 0.075)) % CAP_TAU;
  return (d < 0 ? d + CAP_TAU : d) / CAP_TAU;
};
// The margin is nearly constant in radius. Sweep it with the ink, leaving room
// for the shader's 0.012 inset so the opaque margin wall never leads the rim.
const rimKey = (x, y, z) => 0.985 * capRound(x, y, z);
// Directional left-to-right dome fly-across: catches the rim's back-left
// arrival and sweeps across the cap along screen-right with multi-harmonic
// organic fingers and gentle dome-height curl. Invariant to the shell's y
// inset so the opaque dome body and bright strokes stay in exact lockstep.
function capInKey(x, _y, z) {
  const s = x * CAP_RIGHT_X + z * CAP_RIGHT_Z;
  const u = Math.max(0, Math.min(1, (s - CAP_SPAN_MIN) / (CAP_SPAN_MAX - CAP_SPAN_MIN)));
  const w = -x * CAP_RIGHT_Z + z * CAP_RIGHT_X;
  const a = Math.atan2(z, x + 0.075);
  const rNorm = Math.hypot(x + 0.075, z) / rimRad(a);
  const crown = Math.max(0, 1 - rNorm * rNorm);
  const env = u > 0 && u < 1 ? Math.pow(Math.sin(Math.PI * u), 0.65) : 0;
  // Gentle 2D phase meander so the left-to-right dome front advances as an
  // organic undulating lip rather than a straight line, bounded cleanly in [0, 0.985].
  const wWarp = w + 0.36 * Math.sin(2.15 * s + 0.65) + 0.16 * Math.cos(3.8 * w - 1.9 * s + 0.4);
  const finger = 0.058 * Math.sin(1.45 * wWarp + 2.1 * u + 0.7)
               + 0.034 * Math.sin(2.90 * wWarp - 1.7 * u - 1.2)
               + 0.020 * Math.sin(4.70 * wWarp + 3.1 * u + 2.1)
               + 0.012 * Math.cos(7.60 * wWarp - 4.4 * u - 0.5);
  const curl = 0.035 * crown;
  return Math.max(0, Math.min(0.985, 0.985 * (u + (finger + curl) * env)));
}
async function growCapBody(mesh, start, end, keyAt = capGrowthKey, maxY = null) {
  const pos = mesh.geometry.attributes.position;
  const keys = new Float32Array(pos.count);
  // The gill walls alone have 49,680 vertices. Check the frame budget while
  // computing their growth keys, keeping the mesh private until it is complete.
  for (let i = 0; i < pos.count; i++) {
    if (!(i % 1024)) await yieldBuildFrame();
    const x = pos.getX(i), z = pos.getZ(i);
    keys[i] = keyAt(x, pos.getY(i), z);
  }
  mesh.geometry.setAttribute('aBodyGrowth', new THREE.BufferAttribute(keys, 1));
  const lid = maxY !== null;
  mesh.material.onBeforeCompile = shader => {
    shader.uniforms.uBodyProgress = drawU;
    shader.uniforms.uBodyWindow = { value: new THREE.Vector2(start, end) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aBodyGrowth; varying float vBodyGrowth;${lid ? ' varying float vBodyY;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvBodyGrowth = aBodyGrowth;${lid ? ' vBodyY = position.y;' : ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uBodyProgress; uniform vec2 uBodyWindow; varying float vBodyGrowth;${lid ? ' varying float vBodyY;' : ''}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float grown = clamp((uBodyProgress - uBodyWindow.x) / (uBodyWindow.y - uBodyWindow.x), 0.0, 1.0);
        if (vBodyGrowth > grown - 0.012${lid ? ` || (uBodyProgress < 1.0 && vBodyY > ${maxY.toFixed(4)})` : ''}) discard;`);
  };
  mesh.material.customProgramCacheKey = () => lid ? 'cap-body-growth-v1-lidded' : 'cap-body-growth-v1';
  return mesh;
}
// ---- opaque shells: a shaded body beneath the luminous surface ----
{
  const mat = new THREE.MeshBasicMaterial({
    color: 0x040100, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 8,
  });
  async function shellGrid(ptFn, uMin, uMax, yOff, uSteps, aSteps) {
    const pos = [], colors = [];
    const idx = [];
    for (let i = 0; i <= uSteps; i++) {
      if (!(i % 4)) await yieldBuildFrame();
      const u = uMin + (uMax - uMin) * (i / uSteps);
      for (let j = 0; j < aSteps; j++) {
        const a = (j / aSteps) * Math.PI * 2;
        const p = ptFn(u, a);
        pos.push(p.x, p.y + yOff, p.z);
        colors.push(...bodyColor(a, u));
      }
    }
    for (let i = 0; i < uSteps; i++) {
      for (let j = 0; j < aSteps; j++) {
        const j2 = (j + 1) % aSteps;
        const a0 = i * aSteps + j, a1 = i * aSteps + j2;
        const b0 = (i + 1) * aSteps + j, b1 = (i + 1) * aSteps + j2;
        idx.push(a0, b0, a1, a1, b0, b1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const shaded = mat.clone();
    shaded.color.setHex(0xffffff);
    shaded.vertexColors = true;
    return new THREE.Mesh(geo, shaded);
  }
  // the bodies grow with the strokes they sit under (intro.js GROWTH)
  mushroom.add(await growCapBody(await shellGrid(capTopPt, 0.0, 1.0, -0.045, 30, 96), ...GROWTH.dome, capInKey));
  mushroom.add(await growCapBody(await shellGrid(capUnderPt, 0.09, 0.995, 0.03, 24, 96), ...GROWTH.gills));

  // margin wall — the visible thickness of the cap's edge
  {
    const pos = [], idx = [];
    const SEG = 96;
    for (let j = 0; j < SEG; j++) {
      const a = (j / SEG) * Math.PI * 2;
      const t = capTopPt(1.0, a);
      const u = capUnderPt(1.0, a);
      pos.push(t.x, t.y - 0.02, t.z, u.x, u.y + 0.02, u.z);
    }
    for (let j = 0; j < SEG; j++) {
      const j2 = (j + 1) % SEG;
      idx.push(j * 2, j * 2 + 1, j2 * 2, j2 * 2, j * 2 + 1, j2 * 2 + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    mushroom.add(await growCapBody(new THREE.Mesh(geo, mat), ...GROWTH.rim, rimKey));
  }
}

// ---- cap top: organic reticulated fungal mesh & flowing hyphal web ----
{
  // Local deterministic LCG for all organic cap-top variation so the shared
  // seed-1337 stream in organism/random.js stays bit-identical downstream.
  await yieldBuildFrame();
  let capSeed = 7331;
  const capRand = () => {
    capSeed = (capSeed * 1664525 + 1013904223) >>> 0;
    return capSeed / 4294967296;
  };

  // Smooth multi-frequency 2D Cartesian domain warp on the unit cap disk:
  // glides across the crown with zero polar singularity, and pins cleanly
  // to 0 at the rim boundary (r = 1) so the glowing cap silhouette stays crisp.
  const warpDisk = (ux, uz) => {
    const r2 = ux * ux + uz * uz;
    if (r2 >= 0.999) return [ux, uz];
    const pin = (1 - r2) * Math.sqrt(Math.max(0, 1 - r2 * 0.55));
    const qx = ux + 0.14 * Math.sin(uz * 3.1 + 0.7) + 0.07 * Math.cos(ux * 4.7 - uz * 2.9 + 1.4);
    const qz = uz + 0.14 * Math.cos(ux * 3.3 - 0.5) + 0.07 * Math.sin(uz * 4.9 + ux * 2.6 - 1.1);
    const dx = (0.11 * Math.sin(qz * 4.2 + qx * 2.1 + 0.4)
              + 0.055 * Math.cos(qx * 7.8 - qz * 6.3 + 2.1)) * pin;
    const dz = (0.11 * Math.cos(qx * 4.4 - qz * 1.9 - 0.9)
              + 0.055 * Math.sin(qz * 7.5 + qx * 6.1 - 1.7)) * pin;
    let wx = ux + dx, wz = uz + dz;
    const wr = Math.hypot(wx, wz);
    if (wr > 0.992) { const sc = 0.992 / wr; wx *= sc; wz *= sc; }
    return [wx, wz];
  };
  const ptAtDisk = (dx, dz, lift = 0) => {
    const r = Math.min(1, Math.hypot(dx, dz));
    const a = r > 1e-6 ? Math.atan2(dz, dx) : 0;
    const p = capTopPt(r, a);
    if (lift) p.y += lift;
    return p;
  };
  const patchField = (mx, mz) => (
    0.55 * Math.sin(mx * 5.3 + mz * 3.7 + 0.8)
    + 0.30 * Math.cos(mx * 9.1 - mz * 8.4 - 1.3)
    + 0.15 * Math.sin(mx * 15.2 + mz * 12.7 + 2.4)
  );

  // Preserve every original seed-1337 draw (27x110 grid + beads) bit-for-bit,
  // while placing the dome beads on domain-warped organic positions so they
  // never align into concentric rings or stack on the apex pole.
  const RINGS = 26, SEGS = 110;
  const beadPts = [];
  for (let i = 0; i <= RINGS; i++) {
    const row = [];
    if (!(i % 4)) await yieldBuildFrame();
    const u = i / RINGS;
    for (let j = 0; j < SEGS; j++) {
      const a = (j / SEGS) * Math.PI * 2;
      const gU = gauss(), gA = gauss(), gY = gauss();
      let bx, bz;
      if (i === RINGS) {
        const ja = a + gA * 0.014;
        bx = Math.cos(ja); bz = Math.sin(ja);
      } else {
        const ju = Math.min(0.99, Math.max(0.015, u + gU * 0.025 + (i === 0 ? capRand() * 0.09 : 0)));
        const ja = a + gA * 0.05 + (i < 3 ? capRand() * Math.PI * 2 : 0);
        [bx, bz] = warpDisk(Math.cos(ja) * ju, Math.sin(ja) * ju);
      }
      const p = ptAtDisk(bx, bz, gY * (i === RINGS ? 0.008 : 0.022));
      row.push(p);
    }
    beadPts.push(row);
  }
  for (let i = 0; i <= RINGS; i++) {
    if (!(i % 4)) await yieldBuildFrame();
    const t = i / RINGS;
    for (let j = 0; j < SEGS; j++) {
      const bright = 0.14 + 0.26 * t + rand() * 0.08;
      if (rand() < 0.3) {
        const p = beadPts[i][j];
        beadM(p.x, p.y + 0.01, p.z, bright * 1.7 + rand() * 0.15,
              0.016 + Math.pow(rand(), 2) * 0.05);
      }
      if (i <= 2) rand();
      if (i < RINGS) { rand(); rand(); }
    }
  }

  // Organic non-polar cellular reticulum across the cap dome: jittered
  // golden-angle phyllotaxis points + domain warp + exact rim-pinned anchors,
  // linked by a planar Gabriel graph so cells read as natural fungal tissue
  // (irregular pentagons/hexagons & sinuous veins) with zero radial spokes,
  // zero concentric rings, and zero crown starburst.
  const N_INT = 2150, N_RIM = 104;
  const GOLDEN = 2.399963229728653;
  const N_ALL = N_INT + N_RIM;
  const vx = new Float32Array(N_ALL);
  const vz = new Float32Array(N_ALL);
  const vr = new Float32Array(N_ALL);
  const vPos = new Array(N_ALL);
  const vT1 = new Array(N_ALL);
  const vT2 = new Array(N_ALL);
  const SPACING_H = 0.042;

  for (let k = 0; k < N_INT; k++) {
    if (!(k % 128)) await yieldBuildFrame();
    const r0 = Math.pow((k + 0.5) / N_INT, 0.53) * 0.975;
    const a0 = k * GOLDEN;
    let ux = Math.cos(a0) * r0 + (capRand() - 0.5) * 0.032;
    let uz = Math.sin(a0) * r0 + (capRand() - 0.5) * 0.032;
    const ur = Math.hypot(ux, uz);
    if (ur > 0.975) { const s = 0.975 / ur; ux *= s; uz *= s; }
    const [wx, wz] = warpDisk(ux, uz);
    const wr = Math.hypot(wx, wz);
    vx[k] = wx; vz[k] = wz; vr[k] = wr;
    const relief = (0.014 * Math.sin(wx * 9.5 + wz * 7.2) * Math.cos(wx * 6.1 - wz * 10.3)
                  + (capRand() - 0.5) * 0.016) * (1 - wr * wr);
    const p = ptAtDisk(wx, wz, relief);
    vPos[k] = p;
    const sx = wx + SPACING_H <= 0.998 ? SPACING_H : -SPACING_H;
    const sz = wz + SPACING_H <= 0.998 ? SPACING_H : -SPACING_H;
    vT1[k] = ptAtDisk(wx + sx, wz, relief).sub(p);
    vT2[k] = ptAtDisk(wx, wz + sz, relief).sub(p);
  }
  // Exact rim-pinned anchor ring so outermost cellular threads merge seamlessly
  // into the glowing circular rim without ever protruding outside it.
  for (let k = 0; k < N_RIM; k++) {
    const idx = N_INT + k;
    const a = (k / N_RIM) * Math.PI * 2 + (capRand() - 0.5) * (0.45 * Math.PI * 2 / N_RIM);
    const wx = Math.cos(a), wz = Math.sin(a);
    vx[idx] = wx; vz[idx] = wz; vr[idx] = 1.0;
    const p = capTopPt(1.0, a);
    vPos[idx] = p;
    vT1[idx] = capTopPt(1.0, a + Math.PI * 2 / N_RIM).sub(p);
    vT2[idx] = capTopPt(1.0 - SPACING_H, a).sub(p);
  }

  // Keep the original bucket scan order: every accepted edge advances
  // capRand. A padded grid makes the eight adjacent cells branch-free.
  const CELL = 0.125;
  const stride = Math.ceil(2.1 / CELL) + 2;
  const cell = v => Math.floor((v + 1.05) / CELL) + 1;
  const buckets = Array.from({ length: stride * stride }, () => []);
  for (let k = 0; k < N_ALL; k++) buckets[cell(vz[k]) * stride + cell(vx[k])].push(k);

  // Most long candidates have a witness in the midpoint's own cell.
  // Search that first, then only cells intersecting the Gabriel disk.
  function blocked(i, j, x, z, r2) {
    const cx = cell(x), cz = cell(z);
    const center = cz * stride + cx;
    if (contains(buckets[center], i, j, x, z, r2)) return true;
    const r = Math.sqrt(r2);
    const right = cell(x + r), bottom = cell(z + r);
    for (let row = cell(z - r); row <= bottom; row++) {
      for (let col = cell(x - r); col <= right; col++) {
        const index = row * stride + col;
        if (index !== center && contains(buckets[index], i, j, x, z, r2)) return true;
      }
    }
    return false;
  }
  function contains(list, i, j, x, z, r2) {
    for (let b = 0; b < list.length; b++) {
      const k = list[b];
      if (k === i || k === j) continue;
      const ex = vx[k] - x, ez = vz[k] - z;
      if (ex * ex + ez * ez < r2) return true;
    }
    return false;
  }

  const lp = [], lc = [], lt = [], lr = [];
  function connectCell(i, list) {
    const xi = vx[i], zi = vz[i];
    for (let b = 0; b < list.length; b++) {
      const j = list[b];
      if (j <= i) continue;
      const xj = vx[j], zj = vz[j];
      const dx = xj - xi, dz = zj - zi;
      const d2 = dx * dx + dz * dz;
      if (d2 > CELL * CELL || d2 < 1e-6) continue;
      const mx = 0.5 * (xi + xj), mz = 0.5 * (zi + zj);
      if (blocked(i, j, mx, mz, d2 * 0.275)) continue;
      const pf = patchField(mx, mz);
      if (capRand() > 0.87 + 0.13 * pf) continue;
      const p = vPos[i], q = vPos[j];
      const tp = vT1[i], tq = vT1[j];
      const rp = vT2[i], rq = vT2[j];
      const bi = 0.16 + 0.27 * vr[i] + 0.045 * pf + (capRand() - 0.5) * 0.06;
      const bj = 0.16 + 0.27 * vr[j] + 0.045 * pf + (capRand() - 0.5) * 0.06;
      lp.push(p.x, p.y, p.z, q.x, q.y, q.z);
      lt.push(tp.x, tp.y, tp.z, tq.x, tq.y, tq.z);
      lr.push(rp.x, rp.y, rp.z, rq.x, rq.y, rq.z);
      pushC(lc, bi); pushC(lc, bj);
    }
  }
  // Rim-to-rim edges are excluded, so only interior origins are needed.
  for (let i = 0; i < N_INT; i++) {
    if (!(i % 64)) await yieldBuildFrame();
    const center = cell(vz[i]) * stride + cell(vx[i]);
    for (let row = center - stride; row <= center + stride; row += stride) {
      for (let j = row - 1; j <= row + 1; j++) connectCell(i, buckets[j]);
    }
  }
  mushroom.add(makeDenseLines(lp, lc, lt, 0.28, lr));

  // sparse bright overlay network + node dots on the dome
  const nodes = [];
  const nodeDisk = [];
  for (let k = 0; k < 190; k++) {
    const u = Math.sqrt(rand()) * 0.99;
    const aa = rand() * Math.PI * 2;
    const p = capTopPt(u, aa);
    p.y += 0.015;
    nodes.push(p);
    nodeDisk.push([Math.cos(aa) * u, Math.sin(aa) * u]);
  }
  // Consume the exact original 190 * 2 = 380 rand() draws for the overlay web
  // so downstream seed-1337 draws stay bit-identical.
  const webRandB = [];
  for (let k = 0; k < nodes.length * 2; k++) webRandB.push(rand());

  // Cohesive planar Gabriel-filtered organic hyphal web connecting the dome
  // nodes via surface-hugging gently bowed 3-segment curves (never straight
  // chords clipping through the opaque shell or disconnected 2-NN V-shards).
  const olp = [], olc = [];
  const webEdges = [];
  const seenEdge = new Set();
  const deg = new Int16Array(nodes.length);
  const addWebEdge = (i, j) => {
    const a = i < j ? i : j, b = i < j ? j : i;
    const key = a * 256 + b;
    if (seenEdge.has(key)) return;
    seenEdge.add(key);
    webEdges.push([a, b]);
    deg[a]++; deg[b]++;
  };
  // A blocking point is at most (0.5 + sqrt(0.26)) * 0.34
  // from either endpoint. The 0.42 repair radius covers both searches.
  const nearby = nodeDisk.map(() => []);
  const byX = nodeDisk.map((_, i) => i).sort((a, b) => nodeDisk[a][0] - nodeDisk[b][0]);
  for (let a = 0; a < byX.length; a++) {
    const i = byX[a];
    for (let b = a + 1; b < byX.length; b++) {
      const j = byX[b];
      if (nodeDisk[j][0] - nodeDisk[i][0] > 0.42) break;
      if (Math.abs(nodeDisk[j][1] - nodeDisk[i][1]) > 0.42) continue;
      nearby[i].push(j);
      nearby[j].push(i);
    }
  }
  function connectOverlay(i) {
    const [xi, zi] = nodeDisk[i];
    const neighbors = nearby[i].sort((a, b) => a - b);
    for (const j of neighbors) {
      if (j <= i) continue;
      const [xj, zj] = nodeDisk[j];
      const ddx = xj - xi, ddz = zj - zi;
      const d2 = ddx * ddx + ddz * ddz;
      if (d2 > 0.34 * 0.34 || d2 < 1e-5) continue;
      const mx = 0.5 * (xi + xj), mz = 0.5 * (zi + zj);
      const rad2 = d2 * 0.26;
      let blocked = false;
      for (const k of neighbors) {
        if (k === i || k === j) continue;
        const ex = nodeDisk[k][0] - mx, ez = nodeDisk[k][1] - mz;
        if (ex * ex + ez * ez < rad2) { blocked = true; break; }
      }
      if (!blocked) addWebEdge(i, j);
    }
  }
  for (let i = 0; i < nodes.length; i++) {
    if (!(i % 32)) await yieldBuildFrame();
    connectOverlay(i);
  }
  // Ensure every node participates in the organic web (no lone orphan dots)
  for (let i = 0; i < nodes.length; i++) {
    if (deg[i] >= 2) continue;
    const [xi, zi] = nodeDisk[i];
    let bestJ = -1, bestD2 = Infinity;
    for (const j of nearby[i]) {
      const key = (i < j ? i : j) * 256 + (i < j ? j : i);
      if (seenEdge.has(key)) continue;
      const ddx = nodeDisk[j][0] - xi, ddz = nodeDisk[j][1] - zi;
      const d2 = ddx * ddx + ddz * ddz;
      if (d2 < bestD2) { bestD2 = d2; bestJ = j; }
    }
    if (bestJ >= 0 && bestD2 < 0.42 * 0.42) addWebEdge(i, bestJ);
  }
  const WEB_SUB = 3;
  for (let e = 0; e < webEdges.length; e++) {
    if (!(e % 128)) await yieldBuildFrame();
    const [ia, ib] = webEdges[e];
    const [ax, az] = nodeDisk[ia], [bx, bz] = nodeDisk[ib];
    const ex = bx - ax, ez = bz - az;
    const elen = Math.hypot(ex, ez);
    const nx = -ez / Math.max(elen, 1e-5), nz = ex / Math.max(elen, 1e-5);
    const bow = (capRand() - 0.5) * 0.22 * elen;
    const bVal = 0.31 + (e < webRandB.length ? webRandB[e] : capRand()) * 0.16;
    let prev = nodes[ia];
    for (let s = 1; s <= WEB_SUB; s++) {
      let cur;
      if (s === WEB_SUB) {
        cur = nodes[ib];
      } else {
        const t = s / WEB_SUB;
        const bend = Math.sin(Math.PI * t) * bow;
        let mx = ax + ex * t + nx * bend;
        let mz = az + ez * t + nz * bend;
        const mr = Math.hypot(mx, mz);
        if (mr > 0.992) { const sc = 0.992 / mr; mx *= sc; mz *= sc; }
        cur = ptAtDisk(mx, mz, 0.016);
      }
      olp.push(prev.x, prev.y, prev.z, cur.x, cur.y, cur.z);
      pushC(olc, bVal); pushC(olc, bVal);
      prev = cur;
    }
  }
  mushroom.add(makeLines(olp, olc, 0.3));

  const pp = [], pc = [], ps = [];
  for (const n of nodes) {
    pp.push(n.x, n.y, n.z);
    pushC(pc, 0.5 + rand() * 0.3);
    ps.push(randRange(0.03, 0.07));
  }
  for (let k = 0; k < 420; k++) {
    const u = Math.sqrt(rand());
    const aa = rand() * Math.PI * 2;
    const p = capTopPt(u, aa);
    pp.push(p.x, p.y + 0.01, p.z);
    pushC(pc, 0.3 + rand() * 0.3);
    ps.push(randRange(0.015, 0.045));
  }
  mushroom.add(makePoints(pp, pc, ps, 0.9));
}

// =====================================================================
// 6. GILLS — dense radial filaments under the cap
// =====================================================================
await yieldBuildFrame();
// ---- gills: dense radial filaments under the cap ----
{
  const lp = [], lc = [], lt = [], walls = [], wallColors = [];
  const N_GILLS = 230, SUB = 12;
  const dG = Math.PI * 2 / N_GILLS;
  function buildGill(g) {
    const a0 = (g / N_GILLS) * Math.PI * 2 + gauss() * 0.004;
    const wig = gauss() * 0.02;
    const boost = rand() < 0.08 ? 0.18 : 0;
    const attach = 0.06 + rand() * 0.09;
    const tier = g % 3;
    // Full gills alternate with shorter lamellae: the throat has breathing
    // room, while the outer fan retains its fine, closely spaced structure.
    const u0 = tier === 0 ? 0.045 + attach * 0.24
      : (tier === 1 ? 0.21 + attach * 1.55 : 0.39 + attach * 1.65);
    function sample(t) {
      const u = u0 + t * (1 - u0);
      const a = a0 + wig * Math.sin(t * Math.PI);
      const p = capUnderPt(u, a);
      const tangent = capUnderPt(u, a + dG).sub(p);
      p.y -= 0.012 + 0.044 * Math.sin(Math.PI * t);
      return { p, tangent };
    }
    const brightness = t => {
      const key = 0.78 + 0.22 * Math.cos(a0 - 2.3);
      const shoulder = THREE.MathUtils.smoothstep(t, 0, 0.14);
      const collar = 0.14 * Math.exp(-Math.pow((t - 0.16) / 0.22, 2));
      return (0.20 + 0.28 * t * t + collar + boost * 0.5)
        * key * (tier === 0 ? 1 : 0.76) * (0.52 + 0.48 * shoulder);
    };
    let last = sample(0);
    for (let s = 0; s <= SUB; s++) {
      // Keep the established RNG stream for all geometry built after gills.
      gauss();
      if (s === 0) continue;
      for (let sub = 0; sub < 3; sub++) {
        const t0 = (s - 1 + sub / 3) / SUB, t1 = (s - 1 + (sub + 1) / 3) / SUB;
        const { p, tangent: tp } = last;
        last = sample(t1);
        const { p: q, tangent: tq } = last;
        lp.push(p.x, p.y, p.z, q.x, q.y, q.z);
        lt.push(tp.x, tp.y, tp.z, tq.x, tq.y, tq.z);
        pushC(lc, brightness(t0)); pushC(lc, brightness(t1));
        // Thin opaque lamella walls give each bright edge a real recess.
        const h0 = 0.025 + 0.044 * Math.sin(Math.PI * t0);
        const h1 = 0.025 + 0.044 * Math.sin(Math.PI * t1);
        walls.push(p.x,p.y,p.z, q.x,q.y,q.z, p.x,p.y+h0,p.z,
          p.x,p.y+h0,p.z, q.x,q.y,q.z, q.x,q.y+h1,q.z);
        const c = bodyColor(a0, (t0 + t1) * 0.5);
        for (const shade of [1.35,1.35,0.18,0.18,1.35,0.18])
          wallColors.push(c[0]*shade,c[1]*shade,c[2]*shade);
      }
      if (rand() < 0.05) {
        const { p } = last;
        beadM(p.x, p.y, p.z, brightness(s / SUB), 0.011 + rand() * 0.018);
      }
    }
  }
  for (let g = 0; g < N_GILLS; g++) {
    if (!(g % 8)) await yieldBuildFrame();
    buildGill(g);
  }
  await yieldBuildFrame();
  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(walls, 3));
  wallGeo.setAttribute('color', new THREE.Float32BufferAttribute(wallColors, 3));
  mushroom.add(await growCapBody(new THREE.Mesh(wallGeo, new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  })), ...GROWTH.gills));
  mushroom.add(makeDenseLines(lp, lc, lt, 0.30));

  // Sparse, subdued points in the recessed attachment.
  const cp = [], cc = [], cs = [];
  for (let k = 0; k < 80; k++) {
    const a = rand() * Math.PI * 2;
    const u = randRange(0.06, 0.2);
    const p = capUnderPt(u, a);
    cp.push(p.x, p.y + gauss() * 0.02, p.z);
    pushC(cc, 0.48 + rand() * 0.15);
    cs.push(randRange(0.035, 0.075));
  }
  mushroom.add(makePoints(cp, cc, cs, 0.16));
}

// ---- rim: the hottest ring, following the wavy edge ----
{
  const lp = [], lc = [], lt = [];
  await yieldBuildFrame();
  const SEG = 340;
  // the rim is three stacked rings plus a doubled front arc: a line's nearest
  // neighbour is the ring above it, ~0.023 up and a hair further out
  const ringT = (du, a) => capTopPt(du + 0.012, a).add(new THREE.Vector3(0, 0.023, 0))
                             .sub(capTopPt(du, a));
  for (let ring = 0; ring < 3; ring++) {
    await yieldBuildFrame();
    const dy = [0, 0.035, -0.012][ring];
    const du = [1.005, 1.0, 1.012][ring];
    const b = [0.8, 0.52, 0.57][ring];
    let prev = null, prevT = null;
    for (let j = 0; j <= SEG; j++) {
      const a = (j / SEG) * Math.PI * 2;
      const p = capTopPt(du, a);
      p.y += dy + gauss() * 0.008;
      const tR = ringT(du, a);
      if (prev) {
        lp.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
        lt.push(prevT.x, prevT.y, prevT.z, tR.x, tR.y, tR.z);
        pushC(lc, b + gauss() * 0.05); pushC(lc, b + gauss() * 0.05);
      }
      prev = p; prevT = tR;
    }
  }
  // weighted front arc: doubled strokes thicken the rim where it faces the
  // viewer, thinning to nothing as it turns away — width follows depth
  for (let pass = 0; pass < 2; pass++) {
    await yieldBuildFrame();
    let prevF = null, prevFT = null;
    for (let j = 0; j <= SEG; j++) {
      const a = (j / SEG) * Math.PI * 2;
      const w = Math.max(0, Math.cos(a - Math.PI / 2)); // front = +z
      const p = capTopPt(1.004, a);
      p.y += (pass ? 0.012 : -0.008) + gauss() * 0.006;
      const tF = ringT(1.004, a);
      if (prevF) {
        const b = 0.55 * w * w;
        if (b > 0.04) {
          lp.push(prevF.x, prevF.y, prevF.z, p.x, p.y, p.z);
          lt.push(prevFT.x, prevFT.y, prevFT.z, tF.x, tF.y, tF.z);
          pushC(lc, b); pushC(lc, b);
        }
      }
      prevF = p; prevFT = tF;
    }
  }
  // bottom lip of the margin
  let prevB = null, prevBT = null;
  for (let j = 0; j <= SEG; j++) {
    const a = (j / SEG) * Math.PI * 2;
    const p = capUnderPt(1.0, a);
    p.y += gauss() * 0.008;
    const tB = capUnderPt(0.985, a).sub(capUnderPt(1.0, a));
    if (prevB) {
      lp.push(prevB.x, prevB.y, prevB.z, p.x, p.y, p.z);
      lt.push(prevBT.x, prevBT.y, prevBT.z, tB.x, tB.y, tB.z);
      pushC(lc, 0.6 + gauss() * 0.05); pushC(lc, 0.6 + gauss() * 0.05);
    }
    prevB = p; prevBT = tB;
  }
  // fringe ticks across the flesh band between lip and gill edge.
  // The ticks land at random azimuths, so the mean spacing lies about the
  // close pairs — two ticks that happen to fall almost together were never
  // faded and shimmered against each other as the cap swayed. Draw every
  // tick's randomness first (keeping the RNG stream identical), then sort,
  // so each tick can carry its ACTUAL nearest neighbour as the fade tangent.
  await yieldBuildFrame();
  const ticks = [];
  for (let k = 0; k < 430; k++) {
    const tick = { a: rand() * Math.PI * 2, b: 0.3 + rand() * 0.2, bead: null };
    if (rand() < 0.35) tick.bead = { h: 0.55 + rand() * 0.25, s: 0.016 + rand() * 0.028 };
    ticks.push(tick);
  }
  ticks.sort((p, q) => p.a - q.a);
  for (let k = 0; k < ticks.length; k++) {
    const { a, b, bead } = ticks[k];
    const dNext = angWrap(ticks[(k + 1) % ticks.length].a - a);
    const dPrev = angWrap(a - ticks[(k + ticks.length - 1) % ticks.length].a);
    // nearest real neighbour on either side; guard coincident angles so a
    // zero-length tangent can't drive the fade to permanent invisibility
    const dTick = (Math.abs(dNext) < Math.abs(dPrev) ? dNext : -dPrev) || 1e-3;
    const t = capTopPt(1.0, a);
    const u = capUnderPt(1.0, a);
    lp.push(t.x, t.y, t.z, u.x, u.y, u.z);
    const tT = capTopPt(1.0, a + dTick).sub(capTopPt(1.0, a));
    const tU = capUnderPt(1.0, a + dTick).sub(capUnderPt(1.0, a));
    lt.push(tT.x, tT.y, tT.z, tU.x, tU.y, tU.z);
    pushC(lc, b); pushC(lc, b * 0.9);
    if (bead) beadM(u.x, u.y, u.z, bead.h, bead.s);
  }
  mushroom.add(makeDenseLines(lp, lc, lt, 0.55));

  const pp = [], pc = [], ps = [];
  for (let k = 0; k < 110; k++) {
    const a = rand() * Math.PI * 2;
    const p = capTopPt(1.0, a);
    pp.push(p.x, p.y + gauss() * 0.02, p.z);
    pushC(pc, 0.72 + rand() * 0.18);
    ps.push(randRange(0.03, 0.08));
  }
  mushroom.add(makePoints(pp, pc, ps));
}

mushroom.add(makePoints(mbP, mbC, mbS, 0.9));

// ---- flat-top mycelial cross-cut interior ----
// Visible only while the cap is still growing open (p ~ 0.39..0.84) when viewed
// from above during early navigation. Sits on a flat horizontal cross-cut plane
// right above the gill-bed floor (never vaulting upward into a second dome) and
// fills the cut surface with wandering, branching, anastomosing mycelial hyphae.
// Every vertex and midpoint is strictly inset (uT <= 0.90, y <= capTopPt - 0.102,
// y >= capUnderY + 0.040) so zero lines ever protrude or bleed through once closed.
{
  await yieldBuildFrame();
  // Private deterministic LCG so organism/random.js's shared seed-1337 stream
  // stays bit-identical downstream.
  let intSeed = 8421;
  const intRand = () => {
    intSeed = (intSeed * 1664525 + 1013904223) >>> 0;
    return intSeed / 4294967296;
  };
  const intGauss = () => (intRand() + intRand() + intRand() + intRand() - 2) / 2;

  const topBoundsAt = (x, z) => {
    let uT = 0.5;
    let aT = 0;
    for (let it = 0; it < 3; it++) {
      const dx = x + 0.15 * (1 - uT * uT);
      aT = Math.atan2(z, dx);
      uT = Math.hypot(dx, z) / rimRad(aT);
    }
    return { uT, aT, yHi: capTopPt(Math.min(1, uT), aT).y - 0.102 };
  };
  const underBoundsAt = (x, z) => {
    let uU = 0.5;
    let aU = 0;
    for (let it = 0; it < 3; it++) {
      const dx = x + 0.075 * (1 - uU * uU);
      aU = Math.atan2(z, dx);
      uU = Math.hypot(dx, z) / rimRad(aU);
    }
    return { uU, aU, yLo: capUnderY(Math.min(1, uU), aU) + 0.095 };
  };

  // Flat cross-cut plane: gently levels out the small throat dimple so the
  // sliced top reads flat across the stipe-to-cap cut (zero inner dome bulge).
  const evalFlat = (dx, dz, microY = 0) => {
    const u = Math.hypot(dx, dz);
    if (u > 0.745) return null;
    const a = u > 1e-6 ? Math.atan2(dz, dx) : 0;
    const r = u * rimRad(a);
    const x = Math.cos(a) * r - 0.075 * (1 - u * u);
    const z = Math.sin(a) * r;
    const tb = topBoundsAt(x, z);
    const ub = underBoundsAt(x, z);
    if (tb.uT > 0.760 || ub.uU > 0.768 || tb.yHi <= ub.yLo + 0.012) return null;
    const flatLift = 0.105 * Math.exp(-Math.pow(ub.uU / 0.21, 2));
    const yRaw = ub.yLo + 0.008 + flatLift + microY;
    const y = Math.max(ub.yLo, Math.min(tb.yHi, yRaw));
    return new THREE.Vector3(x, y, z);
  };

  const keyLight = a => 0.90 + 0.10 * Math.cos(a - 2.3);
  // Organic living clump/pocket field — gives natural mycelial density variation
  const mycPatch = (ux, uz) => (
    0.50 * Math.sin(ux * 5.7 + uz * 4.3 + 0.9)
    + 0.32 * Math.cos(ux * 9.8 - uz * 8.1 - 1.4)
    + 0.18 * Math.sin(ux * 15.1 + uz * 12.6 + 2.3)
  );
  // Keep the stipe center calm & interwoven rather than a bright bullseye
  const centerCalm = u => 0.78 + 0.22 * THREE.MathUtils.smoothstep(u, 0.0, 0.24);
  const edgeFade = u => 1 - 0.55 * THREE.MathUtils.smoothstep(u, 0.56, 0.74);

  const ip = [], ic = [], it1 = [], it2 = [];
  const pushSeg = (p, q, t1p, t1q, t2p, t2q, bp, bq) => {
    if (!p || !q) return;
    const mx = 0.5 * (p.x + q.x);
    const my = 0.5 * (p.y + q.y);
    const mz = 0.5 * (p.z + q.z);
    const tb = topBoundsAt(mx, mz);
    const ub = underBoundsAt(mx, mz);
    if (tb.uT > 0.765 || ub.uU > 0.772 || my > tb.yHi || my < ub.yLo) return;
    ip.push(p.x, p.y, p.z, q.x, q.y, q.z);
    it1.push(t1p.x, t1p.y, t1p.z, t1q.x, t1q.y, t1q.z);
    it2.push(t2p.x, t2p.y, t2p.z, t2q.x, t2q.y, t2q.z);
    pushC(ic, bp);
    pushC(ic, bq);
  };
  const tangVec = (a, span) => new THREE.Vector3(-Math.sin(a) * span, 0, Math.cos(a) * span);
  const radVec = (a, span) => new THREE.Vector3(Math.cos(a) * span, 0, Math.sin(a) * span);

  // Smooth 2D organic meander field steering wandering mycelial hyphae
  const flowSteer = (ux, uz) => (
    0.58 * Math.sin(ux * 4.9 - uz * 3.8 + 0.7)
    + 0.34 * Math.cos(ux * 8.4 + uz * 7.2 - 1.3)
    + 0.18 * Math.sin(uz * 12.1 - ux * 6.5 + 2.1)
  );

  // 1. Wandering, branching organic mycelial hyphae across the flat cut surface
  {
    const growHypha = (sx, sz, dir0, maxSteps, baseB, depth, microY) => {
      let cx = sx, cz = sz, dir = dir0;
      let prev = evalFlat(cx, cz, microY);
      if (!prev) return;
      const stepLen = 0.044;
      for (let s = 1; s <= maxSteps; s++) {
        const t = s / maxSteps;
        const steer = 0.24 * flowSteer(cx, cz) + intGauss() * 0.16;
        dir += steer;
        const nx = cx + Math.cos(dir) * stepLen;
        const nz = cz + Math.sin(dir) * stepLen;
        const nu = Math.hypot(nx, nz);
        if (nu > 0.875) break;
        const cur = evalFlat(nx, nz, microY + 0.004 * Math.sin(s * 0.9));
        if (!cur) break;
        const na = Math.atan2(nz, nx);
        const taper = (1 - 0.35 * t * t) * centerCalm(nu) * edgeFade(nu);
        const patch = 0.88 + 0.16 * mycPatch(nx, nz);
        const b = baseB * taper * patch * keyLight(na);
        const tV = tangVec(dir, 0.09), rV = radVec(dir, 0.09);
        pushSeg(prev, cur, tV, tV, rV, rV, b, b * 0.97);
        // Natural dichotomous mycelial forks
        if (depth < 2 && s >= 3 && s <= maxSteps - 3 && intRand() < (depth === 0 ? 0.19 : 0.11)) {
          const sign = intRand() < 0.5 ? -1 : 1;
          const forkDir = dir + sign * (0.48 + intRand() * 0.42);
          const rem = Math.max(4, Math.floor((maxSteps - s) * (0.55 + intRand() * 0.4)));
          growHypha(nx, nz, forkDir, rem, baseB * 0.86, depth + 1, microY + (intRand() - 0.5) * 0.005);
        }
        cx = nx; cz = nz; prev = cur;
      }
    };

    // Irregular off-center seeds (weaves naturally over the stipe throat & mid-slice
    // without ever radiating from a single central bullseye point)
    const N_PRIMARY = 38;
    for (let i = 0; i < N_PRIMARY; i++) {
      if (!(i % 10)) await yieldBuildFrame();
      const seedR = i < 12
        ? Math.sqrt(intRand()) * 0.24
        : 0.14 + Math.sqrt(intRand()) * 0.52;
      const seedA = intRand() * Math.PI * 2;
      const sx = Math.cos(seedA) * seedR;
      const sz = Math.sin(seedA) * seedR;
      // Organic non-radial initial heading (tangential/oblique weave)
      const dir0 = i < 12
        ? intRand() * Math.PI * 2
        : seedA + (intRand() - 0.5) * 2.1;
      const steps = 11 + Math.floor(intRand() * 14);
      const baseB = 0.31 + intRand() * 0.13;
      const microY = (intRand() - 0.5) * 0.012;
      growHypha(sx, sz, dir0, steps, baseB, 0, microY);
    }
  }

  // 2. Anastomosing fine mycelial reticulum across the flat cross-cut surface
  // (clumpy living web with natural dark pores, zero rings, zero starburst)
  {
    await yieldBuildFrame();
    const GOLDEN = 2.399963229728653;
    const N_NODES = 235;
    const nx = new Float32Array(N_NODES);
    const nz = new Float32Array(N_NODES);
    const nu = new Float32Array(N_NODES);
    const na = new Float32Array(N_NODES);
    const nPos = new Array(N_NODES);

    for (let k = 0; k < N_NODES; k++) {
      const r0 = Math.pow((k + 0.5) / N_NODES, 0.53) * 0.855;
      const a0 = k * GOLDEN;
      const ux = Math.cos(a0) * r0 + (intRand() - 0.5) * 0.055;
      const uz = Math.sin(a0) * r0 + (intRand() - 0.5) * 0.055;
      // Domain warp removes any phyllotaxis regularity
      const pin = 1 - r0 * r0;
      let wx = ux + (0.065 * Math.sin(uz * 5.1 + 0.8) + 0.03 * Math.cos(ux * 7.9 - uz * 4.4)) * pin;
      let wz = uz + (0.065 * Math.cos(ux * 5.3 - 0.6) + 0.03 * Math.sin(uz * 7.6 + ux * 4.1)) * pin;
      let wr = Math.hypot(wx, wz);
      if (wr > 0.868) { const sc = 0.868 / wr; wx *= sc; wz *= sc; wr = 0.868; }
      nx[k] = wx; nz[k] = wz; nu[k] = wr; na[k] = Math.atan2(wz, wx);
      nPos[k] = evalFlat(wx, wz, (intRand() - 0.5) * 0.010);
    }

    const maxD2 = 0.215 * 0.215;
    for (let i = 0; i < N_NODES; i++) {
      if (!(i % 32)) await yieldBuildFrame();
      const xi = nx[i], zi = nz[i];
      for (let j = i + 1; j < N_NODES; j++) {
        const dx = nx[j] - xi, dz = nz[j] - zi;
        const d2 = dx * dx + dz * dz;
        if (d2 > maxD2 || d2 < 1e-5) continue;
        const mx = 0.5 * (xi + nx[j]), mz = 0.5 * (zi + nz[j]);
        const rad2 = d2 * 0.27;
        let blocked = false;
        for (let k = 0; k < N_NODES; k++) {
          if (k === i || k === j) continue;
          const ex = nx[k] - mx, ez = nz[k] - mz;
          if (ex * ex + ez * ez < rad2) { blocked = true; break; }
        }
        if (blocked) continue;
        const pf = mycPatch(mx, mz);
        // Keep ~58% of edges modulated by organic patch field for living gaps
        if (intRand() > 0.56 + 0.24 * pf) continue;

        // Gently bowed 2-segment mycelial thread on the flat slice
        const elen = Math.sqrt(d2);
        const bow = (intRand() - 0.5) * 0.26 * elen;
        const px = -dz / elen, pz = dx / elen;
        const midP = evalFlat(mx + px * bow, mz + pz * bow, (intRand() - 0.5) * 0.008);
        const midA = Math.atan2(mz, mx);
        const tI = tangVec(na[i], 0.095), tJ = tangVec(na[j], 0.095), tM = tangVec(midA, 0.095);
        const rI = radVec(na[i], 0.095), rJ = radVec(na[j], 0.095), rM = radVec(midA, 0.095);
        const bi = (0.25 + 0.10 * pf + intRand() * 0.06) * centerCalm(nu[i]) * edgeFade(nu[i]) * keyLight(na[i]);
        const bj = (0.25 + 0.10 * pf + intRand() * 0.06) * centerCalm(nu[j]) * edgeFade(nu[j]) * keyLight(na[j]);
        const bm = 0.5 * (bi + bj);
        if (midP) {
          pushSeg(nPos[i], midP, tI, tM, rI, rM, bi, bm);
          pushSeg(midP, nPos[j], tM, tJ, rM, rJ, bm, bj);
        } else {
          pushSeg(nPos[i], nPos[j], tI, tJ, rI, rJ, bi, bj);
        }
      }
    }
  }

  // 3. Whisper-subtle outer gill-lamella backing near the margin only (u = 0.56..0.87)
  // — grounds the mycelial cut-plane into the outer gill skirt without spokes/wheel.
  {
    const N_BACK = 72, SUB = 5;
    const dB = Math.PI * 2 / N_BACK;
    for (let g = 0; g < N_BACK; g++) {
      if (intRand() < 0.14) continue;
      const a0 = (g / N_BACK) * Math.PI * 2 + intGauss() * 0.015;
      const u0 = 0.55 + intRand() * 0.15;
      const u1 = 0.84 + intRand() * 0.04;
      const wig = intGauss() * 0.024;
      let prev = null, prevA = a0, prevB = 0;
      for (let s = 0; s <= SUB; s++) {
        const t = s / SUB;
        const u = u0 + (u1 - u0) * t;
        const a = a0 + wig * Math.sin(Math.PI * t);
        const p = evalFlat(Math.cos(a) * u, Math.sin(a) * u, -0.004);
        const env = Math.sin(Math.PI * t);
        const b = (0.14 + 0.10 * env) * keyLight(a);
        if (prev && p) {
          const sp = Math.max(0.055, u * rimRad(a) * dB);
          pushSeg(prev, p, tangVec(prevA, sp), tangVec(a, sp), radVec(prevA, 0.10), radVec(a, 0.10), prevB, b);
        }
        prev = p; prevA = a; prevB = b;
      }
    }
  }

  const capInterior = makeDenseLines(ip, ic, it1, 0.31, it2);
  capInterior.userData.capGrowth = 'out';
  drawWin(capInterior).value.set(GROWTH.gills[0] + 0.015, GROWTH.gills[1] + 0.015);
  mushroom.add(capInterior);
  ctx.capInterior = capInterior;
}

// ---- cap tilt ----
mushroom.rotation.x = tiltX; // asymmetry lives in the geometry; tilt frames the gill fan
mushroom.rotation.z = leanZ;
mushroom.position.z = -tiltX * 3.2; // compensate the tilt pivot being at the origin

// =====================================================================
// 7. STEM — fibrous tapering mesh
// =====================================================================
await yieldBuildFrame();
// ---- stem: fibrous tapering mesh ----
// The cap's throat (the hole the gills radiate from) in WORLD space, after the
// cap's tilt and lean — the stem's axis converges onto this point so the two
// always meet, whatever the framing parameters are.
const capThroat = new THREE.Vector3(-0.075, capUnderPt(0, 0).y, 0)
  .applyEuler(new THREE.Euler(tiltX, 0, leanZ))
  .add(new THREE.Vector3(0, 0, -tiltX * 3.2));

// Entry clamps to the same attachment as the refined underside, including tilt.
ctx.stemJoinY = capThroat.y;

const stemGroup = new THREE.Group();
scene.add(stemGroup);
ctx.stemGroup = stemGroup;
const macroEntry = heroSpores.mode === 'macro';
const shoot = macroEntry && deferIntro ? new THREE.Vector4(0, 0, 0, 0) : null;
// The colony uses the full buried length for its range of cap shapes.
// On the opening mushroom the shoulder ends just inside the first gills.
const shoulderStart = capThroat.y - .34;
const shoulderHeight = y => {
  const d = Math.max(0, y - shoulderStart);
  return d ? shoulderStart + d / (1 + 1.52 * d) : y;
};
ctx.stemTopY = shoot ? shoulderHeight(STEM_TOP) : STEM_TOP;
if (!shoot) ctx.stemShoulderY = capThroat.y + .14;

// The stipe's ink front. Height carries the climbing wave; azimuthal fingers
// — the same hyphal wander the ground and the cap already use — keep the
// crest from ever reading as a guillotine. Strands and opaque body read this
// one key, so the body can never run ahead of its strokes.
function stemKey(x, y, z) {
  const th = Math.atan2(z, x);
  const finger = 0.50 * Math.sin(3 * th + 0.9)
               + 0.30 * Math.sin(5 * th + 2.1 + 0.9 * Math.hypot(x, z))
               + 0.20 * Math.sin(11 * th + 4.0);
  return Math.max(0, Math.min(0.985, y / capThroat.y + 0.035 * finger));
}
ctx.stemKey = stemKey;
{
  function stemAxis(y, out = new THREE.Vector2()) { // organic curve low down, converging on the cap throat
    const w = Math.pow(Math.min(y / capThroat.y, 1), 2);
    return out.set(
      (0.1 * Math.sin(y * 0.85 + 0.6) - 0.01 * y) * (1 - w) + capThroat.x * w,
      (0.045 * Math.sin(y * 0.7 + 1.7)) * (1 - w) + capThroat.z * w
    );
  }
  function stemR(y) {
    const t = y / STEM_TOP;
    return 0.27 - 0.07 * t + 0.42 * Math.exp(-y / 0.26)
         + 0.12 * Math.pow(THREE.MathUtils.smoothstep(y, capThroat.y - 0.45, capThroat.y + 0.22), 2); // soft shoulder into the cap
  }
  // opaque core: a tube tracking the curved axis, so the silhouette bends with it
  {
    const pos = [], idx = [], colors = [];
    const R = 60, S = 64;
    for (let i = 0; i <= R; i++) {
      const y = (i / R) * (STEM_TOP - 0.02);
      const ax = stemAxis(y);
      const r = Math.max(stemR(y) * 0.985, 0.02);
      for (let j = 0; j < S; j++) {
        const a = (j / S) * Math.PI * 2;
        pos.push(ax.x + Math.cos(a) * r, y, ax.y + Math.sin(a) * r);
        const c = bodyColor(a, y / STEM_TOP, true);
        const grain = 0.86 + 0.14 * Math.sin(a * 34 + y * 0.8);
        const neck = 1 - 0.22 * THREE.MathUtils.smoothstep(y, 3.30, 3.85);
        colors.push(c[0]*grain*neck, c[1]*grain*neck, c[2]*grain*neck);
      }
    }
    for (let i = 0; i < R; i++) {
      for (let j = 0; j < S; j++) {
        const j2 = (j + 1) % S;
        idx.push(i * S + j, (i + 1) * S + j, i * S + j2,
                 i * S + j2, (i + 1) * S + j, (i + 1) * S + j2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    stemGroup.add(await growCapBody(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors: true, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 8,
    })), ...GROWTH.stem, stemKey, shoot ? null : capThroat.y));
  }
  const lp = [], lc = [], lt = [], pp = [], pc = [], ps = [];
  const RINGS = 46, SEGS = 34;
  const grid = [], tGrid = [];
  for (let i = 0; i <= RINGS; i++) {
    if (!(i % 8)) await yieldBuildFrame();
    const y = (i / RINGS) * STEM_TOP;
    const ax = stemAxis(y);
    const r = stemR(y);
    const row = [], tRow = [];
    const dS = Math.PI * 2 / SEGS; // azimuth to the neighbouring mesh line
    for (let j = 0; j < SEGS; j++) {
      const a = (j / SEGS) * Math.PI * 2 + 0.025 * Math.sin(y * 1.5 + j) + gauss() * 0.006;
      const jr = r * (1.012 + gauss() * 0.016);
      row.push(new THREE.Vector3(ax.x + Math.cos(a) * jr, y + gauss() * 0.003, ax.y + Math.sin(a) * jr));
      tRow.push(new THREE.Vector3((Math.cos(a + dS) - Math.cos(a)) * jr, 0,
                                  (Math.sin(a + dS) - Math.sin(a)) * jr));
    }
    grid.push(row);
    tGrid.push(tRow);
  }
  for (let i = 0; i <= RINGS; i++) {
    if (!(i % 8)) await yieldBuildFrame();
    const yT = i / RINGS;
    for (let j = 0; j < SEGS; j++) {
      const p = grid[i][j], tp = tGrid[i][j];
      const base = 0.22 + 0.15 * Math.abs(Math.sin((j / SEGS) * Math.PI * 2 - 0.3)) + rand() * 0.07;
      const b = base + (yT > 0.85 ? 0.15 : 0) + (yT < 0.12 ? 0.08 : 0);
      if (rand() < 0.5) {
        const q = grid[i][(j + 1) % SEGS], tq = tGrid[i][(j + 1) % SEGS];
        lp.push(p.x, p.y, p.z, q.x, q.y, q.z);
        lt.push(tp.x, tp.y, tp.z, tq.x, tq.y, tq.z);
        pushC(lc, b * 0.08); pushC(lc, b * 0.08);
      }
      if (i < RINGS && rand() < 0.9) {
        const q = grid[i + 1][j], tq = tGrid[i + 1][j];
        lp.push(p.x, p.y, p.z, q.x, q.y, q.z);
        lt.push(tp.x, tp.y, tp.z, tq.x, tq.y, tq.z);
        pushC(lc, b); pushC(lc, b);
      }
      if (rand() < 0.22) {
        pp.push(p.x, p.y, p.z);
        pushC(pc, 0.5 + rand() * 0.3);
        ps.push(randRange(0.015, 0.055));
      }
    }
  }
  // long vertical fiber strands — the stem's striated texture. They get
  // their own buffer so the entry can draw them as a FIRST wave, with the
  // wavier lattice mesh above following as a second wave.
  const flp = [], flc = [], flt = [];
  const dF = Math.PI * 2 / 48; // azimuth to the neighbouring fibre
  for (let f = 0; f < 48; f++) {
    if (!(f % 8)) await yieldBuildFrame();
    const a0 = (f / 48) * Math.PI * 2 + gauss() * 0.1;
    const b = 0.26 + rand() * 0.18;
    let prev = null, prevT = null;
    for (let i = 0; i <= 40; i++) {
      const y = (i / 40) * STEM_TOP;
      const ax = stemAxis(y);
      const a = a0 + 0.11 * Math.sin(y * 1.7 + f);
      const r = stemR(y) * (1 + gauss() * 0.009) * 1.018;
      const p = new THREE.Vector3(ax.x + Math.cos(a) * r, y, ax.y + Math.sin(a) * r);
      const tf = new THREE.Vector3(Math.cos(a + dF) * r - Math.cos(a) * r, 0,
                                   Math.sin(a + dF) * r - Math.sin(a) * r);
      if (prev) {
        flp.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
        flt.push(prevT.x, prevT.y, prevT.z, tf.x, tf.y, tf.z);
        const shade = 0.74 + 0.26 * Math.cos(a - 2.3);
        pushC(flc, (b + gauss() * 0.012) * shade); pushC(flc, (b + gauss() * 0.012) * shade);
        if (f % 5 === 0) { // every fifth fiber is a heavier structural strand
          flp.push(prev.x + 0.009, prev.y, prev.z, p.x + 0.009, p.y, p.z);
          flt.push(prevT.x, prevT.y, prevT.z, tf.x, tf.y, tf.z);
          pushC(flc, b * 0.8); pushC(flc, b * 0.8);
        }
        if (rand() < 0.09) {
          pp.push(p.x, p.y, p.z);
          pushC(pc, b + 0.18);
          ps.push(randRange(0.012, 0.035));
        }
      }
      prev = p; prevT = tf;
    }
  }
  const fibres = makeDenseLines(flp, flc, flt, 0.27);
  stemGroup.add(fibres);                                // wave 1: vertical strands
  stemGroup.add(makeDenseLines(lp, lc, lt, 0.075));    // wave 2: lattice mesh
  stemGroup.add(makePoints(pp, pc, ps, 0.24));

  // Keep the mature buffers intact. The Purpose clones and aerial colony
  // share this geometry but do not inherit the hero's compile hooks.
  if (shoot) for (const layer of stemGroup.children) {
    const pos = layer.geometry.attributes.position;
    const axis = new Float32Array(pos.count * 4);
    const centre = new THREE.Vector2();
    for (let i = 0; i < pos.count; i++) {
      if (!(i % 1024)) await yieldBuildFrame();
      const y = pos.getY(i);
      const h = shoulderHeight(y);
      stemAxis(y, centre).toArray(axis, 4 * i);
      axis[4 * i + 2] = h;
      // Preserve the irregularity of each fibre while turning the upper
      // rings out toward the gills, with no bulge under the attachment.
      const flare = Math.max(0, (h - shoulderStart) / (ctx.stemTopY - shoulderStart));
      axis[4 * i + 3] = y > shoulderStart ? (stemR(h) + .043 * flare * flare) / stemR(y) : 1;
    }
    layer.geometry.setAttribute('aStemAxis', new THREE.BufferAttribute(axis, 4));
    const mat = layer.material;
    mat.customProgramCacheKey = () => 'hero-shoot-' + (layer === fibres ? 'fibres' : layer.type);
    mat.onBeforeCompile = shader => {
      shader.uniforms.uShoot = { value: shoot };
      if (!layer.isMesh) shader.uniforms.uLandingPulse = landingPulse;
      const grow = 'mat2 section; float light; vec3 shootPos = shootPoint(position, section, light);'
        + (layer.isMesh ? '' : '\n{ float lpSy = max(0.0, shootPos.y); float lpSf = (lpSy - uLandingPulse.x * 0.72) / max(0.55, 0.78 + 0.16 * uLandingPulse.x); float lpSw = exp(-(lpSf * lpSf)) * (1.0 - smoothstep(1.6, 3.0, lpSy)); float lpSb = exp(-lpSy * 1.40) * (1.0 - smoothstep(0.9, 4.4, uLandingPulse.x)); light *= 1.0 + uLandingPulse.w * uLandingPulse.z * (0.60 * lpSb + 0.54 * lpSw); }');
      let src = shader.vertexShader;
      if (layer.isMesh) {
        src = src.replace('#include <begin_vertex>', grow + '\nvec3 transformed = shootPos;');
      } else if (layer.isPoints) {
        src = src.replace('vec3 placed = position', grow + '\nvec3 placed = shootPos')
          .replace('vDraw = drawAt(placed);', 'vDraw = drawAt(placed) * light;');
      } else {
        // Transform the two neighbour offsets too: their projected gap
        // controls line brightness where the fibres crowd together.
        // Only the leading strands replace the old horizontal reveal.
        // Leave the buried joint dark until the cap covers it.
        const reveal = layer === fibres
          ? `// Test the *unfolding* tip. Its adult vertices can be well
             // above the first gills while the tip is still rounded.
             float lid = 1.0 - smoothstep(uClampY - 0.2 * uShoot.w,
               uClampY + 0.04 * (1.0 - uShoot.w), shootPos.y);
             vDraw = mix(light * lid, drawAt(shootPos), smoothstep(0.40, 1.0, uShoot.w));`
          : 'vDraw = light * drawAt(shootPos);';
        src = src.replaceAll('vec4(position, 1.0)', 'vec4(shootPos, 1.0)')
          .replace('void main() {', 'void main() {\n' + grow)
          .replace('vDraw = drawAt(position);', reveal)
          .replace('position + tang,', 'shootPos + vec3(section * tang.xz, tang.y).xzy,')
          .replace('position + tang2,', 'shootPos + vec3(section * tang2.xz, tang2.y).xzy,');
      }
      shader.vertexShader = (!layer.isMesh && !layer.isPoints ? 'uniform vec4 uLandingPulse;\n' : '') + SHOOT_GLSL + src;
    };
  }
}

// =====================================================================
// 8. GROUND NETWORK — mycelium web, moss, roots, ribbons
// =====================================================================
await yieldBuildFrame();
function groundY(x, z) {
  return 0.02 * Math.sin(x * 1.3 + 2) + 0.03 * Math.sin(z * 0.9 + 5) + 0.02 * Math.sin((x + z) * 0.7)
       + 0.05 * Math.sin(x * 0.4 + z * 0.5 + 1);
}

// all ground-network geometry (web/moss lines, hub/dust points, root
// arteries, floor ribbons, floor beads) lives under one group so it can be
// targeted as a unit — for highlight collection now, and later for things
// like a scroll-driven camera dive past/through the network.
const groundGroup = new THREE.Group();
let rootStrands;
scene.add(groundGroup);
ctx.groundGroup = groundGroup;

{
  function nearFade(z) {
    const t = Math.min(1, Math.max(0, (z - 3.8) / 3.8));
    return 1 - 0.62 * t * t;
  }
  function quietMul(x, z) {
    if (!quiet) return 1;
    const dx = (x - quiet.x) / quiet.rx;
    const dz = (z - quiet.z) / quiet.rz;
    return 1 - quiet.strength * Math.exp(-(dx * dx + dz * dz));
  }
  // the web radiates from the mushroom: bright at the source, dimming outward
  function radFall(x, z) {
    const d = Math.hypot(x, z);
    // radiant near the organism, but calmed directly beneath the stem so the
    // cap stays the focal point
    return (0.42 + 0.58 * Math.exp(-d / 7.5)) * (1 - 0.22 * Math.exp(-(d * d) / 3.24));
  }
  // beads: light-motes strung along every strand — particles carry the floor
  const gbP = [], gbC = [], gbS = [], gbD = [];
  function beadG(x, y, z, h, s) {
    gbP.push(x, y, z);
    heat(h, tmpC);
    gbC.push(tmpC.r, tmpC.g, tmpC.b);
    gbS.push(s);
    gbD.push(Math.hypot(x, z)); // radial distance drives the outward pulse
  }
  // density patches — clumps of life with sparse gaps between.
  // Half are seeded inside the camera's visible wedge so the foreground
  // always has texture; the rest scatter wide.
  const patches = [];
  for (let k = 0; k < 5; k++) {
    patches.push({
      x: randRange(-6, 6),
      z: randRange(1.5, 7),
      r: randRange(1.6, 3.0),
      gain: randRange(0.5, 0.9),
    });
  }
  for (let k = 0; k < 5; k++) {
    const ang = rand() * Math.PI * 2;
    const dist = Math.pow(rand(), 0.7) * 10 + 2;
    patches.push({
      x: Math.cos(ang) * dist * 1.25,
      z: Math.sin(ang) * dist * 0.7 + 2.0,
      r: randRange(1.6, 3.2),
      gain: randRange(0.5, 1.0),
    });
  }
  patches.push({ x: 0, z: 0.5, r: 2.4, gain: 0.5 });  // life around the stem
  patches.push({ x: -1.2, z: 4.6, r: 2.6, gain: 0.65 }); // guaranteed mid-foreground
  patches.push({ x: -5.5, z: 4.0, r: 2.8, gain: 0.6 });  // and to the left, under hero text
  function density(x, z) {
    let d = 0.25;
    for (const p of patches) {
      const dx = x - p.x, dz = z - p.z;
      d += p.gain * Math.exp(-(dx * dx + dz * dz) / (p.r * p.r));
    }
    return Math.min(d, 1.15);
  }

  const hubs = [];
  for (let k = 0; k < 1500; k++) {
    const ang = rand() * Math.PI * 2;
    const dist = Math.pow(rand(), 0.62) * 13.5 + 0.4;
    const x = Math.cos(ang) * dist * 1.25;
    const z = Math.sin(ang) * dist * 0.75 + 2.2;
    if (z < -5.5 || z > 8.2) continue;
    const den = density(x, z);
    if (rand() > den) continue; // clumpy acceptance
    const falloff = Math.max(0, 1 - dist / 15);
    const h = Math.pow(rand(), 1.6) * (0.55 + 0.45 * falloff);
    hubs.push({
      p: new THREE.Vector3(x, groundY(x, z), z),
      h: (0.22 + h * 0.78) * (0.45 + 0.55 * den) * nearFade(z) * quietMul(x, z) * radFall(x, z) * 0.85,
    });
    if ((k & 63) === 63) await yieldBuildFrame();
  }
  // stars live near the organism, where the network is most alive
  const central = [];
  hubs.forEach((hub, i) => { if (Math.hypot(hub.p.x, hub.p.z) < 9) central.push(i); });
  const starIdx = [];
  for (let k = 0; k < 14 && central.length; k++) {
    const i = central[Math.floor(rand() * central.length)];
    hubs[i].h = (0.95 + rand() * 0.05) * nearFade(hubs[i].p.z) * quietMul(hubs[i].p.x, hubs[i].p.z);
    hubs[i].star = true;
    starIdx.push(i);
  }
  // COMPOSITIONAL COUNTERWEIGHT, part 1 of 2 (2026-08-17, Hannah's Inspire
  // balance pass): the star the deterministic stream drops at world
  // (4.29, 0.40) projects to the very bottom-left of the Inspire rest frame
  // (screen 0.24, 0.95 at 1440x900) and is the single strongest thing on the
  // floor there — the frame's weight tips into that corner. It steps back
  // ~15%: a positional dim, applied BEFORE the radial lines / beads / pools
  // are drawn from hub.h, so everything the node feeds steps back with it.
  // Gaussian support radius 1.1 u — the nearest other star is 2.4 u away
  // (factor 0.998 there), so this touches one node and its skirt only.
  // Consumes no RNG draws; every other hub is bit-identical.
  for (const hub of hubs) {
    const dxb = hub.p.x - 4.29, dzb = hub.p.z - 0.40;
    hub.h *= 1 - 0.15 * Math.exp(-(dxb * dxb + dzb * dzb) / (1.1 * 1.1));
  }

  const lp = [], lc = [];
  function wigglyLine(a, b, ha, hb, segs = 11, amp = 0.09) {
    const dir = b.clone().sub(a);
    const perp = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
    let prev = null;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const p = a.clone().lerp(b, t);
      const off = Math.sin(t * Math.PI * randRange(1, 2.4)) * amp * gauss();
      p.add(perp.clone().multiplyScalar(off));
      p.y = groundY(p.x, p.z) + Math.abs(gauss()) * 0.015;
      if (prev) {
        lp.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
        const b0 = ha + (hb - ha) * ((s - 1) / segs);
        const b1 = ha + (hb - ha) * t;
        pushC(lc, b0 * 0.85); pushC(lc, b1 * 0.85);
        if (rand() < 0.5) {
          beadG(p.x, p.y + 0.01, p.z, b1 * 1.9, 0.016 + Math.pow(rand(), 2) * 0.055);
        }
      }
      prev = p;
    }
  }

  const nearestHubs = createHubNeighbors(hubs, 2.3);
  for (let hubIndex = 0; hubIndex < hubs.length; hubIndex++) {
    if (!(hubIndex % 16)) await yieldBuildFrame();
    const hub = hubs[hubIndex];
    for (const j of nearestHubs(hubIndex)) wigglyLine(hub.p, hubs[j].p, hub.h, hubs[j].h);
  }
  for (const i of starIdx) {
    const hub = hubs[i];
    for (let k = 0; k < 10; k++) {
      const a = rand() * Math.PI * 2;
      const end = hub.p.clone().add(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(randRange(0.4, 1.4)));
      end.y = groundY(end.x, end.z);
      wigglyLine(hub.p, end, hub.h * 0.9, hub.h * 0.35, 6, 0.08);
    }
  }
  // fine rootlets wandering off hubs
  for (let hubIndex = 0; hubIndex < hubs.length; hubIndex++) {
    const hub = hubs[hubIndex];
    if (rand() > 0.8) continue;
    let p = hub.p.clone();
    let dir = new THREE.Vector2(gauss(), gauss()).normalize();
    let h = hub.h * 0.75;
    const steps = 6 + Math.floor(rand() * 9);
    for (let s = 0; s < steps; s++) {
      dir.rotateAround(new THREE.Vector2(), gauss() * 0.7);
      const q = p.clone().add(new THREE.Vector3(dir.x, 0, dir.y).multiplyScalar(randRange(0.12, 0.4)));
      q.y = groundY(q.x, q.z);
      lp.push(p.x, p.y, p.z, q.x, q.y, q.z);
      pushC(lc, h); pushC(lc, h * 0.8);
      if (rand() < 0.45) beadG(q.x, q.y + 0.01, q.z, h * 1.8, 0.014 + Math.pow(rand(), 2) * 0.05);
      p = q; h *= 0.82;
    }
    if ((hubIndex & 31) === 31) await yieldBuildFrame();
  }
  groundGroup.add(makeLines(lp, lc, 0.36, true));

  // "moss": very short fine segments carpeting the dense patches
  const mlp = [], mlc = [];
  for (const patch of patches) {
    const count = Math.floor(150 * patch.gain);
    for (let k = 0; k < count; k++) {
      const x = patch.x + gauss() * patch.r * 0.8;
      const z = patch.z + gauss() * patch.r * 0.8;
      if (z < -5.5 || z > 8.2) continue;
      const y = groundY(x, z) + 0.005;
      const a = rand() * Math.PI * 2;
      const len = randRange(0.04, 0.16);
      const b = (0.13 + rand() * 0.19) * density(x, z) * nearFade(z) * quietMul(x, z) * radFall(x, z);
      mlp.push(x, y, z, x + Math.cos(a) * len, y + Math.abs(gauss()) * 0.02, z + Math.sin(a) * len);
      pushC(mlc, b); pushC(mlc, b * 0.7);
    }
    await yieldBuildFrame();
  }
  groundGroup.add(makeLines(mlp, mlc, 0.35, true));

  // hub node points
  const pp = [], pc = [], ps = [];
  for (const hub of hubs) {
    pp.push(hub.p.x, hub.p.y + 0.01, hub.p.z);
    pushC(pc, hub.h);
    ps.push(hub.star ? randRange(0.15, 0.22) : randRange(0.05, 0.15) * (0.5 + hub.h));
  }
  // faint scatter dust + micro-specks in the moss patches
  for (let k = 0; k < 1100; k++) {
    const ang = rand() * Math.PI * 2;
    const dist = Math.pow(rand(), 0.6) * 14;
    const x = Math.cos(ang) * dist * 1.25;
    const z = Math.sin(ang) * dist * 0.75 + 2.0;
    if (z < -5.5 || z > 8.2) continue;
    pp.push(x, groundY(x, z) + 0.01, z);
    pushC(pc, (0.25 + Math.pow(rand(), 2) * 0.5) * (0.4 + 0.6 * density(x, z)) * nearFade(z) * quietMul(x, z) * radFall(x, z));
    ps.push(randRange(0.02, 0.055));
    if ((k & 63) === 63) await yieldBuildFrame();
  }
  for (const patch of patches) {
    for (let k = 0; k < 120; k++) {
      const x = patch.x + gauss() * patch.r * 0.7;
      const z = patch.z + gauss() * patch.r * 0.7;
      if (z < -5.5 || z > 8.2) continue;
      pp.push(x, groundY(x, z) + 0.012, z);
      pushC(pc, (0.3 + rand() * 0.4) * nearFade(z) * quietMul(x, z));
      ps.push(randRange(0.012, 0.035));
    }
    await yieldBuildFrame();
  }
  groundGroup.add(makePoints(pp, pc, ps, 0.95));

  // soft diffuse light pools
  const gp = [], gc = [], gs = [];
  for (let k = 0; k < 26; k++) {
    const hub = hubs[Math.floor(rand() * hubs.length)];
    gp.push(hub.p.x, hub.p.y + 0.05, hub.p.z);
    pushC(gc, (0.12 + rand() * 0.1) * quietMul(hub.p.x, hub.p.z) * radFall(hub.p.x, hub.p.z));
    gs.push(randRange(0.6, 1.4));
  }
  gp.push(0, 0.1, 0.3); pushC(gc, 0.08); gs.push(1.6);
  gp.push(0.6, 0.08, 1.2); pushC(gc, 0.07); gs.push(1.2);
  groundGroup.add(makePoints(gp, gc, gs, 0.5));

  // roots: bright strands from stem base out into the network
  const rlp = [], rlc = [];
  for (let k = 0; k < 14; k++) {
    const a = rand() * Math.PI * 2;
    let p = new THREE.Vector3(Math.cos(a) * 0.32, 0.10 + rand() * 0.14, Math.sin(a) * 0.32);
    let dir = new THREE.Vector2(Math.cos(a), Math.sin(a));
    let h = 0.56 + rand() * 0.15;
    const steps = 9 + Math.floor(rand() * 5);
    for (let s = 0; s < steps; s++) {
      dir.rotateAround(new THREE.Vector2(), gauss() * 0.35);
      const len = randRange(0.2, 0.45);
      const q = p.clone().add(new THREE.Vector3(dir.x, 0, dir.y).multiplyScalar(len));
      q.y = Math.max(groundY(q.x, q.z), p.y - randRange(0.04, 0.1));
      rlp.push(p.x, p.y, p.z, q.x, q.y, q.z);
      pushC(rlc, h * 0.85); pushC(rlc, h * 0.8);
      if (rand() < 0.55) beadG(q.x, q.y + 0.008, q.z, h * 1.5, 0.016 + Math.pow(rand(), 2) * 0.05);
      p = q; h *= 0.93;
      if (rand() < 0.25) {
        let bd = dir.clone().rotateAround(new THREE.Vector2(), gauss() * 1.1);
        let bp = p.clone(); let bh = h * 0.8;
        for (let t = 0; t < 4; t++) {
          const bq = bp.clone().add(new THREE.Vector3(bd.x, 0, bd.y).multiplyScalar(randRange(0.15, 0.35)));
          bq.y = Math.max(groundY(bq.x, bq.z), bp.y - 0.06);
          rlp.push(bp.x, bp.y, bp.z, bq.x, bq.y, bq.z);
          pushC(rlc, bh); pushC(rlc, bh * 0.85);
          bp = bq; bh *= 0.8;
          bd.rotateAround(new THREE.Vector2(), gauss() * 0.5);
        }
      }
    }
  }
  rootStrands = makeLines(rlp, rlc, 0.42, true);
  rootStrands.name = 'stem-root-strands';
  groundGroup.add(rootStrands);

  await yieldBuildFrame();

  // ---- thick tapered strands: WebGL lines can't vary width, so weight
  // comes from real geometry — flat ribbons on the ground that taper from
  // artery to capillary, giving the web a coarse structural layer.
  {
    const rpos = [], rcol = [], ridx = [];
    function ribbon(path, w0, w1, h0, h1) {
      const base = rpos.length / 3;
      for (let i = 0; i < path.length; i++) {
        const t = i / (path.length - 1);
        const q = path[Math.min(i + 1, path.length - 1)];
        const pr = path[Math.max(i - 1, 0)];
        const dx = q.x - pr.x, dz = q.z - pr.z;
        const len = Math.hypot(dx, dz) || 1;
        const px = -dz / len, pz = dx / len;
        const p = path[i];
        const nf = nearFade(p.z);
        // ribbons thin out near the camera so they never project as wide bars
        const w = ((w0 + (w1 - w0) * t) / 2) * (0.3 + 0.7 * nf);
        const y = groundY(p.x, p.z) + 0.012;
        rpos.push(p.x + px * w, y, p.z + pz * w, p.x - px * w, y, p.z - pz * w);
        // attenuate per vertex, so a strand wandering near the camera or into
        // the quiet zone dims along its actual course
        const hv = (h0 + (h1 - h0) * t) * Math.pow(nf, 1.6) * quietMul(p.x, p.z);
        heat(hv, tmpC);
        rcol.push(tmpC.r, tmpC.g, tmpC.b, tmpC.r, tmpC.g, tmpC.b);
        if (rand() < 0.6) beadG(p.x, y + 0.012, p.z, hv * 2.0, 0.018 + Math.pow(rand(), 2) * 0.055);
      }
      for (let i = 0; i < path.length - 1; i++) {
        const a0 = base + i * 2;
        ridx.push(a0, a0 + 1, a0 + 2, a0 + 2, a0 + 1, a0 + 3);
      }
    }
    function walkPath(x, z, ang, steps, step0, zMax = 8) {
      const path = [{ x, z }];
      let a = ang;
      for (let s = 0; s < steps; s++) {
        a += gauss() * 0.45;
        const len = step0 * randRange(0.75, 1.25);
        x += Math.cos(a) * len; z += Math.sin(a) * len;
        if (z > zMax) { a = -a; z = zMax; } // stay out of the extreme foreground
        path.push({ x, z });
      }
      return path;
    }
    // root arteries: shortish trunks that always fork into thinner branches —
    // never one long cable running to the frame edge
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2 + gauss() * 0.3;
      const sx = Math.cos(a) * 0.42, sz = Math.sin(a) * 0.42;
      const path = walkPath(sx, sz, a, 4 + Math.floor(rand() * 3), 0.45, 3.8);
      const hb = 0.31 + rand() * 0.09;
      ribbon(path, randRange(0.06, 0.085), 0.02, hb, hb * 0.55);
      const end = path[path.length - 1];
      const nBranch = 2 + (rand() < 0.4 ? 1 : 0);
      for (let b = 0; b < nBranch; b++) {
        const bp = walkPath(end.x, end.z, a + gauss() * 0.9, 4 + Math.floor(rand() * 3), 0.4, 4.2);
        ribbon(bp, 0.035, 0.007, hb * 0.6, hb * 0.25);
      }
      if (rand() < 0.6) { // plus a midpoint fork
        const m = path[Math.floor(path.length / 2)];
        const bp = walkPath(m.x, m.z, a + gauss() * 1.2, 4, 0.35, 4.2);
        ribbon(bp, 0.04, 0.007, hb * 0.65, hb * 0.28);
      }
    }
    // floor highways: long coarse strands the fine net hangs off
    for (let k = 0; k < 5; k++) {
      const a0 = rand() * Math.PI * 2;
      const d0 = randRange(2, 6);
      const x = Math.cos(a0) * d0 * 1.2, z = Math.sin(a0) * d0 * 0.7 + 2;
      const path = walkPath(x, z, rand() * Math.PI * 2, 12 + Math.floor(rand() * 5), 0.7, 5.0);
      const hb = 0.33 * (0.5 + 0.5 * density(x, z));
      ribbon(path, randRange(0.035, 0.055), 0.008, hb, 0.12);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(rpos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(rcol, 3));
    geo.setIndex(ridx);
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      side: THREE.DoubleSide,
      // Additive ribbons use both faces without a back-to-front sort.
      forceSinglePass: true,
    });
    drawAttr(geo, rpos.length / 3); // ribbons stroke in along their length too
    injectDraw(mat, true);
    groundGroup.add(new THREE.Mesh(geo, mat));
  }

  // all floor beads in one cloud — they twinkle, pulse outward, and defocus
  groundGroup.add(makePoints(gbP, gbC, gbS, 0.95, gbD));

  await yieldBuildFrame();

  /* Connect / ADOS ground-junction attachment ---------------------------
     The large polygonal star at this deterministic hub is part of the HERO
     ground web, not Connect's tendril group. Moving only Connect therefore
     left the brightest junction and its radiating lines behind. Give every
     ground layer the same topology-neutral attachment weight: the complete
     authored star (its spokes reach at most 1.4 world units) translates as a
     unit, then the surrounding web feathers back over 1.35 units. This keeps
     the route toward the mushroom planted without a seam or a second bloom.

     The coordinates are the measured source hub in the seeded ground build,
     not a screen-space screenshot guess. setGroundAdosTarget() below writes
     one world delta for every attached layer. */
  const GROUND_ADOS_NEXUS = new THREE.Vector3(6.14188814163208, 0, 2.3650221824645996);
  const ATTACHED_RADIUS = 1.45;
  const FEATHER_RADIUS = 2.80;
  for (const child of groundGroup.children) {
    if (child.isPoints) child.material.defines.GROUND_MOTES = 1;
    const pos = child.geometry && child.geometry.getAttribute('position');
    if (!pos) continue;
    const weight = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      if (!(i % 2048)) await yieldBuildFrame();
      const d = Math.hypot(pos.getX(i) - GROUND_ADOS_NEXUS.x,
                           pos.getZ(i) - GROUND_ADOS_NEXUS.z);
      let t = (d - ATTACHED_RADIUS) / (FEATHER_RADIUS - ATTACHED_RADIUS);
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      weight[i] = 1 - t * t * (3 - 2 * t);
    }
    child.geometry.setAttribute('aGroundAdosW', new THREE.BufferAttribute(weight, 1));
  }
  ctx.groundAdosNexus = GROUND_ADOS_NEXUS;
  // ------------------------------------------------------------------
  // THE RECEDING SIDE (2026-08-17, Hannah's Inspire balance pass; replaces
  // the same-day "counterweight part 2", which ADDED lower-right nodes and
  // was retired within the hour — the tree's tone pass had already filled
  // that side, and the note that arrived with the mockup reads "reduce the
  // amount of visible right-side network by roughly 30-40%... let many of
  // the right-hand filaments disappear back into darkness").
  //
  // WHAT "RIGHT SIDE" IS IN WORLD TERMS. The Inspire rest looks at the web
  // from az 115 with view-right (-0.4211, 0, -0.9070); the frame's right
  // half is therefore the HALF-SPACE s > 0 where s is the signed distance
  // from the gaze foot (2.42, -0.93) along that axis — it is NOT a z wedge:
  // the two brightest right-of-frame stars sit at (-5.9, -0.9) and
  // (-8.1, -1.3), far -x and barely -z (s 3.4 and 4.7). Measured anchors:
  // the strong lower-LEFT star (4.29, 0.40) scores s -2.0 (untouched), the
  // frame centre scores ~0, the lower-right floor runs s 2.9-3.2.
  //
  // This pass walks EVERY groundGroup geometry after the build (beads
  // included — they are added above) and multiplies vertex colors by a
  // smooth attenuation of s: nothing below s 0.9, deepening to a 60% cut by
  // s 3.1 (measured: a 42% linear cut read as only ~19% on screen under the
  // ACES curve and the additive glow, so the linear cut runs deeper than the
  // brief's 30-40% to land it visibly), and on to an 80% cut past s ~5 so the outermost strands die into darkness
  // before the frame edge. Geometry, RNG stream and draw order are all
  // byte-identical — only colors scale — and strands crossing the axis fade
  // along their own length, which IS the "disappear into darkness" read.
  // The two far right stars survive at ~x0.5 as the brief's "2-3 subtle
  // illuminated nodes". From the hero camera this region is the background
  // floor left of the stem, where extra depth reads as atmosphere; it does
  // lean on Connect's screen-right too — checked on a Connect capture, the
  // same balance argument (left-heavy floor, right side receding) holds
  // there.
  {
    const RSX = -0.4211, RSZ = -0.9070, RCX = 2.42, RCZ = -0.93;
    for (const child of groundGroup.children) {
      const pos = child.geometry.getAttribute('position');
      const col = child.geometry.getAttribute('color');
      if (!pos || !col) continue;
      for (let i = 0; i < col.count; i++) {
        if (!(i % 2048)) await yieldBuildFrame();
        const x = pos.array[i * 3], z = pos.array[i * 3 + 2];
        const sgn = (x - RCX) * RSX + (z - RCZ) * RSZ;
        let t = (sgn - 0.9) / 2.2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        let m = 1 - 0.60 * t * t * (3 - 2 * t);
        let t2 = (sgn - 3.1) / 2.1;
        t2 = t2 < 0 ? 0 : t2 > 1 ? 1 : t2;
        m *= 1 - 0.50 * t2 * t2 * (3 - 2 * t2);
        // Tablet corner pocket (Hannah's tablet note D): the portrait-tablet
        // frame reaches further into the near foreground than desktop does,
        // and a long highway strand crossing world (8.1, -3.2) -> (9.1, -5.0)
        // ran straight out of its bottom-right corner — "like an arrow
        // pointing out of the composition". This soft pocket fades it (and
        // anything else entering that corridor) to die before the corner.
        // The region sits BELOW the desktop frame's bottom edge at the
        // Inspire rest (which ends near x ~3.5 on the floor) and behind /
        // beside the other rests' framings, so desktop composition is
        // untouched by construction.
        const pdx = (x - 8.6) / 2.4, pdz = (z + 4.3) / 2.0;
        m *= 1 - 0.55 * Math.exp(-(pdx * pdx + pdz * pdz));
        if (m < 1) {
          col.array[i * 3] *= m;
          col.array[i * 3 + 1] *= m;
          col.array[i * 3 + 2] *= m;
        }
      }
    }
  }

}

// =====================================================================
// 9. AMBIENT MOTES — faint dust hanging in the whole air volume
// =====================================================================
let openingDust, projectOpeningDust;
await yieldBuildFrame();
{
  const pp = [], pc = [], ps = [];
  for (let k = 0; k < 850; k++) {
    const x = randRange(-13, 13);
    const height = Math.pow(rand(), 1.4) * 7 + 0.15;
    const z = randRange(-6, 7);
    // The tall camera sees well above the cap. Extend this same drifting
    // volume farther up at the back, narrowing it over the mushroom so
    // the extra height doesn't thin out the sky. Keep the floor, particle
    // budget and seed sequence intact.
    const y = height + Math.max(0, height - 3.8) * (1.43 - .13 * z);
    const spread = 1 - .74 * THREE.MathUtils.smoothstep(height, 2.6, 4.6);
    const high = THREE.MathUtils.smoothstep(y, 3.8, 7.5);
    pp.push(x * spread, y, z);
    pushC(pc, 0.08 + Math.pow(rand(), 2) * 0.25 + .49 * high);
    ps.push((0.012 + Math.pow(rand(), 2.2) * 0.045) * (1 + 1.72 * high));
  }
  const motes = makePoints(pp, pc, ps, 0.7);
  motes.material.defines.AIR_MOTES = 1;
  if (macroEntry && heroSpores.dustField) {
    openingDust = motes;
    const { grains, planes } = heroSpores.dustField;
    const flecks = new Float32Array(ps.length * 4);
    flecks.set(grains.slice(0, flecks.length));
    motes.geometry.setAttribute('aFleck', new THREE.BufferAttribute(flecks, 4));
    motes.material.defines.OPENING_DUST = 1;
    const uniforms = motes.material.uniforms;
    uniforms.uHeroAir = { value: 1 };
    uniforms.uAirRatio = { value: renderer.getPixelRatio() };
    uniforms.uCurrents = { value: planes };
    uniforms.uAirToWorld = { value: new THREE.Matrix4() };
    uniforms.uAirDepth = { value: new THREE.Vector2() };
    // Through the overlap the canvas dictates the exact positions. Once
    // it leaves, the last projection stays fixed in the world and these
    // grains drift with the rest of the air as the camera moves on.
    const foot = new THREE.Vector3();
    projectOpeningDust = () => {
      if (!heroSpores.projectingDust) return;
      foot.set(0, groundY(0, 0), 0).applyMatrix4(camera.matrixWorldInverse);
      const startDepth = -foot.z * planes[2];
      uniforms.uAirDepth.value.set(foot.applyMatrix4(_steadyProj).z, startDepth);
      uniforms.uAirToWorld.value.multiplyMatrices(_steadyProj, camera.matrixWorldInverse).invert();
    };
  }
  if (!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) motes.material.defines.AIR_DRIFT = 1;
  scene.add(motes);
}

// =====================================================================
// 10. SPORE CLOUD — moved to organism/spores.js at M2 (creation, drift
// integrator, shedSpores, and the driver seat). Called here at the exact
// position the inline block held, so the deterministic RNG stream — and with
// it every spore position/color/size — is byte-identical.
// =====================================================================
await yieldBuildFrame();
const sporeSys = await runBuild(buildSpores(ctx));
const sporePts = sporeSys.sporePts;
ctx.sporePts = sporePts;

// =====================================================================
// 10b. BREEZE — one air current, shared by the body and the spores
// =====================================================================
// The wind runs left-to-right: it is what carries the spores that way, so the
// stalk must lean downwind on the same gusts. Sharing one signal is what makes
// the motion read as air rather than as two unrelated animations.
const swayGroup = new THREE.Group();
scene.add(swayGroup);
swayGroup.add(stemGroup);
ctx.swayGroup = swayGroup;

// The cap hangs off a second pivot placed exactly at the stem's throat, so it
// can bend a little further than the stalk (a cantilever bends most where it is
// thinnest) while that shared point stays pinned — the junction cannot shear.
const capBend = new THREE.Group();
capBend.position.copy(capThroat);
swayGroup.add(capBend);
capBend.add(mushroom);
mushroom.position.sub(capThroat); // keep the cap's world placement unchanged

// A stalk this size has a natural period of a few seconds, so the sway has to
// live in that range to read as movement at all — slower than this and the eye
// sees only shimmer. Gusts swell over a much longer cycle on top.
function breeze(t) {
  t += windOffset;
  const gust = 0.55 + 0.45 * Math.sin(t * 0.13 + 0.6); // ~48s swell and lull
  return gust * (0.62 * Math.sin(t * 1.20)             // primary sway, ~5.2s
               + 0.26 * Math.sin(t * 1.83 + 1.3)       // second mode, ~3.4s
               + 0.07 * Math.sin(t * 2.60 + 2.7));     // fine flutter, ~2.4s
}

// =====================================================================
// 10c. TAP — a fingertip poke, resolved as actual mechanics
// =====================================================================
// The stalk is a cantilever on an elastic root. A tap is an impulse at the
// hit point: torque r x F about the base kicks the body's angular velocity,
// and it rings down as a damped oscillator at the stalk's own flutter
// frequency. The lever arm falls out of the cross product — a tap on the
// cap (r.y ~ 4) tips the body four times as far as one low on the stem,
// and pressing down on one edge of the cap tips it toward that side.
// The result rides ON TOP of the breeze (integrated in the breeze
// animator below), so a poked mushroom keeps swaying while it recovers.
const tap = { x: 0, z: 0, vx: 0, vz: 0 };
const TAP_W = 2.3;     // ring frequency (rad/s) — the stalk's fine-flutter mode
const TAP_ZETA = 0.14; // light damping: a few visible wobbles, settled in ~3s
{
  // hit-test against the opaque body shells — they ARE the solid mushroom
  const targets = [];
  for (const root of [mushroom, stemGroup]) {
    root.traverse(o => { if (o.isMesh && o.material.isMeshBasicMaterial) targets.push(o); });
  }
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let downX = 0, downY = 0, downT = 0;

  // (shedSpores moved into organism/spores.js at M2 — the spore system owns
  // its own buffers; the tap below still triggers it.)

  renderer.domElement.addEventListener('pointerdown', (e) => {
    downX = e.clientX; downY = e.clientY; downT = performance.now();
  });
  renderer.domElement.addEventListener('pointerup', (e) => {
    // a tap, not an orbit drag: barely moved, quickly released
    if (performance.now() - downT > 400) return;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 7) return;
    // the canvas covers the visible box, which need not start at client 0
    const vp = visibleSize();
    ndc.set(((e.clientX - vp.left) / vp.width) * 2 - 1, -((e.clientY - vp.top) / vp.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    // one soft haptic tick where the platform offers one (Android; iOS
    // exposes no vibration API to the web, so it quietly does nothing there)
    const tick = () => { if (e.pointerType === 'touch' && navigator.vibrate) navigator.vibrate(6); };
    const hit = ray.intersectObjects(targets, false)[0];
    if (hit) {
      // the finger pushes along the view ray; the root sits at the origin
      const r = hit.point, F = ray.ray.direction;
      tap.vx += 0.008 * (r.y * F.z - r.z * F.y);
      tap.vz += 0.008 * (r.x * F.y - r.y * F.x);
      // flesh, not a bell: repeated pokes saturate instead of winding up
      const v = Math.hypot(tap.vx, tap.vz);
      if (v > 0.09) { tap.vx *= 0.09 / v; tap.vz *= 0.09 / v; }
      // the touch answers in light too: a tiny shiver of the same wave the
      // floor carries, spreading through the wires from under the fingertip
      // and dying within about a unit of it
      pulseC.value.copy(hit.point);
      pulseT.value = 0;
      pulseP.value.set(1.4, 1.5, 1.2); // slow, short-range, gentle
      if (hit.point.y > 2.8) sporeSys.shedSpores(28); // cap taps rattle a few spores loose
      soundscape?.contact(hit.point.y > 2.8 ? 'cap' : 'stem', e.clientX);
      tick();
      return;
    }
    // missed the body: a tap on the floor pings the mycelium instead — the
    // wave starts under the finger and diffuses out through the nearby web
    const gt = -ray.ray.origin.y / ray.ray.direction.y; // meet the y=0 plane
    if (!(gt > 0)) return;
    const gp = ray.ray.origin.clone().addScaledVector(ray.ray.direction, gt);
    if (Math.hypot(gp.x, gp.z - 2) > 14) return; // beyond the network's reach
    gp.y = groundY(gp.x, gp.z);
    pulseC.value.copy(gp);
    pulseT.value = 0;
    pulseP.value.set(2.6, 0.33, 1.4); // fast, far-carrying swell through the web
    soundscape?.contact('ground', e.clientX);
    tick();
  });
}

// =====================================================================
// 11. REGION HIGHLIGHTS — moved to organism/furniture.js at M2. Called at
// this exact position: base opacities are captured here, after every
// material exists and before any animator has touched them.
// =====================================================================
const highlights = createHighlights(ctx);

// =====================================================================
// 12. FRAME LOOP — animator registry + render loop
// =====================================================================
// Per-frame behaviors are registered by name instead of hardcoded inline,
// so new behaviors (e.g. a scroll-driven camera dive) can be plugged in or
// removed from outside without touching this loop. Execution order is the
// Map's insertion order — behaviors that were in the original monolithic
// animate() keep the same relative order they always ran in.
let plumeParked = false;
let frameSizeDirty = true;
let settleOnFrame = null;
const animationLifecycle = createAnimationLifecycle({
  beforeRender: () => {
    taaFrame();
    const progress = introApi.growthProgress;
    // The macro clock advances only after a painted frame. A transport seek
    // writes it directly, so rewinding never has to replay the live ramp.
    const elapsed = ctx.macroEntry && introApi.started ? introApi.growthSeconds : progress * intro;
    /* PURE `progress`, NO RATCHET (2026-12-20). The old `shoot.w < 1` guard
       was a ONE-WAY LATCH: past the growth's end it stopped writing, so a
       backward scrub left the stalk core's `uShoot` at its finished height
       while the fibres had already retracted — the bare dark column above the
       ink. Every term below is a function of `progress` alone, so at
       `progress <= 0` the core folds back to `w = 0` with the fibres; forward
       playback is BIT-IDENTICAL to the latched form, because past `w = 1`
       these are the same values the latch froze at. `growCapBody` itself is
       untouched (macro mode replaces its `onBeforeCompile` on the stalk core,
       organism.js:1814), so `shaders.js` `DRAW_GLSL` S1–S4 stay byte-exact. */
    if (shoot) {
      // Start inside the seed. Ease in the original delay as the base
      // spreads so the climb rejoins its old curve well before the gills.
      const spread = THREE.MathUtils.smoothstep(progress, 0, .198);
      const rise = THREE.MathUtils.clamp((progress - .024 * spread) / (GROWTH.gills[0] - .024), 0, 1);
      const height = capThroat.y * rise * rise * (2.14 - 1.14 * rise);
      const settle = THREE.MathUtils.smoothstep(progress, GROWTH.gills[0] - .010, GROWTH.stem[1] + .012);
      shoot.set(height, spread, THREE.MathUtils.smoothstep(progress, .005, .08), settle);
      // These roots start partway up the mature stem, 0.32 units off axis.
      // Let the traced filaments carry the light until the base reaches them.
      // The chapters own opacity, so modulate only the line colour here.
      rootStrands.material.color.setScalar(THREE.MathUtils.smoothstep(spread, .66, 1));
    }
    const groundStart = GROWTH.ground[0] * intro;
    const groundSpan = Math.max(.01, (GROWTH.ground[1] - GROWTH.ground[0]) * intro);
    const landingSeconds = Math.max(0, elapsed - groundStart);
    heroSpores.syncCamera(camera, _steadyProj, landingSeconds, groundSpan);
    if (projectOpeningDust) projectOpeningDust();
    evaluateLanding(landingSeconds, groundSpan);
    writeSporeDrawAt(introApi.growthSeconds);
    // Let the hidden frame warm the real plume. Keep its physics live
    // but skip the draw and both dynamic uploads while drawAt is zero.
    // Restore only a cloud we parked, including on an early chapter jump.
    if (shoot && introApi.started && sporeDrawU.value <= GROWTH.spores[0]) {
      if (sporePts.visible) {
        sporePts.visible = false;
        plumeParked = true;
      }
    } else if (plumeParked) {
      sporePts.visible = true;
      plumeParked = false;
    }
    if (ctx.capInterior && !ctx.capInterior.userData.__zeroHidden) {
      ctx.capInterior['visible'] = !introApi.complete
        && drawU.value < GROWTH.dome[1] + 0.02
        && camera.position.y > capThroat.y + 0.55;
    }
  },
  render: () => {
    renderSceneFrame(scene, composer);
    // Cover with just the painted rectangle if layout gets ahead of a
    // slow draw. Never expose the spare pixels above or to the right.
    if (frameSizeDirty) {
      const style = renderer.domElement.style;
      const { width, height } = visibleSize();
      if (width > 0 && height > 0 && _cssSize.width > 0 && _cssSize.height > 0) {
        style.setProperty('--frame-aspect', String(_cssSize.width / _cssSize.height));
        style.setProperty('--frame-scale-x', String(_cssSize.width / width));
        style.setProperty('--frame-scale-y', String(_cssSize.height / height));
        frameSizeDirty = false;
      }
    }
    // A warm-up draw behind the parked entry cannot advance live growth.
    // The first draw after release must still sample the origin.
    if (!heroSpores.ownsFrame || TUNING.enabled) introApi.didRender();
  },
  viewSize: timestamp => {
    const view = visibleViewport.getForFrame?.(timestamp) ?? visibleSize();
    // A slow frame can outlast the resize timer. Give a newer measurement
    // a chance to cancel the trim before clearing any GPU surfaces.
    if (timestamp != null && settleOnFrame) {
      settleOnFrame();
      settleOnFrame = null;
    }
    return view;
  },
});

/* ---- THE LANDING FRONT, ONE EVALUATOR (Astra R2; audit B5) ---------------
   The pulse, the traced filament twin and the landing roots all read the
   SAME release-relative seconds, and the frame loop and the transport call
   this one function. The old split — `landingPulseSec` advanced by its own
   wall clock, `updateLandingRoots(elapsed - groundStart, …)` driven by the
   scene's elapsed — is what let the land move independently of the specimen
   after a pause or a rewind (B5). `seconds` is elapsed - groundStart. */
function evaluateLanding(seconds, groundSpan) {
  const s = Math.max(0, Number(seconds) || 0);
  if (macroEntry && deferIntro && (introApi.started || s > 0)) {
    landingPulseSec = s;
    if (s < 0.12) {
      // Brief soft settle beat: keep 3D floor strictly unrevealed until the
      // pulse wakes.
      landingPulse.value.set(0, 0.60, 0, 1);
    } else if (s < 6.8) {
      // Half-speed (~6.2s) unhurried radial crawl from (0, 0) out to r = 13.
      const sweepT = Math.min(1, (s - 0.12) / 6.20);
      const glide = 0.55 * (sweepT * sweepT * (3 - 2 * sweepT)) + 0.45 * (1 - Math.pow(1 - sweepT, 1.75));
      // The wake already lights the web. Let it grow through the traced
      // roots before the brighter crest spreads to the surrounding hubs.
      const rise = THREE.MathUtils.smoothstep(s, 0.12, 1.05);
      const rPulse = 13.0 * glide * rise;
      const width = 0.85 + 0.22 * rPulse;
      const crest = THREE.MathUtils.smoothstep(s, 0.12, 1.40);
      const decay = 1 - THREE.MathUtils.smoothstep(s, 1.40, 6.20);
      const amp = 0.88 * crest * (0.30 + 0.70 * decay) * (1 - THREE.MathUtils.smoothstep(s, 5.50, 6.65));
      const active = 1 - THREE.MathUtils.smoothstep(s, 5.75, 6.45);
      landingPulse.value.set(rPulse, width, amp, active);
    } else if (landingPulse.value.w !== 0) {
      landingPulse.value.set(0, 1, 0, 0);
    }
  } else if (landingPulse.value.w !== 0) {
    landingPulse.value.set(0, 1, 0, 0);
  }
  // The traced 3D twin of the canvas filaments. `updateLandingRoots` retires
  // itself once its front has passed; a backward seek re-arms it, because
  // buildLandingRoots() below is the same construction it performs.
  if (updateLandingRoots && (introApi.started || s > 0)) updateLandingRoots(s, groundSpan);
}

/* ---- THE ?tune=1 TRANSPORT SURFACE (one implementation, two callers) ----
   The frame loop above and the transport's scrub both need "the spore plume
   at second s", and a second copy of that arithmetic would be a second
   answer the moment either is edited. So the frame path calls this, and
   applySporesAt() calls the same function; nothing else writes sporeDrawU.

   THE ARITHMETIC IS THE ORIGIN/MAIN CHOREOGRAPHY UNCHANGED. It is written in
   the intro's own 0..1 progress — `sporeSpan`/`sporeDur` from GROWTH, 1.5x
   the painted span for the shipped 2/3 speed, and the latch in
   `sporeRevealSec` — rather than through a second duration the page would
   have to keep in step. Its ONLY caller is `beforeRender` below (the
   ?tune=1 shadow evaluators that used to call it are gone; see the frame
   loop), so a seek and a frame read the same function and the same instant. */
/** Release-relative seconds at which the plume's reveal completes, from the
 *  authored GROWTH.spores window and the shipped 2/3 painted speed. */
function plumeEndSeconds() {
  const sporeSpan = Math.max(.01, (GROWTH.spores[1] - GROWTH.spores[0]) * intro);
  return GROWTH.spores[0] * intro + sporeSpan * 1.5;
}
/** THE SPECIMEN'S OWN CLOCK, ONE WRITER. `elapsed` is seconds SINCE RELEASE,
 *  and the plume is a pure function of it — no historical maximum, no clamp
 *  at `intro` (Astra R2; audit B4: the old `Math.min(intro, s)` cap left the
 *  ordinary latched progression unable to reach the plume's real finish,
 *  which is 1.11 x intro, so even bare `/` never completed it).
 *
 *  IT IS A FUNCTION, NOT A RATCHET (Astra R2 path independence, V3;
 *  2026-12-20). Every branch below used to fold the previous reveal into the
 *  next one — `sporeRevealSec = Math.max(sporeRevealSec, grown)` — which made
 *  the same position render differently depending on how the transport ARRIVED
 *  at it: scrubbed forward from 0 the plume had already been latched open, so
 *  the backward arrival read a different frame. That is exactly the class of
 *  bug the one-clock evaluator exists to remove, and a scrubber cannot be
 *  built on it. The reveal is therefore DERIVED from `s` alone:
 *
 *    · before the plume's window      → the specimen's own drawn progress
 *    · inside it                      → GROWTH.spores[0] + the eased fraction
 *    · past `sporeDur`                → 2 (finished), and nowhere else
 *
 *  The one retained value is `sporeRevealSec`, kept ONLY as the "the plume has
 *  begun" marker the early-return above reads (a started specimen stays
 *  started across a rewind — that is the same contract the latch always had);
 *  it is written from `grown`, never maximised against its own history. */
function writeSporeDrawAt(s) {
  /* REWOUND TO OR BEFORE THE RELEASE: THE PLUME'S LATCH IS CLEARED. The
     marker exists so a started specimen stays started across a rewind, but it
     must not survive a return to the moment BEFORE the plume — otherwise a
     specimen scrubbed back to 0 kept `sporeRevealSec >= 0` true, took the
     window branch below, and read a plume against a growth that had not begun.
     Clearing it here makes the pre-release state a clean, path-independent
     zero, exactly as a first arrival renders it. */
  if (!(Number(s) > 0)) sporeRevealSec = -1;
  if (!(intro > 0 && (introApi.started || sporeRevealSec >= 0))) {
    sporeDrawU.value = drawU.value;
    return;
  }
  const sporeSpan = Math.max(.01, (GROWTH.spores[1] - GROWTH.spores[0]) * intro);
  const sporeDur = sporeSpan * 1.5; // exact 2/3 speed
  /* Ride the growth's OWN clock (introApi.growthSeconds), not wall time.
     An early Mission -> Inspire handoff fast-forwards exactly that clock, so
     the plume advances in lockstep with the specimen instead of being left
     behind a finished mushroom. An unaccelerated landing leaves the clock at
     1x, where the 1.5x duration above is the shipped 2/3 speed (~1.91 s). A
     scrub rewrites that clock (intro.seekToSeconds), so a seek and a frame
     read the same instant. */
  const elapsed = Math.max(0, s);
  const painted = introApi.complete ? 2 : drawU.value;
  const grown = elapsed - GROWTH.spores[0] * intro;
  if (painted >= 2) { sporeDrawU.value = 2; return; }
  if (painted < GROWTH.spores[0]) { sporeDrawU.value = drawU.value; return; }
  // The plume's window is open. `grown` is the reveal's own reading; the
  // marker records that it opened, and never runs ahead of the frame.
  sporeRevealSec = Math.max(0, grown);
  const frac = Math.min(1, sporeRevealSec / sporeDur);
  sporeDrawU.value = frac >= 1
    ? 2
    : GROWTH.spores[0] + frac * (GROWTH.spores[1] - GROWTH.spores[0]);
}
const { animators, addAnimator } = animationLifecycle;
/** Register a per-frame callback `fn(t, dt)`, run in insertion order every
 *  frame before the composer renders. Returns a function that removes it —
 *  call that to unregister (e.g. when a scroll-driven effect ends). A
 *  second addAnimator with the same name replaces the callback in place. */
ctx.animators = animators;
ctx.holdRender = animationLifecycle.holdRender;
ctx.addAnimator = addAnimator;

/* The macro shot already uses the drifting motes above. Only the
   separate, non-macro entry adopts its preload particles here.
   organism/hero-spores.js has been carrying a broad current of spores
   across the frame — in off the top-left, out past the right edge, with
   a few hero spores peeling away to land on the specimen's own ground —
   since long before this module finished downloading. It rides its own
   <script type="module"> in index.html and imports nothing heavier than
   a leaf, so it paints while `three` is still on the wire. Adopting its
   LIVE field here (same particles, same offsets, same phase, same
   integrator, same mid-arc landings) is what makes this moment read as
   ONE WORLD GAINING ITS ORGANISM instead of one particle system swapping
   for another: the preload's stream fades out over the same beat this
   Points fades in, and no particle moves across the seam. The preload
   CANVAS outlives this swap — its PreNetwork keeps answering landings
   until the intro's release strikes — but from this call on, the stream's
   pixels are this object's.

   THREE THINGS ABOUT THIS POSITION, all load-bearing:
     · after ctx.addAnimator exists, because the field registers one;
     · before the _timeUniforms traverse below, so its twinkle gets the
       shared clock like every other point cloud;
     · before setupIntro, whose scene.children destructuring wants `motes`
       and `spores` as the first two uWin-bearing children — this object
       is added third and is therefore invisible to that pair.
   It takes no draw window on purpose. The intro inks the MUSHROOM into
   this air; the air is not something the mushroom draws. */
/* 2.4 s, NOT 0.9 (2026-10-04, Hannah: "it feels like a filter is put on the
   starting spores after like 3 seconds ... less so if it happens a lot
   slower"). The two halves of this crossfade are not the same picture in
   motion: the prelude draws each spore once, crisp; the scene draws it
   through the composer — real bloom and the temporal accumulation, which
   softens anything that moves (eased now, see TemporalAccumulatePass, but
   not to nothing over a bright background). Over 0.9 s that difference read
   as a grade switched on; over 2.4 s it is a change of weather. The
   worker-path prelude is paced by the scene's own frames for the length of
   it, so the longer fade costs no extra contention. */
const HERO_SPORE_FADE_S = 2.4;
/* ...AND THE ADOPTED FIELD IS NAMED, because it now has a reader (2026-09-01,
   Hannah: the entry's spores belong to the first section, and leave with it).
   journey/hero-field.js gates this object's presence on the hero furniture's
   own painted scalar, and it reaches it through `groups.heroField` below
   rather than by recognising it in the scene graph — the field is the only
   direct scene child that is un-culled and carries makePoints' PARKED draw
   window, but a shape-match is a description of today's tree, not a handle,
   and it would go quietly wrong the first time this layer gains a sibling.
   The return value was discarded here before this reader existed; nothing
   about the adoption itself changes. */
const heroSporeField = macroEntry ? null : createHeroSporeField(
  ctx, heroSpores.handOff(HERO_SPORE_FADE_S), HERO_SPORE_FADE_S);

// Collected once — a full scene.traverse() per frame just to poke a uniform
// is pure overhead once the graph is final.
const _timeUniforms = [];
scene.traverse(o => {
  if (o.material && o.material.uniforms && o.material.uniforms.time) {
    _timeUniforms.push(o.material.uniforms.time);
  }
});
addAnimator('uniform-time', (t) => {
  for (const u of _timeUniforms) u.value = t;
});

// the body leans downwind: negative z-rotation tips the cap toward +x, the
// direction the same gust is pushing the spores.
// (swayCos/swaySin live on ctx since M2 — written here, read by spores.js.)
// ?dbg=1 prints the live motion values — handy when tuning sway or a camera move
// (parsed once, in ../flags.js — THE flag registry)
const _dbg = DBG
  ? (document.body.appendChild(Object.assign(document.createElement('div'), {
      style: 'position:fixed;left:8px;bottom:8px;z-index:9;color:#7f7;font:12px monospace' })))
  : null;
addAnimator('breeze', (t, dt) => {
  // tap ringdown: semi-implicit Euler on the damped spring — stable at
  // these frequencies and frame rates, and it conserves the impulse's feel
  tap.vx += (-TAP_W * TAP_W * tap.x - 2 * TAP_ZETA * TAP_W * tap.vx) * dt;
  tap.vz += (-TAP_W * TAP_W * tap.z - 2 * TAP_ZETA * TAP_W * tap.vz) * dt;
  tap.x += tap.vx * dt;
  tap.z += tap.vz * dt;
  // Tie the gust phase to growth so loading time cannot put a wind
  // reversal right at the end of the dome. Keep the final offset for
  // the free-running breeze and the spore drift on every later frame.
  const growth = shoot ? introApi.growthProgress : 1;
  if (growth < 1) windOffset = 4.65 + growth * intro - t;
  // As the gills spread the cap catches more of that same wind.
  const catchWind = .42 + .58 * THREE.MathUtils.smoothstep(growth, .24, GROWTH.dome[1]);
  const b = breeze(t) * catchWind;
  const z = -b * 0.034 + tap.z;
  swayGroup.rotation.z = z;
  swayGroup.rotation.x =  b * 0.007 + tap.x; // a slight nod, so the sway isn't flat
  // the head trails the stalk: same signals, delayed, so the cap whips a beat
  // late (the tap's delay is a first-order Taylor step back along its motion)
  capBend.rotation.z = -breeze(t - 0.30) * catchWind * 0.013 + (tap.z - 0.30 * tap.vz) * 0.38;
  // Trackers and the spore system need only the cap and its parents.
  // The render pass updates individual meshes once, just before drawing.
  mushroom.updateWorldMatrix(true, false);
  ctx.swayCos = Math.cos(z);
  ctx.swaySin = Math.sin(z);
  if (_dbg) _dbg.textContent =
    `t ${t.toFixed(2)}s  sway ${(z * 57.3).toFixed(2)}deg  bend ${(capBend.rotation.z * 57.3).toFixed(2)}deg` +
    `  tap ${(Math.hypot(tap.x, tap.z) * 57.3).toFixed(3)}deg  pulse ${pulseT.value.toFixed(2)}s`;
});

// ---- mouse wind + spore drift: moved to organism/spores.js at M2 ----
// ORDERING (load-bearing): registered here, between 'breeze' (whose sway
// state it reads) and 'highlights' — and therefore before any journey-layer
// animator, whose spore-position takeover must run AFTER this integrator.
sporeSys.registerDrift();

addAnimator('highlights', (t) => highlights.update(t));
// the root-tap wave rides on elapsed time; parked well past its decay it
// contributes nothing, so the counter just stops advancing there
addAnimator('tap-pulse', (t, dt) => {
  if (pulseT.value < 8) pulseT.value += dt;
  const w = welcomeUniforms.uWelcomeT.value;
  if (w.x < 8) w.x += dt;
  if (w.y < 8) w.y += dt;
});
addAnimator('controls', () => controls.update());

// trackers animator — moved to organism/furniture.js at M2; registered here
// so it keeps its slot in the frame order (after 'controls', before the
// intro's 'intro-draw' and any journey animator).
registerTrackers(ctx);

// ---- entry draw: moved to organism/intro.js at M2 ----
// Runs at this exact position: after every group is fully populated (the
// destructuring of groundGroup/stemGroup/mushroom/scene children is
// order-sensitive) and after all animator registrations above, so the
// 'intro-draw' animator lands last in the hero's registration order.
// Returns the intro lifecycle handle exposed on the public API (M5).
ctx.macroEntry = macroEntry && deferIntro;
await yieldBuildFrame();
const introApi = await runBuild(buildIntro(ctx));
sporeDrawU.value = drawU.value;
sporePts.material.uniforms.uProg = sporeDrawU;

// The first-paint canvases trace their paths before Three is available.
// Back-project the same bends onto the soil once, using the opening camera.
// From here on they move, bloom and occlude with the rest of the specimen.
/* A RE-ARMABLE EVALUATOR (Astra R2; audit B5). The old form retired itself
   by nulling its own binding once the front had passed, so a backward seek
   could never bring the root front back — the land was gone for good. The
   evaluator now lives at module scope and reads `landingRoots` instead: past
   its front it disposes the traced twin and clears the handle, and the next
   call that asks for an earlier time rebuilds it from the retained canvas
   paths, deterministically, exactly as a first arrival would. */
let updateLandingRoots = null;
let landingRoots = null;
if (macroEntry && deferIntro) {
  const MAX_LANDING_DIST = 45;
  updateLandingRoots = (seconds, groundSpan) => {
    const span = Number.isFinite(groundSpan) && groundSpan > 0
      ? groundSpan
      : Math.max(.01, (GROWTH.ground[1] - GROWTH.ground[0]) * intro);
    const u = Math.max(0, seconds) / span;
    if (u >= .26) {
      if (landingRoots) {
        landingRoots.removeFromParent();
        landingRoots.geometry.dispose();
        landingRoots.material.dispose();
        landingRoots = null;
      }
      return;
    }
    let filaments = landingRoots;
    if (!filaments) {
      const traced = heroSpores.takeRoots();
      if (!traced?.paths.length || !traced.lastArrival) return;
      const {paths, rootAge, lastArrival, unit} = traced;
      const view = new THREE.Matrix4().multiplyMatrices(_steadyProj, camera.matrixWorldInverse);
      const foot = new THREE.Vector3(0, groundY(0, 0), 0);
      const centre = foot.clone().applyMatrix4(view);
      const unproject = view.invert();
      const ray = new THREE.Vector3();
      const positions = [], colors = [], indices = [];
      const {width, height} = visibleSize();
      const aspect = width / height;
      // Reuse the normal stroke shader. Its window starts at impact, so
      // the unfinished tips continue from the last painted canvas frame.
      const windowMs = lastArrival + 100;
      const birth = [];
      for (const {path, side, light, arrival} of paths) {
        let chain = -1;
        for (let i = 0; i < path.length; i++) {
          const [x, y] = path[i];
          if (!Number.isFinite(x) || !Number.isFinite(y)) { chain = -1; continue; }
          // The path already includes the ridge offset on portrait screens.
          // Removing it lifts the 3D copy above the canvas at touchdown.
          ray.set(centre.x + 2 * side * x * unit, centre.y - 2 * y * unit * aspect, 0)
            .applyMatrix4(unproject).sub(camera.position);
          // During an interrupted entrance or low pitch, skip invalid,
          // skyward, or unbounded horizon rays per vertex and break the
          // segment chain rather than aborting the entire trace.
          if (!Number.isFinite(ray.x) || !Number.isFinite(ray.y) || !Number.isFinite(ray.z)
              || ray.y >= -1e-4) {
            chain = -1;
            continue;
          }
          const t = (foot.y - camera.position.y) / ray.y;
          if (!Number.isFinite(t) || t <= 0) { chain = -1; continue; }
          const px = camera.position.x + ray.x * t;
          const py = foot.y;
          const pz = camera.position.z + ray.z * t;
          if (!Number.isFinite(px) || !Number.isFinite(pz)
              || Math.hypot(px - foot.x, pz - foot.z) > MAX_LANDING_DIST) {
            chain = -1;
            continue;
          }
          const index = positions.length / 3;
          positions.push(px, py, pz);
          birth.push(arrival[i] / windowMs);
          const level = light * (1 - i / (path.length - 1));
          heat(level, tmpC);
          const fade = Math.min(1, level * 3);
          colors.push(tmpC.r * fade, tmpC.g * fade, tmpC.b * fade);
          if (chain !== -1) indices.push(chain, index);
          chain = index;
        }
      }
      if (!indices.length) return;
      filaments = makeLines(positions, colors, 0);
      filaments.name = 'landing-filaments';
      filaments.geometry.setIndex(indices);
      filaments.geometry.attributes.aDraw.array.set(birth);
      drawWin(filaments).value.set(-rootAge / (intro * 1000), (windowMs - rootAge) / (intro * 1000));
      scene.add(filaments);
      landingRoots = filaments;
    }
    const sink = THREE.MathUtils.smoothstep(u, .085, .25);
    filaments.position.y = -.044 * sink;
    filaments.scale.set(1 - .032 * sink, 1, 1 - .032 * sink);
    filaments.material.color.setRGB(1, 1 - .42 * sink, 1 - .80 * sink);
    filaments.material.opacity = .60 * (1 - THREE.MathUtils.smoothstep(u, .085, .255));
  };
}
// Gills open outward from the stalk; the dome then rises inward from the
// rim. Starting the dome at its apex would leave a disconnected floating lid.
// The margin keeps its closing sweep after the radial gills reach the edge.
// intro.js tags each cap stroke 'out' (with the gills) or 'in' (with the
// dome); the rim keeps its own order — it traces the ring round the edge.
for (const object of mushroom.children) {
  const way = object.userData.capGrowth;
  if (way !== 'out' && way !== 'in' && way !== 'round') continue;
  const sweep = object.material.uniforms?.uCapSweep;
  if (sweep) sweep.value = way === 'out' ? 1 : way === 'round' ? -1 : 0;
  const pos = object.geometry.attributes.position;
  const draw = object.geometry.attributes.aDraw;
  if (!draw) continue;
  for (let i = 0; i < pos.count; i++) {
    if (!(i % 2048)) await yieldBuildFrame();
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    draw.setX(i, way === 'round' ? rimKey(x, y, z) : way === 'in' ? capInKey(x, y, z) : capGrowthKey(x, y, z));
  }
  draw.needsUpdate = true;
}

/* ---- NO CONTACT SURGE (retired 2026-10-04) -----------------------------
   The stalk's arrival used to fire the floor tap's brightness ring from the
   stem's foot (PULSE_GLSL, 'stem-contact-pulse'): a fast bright wave out
   across the web at 2.35 units/s, armed off a stale window constant so it
   went off 1.6 s into the growth, mid-climb. Hannah: the ground "feels
   like it explodes out, as opposed to an organic growth". A travelling
   flash IS that explosion; the ground's own creeping front (intro.js
   creepDraw) now carries the energy outward, at the pace of growth. The
   pulse itself stays where it belongs — under a visitor's tap. */

// Only the legacy worker has a competing WebGL context. The macro sky
// uses prepainted planes, so warm the hidden scene during its descent.
// Waiting for impact here would put the entire shader bill on the roots.
if (deferIntro && heroSpores.mode === 'worker') {
  const deadline = performance.now() + 5500;
  while (!document.hidden && !wantsFastEntry?.() && performance.now() < deadline) {
    const landing = heroSpores.preludeLandingStatus();
    if (landing.firstImpact ? landing.impactAgeSeconds >= 0.2 : !landing.pending) break;
    await nextBuildFrame();
  }
}

if (macroEntry && deferIntro) {
  composer.warming = true;
  animationLifecycle.holdRender(true, 1);
  const release = addAnimator('macro-warm', () => {
    if (!introApi.started && !introApi.complete) return;
    composer.warming = false;
    animationLifecycle.holdRender(false);
    release();
  });
}

// Deterministic freeze (M5, ?capture=): while frozen, every animator sees
// t = the latched value and dt = 0 — one shared clock is the ONLY time
// source the frame loop hands out, so freezing it freezes every time-driven
// system at once (breeze sway, spore drift, shimmer/uniform-time, tap
// ringdown, highlight breathing, chapter phases, handheld — all take t/dt
// from this loop). dt = 0 is already the systems' documented "place, don't
// advance" convention (deep links use it), so nothing needs a second flag.
// taaFrame() additionally holds the Halton jitter on one fixed sample so
// the temporal accumulation converges to a single exact image instead of
// cycling through the 8-sample orbit.
animationLifecycle.start();
if (composer.warming) composer.warmPost();

// A point or line must cover the same number of screen pixels before
// and after a resize settles, or its light and bloom change at that instant.
const viewport = createViewportSync({
  renderer, camera,
  onSize: (db, cssW, cssH) => {
    animationLifecycle.invalidateFrame();
    if (openingDust) openingDust.material.uniforms.uAirRatio.value = renderer.getPixelRatio();
    _cssSize.set(cssW, cssH);
    sceneTarget.setSize(db.width, db.height);
    composer.renderTarget1.setSize(db.width, db.height);
    composer.renderTarget2.setSize(db.width, db.height);
    taaPass.setSize(db.width, db.height);
    taaPass.onComposerSurfaceSwap();
    bloom.setSize(cssW, cssH);
  },
  onViewport: (w, h) => {
    // Keep pixel zero fixed across all post-processing passes. The stage
    // clips the spare pixels above and to the right of this rectangle.
    sceneTarget.viewport.set(0, 0, w, h);
    frameSizeDirty = true;
    for (const m of _denseMats) m.uniforms.uRes.value.set(w, h);
    taaPass.validHistory = false;
  },
});
// Follow the visible rectangle on every frame, trim spare capacity once
// the drag settles. Phone toolbars retain their existing view-offset ease.
const RESIZE_SETTLE_MS = 150;
// What the canvas actually HAS, not what the box is now: the renderer was
// sized when it was constructed, and the box may have settled since.
const _builtSize = renderer.getSize(new THREE.Vector2());
let applySettledResize;
{
  const applyResize = viewport.resize;
  let timer = null, lastKey = null;
  let applied = { ...visibleSize(), width: _builtSize.x, height: _builtSize.y };
  const sizeKey = () => { const v = visibleSize(); return `${v.width}x${v.height}+${v.top}@${devicePixelRatio}`; };
  const eases = (prev, next) => !heroSpores.ownsFrame && !CAPTURE && coarsePointer && coarsePointer.matches
    && Math.abs(next.width - prev.width) < 1 && Math.abs(next.height - prev.height) >= 1
    && Math.abs(next.height - prev.height) <= VIEW_EASE_MAX_DH;
  // `snap`: the size change was never on screen (the boot reconcile below),
  // so there is no old picture to ease away from.
  const apply = (snap = false) => {
    const key = sizeKey();
    if (key === lastKey) return;
    lastKey = key;
    const prev = applied, next = visibleSize();
    applied = next;
    // The frame currently on screen, in the coordinates of the new canvas.
    const live = viewEase ? viewEaseState(viewEase, viewEase.u) : { H: prev.height, Y: 0 };
    // While the spore prelude still draws through its own projection it
    // re-frames in one step on this same change; the scene steps with it, or
    // the falling spore and the ground it lands on disagree for the ease.
    const ease = !snap && eases(prev, next);
    applyResize();
    if (ease) {
      viewEase = { w: next.width, h: next.height, H0: live.H, Y0: live.Y + (next.top - prev.top), u: 0, last: performance.now() };
      applyViewEase();
      camera.updateProjectionMatrix();
    } else if (viewEase) {
      viewEase = null;
      camera.clearViewOffset();
    }
  };
  applySettledResize = apply;
  viewport.resize = (next = visibleSize()) => {
    settleOnFrame = null;
    if (timer === null && sizeKey() === lastKey) return;
    if (eases(applied, next)) {
      if (timer === null) apply();
    } else if (!viewEase || next.width !== viewEase.w || next.height !== viewEase.h) {
      // Even if a drag returns to its starting size it can leave spare
      // capacity to release. An inset alone need not cancel a toolbar ease.
      if (viewEase) {
        viewEase = null;
        camera.clearViewOffset();
      }
      lastKey = null;
      if (viewport.track(next)) _steadyProj.copy(camera.projectionMatrix);
    }
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; settleOnFrame = apply; }, RESIZE_SETTLE_MS);
  };
}
// The visible viewport publishes every change of the screen box, whether or
// not the browser fired `resize` for it (../visible-viewport.js), and it
// listens to window `resize` itself, so that is the only door.
visibleViewport.subscribe(viewport.resize);
/* A SETTLE THAT LANDED BEFORE THIS LINE WAS HEARD BY NOBODY (fix/visible-
   canvas, owner on Chrome iOS: from the deck, in a new tab, "the spore falls
   WAY lower"). The renderer is sized near the top of createScene, and this
   subscription is installed at its end — on a phone that is seconds of
   module work, and a new tab's bars settle inside it. Every other reader
   (setView, the director, the spore layer) already took the settled box, so
   the canvas stayed at the large height under a camera aspect for the small
   one: the scene stretched and its landing site sat ~50 px below the spore
   layer's. Reconcile once, now: only when the two disagree, so a load whose
   box never moved (every desktop, ?capture) does nothing here. */
{
  const now = visibleSize();
  if (Math.abs(_builtSize.x - now.width) >= 1 || Math.abs(_builtSize.y - now.height) >= 1) {
    // The scene has not been on screen at the built size (the frame loop
    // started in this same task), so this re-frame snaps; it does not ease.
    applySettledResize(true);
  }
}

// The adaptive-resolution governor is owned by ./performance.js, beside the
// calibration memory it reads and writes. Registered here so it keeps its slot
// in the frame order, and registered CONDITIONALLY: `?pr=` pins the ratio, and
// a pinned ratio means no governor exists at all rather than one that runs and
// always declines. `intro + 1.4` is the callout power-up — a no-intro load has
// no choreography to hide a step behind, so it decides early instead.
// (PIN_PR is parsed once, in ../flags.js — THE flag registry.)
/* THE CPU-RELIEF MEMORY IS BUILT HERE, not in ./renderer.js, because it has
   nothing to do with the renderer: the pixel-ratio policy is per-DISPLAY and
   is read at renderer construction, while this one describes what THIS
   MACHINE was doing last visit and is only ever consulted by the governor.
   Built under the same `?pr=` guard as the governor itself: a pinned ratio
   means no governor, and a governor that does not exist has no cadence to
   steer. */
const cpuReliefPolicy = PIN_PR === null ? createCpuReliefPolicy() : null;
if (PIN_PR === null)
  addAnimator('perf-governor', createAdaptiveResolution({
    renderer,
    policy: pixelRatioPolicy,
    /* THE CPU-RELIEF MEMORY (./performance.js) and the frame loop it steers
       (./animation.js). A machine whose main thread — not its display — is
       what misses the budget is classified by the governor and answered HERE,
       by lowering the frame cadence, never by dropping this display's pixel
       ratio: the ratio is a GPU lever, and a CPU-bound desktop that loses its
       crispness to a slow tick has paid the wrong price. Both halves are
       optional additions: a page with neither behaves exactly as before. */
    cpuPolicy: cpuReliefPolicy,
    onCpuBound: (level) => animationLifecycle.setReliefSource(() => level),
    syncSizes: viewport.sync,
    canSample: animationLifecycle.canSampleFrame,
    calibrateAt: intro > 0 ? intro + 1.4 : 2.5,
    // The macro shot stays visible through calibration. Reallocating
    // its targets here drops a frame and wipes the rim's TAA history.
    saveCalibrationOnly: macroEntry && deferIntro,
    /* WHEN THE FRAME TIMES START MEANING SOMETHING. The shared clock starts
       here, at createScene — but the prelude has been carrying the page since
       long before that and the mushroom is still arriving, so the seconds
       after this point are the cost of BUILDING the page, not of drawing it.
       The calibration must not read them: measured, that window's frames run
       17-83 ms against a 20 ms budget, and the verdict is remembered for this
       display forever (evidence/r12-stutter §5, and CAL_SAMPLE_WINDOW in
       ./performance.js). The intro's release is the honest start line — it is
       also the workload CAL_PROJECTION was tuned against, and it is what
       `intro + 1.4`, "the callout power-up", always meant to be measured from.
       A page with no intro to wait for (?nointro, a skipped or frozen entry)
       has no boot window to sit out and settles immediately. */
    bootSettled: () => introApi.started || introApi.complete || intro <= 0,
    introComplete: () => introApi.complete || intro <= 0,
    // A late journey may still be loading while growth runs.
    canStep: () => introApi.complete && globalThis.journey?.atRest !== false,
  }));

/* REST CADENCE (2026-11-11 — mobile stability; ./rest-cadence.js has the
   why). On a touch device the composer draws every other frame after a rest
   with no input, and holds its frame while the menu panel covers the scene;
   any touch, key or wheel restores full rate on that frame. Wired here,
   beside the governor, for the same reason the governor's canStep is: this
   file owns the frame loop, and the at-rest predicate is the journey's
   published one (journey.js isAtRest). The cover test names the journey's
   menu panel (.j-menu, journey/site.css) — the one overlay that is opaque
   and nearly full-width on a phone. PAGE-lifetime: capture-phase, passive
   listeners, never taken back off. Never under ?capture. */
if (!CAPTURE) {
  const coarseQuery = typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)') : null;
  const cadence = createRestCadence({
    now: () => performance.now(),
    coarse: () => !!(coarseQuery && coarseQuery.matches),
    atRest: () => !!(globalThis.journey && globalThis.journey.atRest === true),
    covered: () => {
      const menu = document.querySelector('.j-menu.open');
      return !!menu && menu.getBoundingClientRect().width >= visibleSize().width * 0.85;
    },
    frozen: () => animationLifecycle.isFrozen(),
  });
  for (const type of ['pointerdown', 'pointermove', 'touchstart', 'wheel', 'keydown']) {
    addEventListener(type, cadence.input, { capture: true, passive: true });
  }
  animationLifecycle.setCadenceSource(cadence.frame);
}

/** Input policy (M5 — replaces the page's DOM event shield, which was the
 *  same reach-in class as buffer overwrites, aimed at input). Two modes:
 *
 *    'free'    — the library default: OrbitControls fully interactive, the
 *                original hero-page behaviour (?free=1 keeps this).
 *    'journey' — user orbit/zoom/pan are off AT THE SOURCE
 *                (enableRotate/enableZoom/enablePan): OrbitControls' own
 *                handlers bail before claiming the gesture or calling
 *                preventDefault, so wheel/drag over the canvas fall through
 *                to the page (the journey's scroll surface), while the tap
 *                handler — a sibling listener with its own <=400 ms / <=7 px
 *                tap discrimination, the same numbers the old shield
 *                replayed — still receives every pointer pair, and DOM
 *                links/nav are untouched.
 *
 *  Deliberately NOT controls.enabled: the director toggles that as camera
 *  ownership moves (journey/director.js), and the two concerns must stay
 *  orthogonal — policy gates USER gestures whichever layer owns the camera. */
function setInputPolicy(mode) {
  const free = mode !== 'journey';
  controls.enableRotate = free;
  controls.enableZoom = free;
  controls.enablePan = free;
  // OrbitControls sets `touch-action: none` on the canvas at construction.
  // In journey mode its gesture handlers (rotate/zoom/pan) are disabled
  // anyway, so that `none` was doing nothing except blocking the browser's
  // pinch-zoom — an accessibility violation (WCAG 1.4.4). Restore one-finger
  // panning plus pinch-zoom here; in free mode OrbitControls owns the
  // gestures again, so `none` returns.
  //
  // `manipulation` is pan-x pan-y pinch-zoom: both axes, so a magnified page
  // can be panned from over the canvas, and no double-tap-to-zoom.
  renderer.domElement.style.touchAction = free ? 'none' : 'manipulation';
}

// ---- easing used by the view tween below ----
function _cubicInOut(x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }

/** Stop the responsive camera ease without changing the camera's current
 *  pose. The journey uses this when a navigation flight takes ownership in
 *  the middle of a resize: the flight has already banked the visible pose as
 *  its origin, so snapping the resize to either endpoint here would create a
 *  discontinuity. Returns whether there was an ease to stop. */
function cancelViewTransition() {
  return animators.delete('view-tween');
}

/** Recompose the camera for a different viewport regime (responsive
 *  breakpoints), or as the starting point for any future scripted camera
 *  move. `seconds = 0` (default) snaps immediately, exactly as before.
 *  `seconds > 0` eases camera.position, controls.target, and camera.fov
 *  from their current values to the new ones via a temporary 'view-tween'
 *  animator (cubic in-out), which removes itself when the tween finishes.
 *  Calling setView again — snap or tween — always cancels a tween already
 *  in flight, so the last call wins. */
function setView({ panX: p = 0, camY: cy = 2.05, camZ: cz = 8.8, targetY: ty = 2.5, fov: f = 38 } = {}, seconds = 0) {
  cancelViewTransition(); // a fresh call always supersedes an in-flight tween

  { const vp = visibleSize(); camera.aspect = vp.width / vp.height; }
  applyViewEase(); // a toolbar ease in progress keeps its own aspect
  camera.updateProjectionMatrix();

  const targetPos = new THREE.Vector3(0.15 + p, cy, cz);
  const targetTgt = new THREE.Vector3(p, ty, 0);

  if (seconds <= 0) {
    camera.fov = f;
    camera.updateProjectionMatrix();
    camera.position.copy(targetPos);
    controls.target.copy(targetTgt);
    controls.update();
    return;
  }

  const startPos = camera.position.clone();
  const startTgt = controls.target.clone();
  const startFov = camera.fov;
  const fovChanged = startFov !== f;
  let elapsed = 0;

  addAnimator('view-tween', (t, dt) => {
    elapsed += dt;
    const e = _cubicInOut(Math.min(1, elapsed / seconds));
    camera.position.lerpVectors(startPos, targetPos, e);
    controls.target.lerpVectors(startTgt, targetTgt, e);
    if (fovChanged) {
      camera.fov = startFov + (f - startFov) * e;
      camera.updateProjectionMatrix();
    }
    controls.update();
    if (e >= 1) animators.delete('view-tween');
  });
}

// A single subscriber, not a list: the one thing that needs to know the
// picture has come back is the ride's input model, and a list would invite
// registrations nobody can enumerate at the one moment it fires.
let renderResumeHook = null;

// =====================================================================
// 13. PUBLIC API — the object returned by createScene()
// =====================================================================
const sceneApi = {
  openingCap: { start: GROWTH.gills[0], end: GROWTH.dome[1], height: CAP_Y + CAP_H },
  /** The THREE.Scene root — everything else here is also reachable through it. */
  scene,
  /** The THREE.PerspectiveCamera driving the view. */
  camera,
  /** The THREE.WebGLRenderer attached to `container` (or document.body). */
  renderer,
  /** UNMASKED_RENDERER_WEBGL, read once at context construction (see the
   *  GPU'S NAME note in organism/renderer.js). '' when the probe is
   *  unavailable. Its one consumer is journey preparation's
   *  software-rasteriser test, which must NOT re-read it mid-load: the same
   *  two GL calls cost 413 ms of the entry when the command queue is deep. */
  rendererName,
  /** The THREE.EffectComposer (render pass + bloom + output) — render through this, not `renderer`. */
  composer,
  sceneTarget,
  /** The OrbitControls instance attached to `camera`. */
  controls,
  /** Project a WORLD point to NDC through the camera's projection with the TAA
   *  jitter taken back out — the same contract as `Vector3.project(camera)`
   *  (mutates and returns the vector). Anything pinning DOM to a world point
   *  must use this rather than `project()`: the raw matrix carries a per-frame
   *  sub-pixel Halton offset that renders correctly but measures wrong. See
   *  the STEADY PROJECTION note above taaFrame() for the measured budget. */
  steadyProject,
  /** Top-level scene-graph groups, for anything that wants to target one part of the specimen —
   *  e.g. a scroll-driven dive that moves the camera through `groups.ground` toward the roots. */
  setGroundEntryLead(seconds) {
    // The macro shot already has a living network. Let the wider web
    // emerge around it at the same pace even after a long loading pause.
    groundEntryLead.value = macroEntry ? .6 : Math.max(0, Number(seconds) || 0);
  },
  /** The outward ground crawl's time-ramp (momentum(k), 0 = linear). A live
   *  composition preview re-publishes it; the shader bends TIME, never the
   *  geometric reach, so the fingers keep their order and shape. */
  setGroundRamp(k) {
    groundRamp.value = Math.max(0, Math.min(0.95, Number(k) || 0));
    return groundRamp.value;
  },
  groups: {
    mushroom, stem: stemGroup, sway: swayGroup, ground: groundGroup,
    spores: sporePts,
    // Macro entry lights the ambient dust. Other entries have a dedicated field.
    heroField: heroSporeField?.points ?? openingDust,
  },
  /** Place the hero ground's seeded ADOS junction at an x/z world target.
   *  Passing null restores the undisturbed hero web. The local attachment
   *  weights keep its full polygon/spokes together and feather only the
   *  surrounding network back to its planted position. */
  setGroundAdosTarget(world) {
    if (!world || !ctx.groundAdosNexus) {
      groundAdosDelta.value.set(0, 0, 0);
      return;
    }
    groundAdosDelta.value.set(
      world.x - ctx.groundAdosNexus.x,
      0,
      world.z - ctx.groundAdosNexus.z,
    );
  },
  /** Quiet only the hero floor's line/ribbon carriers behind Purpose chrome.
   * Coordinates use drawing-buffer pixels, matching gl_FragCoord. */
  setGroundNavPocket({ x = 0, y = 0, halfWidth = 1, halfHeight = 1, amount = 0 } = {}) {
    groundNavPocketPx.value.set(x, y, halfWidth, halfHeight);
    groundNavPocketAmount.value = Math.max(0, Math.min(1, Number(amount) || 0));
  },
  /** Read-only copy used by visual regression probes. */
  groundAdosPlacement() {
    const source = ctx.groundAdosNexus;
    return source && source.clone().add(groundAdosDelta.value);
  },
  /** Key measurements of the cap/stem geometry (world units), useful for framing a camera move
   *  against the specimen's actual shape rather than guessed constants. */
  consts: { CAP_Y, CAP_R },
  groundY, soundscape,
  landingPulseSec: () => landingPulseSec,
  /** Release-relative seconds at which the drawn plume finishes, from the
   *  authored schedule — the transport's tail bound (see B4). */
  plumeEndSeconds,
  /** The composition's desktop shift rule, re-exported so main.js's opening
   *  solve and the canvas entry read the SAME eligibility test and the same
   *  numbers as this module's own framing. */
  desktopShift,
  /* THE SHADOW EVALUATORS ARE GONE (2026-12-20). `applyLandingAt()` and
     `applySporesAt()` existed so the ?tune=1 transport could state a frame of
     its own, and they were a THIRD writer of the same state beside
     `beforeRender` and `intro-draw` — three evaluators, three orders. There is
     now ONE ordered evaluator, `beforeRender`, deriving camera → landing →
     plume from `introApi.growthProgress` / `introApi.growthSeconds` every
     frame; a seek moves that clock (`intro.seekToSeconds`) and the frame
     follows. `updateCameraMatrices()` went with them: it only existed to
     re-derive the projection after the transport's own `setView`, which the
     renderer's render() does anyway. */
  /** Rebuild the camera's world and projection matrices at the current pose.
   *  A caller that has just moved the camera on its own path can use this to
   *  project against the SAME lens the renderer will use this frame. */
  updateCameraMatrices() {
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    return true;
  },
  /** The rendered plume progress, for the tuning inspection handle. */
  sporeDrawU: () => sporeDrawU.value,
  /** Ease a highlighted region ('spores' | 'stem' | 'ground') toward on/off; unknown names are ignored. */
  setHighlight: highlights.setHighlight,
  /** Start the touch wave from an arbitrary WORLD point — the same single wave
   *  the pointer tap above plants, exposed so a caller outside this module can
   *  answer in the specimen's own language instead of inventing a second one.
   *  `profile` is uPulseP verbatim: [wave speed, range falloff, amplitude];
   *  omit it to keep whatever the last trigger set. This single pointer wave
   *  REPLACES the previous pointer ring. Authored chapter introductions
   *  have independent slots via welcomeFrom below. */
  pulseFrom(world, profile) {
    if (!world) return;
    pulseC.value.copy(world);
    pulseT.value = 0;
    if (profile && profile.length === 3) pulseP.value.set(profile[0], profile[1], profile[2]);
  },
  /** Two independent authored introduction waves; taps remain on pulseFrom. */
  welcomeFrom(world, profile, slot, delay = 0) {
    if (!world || (slot !== 0 && slot !== 1)) return;
    welcomeUniforms[`uWelcomeC${slot}`].value.copy(world);
    welcomeUniforms[`uWelcomeP${slot}`].value.fromArray(profile);
    welcomeUniforms.uWelcomeT.value.setComponent(slot, -Math.max(0, delay));
  },
  /** QA: signed shader ages, including the authored delay. */
  welcomeAges() { return welcomeUniforms.uWelcomeT.value.toArray(); },
  /** Recompose the camera (panX/camY/camZ/targetY/fov). seconds=0 snaps; seconds>0 eases via a
   *  cancellable 'view-tween' animator — see the setView JSDoc above for full behavior. */
  setView,
  /** Cancel a live responsive camera ease at its currently presented pose.
   *  Kept separate from setView(), whose zero-duration form snaps to a target. */
  cancelViewTransition,
  /** Register a per-frame callback `fn(t, dt)` run every frame before the composer renders;
   *  returns an unregister function. This is the hook a scroll-driven camera dive should use. */
  addAnimator,
  /** Input policy: 'journey' disables user orbit/zoom/pan at the source (taps and DOM stay
   *  live); 'free' (default) is the fully interactive hero behaviour. See setInputPolicy above. */
  setInputPolicy,
  /** The entry choreography handle (organism/intro.js). `start()` releases a
   *  deferred empty frame; `accelerate()` fast-forwards a running intro. */
  intro: introApi,
  /** Freeze the frame loop's shared clock (M5, ?capture=): every animator
   *  sees t = `seconds` and dt = 0 until released, and the TAA jitter holds
   *  one sample, so the whole scene — sway, drift, shimmer, chapter phases —
   *  parks at one deterministic phase and renders pixel-stable frames.
   *  `freezeTime(0)` freezes at the t = 0 phase; `freezeTime(null)` resumes
   *  live time (no dt spike — the raw clock keeps being tracked). */
  freezeTime: animationLifecycle.freezeTime,
  /** Gate the composer without stopping the frame loop: `false` skips the
   *  per-frame render, `true` resumes it. The one caller is main.js's WebGL
   *  context-loss pair — rendering into a lost context buys nothing and costs
   *  a full frame each time. The clock, the animators and the rAF cadence are
   *  deliberately left alone; organism/animation.js's gate carries the
   *  measurement behind that choice. */
  setRenderEnabled(on) {
    animationLifecycle.setRenderEnabled(on);
    // Fired on the RESUME edge only, and before the resumed frame renders:
    // the subscriber's job is to decide what happens to input that was in
    // flight when the picture stopped, and it has to have decided by then.
    if (on && renderResumeHook) renderResumeHook();
  },
  /** Subscribe to the resume edge of setRenderEnabled() — the moment the
   *  scene starts painting again after a stretch the visitor watched nothing
   *  through. Pass null to unsubscribe. One subscriber; a second call
   *  replaces the first. */
  setRenderResumeHook(fn) {
    renderResumeHook = typeof fn === 'function' ? fn : null;
  },
  /** Drop the TAA accumulation history so the next rendered frame starts a
   *  fresh average instead of blending against whatever the pass last held.
   *  A restored WebGL context has lost the history texture's CONTENTS but not
   *  its dimensions, and only `setSize` clears `validHistory` — so this calls
   *  it at the size already in force, which the vendored render target treats
   *  as a no-op apart from the flag (it disposes only when a dimension
   *  actually changes). Deliberately narrower than `viewport.sync()`, which
   *  also resizes the scene, post and bloom targets. */
  invalidateFrameHistory() {
    const db = renderer.getDrawingBufferSize(_taaDb);
    animationLifecycle.invalidateFrame();
    taaPass.setSize(db.width, db.height);
  },
  /** The spore SYSTEM handle (merge doc §3) — the same dots as
   *  `groups.spores`, plus `shedSpores` and the driver seat: a journey
   *  chapter claims it with `setDriver({ exits })` and passes per-frame
   *  intent through the returned handle's `drive()`. Unclaimed
   *  (driver: null) the seat does nothing by construction and the ambient
   *  drift is byte-identical to the frozen hero. */
  spores: sporeSys,
};

// Install the dormant Equip uniforms before the first shader warm-up.
// Otherwise a late chapter build recompiles the visible plume mid-sway.
capOcclusionFor(sceneApi);
return sceneApi;
} // end createScene
