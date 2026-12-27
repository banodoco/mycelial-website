import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const section = (file, first, next) => {
  const source = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const start = source.indexOf(first), end = source.indexOf(next, start);
  assert.ok(start >= 0 && end > start, first);
  return source.slice(start, end);
};

test('the editor sleeps on the finished film, counting only unpaused reading time', () => {
  const source = section('demo.js', '  let running = false, raf = 0', '  // The network behind');
  let t = 500, changed, note = false, awaiting = true, frames = 0;
  const timers = new Set(), rafs = [];
  const ctx = { isCurrent: () => true };
  const runtime = {
    entryCtx: ctx, paused: false, now: () => t, slide: { classList: { contains: () => awaiting } },
    td: 12, RESET: 42, events: [{ at: 42 }], eventIndex: 0, picFade: null,
    view: { mode: 'final-hold' }, notes: { isOpen: () => note, onChange: fn => { changed = fn; } },
    window: {
      deckLater(fn, delay, owner) {
        assert.equal(owner, ctx);
        const timer = { fn, due: t + delay };
        timers.add(timer);
        return timer;
      },
      deckCancelLater: timer => timers.delete(timer),
    },
    requestAnimationFrame: fn => rafs.push(fn),
    drawPic() { frames++; },
    stepBeats(dt) {
      if (!note) runtime.td += dt;
      if (runtime.td >= runtime.RESET) runtime.eventIndex++;
      return true;
    },
  };
  const api = runInNewContext(source + `
    running = true;
    ({ wake, pause() { releaseHold(); paused = true; }, resume() { paused = false; wake(); } });
  `, runtime);
  const tick = () => { assert.equal(rafs.length, 1); rafs.shift()(); };
  const pending = () => { assert.equal(timers.size, 1); return [...timers][0]; };
  api.wake(); tick();
  t += 800;
  tick();
  assert.equal(timers.size, 0, 'the stack fold owns the editor until it lands');
  awaiting = false; tick();
  assert.equal(pending().due, t + 30000);
  const original = pending();
  api.wake();
  assert.equal(rafs.length, 0, 'a resize redraw does not restart polling');
  t += 4000; note = true; changed(); tick();
  assert.equal(timers.size, 0);
  assert.equal(rafs.length, 0);
  t += 90000; original.fn();
  assert.equal(rafs.length, 0, 'a cancelled deadline cannot interrupt a note');
  note = false; changed(); tick();
  assert.equal(pending().due, t + 26000);
  t += 6000; api.pause(); t += 120000;
  assert.equal(timers.size, 0);
  api.resume(); tick();
  assert.equal(pending().due, t + 20000);
  t += 20400; pending().fn(); tick();
  assert.equal(runtime.eventIndex, 1);
  assert.ok(Math.abs(runtime.td - 42.4) < 1e-6, 'a late frame preserves the reset fade position');
  assert.equal(frames, 7);
});

test('finished editor pins all rows before measuring the preview and notifying notes', () => {
  const source = section('demo.js', '  const settledState =', '  // Two Core rings') +
    section('demo.js', '  const layout =', '  new ResizeObserver') +
    section('demo.js', '  const start =', '  const stop =');
  const clip = { classList: { add() {} }, style: {} };
  for (const ctx of [{ from: 5, back: true }, { superseded: true }, { still: true }, { direct: true }]) {
    const calls = [], view = {};
    let rows = 0;
    const start = runInNewContext(source + 'start', {
      document: { getElementById() {} }, window: { warmDeckMedia() {} }, slide: {}, net: null,
      bindMediaHandlers() {}, ensureAvatar() {}, motionOff: () => !!ctx.still, view, SPAN: 14,
      BEATS: Array.from({ length: 3 }, () => ({ step: ['a', 'b', 'c'] })),
      beatTimes: () => ({ done: 10 }), events: [], msgs: { querySelectorAll: () => [] },
      bubble(cls, html, scroll) { assert.equal(scroll, false); rows++; },
      clearAll() { calls.push('reset'); }, sceneEl: clip, resultEl: clip, anchorEls: [],
      videos: [{ pause() {} }], headTo() {}, stepHead() {}, primeCompactChat() {},
      toBottom() { calls.push('pin ' + rows); }, notes: { update() { calls.push('notes'); } },
      pic: { getBoundingClientRect() { calls.push('preview'); } },
      measureTl() { calls.push('timeline'); }, sizePic() { calls.push('size'); },
      placeHead() { calls.push('head'); }, entryCompletion() { calls.push('ready'); }, wake() {},
    });
    start(ctx);
    if (ctx.direct) assert.deepEqual(calls, ['reset', 'preview', 'timeline', 'size', 'head', 'ready']);
    else {
      assert.equal(view.mode, 'final-hold');
      assert.deepEqual(calls, ['reset', 'pin 9', 'preview', 'timeline', 'size', 'head', 'notes', 'ready']);
    }
  }
});

test('only the preview needs its new zoom before a measured editor capture', () => {
  const source = section('stack.js', '  const clamp =', '  let paused =') +
    section('stack.js', '  const PERSP =', '  // What each layer') +
    section('stack.js', '  const settledOf =', '  // A plane\'s state') +
    section('stack.js', '  const view =', '  // ---- Drawing the threads') +
    section('stack.js', '  const FROM5 =', '  const demo =') +
    section('stack.js', '  const begin =', '  // ---- The tour') +
    section('stack.js', '  const step = (t)', '  const tick =') +
    section('stack.js', '  const launch =', '  const stop =');
  const item = () => ({ style: {}, offsetWidth: 90, offsetHeight: 34 });
  const five = () => Array.from({ length: 5 }, item);
  for (const mode of ['measured', 'scrolled', 'scaled', 'failed', 'still']) {
    const measured = mode === 'scrolled' ? null : {};
    const ctx = {}, world = item(), planes = five(), flags = five(), calls = [], snapshots = [];
    const bindings = {
      innerWidth: 390, innerHeight: 844, devicePixelRatio: 2, matchMedia: q => ({ matches: q.includes('1100px') }),
      RAD: Math.PI / 180, scaledWorld: mode === 'scaled', ZOOM: true, GUIDE: 80, wk: 1,
      cv: item(), guideCv: {}, carry: item(), hit: item(), world, planes, flags, cards: five(),
      root: { style: { setProperty() {} } }, slide: { style: {}, classList: { add() {}, remove() {} },
        querySelector: selector => ({ getBoundingClientRect() {
          if (selector === 'h1') { calls.push('heading'); return { bottom: 230 }; }
          assert.equal(selector, '.split > :first-child');
          calls.push('column');
          return { width: 260 };
        } }) },
      staleThreads() {}, standing: null, shown: [], metrics: {}, openI: -1, activeCtx: ctx, current: c => c === ctx,
      window: { deckLater() {} }, video: {}, motionOff: () => mode === 'still', now: () => 37,
      resetFlags() {}, softenNet(ctx, on, measured, copy) {
        assert.equal(copy?.width, measured ? undefined : 260);
        calls.push('mask');
      }, play() {}, wake() {},
      landAtRest() { calls.push('rest'); }, show() {}, entryCompletion() {},
      snapFrom5() {
        calls.push('capture');
        snapshots.push(planes.map(p => p.style.zoom));
        if (mode === 'failed') throw Error('capture failed');
        return { planes: five().map(() => ({ x: 25, y: 80, w: 240, h: 150 })) };
      },
      reportFault() { calls.push('fault'); }, clearGhosts() { calls.push('clear'); },
      recoverFrame(ctx, error) { throw error; },
      st: five().map(() => ({ g: .3, o: .7, c: .4 })), cy: { on: false }, vis: {},
      syncFlagVisibility() {}, apply() { calls.push('step'); }, draw() {}, stepHead() {},
    };
    runInNewContext(source + 'launch', bindings)(ctx, measured);
    assert.ok(flags.every(f => f.tabIndex === 0));
    const zoom = mode === 'scaled' ? '' : String(bindings.wk);
    assert.ok(planes.every(p => p.style.zoom === zoom));
    if (mode === 'still') {
      assert.deepEqual(calls, ['heading', 'mask', 'rest']);
      continue;
    }
    const early = [zoom, undefined, undefined, undefined, undefined];
    assert.deepEqual(snapshots, [measured ? early : Array(5).fill(zoom)]);
    assert.equal(bindings.build.from5, mode !== 'failed');
    assert.equal(bindings.build.t0, 37);
    assert.ok(bindings.st.every(s => s.o === 0 && s.w > 0 && s.h > 0));
    assert.deepEqual(bindings.st.map(s => s.g), mode === 'failed' ? [0, 0, 0, 0, 0] : [1, 1, 0, 1, 0]);
    assert.deepEqual(calls, mode === 'failed' ? ['heading', 'capture', 'fault', 'clear', 'mask', 'step'] :
      measured ? ['heading', 'capture', 'mask', 'step'] : ['heading', 'column', 'mask', 'capture', 'step']);
  }
});

test('only stationary incoming text with a viewport origin can skip clone placement', () => {
  const source = section('dot-transitions.js', '  const overlayFor =', '  const tweenBox =');
  const run = ({ parent, reverse, shifted, left = 24, scale = 1, col = '.st-host', slide = 5 } = {}) => {
    let reads = 0;
    const clone = { setAttribute() {}, removeAttribute() {}, classList: { add() {}, remove() {} },
      style: { removeProperty() {} }, querySelectorAll: () => [],
      getBoundingClientRect() { reads++; return { left: left + 9, top: 71 }; } };
    const el = { matches: selector => selector.includes(col), style: {}, parentElement: {},
      after() {}, cloneNode: () => clone };
    const { measureTurn, overlayFor } = runInNewContext(source + '({ measureTurn, overlayFor })', {
      overlays: new Map(), slides: { [slide]: {} }, textOf: () => [el], stableCopy: () => false,
      geometry: () => ({ box: () => ({ left, top: 68, width: 342, height: 180 }) }),
      window: { visualViewport: { scale } },
      getComputedStyle: () => ({ transform: 'none', translate: 'none', rotate: 'none', scale: 'none',
        perspective: 'none', transformStyle: 'flat', offsetPath: 'none', filter: 'none', backdropFilter: 'none',
        willChange: 'auto', contain: 'none', containerType: 'normal', contentVisibility: 'visible', zoom: '1', ...parent }),
    });
    const box = (reverse ? measureTurn(slide, slide - 1) : measureTurn(slide - 1, slide)).box(el);
    if (shifted) el.style.transform = 'translate(1px, 2px)';
    overlayFor(el, box);
    assert.equal(clone.style.left, (left - (reads ? 9 : 0)) + 'px');
    assert.equal(clone.style.top, reads ? '65px' : '68px');
    return reads;
  };
  for (const [slide, col] of [[1, '.sf-host'], [3, '.ac-host'], [5, '.st-host'], [6, '.pa-host'], [7, '.fl-host']]) {
    assert.equal(run({ slide, col }), 0);
  }
  assert.equal(run({ col: '.another-host' }), 1);
  assert.equal(run({ left: 100.796875 }), 0, 'unshifted desktop padding is a CSS layout subpixel');
  for (const options of [{ reverse: true }, { shifted: true }, { left: 24.003 }, { scale: 2 },
    { parent: { contain: 'paint' } }, { parent: { transform: 'translateX(9px)' } }]) assert.equal(run(options), 1);
});
