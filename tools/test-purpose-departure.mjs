// Exercise the real departure ladder, including each body's growth-front light.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installVendorResolver } from './render-report-lib.mjs';

installVendorResolver();
globalThis.location = { search: '?photos=0' };
const { fetchController } = await import('./test-portrait-harness.mjs');
const THREE = await import('three');
const geom = file => readFileSync(new URL('../static/geom/' + file, import.meta.url));
fetchController.mode = 'manifest-ok';
fetchController.manifest = JSON.parse(geom('manifest.json'));
fetchController.bins = { 'static/geom/final.bin': Uint8Array.from(geom('final.bin')).buffer };
await (await import('../journey/lib/baked.js')).ready;
document.addEventListener = () => {};
document.querySelectorAll = () => [];
window.addEventListener = () => {};
const { createFinal } = await import('../journey/chapters/final/index.js');
const { poseAt } = await import('../journey/director.js');
const { restProgress } = await import('../journey/route.js');

for (const [width, height, duration] of [[1440, 900, 3.7371], [390, 844, 3.6936]]) {
  globalThis.innerWidth = width;
  globalThis.innerHeight = height;
  globalThis.matchMedia = query => ({ matches: width <= 620 && query.includes('620px') });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  scene.fog = new THREE.Fog(0, 10, 50);
  const target = new THREE.Vector3(), mushroom = new THREE.Group();
  new THREE.Group().add(mushroom);
  const transitionPhase = { linear: 0 };
  let tick;
  const generator = createFinal({
    scene, camera, renderer: { domElement: new EventTarget() }, controls: { target },
    groups: { ground: new THREE.Group(), mushroom, stem: new THREE.Group() },
    frame: () => ({ transitionPhase }),
    addAnimator(id, fn) { if (id === 'journey-final') tick = fn; },
  });
  let step = generator.next();
  while (!step.done) step = generator.next();
  const final = step.value;
  const rest = poseAt(restProgress('final'), { pos: new THREE.Vector3(), target }, undefined, width / height, width);
  camera.position.copy(rest.pos);
  camera.lookAt(target);
  const dt = 1 / 60;
  // Start the fade at different points in the travelling pulse's cycle.
  let worst = 0;
  for (const wait of [2, 5, 8, 11, 14]) {
    final.setArmed(true);
    final.snap();
    tick(0, 0);
    for (let i = 1; i <= wait * 60; i++) tick(i * dt, dt);
    let previous = final.transitionTelemetry().bodies;
    assert.ok(previous.some(v => v > .75), 'Purpose must start lit');
    transitionPhase.linear = 0;
    final.setArmed(false);
    final.setBlending(true, 0, duration, 'connect');
    let drop = 0, last = 0;
    for (let i = 1; i <= Math.ceil(duration * 60); i++) {
      transitionPhase.linear = Math.min(1, i * dt / duration);
      tick(wait + i * dt, dt);
      const current = final.transitionTelemetry().bodies;
      for (const [j, value] of current.entries()) {
        assert.ok(previous[j] >= .02 || value < .02, 'retired body must stay dark');
        drop = Math.max(drop, previous[j] - value);
      }
      if (current.some(v => v >= .02)) last = i * dt;
      previous = current;
    }
    final.setBlending(false);
    worst = Math.max(worst, drop);
    assert.ok(last < duration * .6, 'Purpose must clear before 60% of the flight');
    assert.ok(drop <= .1, 'Purpose drops ' + drop + ' in one frame at ' + width);
  }
  console.log('PASS', width, height, 'Purpose → Connect max one-frame drop', worst.toFixed(4));
}

// Spores leave before their body, top first. The law is the shader's own
// source, run here in JS, against the rungs the live field was built with.
const { SPORE_RETRACT_GLSL } = await import('../journey/chapters/final/clones.js');
const { SPORE_SOURCES } = await import('../journey/chapters/final/world.js');
const law = new Function(`
  const { min, max } = Math;
  const mix = (a, b, t) => a + (b - a) * t;
  const smoothstep = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  ${SPORE_RETRACT_GLSL.replace(/float (\w+)\(([^)]*)\)/g,
    (_, name, args) => `function ${name}(${args.replaceAll('float ', '')})`).replaceAll('float ', 'const ')}
  return { departWidth, sporeRetract };`)();
{
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  scene.fog = new THREE.Fog(0, 10, 50);
  const mushroom = new THREE.Group();
  new THREE.Group().add(mushroom);
  const generator = createFinal({
    scene, camera, renderer: { domElement: new EventTarget() }, controls: { target: new THREE.Vector3() },
    groups: { ground: new THREE.Group(), mushroom, stem: new THREE.Group() },
    frame: () => ({}), addAnimator() {},
  });
  let step = generator.next();
  while (!step.done) step = generator.next();
  let plumes;
  step.value.group.traverse(o => { if (o.geometry?.getAttribute('aOut')) plumes = o; });
  assert.match(plumes.material.vertexShader, /sporeRetract\(aOut/, 'plumes must retract on their owner');
  const gate = plumes.geometry.getAttribute('aGate'), out = plumes.geometry.getAttribute('aOut');
  const bodyRungs = step.value.seats.filter(s => s.tier <= 2).map(s => Math.fround(s.reveal));
  const owners = new Set();
  for (let i = 0; i < gate.count; i++) if (gate.getY(i) === 0) owners.add(out.getX(i));
  assert.equal(owners.size, new Set(SPORE_SOURCES).size, 'every shedding body keeps its own plume');
  for (const rung of owners) {
    assert.ok(bodyRungs.includes(rung), 'plume rung ' + rung + ' must be its body\'s departure rung');
    const width = law.departWidth(rung);
    assert.equal(law.sporeRetract(rung, width, 1, 1.12), 1, 'whole plume stands at the Purpose rest');
    for (let pull = 1.12; pull >= rung; pull -= 0.002) {
      const top = law.sporeRetract(rung, width, 1, pull), foot = law.sporeRetract(rung, width, 0, pull);
      assert.ok(top <= foot, 'the highest spores must leave first');
      if (foot > 0) assert.ok((pull - rung) / width >= 0.7, 'spores outlive their body at rung ' + rung);
    }
  }
  console.log('PASS', owners.size, 'plumes retract top-down ahead of their own bodies');
}
