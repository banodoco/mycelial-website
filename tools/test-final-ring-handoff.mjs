import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installVendorResolver } from './render-report-lib.mjs';

// Exercise the actual ring setter with its material-owned slots. The
// regression was a visibility switch at full light, not a changed shader.
const source = readFileSync(new URL('../journey/chapters/final/ring.js', import.meta.url), 'utf8');
const method = source.match(/setAerial\(amount\) \{([\s\S]*?)\n {4}\},/);
assert.ok(method, 'ring exposes its continuous representation handoff');
const bodyAmount = { value: .63 };
const strandMat = { uniforms: { uOpacity: { value: 1.15 }, uAmount: bodyAmount } };
const glowMat = { uniforms: { uOpacity: { value: 1.5 }, uAmount: bodyAmount } };
const ringLines = { visible: true }, ringGlows = { visible: true };
const setAerial = new Function('strandMat', 'glowMat', 'ringLines', 'ringGlows',
  `return function(amount) {${method[1]}\n};`)(strandMat, glowMat, ringLines, ringGlows);
for (const amount of [0, .2, .5, .8, .9999, 1, .8, .2, 0]) {
  setAerial(amount);
  assert.ok(Math.abs(strandMat.uniforms.uOpacity.value / 1.15 + amount - 1) < 1e-12,
    'old and aerial body light make one continuous handoff');
  assert.ok(Math.abs(glowMat.uniforms.uOpacity.value / 1.5 + amount - 1) < 1e-12,
    'ring glow follows the same handoff as its tissue');
  assert.equal(ringLines.visible, amount < 1, 'hide the batch only after its light reaches zero');
  assert.equal(ringGlows.visible, amount < 1);
  assert.equal(bodyAmount.value, .63, 'handoff cannot change near clones or shared chapter presence');
}
setAerial(true);
assert.equal(ringLines.visible, false, 'mobile retains its fully aerial representation');
setAerial(false);
assert.equal(strandMat.uniforms.uOpacity.value, 1.15, 'ordinary Purpose retains authored brightness');
assert.equal(glowMat.uniforms.uOpacity.value, 1.5);
const owner = readFileSync(new URL('../journey/chapters/final/index.js', import.meta.url), 'utf8');
assert.match(owner, /ring\.setAerial\(mobile \? 1 : ringSeatLevel\)/,
  'the live branch passes its fractional handoff, not a three-second boolean switch');
const expression = owner.match(/ringSeatLevel = (normalSeatLevel[^;]+);/)[1];
const level = new Function('normalSeatLevel', 'ringSeatHold', 'seatRetirement', `return ${expression}`);
assert.equal(level(.4, 1, 0), .4, 'ascent keeps the live seat fraction');
assert.equal(level(.4, 1, 1), 1, 'away retirement holds old proxies hidden');
assert.equal(level(.4, 1, .5), .7, 'Purpose retarget releases the hold continuously');
assert.match(owner, /sky\.setOriginalRingPresence\(mobile \? 0 : 1 - ringSeatLevel\)/,
  'far spores see the actual original ring representation');
const originalLight = new Function('mobile', 'held', 'ringSeatLevel',
  'return ' + owner.match(/const originalLight = ([^;]+);/)[1]);
assert.equal(originalLight(false, 1, .5), .5, 'half the desktop ring remains under the incoming shells');
assert.equal(originalLight(false, 0, .5), 0, 'a direct flight from another chapter has no ring to compensate');
assert.equal(originalLight(true, 1, .5), 0, 'mobile already uses the detailed mushrooms throughout');
assert.equal(originalLight(false, 1, 1), 0, 'a retired ring contributes no extra light');
// The landing hand-back (progress null) must not relight the colony's copies
// of the ring over the returned originals (2026-11 landing flash): on
// desktop they stay at the 0 the descent faded them to, whatever `seats`
// defaults to; the branch's last descent frame passes 0 as well.
{
  const seatExpr = owner.match(/const seatAmount = ([^;]+);/)[1];
  const seatAmount = new Function('mobile', 'held', 'progress', 'seats', `return ${seatExpr}`);
  assert.equal(seatAmount(false, 1, null, 1), 0, 'desktop hand-back retires the colony seat copies');
  assert.equal(seatAmount(false, 1, 0, 0), 0, 'last descent frame: copies already at 0 (no step at landing)');
  assert.equal(seatAmount(false, 1, .5, .4), .4, 'ascent/descent keep the branch seat light');
  assert.equal(seatAmount(true, .7, null, 1), .7, 'phones keep their aerial representation at Purpose');
  assert.match(owner, /sky\.setAerialSeatAmount\(progress === null \? 0 : seatAmount/, 'sky and colony agree at hand-back');
}
installVendorResolver();
const THREE = await import('three');
const { collectWarmPrograms } = await import('../journey/chapters/final/index.js');
const { createClones } = await import('../journey/chapters/final/clones.js');
const { makeStrandMat, makePointsMat, makeUniforms } = await import('../journey/chapters/final/world.js');

// Use a real clone with one shell, including the hidden root and shell states.
const stem = new THREE.Group().add(new THREE.Mesh());
const mushroom = new THREE.Group();
new THREE.Group().add(mushroom);
const clones = createClones({ groups: { stem, mushroom } });
const clone = clones.add({ x: 0, z: 0, gy: 0, s: 1, azFacing: 0, leanDir: 0, leanAmt: 0,
  arc: 0, boost: 0, tw0: 0, phase: 0, amp: 0, reveal: .5, revealIn: .25, omitOnPhone: true });
const uniforms = makeUniforms({});
uniforms.uAmount.value = 1;
function visibleAt(pull) {
  uniforms.uPullRaw.value = pull;
  clones.update(0, 0, uniforms);
  return clone.root.visible;
}
assert.equal(visibleAt(.25), false);
assert.equal(visibleAt(.251), true);
globalThis.window = { innerWidth: 390, innerHeight: 844 };
assert.equal(visibleAt(1), false, 'portrait omission survives reveal');
delete globalThis.window;
uniforms.uRevIn.value = 0;
assert.equal(visibleAt(.501), true);
assert.equal(visibleAt(.5), false, 'reverse scrub hides the whole clone at its departure threshold');
assert.deepEqual(collectWarmPrograms(clones.group), clone.shells, 'hidden shells still compile');

// Different uniforms reuse programs. Different source, side or instancing needs a representative.
const strand = new THREE.LineSegments(undefined, makeStrandMat({}, 1));
const points = new THREE.Points(undefined, makePointsMat({}, 1));
const duplicate = new THREE.Points(undefined, makePointsMat({}, .2));
const vertex = new THREE.Points(undefined, points.material.clone());
vertex.material.vertexShader += '\n// distinct vertex';
const fragment = new THREE.Points(undefined, points.material.clone());
fragment.material.fragmentShader += '\n// distinct fragment';
const back = new THREE.Points(undefined, points.material.clone());
back.material.side = THREE.BackSide;
const instanced = new THREE.Points(new THREE.InstancedBufferGeometry(), points.material);
const variants = [strand, points, vertex, fragment, back, instanced];
const group = new THREE.Group().add(...variants, duplicate);
assert.deepEqual(collectWarmPrograms(group), variants);
console.log('PASS ring handoff, reversible clone visibility and hidden program discovery.');
