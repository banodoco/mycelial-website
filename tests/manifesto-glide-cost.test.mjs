import assert from 'node:assert/strict';
import test from 'node:test';
import { createGlide, glideAnchor, glideVelocity, sampleGlide } from '../journey/manifesto/glide.js';
import { CAMERA_SECONDS, manifestoPose } from '../journey/manifesto/pose.js';

const rest = { position: { x: 8, y: 3, z: 9 }, target: { x: 0, y: 2, z: 0 }, fov: 46 };
const land = { position: { x: -5, y: -2, z: 3 }, target: { x: 0, y: .5, z: 0 }, fov: 40 };

test('a matching return reuses the projection grid but samples with the actual incoming velocity', t => {
  const hypot = t.mock.method(Math, 'hypot').mock;
  for (const aspect of [1.6, 390 / 844]) {
    const now = manifestoPose(rest, 8, aspect);
    const before = manifestoPose(rest, 7.98, aspect);
    const anchor = glideAnchor(now, land, aspect);
    const velocity = glideVelocity(before, now, .02, aspect, anchor);
    const prior = createGlide(now, land, aspect);
    const options = { velocity, anchor, min: 6.1 };
    const fresh = createGlide(now, land, aspect, options);
    assert.ok(hypot.callCount() >= 24 * 9 * 7);
    hypot.resetCalls();
    const reused = createGlide(structuredClone(now), structuredClone(land), aspect, { ...options, prior });
    assert.ok(hypot.callCount() < 20, 'did not project a second grid');
    assert.deepEqual(reused, fresh);
    for (const k of [0, .01, .1, .5, .99, 1]) assert.deepEqual(sampleGlide(reused, k), sampleGlide(fresh, k));
  }
});

test('changed pose, landing, anchor, aspect and mid-flight redirects cannot use a stale distance', () => {
  const aspect = 1.6;
  const top = manifestoPose(rest, CAMERA_SECONDS, aspect);
  const flight = createGlide(top, land, aspect);
  const prior = { ...flight, get travel() { assert.fail('stale projection grid'); } };
  const mid = sampleGlide(flight, .4);
  const previous = sampleGlide(flight, .39);
  const anchor = glideAnchor(mid, rest, aspect);
  const velocity = glideVelocity(previous, mid, .01 * flight.seconds, aspect, anchor);
  for (const [from, to, ratio, options] of [
    [{ ...top, fov: top.fov + 1e-10 }, land, aspect, {}],
    [top, { ...land, roll: .001 }, aspect, {}],
    [top, land, aspect, { anchor: { ...flight.anchor, x: flight.anchor.x + 1 } }],
    [top, land, aspect + 1e-10, {}],
    [mid, rest, aspect, { anchor, velocity }],
    [land, rest, aspect, {}], // emerging from below ground skips the grid
  ]) {
    const fresh = createGlide(from, to, ratio, options);
    assert.deepEqual(createGlide(from, to, ratio, { ...options, prior }), fresh);
  }
});
