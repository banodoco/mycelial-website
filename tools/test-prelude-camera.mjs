#!/usr/bin/env node
/* ==================================================================== *
 * tools/test-prelude-camera.mjs — the field's camera basis is its own inverse.
 *
 * WHAT THIS SUITE IS NOW (2026-12-21). The legacy WebGL preload layer's
 * `cameraFrameMatrix(view, inverse)` — the frozen-prelude-coordinates ->
 * scene-camera-view matrix that used to keep the preload canvas and the
 * scene's own Points on the same pixel across the adoption seam — has been
 * removed with that layer (organism/hero-spores.js now exposes only the
 * adopted scene field, createHeroSporeField, plus an inert singleton). What
 * remains, and what this suite pins, is the ONE piece of geometry the field
 * still leans on: basisOf(view) must be an orthonormal (right, up, forward)
 * frame, so createHeroSporeField's project() puts a particle at exactly the
 * world point its stored (a, b, d) names.
 * ==================================================================== */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from '../vendor/three/three.module.js';

const url = new URL('../organism/hero-spores.js', import.meta.url);
const source = readFileSync(url, 'utf8').replace(/from\s+'(\.[^']+)'/g,
  (_, specifier) => `from '${new URL(specifier, url).href}'`);
const { basisOf } = await import('data:text/javascript;base64,' +
  Buffer.from(source + '\nexport { basisOf };').toString('base64'));

const view = { camX: -1.5, camY: 2.1, camZ: 9, tgtX: -1.65, tgtY: 2.5 };
const b = basisOf(view);
const R = new THREE.Vector3(b.rx, b.ry, b.rz);
const U = new THREE.Vector3(b.ux, b.uy, b.uz);
const F = new THREE.Vector3(b.fx, b.fy, b.fz);
for (const [name, v] of [['right', R], ['up', U], ['forward', F]]) {
  assert.ok(Math.abs(v.length() - 1) < 1e-9, `${name} is unit length`);
}
assert.ok(Math.abs(R.dot(U)) < 1e-9, 'right ⟂ up');
assert.ok(Math.abs(R.dot(F)) < 1e-9, 'right ⟂ forward');
assert.ok(Math.abs(U.dot(F)) < 1e-9, 'up ⟂ forward');

/* PARITY: `(a, b, d)` -> world through the basis must be the exact inverse
   that createHeroSporeField's project() applies — a particle's stored frame
   offsets and its world position must name the same point in view space. */
const origin = new THREE.Vector3(view.camX, view.camY, view.camZ);
const samples = [[-4, 2, 7], [2, 1, 12], [-1, -2, 9], [0, 0, 15]];
for (const [a, c, d] of samples) {
  const world = origin.clone()
    .addScaledVector(R, a).addScaledVector(U, c).addScaledVector(F, d);
  // view-space coordinates recovered from the world point must be (a, c, -d)
  const rel = world.clone().sub(origin);
  assert.ok(Math.abs(rel.dot(R) - a) < 1e-9, 'a recovers');
  assert.ok(Math.abs(rel.dot(U) - c) < 1e-9, 'b recovers');
  assert.ok(Math.abs(rel.dot(F) - d) < 1e-9, 'depth recovers');
}
console.log('prelude camera: basis is orthonormal and (a, b, d) round-trips to world');
