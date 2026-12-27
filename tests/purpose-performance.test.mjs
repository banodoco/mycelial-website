import assert from 'node:assert/strict';
import test from 'node:test';
import { DRAW_GLSL } from '../organism/shaders.js';
import { createManifestoFit } from '../journey/manifesto/fit.js';
import { createPurposeCopyFit, copyFontListener } from '../journey/layout/purpose-copy-fit.js';
import { CAMERA_SECONDS } from '../journey/manifesto/pose.js';
import { installVendorResolver } from '../tools/render-report-lib.mjs';

installVendorResolver();
const THREE = await import('../vendor/three/three.module.js');
const { createClones } = await import('../journey/chapters/final/clones.js');
const { makeUniforms } = await import('../journey/chapters/final/world.js');
const { createAerialColony } = await import('../journey/manifesto/colony.js');

test('only an unmeasured opening excludes text from preliminary panel reads', t => {
  const saved = new Map(['window', 'document', 'getComputedStyle'].map(key => [key, globalThis[key]]));
  t.after(() => {
    for (const [key, value] of saved) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });
  globalThis.window = { innerWidth: 1440, innerHeight: 900 };
  globalThis.document = {};
  const style = { display: '', setProperty() {} };
  const lines = { style, classList: { remove() {} }, clientWidth: 800 };
  const root = { style, classList: {} };
  const reads = [];
  const panel = { getBoundingClientRect() { reads.push(style.display); return { left: 40 }; } };
  let probes = 0;
  const paragraph = { scrollWidth: 500, getBoundingClientRect() {
    assert.equal(style.display, '');
    probes++;
    return { height: 610 };
  } };
  const fit = createManifestoFit(root, panel, lines, [paragraph]);
  globalThis.getComputedStyle = () => { throw Error('interrupted measurement'); };
  assert.throws(() => fit({ opening: true }), /interrupted measurement/);
  assert.equal(style.display, '', 'text restored even when measuring fails');
  globalThis.getComputedStyle = () => ({ maxHeight: '700px', paddingTop: '0px', paddingBottom: '0px' });
  fit({ opening: true });
  const first = probes;
  assert.ok(first > 0);
  fit({ opening: true });
  assert.equal(probes, first, 'a repeated opening reuses the measured result');
  const onFont = copyFontListener(() => fit({ fontsChanged: true }));
  onFont({ fontfaces: [{ family: 'Pilowlava' }] });
  assert.equal(probes, first, 'no search for a preview-card font');
  onFont({ fontfaces: [{ family: 'DM Sans' }] });
  globalThis.window.innerWidth = 1280;
  fit();
  assert.deepEqual(reads, ['none', 'none', '', '', ''], 'no hidden words on a hot open, late font or resize');
  const before = probes;
  root.hidden = true;
  onFont(new Event('loadingdone'));
  assert.equal(probes, before, 'a hidden panel waits to remeasure');
  root.hidden = false;
  fit({ opening: true });
  assert.ok(probes > before, 'an unknown load still invalidates the hidden result');
});

test('Purpose ignores document loading status and only skips known preview faces', t => {
  const saved = { window: globalThis.window, document: globalThis.document };
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  });
  globalThis.window = { innerWidth: 1280, innerHeight: 800 };
  let ranges = 0;
  globalThis.document = {
    fonts: { status: 'loaded' },
    querySelector() {},
    createRange() { ranges++; return { selectNodeContents() {}, getClientRects() { return []; } }; },
  };
  const fit = createPurposeCopyFit({
    style: { removeProperty() {}, setProperty() {} }, querySelectorAll: () => [{}],
  });
  const onFont = copyFontListener(() => fit(true));
  fit();
  document.fonts.status = 'loading';
  fit();
  document.fonts.status = 'loaded';
  const faces = ['Eubergine', '"Geosans Light"', 'PILOWLAVA', 'Monoton', 'Sixtyfour', "'Rubik Glitch'"]
    .map(family => ({ family }));
  onFont({ fontfaces: faces });
  fit();
  assert.equal(ranges, 1, 'no extra range reads while card fonts start and finish');
  for (const event of [new Event('loadingdone'), { fontfaces: [] }, { fontfaces: [{}] },
    { fontfaces: [{ family: 'An unknown family' }] }, { fontfaces: [...faces, { family: 'DM Sans' }] }]) {
    const before = ranges;
    onFont(event);
    fit();
    assert.equal(ranges, before + 1);
  }
  globalThis.window.innerWidth = 1440;
  fit();
  assert.equal(ranges, 7, 'a resize still refits the copy');
});

function specimen() {
  const stem = new THREE.Group(), mushroom = new THREE.Group();
  new THREE.Group().add(mushroom);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 2, 1], 3));
  geometry.setAttribute('aDraw', new THREE.Float32BufferAttribute([0, .8], 1));
  function stroke(start) {
    return new THREE.LineSegments(geometry, new THREE.ShaderMaterial({
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
      uniforms: { uProg: { value: 2 }, uWin: { value: new THREE.Vector2(start, start + .2) }, uOpacity: { value: .4 } },
      vertexShader: `${DRAW_GLSL}
        void main() {
          vDraw = drawAt(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }`,
      fragmentShader: 'varying float vDraw; void main() { gl_FragColor = vec4(vec3(vDraw), 1.); }',
    }));
  }
  const overlay = new THREE.LineBasicMaterial();
  overlay.userData.uWin = { value: new THREE.Vector2(.6, .8) };
  stem.add(stroke(.12));
  mushroom.add(stroke(.61), new THREE.LineSegments(geometry, overlay));
  return { groups: { stem, mushroom } };
}

test('Purpose submits each additive stroke as its window opens in either direction', () => {
  const scene = specimen();
  const source = scene.groups.mushroom.children[0];
  source.position.set(.5, 1, -.4);
  source.rotation.x = .27;
  source.scale.set(1, .9, .8);
  const clones = createClones(scene);
  const clone = clones.add({ x: 0, z: 0, gy: 0, s: 1, azFacing: 0, leanDir: 0, leanAmt: 0,
    arc: .1, reveal: .25, boost: 1, tw0: 0, phase: 0, amp: 1 });
  const layers = [];
  clone.root.traverse(o => { if (o.isLineSegments) layers.push(o); });
  assert.equal(layers.length, 3);
  const uniforms = makeUniforms(scene);
  uniforms.uAmount.value = 1;
  const counts = new Set();
  const poses = new Set();
  for (let i = 0; i <= 80; i++) {
    uniforms.uPullRaw.value = .25 + (40 - Math.abs(40 - i)) * .005;
    clones.update(i / 60, 1 / 60, uniforms);
    clone.root.updateMatrixWorld(true);
    for (const layer of layers) {
      assert.equal(layer.matrixAutoUpdate, false);
      const local = new THREE.Matrix4().compose(layer.position, layer.quaternion, layer.scale);
      assert.ok(layer.matrixWorld.equals(local.premultiply(layer.parent.matrixWorld)));
      const { material } = layer;
      if (material.isShaderMaterial) assert.equal(layer.visible, clone.uProg.value > material.uniforms.uWin.value.x);
      else assert.ok(layer.visible, 'the fogged overlay remains submitted');
    }
    poses.add(layers[1].matrixWorld.elements.join(','));
    counts.add(layers.filter(o => o.visible).length);
  }
  assert.ok(poses.size > 1, 'the leaf still inherits the moving spine');
  assert.deepEqual([...counts], [1, 2, 3]);
});

test('a graphics reset reuses the flight plan but retries its buffers in the new context', () => {
  const camera = new THREE.PerspectiveCamera(46, 1.6, .1, 1000);
  const scene = { ...specimen(), camera, scene: new THREE.Scene() };
  const field = createAerialColony(scene, []);
  const from = { position: { x: 8, y: 3, z: 9 }, target: { x: 0, y: 2, z: 0 }, fov: 46 };
  let draws = 0;
  const renderer = scene.renderer = {
    properties: {}, autoClear: true,
    getRenderTarget: () => null, setRenderTarget() {},
    getScissorTest: () => false, setScissorTest() {},
    getScissor: rect => rect, setScissor() {},
    render() {
      draws++;
      for (const o of field.group.children) o.geometry.addEventListener('dispose', () => {});
    },
  };
  assert.ok(field.prewarm(from, camera.aspect, Infinity, true));
  const key = field.warm.prepared;
  const target = {};
  field.prewarm(from, camera.aspect, 1, false, () => null);
  assert.equal(draws, 0, 'a failed link disables speculative draws for this context');
  for (let generation = 1; generation <= 2; generation++) {
    renderer.properties = {};
    assert.equal(field.warm.warmed, false);
    assert.equal(field.warm.report, null);
    assert.ok(field.prewarm(from, camera.aspect, 1, true));
    assert.equal(draws, generation - 1);
    assert.ok(field.prewarm(from, camera.aspect, 1, false, () => target));
    assert.ok(field.prewarm(from, camera.aspect, 1, false, () => target));
    assert.equal(draws, generation);
    assert.equal(field.warm.prepared, key);
    assert.equal(field.warm.warmed, true);
  }
});

test('a settled colony reuses its visible prefix until a camera, field or clock change', t => {
  const camera = new THREE.PerspectiveCamera(46, 1.6, .1, 1000);
  const scene = { ...specimen(), camera };
  const field = createAerialColony(scene, []);
  const from = { position: { x: 8, y: 3, z: 9 }, target: { x: 0, y: 2, z: 0 }, fov: 46 };
  // Only Purpose's own prewarm may attempt to talk to a renderer.
  let attempts = 0;
  scene.renderer = { get render() { attempts++; return undefined; } };
  assert.ok(field.prewarm(from, camera.aspect, Infinity, true));
  assert.ok(field.warm.prepared);
  assert.ok(field.prewarm(from, camera.aspect, 1, true));
  assert.equal(attempts, 0);
  assert.ok(field.prewarm(from, camera.aspect));
  assert.equal(attempts, 1);
  assert.ok(field.prewarm(from, camera.aspect));
  assert.equal(attempts, 1, 'no repeat uploads for the same prepared data');
  field.prepare(from, .5);
  assert.ok(field.prewarm(from, camera.aspect, Infinity, true));
  assert.equal(attempts, 1);
  assert.ok(field.prewarm(from, camera.aspect));
  assert.equal(attempts, 2, 'returning to the same aspect warms the rebuilt buffers');
  field.prepare(from, camera.aspect);
  camera.position.set(0, 100, 1);
  camera.lookAt(0, 0, 0);
  const checks = t.mock.method(THREE.Frustum.prototype, 'intersectsSphere').mock;
  const draw = (seconds = CAMERA_SECONDS, gate = 1) => field.set(gate, 30, 190, seconds);
  const objects = field.group.children;
  const state = () => objects.map(({ visible, geometry: g }) =>
    [visible, g.instanceCount, g.drawRange.start, g.drawRange.count]);
  const versions = () => objects.map(o => o.geometry.attributes.aColonyPose?.version);
  draw();
  const settled = state(), uploaded = versions();
  assert.ok(checks.callCount() > 0 && field.drawn.near + field.drawn.far > 0);
  checks.resetCalls();
  for (let i = 0; i < 10; i++) draw();
  assert.equal(checks.callCount(), 0);
  field.prepare(from, camera.aspect);
  draw();
  assert.deepEqual(versions(), uploaded, 'reopening an identical view needs no instance upload');
  camera.aspect = .45;
  camera.updateProjectionMatrix();
  draw();
  assert.notDeepEqual(state(), settled, 'resize at a frozen clock');
  camera.lookAt(0, 200, 1);
  draw();
  assert.ok(objects.every(o => !o.visible), 'zero instances and empty ranges cost no draws');
  camera.lookAt(0, 0, 0);
  camera.aspect = 1.6;
  camera.updateProjectionMatrix();
  draw();
  assert.deepEqual(state(), settled);
  field.group.position.y = 500;
  draw();
  assert.ok(objects.every(o => !o.visible));
  field.group.position.y = 0;
  draw();
  assert.deepEqual(state(), settled);
  draw(CAMERA_SECONDS, 0);
  assert.ok(objects.every(o => !o.visible));
  draw();
  assert.deepEqual(state(), settled);
  draw(0);
  assert.equal(field.drawn.near + field.drawn.far, 0);
  draw();
  assert.deepEqual(state(), settled);
});

test('a cold Manifesto press matches a complete plan on the first frame and on every handoff', t => {
  const camera = new THREE.PerspectiveCamera(46, 1.6, .1, 1000);
  camera.position.set(0, 30, 2);
  camera.lookAt(0, 0, 0);
  const scene = { ...specimen(), camera };
  const seats = [1, -3, 5].map(x => ({ x, z: -1, gy: 0, s: .4, tier: 4, reveal: .5 }));
  const reference = createAerialColony(scene, seats);
  const cold = createAerialColony(scene, seats);
  let time = 0;
  t.mock.method(performance, 'now', () => (time += 3)); // end each slice at its first yield
  const prepare = x => {
    const from = { position: { x, y: 3, z: 9 }, target: { x: 0, y: 2, z: 0 }, fov: 46 };
    reference.prepare(from, camera.aspect);
    cold.prepare(from, camera.aspect, { openingOnly: true });
  };
  const compare = (seconds, gate, returning = false) => {
    for (const field of [reference, cold]) field.set(gate, 30, 190, seconds, returning);
    assert.deepEqual(cold.drawn, reference.drawn);
    cold.group.children.forEach(({ visible, geometry }, i) => {
      const expected = reference.group.children[i];
      assert.equal(visible, expected.visible);
      if (geometry.isInstancedBufferGeometry) {
        assert.equal(geometry.instanceCount, expected.geometry.instanceCount);
        for (const name of ['aColonyPose', 'aColonyTone', 'aColonyReveal']) {
          const a = geometry.attributes[name], n = geometry.instanceCount * a.itemSize;
          assert.deepEqual(a.array.subarray(0, n), expected.geometry.attributes[name].array.subarray(0, n));
        }
      } else {
        assert.deepEqual(geometry.drawRange, expected.geometry.drawRange);
        if (gate > 0) {
          assert.deepEqual(geometry.index.array, expected.geometry.index.array);
          const name = geometry.attributes.aColonyLink ? 'aColonyLink' : 'aSporeGate';
          assert.deepEqual(geometry.attributes[name].array, expected.geometry.attributes[name].array);
        }
      }
    });
  };
  prepare(8);
  compare(0, 0);
  assert.equal(cold.drawn.near + cold.drawn.far, seats.length);
  compare(.05, 0);
  for (let i = 0; i < 10; i++) compare(.05, 0);
  compare(.02, 0, true);
  compare(0, 0, true);
  assert.equal(cold.warm.prepared, null, 'an early return can abandon the incomplete job');
  cold.setPurpose(1, 1.12, 7, 20);
  camera.aspect = 390 / 844;
  camera.updateProjectionMatrix();
  prepare(4);
  compare(0, 0);
  compare(CAMERA_SECONDS, 1); // reduced motion skips every slice
  assert.equal(cold.warm.prepared, reference.warm.prepared);
  compare(5, 0, true);
  // A narrow landscape window also uses the phone climb. A resize between
  // slices must not blend two camera paths into the same plan.
  const saved = globalThis.window;
  t.after(() => { if (saved) globalThis.window = saved; else delete globalThis.window; });
  globalThis.window = { innerWidth: 640, innerHeight: 400 };
  camera.aspect = 1.6;
  camera.updateProjectionMatrix();
  prepare(-8);
  compare(0, 0);
  globalThis.window.innerWidth = 1440;
  const prior = cold.warm.prepared;
  for (let i = 1; i < 300 && cold.warm.prepared === prior; i++) cold.set(0, 30, 190, i / 60);
  assert.equal(cold.warm.prepared, reference.warm.prepared, 'normal opening completes in slices');
  compare(5.49, 0);
  compare(5.51, .0001);
  compare(CAMERA_SECONDS, 1);
  const narrow = cold.warm.prepared;
  prepare(-8);
  compare(CAMERA_SECONDS, 1);
  assert.notEqual(cold.warm.prepared, narrow, 'a new opening picks the desktop path');
});
