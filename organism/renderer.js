import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { createPixelRatioPolicy } from './performance.js';
import { visibleSize } from '../visible-viewport.js';

// Only the scene needs the multisampled target. Start every frame (including
// warm draws) with that target bound for reading by the post-processing chain.
export function pinSceneTarget(composer) {
  composer.readBuffer = composer.renderTarget1;
  composer.writeBuffer = composer.renderTarget2;
}

// RenderPass has already resolved the antialiased scene. Bloom's last
// operation adds the same colour to every sample of a pixel. On Three's
// explicit-blit path, add it to the resolved colour directly and save a
// second full-size 4x blend and resolve. The private framebuffer is only a
// capability check. Implicit resolve, masked passes and other renderer
// versions can keep the standard path. No new targets or GL queries.
export class SceneBloomPass extends UnrealBloomPass {
  render(renderer, writeBuffer, readBuffer, dt, maskActive) {
    const samples = readBuffer.samples;
    if (!maskActive && !this.renderToScreen && samples > 0
        && renderer.properties?.get(readBuffer)?.__webglMultisampledFramebuffer) {
      try {
        readBuffer.samples = 0;
        return super.render(renderer, writeBuffer, readBuffer, dt, maskActive);
      } finally {
        readBuffer.samples = samples;
      }
    }
    return super.render(renderer, writeBuffer, readBuffer, dt, maskActive);
  }
}

// Three updates the entire tree before it checks visibility. Purpose alone
// has over 500 objects. Limit the automatic render-time traversal to painted
// branches. Explicit updates for projections, picks and warm draws still use
// Three's normal methods. Force the whole branch current on its first draw.
export function renderSceneFrame(scene, composer) {
  const auto = scene.matrixWorldAutoUpdate;
  try {
    if (auto && scene.matrixAutoUpdate && !scene.parent) {
      scene.updateWorldMatrix(false, false);
      for (const root of scene.children) {
        if (root.visible || !root.isGroup) root.updateMatrixWorld(true);
      }
      scene.matrixWorldAutoUpdate = false;
    }
    composer.render();
  } finally {
    scene.matrixWorldAutoUpdate = auto;
    pinSceneTarget(composer);
  }
}

// The temporal blend has just read the old history and written its successor.
// EffectComposer swaps after the pass. Put the old history on the read side
// now, so the swap makes it the next pass's scratch buffer. The grade can
// then use a single-sample target without overwriting next frame's history.
export function keepTemporalFrame(composer, pass, blended) {
  composer.renderTarget2 = pass.history;
  composer.readBuffer = pass.history;
  pass.history = blended;
  pass.validHistory = true;
}

export function createRendererSetup({ panX, container, camY, camZ, targetY, camAzimuth, bg, fov, pinPr }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(bg);
  const FOG_NEAR = 7.0, FOG_FAR = 20;
  scene.fog = new THREE.Fog(bg, FOG_NEAR, FOG_FAR);

  // Sized to the VISIBLE viewport (../visible-viewport.js), never innerHeight:
  // on iOS that can report the large viewport, 142 px taller than the screen.
  const view = visibleSize();
  const camera = new THREE.PerspectiveCamera(fov, view.width / view.height, 0.1, 100);
  const az = camAzimuth * Math.PI / 180;
  camera.position.set(0.15 + panX + Math.sin(az) * camZ, camY, Math.cos(az) * camZ);

  /* NO MULTISAMPLED CANVAS (2026-11-11 — mobile stability). The canvas only
     ever receives the composer's last full-screen pass (OutputPass); every
     scene draw goes into the composer's own 4x target (organism.js), whose
     comment already says the canvas's antialiasing is bypassed. A full-screen
     pass covers every sample of every pixel with one value, so a 4x canvas
     resolves to exactly the single-sampled picture — and costs a 4x colour
     plus a 4x depth buffer the size of the screen (~40 MB at a phone's 2x
     DPR) and a resolve every frame, for nothing.
     NO CANVAS DEPTH BUFFER EITHER (2026-11-12), for the same reason: the
     full-screen pass that reaches the canvas does not depth-test, and every
     scene draw (the warm-ups included) binds an offscreen target. Measured
     at 2924x1454 that is a 17 MB depth/stencil buffer nothing read. */
  const renderer = new THREE.WebGLRenderer({ antialias: false, depth: false, powerPreference: 'high-performance' });
  const pixelRatioPolicy = createPixelRatioPolicy(pinPr);
  // setPixelRatio also resizes the backing buffer. Do it while the
  // canvas still has its small default dimensions.
  renderer.setPixelRatio(pixelRatioPolicy.initial);
  renderer.setSize(view.width, view.height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  /* NO SYNCHRONOUS SHADER-ERROR CHECK IN PRODUCTION (2026-10-03 — load lag).
     three.js's default reads getProgramInfoLog/getShaderInfoLog on every
     program it links, and those calls wait for the compile to FINISH — they
     turn KHR_parallel_shader_compile back into a blocking compile, which is
     what the boot-time warm-up exists to avoid. Profiled on a cold load:
     178 ms of main thread inside those two calls through the entrance.
     ?debug=1 (the page's existing error-channel flag) turns the check back
     on for anyone hunting a shader bug. */
  if (renderer.debug) {
    renderer.debug.checkShaderErrors = typeof location !== 'undefined'
      && /[?&]debug=1(?:&|$)/.test(location.search);
  }
  (container || document.body).appendChild(renderer.domElement);

  /* THE GPU'S NAME, READ HERE BECAUSE HERE IS THE ONLY PLACE IT IS FREE.
     journey/boot's prepareGpu needs it for one test — is this a software
     rasteriser, in which case the hidden warm draws must be skipped — and it
     used to read it itself, four seconds into the load. Both halves of that
     read (`getExtension('WEBGL_debug_renderer_info')` and the
     `getParameter(UNMASKED_RENDERER_WEBGL)` behind it) are SYNCHRONOUS
     round-trips to the GPU process, so each one parks the main thread for
     however deep the command queue happens to be. Measured on a cold
     1440x900 load with the prelude flowing (evidence/r12-stutter §3, class C):
     228 ms + 185 ms = 413 ms of the entry spent asking what kind of GPU this
     is. Read at context construction the queue is empty and the same two
     calls cost ~0 — the answer is a property of the machine and never
     changes, so the only question was where to stand when asking.
     Guarded for the fake renderer the contract suites construct, which has no
     getContext(); an unavailable name reads as '' exactly as the old
     expression did when the extension was missing. */
  let rendererName = '';
  try {
    const gl = typeof renderer.getContext === 'function' ? renderer.getContext() : null;
    const info = gl && gl.getExtension ? gl.getExtension('WEBGL_debug_renderer_info') : null;
    if (gl && info) rendererName = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) || '');
  } catch { rendererName = ''; } // a refused probe is not a reason to refuse a page

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(panX, targetY, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 3.5;
  controls.maxDistance = 18;
  controls.maxPolarAngle = Math.PI * 0.58;
  controls.update();

  // R04 — this file constructs exactly two disposable resources: the
  // WebGLRenderer's GPU context and the OrbitControls' DOM listeners
  // (see docs/code-health/evidence/2026-08-21-elegance-run-01/r04/
  // CHARACTERIZATION.md — Scene/Color/Fog/PerspectiveCamera hold no GPU
  // handle and three.js gives them no dispose()). Nothing disposed either
  // one before this. `dispose()` is the one named, idempotent owner of
  // both, plus the one DOM mutation this file itself performs (the
  // appendChild two lines above `controls` — reversed symmetrically here,
  // only if the canvas is still where this file put it). Not yet called by
  // any caller (organism/organism.js is forbidden to this order) — same
  // posture as R01's addAnimator handle and R02's teardown(): the capability
  // is built and proven safe: idempotent, safe before any call.
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    controls.dispose();
    renderer.dispose();
    if (renderer.domElement && renderer.domElement.parentNode) {
      renderer.domElement.parentNode.removeChild(renderer.domElement);
    }
  }

  return { scene, camera, renderer, controls, pixelRatioPolicy, FOG_NEAR, FOG_FAR, rendererName, dispose };
}

/**
 * Own the one invariant that keeps a resolution change from tearing: the
 * window, the renderer, and every size-dependent consumer agree, in that
 * order, on every event that can move any of them.
 *
 * TWO SIZE SPACES, AND MIXING THEM IS THE HAZARD. The visible viewport
 * (../visible-viewport.js — the one definition; innerWidth/innerHeight
 * wherever the screen and the layout viewport agree) is in CSS pixels; the drawing buffer is those times the pixel ratio. A
 * consumer tuned in CSS pixels (a bloom radius is a perceived glow width)
 * must be given the CSS size, and a consumer indexing real texels (a render
 * target, a TAA history, a shader's `uRes`) must be given the buffer size.
 * The buffer size is therefore read back FROM the renderer after `setSize`
 * rather than computed here — the renderer applies its own clamping, so its
 * answer is the only authoritative one — and handed to `onSize` alongside the
 * CSS size, so no consumer has to re-derive either and get the space wrong.
 *
 * `sync()` DELIBERATELY DOES NOT TOUCH THE CAMERA. Its two callers want
 * different things: a window resize genuinely changes the aspect ratio, while
 * a pixel-ratio change (the adaptive governor in ./performance.js) re-allocates
 * every buffer at the SAME aspect. Folding `camera.aspect` into `sync()` would
 * make the governor rebuild a projection matrix that did not move — and doing
 * that mid-flight is how a TAA history gets invalidated for no reason. So the
 * camera update lives on the resize path only, above `sync()`, where the aspect
 * has actually changed.
 *
 * @param {object}   deps
 * @param {object}   deps.renderer  The WebGLRenderer to size.
 * @param {object}   deps.camera    Perspective camera whose aspect tracks the window.
 * @param {function} deps.onSize    Called with `(drawingBuffer, cssWidth, cssHeight)`
 *        after the renderer is sized, to bring every other size-dependent
 *        consumer into agreement. Runs on both paths, always after `setSize`.
 * @returns {{sync: function, resize: function}} `sync` for a pixel-ratio change,
 *        `resize` for a window change. THIS FACTORY ATTACHES NO LISTENER: the
 *        window hook is page-lifetime and belongs where the page-lifetime
 *        register can see it, so the caller registers `resize` itself (see the
 *        createScene lifetime classification in ./organism.js). Sizing policy
 *        lives here; the registration decision does not.
 */
export function createViewportSync({ renderer, camera, onSize }) {
  const logical = new THREE.Vector2();
  function sync() {
    const { width, height } = visibleSize();
    // Three's setPixelRatio already resized the drawing buffer. Reassigning
    // canvas.width/height a second time would clear and reallocate it again.
    renderer.getSize(logical);
    if (logical.x !== width || logical.y !== height) renderer.setSize(width, height);
    onSize(renderer.getDrawingBufferSize(new THREE.Vector2()), width, height);
  }
  function resize() {
    const { width, height } = visibleSize();
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    sync();
  }
  return { sync, resize };
}
