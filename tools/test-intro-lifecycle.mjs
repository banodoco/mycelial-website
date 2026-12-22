// Intro lifecycle and behavior contract.
//
// The scene-visible CHOREOGRAPHY is compared frame-for-frame with the pinned
// shipped implementation, as are the clamping, draw-key and clip states the
// local clock must leave alone. The draw-WINDOW table is the one field that
// pin cannot own: the approved leftmost-edge cap wave re-cut it after
// RUN_START_SHA, so it is pinned on its own approved values (APPROVED_WINDOWS).
// The replacement contract is stricter about scope: acceleration may transform
// intro-local elapsed time, but must never replace or define the realm-wide
// performance.now.
//
// THE PAINTED PROGRESS IS RAW ELAPSED TIME. The Part-A revert restored the
// origin/main intro, which carries no second transform between the local
// clock and the picture, so the traces below ARE momentum(x, 0) at every
// frame and the scene-state oracle compares them directly.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DEFAULTS as tuning } from '../journey/boot/tune.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(HERE, '..');
const THREE_URL = pathToFileURL(join(REPO_ROOT, 'vendor/three/three.module.js')).href;
const FLAGS_URL = pathToFileURL(join(REPO_ROOT, 'flags.js')).href;
const RUN_START_SHA = '742b8b8cfff7e1a64e6f80d81c51e26d86c759c7';
// HEAD before the slow macro pacing change. Pin both clock and animator so
// the comparison keeps detecting drift after the change lands.
const MACRO_START_SHA = '7355a2e5651c5c32084c105a80cf8036eba0952e';
const STAGE_ROOT = mkdtempSync(join(tmpdir(), 'intro-local-clock-'));
process.on('exit', () => {
  try { rmSync(STAGE_ROOT, { recursive: true, force: true }); } catch { /* best effort */ }
});

const CURRENT_SOURCE = readFileSync(join(REPO_ROOT, 'organism/intro.js'), 'utf8');
const CLOCK_SOURCE = readFileSync(join(REPO_ROOT, 'organism/intro-clock.js'), 'utf8');
// Compare smooth playback with the release immediately before frame pacing.
// The historic pre-split commit was absent from the standalone website repo.
const shipped = (file, sha = RUN_START_SHA) => execFileSync('git', ['show', sha + ':organism/' + file],
  { cwd: REPO_ROOT, encoding: 'utf8' });
const BASELINE_SOURCE = shipped('intro.js');
assert.notEqual(CURRENT_SOURCE, BASELINE_SOURCE, 'the behavior oracle differs from current');
assert.match(CURRENT_SOURCE, /from '.\/intro-clock\.js'/,
  'setupIntro consumes the isolated clock owner');

const forbiddenClockWrites = [
  /\bperformance\s*\.\s*now\s*=/,
  /\bperformance\s*\[\s*['"]now['"]\s*\]\s*=/,
  /\b(?:Object|Reflect)\s*\.\s*definePropert(?:y|ies)\s*\(\s*performance\b/,
  /\bObject\s*\.\s*assign\s*\(\s*performance\b/,
];
for (const [file, source] of [
  ['organism/intro.js', CURRENT_SOURCE],
  ['organism/intro-clock.js', CLOCK_SOURCE],
]) {
  assert.ok(forbiddenClockWrites.every((pattern) => !pattern.test(source)),
    file + ' must not replace or define performance.now');
}

let loadSequence = 0;
async function loadIntro(introSource, label, clockSource = CLOCK_SOURCE) {
  assert.ok(introSource.includes("from 'three'"), label + ': three rewrite target');
  assert.ok(introSource.includes("from '../flags.js'"), label + ': flags rewrite target');
  const dir = mkdtempSync(join(STAGE_ROOT, 'load-'));
  writeFileSync(join(dir, 'intro-clock.mjs'), clockSource, 'utf8');
  // Relative specifiers are re-pointed at the repo, because the staged
  // directory holds no three vendor copy and no flags.js.
  const rewritten = introSource
    .replace("from 'three'", "from '" + THREE_URL + "'")
    .replace("from '../flags.js'", "from '" + FLAGS_URL + "'")
    .replace("from './intro-clock.js'", "from './intro-clock.mjs'");
  const file = join(dir, 'intro-' + label + '-' + loadSequence++ + '.mjs');
  writeFileSync(file, rewritten, 'utf8');
  return import(pathToFileURL(file).href);
}

const current = await loadIntro(CURRENT_SOURCE, 'current');
const baseline = await loadIntro(BASELINE_SOURCE, 'baseline', shipped('intro-clock.js'));

function makeEnvironment() {
  const state = { t: 0 };
  const writes = [];
  const baseNow = function now() { return state.t; };
  const target = {};
  Object.defineProperty(target, 'now', {
    value: baseNow,
    writable: true,
    configurable: true,
  });
  const observedPerformance = new Proxy(target, {
    set(object, property, value) {
      if (property === 'now') writes.push({ kind: 'set', value });
      return Reflect.set(object, property, value);
    },
    defineProperty(object, property, descriptor) {
      if (property === 'now') writes.push({ kind: 'defineProperty', descriptor });
      return Reflect.defineProperty(object, property, descriptor);
    },
  });

  const previousPerformance = globalThis.performance;
  const previousRaf = globalThis.requestAnimationFrame;
  const previousCaf = globalThis.cancelAnimationFrame;
  globalThis.performance = observedPerformance;

  let nextId = 1;
  let rafInvocations = 0;
  const pending = new Map();
  const cancelled = [];
  globalThis.requestAnimationFrame = (callback) => {
    const id = nextId++;
    pending.set(id, callback);
    return id;
  };
  globalThis.cancelAnimationFrame = (id) => {
    cancelled.push(id);
    pending.delete(id);
  };

  return {
    state,
    baseNow,
    writes,
    pending,
    cancelled,
    get rafInvocations() { return rafInvocations; },
    frame(animators, dtMs) {
      state.t += dtMs;
      for (const [, animator] of animators) animator(state.t / 1000, Math.min(.05, dtMs / 1000));
      const due = [...pending.values()];
      pending.clear();
      for (const callback of due) {
        rafInvocations += 1;
        callback();
      }
    },
    dispose() {
      globalThis.performance = previousPerformance;
      globalThis.requestAnimationFrame = previousRaf;
      globalThis.cancelAnimationFrame = previousCaf;
    },
  };
}

function makeGeometry(count, seed) {
  const xs = [];
  const ys = [];
  const zs = [];
  const drawn = new Array(count).fill(0);
  for (let i = 0; i < count; i++) {
    xs.push(((i * 7 + seed * 13) % 11) * 0.31);
    ys.push(((i * 5 + seed * 3) % 9) * 0.47);
    zs.push(((i * 3 + seed * 17) % 13) * 0.23);
  }
  return {
    attributes: {
      position: {
        count,
        getX: (i) => xs[i],
        getY: (i) => ys[i],
        getZ: (i) => zs[i],
      },
      aDraw: {
        needsUpdate: false,
        drawn,
        setX(i, value) { drawn[i] = value; },
      },
    },
  };
}

function makeDrawable(seed) {
  return {
    isMesh: false,
    userData: {},
    visible: true,
    geometry: makeGeometry(6, seed),
    material: {
      userData: { uWin: true },
      uniforms: {
        uWin: { value: { a: 0, b: 0, set(a, b) { this.a = a; this.b = b; } } },
        uClampY: { value: 0 },
      },
      transparent: false,
      opacity: 1,
      clippingPlanes: null,
    },
  };
}

function makeShell() {
  return {
    isMesh: true,
    visible: true,
    geometry: makeGeometry(4, 1),
    material: {
      userData: {},
      transparent: false,
      opacity: 1,
      clippingPlanes: null,
    },
  };
}

function makeScene({ intro = 5.4, deferIntro = false, stemJoinY } = {}) {
  const ground = [0, 1, 2, 3, 4, 5, 6].map(makeDrawable);
  const stemDraw = [10, 11, 12].map(makeDrawable);
  const stemShells = [makeShell()];
  const capDraw = [20, 21, 22, 23, 24, 25, 26, 27].map(makeDrawable);
  const capShells = [makeShell(), makeShell()];
  const sceneDraw = [30, 31].map(makeDrawable);
  const animators = new Map();
  const renderer = {};
  const drawU = { value: -1 };
  const ctx = {
    scene: { children: sceneDraw },
    renderer,
    mushroom: { children: [...capDraw, ...capShells] },
    stemGroup: { children: [...stemDraw, ...stemShells] },
    groundGroup: { children: ground },
    drawU,
    drawWin: (object) => object.material.uniforms.uWin,
    animators,
    addAnimator(name, animator) {
      animators.set(name, animator);
      return function removeAnimator() {
        if (animators.get(name) === animator) animators.delete(name);
      };
    },
    intro,
    deferIntro,
    stemJoinY,
    stemKey: (x, y, z) => {
      const th = Math.atan2(z, x);
      const finger = 0.50 * Math.sin(3 * th + 0.9)
        + 0.30 * Math.sin(5 * th + 2.1 + 0.9 * Math.hypot(x, z))
        + 0.20 * Math.sin(11 * th + 4.0);
      return Math.max(0, Math.min(0.985, y / 3.9 + 0.035 * finger));
    },
  };
  return {
    ctx,
    animators,
    renderer,
    drawU,
    ground,
    stemDraw,
    stemShells,
    capDraw,
    capShells,
    sceneDraw,
  };
}

function sample(scene) {
  // The stalk core is opaque from the first frame (T3.4): the stem shells no
  // longer carry a fade, so the oracle pins the choreography that does move —
  // the draw front, the cap shells, the stem lid and the animator seat.
  //
  // The lid, not `material.clippingPlanes`: the T1.1 stem clip plane retired
  // in eff175c, so that array is null on every shell and the height the
  // choreography moves lives in `uClampY`, the uniform every stem drawable
  // carries. Reading the retired array pinned a constant — it made the two
  // assertions on it below vacuous rather than wrong.
  return [
    scene.drawU.value,
    scene.capShells[0].material.opacity,
    scene.capShells[1].material.opacity,
    scene.stemDraw[0].material.uniforms.uClampY.value,
    scene.animators.has('intro-draw') ? 1 : 0,
  ];
}

const DEFAULTS = {
  intro: 5.4,
  deferIntro: false,
  dtMs: 16.6667,
  frames: 420,
  startT: 1000,
  accelAtFrame: 10,
  totalMs: 6300,
  rampMs: 480,
  teardownAtFrame: null,
};

function runScenario(setupIntro, options = {}) {
  const config = { ...DEFAULTS, ...options };
  const environment = makeEnvironment();
  const scene = makeScene(config);
  const events = [];
  const identity = [];
  let teardownRaf = null;

  try {
    environment.state.t = config.startT;
    const api = setupIntro(scene.ctx);
    identity.push(globalThis.performance.now === environment.baseNow);
    const trace = [sample(scene)];

    for (let frame = 0; frame < config.frames; frame++) {
      if (frame === config.accelAtFrame) {
        events.push(['accelerate', api.accelerate({
          totalMs: config.totalMs,
          rampMs: config.rampMs,
        })]);
        identity.push(globalThis.performance.now === environment.baseNow);
      }
      if (frame === config.teardownAtFrame) {
        const pendingBefore = [...environment.pending.keys()];
        const value = api.teardown();
        teardownRaf = {
          value,
          pendingBefore,
          invocations: environment.rafInvocations,
          cancelled: [...environment.cancelled],
        };
        events.push(['teardown', value]);
        identity.push(globalThis.performance.now === environment.baseNow);
      }
      environment.frame(scene.animators, config.dtMs);
      identity.push(globalThis.performance.now === environment.baseNow);
      trace.push(sample(scene));
    }

    const drawables = scene.ground.concat(
      scene.stemDraw,
      scene.capDraw,
      scene.sceneDraw,
    );
    const result = {
      scene,
      trace,
      events,
      identity,
      writes: environment.writes.slice(),
      pending: environment.pending.size,
      cancelled: environment.cancelled.slice(),
      rafInvocations: environment.rafInvocations,
      teardownRaf,
      windows: drawables.map((drawable) => {
        const value = drawable.material.uniforms.uWin.value;
        return [value.a, value.b];
      }),
      clampY: scene.stemDraw.map((drawable) =>
        drawable.material.uniforms.uClampY.value),
      aDraw: scene.ground.concat(scene.stemDraw).map((drawable) =>
        drawable.geometry.attributes.aDraw.drawn.slice()),
      localClipping: scene.renderer.localClippingEnabled,
    };
    if (config.teardownAtFrame !== null) result.secondTeardown = api.teardown();
    return result;
  } finally {
    environment.dispose();
  }
}

/* THE DRAW WINDOWS, PINNED ON THEIR OWN APPROVED VALUES — in the order the
   oracle samples them (the seven ground children, the three stalk drawables,
   the eight cap drawables, then the two scene drawables). The shipped baseline
   at RUN_START_SHA still owns the frame-for-frame trace above and the clamp /
   draw-key / clip parity below, but it predates the approved leftmost-edge cap
   wave, so its own window table is the pre-wave one and cannot be the oracle
   for this one field.

   The bands are the approved ones and the offset windows are ARITHMETIC on
   them, spelled exactly as organism/intro.js spells it: `0.555 + 0.015` is
   0.5700000000000001 in doubles and `0.57` is not, and deepStrictEqual
   compares SameValue — so the pin mirrors the derivation rather than a
   decimal that looks like it. */
const APPROVED_BANDS = Object.freeze({
  rim: [0.555, 0.675],
  dome: [0.662, 0.842],
  spores: [0.780, 1.000],
});
const { rim: RIM, dome: DOME, spores: SPORES } = APPROVED_BANDS;
const APPROVED_WINDOWS = [
  // web, myc, moss points, pools — then roots, ribbon, beads
  [0.000, 0.640], [0.015, 0.640], [0.040, 0.680], [0.070, 0.680],
  [0.000, 0.420], [0.015, 0.640], [0.040, 0.680],
  // strands, then their lattice and sparks just behind the same front
  [0.050, 0.400], [0.120, 0.420], [0.160, 0.440],
  // the dome, inward from the ring: mesh, overlay, overlay points
  [DOME[0], DOME[1]], [DOME[0] + 0.018, DOME[1] + 0.020],
  [DOME[0] + 0.030, DOME[1] + 0.030],
  // outward from the throat: gills, then the core under them
  [0.370, 0.560], [0.390, 0.580],
  // the rim band and its points, then the beads along the crown
  [RIM[0], RIM[1]], [RIM[0] + 0.015, RIM[1] + 0.015],
  [DOME[0] + 0.012, DOME[1] + 0.022],
  // the air: motes while it grows, then the shed that settles last
  [0.200, 0.550], [SPORES[0], SPORES[1]],
];

function assertStaticStateParity(actual, baseline, windows, label) {
  assert.deepEqual(actual.windows, windows, label + ': draw windows');
  assert.deepEqual(actual.clampY, baseline.clampY, label + ': stem clamps');
  assert.deepEqual(actual.aDraw, baseline.aDraw, label + ': draw re-keying');
  assert.equal(actual.localClipping, baseline.localClipping, label + ': clipping');
  assert.equal(actual.windows.length, 20, label + ': window cardinality');
  assert.equal(actual.clampY.length, 3, label + ': clamp cardinality');
  assert.equal(actual.aDraw.length, 10, label + ': draw-key cardinality');
}

function assertGlobalClockUntouched(run, label) {
  assert.deepEqual(run.writes, [], label + ': no performance.now writes');
  assert.ok(run.identity.every(Boolean), label + ': performance.now identity at every seam');
}

function traceMaxDelta(actual, expected) {
  assert.equal(actual.length, expected.length, 'trace frame cardinality');
  let max = 0;
  for (let frame = 0; frame < actual.length; frame++) {
    assert.equal(actual[frame].length, expected[frame].length,
      'trace field cardinality at frame ' + frame);
    for (let field = 0; field < actual[frame].length; field++) {
      const a = actual[frame][field];
      const b = expected[frame][field];
      if (typeof a === 'number' && typeof b === 'number') {
        max = Math.max(max, Math.abs(a - b));
      } else {
        assert.equal(a, b, 'discrete trace state at frame ' + frame + ', field ' + field);
      }
    }
  }
  return max;
}

function assertTraceEquivalent(actual, expected, label) {
  const maxDelta = traceMaxDelta(actual, expected);
  assert.ok(maxDelta <= 1e-12,
    label + ': numerical drift exceeds local-clock round-off (' + maxDelta + ')');
}

const desktopCurrent = runScenario(current.setupIntro);
const desktopBaseline = runScenario(baseline.setupIntro);
assertTraceEquivalent(desktopCurrent.trace, desktopBaseline.trace,
  'desktop acceleration preserves the shipped scene trace frame-for-frame');
assertStaticStateParity(desktopCurrent, desktopBaseline, APPROVED_WINDOWS, 'desktop');
assert.equal(desktopCurrent.events[0][1], true, 'desktop acceleration engages');
assert.ok(new Set(desktopCurrent.trace.map((row) => row[0])).size > 25,
  'desktop trace genuinely traverses the draw');
assert.equal(desktopCurrent.trace.at(-1)[0], 2, 'desktop intro parks at drawU=2');
assert.ok(desktopCurrent.rafInvocations > 20, 'desktop acceleration uses a real rAF ramp');
assertGlobalClockUntouched(desktopCurrent, 'desktop success');
assertGlobalClockUntouched(desktopBaseline, 'shipped clock');

const mobileCurrent = runScenario(current.setupIntro, { rampMs: 220 });
const mobileBaseline = runScenario(baseline.setupIntro, { rampMs: 220 });
assertTraceEquivalent(mobileCurrent.trace, mobileBaseline.trace,
  'mobile acceleration preserves the shipped scene trace frame-for-frame');
assertStaticStateParity(mobileCurrent, mobileBaseline, APPROVED_WINDOWS, 'mobile');
assertGlobalClockUntouched(mobileCurrent, 'mobile success');

const unacceleratedCurrent = runScenario(current.setupIntro, { accelAtFrame: null });
const unacceleratedBaseline = runScenario(baseline.setupIntro, { accelAtFrame: null });
assertTraceEquivalent(unacceleratedCurrent.trace, unacceleratedBaseline.trace,
  'ordinary unaccelerated intro keeps the same smooth-frame timing');
assertGlobalClockUntouched(unacceleratedCurrent, 'ordinary intro');

const lateCurrent = runScenario(current.setupIntro, { accelAtFrame: 380 });
const lateBaseline = runScenario(baseline.setupIntro, { accelAtFrame: 380 });
assertTraceEquivalent(lateCurrent.trace, lateBaseline.trace,
  'late declined acceleration preserves the shipped scene trace');
assert.deepEqual(lateCurrent.events[0], ['accelerate', false],
  'acceleration declines after the choreography is complete');
assertGlobalClockUntouched(lateCurrent, 'late decline');

const zeroCurrent = runScenario(current.setupIntro, { intro: 0 });
const zeroBaseline = runScenario(baseline.setupIntro, { intro: 0 });
assert.deepEqual(zeroCurrent.trace, zeroBaseline.trace, 'intro=0 behavior remains identical');
assert.deepEqual(zeroCurrent.events[0], ['accelerate', false], 'intro=0 cannot accelerate');
assertGlobalClockUntouched(zeroCurrent, 'intro=0');

// Exercise the real plume uniform with the macro entry's paint barrier and
// the scene's 50 ms dt clamp, up to the normal handoff's 7.6 s deadline.
const organism = readFileSync(join(REPO_ROOT, 'organism/organism.js'), 'utf8');
const sporeWriter = organism.match(/function writeSporeDrawAt\(s\) \{[\s\S]*?\n\}/)[0];
const makeSporeWriter = new Function('introApi', 'intro', 'GROWTH', 'drawU', 'sporeDrawU',
  'let sporeRevealSec = -1; return ' + sporeWriter);
function makeMacro(module, warmup = 0) {
  const scene = makeScene({ intro: tuning.growthDur, deferIntro: true });
  scene.ctx.macroEntry = true;
  const api = module.setupIntro(scene.ctx);
  const spores = { value: 0 };
  const paint = makeSporeWriter(api, scene.ctx.intro, module.GROWTH, scene.drawU, spores);
  let t = 0;
  function advance(dt) {
    const previous = api.growthSeconds;
    t += dt;
    scene.animators.get('intro-draw')?.(t, Math.min(.05, dt));
    paint(api.growthSeconds);
    api.didRender();
    return api.growthSeconds - previous;
  }
  for (let frame = 0; frame < 8 && warmup; frame++) advance(warmup);
  assert.ok(api.start());
  return { scene, api, spores, advance };
}

const macroBaseline = await loadIntro(shipped('intro.js', MACRO_START_SHA), 'macro-baseline',
  shipped('intro-clock.js', MACRO_START_SHA));
function macroTrace(module, fps, warm, hitch = false) {
  const { scene, api, spores, advance } = makeMacro(module, warm ? 1 / fps : 0);
  const trace = [];
  for (let frame = 0; frame < 7.6 * fps; frame++) {
    advance(hitch && frame === fps ? .2 : 1 / fps);
    trace.push([...sample(scene), api.growthSeconds, api.growthProgress, spores.value]);
  }
  assert.ok(api.complete);
  return trace;
}
for (const fps of [30, 45, 60, 75, 90, 120]) {
  for (const warm of [false, true]) {
    for (const hitch of fps === 60 ? [false, true] : [false]) {
      const maxDelta = traceMaxDelta(macroTrace(current, fps, warm, hitch),
        macroTrace(macroBaseline, fps, warm, hitch));
      assert.equal(maxDelta, 0, `${fps} fps macro drift (warm=${warm}, hitch=${hitch})`);
    }
  }
}

for (const [dt, frames, gap] of [[.1, 16, .2], [.1, 16, 20], [.05, 13, 20], [.05, 14, .2]]) {
  const { advance } = makeMacro(current);
  for (let i = 0; i < frames; i++) {
    const step = advance(dt);
    if (dt === .05) assert.ok(step <= .032 + 1e-12, 'nominal 50 ms keeps the opening ramp');
    if (dt === .1 && i === frames - 1) assert.ok(step > .09, 'steady 10 fps established');
  }
  const limit = dt === .05 ? .032 : .05;
  assert.ok(advance(gap) <= limit + 1e-12, `${gap}s after ${frames} × ${dt}s must stay bounded`);
  if (gap === 20) {
    for (let i = 0; i < 2; i++) {
      assert.ok(advance(.1) <= .05 + 1e-12, 'suspension resets cadence history');
    }
    assert.ok(advance(.1) > .09, 'three new slow intervals restore normal pacing');
  }
}

{
  const { api, advance } = makeMacro(current, .1);
  advance(.1);
  assert.ok(advance(.1) > .09);
  api.pause();
  assert.equal(advance(20), 0);
  api.resume();
  assert.ok(advance(.1) <= .05 + 1e-12, 'explicit resume discards pre-pause cadence');
}

const slowRates = Array.from({ length: 11 }, (_, i) => [5 + i]);
for (const rates of [...slowRates, [5, 5, 10], [30], [60], [120]]) {
  const fps = rates.join('/');
  const { api, spores, advance } = makeMacro(current);
  let t = 0, first = 0, full = 0;
  let plume = 0;
  const [start, end] = current.GROWTH.spores;
  for (let frame = 0; ; frame++) {
    const dt = 1 / rates[frame % rates.length];
    t += dt;
    if (t > 7.6 + 1e-12) break;
    const step = advance(dt);
    if (frame === 0) assert.equal(api.growthSeconds, 0);
    assert.ok(step >= 0 && step <= dt + 1e-12);
    // The full 4,200-point plume shares this reveal window. Clamp the final
    // parked value (2) to its end before measuring the 2/3-speed reveal.
    const next = Math.max(0, Math.min(end, spores.value) - start);
    assert.ok(next >= plume && next - plume <= dt / (1.5 * tuning.growthDur) + 1e-12,
      `${fps} fps must reveal the plume progressively, including its final frame`);
    plume = next;
    if (!first && plume > 0) first = t;
    if (!full && spores.value === 2) full = t;
  }
  assert.ok(first > 0 && full > first, `${fps} fps must progressively reveal the plume by handoff`);
  assert.ok(api.complete, `${fps} fps must finish the intro by handoff`);
  console.log(`${fps} fps: spores start at ${first.toFixed(3)}s, full at ${full.toFixed(3)}s`);
}

{
  const environment = makeEnvironment();
  const scene = makeScene({ intro: 5.4, deferIntro: true });
  environment.state.t = 1000;
  try {
    const api = current.setupIntro(scene.ctx);
    assert.equal(api.started, false, 'deferred intro begins unstarted');
    let cameraProgress;
    scene.animators.set('camera', () => { cameraProgress = api.growthProgress; });
    environment.frame(scene.animators, 180);
    assert.equal(cameraProgress, 0, 'deferred growth waits for the spore');
    assert.equal(scene.drawU.value, 0);
    assert.equal(api.start(), true, 'deferred intro starts exactly once');
    assert.equal(api.start(), false, 'second deferred start is rejected');
    assert.equal(api.started, true, 'started getter reflects the local clock');
    environment.frame(scene.animators, 180);
    assert.equal(cameraProgress, scene.drawU.value, 'camera sees the current draw');
    assert.ok(Math.abs(cameraProgress - .05 / 5.4) < 1e-10, 'first slow frame is bounded');
    for (let i = 0; i < 8; i++) environment.frame(scene.animators, 16.6667);
    assert.equal(api.accelerate({ totalMs: 6300, rampMs: 480 }), true,
      'deferred intro accelerates after start');
    for (let i = 0; i < 8; i++) environment.frame(scene.animators, 16.6667);
    assert.equal(api.teardown(), true, 'deferred running intro tears down');
    assert.equal(api.teardown(), false, 'deferred teardown is idempotent');
    assert.deepEqual(environment.writes, [], 'deferred path never writes performance.now');
    assert.equal(globalThis.performance.now, environment.baseNow,
      'deferred path retains performance.now identity');
  } finally {
    environment.dispose();
  }
}

const interrupted = runScenario(current.setupIntro, {
  frames: 90,
  teardownAtFrame: 13,
});
assert.equal(interrupted.teardownRaf.value, true, 'mid-ramp teardown reports work');
assert.equal(interrupted.teardownRaf.pendingBefore.length, 1,
  'mid-ramp teardown owns one pending acceleration frame');
assert.deepEqual(interrupted.teardownRaf.cancelled, interrupted.teardownRaf.pendingBefore,
  'mid-ramp teardown cancels the exact pending frame');
assert.equal(interrupted.rafInvocations, interrupted.teardownRaf.invocations,
  'no acceleration callbacks run after teardown');
assert.equal(interrupted.pending, 0, 'teardown leaves no pending acceleration frame');
assert.equal(interrupted.scene.animators.has('intro-draw'), false,
  'teardown retires intro-draw');
assert.equal(interrupted.secondTeardown, false, 'teardown is idempotent');
assertGlobalClockUntouched(interrupted, 'interrupted intro');

{
  const environment = makeEnvironment();
  const scene = makeScene();
  environment.state.t = 1000;
  try {
    const api = current.setupIntro(scene.ctx);
    for (let i = 0; i < 4; i++) environment.frame(scene.animators, 16.6667);
    assert.equal(api.finish(), true, 'finish parks a live intro');
    assert.equal(scene.drawU.value, 2, 'finish parks drawU');
    assert.equal(scene.animators.has('intro-draw'), false, 'finish retires intro-draw');
    assert.ok(scene.stemShells.every((shell) => shell.material.opacity === 1
      && shell.material.clippingPlanes === null), 'finish restores stem shells');
    assert.ok(scene.capShells.every((shell) => shell.material.opacity === 1
      && shell.material.clippingPlanes === null), 'finish restores cap shells');
    assert.deepEqual(environment.writes, [], 'finish never writes performance.now');
  } finally {
    environment.dispose();
  }
}

function mutate(source, from, to, label) {
  assert.ok(source.includes(from), label + ': mutation target exists');
  const changed = source.replace(from, to);
  assert.notEqual(changed, source, label + ': mutation changes source');
  return changed;
}

const curveClock = mutate(
  CLOCK_SOURCE,
  'remaining * (f * f * (3 - 2 * f))',
  'remaining * (f * f * (3 - 2.0001 * f))',
  'curve mutant',
);
const curve = await loadIntro(CURRENT_SOURCE, 'curve-mutant', curveClock);
assert.ok(traceMaxDelta(runScenario(curve.setupIntro).trace, desktopBaseline.trace) > 1e-9,
  'trace oracle rejects a changed acceleration curve');

const noCancelSource = mutate(
  CURRENT_SOURCE,
  '      cancelAnimationFrame(accelerationRaf);\n',
  '',
  'no-cancel mutant',
);
const noCancel = await loadIntro(noCancelSource, 'no-cancel-mutant');
const noCancelRun = runScenario(noCancel.setupIntro, {
  frames: 90,
  teardownAtFrame: 13,
});
assert.ok(noCancelRun.cancelled.length === 0
  && noCancelRun.rafInvocations > noCancelRun.teardownRaf.invocations,
  'teardown assertions reject an abandoned rather than cancelled ramp');

const keepAnimatorSource = mutate(
  CURRENT_SOURCE,
  "    let undid = animators.delete('intro-draw');",
  '    let undid = false;',
  'keep-animator mutant',
);
const keepAnimator = await loadIntro(keepAnimatorSource, 'keep-animator-mutant');
const keepAnimatorRun = runScenario(keepAnimator.setupIntro, {
  frames: 20,
  teardownAtFrame: 13,
});
assert.equal(keepAnimatorRun.scene.animators.has('intro-draw'), true,
  'teardown assertion rejects a surviving intro animator');

const globalWriteClock = mutate(
  CLOCK_SOURCE,
  '    const rampT0 = now();',
  '    performance.now = performance.now;\n    const rampT0 = now();',
  'global-write mutant',
);
assert.ok(forbiddenClockWrites.some((pattern) => pattern.test(globalWriteClock)),
  'source invariant rejects an identity-preserving performance.now assignment');
const globalWrite = await loadIntro(CURRENT_SOURCE, 'global-write-mutant', globalWriteClock);
const globalWriteRun = runScenario(globalWrite.setupIntro, { frames: 30 });
assert.ok(globalWriteRun.writes.length > 0,
  'runtime trap rejects a transient or identity-preserving performance.now write');

for (const [label, from, to, field, expected] of [
  ['window mutant', '[capBeads, G.dome[0] + 0.012, G.dome[1] + 0.022]',
    '[capBeads, G.dome[0] + 0.013, G.dome[1] + 0.022]', 'windows', APPROVED_WINDOWS],
  ['clamp mutant', 'uClampY.value = stemJoinY;', 'uClampY.value = stemJoinY + 0.0000001;',
    'clampY', desktopBaseline.clampY],
  ['draw-key mutant', 'stemKey(pos.getX(i), pos.getY(i), pos.getZ(i))',
    'stemKey(pos.getX(i), pos.getY(i), pos.getZ(i)) + 1e-9', 'aDraw',
    desktopBaseline.aDraw],
]) {
  const mutantSource = mutate(CURRENT_SOURCE, from, to, label);
  const mutant = await loadIntro(mutantSource, label.replace(/ /g, '-'));
  const run = runScenario(mutant.setupIntro);
  assert.notDeepEqual(run[field], expected,
    label + ' is rejected by the scene-state oracle');
}

// Refined anatomy can lower the throat without leaving a bare, depth-writing
// stalk above it during growth. Both ink and tissue must follow that join.
const loweredJoin = runScenario(current.setupIntro, {
  stemJoinY: 3.32, accelAtFrame: 10000, frames: 220,
});
assert.ok(loweredJoin.scene.stemDraw.every(o => o.material.uniforms.uClampY.value === 3.32),
  'the visible stalk stops at the supplied anatomical join');
assert.ok(loweredJoin.trace.every(frame => frame[3] === null || frame[3] <= 3.32),
  'the opaque stalk never grows beyond the supplied anatomical join');
assert.ok(loweredJoin.trace.some(frame => frame[3] === 3.32),
  'the rising shell reaches the join');
// The hero has an extended core inside the dome. Every stem drawable must
// carry the same rising lid, finishing before the scene is parked.
{
  const env = makeEnvironment();
  const scene = makeScene({ intro: 3.85, stemJoinY: 3.29 });
  scene.ctx.stemTopY = 3.9;
  scene.ctx.stemShoulderY = 3.43;
  try {
    const api = current.setupIntro(scene.ctx);
    const lid = () => scene.stemDraw[0].material.uniforms.uClampY.value;
    let last = lid(), intermediate = false;
    for (let i = 0; i < 300; i++) {
      env.frame(scene.animators, 16.6667);
      const p = api.growthProgress;
      const clip = scene.stemShells[0].material.clippingPlanes;
      if (p < .37) assert.equal(lid(), 3.29);
      if (p >= .56 && p <= .742) assert.ok(Math.abs(lid() - 3.43) < 1e-8);
      if (p > .742 && p < .842) {
        assert.ok(lid() >= last && lid() - last < .07);
        assert.equal(clip, null, 'the T1.1 stem clip plane is retired');
        assert.ok(scene.stemDraw.every(o => o.material.uniforms.uClampY.value === lid()));
        intermediate = true;
      }
      if (p >= .842) assert.equal(lid(), 4.15);
      last = lid();
    }
    assert.ok(intermediate && api.complete);
  } finally { env.dispose(); }
}

console.log('intro lifecycle/local-clock contract: PASS');
