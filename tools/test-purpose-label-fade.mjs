import assert from 'node:assert/strict';
import { createPurposeLabelFade, PURPOSE_LABEL_IN_S, PURPOSE_LABEL_OUT_S } from '../journey/ui/purpose-label-fade.js';
assert.equal(PURPOSE_LABEL_IN_S, .45, 'the label-in token mirrors --rail-label-in');
assert.equal(PURPOSE_LABEL_OUT_S, .95, 'the label-out token mirrors --rail-label-out');
const fade = createPurposeLabelFade();
let now = 0;
const tick = (show, dt = 1000 / 60, extra = {}) => fade.step({ now: now += dt, show, ...extra });
assert.equal(tick(false), 0, 'cold mount is transparent');
assert.equal(tick(true, 8000), 0, 'first visible frame cannot spend cold stall time');
let previous = 0;
for (let i = 0; i < 70; i++) {
  const value = tick(true);
  // A .45s smoothstep over a 60fps frame peaks at 1.5 * (1/60) / .45 = .056;
  // the bound is the displayed-frame step, not the old 1.1s speed.
  assert.ok(value >= previous && value - previous < .06, 'bounded monotone reveal');
  previous = value;
}
assert.equal(previous, 1);
assert.equal(tick(false), 1, 'departure begins at the painted opacity');
for (let i = 0; i < 5; i++) previous = tick(false);
assert.equal(tick(true), previous, 'interrupted fade reverses without a jump');
// The fade-out now rides the .95s --rail-label-out token, so a .4s departure
// is still mid-glide rather than already parked at zero.
for (let i = 0; i < 70; i++) tick(true);
assert.equal(tick(false), 1, 'fade-out starts at the painted opacity');
let departing = 1;
for (let i = 0; i < 24; i++) departing = tick(false);
assert.ok(departing > .1 && departing < .9, `a .4s departure is still mid-glide at .95s: ${departing}`);
// One frame per 1/60s, so .95s lands on the 57th frame of the departure.
for (let i = 0; i < 34; i++) tick(false);
assert.equal(tick(false), 0, 'fade-out reaches zero once its duration elapses');
for (let i = 0; i < 70; i++) tick(true);
assert.equal(tick(false, 100, { concealed: true }), 0, 'hidden geometry resets all state');
assert.equal(tick(true, 8000), 0, 'warm entrance also starts transparent');
// dt is clamped to 1/30 s whatever the wall clock did; at .45s the smoothstep
// peak is 1.5 * (1/30) / .45 = .111, so the bound is the displayed-frame budget.
assert.ok(tick(true, 8000) < .12, 'dropped frame advances at most one displayed-frame budget');
fade.reset();
assert.equal(tick(true), 0, 'viewport ownership reset has no stale opacity');
assert.ok(tick(true, 16) < .01, 'opacity-only entrance never snaps, including reduced-motion pages');
console.log('purpose label controller: cold/warm, stalls, interruption, hidden geometry and resize reset pass');
