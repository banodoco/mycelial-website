#!/usr/bin/env node
/* tools/test-performance-governor.mjs — organism/performance.js's CPU/GPU
 * load separation (the change aliased as "Fix 5" in the source), proved on
 * the shipped module with no browser and no GL context.
 *
 *   G1  A CLEAN 60 Hz DESKTOP HOLDS ITS RATIO. 16.67 ms frames with a ~4 ms
 *       callback are inside the 20 ms budget; the ratio is remembered at its
 *       full value and NOTHING is persisted below it. This is the arithmetic
 *       the fix exists for: the old rule compared 16.67 x 1.35 = 22.5 > 20,
 *       floored 1.5 to 1.25 and REMEMBERED it.
 *   G2  A GPU-BOUND MACHINE STEPS ITS RATIO DOWN. Long frames (40 ms) with a
 *       cheap callback (3 ms) are the display missing the budget; the ratio
 *       steps, exactly as before.
 *   G3  A CPU-BOUND MACHINE KEEPS ITS RATIO AND ASKS FOR RELIEF. Long frames
 *       that the CALLBACK owns (26 ms of a 30 ms frame) classify as CPU-bound:
 *       no setPixelRatio, no degradation of the memory, and the relief hook
 *       fires with a level.
 *   G4  RECOVERY. A watch window inside budget lowers the relief level and
 *       writes the lower level for the next visit, so a machine that was
 *       CPU-bound and is not any more returns to full cadence.
 *   G5  NO CPU READING (jsMs omitted) is byte-for-byte the pre-fix governor.
 *   G6  A BOOT SPIKE does not become a remembered verdict.
 *   G7  animation.js: the relief source skips frames, halves the animator
 *       ticks and hands the summed dt; rest cadence composes without doubling.
 */
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { createAdaptiveResolution, createCpuReliefPolicy, initialPixelRatio } =
  await import(pathToFileURL(join(root, 'organism/performance.js')));

let failed = 0;
const row = (id, name, fn) => {
  try { fn(); console.log(`  PASS  ${id}  ${name}`); }
  catch (e) { failed++; console.log(`  FAIL  ${id}  ${name}\n        ${e.message}`); }
};

/** A governor under a recording renderer. `stored` seeds the display memory
 *  (null = first visit, so calibration runs). */
function governor({ stored = null, cpuPolicy = null, onCpuBound = null, calibrateAt = 1, bootSettled, introComplete, canStep = null, saveCalibrationOnly = false } = {}) {
  const g = {
    ratio: stored !== null ? stored : 1.5,
    saved: [],
    changes: [],
    syncs: 0,
    relief: [],
    policy: null,
  };
  g.policy = { stored, remember: (v) => g.saved.push(v) };
  g.frame = createAdaptiveResolution({
    renderer: {
      getPixelRatio: () => g.ratio,
      setPixelRatio: (next) => { g.changes.push(next); g.ratio = next; },
    },
    policy: g.policy,
    syncSizes: () => { g.syncs++; },
    calibrateAt,
    bootSettled, introComplete,
    canStep,
    saveCalibrationOnly,
    cpuPolicy,
    onCpuBound: (level) => { g.relief.push(level); if (onCpuBound) onCpuBound(level); },
  });
  return g;
}

/** Drive `frames` frames at `dtMs` interval with `jsMs` of callback each. */
function drive(g, { frames, dtMs, jsMs = 0, from = 0 }) {
  for (let i = 0; i < frames; i++) g.frame(from + (i * dtMs) / 1000, dtMs / 1000, jsMs);
  return from + frames * dtMs / 1000;
}

/* ---- G1: clean 60 Hz desktop ---- */
row('G1', 'a clean 60 Hz desktop (16.67 ms, ~4 ms callback) holds its full ratio and never persists a lower one', () => {
  const g = governor();
  drive(g, { frames: 70, dtMs: 16.67, jsMs: 4 });
  assert.deepEqual(g.changes, [], 'G1: no pixel-ratio change on a machine holding 60 fps');
  assert.deepEqual(g.saved, [1.5], 'G1: the memory keeps the full ratio — the pre-fix bug remembered 1.25 here');
  assert.deepEqual(g.relief, [], 'G1: a clean desktop is neither GPU- nor CPU-bound');
});

row('G1b', 'macro calibration does not downgrade a clean 60 Hz desktop on the next visit', () => {
  const g = governor({ saveCalibrationOnly: true });
  drive(g, { frames: 70, dtMs: 1000 / 60, jsMs: 4 });
  assert.equal(g.ratio, 1.5);
  assert.deepEqual(g.saved, [1.5]);
});

/* ---- G2: GPU-bound ---- */
row('G2', 'a GPU-bound machine (40 ms frames, cheap callback) steps its ratio down', () => {
  const g = governor();
  drive(g, { frames: 70, dtMs: 40, jsMs: 3 });
  assert.deepEqual(g.changes, [1], 'G2: the display misses the budget, so the ratio steps');
  assert.equal(g.syncs, 1, 'G2: the size sync runs once for the one step');
  assert.deepEqual(g.relief, [], 'G2: a slow display is not a busy main thread');
});

/* ---- G3: CPU-bound ---- */
row('G3', 'a CPU-bound machine (30 ms frames, 26 ms of callback) keeps its ratio crisp and asks for relief', () => {
  const saved = [];
  const cpuPolicy = { stored: 0, initial: 0, remember: (v) => saved.push(v) };
  const g = governor({ cpuPolicy });
  drive(g, { frames: 70, dtMs: 30, jsMs: 26 });
  assert.deepEqual(g.changes, [], 'G3: the canvas is NOT blurred — the ratio is the wrong lever');
  assert.deepEqual(g.saved, [], 'G3: no degraded ratio is persisted for a CPU-bound machine');
  assert.ok(g.relief.length >= 1, 'G3: the relief hook fires');
  assert.equal(g.relief[0], 1, 'G3: the FIRST call is level 1 — the classification is not a panic');
  assert.ok(g.relief.every((v) => Number.isFinite(v) && v >= 1 && v <= 2), 'G3: finite levels, capped at 2');
  assert.ok(saved.every((v) => typeof v === 'number'), 'G3: the relief level — never a ratio — is what is remembered');
  assert.deepEqual(g.saved, [], 'G3: and no pixel ratio is written to the display memory');
});

/* ---- G4: recovery ---- */
row('G4', 'recovery: a window inside budget lowers the relief level, and the next visit starts from it', () => {
  const saved = [];
  const cpuPolicy = { stored: 0, initial: 0, remember: (v) => saved.push(v) };
  const g = governor({ stored: 1.5, cpuPolicy });
  const after = drive(g, { frames: 200, dtMs: 30, jsMs: 26 });
  assert.ok(g.relief.length >= 1, 'G4: the machine is CPU-bound to begin with');
  const raised = g.relief.at(-1);
  drive(g, { frames: 250, dtMs: 16.67, jsMs: 3, from: after });
  assert.ok(saved.at(-1) < raised, 'G4: a clean window writes a lower level for the next visit');
  assert.deepEqual(g.changes, [], 'G4: recovery never touches the pixel ratio');
});

row('G4b', 'the relief memory is one notch below what a previous visit measured, capped below the maximum', () => {
  // The stored value is read through a localStorage double, the way the
  // module really reads it.
  const prev = globalThis.localStorage;
  const store = { 'gs-cpu-relief': '2' };
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
  });
  try {
    const p = createCpuReliefPolicy();
    assert.equal(p.stored, 2, 'G4b: the stored level is read');
    assert.equal(p.initial, 1, 'G4b: one notch below, never above maximum');
  } finally {
    if (prev === undefined) delete globalThis.localStorage;
    else Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: prev });
  }
});

row('G4c', 'two slow frames are not two windows', () => {
  const g = governor({ stored: 1.5 });
  drive(g, { frames: 2, dtMs: 35, jsMs: 29 });
  assert.deepEqual(g.relief, []);
  drive(g, { frames: 160, dtMs: 16.67, jsMs: 3 });
  assert.deepEqual(g.relief, []);
});

row('G4d', 'sustained load escalates and light work recovers even at 30 Hz', () => {
  const g = governor({ stored: 1.5 });
  const after = drive(g, { frames: 336, dtMs: 30, jsMs: 26 });
  assert.deepEqual(g.relief, [1, 2]);
  drive(g, { frames: 152, dtMs: 1000 / 30, jsMs: 4, from: after });
  assert.deepEqual(g.relief, [1, 2, 1, 0]);
  assert.deepEqual(g.changes, []);
});

row('G4e', 'clamped GPU windows step down despite an expensive final callback', () => {
  const g = governor({ stored: 1.5 });
  for (let i = 0; i < 100; i++) g.frame(i * .051, .051, i % 50 === 49 ? 45 : 3);
  assert.deepEqual(g.changes, [1.25]);
  assert.deepEqual(g.relief, []);
});

row('G4f', 'starved calibration retains the CPU evidence from clamped frames', () => {
  const g = governor();
  drive(g, { frames: 80, dtMs: 55, jsMs: 44 });
  assert.deepEqual(g.relief, [1]);
  assert.deepEqual(g.saved, []);
  assert.deepEqual(g.changes, []);
});

/* ---- G5: no CPU reading is the pre-fix governor ---- */
row('G5', 'jsMs omitted is exactly the governor that shipped (pure addition)', () => {
  const a = governor();
  for (let i = 0; i < 70; i++) a.frame(i * 0.0167, 0.0167);
  assert.deepEqual(a.changes, [], 'G5: no change');
  assert.deepEqual(a.saved, [1.5], 'G5: the same remembered ratio');
  const b = governor({ stored: 1.5 });
  for (let i = 0; i < 200; i++) b.frame(i * 0.05, 0.05);
  assert.deepEqual(b.changes, [1.25], 'G5: the catastrophic escape still steps, as before');
});

/* ---- G6: no boot spike verdict ---- */
row('G6', 'a calibration run that ends early on a clamp writes no verdict', () => {
  const g = governor({ calibrateAt: 1 });
  let t = 0;
  for (let i = 0; i < 5; i++) { g.frame(t, 0.016); t += 0.016; }
  // Grace deadline is calibrateAt + 2.5 s; push clamped frames past it.
  for (let i = 0; i < 120; i++) { g.frame(t, 0.05); t += 0.05; }
  assert.deepEqual(g.saved, [], 'G6: a starved calibration run remembers nothing');
  assert.deepEqual(g.changes, [], 'G6: and writes no ratio either');
});

row('G6a', 'boot frames are excluded and calibration ends before the first warm slice', () => {
  for (const [calibrateAt, introEnd] of [[6.4, 5], [6.4, 1], [2.5, 0]]) {
    let settled = false, complete = false;
    const g = governor({ calibrateAt, bootSettled: () => settled, introComplete: () => complete });
    // Clean samples here would prevent the starved branch, or write an early verdict.
    drive(g, { frames: 500, dtMs: 20 });
    assert.deepEqual(g.saved, []);
    settled = true;
    for (let i = 0; i <= introEnd * 20 + 79; i++) {
      complete = i >= introEnd * 20;
      g.frame(10 + i / 20, .05, 44);
    }
    assert.deepEqual(g.saved, []);
    assert.deepEqual(g.relief, [1], 'starved verdict by 3.95 s after completion');
  }
});

row('G6b', 'starvation on a high-DPR display leaves no calibration verdict', () => {
  for (const saveCalibrationOnly of [false, true]) {
    const g = governor({ saveCalibrationOnly });
    g.ratio = 2;
    drive(g, { frames: 80, dtMs: 50, jsMs: 3 });
    assert.equal(g.ratio, 2);
    assert.deepEqual(g.saved, []);
    assert.deepEqual(g.changes, []);
  }
});

// Exercise the actual scene-build frame yield without starting WebGL (and
// without any global `scheduler`, matching Safari / Firefox).
const scene = await readFile(join(root, 'organism/organism.js'), 'utf8');
const checkpoint = scene.match(/const nextBuildFrame = \(\) => new Promise\([\s\S]*?\n\}\);/)[0];
let rafCalls = 0;
const boot = runInNewContext(`${checkpoint}\n({ nextBuildFrame })`, {
  setTimeout, clearTimeout,
  requestAnimationFrame: (fn) => { rafCalls++; return setTimeout(fn, 0); },
  cancelAnimationFrame: (id) => clearTimeout(id),
});
await boot.nextBuildFrame();
assert.equal(rafCalls, 1, 'scheduler-less boot yielded across one animation frame');
console.log('  PASS  scheduler-less scene build');

/* ---- G7: animation.js relief cadence ---- */
const animSrc = await readFile(join(root, 'organism/animation.js'), 'utf8');
const dir = await mkdtemp(join(tmpdir(), 'governor-'));
const stubbed = animSrc.replace("import * as THREE from 'three';",
  'const THREE = { Clock: class { constructor() { this.t = 0; } getElapsedTime() { return (this.t += globalThis.frameInterval); } } };');
await writeFile(join(dir, 'animation.mjs'), stubbed);
const { createAnimationLifecycle } = await import(pathToFileURL(join(dir, 'animation.mjs')));
await rm(dir, { recursive: true, force: true });

function loop(interval = 1 / 60) {
  globalThis.frameInterval = interval;
  const q = [];
  globalThis.requestAnimationFrame = (fn) => { q.push(fn); return q.length; };
  globalThis.cancelAnimationFrame = () => {};
  globalThis.innerWidth = 1440; globalThis.innerHeight = 900;
  const L = { renders: 0, ticks: 0, dts: [] };
  L.life = createAnimationLifecycle({ beforeRender() {}, render() { L.renders++; } });
  L.life.addAnimator('probe', (_t, dt) => { L.ticks++; L.dts.push(dt); });
  L.life.start();
  // start() runs the first frame SYNCHRONOUSLY and queues the next; each step
  // therefore consumes exactly one queued callback.
  L.step = (n) => { for (let i = 0; i < n; i++) q.shift()(); };
  return L;
}

row('G7a', 'setReliefSource(null) is the loop that shipped: every frame draws', () => {
  const L = loop();
  L.life.setReliefSource(null);
  const r = L.renders; L.step(10);
  assert.equal(L.renders - r, 10, 'G7a: ten frames, ten draws');
});

row('G7b', 'relief 1 halves the draws and the animator ticks, and hands the summed dt', () => {
  const L = loop();
  L.life.setReliefSource(() => 1);
  L.step(3); // let the grid establish its phase
  const r = L.renders, t = L.ticks; const d0 = L.dts.length;
  L.step(20);
  assert.equal(L.renders - r, 10, 'G7b: every other frame draws');
  assert.equal(L.ticks - t, 10, 'G7b: and the animators run with it — that is the saving');
  const ran = L.dts.slice(d0);
  assert.ok(ran.length > 1 && ran.every((d) => Math.abs(d - 2 / 60) < 1e-9), `G7b: dt is the summed interval (${ran[0]})`);
});

row('G7c', 'relief 2 is a 30 fps hold; a rest hold is preserved, and a rest skip is not doubled', () => {
  const L = loop();
  let relief = 2, every = 1;
  L.life.setCadenceSource(() => every);
  L.life.setReliefSource(() => relief);
  L.step(3);
  const r = L.renders; L.step(30);
  const drew = L.renders - r;
  assert.ok(drew === 15 || drew === 16, `G7c: relief 2 draws about every other frame (drew ${drew})`);
  // A rest HOLD (0) stays a hold even with relief engaged — never a double skip.
  every = 2;
  const resting = L.renders;
  L.step(20);
  assert.equal(L.renders - resting, 10, 'rest and relief share the same skips');
  const ticking = L.ticks;
  every = 0; L.step(2);
  const held = L.renders; L.step(10);
  assert.equal(L.renders, held, 'G7c: a rest hold is a hold, not a double skip');
  assert.equal(L.ticks - ticking, 6, 'animators can release the hold');
  relief = 0; every = 1;
  L.life.setReliefSource(null); L.step(3);
  const back = L.renders; L.step(5);
  assert.equal(L.renders - back, 5, 'G7c: clearing relief restores the ordinary loop');
});

row('G7d', 'level two limits a 120 Hz screen to 30 Hz without periodic rephasing', () => {
  const L = loop(1 / 120);
  L.life.setReliefSource(() => 2);
  const before = L.renders;
  L.step(120);
  assert.equal(L.renders - before, 30);
});

row('G7e', 'relief preserves motion without charging skipped time to the GPU', () => {
  const L = loop(.030);
  L.life.setReliefSource(() => 1);
  const g = governor({ stored: 1.5 });
  L.life.addAnimator('governor', g.frame);
  L.step(200);
  assert.ok(Math.abs(L.dts.at(-1) - .060) < 1e-9);
  assert.deepEqual(g.changes, []);
});

row('G7f', '25 ms of work on a 60 Hz grid sustains 30 fps, not 20', () => {
  for (const level of [1, 2]) {
    const L = loop();
    L.life.setReliefSource(() => level);
    L.life.setCadenceSource(() => 2);
    const before = L.renders;
    let busyUntil = 25;
    L.life.addAnimator('busy', () => { busyUntil = 25; });
    for (let tick = 1; tick <= 60; tick++) {
      // A busy main thread cannot receive the next vsync. A skipped
      // callback costs nothing and therefore gets the very next one.
      if (busyUntil > 1000 / 60) { busyUntil -= 1000 / 60; continue; }
      globalThis.frameInterval = busyUntil > 0 ? 2 / 60 : 1 / 60;
      busyUntil = 0;
      L.step(1);
    }
    assert.equal(L.renders - before, 30);
    assert.ok(L.dts.slice(1).every(dt => Math.abs(dt - 2 / 60) < 1e-9));
  }
});

/* ---- G8: initialPixelRatio is untouched by the separation ---- */
row('G8', 'the GPU lever is the ratio it always was', () => {
  assert.equal(initialPixelRatio({ pinPr: null, stored: null, dpr: 2, coarse: false }), 1.5);
  assert.equal(initialPixelRatio({ pinPr: null, stored: 1.25, dpr: 2, coarse: false }), 1.25);
  assert.equal(initialPixelRatio({ pinPr: 2, stored: null, dpr: 1, coarse: false }), 2);
});

console.log(`\nperformance governor: ${failed === 0 ? 'ALL PASS' : failed + ' FAILED'}`);
if (failed) process.exit(1);
