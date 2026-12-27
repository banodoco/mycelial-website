import assert from 'node:assert/strict';
import test from 'node:test';
import { createMyceliumPainter } from '../ownership/mycelium-painter.js';
import { initMycelium } from '../ownership/mycelium.js';

// Give the actual painter a clock which exhausts the budget at each check.
// The timer and scheduler queues remain separate from the animation clock.
function fixture(t, withScheduler) {
  let time = 0, id = 0, seed = 762079;
  const frames = new Map(), timers = new Map(), yielded = [];
  const queue = map => fn => { map.set(++id, fn); return id; };
  const globals = {
    requestAnimationFrame: queue(frames), cancelAnimationFrame: key => frames.delete(key),
    setTimeout: queue(timers), clearTimeout: key => timers.delete(key),
    scheduler: withScheduler ? { yield: () => new Promise(resolve => yielded.push(resolve)) } : undefined,
  };
  for (const [name, value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => {
      if (old) Object.defineProperty(globalThis, name, old);
      else delete globalThis[name];
    });
  }
  const random = Math.random;
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  t.after(() => { Math.random = random; });
  t.mock.method(performance, 'now', () => (time += 6));
  const stats = { strokes: 0, nodes: 0, ready: 0 };
  const canvas = () => ({ getContext: () => ({
    setTransform() {}, beginPath() {}, moveTo() {}, lineTo() {}, clearRect() {}, arc() {},
    fill() { stats.nodes++; }, stroke() { stats.strokes++; },
  }) });
  const net = canvas(), nodes = canvas();
  const painter = createMyceliumPainter(net, nodes, () => stats.ready++);
  function run(map) {
    const [key, fn] = map.entries().next().value;
    map.delete(key);
    fn(time);
  }
  async function flush() {
    for (let n = 0; timers.size || yielded.length; n++) {
      assert.ok(n < 2000, 'work converges');
      if (yielded.length) { yielded.shift()(); await Promise.resolve(); }
      else run(timers);
    }
  }
  function frame(dt) { time += dt; run(frames); }
  return { painter, stats, net, nodes, frames, timers, yielded, frame, flush };
}

const view = { w: 390, h: 844, dpr: 1.5, hidden: false, reduced: false };

test('a reduced-motion still yields, resumes exactly once, and never starts a pulse', async t => {
  const { painter, stats, net, nodes, frames, yielded, flush } = fixture(t, true);
  painter.resize({ ...view, reduced: true });
  assert.equal(yielded.length, 1);
  assert.equal(net.width, 585);
  assert.equal(nodes.height, 1266);
  painter.visibility(true);
  await flush();
  assert.deepEqual(stats, { strokes: 0, nodes: 0, ready: 0 });
  painter.visibility(false);
  await flush();
  // Pinned from the original recursive generator with this viewport and seed.
  assert.deepEqual(stats, { strokes: 57389, nodes: 0, ready: 1 });
  painter.visibility(true);
  painter.visibility(false);
  assert.equal(frames.size + yielded.length, 0);
});

test('a stalled background worker hands off once and cannot reveal the replacement early', async t => {
  const { net, nodes, timers, flush } = fixture(t, false);
  const wrap = { style: {} };
  let worker, replacements = 0, terminated = 0;
  const transferred = canvas => ({
    transferControlToOffscreen() { return {}; },
    cloneNode() { return canvas; },
    replaceWith() { replacements++; },
  });
  const elements = { mycelium: wrap, 'myc-net': transferred(net), 'myc-nodes': transferred(nodes) };
  const globals = {
    Worker: class {
      constructor() { worker = this; }
      postMessage() {}
      terminate() { terminated++; }
    },
    document: { hidden: false, addEventListener() {}, getElementById: id => elements[id] },
    window: { innerWidth: 360, innerHeight: 640, matchMedia: () => ({ matches: true }), addEventListener() {} },
  };
  for (const [name, value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => {
      if (old) Object.defineProperty(globalThis, name, old);
      else delete globalThis[name];
    });
  }
  initMycelium();
  assert.equal(wrap.style.visibility, 'hidden');
  assert.equal(timers.size, 1);
  const [wake] = timers.values();
  wake();
  assert.equal(replacements, 2);
  worker.onmessage({ data: 'started' });
  worker.onmessage({ data: 2 });
  worker.onmessageerror();
  assert.equal(wrap.style.visibility, 'hidden');
  assert.equal(terminated, 1);
  await flush();
  assert.equal(net.width, 360);
  assert.equal(wrap.style.visibility, '');

  initMycelium();
  worker.onmessage({ data: 'started' });
  assert.equal(timers.size, 0, 'startup succeeds before a long animation');
  assert.equal(wrap.style.visibility, 'hidden');
  worker.onmessage({ data: 1 });
  assert.equal(wrap.style.visibility, '');
});

test('the article keeps its background through no-op resizes, but restores lost pixels and honors motion changes', async t => {
  const { flush, frame } = fixture(t, false);
  const handlers = {}, sent = [], wrap = { style: {} };
  let worker, stopped = 0;
  const transferred = {
    transferControlToOffscreen: () => ({}), cloneNode: () => ({ getContext: () => null }), replaceWith() {},
  };
  const listen = (key, fn) => { handlers[key] = fn; };
  const motion = { matches: false, addEventListener: listen };
  const globals = {
    Worker: class {
      constructor() { worker = this; }
      postMessage(data) { sent.push(data); }
      terminate() { stopped++; }
    },
    document: { hidden: false, addEventListener: listen, getElementById: id => id === 'mycelium' ? wrap : transferred },
    window: { innerWidth: 360, innerHeight: 640, scrollY: 700, matchMedia: () => motion, addEventListener: listen },
  };
  for (const [name, value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => {
      if (old) Object.defineProperty(globalThis, name, old);
      else delete globalThis[name];
    });
  }
  initMycelium();
  worker.onmessage({ data: 'started' });
  frame(16);
  assert.equal(wrap.style.transform, 'translate3d(0, -42px, 0)');
  handlers.resize();
  await flush();
  assert.equal(sent.length, 1, 'a resize with the same viewport must not regenerate the network');
  window.devicePixelRatio = 2;
  handlers.resize();
  await flush();
  assert.equal(sent[1].size.dpr, 2);
  motion.matches = true;
  handlers.change();
  assert.equal(sent[2].size.reduced, true);
  assert.equal(wrap.style.transform, '');
  worker.onmessage({ data: 'restored' });
  assert.equal(sent[3].size.generation, 4);
  worker.onmessage({ data: 3 });
  assert.equal(wrap.style.visibility, 'hidden');
  worker.onmessage({ data: 4 });
  assert.equal(wrap.style.visibility, '');

  // Both the worker and the replacement contexts fail asynchronously.
  const warning = t.mock.method(console, 'warn', () => {});
  worker.onerror({ preventDefault() {} });
  assert.equal(stopped, 1);
  assert.equal(warning.mock.callCount(), 1);
  document.hidden = true;
  handlers.visibilitychange();
  handlers.resize();
  await flush();
  assert.equal(sent.length, 4);
});

test('a resize invalidates pending yields even if a newer generation is already running', async t => {
  const { painter, stats, net, frames, yielded, flush } = fixture(t, true);
  painter.resize(view);
  painter.resize({ ...view, w: 480, reduced: true });
  assert.equal(yielded.length, 2);
  yielded.shift()();
  await Promise.resolve();
  assert.equal(yielded.length, 1, 'a stale callback cannot advance the new generator');
  await flush();
  assert.equal(net.width, 720);
  assert.equal(stats.ready, 1);
  assert.equal(frames.size, 0);
});

test('the timer fallback pauses on hide, catches up in bounded slices and keeps a single pulse loop', async t => {
  const { painter, stats, frames, timers, frame, flush } = fixture(t, false);
  painter.resize(view);
  assert.equal(timers.size, 1);
  await flush();
  frame(2500);
  assert.equal(stats.strokes, 256);
  assert.equal(timers.size, 1);
  painter.visibility(true);
  assert.equal(timers.size + frames.size, 0);
  painter.visibility(false);
  await flush();
  assert.ok(stats.strokes >= Math.floor(57389 * 2500 / 8000) && stats.strokes < 57389);
  frame(6000);
  await flush();
  assert.deepEqual(stats, { strokes: 57389, nodes: 0, ready: 1 });
  frame(16);
  assert.equal(stats.nodes, 24);
  painter.visibility(true);
  assert.equal(frames.size, 0);
  painter.visibility(false);
  painter.visibility(false);
  assert.equal(frames.size, 1);
  frame(16);
  assert.deepEqual(stats, { strokes: 57389, nodes: 48, ready: 1 });
});
