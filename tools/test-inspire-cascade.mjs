/* Exercise the copy controller's public gate across live click and scrub frames. */
import assert from 'node:assert/strict';
import { blendEase } from '../journey/camera-blend.js';
import {
  INSPIRE_CASCADE_S, INSPIRE_COPY_VISIBLE, INSPIRE_FORM_S, INSPIRE_GAP_S, INSPIRE_IGNITE_S, INSPIRE_ONSETS_S,
} from '../journey/constants/copy.js';
import { chapterAt, restProgress } from '../journey/route.js';
import { createCopyArrival } from '../journey/ui/copy-arrival.js';

assert.equal(INSPIRE_COPY_VISIBLE, 0.20);
assert.equal(INSPIRE_FORM_S, 0.70);
assert.equal(INSPIRE_GAP_S, 0.54);
assert.equal(INSPIRE_IGNITE_S, 1.55);
assert.ok(Math.abs(INSPIRE_CASCADE_S - 3.07) < 1e-12);
assert.deepEqual([...INSPIRE_ONSETS_S], [0, 0.76, 1.52]);
assert.equal(INSPIRE_ONSETS_S[1] - INSPIRE_ONSETS_S[0], INSPIRE_ONSETS_S[2] - INSPIRE_ONSETS_S[1]);

const rest = restProgress('inspire');
const past = rest + 0.03;
function fixture(reduced = false) {
  const copy = createCopyArrival({ blocks: {}, actionRows: {}, heroBlock: null,
    rail: { setHeroEase() {} }, reduceMotion: { matches: reduced } });
  function tick(travelP, dt, railFlight = null) {
    const chapterId = chapterAt(railFlight ? railFlight.targetP : travelP).id;
    copy.step({ chapterId, dt, travelP, railFlight });
    return { shown: copy.debug.bands.inspire.eased, gate: copy.ease('inspire') };
  }
  return { copy, tick };
}

function near(value, expected, message) {
  assert.ok(Math.abs(value - expected) < 1e-10, `${message}: ${value} vs ${expected}`);
}

// The heading rises at different rates on each route. Count from its first
// visible frame, including that frame, right through the last ignition.
function ride(click, stop, hz, reduced = false) {
  const { tick } = fixture(reduced);
  const dur = 2.4;
  const ticket = { fromP: 0, targetP: rest, dur, elapsed: 0, phase: 0 };
  const dt = 1 / hz;
  let start;
  let gate;
  tick(0, 0);
  for (let frame = 0; frame < 6 * hz; frame++) {
    const t = frame / hz;
    ticket.elapsed = Math.min(t, dur);
    ticket.phase = blendEase(ticket.elapsed / dur);
    // Cross the carry tolerance after touchdown, then hold the new coordinate.
    // Previously a dropped ticket exposed the entire heading as the gate.
    const p = click ? (t <= dur ? rest * ticket.phase : rest + 0.0002)
      : stop * Math.min(1, t / dur);
    const sample = tick(p, frame ? dt : 0, click && t <= dur ? ticket : null);
    gate = sample.gate;
    if (start === undefined && sample.shown >= INSPIRE_COPY_VISIBLE) start = frame;
    const elapsed = start === undefined ? 0 : (frame - start + 1) / hz;
    const expected = reduced ? Number(elapsed > 0) : Math.min(1, elapsed / INSPIRE_CASCADE_S);
    near(gate, expected, `${click ? 'click' : 'scroll'} to ${stop} at ${hz} Hz, t=${t}`);
  }
  assert.equal(gate, 1, 'a stop anywhere inside the resting band finishes the cascade');
  assert.ok(click ? start / hz < dur : start / hz > dur, 'heading follows the real arrival rule');
}

for (const hz of [30, 60, 120]) {
  ride(true, rest, hz);
  ride(false, rest, hz);
  ride(false, past, hz);
}
ride(true, rest, 60, true);
ride(false, past, 60, true);

const { tick, copy } = fixture();
const dt = 1 / 60;
assert.equal(tick(0.2, 0).gate, 1, '?p=0.2 is immediately settled');
assert.equal(tick(rest + 0.0002, dt).gate, 1, 'a tiny nudge at rest does not restart the cascade');
copy.reset();
assert.equal(copy.ease('inspire'), 0);
let prev = tick(rest, dt);
for (let frame = 1; frame < 20; frame++) prev = tick(rest, dt);
const nudged = tick(rest - 0.0002, dt);
near(nudged.gate, prev.gate + dt / INSPIRE_CASCADE_S, 'a small nudge spends one frame');
assert.ok(nudged.gate * INSPIRE_CASCADE_S < INSPIRE_GAP_S, 'the second label still waits');

// Scrub away while labels are still forming. Each falling frame must release
// in proportion to the heading, even when crossing its 20% threshold.
prev = nudged;
for (let frame = 0; frame < 90; frame++) {
  const next = tick(restProgress('equip'), dt);
  if (prev.shown > 0) near(next.gate, prev.gate * next.shown / prev.shown, 'departure');
  else assert.equal(next.gate, 0);
  prev = next;
}
assert.equal(prev.gate, 0);
assert.equal(tick(past, 0).gate, 1);
assert.equal(tick(0, 0).gate, 0);
console.log('Inspire cascade passed for clicks, scrolling, nudges, departure, reduced motion and placement.');
