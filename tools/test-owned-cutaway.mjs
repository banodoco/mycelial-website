// Exercise the live animator, including the blend latch and OW-5 pulse.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { installVendorResolver } from './render-report-lib.mjs';

const arc = process.argv[2];
if (!arc) {
  // The rotations are fixed at module load, as on a page reload.
  for (const mode of ['c', 'a', 'orig']) {
    execFileSync(process.execPath, [fileURLToPath(import.meta.url), mode], { stdio: 'inherit' });
  }
  process.exit(0);
}

installVendorResolver();
globalThis.location = { search: `?arc=${arc}&photos=0` };
const { THREE, makeContributors, fetchController } = await import('./test-portrait-harness.mjs');
const geom = file => readFileSync(new URL('../static/geom/' + file, import.meta.url));
fetchController.mode = 'manifest-ok';
fetchController.manifest = JSON.parse(geom('manifest.json'));
fetchController.bins = { 'static/geom/owned.bin': Uint8Array.from(geom('owned.bin')).buffer };
const baked = await import('../journey/lib/baked.js');
await baked.ready;
assert.ok(baked.isBaked('owned'));
const { poseAt } = await import('../journey/director.js');
const { restProgress } = await import('../journey/route.js');
const { arcLerp } = await import('../journey/camera-path.js');
const { createOwned } = await import('../journey/chapters/owned/index.js');
const { createReaderDepth } = await import('../journey/chapters/owned/reader-depth.js');

for (const [width, height] of [[1440, 900], [430, 932]]) {
  globalThis.innerWidth = width;
  globalThis.innerHeight = height;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  let tick;
  const build = createOwned({ scene, camera, addAnimator(_, fn) { tick = fn; } },
    { contributors: makeContributors(16) });
  let step = build.next();
  while (!step.done) step = build.next();
  const chapter = step.value;
  const { group, leg, portraits, substrate } = chapter;
  const front = group.children.at(-1).material.uniforms;
  let waves = 0, surges = 0, t = 0;
  portraits.wavePulse = () => waves++;
  substrate.surge = () => surges++;
  const position = p => poseAt(p, undefined, undefined, width / height, width).pos.clone();
  const rest = id => position(restProgress(id));
  function frame(pos) {
    camera.position.copy(pos);
    tick(t += 1 / 120, 1 / 120);
    assert.equal(waves, surges);
    return front.uGrow.value;
  }

  chapter.setArmed(true);
  chapter.snap();
  const owned = rest('owned');
  const local = leg.frameAt(restProgress('owned'), width / height).pos;
  assert.ok(group.localToWorld(local).distanceTo(owned) < 1e-8);
  assert.deepEqual(chapter.hoverZones()[0].world(), chapter.nodeWorld('root-crown'));
  const yaw = group.rotation.y;
  const reader = createReaderDepth(scene, group, portraits, 0xffcc88);
  reader.setDepth(12);
  reader.setDepth(0);
  assert.equal(group.rotation.y, yaw);

  for (let pass = 1; pass <= 2; pass++) {
    let previous = 0;
    for (let i = 523; i <= 970; i++) {
      const grow = frame(position(i / 1000));
      if (i <= 765) assert.equal(grow, 0, 'dive and rest must stay dark');
      if (i <= 725) assert.equal(waves, pass - 1);
      assert.ok(grow >= previous, `growth reversed at ${i}`);
      if (i >= 822) {
        assert.equal(grow, 1.15);
        assert.equal(front.uFade.value, 1, `cutaway gap at ${i}`);
      }
      previous = grow;
    }
    assert.equal(waves, pass);
    for (let i = 970; i >= 523; i--) {
      const grow = frame(position(i / 1000));
      assert.ok(grow <= previous, `reverse grew at ${i}`);
      previous = grow;
    }
    assert.equal(waves, pass, 'no second pulse on return');
  }

  for (const [from, to] of [['connect', 'owned'], ['owned', 'connect'], ['owned', 'final'],
    ['final', 'owned'], ['owned', 'mission'], ['mission', 'owned'], ['connect', 'final']]) {
    const a = rest(from), b = rest(to);
    const visible = id => id === 'owned' || id === 'final';
    chapter.setArmed(visible(from));
    chapter.snap();
    for (let i = 0; i < 120; i++) frame(a);
    const atRest = front.uGrow.value;
    chapter.setArmed(visible(to));
    chapter.setBlending(true, b.x, 1, to);
    assert.equal(frame(a), atRest, `${from} → ${to} changed on click`);
    for (let i = 1; i <= 120; i++) {
      const grow = frame(arcLerp(a, b, i / 120, new THREE.Vector3()));
      if (from !== 'final') assert.equal(grow, 0, `flash during ${from} → ${to}`);
    }
    chapter.setBlending(false);
    chapter.snapLanding();
    for (let i = 0; i < 120; i++) frame(b);
    assert.equal(front.uGrow.value, to === 'final' ? 1.15 : 0);
    assert.equal(waves, 2, `off-corridor pulse on ${from} → ${to}`);
  }

  // The direct arcs surface before reaching the growth corridor. A flight
  // redirected through it underground must still draw and pulse there.
  chapter.snap();
  frame(owned);
  chapter.setBlending(true, rest('final').x, 1, 'final');
  assert.equal(frame(owned), 0);
  assert.ok(frame(position(0.79)) > 0);
  assert.equal(waves, 2);
  frame(position(0.80));
  assert.equal(waves, 3);
  console.log(`Owned cutaway passed, arc=${arc}, ${width}×${height}`);
}
