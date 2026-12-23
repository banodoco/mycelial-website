import assert from 'node:assert/strict';
import { ignitionAge, ignitionCrest, ignitionLight } from '../organism/ignition.js';
import { claimSpore } from '../organism/spore-territories.js';
import { EXITS, EXIT_SLOT } from '../inspire-exits.js';
import { INSPIRE_GAP_S, INSPIRE_IGNITE_S } from '../journey/constants/copy.js';
import { register } from 'node:module';
import { createHash } from 'node:crypto';

register('./fixtures/three-loader.mjs', import.meta.url);
globalThis.location = { search: '?tkdbg=1' };
globalThis.window = {};
const THREE = await import('three');
const anatomy = await import('../journey/anatomy.js');
const { createRandomGeometryHelpers } = await import('../organism/random.js');
const { createSpores } = await import('../organism/spores.js');

const random = createRandomGeometryHelpers();
const system = createSpores({
  ...random, ...anatomy,
  scene: new THREE.Scene(), mushroom: new THREE.Group(), tiltX: 0, leanZ: 0,
  capUnderY: (u, a) => anatomy.capUnderPt(u, a).y,
  pushC: (colors, tone) => colors.push(tone, tone, tone),
  makePoints(positions, colors, sizes) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('psize', new THREE.Float32BufferAttribute(sizes, 1));
    return new THREE.Points(geometry, new THREE.ShaderMaterial());
  },
});
const seat = system.setDriver({ exits: EXITS });
const { position, color, psize } = system.sporePts.geometry.attributes;
const frame = { eff: [1, 1, 1], time: 0, matrixWorld: new THREE.Matrix4() };
const snapshot = () => [color.array.slice(), psize.array.slice()];
function drive(options) {
  seat.drive({ ...frame, ...options });
  return snapshot();
}

const base = snapshot();
const positions = position.array.slice();
const settled = drive();
// Before ignition was introduced, the same seeded scene at t = 0 gave
// these exact position, color and point-size buffers.
assert.deepEqual([position.array, ...settled].map(a => createHash('sha256').update(a).digest('hex')), [
  '89a6749ec36d94b142608c05495c503b813e989544dcc3c740d3a081c923a988',
  '364baa28bfbf233a30f8053cd122ec84996681c1d0b60d6910fd2762cd5f26f4',
  '59efde0d1bd4912a6780c4de50b0075cbe1dd1a1ea8e1cbb2b4cdac97b028b00',
]);
assert.notDeepEqual(settled, base);
assert.deepEqual(drive({ lit: [0, 0, 0] }), base, 'no light or swell before ignition');
assert.deepEqual(drive({ lit: [1, 1, 1] }), settled, 'settled matches the default byte for byte');
assert.deepEqual(drive({ lit: null }), settled);
assert.deepEqual(drive({ lit: [1, 1, 1], eff: [0, 0, 0] }), base, 'departure extinguishes the lanes');
assert.deepEqual(drive({ lit: [0, 0, 0], reducedMotion: true }), base);
for (const { slot } of EXITS) {
  const active = EXITS.map(exit => Number(exit.slot === slot));
  const baseline = drive({ eff: active });
  assert.notDeepEqual(baseline, base);
  assert.deepEqual(drive({ lit: active }), baseline, 'unlit exits contribute nothing even in overlaps');
  assert.deepEqual(drive({ lit: active.map(x => x * 0.001), reducedMotion: true }), baseline,
    'positive progress lights only that exit with no wave');
}
assert.deepEqual(position.array, positions, 'lighting cannot move spores');

// Follow the centre exit alone, from the lip through the first strand's
// zero-weight endpoint. Hold drift and twinkle fixed as the front moves.
const seg = window.__emphSeg;
const lip = seg.stA.indexOf(2);
const tip = seg.s1A.indexOf(1, lip);
const rim = seg.stA.indexOf(1);
function onSegment(i, j, t = 0) {
  position.setXYZ(i, seg.axA[j] + t * seg.dxA[j], seg.ayA[j] + t * seg.dyA[j],
    seg.azA[j] + t * seg.dzA[j]);
}
const LIP = 0, MID = 1, TIP = 2, SKY = 3, FAR = 4, SIDE = 5;
onSegment(LIP, lip);
onSegment(MID, (lip + tip + 1) / 2);
onSegment(TIP, tip, 1);
position.setXYZ(SKY, 4.5, 6.2, 0); // drifting dust outside the settled route
position.setXYZ(FAR, 6.7, 7.5, 0);
assert.ok(position.getY(FAR) > seg.bMaxY[0], 'far sky is above the route bounding box');
position.setXYZ(SIDE, 4.5, 6.2, 4); // outside the expanding cone
const probes = position.array.slice();
const indices = [LIP, MID, TIP, SKY, FAR, SIDE];
const ambient = indices.map(i => [base[0][3 * i], base[1][i]]);
function wave(x, options) {
  seat.drive({ ...frame, lit: [x, 0, 0], ...options });
  return indices.map(i => [color.getX(i), psize.getX(i)]);
}
const steps = 40;
const samples = Array.from({ length: steps + 1 }, (_, i) => wave(i / steps));
assert.deepEqual(samples[0], ambient);
assert.deepEqual(position.array, probes, 'the sky wave cannot move spores');
assert.deepEqual(samples.at(-1).slice(TIP), ambient.slice(TIP), 'tip and sky return to ambient');
for (const sample of samples) assert.deepEqual(sample[SIDE], ambient[SIDE], 'no flash outside the cone');
const sky = new THREE.Vector3().fromBufferAttribute(position, SKY);
const regions = [{ a: sky, b: sky, r0: 0.1, r1: 0.2, k: 0.65 }];
const dimmed = wave(0, { regions })[SKY];
assert.ok(dimmed[0] < ambient[SKY][0]);
assert.deepEqual(wave(1, { regions })[SKY], dimmed, 'ripple leaves the dimmer intact');
for (const channel of [0, 1]) {
  function peak(i) {
    const values = samples.map(sample => sample[i][channel]);
    const max = Math.max(...values);
    assert.ok(max > values.at(-1), `probe ${i} crests above rest`);
    return values.indexOf(max);
  }
  const peaks = [LIP, MID, TIP, SKY, FAR].map(peak);
  assert.ok(peaks.every((v, i) => !i || v > peaks[i - 1]),
    `lip, mid-rise, tip, sky and far sky peak frames: ${peaks}`);
  assert.ok(Math.abs(peaks[TIP] / steps * INSPIRE_IGNITE_S - INSPIRE_GAP_S) < 0.06,
    'the tip peaks within one stagger of the next beat');
  assert.deepEqual(samples[peaks[LIP]][TIP], ambient[TIP], 'tip still dark');
  const [atSky, atRest, atPeak] = [peaks[SKY], steps, peaks[LIP]].map(n => samples[n][LIP][channel]);
  assert.ok(atSky - atRest < 0.15 * (atPeak - atRest), 'the lip has all but settled');
  const x = peaks[SKY] / steps;
  assert.deepEqual(wave(x, { reducedMotion: true }), samples.at(-1), 'no reduced-motion ripple');
  assert.deepEqual(wave(peaks[FAR] / steps, { reducedMotion: true }), samples.at(-1));
  assert.deepEqual(wave(x, { eff: [0, 1, 1] }), ambient, 'retired exit cannot light the sky');
  assert.ok(wave(x, { regions })[SKY][channel] > dimmed[channel], 'ripple reaches dimmed dust');
}

// The source and migrant rim fill later, without a crest.
onSegment(2, 0);
onSegment(3, rim, 0.5);
const probe = x => drive({ lit: [x, x, 0] });
const later = probe(0.5);
const fill = probe(0.8);
const end = probe(1);
for (const [channel, stride] of [[0, 3], [1, 1]]) {
  for (const i of [2 * stride, 3 * stride]) {
    assert.equal(later[channel][i], base[channel][i], 'source and rim wait');
    assert.ok(end[channel][i] > base[channel][i]);
    const midpoint = (base[channel][i] + end[channel][i]) / 2;
    assert.ok(Math.abs(fill[channel][i] - midpoint) < 1e-6, 'half-lit at 0.8 with no crest');
  }
}

// Exercise the authored desktop routes and tilted mushroom. Even a dot
// reached by all three cones should only get the strongest of their lifts.
const { inspireScene } = await import('./fixtures/inspire-scene.mjs');
const { tick } = inspireScene(() => 1);
const { routeExits, matrixWorld } = tick();
assert.ok(routeExits);
const desktop = lit => wave(0, { routeExits, matrixWorld, lit })[FAR];
const single = EXITS.map(({ slot }) => desktop(EXITS.map(exit => exit.slot === slot ? 0.6 : 0)));
const together = desktop([0.6, 0.6, 0.6]);
for (const channel of [0, 1]) {
  const lifts = single.map(values => values[channel]);
  assert.ok(lifts.every(value => value > ambient[FAR][channel]), 'each beat reaches the far sky');
  assert.equal(together[channel], Math.max(...lifts), 'overlapping waves never stack');
}
assert.deepEqual(desktop([1, 1, 1]), ambient[FAR]);

// Both shipped compositions divide the whole shed between the exits. Sweep
// each beat alone, then require its light to stay on its own dust.
position.array.set(positions);
for (const [innerWidth, innerHeight] of [[1440, 900], [390, 844]]) {
  Object.assign(window, { innerWidth, innerHeight });
  const { territories, routeExits, matrixWorld } = inspireScene(() => 1).tick();
  const scene = { territories, routeExits, matrixWorld };
  const claims = Array.from({ length: position.count }, (_, i) => {
    const point = [position.getX(i), position.getY(i), position.getZ(i)];
    const shares = [0, 0.5, 1].map(grain => {
      const share = claimSpore(territories, ...point, grain);
      return { owner: territories.owner, share };
    });
    return {
      // Wherever its own grain puts it, this dot belongs to this exit.
      owner: shares.every(s => s.owner === shares[0].owner) ? shares[0].owner : -1,
      full: shares.every(s => s.share === 1),
    };
  });
  const light = lit => drive({ ...scene, lit });
  const dark = light([0, 0, 0]);
  // Before the first beat only the borders recede, and only softly. The
  // deepest dust is on the line itself, where no exit has a share.
  const depth = claims.map((_, i) => 1 - dark[0][3 * i] / base[0][3 * i]);
  const deepest = Math.max(...depth);
  assert.ok(deepest > 0.35 && deepest <= 0.45 + 1e-6, `border dim is subtle: ${deepest}`);
  const line = claims.map((_, i) => i).filter(i => depth[i] > deepest - 1e-6);
  const onLine = new Set(line);
  assert.ok(line.length > 20, `dust on the borders: ${line.length}`);
  claims.forEach(({ full }, i) => { if (full) assert.equal(depth[i], 0, 'owned dust is never dimmed'); });
  const owned = claims.filter(({ owner }) => owner >= 0).length;
  assert.ok(owned > 0.9 * claims.length, `most dust has a clear owner: ${owned}`);
  for (const { slot } of EXITS) {
    const reached = new Set();
    for (let step = 1; step <= 20; step++) {
      const [colors, sizes] = light(EXITS.map(exit => exit.slot === slot ? step / 20 : 0));
      claims.forEach(({ owner }, i) => {
        const lifted = colors[3 * i] !== dark[0][3 * i] || sizes[i] !== dark[1][i];
        if (!lifted) return;
        assert.ok(!onLine.has(i), 'no beat lights a border');
        if (owner >= 0) assert.equal(owner, slot, `beat ${slot} lit dust owned by ${owner}`);
        reached.add(i);
      });
    }
    assert.ok(reached.size > 200, `beat ${slot} lights a full stream: ${reached.size}`);
  }
  // At rest the borders are gone: the same field as with no territories.
  const rest = light([1, 1, 1]);
  assert.deepEqual(rest, drive({ ...scene, territories: null, lit: [1, 1, 1] }), 'streams blend at rest');
  // The last beat dissolves them gradually, with no step into the rest.
  const kept = Array.from({ length: 101 }, (_, step) => {
    const [colors] = drive({ ...scene, lit: [1, 1, step / 100] });
    const [free] = drive({ ...scene, territories: null, lit: [1, 1, step / 100] });
    return line.reduce((sum, i) => sum + colors[3 * i], 0) / line.reduce((sum, i) => sum + free[3 * i], 0);
  });
  assert.ok(kept[50] < 0.65, `borders hold through the last peak: ${kept[50]}`);
  assert.equal(kept[100], 1);
  kept.slice(51).forEach((v, i) => assert.ok(Math.abs(v - kept[50 + i]) < 0.03, 'borders dissolve smoothly'));
  // A retiring exit resets its lit. That must not redraw the borders.
  assert.deepEqual(drive({ ...scene, eff: [1, 1, 0], lit: [1, 1, 0] }),
    drive({ ...scene, territories: null, eff: [1, 1, 0], lit: [1, 1, 0] }));
  assert.deepEqual(drive({ ...scene, lit: [0.5, 0.5, 0.5], reducedMotion: true }), rest);
  // Borders open with the last stream to arrive.
  assert.deepEqual(drive({ ...scene, eff: [1, 1, 0], lit: [0, 0, 0] }), base);
  assert.deepEqual(drive({ ...scene, eff: [0, 0, 0] }), base, 'departure restores the shed exactly');

  // A quiet shed is dim everywhere, with no swell, and its waves are muted.
  const quietAt = quiet => {
    const [colors, sizes] = drive({ ...scene, lit: [0, 0, 0], quiet });
    return { colors, sizes, wave: system.sporePts.material.uniforms.uQuiet.value };
  };
  const quiet = quietAt(1);
  assert.equal(quiet.wave, 1);
  assert.deepEqual(quiet.sizes, base[1]);
  for (let i = 0; i < claims.length; i++) {
    assert.ok(quiet.colors[3 * i] <= 0.351 * base[0][3 * i], 'no dust stands out before the first beat');
  }
  assert.equal(quietAt(0).wave, 0);
  assert.deepEqual(quietAt(0).colors, dark[0]);

  // Cross each border in small steps. The dust must dim and return smoothly.
  const { eye, fwd, across, down } = territories;
  const sweep = Array.from({ length: 801 }, (_, i) => {
    const x = -0.2 + i * 0.0005, point = eye.clone().add(fwd.clone()
      .addScaledVector(across, x).addScaledVector(down, -0.05).multiplyScalar(11));
    return { share: claimSpore(territories, ...point.toArray(), 0.5), owner: territories.owner };
  });
  assert.deepEqual(sweep.map(s => s.owner).filter((v, i, all) => v !== all[i - 1]),
    [EXIT_SLOT.LEFT, EXIT_SLOT.CENTER, EXIT_SLOT.RIGHT]);
  sweep.forEach(({ share, owner }, i) => {
    if (!i) return;
    assert.ok(Math.abs(share - sweep[i - 1].share) < 0.08, 'no step at a border');
    if (owner !== sweep[i - 1].owner) assert.equal(share, 0, 'ownership changes in the dark');
  });
}

// Phone's `skyCrest` removes one exit's off-lane cloud and nothing along its
// own lane. Exits 0 and 1 are settled, so only exit 2 has a wave.
const skyOff = [1, 1, 0];
const lane = x => ({ lit: [1, 1, x], skyCrest: skyOff });
assert.deepEqual(drive({ lit: [1, 1, 1], skyCrest: skyOff }), drive({ lit: [1, 1, 1] }),
  'resting light is byte-identical');
assert.deepEqual(drive({ lit: [1, 1, 0.6], skyCrest: null }),
  drive({ lit: [1, 1, 0.6], skyCrest: [1, 1, 1] }), 'null keeps every sky crest');
// A dot on exit 2's rising lane, mid-height (the drive above built EXITS).
const laneStart = seg.stA.indexOf(2, 2 * seg.stA.length / 3);
onSegment(LIP, laneStart + 4, 0.5);
position.setXYZ(FAR, 6.7, 7.5, 0); // sky beyond exit 2's lane
const at = (i, options) => { drive(options); return [color.getX(i), psize.getX(i)]; };
assert.notDeepEqual(at(FAR, { lit: [1, 1, 0.6] }), ambient[FAR], 'the probe sits in exit 2 sky reach');
const laneSamples = Array.from({ length: 41 }, (_, i) => {
  drive(lane(i / 40));
  return [[color.getX(FAR), psize.getX(FAR)], [color.getX(LIP), psize.getX(LIP)]];
});
for (const [far] of laneSamples) assert.deepEqual(far, ambient[FAR], 'no off-lane lift');
for (const channel of [0, 1]) {
  const values = laneSamples.map(([, dot]) => dot[channel]);
  assert.ok(Math.max(...values) > values.at(-1), 'the lane still crests above its rest');
}

// Phone's `laneSwell` only enlarges the passing crest on the lane.
{
  const before = position.array.slice();
  const growth = Array.from({ length: 41 }, (_, i) => {
    const [narrow, far] = [at(LIP, lane(i / 40)), at(FAR, { lit: [1, 1, i / 40] })];
    const wide = at(LIP, { ...lane(i / 40), laneSwell: 3 });
    assert.deepEqual(at(FAR, { lit: [1, 1, i / 40], laneSwell: 3 }), far, 'off-lane sky is not swelled');
    assert.ok(wide[1] >= narrow[1], 'a swelled crest never shrinks a lane dot');
    return wide[1] - narrow[1];
  });
  assert.ok(Math.max(...growth) > 0, 'laneSwell enlarges the on-lane crest');
  assert.deepEqual(drive({ lit: [1, 1, 1], laneSwell: 3 }), drive({ lit: [1, 1, 1] }),
    'resting light is byte-identical');
  assert.deepEqual(position.array, before, 'swell cannot move spores');
}

// Even the last, maximally staggered particle must settle exactly.
assert.equal(ignitionCrest(0), 0);
for (const riseStart of [0.22, 0.42]) {
  assert.equal(ignitionLight(ignitionAge(1, 1, riseStart, 1)), 1);
}
// At the display's frame rate, every dot's crest swells once, melts without a
// cliff, and is already at rest when its exit stops drawing it at x = 1.
const frames = Math.round(INSPIRE_IGNITE_S * 60);
for (const offset of [0, 0.25, 0.5, 0.8, 0.9, 1]) {
  for (const stagger of [0, 0.5, 1]) {
    const crest = Array.from({ length: frames + 1 },
      (_, n) => ignitionCrest(n / frames, offset, stagger));
    const top = crest.indexOf(Math.max(...crest));
    const at = `offset ${offset}, stagger ${stagger}`;
    assert.ok(crest[top] > 0.98, `full swell at ${at}`);
    assert.ok(ignitionCrest(1 - 1e-9, offset, stagger) < 1e-6, `no snap at x = 1: ${at}`);
    crest.slice(1).forEach((v, n) => {
      if (n < top) return;
      assert.ok(v <= crest[n], `one deflash at ${at}`);
      assert.ok(crest[n] - v < 0.06, `gentle frame step ${crest[n] - v} at ${at}`);
    });
    const faded = crest.findIndex((v, n) => n > top && v < 0.1);
    assert.ok((faded - top) / 60 > 0.3, `long tail at ${at}`);
  }
}
assert.equal(random.rand(), 0.953096286393702, 'next scene draw after construction and drives');
console.log('PASS Inspire spore ignition, sky ripple, settled lighting and reduced motion');
