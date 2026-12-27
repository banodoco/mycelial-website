#!/usr/bin/env node
/* tools/test-mobile-stability.mjs — the contracts behind the 2026-11-11
 * mobile-stability pass (docs/polish/mobile-stability-report.md). Pure node.
 *
 *   M1  rest cadence (organism/rest-cadence.js): full rate in flight, on a
 *       fine pointer, under the capture freeze and for IDLE_MS after input;
 *       half rate after IDLE_MS at rest on a touch device; hold while an
 *       overlay covers the scene; input restores full rate on the same frame.
 *   M2  the frame loop's fourth gate (organism/animation.js), EXECUTED with a
 *       fake rAF: cadence 2 draws every other frame, 0 draws nothing, 1 draws
 *       every frame, a window resize always draws, animators run every frame.
 *   M3  one multisampled composer target: renderTarget2 is single-sampled
 *       with no depth, the scene target is pinned back to rt1 after every
 *       composed frame. Exercise the real composer with recording passes
 *       across changes in temporal accumulation and grading.
 *   M4  the canvas is not multisampled (only full-screen passes reach it).
 *   M5  a retired portrait atlas releases its canvas backing store at once.
 */
import assert from 'node:assert/strict';
import { installVendorResolver } from './render-report-lib.mjs';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let failed = 0;
const row = (id, name, fn) => {
  try { fn(); console.log(`  PASS  ${id}  ${name}`); }
  catch (e) { failed++; console.log(`  FAIL  ${id}  ${name}\n        ${e.message.split('\n').join('\n        ')}`); }
};

/* ---- M1 ---- */
const { createRestCadence, IDLE_MS, COVER_POLL_MS } = await import(pathToFileURL(join(root, 'organism/rest-cadence.js')));
const world = (o = {}) => {
  const w = { t: 0, coarse: true, atRest: true, covered: false, frozen: false, coverAsks: 0, ...o };
  w.c = createRestCadence({
    now: () => w.t, coarse: () => w.coarse, atRest: () => w.atRest,
    covered: () => { w.coverAsks++; return w.covered; }, frozen: () => w.frozen,
  });
  return w;
};
row('M1a', 'touch device at rest: full rate until IDLE_MS, then half rate', () => {
  const w = world();
  assert.equal(w.c.frame(), 1);
  w.t = IDLE_MS - 1; assert.equal(w.c.frame(), 1);
  w.t = IDLE_MS; assert.equal(w.c.frame(), 2);
});
row('M1b', 'any input returns full rate on the same frame and restarts the idle wait', () => {
  const w = world(); w.t = IDLE_MS * 2; assert.equal(w.c.frame(), 2);
  w.c.input(); assert.equal(w.c.frame(), 1);
  w.t += IDLE_MS - 1; assert.equal(w.c.frame(), 1);
  w.t += 1; assert.equal(w.c.frame(), 2);
});
row('M1c', 'a flight is full rate, and its landing restarts the idle wait', () => {
  const w = world(); w.t = IDLE_MS * 2; w.atRest = false; assert.equal(w.c.frame(), 1);
  w.t += 10; w.atRest = true; assert.equal(w.c.frame(), 1);
  w.t += IDLE_MS; assert.equal(w.c.frame(), 2);
});
row('M1d', 'fine pointer and the capture freeze never throttle', () => {
  const d = world({ coarse: false }); d.t = IDLE_MS * 10; assert.equal(d.c.frame(), 1);
  const f = world({ frozen: true }); f.t = IDLE_MS * 10; assert.equal(f.c.frame(), 1);
});
row('M1e', 'a covering overlay holds the frame at rest (even before IDLE_MS), never in flight', () => {
  const w = world({ covered: true }); assert.equal(w.c.frame(), 0);
  w.atRest = false; assert.equal(w.c.frame(), 1);
});
row('M1f', 'the cover check is polled, not run per frame; input re-polls at once', () => {
  const w = world(); w.c.frame(); const n = w.coverAsks;
  for (let i = 0; i < 10; i++) { w.t += 16; w.c.frame(); }
  assert.ok(w.coverAsks - n <= Math.ceil(160 / COVER_POLL_MS), `asked ${w.coverAsks - n} times in 160 ms`);
  w.covered = true; w.c.input(); assert.equal(w.c.frame(), 0, 'menu tap must hold on the next frame');
  w.covered = false; w.c.input(); assert.equal(w.c.frame(), 1, 'menu close must resume on the next frame');
});

/* ---- M2: execute the real animation.js with a stub THREE.Clock ---- */
const animSrc = await readFile(join(root, 'organism/animation.js'), 'utf8');
assert.ok(animSrc.includes("import * as THREE from 'three';"));
const dir = await mkdtemp(join(tmpdir(), 'mstab-'));
const stubbed = animSrc.replace("import * as THREE from 'three';",
  'const THREE = { Clock: class { constructor() { this.t = 0; } getElapsedTime() { return (this.t += 1 / 60); } } };');
await writeFile(join(dir, 'animation.mjs'), stubbed);
const { createAnimationLifecycle } = await import(pathToFileURL(join(dir, 'animation.mjs')));
await rm(dir, { recursive: true, force: true });
const loop = () => {
  const q = []; globalThis.requestAnimationFrame = fn => { q.push(fn); return q.length; };
  globalThis.cancelAnimationFrame = () => {};
  globalThis.innerWidth = 390; globalThis.innerHeight = 844;
  const L = { renders: 0, ticks: 0 };
  L.life = createAnimationLifecycle({ beforeRender() {}, render() { L.renders++; } });
  L.life.addAnimator('a', () => { L.ticks++; });
  L.life.start();
  L.step = (n) => { for (let i = 0; i < n; i++) q.shift()(); };
  return L;
};
row('M2d', 'a reallocated canvas draws once at constant CSS size, even under a cover', () => {
  const L = loop();
  L.life.setCadenceSource(() => 0);
  L.step(2);
  const r = L.renders;
  L.life.invalidateFrame();
  L.step(3);
  assert.equal(L.renders, r + 1);
  L.life.holdRender(true, 0);
  L.life.setRenderEnabled(false);
  L.life.invalidateFrame();
  L.step(3);
  assert.equal(L.renders, r + 1, 'context loss still wins');
  L.life.setRenderEnabled(true);
  L.step(3);
  assert.equal(L.renders, r + 2, 'one replacement frame after restoration');
});
row('M2a', 'no cadence source: every frame draws (unchanged behaviour)', () => {
  const L = loop(); L.step(10); assert.equal(L.renders, 11);
});
row('M2b', 'cadence 2 draws every other frame; animators still run every frame', () => {
  const L = loop(); L.step(1); const r0 = L.renders, t0 = L.ticks;
  L.life.setCadenceSource(() => 2); L.step(1); // first frame after install: size baseline
  const r1 = L.renders, t1 = L.ticks; L.step(20);
  assert.equal(L.renders - r1, 10); assert.equal(L.ticks - t1, 20);
  assert.ok(r1 >= r0 && t1 > t0);
});
row('M2c', 'cadence 0 holds (no draws); 1 draws every frame; a resize always draws', () => {
  const L = loop(); let every = 0; L.life.setCadenceSource(() => every); L.step(1);
  const r = L.renders; L.step(10); assert.equal(L.renders, r, 'held');
  globalThis.innerHeight = 800; L.step(1); assert.equal(L.renders, r + 1, 'resize draws through a hold');
  L.step(5); assert.equal(L.renders, r + 1);
  every = 1; L.step(5); assert.equal(L.renders, r + 6);
  L.life.setCadenceSource(null); every = 0; L.step(3); assert.equal(L.renders, r + 9, 'cleared source = always draw');
});

/* ---- M3 ---- */
const org = await readFile(join(root, 'organism/organism.js'), 'utf8');
installVendorResolver();
const { EffectComposer } = await import('../vendor/three/addons/postprocessing/EffectComposer.js');
const { Group, Object3D, Scene, WebGLRenderTarget } = await import('../vendor/three/three.module.js');
const { pinSceneTarget, keepTemporalFrame, renderSceneFrame, SceneBloomPass } = await import('../organism/renderer.js');
const { createLens } = await import('../journey/lens.js');
row('M3f', 'bloom only reuses an explicitly resolved framebuffer and restores the sample count on failure', () => {
  const bloom = new SceneBloomPass();
  const input = new WebGLRenderTarget(32, 32, { samples: 4 });
  const props = {};
  const blends = [];
  let fail = false;
  const renderer = {
    properties: { get: target => target === input ? props : null },
    getClearColor() {}, getClearAlpha() {}, setClearColor() {}, clear() {}, render() {},
    state: { buffers: { stencil: { setTest() {} } } },
    setRenderTarget(target) {
      if (target !== input) return;
      blends.push(target.samples);
      if (fail) throw Error('failed blend');
    },
  };
  bloom.render(renderer, null, input);
  props.__webglMultisampledFramebuffer = {};
  bloom.render(renderer, null, input);
  assert.equal(input.samples, 4);
  bloom.render(renderer, null, input, 0, true);
  fail = true;
  assert.throws(() => bloom.render(renderer, null, input), /failed blend/);
  assert.deepEqual(blends, [4, 0, 4, 0]);
  assert.equal(input.samples, 4);
  bloom.dispose();
  input.dispose();
});
row('M3e', 'the grade follows a drawing-buffer resize without a viewport event', () => {
  let tick;
  const renderer = { ratio: 2, getDrawingBufferSize(v) {
    return v.set(390 * this.ratio, 844 * this.ratio).floor();
  } };
  const composer = {
    passes: [{ history: {}, blendMat: { fragmentShader: 'sanitise' } }],
    insertPass(pass, index) { this.passes.splice(index, 0, pass); },
  };
  createLens({ renderer, composer, camera: {}, addAnimator(_name, fn) { tick = fn; } });
  const res = composer.passes[0].uniforms.uResolution;
  const initial = res.value;
  assert.deepEqual(initial.toArray(), [780, 1688]);
  renderer.ratio = 1.25;
  tick(1);
  assert.equal(res.value, initial);
  assert.deepEqual(res.value.toArray(), [487, 1055]);
});
row('M3a', 'renderTarget2 is replaced by a single-sampled, depthless target and the old one disposed', () => {
  const at = org.indexOf('const composer = new EffectComposer');
  const blk = org.slice(at, org.indexOf('const scenePass = new RenderPass', at));
  assert.match(blk, /samples: 4, resolveDepthBuffer: false/);
  assert.match(blk, /new THREE\.WebGLRenderTarget\(_dbSize\.width, _dbSize\.height,\s*\{ type: THREE\.HalfFloatType, depthBuffer: false \}\)/);
  assert.doesNotMatch(blk.slice(blk.indexOf('const single')), /samples/);
  assert.match(blk, /composer\.renderTarget2\.dispose\(\);\s*composer\.renderTarget2 = single;/);
  assert.match(blk, /composer\.renderTarget2 = single;[\s\S]*pinSceneTarget\(composer\);/);
});
row('M3b', 'every composed frame restores rt1, even after a failed pass', () => {
  assert.match(org, /render: \(\) => renderSceneFrame\(scene, composer\)/);
  const scene = new Scene();
  const c = { renderTarget1: {}, renderTarget2: {}, render() {
    this.readBuffer = {};
    throw new Error('test failure');
  } };
  assert.throws(() => renderSceneFrame(scene, c), /test failure/);
  assert.equal(scene.matrixWorldAutoUpdate, true);
  assert.equal(c.readBuffer, c.renderTarget1);
  assert.equal(c.writeBuffer, c.renderTarget2);
  const taa = org.slice(org.indexOf('class TemporalAccumulatePass'), org.indexOf('const TAA_MIN_WEIGHT'));
  assert.match(taa, /keepTemporalFrame\(composer, this, writeBuffer\)/);
  assert.equal(taa.match(/this\.quad\.render\(renderer\)/g)?.length, 1, 'no extra history draw');
});
row('M3d', 'a hidden chapter skips render traversal and returns with current world matrices', () => {
  const scene = new Scene(), chapter = new Group(), nested = new Group(), mesh = new Object3D();
  scene.add(chapter);
  chapter.add(nested);
  nested.add(mesh);
  chapter.visible = false;
  scene.position.x = 2;
  chapter.position.y = 5;
  nested.position.z = 3;
  let visits = 0;
  const update = mesh.updateMatrixWorld.bind(mesh);
  mesh.updateMatrixWorld = force => { visits++; update(force); };
  const c = { render() { if (scene.matrixWorldAutoUpdate) scene.updateMatrixWorld(); } };
  renderSceneFrame(scene, c);
  assert.equal(visits, 0);
  mesh.updateWorldMatrix(true, false);
  assert.deepEqual(mesh.matrixWorld.elements.slice(12, 15), [2, 5, 3], 'explicit query still works');
  nested.position.x = 11;
  chapter.visible = true;
  renderSceneFrame(scene, c);
  assert.equal(visits, 1);
  assert.deepEqual(mesh.matrixWorld.elements.slice(12, 15), [13, 5, 3]);
  scene.matrixWorldAutoUpdate = false;
  renderSceneFrame(scene, c);
  assert.equal(visits, 1);
  assert.equal(scene.matrixWorldAutoUpdate, false);
});
row('M3c', 'real pass swaps keep scene, temporal history and grade destinations separate', () => {
  const renderer = { getPixelRatio: () => 1, getRenderTarget: () => null, setRenderTarget() {} };
  const scene = new WebGLRenderTarget(16, 16, { samples: 4 });
  const c = new EffectComposer(renderer, scene);
  c.renderTarget2.dispose();
  const scratch = c.renderTarget2 = new WebGLRenderTarget(16, 16, { depthBuffer: false });
  const history = new WebGLRenderTarget(16, 16, { depthBuffer: false });
  const taa = { history, validHistory: false, needsSwap: true, render(_r, write, read) {
    assert.equal(read, scene);
    assert.notEqual(write, this.history);
    assert.equal(write.samples, 0);
    keepTemporalFrame(c, this, write);
  } };
  const grade = { needsSwap: true, render(_r, write, read) {
    assert.equal(read, taa.enabled ? taa.history : scene);
    assert.notEqual(write, taa.history);
    assert.equal(write.samples, 0);
    assert.equal(write.depthBuffer, false);
  } };
  const output = { needsSwap: true, render(_r, _write, read) {
    assert.ok(this.renderToScreen);
    assert.equal(read, grade.enabled ? c.renderTarget2 : taa.enabled ? taa.history : scene);
  } };
  c.passes = [taa, grade, output];
  pinSceneTarget(c);
  for (const [temporal, grading] of [[true, true], [true, false], [false, true], [false, false], [true, true]]) {
    taa.enabled = temporal;
    grade.enabled = grading;
    for (let frame = 0; frame < 3; frame++) {
      const previous = taa.history;
      assert.equal(c.readBuffer, scene);
      assert.equal(c.writeBuffer, c.renderTarget2);
      c.render(1 / 60);
      pinSceneTarget(c);
      assert.equal(taa.history === previous, !temporal);
      assert.notEqual(c.renderTarget2, taa.history);
      assert.equal(taa.history, c.renderTarget2 === scratch ? history : scratch);
    }
  }
  c.dispose();
  taa.history.dispose();
});

/* ---- M4 ---- */
const rend = await readFile(join(root, 'organism/renderer.js'), 'utf8');
row('M4', 'the canvas is not multisampled: WebGLRenderer({ antialias: false, ... })', () => {
  assert.match(rend, /new THREE\.WebGLRenderer\(\{ antialias: false, depth: false, powerPreference: 'high-performance' \}\)/);
});

/* ---- M5 ---- */
const { createPortraitTextureOwner } = await import(pathToFileURL(join(root, 'journey/chapters/owned/portrait-textures.js')));
row('M5', 'a retired portrait atlas frees its canvas backing store; protected and wired ones keep theirs', () => {
  const canvas = () => ({ width: 4096, height: 1024, getContext() {} });
  const tex = () => ({ image: canvas(), disposed: 0, dispose() { this.disposed++; } });
  const perm = tex(), wired = tex(), free = tex(), plain = { image: { width: 8, height: 8 }, dispose() {} };
  const u = { uMapA: { value: wired }, uMapP: { value: null }, uMapA2: { value: null }, uMapP2: { value: null }, uMapH: { value: null }, uMapH2: { value: null } };
  const owner = createPortraitTextureOwner({ uniforms: u, permanent: [perm] });
  owner.retire(perm); owner.retire(wired); owner.retire(free); owner.retire(free); owner.retire(plain);
  assert.deepEqual([perm.image.width, wired.image.width], [4096, 4096]);
  assert.deepEqual([free.image.width, free.image.height, free.disposed], [0, 0, 2]);
  assert.equal(plain.image.width, 8, 'a non-canvas image is left alone');
});

console.log(failed ? `mobile stability: ${failed} FAIL` : 'mobile stability: ALL PASS');
process.exit(failed ? 1 : 0);
