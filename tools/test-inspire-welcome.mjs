// State regression: navigation must earn a visible welcome, including a slow
// first frame and a quick return. Exercise the actual chapter clock body.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EXIT_SLOT } from '../inspire-exits.js';
import { chapterAt, restProgress } from '../journey/route.js';
import { SNAP_DEAD_P } from '../journey/constants.js';
const source = readFileSync(new URL('../journey/chapters/inspire/index.js', import.meta.url), 'utf8');
const start = source.indexOf('  const SURGE_TRAVEL_S');
const end = source.indexOf('\n  }', source.indexOf('  function driveSurge(', start)) + 4;
const build = new Function('landingReveal', 'chapterAt', 'restProgress', 'SNAP_DEAD_P', `${source.slice(start, end)}; return { driveSurge, surgeT, _surge };`);
const rest = restProgress('inspire');
const arrival = { stateP: rest, transitionPhase: { targetP: rest } };
const make = revealAt => build(revealAt, chapterAt, restProgress, SNAP_DEAD_P);
const reveal = [0, 0, 0];
const clock = make(i => reveal[i]);
clock.driveSurge(1 / 60, arrival);
assert.deepEqual(clock.surgeT, [-1, -1, -1], 'invisible rims cannot spend their welcome');
reveal[EXIT_SLOT.LEFT] = 1;
clock.driveSurge(1 / 60, arrival);
assert.equal(clock.surgeT[EXIT_SLOT.LEFT], 0, 'a slow live frame that jumps to full reveal still launches');
for (let n = 0; n < 36; n++) clock.driveSurge(1 / 60, arrival);
assert.ok(clock._surge[EXIT_SLOT.LEFT].amp > .9, 'light remains pronounced as the icon forms');
assert.equal(clock._surge[EXIT_SLOT.CENTER], null, 'other projects do not illuminate together');
reveal[EXIT_SLOT.LEFT] = 0;
clock.driveSurge(1 / 60, arrival);
assert.equal(clock._surge[EXIT_SLOT.LEFT].amp, 0, 'departure removes the welcome with its rim');
for (let n = 0; n < 140; n++) clock.driveSurge(1 / 60, arrival);
assert.equal(clock._surge[EXIT_SLOT.LEFT], null, 'nothing lingers after the welcome');
const frozen = make(() => 1);
frozen.driveSurge(0, arrival);
assert.ok(frozen._surge.every(s => s === null), 'frozen settled placements have no welcome');
// Use the actual entry lifecycle reset, with only its geometry assignments stubbed.
const entry = source.match(/beginEntry\(\) \{([\s\S]*?)\n {4}\},/)[1];
new Function('exits', 'surgeT', '_surge', entry)(
  [{ target: 0, fade: 0 }], clock.surgeT, clock._surge);
reveal[EXIT_SLOT.LEFT] = 1;
clock.driveSurge(1 / 60, arrival);
assert.equal(clock.surgeT[EXIT_SLOT.LEFT], 0, 'rapid reentry resets and launches instead of inheriting spent light');
for (const id of ['equip', 'mission']) {
  const targetP = restProgress(id);
  const away = { stateP: targetP, transitionPhase: { targetP } };
  for (const a of [1, 0, 1]) {
    reveal.fill(a);
    assert.equal(clock.driveSurge(1 / 60, away), false, 'no sparkle on departure or fly-through');
    assert.ok(clock._surge.every(s => s === null));
  }
  clock.driveSurge(1 / 60, arrival);
  assert.equal(clock.surgeT[EXIT_SLOT.LEFT], 0, 'route-faithful return needs no entry ticket');
}
for (const offset of [0, .00001, 0, -.00001, 0]) {
  clock.driveSurge(1 / 60, { stateP: rest + offset });
}
assert.ok(clock.surgeT.every(t => t > .08), 'settle noise must not restart the waves');
const scrub = make(() => 1);
for (const p of [0, rest - .01, rest, rest + .01]) {
  assert.equal(scrub.driveSurge(1 / 60, { stateP: p }), p > 0 && p <= rest);
}
console.log('PASS Inspire welcome: visibility, formation, departure, snap, replay, fly-through, scrub');
