import assert from 'node:assert/strict';
import test from 'node:test';
import { blendEase, blendEaseRate, blendPhase, blendPhaseRate, createCameraBlendStepper } from '../journey/camera-blend.js';
import { applyChapterFrame } from '../journey/frame-application.js';
import { startChapterEntry } from '../journey/chapter-entry.js';
import { CONNECT_ENTRY_DURATION_S } from '../journey/chapters/connect/entry-timing.js';
import { restProgress } from '../journey/route.js';
import { installVendorResolver } from '../tools/render-report-lib.mjs';

installVendorResolver();
const { PerspectiveCamera, Vector3 } = await import('../vendor/three/three.module.js');
const { poseAt } = await import('../journey/director.js');
const { ordinaryDeltaRad } = await import('../journey/navigation-timing.js');

test('the return and other jumps keep the original clock', () => {
  for (const flight of [{ slowedEquipExit: false }, { routeFaithful: true }, {}]) {
    for (const f of [0, 0.15, 0.4, 0.5, 0.85, 1]) {
      assert.equal(blendPhase(flight, f), blendEase(f));
      assert.equal(blendPhaseRate(flight, f), blendEaseRate(f));
    }
  }
});

// Fly the real compositor from the Equip rest to the Connect rest and record
// where the cap (0, 3.3, 0) lands on screen.
function fly(width, height) {
  const aspect = width / height;
  const rest = (id) => poseAt(restProgress(id),
    { pos: new Vector3(), target: new Vector3(), fov: 38 }, undefined, aspect, width);
  const a = rest('equip'), b = rest('connect');
  const camera = new PerspectiveCamera(a.fov, aspect, 0.1, 500);
  const controls = { target: new Vector3() };
  const step = createCameraBlendStepper({ camera, controls }, { owned: true },
    { setLookOverride() {} }, (_name, fn) => fn(), () => {});
  const az1 = ordinaryDeltaRad('equip', 'connect',
    Math.atan2(a.pos.x, a.pos.z), Math.atan2(b.pos.x, b.pos.z), false);
  const blend = {
    t: 0, dur: 1, play: 1, pos0: a.pos.clone(), tgt0: a.target.clone(), fov0: a.fov, az1,
    anchor: { x: 0, y: 3.3, z: 0 }, look: {}, look0: {}, look1: {},
  };
  const at = (f) => {
    // The director writes the destination pose before the blend composes.
    camera.position.copy(b.pos); controls.target.copy(b.target); camera.fov = b.fov;
    blend.t = f;
    step(blend, null, 0);
    camera.updateMatrixWorld();
    const cap = new Vector3(0, 3.3, 0).project(camera);
    return { x: cap.x, y: cap.y, pos: camera.position.clone(), tgt: controls.target.clone(), fov: camera.fov };
  };
  return { at, a, b };
}

test('Equip to Connect settles the cap on one screen-space deceleration', () => {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const { at, a, b } = fly(width, height);
    for (const [f, pose] of [[0, a], [1, b]]) {
      const got = at(f);
      assert.ok(got.pos.distanceTo(pose.pos) < 1e-6, `eye at ${f}`);
      assert.ok(got.tgt.distanceTo(pose.target) < 1e-6, `gaze at ${f}`);
      assert.ok(Math.abs(got.fov - pose.fov) < 1e-9, `lens at ${f}`);
    }
    for (const [from, to] of [[0, 1e-4], [1 - 1e-4, 1]]) {
      const p = at(from), q = at(to);
      assert.ok(q.pos.distanceTo(p.pos) < 1e-5 && q.tgt.distanceTo(p.tgt) < 1e-5,
        'zero velocity at both ends');
    }
    const samples = Array.from({ length: 61 }, (_, i) => at(0.7 + 0.3 * i / 60));
    const start = samples[0], end = samples.at(-1);
    let last = start;
    for (const s of samples.slice(1)) {
      for (const axis of ['x', 'y']) {
        assert.ok((s[axis] - last[axis]) * (end[axis] - start[axis]) >= -1e-9,
          `${width}: ${axis} never turns back`);
      }
      // Both axes have the same share of their travel left: neither stops early.
      const left = (axis) => (end[axis] - s[axis]) / (end[axis] - start[axis]);
      assert.ok(Math.abs(left('x') - left('y')) < 0.02, `${width}: x and y land together`);
      last = s;
    }
  }
});

test('a chapter entry ticket outlives its camera gate and is dropped once complete', () => {
  let ready = false;
  const chapters = {
    connect: {
      entryDuration: CONNECT_ENTRY_DURATION_S, driveEntry() {}, entryReady: () => ready,
    },
  };
  let entry = startChapterEntry('connect', chapters.connect);
  const tick = () => {
    entry = applyChapterFrame(chapters, entry, 0, 0.1, false, (_name, fn) => fn());
  };
  for (let i = 0; i < 50; i++) tick();
  assert.ok(entry, 'held while the camera cannot show the arrival');
  ready = true;
  for (let t = 0; t < CONNECT_ENTRY_DURATION_S - 0.15; t += 0.1) tick();
  assert.ok(entry);
  tick(); tick();
  assert.equal(entry, null);
});
