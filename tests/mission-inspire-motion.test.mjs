import assert from 'node:assert/strict';
import test from 'node:test';
import { installVendorResolver } from '../tools/render-report-lib.mjs';
import { restProgress } from '../journey/route.js';

installVendorResolver();
const { PerspectiveCamera } = await import('../vendor/three/three.module.js');
const { createDirector, poseAt } = await import('../journey/director.js');
const { ARRIVAL_DEAD } = await import('../journey/chapters/inspire/camera.js');

test('the opening orbit has no handheld kick when navigation skips the stationary lead-in', () => {
  const end = restProgress('inspire');
  const camera = new PerspectiveCamera(38, 1.6, 0.1, 100);
  camera.position.copy(poseAt(0).pos);
  const controls = { target: poseAt(0).target.clone() };
  const director = createDirector({ camera, controls, scene: {} });
  director.setOwned(true);

  for (const hz of [60, 30, 120]) {
    // A click places the destination synchronously, then restores phase zero.
    // The first painted step jumps directly past the stationary lead-in.
    director.apply(end, 0);
    director.apply(0, 0);
    for (let i = 0; i <= 3 * hz; i++) {
      const p = end * (ARRIVAL_DEAD + (1 - ARRIVAL_DEAD) * i / (3 * hz));
      director.apply(p, 1 / hz);
      const path = poseAt(p, undefined, director.heroPose);
      assert.ok(camera.position.distanceTo(path.pos) < 1e-9, 'orbit stays on its track');
      assert.ok(controls.target.distanceTo(path.target) < 1e-9, 'gaze stays on its track');
    }
  }
});
