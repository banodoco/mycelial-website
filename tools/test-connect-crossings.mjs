// Exercise the chapter animators and their real material uniforms without WebGL.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installVendorResolver } from './render-report-lib.mjs';

installVendorResolver();
globalThis.location = { search: '?photos=0' };
const { makeContributors, fetchController } = await import('./test-portrait-harness.mjs');
const THREE = await import('three');
const geom = file => readFileSync(new URL('../static/geom/' + file, import.meta.url));
fetchController.mode = 'manifest-ok';
fetchController.manifest = JSON.parse(geom('manifest.json'));
fetchController.bins = Object.fromEntries(['connect', 'owned', 'final'].map(id =>
  ['static/geom/' + id + '.bin', Uint8Array.from(geom(id + '.bin')).buffer]));
await (await import('../journey/lib/baked.js')).ready;
const { arcLerp } = await import('../journey/camera-path.js');
const { blendPhase } = await import('../journey/camera-blend.js');
const { applyChapterFrame } = await import('../journey/frame-application.js');
document.addEventListener = () => {};
document.querySelectorAll = () => [];
window.addEventListener = () => {};
const { DEPART_SECONDS } = await import('../journey/manifesto/branch.js');
const { smoother } = await import('../journey/manifesto/pose.js');
const { createEntryFlight, sampleEntryFlight } = await import('../journey/manifesto/entry-flight.js');
const { poseAt } = await import('../journey/director.js');
const { restProgress } = await import('../journey/route.js');
const { createFramePublisher } = await import('../journey/frame/publication.js');
const { createConnect } = await import('../journey/chapters/connect/index.js');
const { createOwned } = await import('../journey/chapters/owned/index.js');
const { createFinal } = await import('../journey/chapters/final/index.js');

function build(generator) {
  let step = generator.next();
  while (!step.done) step = generator.next();
  return step.value;
}

for (const [width, height] of [[390, 844], [1440, 900]]) {
  globalThis.innerWidth = width;
  globalThis.innerHeight = height;
  globalThis.matchMedia = query => ({ matches: width <= 620 && query.includes('620px') });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  scene.fog = new THREE.Fog(0, 10, 50);
  const target = new THREE.Vector3(), ticks = {};
  const ground = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const obj = new THREE.Object3D();
    obj.material = { opacity: 1, userData: { uWin: {} } };
    ground.add(obj);
  }
  const mushroom = new THREE.Group(), stem = new THREE.Group();
  new THREE.Group().add(mushroom);
  const api = { scene, camera, renderer: { domElement: new EventTarget() }, controls: { target }, groups: { ground, mushroom, stem },
    addAnimator(id, fn) { ticks[id] = fn; } };
  const { frame, publish } = createFramePublisher(api);
  api.frame = frame;
  const rest = id => poseAt(restProgress(id), { pos: new THREE.Vector3(), target: new THREE.Vector3() }, undefined, width / height, width);
  const connect = createConnect(api);
  const owned = build(createOwned(api, { contributors: makeContributors(16) }));
  const final = build(createFinal(api));
  const dt = 1 / 120;
  const strands = connect.group.children.find(o => o.material?.uniforms?.uHead).material.uniforms;
  function pose(a, b, e, bow = 0, rise = 0) {
    arcLerp(a.pos, b.pos, e, camera.position, undefined, bow, rise);
    target.lerpVectors(a.target, b.target, e);
    camera.lookAt(target);
  }
  function flight(from, to, linear) {
    const fromP = restProgress(from), targetP = restProgress(to);
    const phase = blendPhase({}, linear);
    publish({ dt, routeP: targetP, transition: {
      railFlight: { linear, phase }, blend: { routeFromP: fromP, routeTargetP: targetP, play: 1 },
    } });
    return phase;
  }

  for (const from of ['equip', 'inspire', 'mission', 'final', 'owned']) {
    const a = rest(from), b = rest('connect'), dur = from === 'final' ? 4 : 3;
    connect.setArmed(true);
    connect.noteArrival(from);
    connect.beginEntry();
    connect.setBlending(true, b.pos.x, dur, 'connect');
    let entry = { id: 'connect', t: 0, dur: connect.entryDuration };
    let ready, first, last;
    for (let i = 0; i <= (dur + 5) * 120; i++) {
      const t = i * dt;
      pose(a, b, flight(from, 'connect', Math.min(1, t / dur)));
      if (t === dur) connect.setBlending(false);
      if (connect.entryReady()) ready ??= t;
      entry = applyChapterFrame({ connect }, entry, restProgress('connect'), dt, false, (_, fn) => fn());
      ticks['journey-connect'](t, dt);
      if (connect.group.visible && strands.uAmount.value * strands.uLit.value.y > 0.01) first ??= t;
      if (first && strands.uLit.value.x >= 0.999) last ??= t;
    }
    assert.equal(connect.entryDuration, 3.4);
    if (from === 'final') {
      assert.ok(Math.abs(dur - ready - 2.2) <= dt, 'Purpose opens 2.2s before landing');
      assert.ok(first - ready < 0.15);
    } else {
      assert.ok(first - ready < 0.46, from + ' first visible front delayed');
    }
    assert.ok(last - first > 2.5 && last - first < 3.6, from + ' lost its stagger');
    assert.ok(strands.uLit.value.toArray().every(v => v > 0.999));
  }

  // The branch poses its own camera. It has a rail ticket but no camBlend.
  const source = rest('connect'), destination = rest('final');
  const view = p => ({ position: p.pos, target: p.target, fov: p.fov, roll: p.roll || 0 });
  const path = createEntryFlight(view(source), view(destination), width / height);
  const ticket = { fromP: restProgress('connect'), targetP: restProgress('final'), phase: 0 };
  connect.setArmed(false);
  connect.drive(ticket.targetP);
  connect.setBlending(true, destination.pos.x, DEPART_SECONDS, 'final');
  let previous = strands.uAmount.value;
  assert.equal(previous, 1);
  for (let i = 0; i <= Math.round(DEPART_SECONDS / dt); i++) {
    const t = i * dt, p = sampleEntryFlight(path, t);
    camera.position.copy(p.position);
    target.copy(p.target);
    camera.lookAt(target);
    ticket.linear = t / DEPART_SECONDS;
    ticket.phase = smoother(ticket.linear);
    publish({ dt, routeP: ticket.targetP, transition: { railFlight: ticket } });
    ticks['journey-connect'](t, dt);
    const amount = strands.uAmount.value;
    assert.ok(amount <= previous && previous - amount <= dt * 1.01, 'tendril fade reversed or jumped');
    assert.equal(connect.group.visible, amount > 0, 'visibility clipped a live strand');
    if (i === 90) assert.ok(Math.abs(amount - 0.5) < 1e-6);
    previous = amount;
  }
  assert.equal(previous, 0);
  connect.setBlending(false);
  connect.snapLanding();
  for (let i = 0; i < 10; i++) {
    ticks['journey-connect'](DEPART_SECONDS + i * dt, dt);
    assert.ok(!connect.group.visible, 'network returned after the branch opening');
  }

  connect.setArmed(false);
  connect.snap();
  ticks['journey-connect'](0, 0);
  const a = rest('final'), b = rest('inspire');
  pose(a, b, 0);
  for (const chapter of [owned, final]) {
    chapter.setArmed(true);
    chapter.snap();
  }
  publish({ dt, routeP: restProgress('final'), transition: {} });
  for (let i = 0; i < 10; i++) {
    ticks['journey-final'](0, dt);
    ticks['journey-owned'](0, dt);
  }
  let soil;
  final.group.traverse(o => { if (o.material?.uniforms?.uSoilOn) soil = o.material.uniforms.uSoilOn; });
  assert.equal(soil.value, 1);
  assert.ok(owned.group.visible, 'Purpose includes its authored cutaway');
  const roots = ground.children[4].material;
  assert.equal(roots.opacity, 0.12);
  pose(a, b, 1); // placeAt writes the destination before announcing the blend
  for (const chapter of [owned, final]) {
    chapter.setArmed(false);
    chapter.setBlending(true, b.pos.x, 3, 'inspire', false, 1, final);
  }
  for (let i = 0; i <= 360; i++) {
    pose(a, b, flight('final', 'inspire', i / 360), 2, 1.5);
    ticks['journey-final'](i * dt, dt);
    ticks['journey-owned'](i * dt, dt);
    assert.equal(roots.opacity, 0.12, 'hero roots relit during Purpose → Inspire');
    if (!final.group.visible || soil.value < 1) {
      assert.ok(!owned.group.visible, 'underground geometry exposed through retiring soil');
    }
  }
  for (const chapter of [owned, final]) {
    chapter.setBlending(false);
    chapter.snapLanding();
  }
  for (let i = 0; i < 240; i++) {
    const before = roots.opacity;
    ticks['journey-final'](3 + i * dt, dt);
    ticks['journey-owned'](3 + i * dt, dt);
    assert.ok(!owned.group.visible);
    assert.ok(roots.opacity >= before && roots.opacity - before < 0.01, 'ground popped on landing');
  }
  assert.equal(roots.opacity, 1);
  console.log('PASS', width, height, 'Connect arrivals, Manifesto dissolve, Purpose → Inspire ground');
}
