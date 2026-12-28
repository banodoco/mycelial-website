#!/usr/bin/env node
/* tools/test-visible-viewport.mjs — the policy of visible-viewport.js, the
 * page's one definition of the visible viewport. Pure node, fakes only.
 *
 * What it catches that nothing else does: the scene, the hero copy and the
 * rail all size from this module, and on iOS the sources it reads disagree
 * and change without events (innerHeight 880 on a screen showing 738). Each
 * row below is one way that has gone wrong:
 *
 *   V1  the visible box is the visual viewport, never larger than the
 *       layout box (a lying innerHeight / large fixed box cannot win)
 *   V2  pinch zoom (scale != 1) falls back to the layout box
 *   V3  the first read is not trusted: a change that arrives with no event
 *       is picked up by the per-frame poll, and published once
 *   V4  coalescing: sub-pixel jitter is not a change; >= 1 px is
 *   V5  the poll stops on its own after SETTLE_MS once two reads agree,
 *       keeps going while they do not, and any event re-arms it
 *   V6  subscribers run synchronously with the READ, in order, with (next,
 *       prev); the publish hook (CSS custom properties) runs first, and
 *       unsubscribe works. An event only schedules the read: it happens on
 *       the next frame, never inside the event (hunt/gpu, 2026-11-12: 293 ms
 *       of layout and scene resize inside one window `resize` on a Mac)
 *   V7  node (no window): visibleSize() reads the stubbed globals live
 *   V8  the settled tier hears a five-step toolbar settle once, SETTLED_MS
 *       after its last step; a pixel-ratio change alone is a change
 *   V9  a settle that lands BETWEEN a consumer's boot-time read and its
 *       subscription is delivered on subscribe (`since`), on both tiers —
 *       the new-tab race that left the scene canvas at the large height
 *   V10 the consumers that must agree are wired to that contract (source
 *       text — the scene and the spore layer cannot be built in node): the
 *       scene reconciles the size its renderer was BUILT at when it
 *       subscribes, the spore layer subscribes with the box it was composed
 *       for and re-sends the worker its size on every change, and the scene
 *       does not ease its framing while the layer still owns its own frame
 *   V11 FINE POINTER (desktop, 2026-11 boot stutter): the settle poll stops
 *       after QUICK_FRAMES agreeing reads instead of SETTLE_MS; an event that
 *       finds nothing changed starts no per-frame phase; an observed change
 *       still gets the full window; a coarse pointer keeps the old phase
 *   V12 the browser read: on a fine pointer the fixed probe (a forced
 *       layout) is measured only when a cheap source moved; on a coarse
 *       pointer, every read — the phone path is byte-for-byte the old one
 *   V13 large desktop controls and rail geometry share a bounded scale
 *   V14 a resize reaches the first draw with one read in either rAF order
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  computeVisible, createVisibleViewport, createBrowserViewport, visibleSize, journeyScale, SETTLE_MS, SETTLED_MS, QUICK_FRAMES,
} from '../visible-viewport.js';
import { rowLayout } from '../journey/layout/rail-geometry.js';

let failed = 0;
const row = (id, name, fn) => {
  try { fn(); console.log(`  PASS  ${id}  ${name}`); }
  catch (e) { failed++; console.log(`  FAIL  ${id}  ${name}\n        ${e.message.split('\n').join('\n        ')}`); }
};

/** A fake world: a layout box, a visual viewport, a clock and a frame queue. */
function world({ lw = 430, lh = 738, vv = { width: 430, height: 738, scale: 1, offsetTop: 0, offsetLeft: 0 }, quickSettle = null } = {}) {
  const w = { lw, lh, vv, dpr: 1, t: 0, frames: [], timers: [], reads: 0, published: [] };
  w.vp = createVisibleViewport({
    quickSettle,
    read: () => { w.reads++; return { layoutWidth: w.lw, layoutHeight: w.lh, vv: w.vv, dpr: w.dpr }; },
    now: () => w.t,
    raf: (fn) => w.frames.push(fn),
    publish: (s, prev) => w.published.push({ s, prev }),
    setTimer: (fn, ms) => { const id = { fn, at: w.t + ms }; w.timers.push(id); return id; },
    clearTimer: (id) => { w.timers = w.timers.filter((x) => x !== id); },
  });
  w.frame = (ms = 16) => {
    w.t += ms;
    for (const id of w.timers.filter((x) => x.at <= w.t)) { w.timers = w.timers.filter((x) => x !== id); id.fn(); }
    const q = w.frames.splice(0);
    for (const fn of q) fn(w.t);
    return q.length;
  };
  w.run = (ms) => { let n = 0; for (let t = 0; t < ms; t += 16) n += w.frame(16); return n; };
  return w;
}

row('V1', 'visible box = visual viewport, clamped to the layout box', () => {
  const ios = computeVisible({ layoutWidth: 430, layoutHeight: 880,
    vv: { width: 430, height: 738, scale: 1, offsetTop: 0, offsetLeft: 0 } });
  assert.deepEqual([ios.width, ios.height, ios.top, ios.left], [430, 738, 0, 0]);
  // a visual viewport reporting MORE than the layout box loses
  const big = computeVisible({ layoutWidth: 430, layoutHeight: 738,
    vv: { width: 430, height: 880, scale: 1, offsetTop: 0, offsetLeft: 0 } });
  assert.equal(big.height, 738);
  // an offset never pushes the box past the layout bottom
  const off = computeVisible({ layoutWidth: 400, layoutHeight: 800,
    vv: { width: 400, height: 500, scale: 1, offsetTop: 400, offsetLeft: 0 } });
  assert.deepEqual([off.top, off.height], [300, 500]);
  // no visual viewport at all: the layout box
  const none = computeVisible({ layoutWidth: 1440, layoutHeight: 900, vv: null });
  assert.deepEqual([none.width, none.height, none.top], [1440, 900, 0]);
  // desktop: the two agree, and the answer is the layout box exactly
  const desk = computeVisible({ layoutWidth: 1440, layoutHeight: 900,
    vv: { width: 1440, height: 900, scale: 1, offsetTop: 0, offsetLeft: 0 } });
  assert.deepEqual([desk.width, desk.height, desk.top, desk.left], [1440, 900, 0, 0]);
});

row('V2', 'pinch zoom falls back to the layout box', () => {
  const z = computeVisible({ layoutWidth: 400, layoutHeight: 800,
    vv: { width: 200, height: 400, scale: 2, offsetTop: 100, offsetLeft: 50 } });
  assert.deepEqual([z.width, z.height, z.top, z.left], [400, 800, 0, 0]);
  const nearly = computeVisible({ layoutWidth: 400, layoutHeight: 800,
    vv: { width: 400, height: 700, scale: 1.004, offsetTop: 0, offsetLeft: 0 } });
  assert.equal(nearly.height, 700, 'scale within 1% is still the screen');
});

row('V3', 'the first read is not trusted: an eventless change is polled and published once', () => {
  const w = world({ lh: 880, vv: { width: 430, height: 880, scale: 1, offsetTop: 0, offsetLeft: 0 } });
  assert.equal(w.vp.get().height, 880);
  const seen = [];
  w.vp.subscribe((s) => seen.push(s.height));
  w.run(100);
  w.vv = { ...w.vv, height: 738 }; w.lh = 738;   // the bars settle, no event
  w.run(100);
  assert.deepEqual(seen, [738]);
  assert.equal(w.vp.get().height, 738);
  assert.equal(w.vp.revision, 1);
});

row('V4', 'coalescing: < 1 px is not a change, >= 1 px is', () => {
  const w = world({ lh: 900 });
  const seen = [];
  w.vp.subscribe((s) => seen.push(s.height));
  w.vv = { ...w.vv, height: 738.6 }; w.frame();
  w.vv = { ...w.vv, height: 738.3 }; w.frame();
  assert.deepEqual(seen, []);
  assert.equal(w.vp.get().height, 738, 'the published box holds still');
  w.vv = { ...w.vv, height: 739.2 }; w.frame();
  assert.deepEqual(seen, [739.2]);
  w.vv = { ...w.vv, offsetTop: 1 }; w.frame();
  assert.equal(seen.length, 2, 'a 1 px move of the top is a change');
});

row('V5', 'the poll ends after SETTLE_MS of agreement, persists while reads disagree, events re-arm it', () => {
  const w = world();
  w.run(SETTLE_MS + 200);
  assert.equal(w.frames.length, 0, 'stopped');
  const reads = w.reads;
  w.run(500);
  assert.equal(w.reads, reads, 'no reads while stopped');
  // jitter that never agrees keeps the poll alive past the window
  const w2 = world({ lh: 900 });
  let k = 0;
  const jitter = () => { w2.vv = { ...w2.vv, height: 738 + ((k++ % 2) ? 0.4 : 0) }; };
  for (let t = 0; t < SETTLE_MS + 1000; t += 16) { jitter(); w2.frame(); }
  assert.equal(w2.frames.length, 1, 'still polling while consecutive reads disagree');
  // an event restarts the window
  w.vp.poke();
  assert.equal(w.frames.length, 1);
  w.run(SETTLE_MS - 100);
  assert.equal(w.frames.length, 1, 'still polling inside the re-armed window');
  w.run(400);
  assert.equal(w.frames.length, 0);
});

row('V6', 'subscribers: synchronous, ordered, (next, prev); publish first; unsubscribe', () => {
  const w = world();
  const order = [];
  w.vp.subscribe((n, p) => order.push(['a', n.height, p.height, w.published.length]));
  const off = w.vp.subscribe(() => order.push(['b']));
  w.vv = { ...w.vv, height: 600 };
  w.vp.poke();
  assert.deepEqual(order, [], 'the event itself reads nothing');
  w.frame();
  assert.deepEqual(order, [['a', 600, 738, 2], ['b']]);
  assert.equal(w.published[1].s.insetBottom, 138, 'the hidden strip under the visible box');
  off();
  w.vv = { ...w.vv, height: 500 };
  w.vp.poke(); w.vp.poke(); w.frame();
  assert.deepEqual(order.slice(2), [['a', 500, 600, 3]], 'two events in a frame are one read');
  assert.equal(w.published[0].prev, null, 'the initial publish has no previous box');
});

row('V7', 'node: visibleSize() reads the stubbed globals live', () => {
  globalThis.innerWidth = 390; globalThis.innerHeight = 844;
  assert.deepEqual([visibleSize().width, visibleSize().height, visibleSize().top], [390, 844, 0]);
  globalThis.innerHeight = 700;
  assert.equal(visibleSize().height, 700);
  delete globalThis.innerWidth; delete globalThis.innerHeight;
});

row('V8', 'settled tier: one call per burst, SETTLED_MS after the last step; dpr is a change', () => {
  const w = world({ lh: 900, vv: { width: 430, height: 880, scale: 1, offsetTop: 0, offsetLeft: 0 } });
  const fast = [], settled = [];
  w.vp.subscribe((n) => fast.push(n.height));
  w.vp.subscribeSettled((n, p) => settled.push([n.height, p.height]));
  for (const h of [850, 820, 790, 760, 738]) { w.vv = { ...w.vv, height: h }; w.frame(32); }
  assert.deepEqual(fast, [850, 820, 790, 760, 738]);
  assert.deepEqual(settled, [], 'nothing while the bars are still moving');
  w.run(SETTLED_MS + 32);
  assert.deepEqual(settled, [[738, 880]]);
  w.dpr = 2; w.vp.poke(); w.frame();
  assert.equal(fast.length, 6, 'a pixel-ratio change alone is published');
  assert.equal(w.vp.get().dpr, 2);
});

row('V9', 'a change before subscribing is not lost: `since` delivers it, on both tiers', () => {
  const w = world({ lh: 900, vv: { width: 430, height: 880, scale: 1, offsetTop: 0, offsetLeft: 0 } });
  const builtFor = w.vp.get();                      // the consumer reads at boot...
  w.vv = { ...w.vv, height: 738 }; w.frame();       // ...the bars settle...
  const fast = [], settled = [];
  w.vp.subscribe((n, p) => fast.push([n.height, p.height]), builtFor);   // ...then it subscribes
  w.vp.subscribeSettled((n, p) => settled.push([n.height, p.height]), builtFor);
  assert.deepEqual(fast, [[738, 880]], 'immediate tier: delivered on subscribe');
  w.run(SETTLED_MS + 32);
  assert.deepEqual(settled, [[738, 880]], 'settled tier: delivered after its delay');
  const quiet = [];
  w.vp.subscribe(() => quiet.push(1), w.vp.get());
  assert.deepEqual(quiet, [], 'nothing when the box has not moved');
});

row('V10', 'scene: immediate resize tier, no lost settle, no split ease', () => {
  const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const org = src('organism/organism.js');
  assert.match(org, /const _builtSize = renderer\.getSize\(/, 'the scene remembers the size it was built at');
  assert.match(org, /visibleViewport\.subscribe\(viewport\.resize\);/, 'the scene resizes on the immediate tier');
  assert.match(org, /Math\.abs\(_builtSize\.x - now\.width\) >= 1 \|\| Math\.abs\(_builtSize\.y - now\.height\) >= 1\) \{[\s\S]{0,240}applySettledResize\(true\);/,
    'and reconciles a settle that landed before it subscribed');
  assert.match(org, /const eases = \(prev, next\) => !heroSpores\.ownsFrame/, 'no framing ease while the layer projects on its own');
  assert.match(org, /const ease = !snap && eases\(prev, next\);/, 'and none for a snapped (never on screen) change');
  /* THE SPORE LAYER IS NO LONGER A RESIZE PARTICIPANT (2026-12-21). The three
     assertions that used to read organism/hero-spores.js here pinned the
     legacy WebGL preload canvas — its visibleViewport.subscribe(onResize,
     builtFor), the worker resize message, and the layer's own device-grid
     sizing. That layer has been removed: the one airborne prelude is the
     macro entry, which paints fixed planes, and organism/hero-spores.js now
     exposes only the adopted scene field (createHeroSporeField) plus an inert
     singleton. There is no second canvas on this tier to hold in step. */
});

row('V11', 'fine pointer: a short settle unless a change is observed; coarse keeps the full window', () => {
  const desk = { width: 1440, height: 900, scale: 1, offsetTop: 0, offsetLeft: 0 };
  let fine = true;
  const w = world({ lw: 1440, lh: 900, vv: desk, quickSettle: () => fine });
  const frames = w.run(SETTLE_MS + 200);
  assert.equal(frames, QUICK_FRAMES, `stops after ${QUICK_FRAMES} agreeing frames, not ${Math.round(SETTLE_MS / 16)}`);
  assert.equal(w.vp.polling, false);
  // load / pageshow with nothing changed: one read, on the next frame, and
  // no per-frame phase after it
  const reads = w.reads;
  w.vp.poke();
  assert.equal(w.reads, reads, 'the event itself reads nothing');
  w.frame();
  assert.equal(w.reads, reads + 1, 'the next frame reads once');
  assert.equal(w.frames.length, 0, 'and starts no poll');
  // a real resize: published at once, and the full window follows it
  const seen = [];
  w.vp.subscribe((n) => seen.push(n.width));
  w.lw = 1200; w.vv = { ...desk, width: 1200 };
  w.vp.poke();
  w.frame();
  assert.deepEqual(seen, [1200]);
  const after = w.run(SETTLE_MS + 200);
  assert(after >= Math.floor(SETTLE_MS / 16) - 2, `an observed change keeps the full window (${after} frames)`);
  assert.equal(w.frames.length, 0, 'and then stops');
  // a change observed by the start-up poll itself keeps the full window too
  const w2 = world({ lw: 1440, lh: 900, vv: desk, quickSettle: () => true });
  w2.frame();
  w2.lh = 880; w2.vv = { ...desk, height: 880 };
  const n2 = 1 + w2.run(SETTLE_MS + 200);
  assert(n2 >= Math.floor(SETTLE_MS / 16) - 2, `a change in the start-up phase keeps the full window (${n2})`);
  // a coarse pointer (and no quickSettle at all, V5): the full window
  fine = false;
  const w3 = world({ quickSettle: () => false });
  assert(w3.run(SETTLE_MS + 200) >= Math.floor(SETTLE_MS / 16) - 2, 'coarse: unchanged');
  w3.vp.poke();
  assert.equal(w3.frames.length, 1, 'coarse: every event re-arms the poll, as before');
});

row('V12', 'the browser read: a fine pointer measures the probe only when a cheap source moved', () => {
  const make = (coarse) => {
    const W = { rects: 0, frames: [], listeners: {} };
    const probe = { style: {}, parentNode: null, setAttribute() {},
      getBoundingClientRect: () => { W.rects++; return { width: W.win.innerWidth, height: W.win.innerHeight }; } };
    const body = { appendChild: (c) => { c.parentNode = body; } };
    W.win = {
      innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1, visualViewport: null,
      document: { body, documentElement: { style: { setProperty() {} } }, createElement: () => probe },
      matchMedia: (q) => ({ matches: q === '(pointer: coarse)' ? coarse : true, addEventListener() {}, removeEventListener() {} }),
      performance: { now: () => 0 },
      requestAnimationFrame: (fn) => W.frames.push(fn),
      setTimeout: () => 0, clearTimeout() {}, setInterval() {},
      addEventListener: (type, fn) => { (W.listeners[type] ||= []).push(fn); },
      dispatchEvent() {},
    };
    W.vp = createBrowserViewport(W.win);
    W.frame = () => { for (const fn of W.frames.splice(0)) fn(); };
    return W;
  };
  const fine = make(false);
  for (let i = 0; i < 10; i++) fine.frame();
  assert.equal(fine.rects, 1, 'fine: the probe is measured once for the whole start-up phase');
  for (const fn of fine.listeners.load) fn();
  assert.equal(fine.rects, 1, 'fine: load with nothing changed measures nothing');
  fine.win.innerWidth = 1280;
  for (const fn of fine.listeners.resize) fn();
  assert.equal(fine.rects, 1, 'fine: the resize EVENT measures nothing');
  fine.frame();
  assert.equal(fine.rects, 2, 'fine: a moved cheap source re-measures, on the next frame');
  assert.equal(fine.vp.get().width, 1280);
  const coarse = make(true);
  for (let i = 0; i < 10; i++) coarse.frame();
  assert.equal(coarse.rects, 11, 'coarse: every read measures, as before');

  // The raw pair is what the camera publication and the CSS breakpoints
  // need. Reading it should neither flush layout nor mistake the available
  // height above the browser controls for the window's height.
  let samples = 0;
  const win = coarse.win;
  win.visualViewport = { width: 390, height: 738, offsetTop: 0, offsetLeft: 0, scale: 1 };
  Object.defineProperty(win, 'innerWidth', { configurable: true, get() { samples++; return 390; } });
  win.innerHeight = 844;
  for (const fn of coarse.listeners.resize) fn();
  assert.equal(samples, 0, 'raw size invalidation is also read-free');
  const before = coarse.vp.innerSize();
  assert.deepEqual(before, { width: 390, height: 844 });
  assert.ok(Object.isFrozen(before));
  for (let i = 0; i < 100; i++) assert.equal(coarse.vp.innerSize(), before);
  assert.equal(samples, 1, 'one window read even before the scheduled viewport refresh');
  coarse.frame();
  assert.equal(coarse.vp.get().height, 738);
  assert.equal(coarse.vp.innerSize().height, 844);
  win.innerHeight = 815;
  coarse.frame();
  assert.equal(coarse.vp.innerSize().height, 815, 'silent change found during settle');
  assert.equal(before.height, 844, 'older snapshots retain their value');
});

row('V13', 'large desktop UI and navigation grow together within both axes', () => {
  const base = rowLayout(1920, 1080);
  assert.equal(journeyScale(390, 844), 1);
  for (const [w, h, expected] of [
    [1440, 900, 1], [1750, 780, 1], [3840, 740, 1],
    [1920, 1080, 1], [2560, 1440, 1 + 0.7 / 3], [3440, 1275, 1.35],
    [3840, 1700, 1.7], [3840, 2160, 1.7], [7680, 4320, 1.7],
  ]) {
    assert.ok(Math.abs(journeyScale(w, h) - expected) < 1e-6);
    const rail = rowLayout(w, h);
    for (const key of ['major', 'minor', 'gap', 'width', 'majorRingD', 'minorRingD', 'majorFit', 'minorFit']) {
      assert.ok(Math.abs(rail[key] - base[key] * expected) < 1e-6, w + 'px ' + key);
    }
    assert.ok(Math.abs(rail.left + rail.width / 2 - w / 2) < 1e-6);
    assert.ok(Math.abs(h - rail.centreY - (1080 - base.centreY) * expected) < 1e-6);
  }
});

row('V14', 'scene and poll share the resize sample in either callback order', () => {
  const w = world({ lw: 1032, lh: 654, vv: null, quickSettle: () => true });
  w.run(100);
  const initial = w.reads;
  assert.equal(w.vp.getForFrame(w.t).width, 1032);
  assert.equal(w.reads, initial, 'the idle scene never reads layout');
  w.lw = 1440;
  w.vp.poke();
  w.vp.poke();
  assert.equal(w.reads, initial, 'resize events stay read-free');
  assert.equal(w.vp.getForFrame(w.t + 16).width, 1440, 'scene runs before poll');
  w.frame();
  assert.equal(w.reads, initial + 1);
  w.lw = 936;
  w.vp.poke();
  w.frame();
  assert.equal(w.vp.getForFrame(w.t).width, 936, 'poll runs before scene');
  assert.equal(w.reads, initial + 2);
  assert.equal(w.vp.revision, 2);
});

if (failed) { console.log(`visible viewport: ${failed} FAILED`); process.exit(1); }
console.log('visible viewport: ALL PASS');
