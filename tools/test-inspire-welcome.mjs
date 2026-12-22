import assert from 'node:assert/strict';
import { EXIT_SLOT } from '../inspire-exits.js';
import { createCopyArrival } from '../journey/ui/copy-arrival.js';
import { INSPIRE_CASCADE_S, INSPIRE_IGNITE_S, INSPIRE_ONSETS_S } from '../journey/constants/copy.js';
import { chapterAt, endOf, restProgress } from '../journey/route.js';
import { inspireScene } from './fixtures/inspire-scene.mjs';

const order = [EXIT_SLOT.LEFT, EXIT_SLOT.CENTER, EXIT_SLOT.RIGHT];
const rest = restProgress('inspire');
const dark = [0, 0, 0], full = [1, 1, 1];
function near(a, b) { assert.ok(Math.abs(a - b) < 1e-12, `${a} vs ${b}`); }

for (const phone of [false, true]) {
  globalThis.window = { innerWidth: phone ? 390 : 1280, innerHeight: 840 };
  let gate = 0;
  const reduced = { matches: false };
  const { chapter, camera, tick, lips } = inspireScene(() => gate, reduced);
  const T = chapter.transform;
  const dim = phone ? 0.54 : 0.42;
  const halo = phone ? 0.22 : 0.16;
  const strands = [], sources = [];
  chapter.group.traverse(o => {
    if (o.material?.userData.baseOpacity === 0.5) sources.push(o.material.uniforms.uOpacity);
    if (o.material?.uniforms?.uFade) strands.push(o.material.uniforms.uFade);
  });
  assert.ok(strands.length > 6);
  chapter.beginEntry();
  chapter.setReveal(0.5, 0, 0);
  const approach = tick();
  assert.deepEqual(approach.lit, dark);
  const lanes = approach.regions.filter(r => r.role === 0);
  assert.equal(lanes.length, 3);
  for (const lane of lanes) near(lane.k, (dim + 0.23) * 0.5 * T);
  chapter.drive(rest);
  const hush = tick();
  for (const lane of lanes) near(lane.k, (dim + 0.23) * T);
  assert.ok(hush.regions.filter(r => r.role !== 0).every(r => r.k === 0));
  assert.equal(hush.grad.k, 0);
  assert.ok(strands.every(s => s.value === 0));
  assert.ok(lips.every(l => l.material.opacity === 0));

  for (const [beat, slot] of order.entries()) {
    gate = (INSPIRE_ONSETS_S[beat] + 0.07) / INSPIRE_CASCADE_S;
    const frame = tick();
    near(frame.lit[slot], 0.07 / INSPIRE_IGNITE_S);
    assert.ok(lips[slot].material.opacity > halo * T, 'the rim flares above rest on its beat');
    if (!phone) assert.ok(lips[slot + 3].material.opacity > 0.34 * T);
    for (const waiting of order.slice(beat + 1)) {
      assert.equal(frame.lit[waiting], 0);
      assert.equal(lips[waiting].material.opacity, 0);
      assert.ok(frame.regions.filter(r => r.exit === waiting && r.role !== 0).every(r => r.k === 0));
      assert.equal(frame.grad.k, 0);
    }
  }

  gate = 1;
  assert.deepEqual(tick().lit, full);
  for (const lane of lanes) near(lane.k, dim * T);
  for (const i of order) {
    near(lips[i].material.opacity, halo * T);
    near(lips[i + 3].material.opacity, phone ? 0 : 0.34 * T);
  }
  if (phone) assert.ok(strands.every(s => s.value > 0));
  // The phone's tilted glow faces the eye even at the third, inward-facing fan.
  assert.deepEqual(sources.map(s => s.value), phone ? [0.5 * T, 0.5 * T, 0] : dark);
  // Departure uses presented progress even after logical progress has jumped.
  gate = 0;
  chapter.drive(1, rest);
  assert.deepEqual(tick().lit, full);
  chapter.drive(1, endOf('inspire') + 0.026);
  const departing = tick();
  assert.ok(departing.eff[0] > 0 && departing.eff[1] > 0 && departing.eff[2] === 0);
  assert.deepEqual(departing.lit, [1, 1, 0]);
  chapter.drive(1, rest);
  chapter.beginEntry();
  assert.deepEqual(tick().lit, dark, 'rapid reentry earns all three beats again');
  gate = 0.1;
  assert.ok(tick().lit[EXIT_SLOT.LEFT] > 0, 'slow first frame still ignites');
  chapter.setArmed(false);
  assert.deepEqual(tick().lit, dark);
  chapter.setArmed(true);
  chapter.drive(rest);
  chapter.snap();
  const partial = tick(0).lit.slice();
  near(partial[EXIT_SLOT.LEFT], gate * INSPIRE_CASCADE_S / INSPIRE_IGNITE_S);
  assert.equal(partial[EXIT_SLOT.CENTER], 0);
  gate *= 0.99;
  assert.deepEqual(tick().lit, partial, 'small reversal cannot replay a front');
  gate = 0;
  chapter.snap();
  assert.deepEqual(tick(0).lit, full, 'placement outside the copy band has settled spores');
  reduced.matches = true;
  assert.deepEqual(tick().lit, dark);
  gate = 1;
  const steady = tick();
  assert.ok(steady.reducedMotion);
  assert.deepEqual(steady.lit, full);
  for (const i of order) near(lips[i].material.opacity, halo * T);
  camera.position.set(0, 1, 0);
  chapter.snap();
  assert.deepEqual(sources.map(s => s.value), dark);
  assert.ok(lips.every(l => l.material.opacity === 0), 'inside the rim stays dark');
}

// Exercise the live scroll path including a stop past rest, in both directions.
for (const from of [0, restProgress('equip')]) {
  const copy = createCopyArrival({ blocks: {}, actionRows: {}, heroBlock: null,
    rail: { setHeroEase() {} }, reduceMotion: { matches: false } });
  const scene = inspireScene(() => copy.ease('inspire'));
  const step = (p, dt) => {
    copy.step({ chapterId: chapterAt(p).id, travelP: p, dt });
    scene.place(p);
    scene.chapter.drive(p);
    return scene.tick(dt).lit;
  };
  step(from, 0);
  const stop = rest + 0.03;
  const starts = [];
  for (let n = 1; n <= 600; n++) {
    const lit = step(from + (stop - from) * Math.min(1, n / 200), 0.01);
    for (const i of order) if (lit[i] > 0 && !starts.some(s => s.i === i)) starts.push({ i, n });
  }
  assert.deepEqual(starts.map(s => s.i), order);
  for (const [beat, s] of starts.entries()) {
    // Sampled on frames: equality at an onset can round to either side.
    assert.ok(Math.abs((s.n - starts[0].n) * 0.01 - INSPIRE_ONSETS_S[beat]) <= 0.01 + 1e-12);
  }
  assert.deepEqual(step(stop, 0.01), full);
  step(0.2, 0);
  scene.chapter.snap();
  assert.deepEqual(step(0.2, 0), full, '?p=0.2 settles on placement');
}
// A flight carries the shed past the lens, and an early one overtakes the
// landing's spore wave. Nothing may light before the first beat: the shed
// quietens from takeoff and stays quiet until the last beat hands it back.
for (const from of [0, restProgress('equip')]) {
  let gate = 0, journey = null;
  const { chapter, place, tick } = inspireScene(() => gate, { matches: false }, () => journey);
  const fly = (targetP, stateP = targetP) => { journey = { stateP, transitionPhase: { targetP } }; };
  const land = stateP => { journey = { stateP, transitionPhase: null }; };
  land(from);
  place(from);
  chapter.drive(from);
  assert.equal(tick().quiet, 0, 'other chapters keep their full shed');
  chapter.beginEntry();
  fly(rest);
  let last = 0;
  for (let n = 1; n <= 120; n++) {
    const p = from + (rest - from) * n / 120;
    place(p);
    chapter.drive(rest, p);
    const frame = tick();
    assert.deepEqual(frame.lit, dark, 'nothing ignites in flight');
    assert.ok(frame.quiet >= last && frame.quiet - last < 0.1, 'the shed only ever quietens, smoothly');
    if (n >= 24) assert.equal(frame.quiet, 1, 'quiet within 0.4 s of takeoff');
    last = frame.quiet;
  }
  land(rest);
  for (let n = 1; n <= 200; n++) {
    gate = n / 200;
    const { quiet, lit } = tick();
    assert.ok(quiet <= last && last - quiet < 0.03, 'the last beat returns the light smoothly');
    if (lit[EXIT_SLOT.RIGHT] === 0) assert.equal(quiet, 1, 'waiting territories stay quiet');
    last = quiet;
  }
  assert.equal(last, 0);
  // Turning away mid-flight, by click or by scroll, gives the shed back.
  for (const leave of [() => fly(restProgress('connect')), () => land(0)]) {
    gate = 0;
    chapter.beginEntry();
    fly(rest);
    for (let n = 0; n < 40; n++) last = tick().quiet;
    assert.equal(last, 1);
    leave();
    for (let n = 0; n < 40; n++) last = tick().quiet;
    assert.equal(last, 0, 'an abandoned arrival cannot leave the shed dark');
  }
  fly(rest);
  tick();
  chapter.snap();
  land(rest);
  assert.equal(tick(0).quiet, 0, 'a placement is never quiet');
}
console.log('PASS Inspire hush, rim flares, settle, retirement, replay, snap and scroll beyond rest');
