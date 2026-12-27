import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Exercise the live controllers' private helpers with deterministic DOM
// measurements. Check work counts and geometry rather than machine speed.
function section(file, first, next) {
  const source = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const start = source.indexOf(first), end = source.indexOf(next, start);
  assert.ok(start >= 0 && end > start, file + ' section missing');
  return source.slice(start, end);
}

const canvasInk = () => runInNewContext(section('index.html', '  const deckInks =', '  const all =') +
  '({ink: window.deckCanvasInk, rows: deckInks})', { window: {} });

test('a busy direct landing cannot consume the rapid navigation window before its first frame', () => {
  let next = 0, visibility;
  const frames = new Map(), timers = new Map(), visits = [];
  const schedule = (queue, fn) => { queue.set(++next, fn); return next; };
  const run = queue => {
    assert.equal(queue.size, 1);
    const [fn] = queue.values();
    queue.clear();
    fn();
  };
  const context = {
    document: { addEventListener(name, fn) { if (name === 'visibilitychange') visibility = fn; } },
    slides: [{}, {}], i: 0, turn: { context: { from: null } }, scenes: new Map(),
    booted: true, motionOff: false, BACK_PACE: 1.6,
    requestAnimationFrame: fn => schedule(frames, fn), cancelAnimationFrame: id => frames.delete(id),
    setTimeout(fn, ms) { assert.equal(ms, 450); return schedule(timers, fn); },
    clearTimeout: id => timers.delete(id), showMotion() {},
    startTurn(target, mode, pace, direct = false) {
      visits.push([target, pace, direct]);
      context.i = target;
      context.turn = null;
    },
  };
  const step = runInNewContext(section('index.html', '  const BURST_MS', '  // Animations off:')
    + section('index.html', '  const armBurstTimer', '  let overviewOpener') + 'step', context);
  step(1);
  assert.equal(timers.size, 0);
  step(-1);
  run(frames);
  step(1);
  assert.equal(timers.size, 0);
  run(frames);
  run(timers);
  step(-1);
  assert.deepEqual(visits, [[1, 0, true], [0, 0, true], [1, 0, true], [0, 1.6, false]]);
  context.turn = { context: { from: 1 } };
  step(1);
  context.document.hidden = true;
  visibility();
  assert.equal(frames.size, 0);
  run(timers);
  step(-1);
  assert.deepEqual(visits.at(-1), [0, 1.6, false]);
});

test('a frozen handoff parks its next frame until both pauses end, and can still be cancelled', () => {
  const frames = new Map(), window = { addEventListener() {} };
  let visible = false, next = 0, calls = 0;
  const document = { hidden: true, addEventListener() {} };
  const sync = runInNewContext(section('index.html', '  let timeline =', '  window.deckPace =') + 'syncTimeline', {
    window, document, pace: 1, performance: { now: () => 10 },
    ov: { classList: { contains: () => !visible } },
    requestAnimationFrame(fn) { frames.set(++next, fn); return next; },
    cancelAnimationFrame(id) { frames.delete(id); },
  });
  const draw = () => calls++;
  const a = window.deckFrame(draw), b = window.deckFrame(draw);
  window.deckFrame(draw);
  sync();
  window.deckCancelFrame(a);
  assert.equal(frames.size, 0);
  document.hidden = false;
  sync();
  assert.equal(frames.size, 0);
  visible = true;
  sync(); sync();
  assert.equal(frames.size, 2);
  window.deckCancelFrame(b);
  window.deckCancelFrame(window.deckFrame(draw));
  for (const fn of frames.values()) fn();
  assert.equal(calls, 1);
});

test('only handoff effects paused by the deck resume, once, after both pauses end', async () => {
  const events = {};
  const listen = (type, fn) => { events[type] = fn; };
  const document = { hidden: false, addEventListener: listen };
  const window = { addEventListener: listen };
  let overview = false;
  const live = runInNewContext(section('index.html', '  let timeline =', '  window.deckPace =') + 'handoffEffects', {
    window, document, pace: 1, performance: { now: () => 10 },
    ov: { classList: { contains: () => overview } },
  });
  const make = (playState = 'running') => {
    let finish, cancel;
    const finished = new Promise((ok, no) => { finish = ok; cancel = no; });
    return {
      playState, finished, finish, cancel, changes: [],
      play() { this.playState = 'running'; this.changes.push('play'); },
      pause() { this.playState = 'paused'; this.changes.push('pause'); },
    };
  };
  const flight = make(), stopped = make('paused'), interrupted = make(), late = make();
  window.deckTrackAnimations([flight, stopped, interrupted]);
  overview = true;
  events['deck-overview']();
  document.hidden = true;
  events.visibilitychange();
  window.deckTrackAnimations([late]);
  interrupted.cancel();
  await Promise.resolve();
  overview = false;
  events['deck-overview']();
  assert.deepEqual(flight.changes, ['pause']);
  document.hidden = false;
  events.visibilitychange();
  events.visibilitychange();
  assert.deepEqual(flight.changes, ['pause', 'play']);
  assert.deepEqual(late.changes, flight.changes);
  assert.deepEqual(stopped.changes, []);
  assert.deepEqual(interrupted.changes, ['pause']);
  flight.finish(); late.finish(); stopped.cancel();
  await Promise.resolve();
  assert.equal(live.size, 0);
});

test('overview preserves the remaining watchdog budget while hidden pages recover on return', () => {
  let time = 1, overview = false, next = 0, recoveries = 0;
  const timers = new Map(), events = {};
  const listen = (event, fn) => { events[event] = fn; };
  const document = { hidden: false, addEventListener: listen };
  const context = { isTransitionCurrent: () => !recoveries };
  const turn = { context, watchdogDeadline: 0 };
  const watchTurn = runInNewContext(section('index.html', '  const recoverExpiredTurn =', '  // Safari, and Chrome') + 'watchTurn', {
    Date: { now: () => time }, turn, document, console: { warn() {} },
    window: { addEventListener: listen, deckTransaction(reason, ctx) {
      assert.equal(reason, 'recover'); assert.equal(ctx, context); recoveries++;
    } },
    ov: { classList: { contains: () => overview } },
    paused: () => overview || document.hidden,
    dispatchEvent() {}, CustomEvent: class {},
    setTimeout(fn, delay) { timers.set(++next, { fn, delay }); return next; },
    clearTimeout(id) { timers.delete(id); },
  });
  turn.watchdog = watchTurn(context, 12000);
  time += 125;
  overview = true;
  events['deck-overview']();
  time += 30000;
  events['deck-overview']();
  events.pageshow();
  assert.equal(timers.size, 0);
  overview = false;
  events['deck-overview']();
  events['deck-overview']();
  assert.equal(timers.size, 1);
  const resume = timers.get(turn.watchdog);
  assert.equal(resume.delay, 11875);
  document.hidden = true;
  time += resume.delay;
  timers.clear();
  resume.fn();
  assert.equal(timers.size, 0);
  assert.equal(recoveries, 0);
  document.hidden = false;
  events.visibilitychange(); events.pageshow();
  assert.equal(recoveries, 1);
});

test('timers follow the faster forward story clock through resize and settlement', () => {
  const timers = new Map(), phone = { matches: true };
  let now = 0, next = 0, going = true, calls = 0;
  phone.addEventListener = (_, callback) => { phone.change = callback; };
  const window = {
    addEventListener() {}, matchMedia: () => phone,
    deckNav: { to: 6, isCurrent: () => true, isTransitionCurrent: () => going },
  };
  const source = section('index.html', '  let timeline =', '  const motionBtn =') +
    section('deck-overlay.js', '(function deckStoryPacing()', '// Let each card arrive');
  const setPace = runInNewContext(source + 'setPace', {
    window, pace: 1, performance: { now: () => now },
    document: { hidden: false, addEventListener() {}, getAnimations: () => [] },
    ov: { classList: { contains: () => false } },
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    setTimeout(fn, delay) { timers.set(++next, { fn, delay }); return next; },
    clearTimeout(id) { timers.delete(id); },
  });
  const one = () => { assert.equal(timers.size, 1); return [...timers.values()][0]; };
  window.deckLater(() => calls++, 1700);
  assert.equal(one().delay, 1000, 'mobile arrival at slide 7');
  now = 200;
  assert.equal(window.deckNow(), 340);
  phone.matches = false;
  phone.change();
  assert.equal(one().delay, Math.ceil(1360 / 1.45));
  now = 400;
  assert.equal(window.deckNow(), 630);
  going = false;
  setPace(1);
  assert.equal(one().delay, 1070, 'after entry, unspent time returns to ordinary pace');
  now += 1070;
  const first = one();
  timers.clear(); first.fn();
  assert.equal(calls, 1);
  going = true;
  window.deckNav.to = 7;
  window.deckLater(() => calls++, 1300);
  assert.equal(one().delay, 1000, 'slide 8 has its own arrival speed');
  setPace(2);
  assert.equal(one().delay, 500);
  now += 500;
  one().fn();
  assert.equal(calls, 2);
});

test('deck timers sleep until the deadline and follow clock changes without polling', () => {
  const timers = new Map(), events = {};
  let now = 0, visible = true, next = 0, calls = 0;
  const listen = (event, fn) => { events[event] = fn; };
  const window = { addEventListener: listen };
  const document = { hidden: false, addEventListener: listen, getAnimations: () => [] };
  const setPace = runInNewContext(section('index.html', '  let timeline =', '  const motionBtn =') + 'setPace', {
    window, document, pace: 1, performance: { now: () => now },
    ov: { classList: { contains: () => !visible } },
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    setTimeout(fn, delay) { timers.set(++next, { fn, delay }); return next; },
    clearTimeout(id) { timers.delete(id); },
  });
  const delay = () => {
    assert.equal(timers.size, 1);
    return [...timers.values()][0].delay;
  };
  const wake = () => {
    const [id, timer] = timers.entries().next().value;
    timers.delete(id);
    timer.fn();
  };
  const done = () => calls++;
  window.deckLater(done, 1800);
  assert.equal(delay(), 1800);
  now = 200;
  setPace(1.6);
  assert.equal(delay(), 1000);
  now = 700;
  visible = false;
  events['deck-overview']();
  assert.equal(timers.size, 0);
  now = 8000;
  document.hidden = true;
  events.visibilitychange();
  visible = true;
  events['deck-overview']();
  assert.equal(timers.size, 0);
  now = 8500;
  document.hidden = false;
  events.visibilitychange();
  assert.equal(delay(), 500, 'neither pause consumed the remaining 800 deck ms');
  now = 8600;
  setPace(16);
  assert.equal(delay(), 40);
  now = 8610;
  setPace(1);
  assert.equal(delay(), 480);
  now = 9086;
  wake();
  assert.equal(calls, 0, 'a slightly early wake may not run the action yet');
  assert.equal(delay(), 4);
  now = 9250;
  wake();
  assert.equal(calls, 1);
  const ac = new AbortController();
  const ctx = { signal: ac.signal, isCurrent: () => true };
  window.deckLater(done, 600, ctx);
  assert.equal(delay(), 600);
  ac.abort();
  assert.equal(timers.size, 0);
  window.deckLater(done, 900, ctx);
  visible = false;
  events['deck-overview']();
  const parked = window.deckLater(done, 900);
  assert.equal(timers.size, 0);
  window.deckCancelLater(parked);
  visible = true;
  events['deck-overview']();
  assert.equal(timers.size, 0, 'resuming must not resurrect cancelled or completed jobs');
});

test('paced turns classify a running effect once and catch new, retimed and interrupted effects', () => {
  let visits = 0, id = 0;
  const frames = new Map(), active = [];
  class Element {
    constructor(inside) { this.inside = inside; }
    closest() { visits++; return this.inside; }
  }
  const effect = (rate, inside = true) => {
    const animation = { playbackRate: rate, effect: { target: new Element(inside) } };
    active.push(animation);
    return animation;
  };
  const window = {
    deckNow: () => 0,
    deckFrame(fn) { frames.set(++id, fn); return id; },
    deckCancelFrame(frame) { frames.delete(frame); },
  };
  const frame = () => {
    assert.equal(frames.size, 1);
    const [fn] = frames.values();
    frames.clear();
    fn();
  };
  const setPace = runInNewContext(section('index.html', '  const pacedAnimations =', '  const motionBtn =') + 'setPace', {
    window, Element, document: { getAnimations: () => active }, pace: 1, retimeDeadlines() {},
  });
  const seed = effect(.5), held = effect(0);
  setPace(1.6);
  frame();
  frame();
  assert.equal(visits, 2);
  assert.equal(seed.playbackRate, .8);
  const delayed = effect(-1), other = effect(3, false);
  frame();
  assert.equal(visits, 4);
  assert.equal(delayed.playbackRate, -1.6);
  seed.playbackRate = 1;
  frame();
  assert.equal(seed.playbackRate, .8);
  active.shift();
  setPace(4);
  frame();
  assert.equal(delayed.playbackRate, -4);
  assert.equal(held.playbackRate, 0);
  assert.equal(other.playbackRate, 3);
  setPace(1);
  assert.equal(seed.playbackRate, .5);
  assert.equal(delayed.playbackRate, -1);
  assert.equal(frames.size, 0);
});

test('the question mark effect stops creating nodes with motion off or the overview open', () => {
  const events = {}, marks = new Set(), timers = new Set();
  let off = false, covered = false;
  const listen = (name, fn) => { events[name] = fn; };
  const empty = { addEventListener: listen, appendChild: q => marks.add(q), querySelectorAll: () => marks };
  const ask = runInNewContext(section('gap.js', '  let asking =', '  // ---- Arriving') + 'ask', {
    empty, window: { addEventListener: listen }, rnd: () => .5, motionOff: () => off,
    slide: { classList: { contains: () => true } },
    document: {
      addEventListener: listen, documentElement: { classList: { contains: () => covered } },
      createElement: () => ({ style: { setProperty() {} }, addEventListener() {}, remove() { marks.delete(this); } }),
    },
    setInterval(fn) { timers.add(fn); return fn; }, clearInterval: id => timers.delete(id),
  });
  events.pointerenter();
  assert.equal(marks.size, 1);
  assert.equal(timers.size, 1);
  off = true;
  events['deck-motion']();
  events.pointerenter();
  ask();
  assert.equal(marks.size + timers.size, 0);
  off = false;
  events['deck-motion']();
  assert.equal(timers.size, 1);
  covered = true;
  events['deck-overview']();
  ask();
  assert.equal(marks.size + timers.size, 0);
  events.pointerleave();
  covered = false;
  events['deck-overview']();
  assert.equal(timers.size, 0);
});

test('shared poses preserve the order, colour and boundaries of every pixel at fractional scale', () => {
  const context = { window: {} };
  runInNewContext(readFileSync(new URL('../mink.js', import.meta.url), 'utf8'), context);
  const { POSES, COLORS, paintCells } = context.window.AstridMink;
  for (const pose of Object.values(POSES)) {
    let style, changes = 0;
    const expected = [], actual = [], u = 3.125;
    const canvas = {
      set fillStyle(value) { changes++; style = value; },
      fillRect(...rect) { actual.push([style, ...rect]); },
    };
    for (let j = 0; j < pose.length; j++) for (let i = 0; i < pose[0].length; i++) {
      const ch = pose[j][i];
      if (ch !== '.') expected.push([COLORS[ch], 5 + i * u, -3 + j * u, u, u]);
    }
    paintCells(canvas, pose, 5, -3, u, 2);
    assert.deepEqual(actual, expected);
    assert.ok(changes < expected.length);
    actual.length = 0;
    paintCells(canvas, pose, 5, -3, 1, 2);
    const expanded = actual.flatMap(([ink, x, y, w, h]) =>
      Array.from({ length: w }, (_, i) => [ink, x + i, y, 1, h]));
    assert.deepEqual(expanded, expected.map(([ink, x, y]) =>
      [ink, 5 + (x - 5) / u, -3 + (y + 3) / u, 1, 1]));
    assert.ok(actual.length < expanded.length);
    for (const [x, dpr] of [[5, 1.25], [5.5, 2], [5, undefined]]) {
      actual.length = 0;
      paintCells(canvas, pose, x, -3, 1, dpr);
      assert.equal(actual.length, expanded.length);
    }
  }
});

test('crowd handoffs keep source order, equal-distance ties and every unmatched person', () => {
  const source = section('flowers.js', '  const matchPeople =', '  // From slide 7: carry');
  // The repeated grid gives many equal distances on either axis.
  const points = (count, step) => Array.from({ length: count }, (_, i) => ({
    x: (i * step) % 17, y: (i * step) % 11, t0: i % 4, src: null,
  }));
  for (const small of [true, false]) for (const n of [0, 40, 1000]) {
    const dots = points(n, 5), reference = points(n, 5);
    const people = points(201, 7), from = { rest: [] };
    const eligible = d => d.t0 < 2;
    const free = new Set(reference.filter(eligible)), rest = [];
    people.forEach((p, i) => {
      let nearest, distance = Infinity;
      for (const d of free) {
        const dd = (d.x - p.x) ** 2 + (d.y - p.y) ** 2;
        if (dd < distance) { nearest = d; distance = dd; }
      }
      if (!nearest) { rest.push(p); return; }
      free.delete(nearest);
      nearest.src = { x: p.x, y: p.y, d: .2 + (i % 17) * .035 };
    });
    runInNewContext(source + 'matchPeople(people, eligible);', {
      dots, people, eligible, from, small, W: small ? 390 : 1440, H: 844,
    });
    assert.deepEqual(from.rest, rest);
    assert.deepEqual(dots.map(d => d.src && { ...d.src }), reference.map(d => d.src));
  }
});

test('faint crowd dots never accumulate in the unpainted zero bucket', () => {
  const source = section('flowers.js', '  const LEV =', '  const pos =')
    + 'const x = 1, y = 2, r = 3; function push(aDim, aLit) {'
    + section('flowers.js', '      if (aDim ', '      if (fl >') + '}';
  const { push, lvDim, lvLit, LEV } = runInNewContext(source + '({push, lvDim, lvLit, LEV})');
  for (let i = 0; i < 500; i++) push(.0204, .0208);
  push(.5 / LEV, 1.25);
  assert.equal(lvDim[0].length + lvLit[0].length, 0);
  assert.equal(lvDim[1].length, 3);
  assert.equal(lvLit[LEV].length, 3);
});

test('crowd alpha buckets reuse storage without painting the previous frame’s tail', () => {
  const calls = [];
  const g = {
    beginPath() {}, moveTo() {}, fill() {},
    arc(...args) { calls.push([this.fillStyle, ...args]); },
  };
  const source = section('flowers.js', '  const LEV =', '  const pos =');
  const { lvDim, addDot, flush } = runInNewContext(source + '({lvDim, addDot, flush})', { g, TAU: 2 * Math.PI });
  const b = lvDim[12], paint = () => flush(lvDim, '1,2,3');
  for (let i = 0; i < 4200; i++) addDot(b, i, 0, 1);
  paint();
  assert.equal(calls.length, 4200);
  const values = b.values;
  calls.length = 0;
  addDot(b, .25, 4, .75);
  paint();
  paint();
  assert.equal(b.values, values);
  assert.equal(b.length, 0);
  assert.deepEqual(calls, [['rgba(1,2,3,0.500)', .25, 4, .75, 0, 2 * Math.PI]]);
});

test('film sampling reuses a bounded number of exact-sized canvases through changes of angle and size', () => {
  const source = section('scatter-field.js', '  const samplers =', '  let motes =') +
    section('scatter-field.js', '  const cropOf =', '  const loadFilmSamples =');
  let created = 0;
  const document = { createElement() {
    created++;
    const canvas = { getContext: () => ctx };
    const ctx = { canvas, clearRect() {}, drawImage() {},
      getImageData() { return { data: [canvas.width, canvas.height] }; },
    };
    return canvas;
  } };
  const { grab, samplers, SAMPLE_LIMIT } = runInNewContext(source + '({grab, samplers, SAMPLE_LIMIT})',
    { document, getComputedStyle: () => ({ objectPosition: '50% 50%' }) });
  const image = (w, h) => grab({}, 1920, 1080, 16 / 9, w, h);
  image(64, 64);
  const still = samplers.get('64x64');
  for (let i = 0; i < 300; i++) {
    assert.deepEqual(image(10 + i, 12 + i), [10 + i, 12 + i]);
    if (!(i % 7)) assert.deepEqual(image(64, 64), [64, 64]);
  }
  assert.equal(samplers.get('64x64'), still);
  assert.equal(created, SAMPLE_LIMIT);
  assert.equal(samplers.size, SAMPLE_LIMIT);
});

test('the flower field reuses six seated arcs and rebuilds for every changed centre and extent', () => {
  const source = section('flowers.js', '  const line =', '  const at =') +
    section('flowers.js', '  const lensPts =', '  const drawCore =');
  const outlines = runInNewContext(source + 'outlines');
  const c = { x: 120, y: 240 }, arcs = outlines(c, 140, 180);
  assert.equal(arcs.length, 6);
  assert.ok(arcs.every(({ ln }) => ln.pts.length === 41 && ln.total > 0));
  assert.equal(outlines({ ...c }, 140, 180), arcs);
  c.x += .005;
  const moved = outlines(c, 140, 180);
  assert.notDeepEqual(moved, arcs);
  c.y -= .02;
  assert.notDeepEqual(outlines(c, 140, 180), moved);
  const wider = outlines(c, 150, 180);
  assert.notDeepEqual(outlines(c, 150, 182), wider);
  assert.deepEqual(outlines({ x: 120, y: 240 }, 140, 180), arcs);
});

test('completed core rings reuse exact strand vertices until resize, including after reversal', () => {
  const source = section('core.js', '  const RR =', '  // Positions on the rings') +
    section('core.js', '  const ringPt =', '  const glyphPts =') +
    section('core.js', '  const strokeStrand =', '  const dot =') +
    section('core.js', '  const drawRings =', '  const drawCore =');
  let samples = 0, progress, strokes, points;
  const g = {
    beginPath() { points = []; },
    moveTo(x, y) { points.push([x, y]); },
    lineTo(x, y) { points.push([x, y]); },
    stroke() { strokes.push([this.lineWidth, this.strokeStyle, points]); },
  };
  const env = {
    g, Math: Object.assign(Object.create(Math), { cos(x) { samples++; return Math.cos(x); } }),
    LW: 1.15, THREAD: '180,154,139', TAU: 2 * Math.PI, DEG: Math.PI / 180,
    window: { deckCanvasInk: canvasInk().ink },
    ease: t => t, k01: () => progress, T: {}, pace: 1, flare: 0,
    lens: { top: {}, bot: {} }, node() {}, popIn() {}, halo() {},
  };
  const draw = runInNewContext(source + 'drawRings', env);
  const resize = k => {
    env.k = k;
    env.rings = [0, 1].map(side => ({ c: { x: (300 + 200 * side) * k, y: 120 * k }, rim: {} }));
  };
  const frame = q => {
    progress = q;
    samples = 0;
    strokes = [];
    draw();
    assert.equal(strokes.length, 32);
    for (const i of [0, 16]) for (let j = i; j < i + 4; j++) {
      assert.deepEqual(strokes[j][2], strokes[j + 4][2]); // glow and main strand
    }
    return strokes;
  };
  resize(0.75);
  const growing = frame(0.43), complete = frame(1);
  assert.ok(samples > 800);
  assert.deepEqual(frame(1), complete);
  assert.equal(samples, 0);
  env.flare = 1;
  const lit = frame(1);
  assert.equal(samples, 0);
  assert.notEqual(lit[4][1], complete[4][1]);
  env.flare = 0;
  assert.deepEqual(frame(0.43), growing);
  assert.ok(samples > 0);
  assert.deepEqual(frame(1), complete);
  assert.equal(samples, 0);
  resize(1.25);
  assert.notDeepEqual(frame(1), complete);
  assert.ok(samples > 800);
});

test('a scrolled stack is measured after its entry hook resets the scroll position', () => {
  const source = section('index.html', '    const handoffGeometry =', '    if (turnController)');
  const geometry = (from, to, scrollTop) => runInNewContext(source + 'handoffGeometry;', {
    stepped: true, from, to, slides: { [to]: { scrollTop } },
    networkScene: { geometry: () => 'early' },
  });
  for (const from of [4, 6]) {
    assert.equal(geometry(from, 5, 0), 'early');
    assert.equal(geometry(from, 5, 64), null);
  }
  assert.equal(geometry(9, 8, 0), null);
  assert.equal(geometry(1, 0, 0), null);
});

test('editor connectors stay measured for a whole tween and other columns follow live translations', () => {
  const source = section('dot-transitions.js', '  const connectorBoxes =', '  // All copy mask');
  const { tweenBox, frameBox } = runInNewContext(source + '({ tweenBox, frameBox })');
  let reads = 0, left = 5;
  const svg = { getBoundingClientRect() { reads++; return { left }; } };
  const editor = { matches: () => true, querySelectorAll: () => [svg, svg] };
  const moving = { matches: () => false };
  const context = { geometry: { box: () => ({ left }) } };
  const fixedBox = tweenBox(editor, context), movingBox = tweenBox(moving, context);
  for (left = 6; left < 60; left++) {
    assert.equal(frameBox(editor, context, fixedBox).connectors[0].rect.left, 5);
    assert.equal(frameBox(moving, context, movingBox).left, left);
  }
  assert.equal(reads, 2);
  assert.equal(tweenBox(editor, context).connectors[0].rect.left, 60);
});

test('network growth keeps the same weighted choice, sampled starts and random stream', () => {
  const source = section('dot-transitions.js', '  const weights =', '  const sprawl =');
  const GX = 16, GY = 10, DEPTH = [.7, .8, .9, 1, 1.1];
  const cover = new Float32Array(GX * GY);
  const junctions = [[1, 0], [0, 1], [-1, 0], [2, 1], [4, 5], [1, 0]];
  let seed = 4;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const { pickCell, pickStart } = runInNewContext(source + '({ pickCell, pickStart })',
    { GX, GY, DEPTH, cover, junctions, rnd });
  for (let j = 0; j < 100; j++) {
    const level = j % DEPTH.length;
    for (let i = 0; i < cover.length; i++) cover[i] = j === 10 ? 2 : rnd() * 1.25;
    const to = { x: j % 3, y: j % 4 };
    const initial = seed;
    const cell = pickCell(level), start = pickStart(to);
    const after = seed;
    seed = initial;
    const weights = Array.from(cover, (c, i) => c >= DEPTH[level] ? 0 :
      (1 - c / DEPTH[level]) ** 2 * (level < 4 && (i % GX + .5) / GX < .45 && i >= GX * GY / 2 ? 3.5 : 1));
    let remaining = rnd() * weights.reduce((sum, w) => sum + w, 0);
    assert.equal(cell, weights.findIndex(w => (remaining -= w) <= 0 && w > 0));
    const dist = p => Math.hypot(p[0] - to.x, p[1] - to.y);
    const near = Array.from({ length: 70 }, () => junctions[Math.floor(rnd() * junctions.length)]);
    near.sort((a, b) => dist(a) - dist(b));
    assert.deepEqual([start.x, start.y], near[Math.floor(rnd() * 3)]);
    assert.equal(seed, after);
  }
});

test('a late font skips the hidden field and does not remeasure a stale film ring', () => {
  let resize, masks = 0, reads = 0, layouts = 0;
  const env = {
    text: {}, vis: {},
    ResizeObserver: class {
      constructor(fn) { resize = fn; }
      observe() {}
    },
    running: false, w: 0, h: 0, measure() { masks++; },
  };
  runInNewContext(section('scatter-field.js', '  if (text) new ResizeObserver', '  const sceneResize ='), env);
  resize();
  env.running = true;
  resize();
  assert.equal(masks, 0, 'a direct visit can leave the particle canvas parked');
  env.w = 390; env.h = 844;
  resize();
  assert.equal(masks, 1, 'a visible field follows the new headline');
  env.running = false;
  resize();
  assert.equal(masks, 1);

  let active = false;
  runInNewContext(section('collage.js', '  const watch = new ResizeObserver', '  watch.observe(text);'), {
    ...env, stale: true, laid: [50], slide: { classList: { contains: () => active } },
    sizes() { reads++; return [60]; }, relayout() { layouts++; },
  });
  resize();
  assert.equal(reads, 0);
  active = true;
  resize();
  assert.equal(reads, 1);
  assert.equal(layouts, 1);
});

test('collage projections share dimensions until the next snapshot', () => {
  const source = section('collage.js', '  root.faces = () =>', '// ---- The front film plays');
  let reads = 0, width = 60;
  const tile = { get offsetWidth() { reads++; return width; }, get offsetHeight() { reads++; return 80; } };
  const root = { offsetWidth: 100, getBoundingClientRect: () => ({ left: 10, top: 20, width: 200 }) };
  runInNewContext(source, {
    root, stale: false, posed: [{ t: tile, a: 0 }], arrival: false, CARD: 1,
    apply: (_, x, y) => [x, y],
  });
  const [pose] = root.faces();
  for (let i = 0; i < 5000; i++) pose.at(i / 5000, .5);
  width = 120;
  assert.deepEqual([...pose.at(.5, .5)], [70, 100]);
  assert.equal(reads, 2);
  assert.deepEqual([...root.faces()[0].at(.5, .5)], [130, 100]);
  assert.equal(reads, 4);
});

test('collage text masks preserve feather edges without measuring distant corners', () => {
  const source = section('collage.js', '  const through = (x, y)', '  const chrome =');
  const holes = [
    { x0: 12, x1: 80.5, y0: 18, y1: 55, f: 6 },
    { x0: 42, x1: 120, y0: 58, y1: 88.5, f: 11 },
  ];
  const clamp = v => Math.min(1, Math.max(0, v));
  let corners = 0;
  const math = Object.create(Math);
  math.hypot = (...args) => { corners++; return Math.hypot(...args); };
  const mask = runInNewContext(source + 'through', { holes, clamp, SHADE: .9, Math: math });
  assert.equal(mask(1234, 800), 1);
  assert.equal(mask(30, 30), 1 - .9);
  assert.equal(corners, 0);
  for (let x = -4; x < 137; x += 1.5) for (let y = -2; y < 112; y += 1.25) {
    let dark = 0;
    for (const b of holes) {
      const d = Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1));
      const inside = Math.min(x - b.x0, b.x1 - x, y - b.y0, b.y1 - y);
      dark = Math.max(dark, inside > 0 ? .5 + .5 * clamp(inside / b.f) : .5 - .5 * clamp(d / b.f));
    }
    assert.equal(mask(x, y), 1 - .9 * dark);
  }
  assert.ok(corners > 0 && corners < 3000);
});

test('poster warming yields between cards, skips stale visits and samples the front card last', () => {
  const source = section('scatter-field.js', '  const STILL =', '  // The cached still');
  const queue = [], reads = [];
  let settled = false, moving = true, resume;
  let loaded = false;
  const faces = ['front', 'late', 'left', 'right'].map(currentSrc => ({
    tile: { querySelector: () => ({ complete: currentSrc !== 'late' || loaded, naturalWidth: 480, currentSrc }) }, aspect: 1,
  }));
  const warm = runInNewContext(source + 'readStills', {
    collage: { faces: () => [...faces], frontFilm: () => 0, ringMoving: () => moving,
      addEventListener(name, fn, options) {
        assert.equal(name, 'vc-rest');
        assert.equal(options.once, true);
        resume = fn;
      } },
    collageSlide: { classList: { contains: () => settled }, hasAttribute: () => settled },
    window: { requestIdleCallback: fn => queue.push(fn) },
    motionOff: () => false, document: { getElementById: () => null },
    getComputedStyle: () => ({ objectPosition: '50% 50%' }),
    grab(img) { reads.push(img.currentSrc); return new Uint8ClampedArray(4); },
  });
  warm();
  assert.equal(queue.length, 0);
  settled = true;
  warm(); warm();
  assert.equal(queue.length, 1);
  queue.shift()({ didTimeout: true });
  assert.deepEqual(reads, [], 'copy settled but the ring is still arriving');
  assert.equal(queue.length, 0);
  moving = false;
  resume();
  queue.shift()();
  assert.deepEqual(reads, ['left']);
  settled = false;
  queue.shift()();
  assert.equal(queue.length, 0);
  settled = true;
  warm(); queue.shift()();
  loaded = true;
  warm(); // load event between the next two idle callbacks
  assert.equal(queue.length, 1);
  queue.shift()(); queue.shift()();
  assert.deepEqual(reads, ['left', 'right', 'late', 'front']);
  assert.equal(queue.length, 0);
});

test('the film player holds poster warming through the last close, even with focus on the ring', () => {
  const source = section('collage.js', '  let open =', '  const primed =') +
    section('collage.js', '  root.ringMoving =', '  // Settled:') +
    section('collage.js', '  const hide =', '  window.deckOverlay?.register(');
  const root = new EventTarget(), timers = [], removed = [];
  let wakes = 0, cleared = 0;
  root.addEventListener('vc-rest', () => wakes++);
  const { show, hide, notifyRest } = runInNewContext(source +
    '({ show(tile, iframe) { open = tile; player = iframe; }, hide, notifyRest })', {
    root, Event, arrival: null, turn: null, drag: null, pressing: false, wheelEnd: 0,
    frame2: { style: {} }, over: () => ({}), at2: null, box2: { classList: { remove() {} } },
    player: null, poster: { removeAttribute() { cleared++; } }, syncPause() {},
    active: () => true, still: false, setTimeout(fn, ms) { assert.equal(ms, 550); timers.push(fn); },
  });
  const tile = { focus() {} };
  for (const id of [1, 2]) {
    show(tile, { remove: () => removed.push(id) });
    assert.ok(root.ringMoving());
    notifyRest();
    hide();
    assert.ok(root.ringMoving());
    notifyRest();
  }
  timers.shift()();
  assert.ok(root.ringMoving());
  assert.equal(wakes, 0);
  assert.equal(cleared, 0);
  timers.shift()();
  assert.deepEqual(removed, [1, 2]);
  assert.equal(root.ringMoving(), false);
  assert.equal(wakes, 1);
  assert.equal(cleared, 1);
});

test('slow poster reads can reuse matching samples without blocking the native fallback', async () => {
  const source = section('scatter-field.js', '  const STILL =', '  // The cached still');
  const { default: table } = await import('../film-samples.js');
  const files = Object.entries(table);
  const entries = files.map(([key, rgb]) => {
    const [name, position, width, height] = key.split('|');
    const img = { complete: true, currentSrc: '/deck/assets/cards/arca/' + name,
      naturalWidth: +width, naturalHeight: +height, position };
    const bytes = Buffer.from(rgb, 'base64');
    const pixels = Uint8ClampedArray.from({ length: 64 * 64 * 4 }, (_, i) =>
      i % 4 === 3 ? 255 : bytes[i - Math.floor(i / 4)]);
    return { img, pixels, tile: { querySelector: () => img }, aspect: 1 };
  });
  for (const mode of ['matched', 'fast', 'save-data', 'slow-2g', '2g', 'different', 'failed', 'stale', 'stalled', 'late']) {
    const queue = [];
    let timeout = null, finish;
    let reads = 0, requests = 0, now = 0, active = true;
    const { warm, stills } = runInNewContext(source + '({ warm: readStills, stills })', {
      collage: { faces: () => [...entries], frontFilm: () => 0 },
      collageSlide: { classList: { contains: () => active }, hasAttribute: () => active },
      window: { requestIdleCallback: fn => queue.push(fn) }, document: { getElementById: () => null },
      motionOff: () => false, getComputedStyle: img => ({ objectPosition: img.position }),
      atob, navigator: { connection: { saveData: mode === 'save-data', effectiveType: mode } }, performance: { now: () => now },
      setTimeout(fn) { timeout = fn; return fn; }, clearTimeout(id) { if (id === timeout) timeout = null; },
      grab(img) {
        reads++;
        now += mode === 'fast' ? 1 : 17;
        const pixels = entries.find(e => e.img === img).pixels.slice();
        if (mode === 'different') pixels[0] ^= 1;
        return pixels;
      },
      async loadFilmSamples() {
        requests++;
        if (mode === 'stale') active = false;
        if (mode === 'failed') throw Error('unavailable');
        if (mode === 'stalled' || mode === 'late') return new Promise(resolve => { finish = resolve; });
        return table;
      },
    });
    warm();
    while (queue.length) {
      assert.equal(queue.length, 1, 'never start a second idle chain');
      queue.shift()();
      await new Promise(resolve => setImmediate(resolve));
      if (timeout) {
        assert.ok(mode === 'late' || mode === 'stalled');
        assert.equal(queue.length, 0);
        timeout();
        assert.equal(queue.length, 1);
      } else if (mode === 'late' && finish) {
        finish(table);
        finish = null;
        await new Promise(resolve => setImmediate(resolve));
      }
    }
    assert.equal(timeout, null);
    assert.equal(requests, ['fast', 'save-data', 'slow-2g', '2g'].includes(mode) ? 0 : 1, mode);
    assert.equal(reads, ['matched', 'stale'].includes(mode) ? 1 : mode === 'late' ? 2 : entries.length, mode);
    assert.equal(stills.size, mode === 'stale' ? 1 : entries.length, mode);
    if (mode === 'matched') {
      for (const { tile, pixels } of entries) assert.deepEqual(Buffer.from(stills.get(tile).data), Buffer.from(pixels));
    }
  }
});

test('flying chart icons mount after handoff measurements and skip superseded layers', async () => {
  const attached = [];
  const flags = new Set();
  const source = section('gap.js', '  let runs =', '  const dash =');
  const { put, retire, scatter } = runInNewContext(source + '({ put(layer) { pack = layer; mountPack(layer); }, retire: settle, scatter })', {
    queueMicrotask,
    document: { body: { appendChild: layer => attached.push(layer) } },
    root: { classList: { add: name => flags.add(name), remove: name => flags.delete(name) } },
    window: {},
  });
  const first = { remove() {} }, next = { remove() {} };
  put(first);
  retire();
  put(next);
  assert.deepEqual(attached, [], 'dispatch is still measuring the other scene');
  assert.equal(flags.has('is-away'), false);
  await Promise.resolve();
  assert.deepEqual(attached, [next]);
  assert.equal(flags.has('is-away'), true);
  retire();
  put(first);
  retire();
  await Promise.resolve();
  assert.deepEqual(attached, [next], 'same-task cancellation leaves no stale icons');
  assert.equal(flags.has('is-away'), false);
  put({ isConnected: false, animate: () => ({ finished: Promise.resolve() }), remove() {} });
  scatter();
  assert.equal(flags.has('is-away'), true, 'an interrupted return keeps the chart discs hidden until reset');
  await Promise.resolve();
  assert.deepEqual(attached, [next]);
  retire();
  assert.equal(flags.has('is-away'), false);
});

test('the chart reads every effect before retiring non-CSS animations', () => {
  const source = section('gap.js', '  const cleanFrame =', '  const frameUp =');
  const work = [];
  class CSSAnimation { cancel() { assert.fail('keep CSS animation'); } }
  class CSSTransition { cancel() { assert.fail('keep CSS transition'); } }
  const frame = Array.from({ length: 3 }, () => ({
    style: { removeProperty() { work.push('remove'); } },
    getAnimations() {
      work.push('read');
      return [new CSSAnimation(), new CSSTransition(), { cancel() { work.push('cancel'); } }];
    },
  }));
  runInNewContext(source + 'cleanFrame()', { frame, CSSAnimation, CSSTransition });
  assert.deepEqual(work.slice(0, 6), ['read', 'read', 'read', 'cancel', 'cancel', 'cancel']);
  assert.equal(work.filter(action => action === 'remove').length, 12);
});

test('chart dust shares identical paint while each circle still composites separately', () => {
  const colors = section('gap.js', '  const tint =', '  let flightTime =');
  const draw = section('gap.js', '  const smooth =', '  const fly =');
  const styles = [], arcs = [];
  const { along, orb, tint, dustTint, gold } = runInNewContext(colors + draw + '({ along, orb, tint, dustTint, gold })', {
    g: {
      set fillStyle(value) { styles.push(value); },
      beginPath() {}, arc(x, y, r) { arcs.push([x, y, r]); }, fill() {},
      createRadialGradient: () => ({ addColorStop() {} }),
    },
    getComputedStyle() { assert.fail('inline chart colors should not resolve computed style'); },
    rgb: hex => hex, clamp: k => Math.min(1, Math.max(0, k)),
  });
  assert.equal(tint({ style: { getPropertyValue: () => '#9fb5c8' } }), '#9fb5c8');
  const f = { x0: 0, x1: 100, y0: 0, y1: 40, cx: 30, cy: 12, r0: 1.1, r1: 1.1, c0: dustTint('#e0ab5e'), c1: gold };
  for (let i = 0; i < 150; i++) {
    const p = along(f, i / 150);
    assert.equal(p.c, gold);
    orb(p.x, p.y, p.r, p.c, .75, 0);
  }
  assert.equal(arcs.length, 150);
  assert.deepEqual(arcs[75], [40, 16, 1.1]);
  assert.deepEqual(styles, ['rgba(224,171,94,0.750)']);
  const hue = along({ ...f, c0: [100, 13, 30] }, .5).c;
  assert.deepEqual([...hue], [162, 92, 62]);
  orb(1, 2, 3, hue, .75, .1);
  orb(3, 2, 1, gold, .75, 0);
  orb(3, 2, 1, gold, .65, 0);
  assert.deepEqual(styles.slice(2), ['rgba(162,92,62,0.750)', 'rgba(224,171,94,0.750)', 'rgba(224,171,94,0.650)']);
});

test('chart preparation yields to a turn even when it begins during font or logo loading', async () => {
  const source = section('gap.js', '  const canPrepare =', '  const settledWatch =');
  let settled = false, interrupt = '', paints = 0;
  const queue = [];
  const img = { getAttribute: () => 'icon.png', async decode() { if (interrupt === 'logo') settled = false; } };
  const warm = runInNewContext(source + 'readySoon', {
    readyAhead: false, readyAheadBusy: false, fieldSlide: null,
    document: { getElementById: () => null }, slide: { classList: { contains: () => true }, hasAttribute: () => settled },
    tools: [{ querySelector: () => img }], idleSoon: fn => queue.push(fn),
    async loadFaces() { if (interrupt === 'font') settled = false; },
    async paintAhead() { paints++; },
  });
  warm();
  assert.equal(queue.length, 0);
  for (interrupt of ['pending', 'font', 'logo', '']) {
    settled = true;
    warm(); warm();
    assert.equal(queue.length, 1);
    if (interrupt === 'pending') settled = false;
    await queue.shift()();
    assert.equal(paints, interrupt ? 0 : 1);
  }
  warm();
  assert.equal(queue.length, 0);
});

test('workflow holds pause the frame loop and a rapid switch still restarts the entrance', () => {
  const source = readFileSync(new URL('../workflow.js', import.meta.url), 'utf8');
  let now = 0, serial = 0, layouts = 0, geometryReads = 0, textWrites = 0;
  const frames = new Map(), cache = new Map();
  const element = () => {
    const classes = new Set();
    return {
      dataset: {}, style: { removeProperty() {} },
      classList: {
        add: name => classes.add(name), remove: (...names) => names.forEach(name => classes.delete(name)),
        contains: name => classes.has(name), toggle: (name, value) => value ? classes.add(name) : classes.delete(name),
      },
      get offsetWidth() { layouts++; return 300; },
      getBoundingClientRect() { geometryReads++; return { width: 600, height: 600, left: 10, top: 20 }; },
      set textContent(value) { textWrites++; this.value = value; },
      addEventListener(name, fn) { this[name] = fn; },
      getContext: () => null, querySelector: () => element(),
      setAttribute() {}, append() {}, animate() {},
    };
  };
  const find = name => {
    if (!cache.has(name)) cache.set(name, element());
    return cache.get(name);
  };
  const stations = Array.from({ length: 4 }, element);
  const slide = { querySelector: find, querySelectorAll: name => name === '.step' ? stations : Array.from({ length: 4 }, element) };
  const root = Object.assign(element(), { closest: () => slide });
  const summaries = [], tracked = [];
  find('.wf-copy').animate = () => { const effect = {}; summaries.push(effect); return effect; };
  const window = { deckNow: () => now, deckStill: () => false,
    deckTrackAnimations(effects) { tracked.push(...effects); } };
  runInNewContext(source, {
    window, addEventListener() {},
    document: { createElement: element, querySelector: () => null, addEventListener() {} },
    requestAnimationFrame(fn) { frames.set(++serial, fn); return serial; },
    cancelAnimationFrame(id) { frames.delete(id); },
  });
  const api = window.installDeckWorkflow(root), ctx = { isCurrent: () => true };
  const step = ms => {
    now += ms;
    const due = [...frames.values()]; frames.clear();
    due.forEach(fn => fn());
  };
  api.enter('rest', ctx);
  const writes = textWrites;
  api.exit(); api.enter('rest', ctx);
  assert.ok(writes > 0);
  assert.equal(textWrites, writes);
  const snap = api.snapshot();
  assert.equal(geometryReads, 1);
  assert.equal(snap.named.length, 60);
  assert.equal(snap.dust.length, 260);
  step(75);
  stations[0].onpointerenter({ pointerType: 'mouse' });
  step(25);
  assert.equal(frames.size, 0);
  step(15000);
  stations[0].onpointerleave();
  step(25);
  assert.equal(api.state().caseTime, 100);
  const change = find('.wf-next').onclick;
  change();
  assert.equal(layouts, 0);
  change();
  assert.equal(layouts, 1);
  const inside = find('.inside');
  inside.animationend({ target: inside, animationName: 'wf-enter' });
  change();
  assert.equal(layouts, 1);
  assert.equal(tracked.length, 3);
  tracked.forEach((effect, i) => assert.equal(effect, summaries[i], 'each summary follows the deck pause clock'));
  api.exit();
  assert.equal(frames.size, 0);
});

test('workflow samples match full film particles without projecting unused edges', () => {
  const source = section('scatter-field.js', '  const samplers =', '  let motes =') +
    section('scatter-field.js', '  const INK_STEPS =', '  // A step back to slide 1:');
  const base = { left: 7, top: 12 };
  function run(artworkOnly) {
    let projections = 0, seed = 121;
    const img = { complete: true, naturalWidth: 480, naturalHeight: 360 };
    const tile = { querySelector: kind => kind === 'img' ? img : null, classList: { contains: () => false } };
    const face = (depth, left) => ({
      tile, depth, aspect: 1, far: .2, shade: .87, sat: .65,
      at(u, v) { projections++; return [left + 78 * u + 2 * v, 21 + 71 * v - 4 * u]; },
      through(x, y) { return x < 42 || y > 64 ? .6 : 1; },
    });
    const context = {
      TYPES: { model: { color: 'white' } },
      collage: { faces: () => [face(1, 23), face(2, 79)] },
      rnd: () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 2 ** 32),
      cx: 28, cy: 12, F: 20, cosR: 1, sinR: 0,
      getComputedStyle: () => ({ objectPosition: '50% 50%' }),
      document: { createElement: () => ({ getContext: () => ({
        clearRect() {}, drawImage() {},
        getImageData: (_, __, w, h) => ({ data: Uint8Array.from({ length: 4 * w * h }, (v, i) => i * 19) }),
      }) }) },
    };
    const motes = runInNewContext(source + 'tileMotes', context)(base, artworkOnly);
    const artwork = Array.from(motes, m => [m.sx0, m.sy0, m.cw, m.inks[0], m.delay]);
    return { projections, artwork, seed, shades: motes[0].inks.length };
  }
  const reverse = run(false), forward = run(true);
  assert.ok(reverse.artwork.length > 100);
  assert.deepEqual(forward.artwork, reverse.artwork);
  const colours = forward.artwork.map(m => m[3]);
  assert.deepEqual(colours, [...colours].sort(), 'the sample stride follows lexical RGB order');
  assert.equal(forward.seed, reverse.seed);
  assert.equal(reverse.projections - forward.projections, 2 * forward.artwork.length);
  assert.equal(reverse.shades, 7);
  assert.equal(forward.shades, 1);
});

test('editor sprite retains its full pixels during flight and reverses the partial reveal', () => {
  const source = section('demo.js', '  let spriteFill =', '  if (spriteContext && spriteCells.length)');
  const pixels = [], spriteCells = [.2, .4, .6].map((at, x) => ({ x, y: 1, at, color: 'white' }));
  let fills = 0;
  const paint = runInNewContext(source + 'paintSprite', { spriteCells, spriteContext: {
    clearRect() { pixels.length = 0; }, fillRect(x) { pixels.push(x); fills++; },
  } });
  paint(.3); assert.deepEqual(pixels, [0]);
  for (let i = 0; i < 80; i++) paint(1);
  assert.equal(fills, 4);
  assert.deepEqual(pixels, [0, 1, 2]);
  paint(.5); assert.deepEqual(pixels, [0, 1]);
  paint(1); assert.deepEqual(pixels, [0, 1, 2]);
});

test('editor scroll measures once and respects reading, follow and compact layout', () => {
  const source = section('demo.js', '  let follow = true', '  const bubble =');
  let reads = 0, styleReads = 0, end = 50, compact = false;
  const msgs = {
    scrollTop: 0, clientHeight: 100, get scrollHeight() { reads++; return end + 100; },
    addEventListener(name, fn) { this[name] = fn; },
  };
  const bottom = runInNewContext(source + 'toBottom', {
    msgs, ResizeObserver: class { observe() {} },
    getComputedStyle() { styleReads++; return { justifyContent: compact ? 'flex-end' : 'flex-start' }; },
  });
  bottom();
  end = 72;
  msgs.scroll();
  assert.equal(msgs.scrollTop, end);
  assert.equal(reads, 2);
  assert.equal(styleReads, 2);
  msgs.scrollTop = 22;
  msgs.scroll();
  end = 100;
  bottom();
  assert.equal(msgs.scrollTop, 22);
  msgs.scrollTop = end;
  msgs.scroll();
  end = 113;
  bottom();
  assert.equal(msgs.scrollTop, end);
  compact = true;
  msgs.scroll();
  assert.equal(msgs.scrollTop, 0);
});

test('editor geometry is read before resizing its canvas and moving the playhead', () => {
  const source = section('demo.js', '  const layout = () => {', '  new ResizeObserver((es) => { for (const e of es) if (e.target === tl)');
  const order = [], preview = {}, copy = {};
  const layout = runInNewContext(source + 'layout', {
    net: {}, entryCtx: {},
    pic: { getBoundingClientRect() { order.push('preview'); return preview; } },
    slide: { classList: { contains: () => true }, querySelector: () => ({
      getBoundingClientRect() { order.push('copy'); return copy; },
    }) },
    measureTl() { order.push('timeline'); },
    sizePic(rect) { assert.equal(rect, preview); order.push('resize'); },
    placeHead() { order.push('head'); },
    softenNet(on, ctx, rect) { assert.equal(rect, copy); order.push('mask'); },
  });
  layout();
  assert.deepEqual(order, ['preview', 'copy', 'timeline', 'resize', 'head', 'mask']);
});

test('a failed film paints its still once and resumes live preview on recovery', () => {
  const source = section('demo.js', '  const drawPic =', '  // Frame changes cut');
  for (const mode of ['guide', 'play']) {
    const film = { tagName: 'VIDEO', readyState: 4 };
    const poster = { tagName: 'IMG', complete: false, naturalWidth: 640 };
    const state = { failed: true }, frames = [];
    const context = {
      view: { mode, i: 0 }, videos: [film], guide: film, guidePoster: poster, finalPoster: poster,
      mediaStates: new Map([[film, state]]), root: { classList: { toggle() {} } },
      pic: { width: 320, height: 180 }, picCW: 320, picCH: 180, pdpr: 1,
      pg: { clearRect() {}, setTransform() {}, drawImage(image) { frames.push(image); } },
      picFade: null, picKey: '', hasPicFrame: false,
    };
    const draw = runInNewContext(source + 'drawPic', context);
    draw(0);
    assert.equal(frames.length, 0);
    poster.complete = true;
    for (let frame = 1; frame <= 60; frame++) draw(frame * 16);
    assert.deepEqual(frames, [poster]);
    context.picKey = ''; // resizing the preview invalidates its pixels
    draw(1000);
    state.failed = false;
    draw(1016); draw(1032);
    assert.deepEqual(frames, [poster, poster, film, film]);
  }
});

test('a late paused seek refreshes the copied preview once, only while the return owns it', () => {
  const picture = section('demo.js', '  const drawPic =', '  // Frame changes cut');
  const refresh = section('stack.js', '  const repaint', '  const abortFold =');
  const film = { tagName: 'VIDEO', readyState: 4, seeking: true };
  const context = {
    view: { mode: 'final-hold', i: 0 }, videos: [film], finalPoster: { tagName: 'IMG', complete: true, naturalWidth: 640 },
    mediaStates: new Map(), entryCtx: { back: true, isTransitionCurrent: () => true },
    pic: { width: 320, height: 180, classList: { contains: () => true } },
    picCW: 320, picCH: 180, pdpr: 1, picFade: null, picKey: '', hasPicFrame: false,
    build: { back: true, fresh: false, ctx: {} }, cy: { on: false }, current: () => true, Event,
    SRC: { 0: '.as-player' },
  };
  const changes = [], demo = new EventTarget();
  Object.assign(demo, {
    classList: { contains: () => true, toggle() {} },
    querySelector: () => ({ querySelectorAll: () => [context.pic] }),
  });
  context.root = context.demo = demo;
  context.pg = { setTransform() {}, clearRect() {}, drawImage(image) { context.pic.source = image; } };
  const copy = { ...context.pic, dataset: {}, getContext: () => ({ clearRect() {}, drawImage(c) { changes.push(c.source); } }) };
  context.ghosts = [{ firstElementChild: demo, querySelectorAll: () => [copy] }];
  const { drawPic, repaintGhosts } = runInNewContext(picture + refresh + '({ drawPic, repaintGhosts })', context);
  drawPic(0);
  context.build.fresh = true;
  repaintGhosts();
  film.seeking = false;
  drawPic(1500);
  drawPic(1600);
  context.cy.on = true;
  film.seeking = true;
  drawPic(1700);
  context.cy.on = false;
  context.build = null;
  film.seeking = false;
  drawPic(2000);
  assert.deepEqual(changes, [context.finalPoster, film]);
});

test('editor handoff copies one frame and keeps the panel fallback when capture fails', () => {
  const projection = section('stack.js', '  const toWorld =', '  const stackUp =');
  const source = section('stack.js', '  const snapFrom5 =', '  const begin =');
  function run({ back = false, poster = false, readyState = 2, fail = false, frame = true } = {}) {
    const draws = [], cy = { on: false };
    const rect = { left: 0, top: 0, width: 160, height: 90 };
    const pic = {
      ...rect, attributes: [], nodeName: 'CANVAS', classList: { contains: name => name === 'as-pic' },
      getBoundingClientRect: () => rect, querySelector: name => name === '.as-pic' ? pic : null,
    };
    const context = { clearRect() {}, drawImage(node) { assert.equal(node, pic); draws.push('panel'); } };
    const copy = {
      attributes: [], style: {}, dataset: {}, getContext: () => context,
      querySelector: () => null, querySelectorAll: () => [],
    };
    const video = { readyState };
    const origin = { left: 4, top: -88 };
    let reads = 0;
    const snap = runInNewContext(projection + source + 'snapFrom5', {
      clearGhosts() {}, SRC: { 0: '.as-player' }, cy, view: { ox: 2, oy: 1, k: 0.5 },
      root: { getBoundingClientRect() { reads++; return origin; } },
      foldClearance(ctx, at, rects, box) { assert.equal(box, origin); },
      demo: { querySelector: () => pic, classList: { contains: () => frame } },
      document: { createElement: tag => tag === 'canvas' ? copy : { style: {}, appendChild() {} } },
      ghostCanvases: [[]], ghosts: [{ dataset: {}, replaceChildren() {}, querySelector: () => copy }],
      context2D: () => context, snapshotRelease: null, window: { deckStackPosterOnly: () => poster }, video,
      carryG: { clearRect() {}, drawImage(node, ...args) {
        if (fail) throw Error('capture failed');
        assert.equal(node, back ? video : pic);
        assert.equal(args.length, back ? 4 : 8);
        draws.push(back ? 'film' : 'editor');
      } },
      carryCv: {}, carryPic: { style: {} }, carry: { classList: { add() {}, remove() {} }, style: {} },
      endCarry() { cy.on = false; }, reportFault() { draws.push('fault'); },
      PL: [{ w: 780 }], inners: [{ offsetWidth: 778 }], slabs: [{}],
      planes: [{ querySelector: () => ({ parentElement: {}, offsetWidth: 160, offsetHeight: 90 }) }],
      world: { appendChild() {}, insertBefore() {} },
    });
    const result = snap({ back, transitionDefer() {} });
    assert.equal(reads, back ? 1 : 0);
    assert.deepEqual({ ...result.planes[0] }, { x: back ? 148 : 156, y: back ? 264 : 88, w: 320, h: 180 });
    assert.equal(!!copy.dataset.carried, cy.on);
    assert.deepEqual([copy.width, copy.height], cy.on ? [1, 1] : [pic.width, pic.height]);
    if (cy.on) assert.equal(cy.back, back);
    return draws;
  }
  assert.deepEqual(run(), ['editor']);
  assert.deepEqual(run({ back: true }), ['film']);
  assert.deepEqual(run({ back: true, poster: true }), ['panel']);
  assert.deepEqual(run({ back: true, readyState: 1 }), ['panel']);
  assert.deepEqual(run({ frame: false }), ['panel']);
  for (const back of [false, true]) assert.deepEqual(run({ back, fail: true }), ['fault', 'panel']);
});

test('crowd grid preserves spacing and lighting order across cell boundaries', () => {
  const source = section('flowers.js', '  const near =', '  const person =');
  const dots = [], sp = 5;
  const { near, around, add } = runInNewContext(source + '({ near, around, add })', { grid: new Map(), dots, sp });
  const cell = v => Math.floor(v / sp);
  const points = [0, -5, .5, -12, 4.999, 5, 15, 11];
  for (const x of points) for (const y of points) add({ x, y });
  for (const x of [-10, -.01, 4, 9.5, 20]) for (const y of points) for (const d of [0, .5, 1, 5, 6, 12]) {
    assert.equal(near(x, y, d), dots.some(p => Math.hypot(p.x - x, p.y - y) < d));
    const seen = [];
    around(x, y, d, d / 2, p => seen.push(p));
    const expected = dots.filter(p =>
      cell(x - d) <= cell(p.x) && cell(p.x) <= cell(x + d) &&
      cell(y - d / 2) <= cell(p.y) && cell(p.y) <= cell(y + d / 2)
    ).sort((a, b) => cell(a.x) - cell(b.x) || cell(a.y) - cell(b.y));
    assert.deepEqual(seen, expected);
  }
});

test('adjacent wheel hosts share decodes only for the same visit, image and source', async () => {
  const warm = section('index.html', '  const warmMedia =', '  window.warmDeckMedia =');
  const pictures = section('flywheel.js', '  const pictureRequests =', "  // The mink's seat");
  const hosts = Array.from({ length: 3 }, () => ({
    dataset: {}, matches: () => false, querySelectorAll: () => [],
    addEventListener(name, fn) { this[name] = fn; },
    dispatchEvent(e) { this[e.type](); },
  }));
  const requests = [];
  const image = () => ({
    src: 'card.jpg',
    decode() { return new Promise((resolve, reject) => requests.push({ image: this, resolve, reject })); },
  });
  const a = image(), b = image();
  const window = { deckNav: { generation: 1 }, deckLoadPictures() {} };
  const warmMedia = runInNewContext(warm + pictures + 'warmMedia', {
    hosts, window, Event, loadPictures() {}, cardsRoot: { classList: { add() {}, contains: () => false } },
    fulls: [{ querySelectorAll: () => [a, b, { src: 'no-decode.jpg' }] }],
  });
  const visit = () => Promise.all([warmMedia(hosts[0]), warmMedia(hosts[1])]);
  await visit();
  assert.deepEqual(requests.map(r => r.image), [a, b]);
  requests[1].resolve();
  a.src = 'changed.jpg';
  await visit();
  assert.equal(requests.length, 3);
  requests[0].reject(); // the obsolete request cannot evict the replacement
  await Promise.resolve();
  await visit();
  assert.equal(requests.length, 3);
  requests[2].reject();
  await Promise.resolve();
  await visit();
  assert.equal(requests.length, 4);
  assert.equal(requests[3].image, a);
  requests[3].resolve();
  window.deckNav.generation++;
  await visit();
  assert.equal(requests.length, 6);
});

test('wheel preparation yields after building cards and stops when the slide loses ownership', () => {
  const source = section('flywheel.js', '  let prepared = false', '  window.deckOnResize');
  for (const idle of [true, false]) {
    let settled = true, overview = false;
    const queue = [], work = [], fulls = [];
    const enqueue = (fn, delay) => {
      assert.ok((idle ? delay.timeout : delay) <= 150, 'warm during even a brief pause');
      queue.push(fn);
    };
    const listeners = {};
    const addEventListener = (name, fn) => { listeners[name] = fn; };
    const document = { addEventListener, hidden: true,
      getElementById: () => ({ classList: { contains: () => overview } }),
      querySelector: () => ({ closest: () => ({ hasAttribute: () => settled }) }) };
    const prepare = runInNewContext(source + 'prepare', {
      document, MutationObserver: class { observe() {} },
      window: { addEventListener, requestIdleCallback: idle ? enqueue : null }, setTimeout: enqueue,
      fulls, running: false, activeStage: -1, layW: 0, stages: [{ cw: 30 }, { cw: 75 }],
      buildFulls() { work.push('build'); fulls.push({}); },
      layout() { work.push('layout'); return true; },
      measureCards(w) { work.push(w); }, placeFulls() { work.push('place'); },
    });
    prepare();
    assert.equal(queue.length, 0);
    document.hidden = false;
    listeners.visibilitychange();
    overview = true;
    queue.shift()();
    assert.deepEqual(work, []);
    overview = false;
    listeners['deck-overview'](); prepare();
    assert.equal(queue.length, 1);
    assert.deepEqual(work, []);
    queue.shift()();
    assert.deepEqual(work, ['build']);
    settled = false;
    queue.shift()();
    assert.deepEqual(work, ['build']);
    settled = true;
    prepare(); queue.shift()(); prepare();
    assert.deepEqual(work, ['build', 'layout', 75, 'place']);
    assert.equal(queue.length, 0);
  }
});

test('wheel previews and expanded cards are sized before the first measurement', () => {
  const source = section('flywheel.js', '  const measureCards =', '  const place =');
  const work = [];
  const card = () => ({
    style: new Proxy({}, { set(obj, key, value) {
      work.push('write');
      obj[key] = value.replace(/\.0+px$/, 'px');
      return true;
    } }),
    classList: { contains: () => false, toggle: () => work.push('write') },
    get offsetHeight() { work.push('read'); return 80; },
    firstChild: { offsetHeight: 40 },
  });
  const state = {
    fulls: [card()], chips: [card()], CARDS: [{}], media: [{ offsetHeight: 30 }],
    fullH: [], fullSH: [], cardH: [], mediaH: [], dirty: [true], fullW: 0,
    W: 1200, tall: false, short: false, stages: [null, { cw: 200 }],
    cardFont: () => 14, clamp: v => v,
  };
  const measure = runInNewContext(source + 'measureCards', state);
  measure(200);
  assert.equal(state.fullW, 320);
  assert.equal(state.cardH[0], 80);
  assert.equal(state.fullSH[0], 40);
  assert.ok(work.indexOf('read') > work.lastIndexOf('write'));
  work.length = 0;
  measure(200);
  assert.deepEqual(work, []);
  measure(200.1);
  assert.ok(work.includes('read'));
  work.length = 0;
  measure(200.1);
  assert.deepEqual(work, []);
  state.cardFont = w => Math.max(state.tall ? 12 : 11.5, (w / 250) * 15.5);
  state.tall = true;
  measure(170);
  assert.equal(state.chips[0].style.fontSize, '12px');
  state.tall = false;
  state.short = true;
  measure(170);
  assert.equal(state.chips[0].style.fontSize, '11.5px');
});

test('font and viewport notifications keep a valid network bitmap and recover lost pixels', () => {
  const dimensions = section('dot-transitions.js', '  const netBox =', '  const lengths = (pts)');
  const clear = section('dot-transitions.js', '  const clearNet =', '  // ---- Sprawl');
  let resets = 0, strokes = 0, clears = 0, lost = false;
  const gg = { setTransform() {}, clearRect() { clears++; }, moveTo() {}, lineTo() {}, beginPath() {},
    stroke() { strokes++; }, isContextLost: () => lost };
  const canvas = () => ({
    clientWidth: 1440, clientHeight: 900,
    get width() { return this.w; }, set width(v) { resets++; this.w = v; gg.lineCap = 'butt'; },
    get height() { return this.h; }, set height(v) { resets++; this.h = v; gg.lineCap = 'butt'; },
  });
  const state = { net: canvas(), ground: canvas(), gg, dpr: 1, devicePixelRatio: 2, THREAD: '', draw() {} };
  const { size, baked, clearNet } = runInNewContext(dimensions + clear + '({size, baked, clearNet})', state);
  baked.push({ pts: [[0, 0], [300, 225]], w: 1, a: 1 });
  const layout = reason => size(null, null, { reason });
  layout('recover');
  assert.equal(strokes, 1);
  resets = strokes = 0;
  for (const reason of ['fonts', 'resize']) assert.equal(layout(reason), false);
  assert.equal(resets, 0);
  assert.equal(strokes, 0);
  state.ground.width = state.ground.width; // assigning even the same value clears the context
  layout('fonts');
  assert.equal(strokes, 1);
  lost = true;
  layout('resize');
  lost = false;
  assert.equal(strokes, 2);
  state.devicePixelRatio = 1;
  layout('resize');
  assert.equal(state.net.width, 1440);
  assert.equal(strokes, 3);
  state.net.clientHeight = 840;
  layout('resize');
  assert.equal(state.ground.height, 840);
  assert.equal(strokes, 4);
  clears = 0;
  clearNet();
  assert.equal(clears, 1);
  layout('fonts');
  assert.equal(clears, 1, 'a cleared bitmap is valid at the same size');
  layout('recover');
  assert.equal(clears, 2, 'recovery still rebuilds a same-size bitmap');
  assert.equal(strokes, 4, 'a reset must not replay retired ink');
});

test('translated masks keep their pixels but own fresh fades and invalidate on shape or context changes', () => {
  const source = section('dot-transitions.js', '  let zones =', '  // Decoration must');
  let fills = 0, discs = 0;
  const document = {
    createElement() {
      const ctx = {
        setTransform() {}, clearRect() {}, scale() {}, beginPath() {}, roundRect() {},
        fill() { fills++; }, fillRect() { discs++; },
        createRadialGradient: () => ({ addColorStop() {} }),
      };
      return { getContext: () => ctx, addEventListener(event, fn) { this[event] = fn; } };
    },
    createRange() {
      return { selectNodeContents(el) { this.el = el; }, getClientRects() { return [this.el.box]; } };
    },
  };
  const env = { document, dpr: 1 };
  const { zone, disc, fading } = runInNewContext(source + '({ zone, disc, fading: () => zones })', env);
  const glyph = (left, width, num = false) => ({
    box: { left, right: left + width, width, top: 0, bottom: 20, height: 20 },
    classList: { contains: () => num },
  });
  const mask = (x, offset = 0, trim = false) => zone([glyph(x, 100), glyph(x + 5 + offset, 40, trim)], 3);
  const previous = mask(0);
  previous.a = 0.6;
  previous.to = 0;
  fading().push(previous);
  const moved = mask(54);
  assert.equal(moved.cv, previous.cv);
  assert.deepEqual([moved.x - previous.x, moved.a, moved.to, fading().length, fills], [54, 0, 1, 0, 1]);
  // Outer dimensions are unchanged, but the lettering moved inside the mask.
  mask(54, 2);
  mask(54, 2, true);
  assert.equal(fills, 3);
  moved.cv.contextlost();
  mask(54, 2, true);
  assert.equal(fills, 4);
  const crown = disc(12, 14, 8, 3);
  assert.equal(disc(50, 20, 8, 3).cv, crown.cv);
  assert.equal(discs, 1);
  env.dpr = 2;
  fading().push(moved);
  assert.notEqual(mask(54, 2, true).cv, moved.cv);
  assert.notEqual(disc(50, 20, 8, 3).cv, crown.cv);
  assert.deepEqual([fills, discs, fading().length, moved.cv.width, crown.cv.width], [5, 2, 0, 0, 0]);
});

test('canvas ink keeps three-decimal colours including both sides of rounding ties', () => {
  const { ink, rows } = canvasInk();
  for (const rgb of [...rows.keys(), '1,2,3']) {
    for (let i = 0; i < 1000; i++) {
      for (const delta of [0, -Number.EPSILON, Number.EPSILON]) {
        const alpha = (i + .5) / 1000 + delta;
        assert.equal(ink(rgb, alpha), `rgba(${rgb},${alpha.toFixed(3)})`);
      }
    }
    for (const alpha of [-1, 0, .5, 1, 6]) assert.equal(ink(rgb, alpha), `rgba(${rgb},${alpha.toFixed(3)})`);
  }
  assert.equal(rows.size, 3);
  for (const row of rows.values()) assert.equal(row.length, 1001);
});

test('only completed stationary threads share paths and each stroke keeps its own glow', () => {
  const source = section('dot-transitions.js', '  const drawThreads =', '  const drawNodes =');
  function draw(Path2D) {
    const strokes = [];
    const g = {
      beginPath() { this.points = []; },
      moveTo(x, y) { this.points.push([x, y]); },
      lineTo(x, y) { this.points.push([x, y]); },
      stroke(path) { strokes.push([this.strokeStyle, this.lineWidth, (path || this).points]); },
    };
    const thread = keep => ({
      pts: [[0, 0], [1, 2], [4, 5]], glow: 1, alpha: 0.5, width: 2, grown: 7, total: 7, done: true, keep,
    });
    const fixed = thread(false), tuft = thread(true);
    const render = runInNewContext(source + 'drawThreads',
      { Path2D, g, hyphae: [fixed, tuft], THREAD: '1,2,3', window: { deckCanvasInk: canvasInk().ink } });
    render(false);
    render(true);
    fixed.glow = 0.25;
    tuft.pts[2][1] += 10;
    render(false);
    render(true);
    return strokes;
  }
  let paths = 0;
  const fast = draw(class {
    constructor() { paths++; this.points = []; }
    moveTo(x, y) { this.points.push([x, y]); }
    lineTo(x, y) { this.points.push([x, y]); }
  });
  assert.equal(paths, 1);
  assert.deepEqual(fast, draw(undefined));
  assert.equal(fast.length, 4);
  assert.notEqual(fast[0][0], fast[2][0]);
  assert.deepEqual(fast[3][2].at(-1), [4, 15]);
});

test('resize keeps the dot and tuft on the layout anchor after the copy drift is cleared', () => {
  const positions = section('dot-transitions.js', '  const columnOf =', '  const geometry =') +
    section('dot-transitions.js', '  const baseAnchor =', '  const refollow =');
  const resizeSource = section('dot-transitions.js', '  const resize = (context, claim)', '  // First navigation starts');
  const lead = { style: {}, querySelector: () => label };
  const slide = { matches: () => false, querySelector: key => key.endsWith(':first-child') ? lead : null };
  const label = { getBoundingClientRect: () => ({ left: 30 + dx, top: 10 + dy, width: 40, height: 20 }) };
  const split = { style: { transform: 'translate(0.7px, -0.5px)' } };
  const raised = { matches: () => true, querySelector: key =>
    key.endsWith(':first-child') ? lead : key === ':scope > .split' ? split : null };
  const empty = { matches: () => false, querySelector: () => null };
  const tuft = { keep: true, pts: [[103, 37]] };
  let dx, dy, endpoint, settlements = 0;
  const state = {
    slides: [slide, raised, empty], anchor: { x: 103, y: 37 }, hyphae: [tuft], turning: false, opening: null,
    document: { createRange: () => ({ selectNodeContents() {}, getClientRects: () =>
      [{ left: 100 + dx, right: 130 + dx, top: 50 + dy, width: 30 }] }) },
    getComputedStyle: () => ({ textAlign: 'left' }), textTweens: new Set(), overlays: new Map(),
    endOpening() {}, window: { deckArrived() {} }, keepGround() { state.hyphae = []; },
    size(from, to, claim) { assert.equal(claim.reason, 'resize'); return false; },
    active: () => true, wake() {}, place(at) { endpoint = at; },
    settle() { settlements++; }, nameRest() {}, safeZone() {}, chromeEls() {}, chromeKey: {},
    lastSlide: () => raised, crown() {}, draw() {}, finishNetwork() {},
  };
  const layout = runInNewContext(positions + resizeSource + 'resize', state);
  const resize = context => layout(context, { reason: 'resize' });
  for (const [css, x, y] of [['translate(1.2px, -0.8px)', 1.2, -.8], ['translate(-1px)', -1, 0]]) {
    lead.style.transform = css;
    dx = x; dy = y;
    resize({ to: 0 });
    lead.style.transform = ''; // terminal copy reconciliation, with no new resize event
    assert.deepEqual([endpoint.x, endpoint.y], [103, 37]);
    assert.deepEqual(tuft.pts, [[103, 37]]);
  }
  dx = dy = 0;
  state.turning = true;
  resize({ to: 0 });
  assert.equal(settlements, 1, 'a resize during flight still settles the incoming visit');
  assert.deepEqual([state.anchor.x, state.anchor.y], [103, 37]);
  state.turning = false;
  dx = .7; dy = -.5;
  resize({ to: 1 });
  assert.deepEqual([endpoint.x, endpoint.y], [50, 20], 'the raise centres its dot on the closing label');
  resize({ to: 2 });
  assert.equal(state.anchor, null, 'a missing copy column has no anchor');
});

test('idle dot follows reflow, scroll and new fonts without measuring every animation frame', () => {
  const positions = section('dot-transitions.js', '  const copyOffset =', '  const geometry =');
  const observers = section('dot-transitions.js', '  let checkAnchor =', '  // Text shows only');
  const drift = section('dot-transitions.js', '  let drift =', "  window.addEventListener('deck-overview'");
  const html = {}, label = {}, watched = new Set(), listeners = {};
  const addEventListener = (name, fn) => { listeners[name] = fn; };
  const slide = { addEventListener, querySelector: () => label, contains: target => target === label };
  let resize, reads = 0;
  class ResizeObserver {
    constructor(fn) { resize = fn; }
    observe(target) { watched.add(target); }
  }
  const state = {
    html, slides: [slide], current: slide, active: () => true, turning: false, still: false,
    anchor: { x: 0, y: 0 }, anchorOf: () => ({ x: ++reads, y: 0 }), columnOf: () => null,
    place() {}, draw() {}, textOf: () => [], hyphae: [], opening: null,
    ResizeObserver, window: { ResizeObserver }, MutationObserver: class { observe() {} },
    document: { fonts: { addEventListener }, getElementById: () => null },
    devicePixelRatio: 1, requestAnimationFrame: () => 1,
  };
  const idle = runInNewContext(positions + observers + drift + 'idle', state);
  assert.ok(watched.has(label));
  for (let i = 1; i <= 120; i++) idle(i * 16);
  resize([{ target: {} }]);
  assert.equal(reads, 0);
  resize([{ target: label }]); listeners.scroll(); listeners.loadingdone();
  assert.equal(state.anchor.x, 3);
  state.turning = true;
  resize([{ target: html }]);
  assert.equal(reads, 3);
});

// Use the controller's real restore / network layout / resize ordering.
// The scene hooks must finish synchronously before publishing settlement.
function transaction(reason, ctx, scene, calls) {
  const source = section('index.html', '  window.deckTransaction =', '  const recoverExpiredTurn =');
  const attributes = new Map(), slide = {
    setAttribute: (name, value) => attributes.set(name, value),
    removeAttribute: name => attributes.delete(name),
  };
  Object.assign(ctx, { isCurrent: () => true, close: () => [], recoverText() {} });
  const run = runInNewContext(source + 'window.deckTransaction', {
    window: {}, turn: { context: ctx }, slides: { [ctx.to]: slide }, clearTimeout,
    endpointGeneration: 0, layoutGeneration: 0, transactionDepth: 0, lastFailure: null,
    retirePresentation() {}, scenePair: () => [scene], resizeSubscribers: [], settleSubscribers: [],
    networkScene: { resize() { calls.push('network'); }, finish() {} },
    dispatchEvent() {}, CustomEvent: class {}, setPace() {},
  });
  const success = run(reason, ctx);
  assert.equal(attributes.has('data-settled'), success && reason !== 'fonts');
  assert.equal(attributes.has('data-deck-failed'), !success);
  return success;
}

test('one synchronous field reconstruction after the copy moves, with fallback for a wider counter', () => {
  const source = section('flowers.js', '  const restore =', '  window.deckRegisterScene(');
  const calls = [], element = { classList: { contains: () => true, add() {}, remove() {} }, style: {} };
  const ctx = { to: 7 }, state = {
    slide: element, root: element, html: element, coreLabel: element, pool: [],
    countBox: { w: 200, h: 46 }, count: { style: {}, offsetWidth: 200, offsetHeight: 46 },
    ta: 120, off: 2, from: null, back7: null, END: 2.2, gen: 0, waiting: null,
    counted: 'before', end7() {}, stop() {}, claimSurface() {},
    layout() { calls.push('layout'); return true; }, draw() { calls.push('draw'); },
    labels() { state.counted = 'after'; }, finishEntry() { calls.push('finish'); }, start() { calls.push('start'); },
  };
  const scene = runInNewContext(source + '({ restore, resize })', state);
  assert.ok(transaction('resize', ctx, scene, calls));
  assert.deepEqual(calls.splice(0), ['network', 'layout', 'draw', 'start', 'finish']);
  assert.equal(state.ta - state.off, 118);
  Object.assign(state, { ta: 0, from: {}, counted: 'previous' });
  state.count.offsetWidth = 201;
  assert.ok(transaction('recover', ctx, scene, calls));
  assert.deepEqual(calls.splice(0), ['network', 'layout', 'draw', 'layout', 'draw', 'start', 'finish']);
  assert.equal(state.ta, state.END + .2);
  assert.equal(state.off, 0);
  assert.ok(scene.restore(ctx));
  assert.deepEqual(calls, ['layout', 'draw', 'finish', 'start']);
});

test('an interrupted stack flight paints once, and a fonts-only layout never completes it', () => {
  const source = section('pays.js', '  const sceneRestore =', '  window.deckRegisterScene');
  for (const failed of [false, true]) {
    const calls = [], ctx = { to: 6 }, el = { classList: { add() {}, remove() {} }, style: {} };
    const state = {
      slide: el, canvas: el, root: el, document: { documentElement: el },
      labels: { local: el, hosted: el, core: el }, entryCtx: ctx, lens: {}, fly: {},
      window: { deckCancelLater() {}, deckStackFlight: { ready() { calls.push('ready'); } } },
      ta: 0, END: 3.2, timers: [], endUnfly() {}, releaseFlightText() {}, motionOff: () => false,
      layout() { calls.push('layout'); return !failed; }, draw() { calls.push('draw'); },
      entryFinish() { calls.push('finish'); }, start() { calls.push('start'); },
    };
    const scene = runInNewContext(source + '({ restore: sceneRestore, resize: sceneResize })', state);
    if (!failed) {
      assert.ok(transaction('fonts', ctx, scene, calls));
      assert.deepEqual(calls.splice(0), ['network', 'layout', 'draw']);
      assert.ok(state.fly);
    }
    assert.equal(transaction('recover', ctx, scene, calls), !failed);
    assert.equal(state.fly, null);
    assert.deepEqual(calls, ['ready', 'network', 'layout', ...(failed ? [] : ['draw', 'finish', 'start'])]);
  }
});

test('overview resumes the early stack transfer but never an abandoned or still-waiting visit', () => {
  const source = section('pays.js', '  let pausedEntry =', '  const reset =') +
    section('pays.js', '  const syncMotion =', "  window.addEventListener('deck-overview'");
  const frames = new Set();
  let open = false, current = true;
  const state = {
    document: { getElementById: () => ({ classList: { contains: () => open } }) },
    slide: { classList: { contains: () => true } },
    entryCtx: { isCurrent: () => current }, window: { deckNow: () => 1 },
    ta: -.8, running: false, raf: 0, last: 0, motionOff: () => false, endUnfly() {},
    requestAnimationFrame(fn) { frames.add(fn); return fn; }, cancelAnimationFrame(fn) { frames.delete(fn); },
  };
  const scene = runInNewContext(source + '({ start, stop, syncMotion })', state);
  const toggle = () => { open = !open; scene.syncMotion(); };
  toggle(); toggle();
  assert.equal(frames.size, 0, 'waiting for the stack');
  scene.start();
  toggle();
  assert.equal(frames.size, 0);
  toggle();
  assert.equal(frames.size, 1, 'a paused negative-time transfer resumes');
  scene.stop();
  toggle();
  scene.start();
  assert.equal(frames.size, 0);
  toggle();
  assert.equal(frames.size, 1, 'the stack can finish gathering behind the overview');
  toggle(); current = false; toggle();
  assert.equal(frames.size, 0, 'no late frame after another turn');
});

test('the first resize and direct paints already connect the wheel to its cards, including with motion off', () => {
  const source = section('flywheel.js', '  const settleCur =', '  // Test the ring') +
    section('flywheel.js', '  const frame =', '  // ---- Scene lifecycle') +
    section('flywheel.js', '  const begin = (ctx, target', '  const flHost =') +
    section('flywheel.js', '  const resize =', '  window.deckRegisterScene(');
  for (const to of [8, 9, 10]) {
    const calls = [], ctx = { to };
    const state = {
      activeStage: 0, cancelHandoffFrame: null, ta: 0, T: { chips: 1 }, chips: [], lastM: -1,
      textClear: null, window: {}, motionOff: () => true, layout() { calls.push('layout'); return true; },
      stop() {}, start() {}, releaseText() {}, finishOperation() {}, setVisible() {},
      k: 1, tall: true, clamp: v => v, stages: [{ k: .31 }, { k: .42 }, { k: .57 }],
      place() { calls.push(['place', state.k]); }, draw() { calls.push(['draw', state.k]); },
    };
    const scene = runInNewContext(source + '({ restore, resize, begin })', state);
    assert.ok(transaction('resize', ctx, scene, calls));
    const scale = state.stages[to - 8].k;
    assert.deepEqual(calls.splice(0), ['network', 'layout', ['place', scale], ['draw', scale]]);
    scene.begin(ctx, to - 8);
    assert.deepEqual(calls, ['layout', ['place', scale], ['draw', scale]]);
  }
});

test('moving wheel spokes and icon outlines use the card positions of the same frame', () => {
  const source = section('flywheel.js', '  const frame =', '  // ---- Scene lifecycle');
  let cardX = 120, outlineX;
  const state = {
    window: {}, morph: {}, textClear: null, lastM: -1,
    settleCur() { state.cur = { x: 120 + 160 * state.m }; },
    place() { cardX = state.cur.x; },
    draw() { outlineX = cardX; },
  };
  const frame = runInNewContext(source + 'frame', state);
  // Include skipped frames and reversals across both adjacent pairs.
  for (const m of [0, .54, .96, 1, 1.14, 1.82, 2, 1.39, 1, .63, 0]) {
    state.m = m;
    frame();
    assert.equal(outlineX, state.cur.x);
    assert.equal(outlineX, cardX);
  }
});

test('re-enabling motion after landing the wheel cannot replay an interrupted morph', () => {
  const source = section('flywheel.js', '  const clamp =', '  const THREAD =') +
    section('flywheel.js', '  const advance =', '  const settleCur =') +
    section('flywheel.js', '  const frame =', '  // ---- Scene lifecycle') +
    section('flywheel.js', '  const begin = (ctx, target', '  const flHost =') +
    section('flywheel.js', '  const syncMotion =', "  document.addEventListener('visibilitychange', syncMotion)");
  for (const [from, to] of [[0, 1], [1, 2], [2, 1], [1, 0]]) {
    let off = false, releases = 0, running = true;
    const state = {
      activeStage: to, begun: true, m: from, lastM: -1, ta: 35, T: { chips: 2.3, motes: 2 },
      morph: { from, to, t0: 35, dur: to === 2 ? 2.1 : 1.6 }, entryCtx: { isCurrent: () => true },
      textClear: { target: to, release() { releases++; } }, copyBlocked: () => state.m !== to,
      chips: [], grT: [], motes: [], relay: null, relayOrder: [], spin: 0, boost: 0,
      flashes: { role: [], art: [], grp: [], plug: [] }, Scope: null,
      window: {}, document: { getElementById: () => null }, countPending: false, unhanding: null,
      motionOff: () => off, stop() { running = false; }, start() { running = true; },
      layout: () => true, settleCur() {}, draw() {}, place() {}, finishOperation() {},
    };
    const scene = runInNewContext(source + '({ advance, frame, syncMotion })', state);
    scene.advance(.05, .2);
    scene.frame();
    assert.equal(state.textClear.blocked, true);
    off = true;
    scene.syncMotion();
    assert.equal(running, false);
    assert.equal(releases, 1);
    assert.equal(state.m, to);
    off = false;
    scene.syncMotion();
    assert.equal(running, true);
    scene.advance(.016, .016);
    assert.equal(state.m, to, 'the old start time must not pull the wheel back');
    assert.equal(state.morph, null);
  }
});

test('an interrupted Core entry delegates to the same transaction layout only once', () => {
  const calls = [], ctx = { to: 3 };
  const source = section('core.js', '  const sceneRestore =', '  window.deckRegisterScene');
  const scene = runInNewContext(source + '({ restore: sceneRestore, resize: sceneResize })', {
    unbuilding: null, ta: 0, T: { end: 3.4 }, canvas: { style: {} },
    sceneResize() { calls.push('resize'); return true; },
  });
  assert.ok(transaction('recover', ctx, scene, calls));
  assert.deepEqual(calls.splice(0), ['network', 'resize']);
  assert.ok(scene.restore(ctx));
  assert.deepEqual(calls, ['resize']);
});

test('the network caps late arrivals and released tufts without replacing settled history', () => {
  const source = section('dot-transitions.js', '  const THREAD =', '  // The canvas')
    + section('dot-transitions.js', '  let baked =', '  const bakeLine')
    + section('dot-transitions.js', '  const GX =', '  // How much the settled')
    + section('dot-transitions.js', '  const lengths =', '  let markParts =')
    + section('dot-transitions.js', '  const moving =', '  const tick =');
  for (const instant of [false, true]) {
    let seed = 15, lines = 0, dots = 0;
    const net = runInNewContext(source + `({
      hypha, bloom, release, ripen, step, moving, baked, cover, junctions,
      get threads() { return hyphae; }, get nodes() { return nodes; },
    })`, {
      vw: 960, vh: 600, zones: [], wake() {},
      bakeLine() { lines++; }, bakeDot() { dots++; },
      rnd: () => (seed = seed * 16807 % 2147483647) / 2147483647,
      clamp: v => Math.min(1, Math.max(0, v)),
    });
    for (let i = 0; i < 5999; i++) net.hypha([[i % 960, 12], [i % 960, 18]]);
    net.ripen();
    assert.equal(net.baked.length, 5999);
    // Two branches and their two nodes are already in flight with one slot left.
    const stem = net.hypha([[20, 60], [60, 60]], {
      speed: 5, depth: 1, branches: [1, 2].map(at => ({ at, side: 1, length: 14 })),
    });
    net.step(0.5);
    assert.equal(net.nodes.length, 2);
    if (instant) {
      net.ripen();
      assert.equal(net.baked.at(-1).pts, stem.pts);
    } else {
      net.step(2.6); // Both nodes reach baking age before the stem finishes growing.
      assert.equal(dots, 1);
      assert.equal(net.nodes.length, 1);
      assert.equal(net.nodes[0].rest, 0);
      net.step(6);
      net.step(5);
    }
    assert.equal(net.baked.length, 6000);
    assert.equal(net.nodes.length, 0);
    assert.equal(net.threads.length, 0);
    const history = net.baked.slice(), cover = net.cover.slice(), junctions = net.junctions.slice();
    for (let i = 0; i < 100; i++) {
      net.bloom({ x: 20, y: 60 });
      net.ripen();
      assert.ok(net.threads.length >= 5 && net.threads.length <= 7);
      assert.ok(net.threads.every(h => h.keep && h.glow >= 0.6));
      net.release();
      if (instant) net.ripen();
      else {
        net.step(0.1);
        net.step(0.1);
        assert.ok(net.threads.length && net.threads.every(h => h.glow > 0 && h.glow < 0.6));
        net.step(5);
      }
      assert.equal(net.threads.length, 0);
      assert.ok(!net.moving());
    }
    assert.equal(lines + dots, 6000);
    assert.equal(net.baked.length, history.length);
    assert.ok(history.every((item, i) => item === net.baked[i]));
    assert.equal(net.cover.length, 160);
    assert.deepEqual(net.cover, cover);
    assert.equal(net.junctions.length, 1600);
    assert.deepEqual(net.junctions, junctions);
  }
});

function transferScene(file, inspect) {
  const calls = [], view = { left: 3.25, top: 5.5, width: 390, height: 844, on: true };
  const ctx = { isCurrent: () => true, isTransitionCurrent: () => true, defer() {}, present() {}, holdText() {}, copyRects: () => [] };
  const el = () => ({
    style: {}, classList: { add() {}, remove() {}, contains: name => name === 'on' && view.on },
    setAttribute() {}, appendChild() {}, addEventListener() {}, getContext: () => null,
    get offsetHeight() { calls.push('height'); return 28; }, offsetWidth: 140, offsetTop: 62,
    getBoundingClientRect() { calls.push('text'); return { top: view.top + view.height / 2, left: 20, right: 272, bottom: 180 }; },
    querySelector: el,
  });
  const canvas = el(), slide = el();
  for (const prop of ['width', 'height']) {
    let v = 1;
    Object.defineProperty(canvas, prop, { get: () => v, set(x) { calls.push(prop + '=' + x); v = x; } });
  }
  const root = { classList: el().classList, appendChild() {}, addEventListener() {}, closest: () => slide, querySelector: () => canvas,
    getBoundingClientRect() { calls.push('root'); return { ...view }; } };
  const window = {
    AstridMink: { LENS: { x: 2, y: 4 }, POSES: { profile: ['.'] } },
    AstridPays: { hide() {}, holdCore() {} }, deckNow: () => 1,
    deckStackFlight: { source: () => ({ left: 101, top: 203, width: 46, c: 2 }), ready() {} },
    deckLater() {}, deckCancelLater() {}, deckRegisterScene() {}, deckOnResize() {}, addEventListener() {},
  };
  const source = section(file, '(() => {', '\n})();');
  const scene = runInNewContext(source + 'return { reset, ' + inspect + ' }; })()', {
    window, matchMedia: () => ({ matches: false }), devicePixelRatio: 2, getComputedStyle: () => ({}),
    requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    document: { documentElement: el(), createElement: el, querySelector: () => root, getElementById() {}, addEventListener() {} },
  });
  return { scene, ctx, view, calls, canvas, window };
}

test('Pays measures once per flight phase and refits after a rotation or a retired surface', () => {
  const { scene, ctx, view, calls, canvas, window } = transferScene('pays.js',
    'sceneEnter, flightGeometry, flightCrossesCopy, flyIn, get flight() { return fly; }');
  const path = scene.flightGeometry();
  scene.flightCrossesCopy(ctx, path, 0, 1);
  assert.deepEqual(calls.splice(0), ['root', 'text', 'height', 'height', 'width=780', 'height=1688']);
  assert.deepEqual([path.x, path.y], [97.75, 197.5]);
  Object.assign(view, { width: 844, height: 390, left: 8.5, top: 10.25 });
  assert.ok(scene.flyIn(ctx));
  assert.deepEqual([scene.flight.x, scene.flight.y], [92.5, 192.75]);
  assert.equal(calls.filter(s => s === 'root').length, 1);
  assert.deepEqual(calls.slice(-2), ['width=1688', 'height=780']);
  calls.length = 0;
  scene.flightCrossesCopy(ctx, scene.flight, 0, 1);
  assert.deepEqual(calls, ['root'], 'a live flight follows viewport movement');
  view.on = false;
  calls.length = 0;
  scene.reset(); scene.reset();
  assert.deepEqual(calls.splice(0), ['width=1', 'height=1']);
  view.on = true;
  Object.assign(ctx, { back: true, rest: true, from: 7, to: 6 });
  const snapshot = window.AstridPays.snapshot({ rest: true });
  window.AstridPays.holdCore(true, ctx);
  scene.sceneEnter(ctx);
  assert.equal(calls.filter(s => s === 'root').length, 1);
  assert.deepEqual([canvas.width, canvas.height], [1688, 780]);
  assert.deepEqual(window.AstridPays.snapshot(), snapshot);
  view.width = 812;
  calls.length = 0;
  scene.sceneEnter({ ...ctx });
  assert.equal(calls.filter(s => s === 'root').length, 1, 'a replacement cannot inherit the prior claim');
  assert.deepEqual(calls.filter(s => s.includes('=')), ['width=1624']);
});

test('Flowers uses the measured origin for both directions and keeps live reads for older controllers', () => {
  const { scene, ctx, view, calls } = transferScene('flowers.js', 'handoff, unhand7, get source() { return from.core; }');
  const snap = { core: { x: 125, y: 483, w: 60, h: 115 } };
  scene.handoff(snap, ctx);
  assert.equal(calls.filter(s => s === 'root').length, 1);
  assert.deepEqual([scene.source.x, scene.source.y], [121.75, 477.5]);
  ctx.geometry = { flowers: { left: 18.5, top: 22.25 } };
  calls.length = 0;
  assert.ok(scene.unhand7(ctx, snap));
  assert.deepEqual([scene.source.x, scene.source.y], [106.5, 460.75]);
  assert.deepEqual(calls, []);
  delete ctx.geometry;
  view.left = 16;
  assert.ok(scene.unhand7(ctx, snap));
  assert.equal(scene.source.x, 109);
  view.on = false;
  calls.length = 0;
  scene.reset(); scene.reset();
  assert.deepEqual(calls, ['width=1', 'height=1']);
});

test('film projections write an optional point without retaining it or rereading the layout box', () => {
  const source = section('collage.js', '  const apply =', '  // The whole ring') +
    section('collage.js', '  root.faces = () =>', '// ---- The front film plays');
  let reads = 0;
  const rect = { width: 184, get left() { reads++; return 11; }, get top() { reads++; return 17; } };
  const root = { offsetWidth: 200, getBoundingClientRect: () => rect };
  const m = [.73, .045, 0, -.00012, 0, .8, 0, 0, 0, 0, 1, 0, 26, 42, 0, 1.28];
  runInNewContext(source, {
    root, stale: false, posed: [{ t: { offsetWidth: 193, offsetHeight: 171 }, a: .15, m }],
    arrival: false, CARD: 1, through: (x, y) => x + y,
  });
  const [pose] = root.faces(), scratch = [0, 0];
  const corner = pose.at(0, 0);
  for (let i = 0; i <= 20; i++) {
    const u = i / 20, v = 1 - u, a = u * 193, b = v * 171, d = -.00012 * a + 1.28;
    const point = pose.at(u, v, scratch);
    assert.equal(point, scratch);
    assert.deepEqual(point, [11 + (.73 * a + 26) / d * .92, 17 + (.045 * a + .8 * b + 42) / d * .92]);
    assert.equal(pose.through(...point), (point[0] - 11) / .92 + (point[1] - 17) / .92);
  }
  assert.deepEqual([...corner], [...pose.at(0, 0)]);
  assert.notEqual(corner, pose.at(0, 0));
  assert.equal(reads, 2);
});

test('returning film particles keep their slots, timing and visibility through a skipped frame', () => {
  const frame = section('scatter-field.js', '  const frame = (now, visitCtx', '      const globe = collage.inert;');
  const paint = frame.slice(frame.indexOf('    if (motes.length) {'), frame.lastIndexOf('    if (rewind) {'));
  const source = section('scatter-field.js', '  const smooth = (k) =>', '  const rewindSpeed =') +
    '((motes, grid, base) => {' +
    section('scatter-field.js', '    // Match each globe point to its bearing', '    shift.k = k0;') +
    'return { A, landed, frame(t) { const rewind = { t, A };' + paint + 'return motes; } }; })';
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  let exps = 0, projections = 0;
  const math = Object.create(Math);
  math.exp = v => { exps++; return Math.exp(v); };
  const pixels = [];
  const draw = runInNewContext(source, {
    Math: math, root: { filamentSuppressMotes: true }, clamp, NEAR: .32, grain: 1, INK_STEPS: 6, w: 230, h: 128,
    place(m) { projections++; return { x: 43, y: 58, a: 1, p: 1 / m.z }; },
    ctx: { fillRect(x, y, w, h) { pixels.push([x, y, w, h, this.fillStyle, this.globalAlpha]); } },
  });
  const particles = () => Array.from({ length: 48 }, (_, i) => ({
    sx0: 3 + i, sy0: 44, cw: 6, ch: 5, z: 2 + i / 10, delay: .08 + .03 * (i % 12),
    inks: Array.from({ length: 7 }, (_, j) => i * 7 + j),
  }));
  const grid = [{ x: 20, y: 38 }, { x: 142, y: 71 }], base = { left: 3, top: 7 };
  const records = particles(), reverse = draw(records, grid, base);
  const maxDelay = .08 + .03 * 11;
  assert.equal(reverse.A, maxDelay + .9);
  assert.equal(reverse.landed, reverse.A - .08);
  assert.equal(records[0].grid, records[2].grid);
  const distance = t => .36 * (t + (3.5 / 2.2) * (1 - Math.exp(-2.2 * t)));
  for (const t of [0, .22, .71, 2.83]) {
    pixels.length = exps = 0;
    assert.equal(reverse.frame(t), records);
    assert.ok(exps <= 1, 'only the shared travel distance changes');
    assert.equal(projections, 0);
    assert.equal(records.length, 48);
    assert.equal(pixels.length, t ? 48 : 0);
    for (const [i, m] of records.entries()) {
      const remaining = reverse.A - t;
      const expected = 2 + i / 10 - (remaining > m.delay ? distance(remaining) - distance(m.delay) : 0);
      assert.equal(m.z, expected);
      if (t > reverse.A) assert.deepEqual(pixels[i], [i, 41.5, 6, 5, i * 7, 1]);
    }
  }
  const fallback = particles();
  const free = draw(fallback, [], base);
  pixels.length = 0;
  assert.equal(free.frame(.42), fallback);
  assert.equal(projections, 48);
  assert.ok(pixels.length);
});

test('a planned thread reuses its distances and locates tied vertices in the original order', () => {
  const script = section('dot-transitions.js', '  const lengths =', '  // A node blooms:');
  let distances = 0, headings = 0;
  const math = Object.create(Math);
  math.hypot = (x, y) => { distances++; return Math.hypot(x, y); };
  math.atan2 = (y, x) => { headings++; return Math.atan2(y, x); };
  const { hypha, lengths, pointAt } = runInNewContext(script + '({hypha, lengths, pointAt})', {
    Math: math, baked: [], CAP: 6000, hyphae: [], wake() {},
    clamp: x => Math.min(1, Math.max(0, x)),
  });
  const pts = [[0, 0], [3, 4], [3, 4], [3, 6], [3, 6]];
  const len = lengths(pts);
  const planned = hypha(pts, { rest: 0 }, len);
  assert.equal(distances, 4);
  assert.equal(planned.len, len);
  assert.equal(planned.total, 7);
  const plain = hypha(pts, { rest: 0 });
  assert.equal(distances, 8);
  assert.deepEqual(planned.len, plain.len);
  for (const [d, x, y, i] of [[-1, 0, 0, 1], [0, 0, 0, 1], [5, 3, 4, 1], [6, 3, 5, 3], [7, 3, 6, 3], [8, 3, 6, 4]]) {
    const p = pointAt(planned, d, false);
    assert.deepEqual([p.x, p.y, p.i], [x, y, i]);
  }
  assert.equal(headings, 0);
  assert.equal(pointAt(planned, 5).ang, Math.atan2(4, 3));
  assert.equal(pointAt(planned, 6).ang, Math.PI / 2);
});
