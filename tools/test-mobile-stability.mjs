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
 *   M3  one dedicated 4x scene target, two depthless post buffers. Run the
 *       actual composer against a recording renderer at both swap parities.
 *   M4  the canvas is not multisampled (only full-screen passes reach it).
 *   M5  a retired portrait atlas releases its canvas backing store at once.
 */
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { installVendorResolver } from './render-report-lib.mjs';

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
// Exercise production construction and the vendored passes without a GL context.
const setup = org.slice(org.indexOf('const _cssSize ='), org.indexOf('// Halton(2,3)'));
const moduleSource = `
  ${org.match(/^import .* from 'three(?:\/addons\/postprocessing\/.*)?';$/gm).join('\n')}
  export { THREE };
  export function build(renderer, scene, camera, TAA_CLASSIC, NOTAA) {
    ${setup}
    return { composer, sceneTarget, taaPass, bloom };
  }`;
const { THREE, build } = await import(`data:text/javascript;base64,${Buffer.from(moduleSource).toString('base64')}`);
const scene = new THREE.Scene();
const draws = [];
let active = null;
const renderer = {
  outputColorSpace: THREE.SRGBColorSpace, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 0.95,
  getSize: v => v.set(391, 727), getPixelRatio: () => 1.5,
  getDrawingBufferSize: v => v.set(586, 1090),
  getRenderTarget: () => active, setRenderTarget(t) { active = t; },
  getClearColor() {}, setClearColor() {}, getClearAlpha: () => 1, clear() {},
  render(object) { draws.push({ object, target: active, material: object.material }); },
};
const { composer, sceneTarget, taaPass, bloom } = build(renderer, scene, new THREE.Camera(), false, false);
row('M3a', 'only the dedicated scene target has MSAA and depth; post targets match the integer buffer', () => {
  for (const target of [sceneTarget, composer.renderTarget1, composer.renderTarget2, taaPass.histA, taaPass.histB]) {
    assert.equal(target.texture.type, THREE.HalfFloatType);
    assert.equal(target.samples, target === sceneTarget ? 4 : 0);
    assert.equal(target.depthBuffer, target === sceneTarget);
    assert.deepEqual([target.width, target.height], [586, 1090]);
  }
  assert.deepEqual([bloom.renderTargetBright.width, bloom.renderTargetBright.height], [196, 364]);
});
row('M3b', 'scene rendering needs no buffer pin or manual swap', () => {
  assert.doesNotMatch(org, /pinSceneTarget|composer\.swapBuffers/);
  assert.match(org, /render: \(\) => \{\s*renderSceneFrame\(scene, composer\);/);
  assert.equal(taaPass.blendMat.uniforms.uGuard.value, 1);
  const classic = build(renderer, scene, new THREE.Camera(), true, true);
  assert.equal(classic.taaPass.blendMat.uniforms.uGuard.value, 0);
  assert.equal(classic.taaPass.enabled, false);
  classic.composer.dispose();
});
row('M3warm', 'the held frame primes both post effects without presenting or seeding history', () => {
  const initialized = [], warm = [];
  const r = {
    ...renderer,
    initRenderTarget(t) { initialized.push(t); },
    render() {
      warm.push(active);
      assert.equal(active.scissorTest, true);
      assert.deepEqual(active.scissor.toArray(), [0, 0, 1, 1]);
    },
  };
  const { composer: c, taaPass: taa } = build(r, scene, new THREE.Camera(), false, false);
  const { readBuffer, writeBuffer } = c;
  const before = r.getRenderTarget();
  const grade = new c.copyPass.constructor(c.copyPass.material.clone());
  c.warming = true;
  c.warmPost();
  c.insertFinishingPass(grade);
  assert.deepEqual(initialized, [readBuffer, taa.histB]);
  assert.deepEqual(warm, [taa.histA, writeBuffer]);
  assert.equal(taa.next, taa.histA);
  assert.equal(taa.validHistory, false);
  assert.equal(taa.pending, false);
  assert.equal(c.readBuffer, readBuffer);
  assert.equal(c.writeBuffer, writeBuffer);
  assert.equal(r.getRenderTarget(), before);
  for (const t of warm) {
    assert.equal(t.scissorTest, false);
    assert.deepEqual(t.scissor.toArray(), [0, 0, t.width, t.height]);
  }
  c.dispose();
});
row('M3c', 'at either parity the scene resolves into the current read buffer before additive bloom', () => {
  const buffers = new Set();
  const output = composer.passes.at(-1);
  const grade = new composer.copyPass.constructor(composer.copyPass.material.clone());
  composer.insertFinishingPass(grade);
  for (const [enabled, graded] of [[true, true], [false, true], [true, false], [false, false]]) {
    grade.enabled = graded;
    taaPass.enabled = enabled;
    const post = composer.readBuffer;
    const gradedTarget = composer.writeBuffer;
    buffers.add(post);
    draws.length = 0;
    composer.render();
    assert.equal(draws[0].object, scene);
    assert.equal(draws[0].target, sceneTarget);
    assert.equal(draws[1].material, composer.copyPass.material);
    const input = enabled ? taaPass.prev.texture : post.texture;
    assert.equal(composer.copyPass.uniforms.tDiffuse.value, sceneTarget.texture);
    if (graded) assert.equal(grade.uniforms.tDiffuse.value, input);
    assert.equal(output.uniforms.tDiffuse.value, graded ? gradedTarget.texture : input);
    assert.equal(draws[1].target, post);
    assert.equal(draws.find(d => d.material === bloom.blendMaterial).target, post);
    assert.ok(draws.slice(1).every(d => d.target !== sceneTarget));
  }
  assert.equal(buffers.size, 2);
});
composer.dispose();
const { renderSceneFrame } = await import('../organism/renderer.js');
row('M3d', 'a hidden chapter skips render traversal and returns with current world matrices', () => {
  const scene = new THREE.Scene(), chapter = new THREE.Group(), nested = new THREE.Group(), mesh = new THREE.Object3D();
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
row('M3e', 'a failed draw restores scene traversal for the next frame', () => {
  const scene = new THREE.Scene();
  assert.throws(() => renderSceneFrame(scene, { render() { throw Error('failed draw'); } }), /failed draw/);
  assert.equal(scene.matrixWorldAutoUpdate, true);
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
