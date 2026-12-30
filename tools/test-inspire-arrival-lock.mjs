/* Drive the chapter and chip with the same ticket the copy layer sees. */
import { inspireScene } from './fixtures/inspire-scene.mjs';
import { readFileSync } from 'node:fs';
import { EXITS, EXIT_SLOT } from '../inspire-exits.js';
import { HOTSPOT_OUT_K } from '../journey/constants.js';
import assert from 'node:assert/strict';
import { navigationSeconds, shortestDeltaDeg } from '../journey/navigation-timing.js';
import { startChapterEntry } from '../journey/chapter-entry.js';
import { applyChapterFrame } from '../journey/frame-application.js';
import { blendEase } from '../journey/camera-blend.js';
import { restProgress } from '../journey/route.js';
import { createCopyArrival } from '../journey/ui/copy-arrival.js';
import {
  HOTSPOT_ARRIVAL, INSPIRE_BEAT_EXTRA_S, INSPIRE_CASCADE_S, INSPIRE_COPY_VISIBLE, INSPIRE_FORM_S, INSPIRE_GAP_S,
  INSPIRE_IGNITE_S, INSPIRE_ONSETS_S,
} from '../journey/constants/copy.js';

assert.equal(INSPIRE_COPY_VISIBLE, 0.20);
assert.equal(INSPIRE_GAP_S, HOTSPOT_ARRIVAL.beatGapMs / 1000);
assert.equal(INSPIRE_GAP_S, 0.54);
assert.equal(INSPIRE_FORM_S, HOTSPOT_ARRIVAL.formMs / 1000);
assert.equal(INSPIRE_FORM_S, 0.70);
assert.equal(INSPIRE_IGNITE_S, 1.55);
assert.equal(INSPIRE_BEAT_EXTRA_S, 0.22);
assert.deepEqual([...INSPIRE_ONSETS_S], [0, 0.76, 1.52]);
// Both beats carry the same extra breath, so both gaps are equally paced.
assert.equal(INSPIRE_ONSETS_S[0], 0);
assert.equal(INSPIRE_ONSETS_S[1], INSPIRE_GAP_S + INSPIRE_BEAT_EXTRA_S);
assert.equal(INSPIRE_ONSETS_S[2], 2 * (INSPIRE_GAP_S + INSPIRE_BEAT_EXTRA_S));
assert.equal(INSPIRE_ONSETS_S[1] - INSPIRE_ONSETS_S[0], INSPIRE_ONSETS_S[2] - INSPIRE_ONSETS_S[1]);
assert.equal(INSPIRE_ONSETS_S[1] - INSPIRE_ONSETS_S[0], 0.76);
// The last beat still gets its whole INSPIRE_IGNITE_S between onset and the end.
assert.ok(Math.abs(INSPIRE_CASCADE_S - 3.07) < 1e-12);
assert.ok(Math.abs((INSPIRE_CASCADE_S - INSPIRE_ONSETS_S[2]) - INSPIRE_IGNITE_S) < 1e-12);
const targetP = restProgress('inspire');
// Exercise the real closures with fully visible rims and placeable chips.
const ui = readFileSync(new URL('../journey/ui/hotspot-frame.js', import.meta.url), 'utf8');
const advanceReveal = new Function('HOTSPOT_OUT_K', ui.slice(ui.indexOf('  function advanceReveal('),
  ui.indexOf('\n  }', ui.indexOf('  function advanceReveal(')) + 4) + '; return advanceReveal;')(HOTSPOT_OUT_K);
function fixture() {
  return createCopyArrival({ blocks: {}, actionRows: {}, heroBlock: null,
    rail: { setHeroEase() {} }, reduceMotion: { matches: false } });
}
function sceneFor(copy) {
  const scene = inspireScene(() => copy.ease('inspire'));
  scene.tick(0);
  return scene;
}
// Probe the exact boundaries independently of display refresh and rounding
// in the frame-by-frame clock. Each smoothstep starts at zero.
const at = seconds => sceneFor({ ease: () => seconds / INSPIRE_CASCADE_S });
for (const [order, slot] of [EXIT_SLOT.LEFT, EXIT_SLOT.CENTER, EXIT_SLOT.RIGHT].entries()) {
  const start = INSPIRE_ONSETS_S[order];
  assert.equal(at(start).chapter.nodeReveal(EXITS[slot].id), 0);
  assert.ok(at(start + 1e-6).chapter.nodeReveal(EXITS[slot].id) > 0);
  assert.equal(at(start + INSPIRE_FORM_S).chapter.nodeReveal(EXITS[slot].id), 1);
}

function ride(source, dur, hz = 120) {
  const STEP = 1 / hz;
  const copy = fixture();
  const fromP = restProgress(source);
  copy.step({ chapterId: source, dt: 0, travelP: fromP });
  const ticket = { fromP, targetP, phase: 0, elapsed: 0, dur };
  const scene = sceneFor(copy);
  const chips = EXITS.map(() => ({ chapter: 'inspire', revealDirect: true, a: 0 }));
  let heading = null;
  const starts = [];
  function sample(t) {
    const gate = copy.ease('inspire');
    if (heading === null && copy.debug.bands.inspire.eased >= INSPIRE_COPY_VISIBLE) heading = t;
    if (heading === null) assert.equal(gate, 0, 'no ember before visible text');
    // The first visible frame spends one step. Touchdown must neither
    // restart the cascade nor spend a second step on the same frame.
    const elapsed = heading === null ? 0 : t - heading + STEP;
    const { lit } = scene.tick(STEP);
    chips.forEach((chip, slot) => {
      const reveal = scene.chapter.nodeReveal(EXITS[slot].id);
      if (reveal > 0 && !chip.a) {
        assert.ok(lit[slot] > 0 && lit[slot] <= STEP / INSPIRE_IGNITE_S + 1e-12,
          'the front launches on the first frame of the chip');
        starts.push({ id: EXITS[slot].id, t });
      }
      if (!reveal) assert.equal(lit[slot], 0);
      advanceReveal(chip, { want: reveal > 0, gate: reveal, departureOpacity: null, dt: STEP, now: t * 1000 });
      assert.equal(chip.a, reveal, 'no independent chip clock');
      // Equip's 700 ms smoothstep, including intermediate frames on both
      // sides of touchdown. A compressed fade or a second queue must fail.
      const order = [EXIT_SLOT.LEFT, EXIT_SLOT.CENTER, EXIT_SLOT.RIGHT].indexOf(slot);
      const x = Math.max(0, Math.min(1, (elapsed - INSPIRE_ONSETS_S[order]) / INSPIRE_IGNITE_S));
      assert.ok(Math.abs(lit[slot] - x) < 1e-8, `${EXITS[slot].id} ignition at ${t}`);
      const u = Math.max(0, Math.min(1, (elapsed - INSPIRE_ONSETS_S[order]) / INSPIRE_FORM_S));
      assert.ok(Math.abs(chip.a - u * u * (3 - 2 * u)) < 1e-8, `${EXITS[slot].id} formation at ${t}`);
    });
  }
  for (let frame = 0; frame < (dur + 4) * hz; frame++) {
    const t = frame / hz;
    ticket.elapsed = Math.min(t, dur);
    ticket.phase = blendEase(ticket.elapsed / dur);
    const previous = copy.ease('inspire');
    copy.step({ chapterId: 'inspire', dt: frame === 0 ? 0 : STEP,
      travelP: fromP + (targetP - fromP) * ticket.phase, railFlight: t <= dur ? ticket : null });
    assert.ok(copy.ease('inspire') + 1e-9 >= previous, 'touchdown does not reset the welcome');
    sample(t);
  }
  assert.deepEqual(starts.map(s => s.id), ['arca', 'artcompute', 'tworp']);
  assert.ok(heading !== null && heading < dur, 'the heading appears on approach');
  assert.equal(starts[0].t, heading, 'Arca starts on the first visible heading frame');
  // The continuous envelope above is exact. Observed starts fall on frames.
  for (let i = 1; i < starts.length; i++) {
    const gap = starts[i].t - starts[i - 1].t;
    const scheduled = INSPIRE_ONSETS_S[i] - INSPIRE_ONSETS_S[i - 1];
    assert.ok(Math.abs(gap - scheduled) <= STEP + 1e-12, `${starts[i].id} gap was ${gap} at ${hz} Hz`);
  }
  assert.deepEqual(scene.tick().lit, [1, 1, 1]);
  assert.ok(chips.every(chip => chip.a === 1), 'all chips finish');
  assert.ok(copy.ease('inspire') >= 0.999, 'arrival completes');
  return { source, dur, heading, starts };
}
/* THE FIRST LEG'S OWN PRICE, read off the rubric the way journey.js reads it:
   the mission rest IS the hero pose, and the Inspire rest is INSPIRE
   (inspire/camera.js). Priced through navigationSeconds, so the leg has to
   keep the duration the rubric gives it — a turn of 111.5 deg sweeps well
   inside the ordinary band. */
const DEG = Math.PI / 180;
const missionRest = {
  r: Math.hypot(2.25, 10.4), y: 2.25, fov: 38,
  position: { x: Math.sin(Math.atan2(-2.25, 10.4)) * Math.hypot(2.25, 10.4), y: 2.25,
    z: Math.cos(Math.atan2(-2.25, 10.4)) * Math.hypot(2.25, 10.4) },
  target: { x: -2.4, y: 2.6, z: 0 },
};
const inspireRest = {
  r: 10.347294332336354, y: 10.32, fov: 43.64,
  position: { x: Math.sin(99.3440 * DEG) * 10.347294332336354, y: 10.32,
    z: Math.cos(99.3440 * DEG) * 10.347294332336354 },
  target: { x: 2.1124, y: 2.3751, z: -0.3215 },
};
const azOf = (pose) => Math.atan2(pose.position.x, pose.position.z) * 180 / Math.PI;
const legDelta = shortestDeltaDeg(azOf(missionRest), azOf(inspireRest));
const dur = navigationSeconds(missionRest, inspireRest, legDelta);
const back = navigationSeconds(inspireRest, missionRest, -legDelta);
assert.ok(dur > 2.3 && dur < 2.6, 'the first outward arc keeps the rubric tempo');
assert.ok(back > 2.3 && back < 2.6, 'preserve the return tempo');
const intro = ride('mission', dur);
const reverse = ride('equip', 2.6);
const short = ride('equip', 1.6);
ride('connect', 2.6);
ride('final', 3.12);
for (const hz of [30, 60, 100]) {
  ride('mission', dur, hz);
  ride('equip', 2.6, hz);
}
// Cross Inspire's band on the way to Equip and take the Purpose -> Mission wrap.
// Neither ticket owns an Inspire arrival, even with every rim in view.
for (const wrap of [false, true]) {
  const copy = fixture();
  const scene = sceneFor(copy);
  const source = wrap ? 'final' : 'mission';
  const chapterId = wrap ? 'mission' : 'equip';
  const fromP = restProgress(source);
  const toP = restProgress(chapterId);
  const ticket = { fromP, targetP: toP, dir: 1, phase: 0, elapsed: 0, dur: 3 };
  copy.step({ chapterId: source, dt: 0, travelP: fromP });
  if (wrap) {
    copy.prepareCopyEntry(chapterId);
    copy.step({ chapterId, dt: 0, travelP: toP, railWrap: ticket });
    copy.armCopyEntry(chapterId, ticket.dur);
  }
  for (let frame = 0; frame <= 180; frame++) {
    ticket.elapsed = frame / 60;
    ticket.phase = blendEase(ticket.elapsed / ticket.dur);
    const dt = frame === 0 ? 0 : 1 / 60;
    copy.step({ chapterId, dt, travelP: wrap ? toP : fromP + (toP - fromP) * ticket.phase,
      railWrap: wrap ? ticket : null, railFlight: wrap ? null : ticket });
    assert.equal(copy.ease('inspire'), 0, 'no Inspire gate on fly-through or wrap');
    assert.deepEqual(scene.tick(dt).lit, [0, 0, 0], 'no ignition on fly-through or wrap');
    EXITS.forEach((_, slot) => assert.equal(scene.chapter.nodeReveal(EXITS[slot].id), 0));
  }
}
// Leaving at touchdown must not substitute the finished heading for
// the partial cascade and pop the rightmost chip into the departing frame.
for (const id of ['equip', 'mission']) {
  const copy = fixture();
  const scene = sceneFor(copy);
  const ticket = { fromP: 0, targetP, phase: 1, elapsed: dur, dur };
  copy.step({ chapterId: 'mission', dt: 0, travelP: 0 });
  for (let frame = 1; frame <= 60; frame++) {
    ticket.elapsed = dur * frame / 60;
    ticket.phase = blendEase(frame / 60);
    copy.step({ chapterId: 'inspire', dt: dur / 60, travelP: targetP * ticket.phase, railFlight: ticket });
    scene.tick(dur / 60);
  }
  const earned = scene.tick().lit.slice();
  const partial = copy.ease('inspire');
  assert.ok(partial > 0 && partial < 1);
  assert.equal(scene.chapter.nodeReveal('tworp'), 0);
  const leaving = { fromP: targetP, targetP: restProgress(id), phase: 0, elapsed: 0, dur };
  copy.step({ chapterId: id, dt: 0, travelP: targetP, railFlight: leaving });
  assert.equal(copy.ease('inspire'), partial, 'interruption preserves the painted sequence');
  for (let frame = 1; frame <= 60; frame++) {
    leaving.elapsed = dur * frame / 60;
    leaving.phase = blendEase(frame / 60);
    const travelP = targetP + (leaving.targetP - targetP) * leaving.phase;
    copy.step({ chapterId: id, dt: dur / 60, travelP, railFlight: leaving });
    assert.deepEqual(scene.tick(dur / 60).lit, earned, 'departure never rewinds or advances ignition');
    assert.equal(scene.chapter.nodeReveal('tworp'), 0, 'no new chip on departure');
  }
  assert.equal(copy.ease('inspire'), 0);
}
// Intro -> Equip reaches the underside well before the final approach.
// Run the entry and UI in production order, without advancing wall time.
// Both icons must form on scene time even when rendering stalls.
const { createEquip } = await import('../journey/chapters/equip/index.js');
const { Scene, PerspectiveCamera, Group } = await import('three');
for (const hz of [20, 60, 120]) {
  const dt = 1 / hz;
  const copy = fixture();
  const camera = new PerspectiveCamera();
  camera.position.set(0, 1, 6);
  const pulses = [];
  const equip = createEquip({
    scene: new Scene(), camera, groups: { sway: new Group() }, frame: () => ({ dt }),
    pulseFrom() {}, welcomeFrom(_point, _profile, slot) { pulses.push(slot); },
  });
  const ticket = { fromP: 0, targetP: restProgress('equip'), dur: 3.1, elapsed: 0, phase: 0 };
  copy.step({ chapterId: 'mission', dt: 0, travelP: 0 });
  equip.visibility.bindCopyEase(() => copy.ease('equip'));
  equip.setArmed(true);
  equip.noteArrival('mission');
  let entry = startChapterEntry('equip', equip);
  let heading = null;
  const values = () => equip.visibility.nodeIds.map(id => equip.visibility.nodeReveal(id));
  for (let frame = 0; frame < 5 * hz; frame++) {
    const t = frame / hz;
    const step = frame ? dt : 0;
    ticket.elapsed = Math.min(t, ticket.dur);
    ticket.phase = blendEase(ticket.elapsed / ticket.dur);
    const flight = t < ticket.dur ? ticket : null;
    entry = applyChapterFrame({ equip }, entry, ticket.targetP, step, false, (_name, fn) => fn());
    copy.step({ chapterId: 'equip', dt: step, travelP: ticket.targetP * ticket.phase, railFlight: flight });
    if (heading === null && copy.debug.bands.equip.eased >= INSPIRE_COPY_VISIBLE) heading = t;
    // The chapter reads the previous UI frame's heading, so the first
    // positive step follows the threshold crossing by one frame.
    const elapsed = heading === null ? 0 : t - heading;
    values().forEach((value, i) => {
      const u = Math.max(0, Math.min(1, (elapsed - INSPIRE_ONSETS_S[i]) / INSPIRE_FORM_S));
      assert.ok(Math.abs(value - u * u * (3 - 2 * u)) < 1e-8, `Equip beat ${i} at ${t}s, ${hz}Hz`);
    });
    if (elapsed === 0) assert.deepEqual(pulses, [], 'no early ripple under the cap');
  }
  assert.ok(Math.abs((ticket.dur - heading) - (intro.dur - intro.heading)) <= dt,
    'both headings arrive at the same point before touchdown');
  assert.deepEqual(pulses, [0, 1]);
  assert.deepEqual(values(), [1, 1]);
}

const placement = fixture();
placement.step({ chapterId: 'inspire', dt: 0, travelP: targetP });
assert.equal(placement.ease('inspire'), 1, 'direct placement stays settled');
console.log('Chapter arrival timing: ok', JSON.stringify({ intro, reverse, short }));
