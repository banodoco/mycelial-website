import assert from 'node:assert/strict';
import test from 'node:test';
import { createHoverZones } from '../journey/ui/hover-zone.js';
import { CONTENT } from '../content/content.js';
import { installVendorResolver } from '../tools/render-report-lib.mjs';
import { THREE } from '../tools/test-portrait-harness.mjs';

installVendorResolver();
globalThis.location = { search: '?photos=0&nowarm=1' };
const { createOwned } = await import('../journey/chapters/owned/index.js');
delete globalThis.location;

function crown(t, reduced = false) {
  let time = 0, announced = 0;
  t.mock.method(performance, 'now', () => time);
  t.mock.method(globalThis, 'matchMedia', query => ({ matches: reduced && query.includes('reduced-motion') }));
  globalThis.innerWidth = 1280;
  globalThis.innerHeight = 800;
  const build = createOwned({ scene: new THREE.Scene(), addAnimator() {} },
    { contributors: structuredClone(CONTENT.contributors) });
  let step;
  do { step = build.next(); } while (!step.done);
  const chapter = step.value;
  const field = chapter.portraits;
  t.after(() => {
    field.dispose();
    delete globalThis.innerWidth;
    delete globalThis.innerHeight;
  });
  const timers = new Map(), events = {}, attrs = new Map();
  const button = {
    style: {}, classList: { toggle() {} },
    setAttribute: (key, value) => attrs.set(key, value),
    removeAttribute: key => attrs.delete(key),
  };
  const owner = {
    listen(target, key, fn) { assert.equal(target, button); events[key] = fn; },
    timer(fn, ms) { timers.set(fn, time + ms); return fn; },
  };
  const clear = clearTimeout;
  t.mock.method(globalThis, 'clearTimeout', id => { if (!timers.delete(id)) clear(id); });
  const control = createHoverZones({
    owner, announce() { announced++; }, el: () => button, host: { appendChild() {} },
    hotState: { zones: [], addZone(z) { this.zones.push(z); } }, sheetQuery: { matches: false },
  });
  const [zone] = chapter.interaction.zones();
  control.add({ ...zone, chapter: chapter.id, action: () => chapter.interaction.trigger(zone.action),
    onHot: on => chapter.selection.setHot(zone.id, on) });
  const geom = { projectRaw: () => ({ x: 0, y: 0, z: 0 }), viewDepth: () => 1, tanHalf: 1 };
  function advance(frames, ms = 100) {
    for (let i = 0; i < frames; i++) {
      time += ms;
      // The 10 fps case simulates the animation loop's 50 ms dt ceiling.
      field.tickSwap(Math.min(.05, ms / 1000));
      for (const [fn, due] of timers) if (time >= due) { timers.delete(fn); fn(); }
      control.frame({ geom, copyEase: () => 1 });
    }
  }
  function check(arrangement, busy) {
    assert.equal(field.arrangement, arrangement);
    assert.equal(announced, arrangement);
    assert.equal(field.swapping, busy);
    assert.equal(attrs.get('aria-disabled'), busy ? 'true' : undefined);
  }
  function press(pointerType) {
    if (pointerType) events.pointerdown({ pointerType });
    events.click({ detail: pointerType ? 1 : 0 });
  }
  return { advance, check, press, events };
}

test('touch and keyboard can repeat after a slow swap without moving focus', t => {
  const { advance, check, press, events } = crown(t);
  press('touch');
  advance(13);
  check(1, true); // nominal 1250 ms expired, only 650 ms of the wave played
  press('touch');
  advance(12);
  check(1, false);
  press('touch');
  check(2, true);
  advance(25);
  events.focus();
  events.keydown({ key: 'Enter', repeat: false, preventDefault: assert.fail });
  press();
  advance(25);
  check(3, false);
  let prevented = false;
  events.keydown({ key: 'Enter', repeat: true, preventDefault() { prevented = true; } });
  assert.ok(prevented, 'holding the key must not spend another activation');
  events.keydown({ key: ' ', repeat: false, preventDefault: assert.fail });
  press();
  check(4, true);
});

test('the dwell spends one mouse visit, but a refused press leaves the next visit usable', t => {
  const { advance, check, press, events } = crown(t);
  events.pointerenter({ pointerType: 'mouse' });
  advance(3, 90);
  check(0, false);
  advance(1, 90);
  check(1, true);
  advance(25);
  press('mouse');
  check(1, false);
  events.pointerleave({ pointerType: 'mouse' });
  events.pointerenter({ pointerType: 'mouse' });
  press('mouse');
  check(2, true);
  events.pointerleave({ pointerType: 'mouse' });
  advance(13);
  events.pointerenter({ pointerType: 'mouse' });
  press('mouse');
  advance(12);
  check(2, false);
  press('mouse');
  check(3, true);
});

test('reduced motion follows the shorter 320 ms swap clock', t => {
  const { advance, check, press } = crown(t, true);
  press();
  advance(6, 50);
  check(1, true);
  advance(1, 20);
  check(1, false);
  press();
  check(2, true);
});
