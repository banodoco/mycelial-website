#!/usr/bin/env node
/* ==================================================================== *
 * tools/test-prelude-adoption.mjs — THE ADOPTION ALWAYS SETTLES.
 *
 * SUBJECT  organism/hero-spores.js: createPreload()'s worker-path adoption
 *          (handOff's deferred carry, adopt(), preludeStrike(), stop(),
 *          workerFailed()) and createHeroSporeField()'s render hold.
 *
 * THE DEFECT THIS PINS (2026-11, "the mushroom never appears"). The scene
 * holds its composer until the worker's field is adopted. preludeStrike()
 * schedules stop() 3.05 s after the release, and stop() used to null the
 * worker's onmessage WITHOUT settling the waiting adopter. A snapshot that
 * arrived after that deadline — a slow, memory-pressed machine — was
 * dropped, the hold was never released, and the scene never drew again,
 * with nothing in the console. Reproduced in headless Chromium by delaying
 * the worker's 'adopt' message 3.5 s: renderer.info.render.frame stopped at
 * 54 for the rest of the page's life, context alive, intro complete.
 *
 * WHAT IS PROVED, by EXECUTING the shipped module against fakes (a fake
 * worker, fake timers, a recording ctx — nothing here is a re-statement of
 * the code):
 *   A  the normal path: an immediate snapshot begins the scene exactly once,
 *      on the worker's fade clock, and nothing is reported;
 *   B  a snapshot later than the teardown: the scene begins exactly once
 *      (the old code: zero times — the hold leaked), and the late snapshot,
 *      when it lands, begins nothing;
 *   C  a worker that never answers: the watchdog begins the scene within
 *      ADOPT_WAIT_MS of the request, before the teardown, and reports it;
 *   D  a worker error after the request: one begin; a later stop(): none;
 *   E  a page hidden past the bound and shown again settles at once;
 *   F  the scene side: begin releases the hold once; a second begin is
 *      inert; and a carry that never begins is released by the frame
 *      loop's ceiling HOLD_CEILING_MS after the growth's release, with a
 *      page error recorded;
 *   G  preludeAbandon() (journey/boot/handoff.js's recovery for a throw in
 *      releaseIntro) settles a waiting scene;
 *   H  journey/boot/handoff.js releaseIntro, sliced and executed: a throw in
 *      adopt() or preludeStrike() is reported, takes the fallback, and the
 *      growth still starts exactly once (the old latch cancelled it).
 * Run against the pre-fix hero-spores.js, B fails first (0 begins, not 1);
 * against the pre-fix handoff.js, H fails.
 * ==================================================================== */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHeroFieldGate } from '../journey/hero-field.js';

/* ---------- the world: fake clock, timers, DOM, worker ---------- */
let clock = 1000;
let timers = [];
let timerId = 0;
const errors = [];
const listeners = {};
globalThis.setTimeout = (fn, ms = 0) => { const id = ++timerId; timers.push({ id, at: clock + ms, fn }); return id; };
globalThis.clearTimeout = (id) => { timers = timers.filter((t) => t.id !== id); };
Object.defineProperty(globalThis.performance, 'now', { configurable: true, value: () => clock });
function advanceTo(target) {
  for (;;) {
    timers.sort((a, b) => a.at - b.at || a.id - b.id);
    const t = timers[0];
    if (!t || t.at > target) break;
    timers.shift();
    clock = Math.max(clock, t.at);
    t.fn();
  }
  clock = target;
}
const el = () => ({
  style: {}, classList: { contains: () => false, add() {}, remove() {} },
  setAttribute() {}, appendChild() {}, getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
  offsetWidth: 1, parentNode: null,
});
let hidden = false;
const doc = {
  hidden: false,
  body: el(),
  getElementById: () => ({ parentNode: { insertBefore() {}, removeChild() {} }, nextSibling: null }),
  querySelector: () => null,
  createElement: (tag) => {
    const e = el();
    if (tag === 'canvas') e.transferControlToOffscreen = () => ({ offscreen: true });
    e.parentNode = { removeChild() {} };
    return e;
  },
  addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
  removeEventListener: (type, fn) => { listeners[type] = (listeners[type] || []).filter((f) => f !== fn); },
};
Object.defineProperty(doc, 'hidden', { get: () => hidden });
globalThis.document = doc;
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
globalThis.devicePixelRatio = 1;
globalThis.innerWidth = 1440;
globalThis.innerHeight = 900;
globalThis.OffscreenCanvas = function OffscreenCanvas() {};
globalThis.Worker = function Worker() { throw new Error("the early worker is the only one"); };
globalThis.HTMLCanvasElement = function HTMLCanvasElement() {};
HTMLCanvasElement.prototype.transferControlToOffscreen = function () {};
globalThis.ErrorEvent = class ErrorEvent { constructor(type, init) { this.type = type; Object.assign(this, init); } };
// window without requestAnimationFrame: visible-viewport.js serves its node
// stand-in, which reads innerWidth/innerHeight above
globalThis.window = {
  document: doc, innerWidth: 1440, innerHeight: 900, __preludeWorker: null,
  dispatchEvent: (e) => { errors.push(e.message); return true; },
};

function fakeWorker() {
  const w = { posted: [], onmessage: null, onerror: null, onmessageerror: null, terminated: false };
  w.postMessage = (m) => { w.posted.push(m); };
  w.terminate = () => { w.terminated = true; };
  w.reply = (m) => { if (w.onmessage) w.onmessage({ data: m }); };
  return w;
}

/* ---------- the subject, executed ---------- */
const moduleUrl = new URL('../organism/hero-spores.js', import.meta.url);
const source = readFileSync(moduleUrl, 'utf8').replace(/from\s+'(\.[^']+)'/g,
  (_, specifier) => `from '${new URL(specifier, moduleUrl).href}'`);
const subject = await import('data:text/javascript;base64,' +
  Buffer.from(source + '\nexport { createPreload, fieldSnapshot, createPreludeCore };').toString('base64'));
const { createPreload, fieldSnapshot, createHeroSporeField } = subject;

// Submit all links before the first potentially blocking status check.
// The static fallback must still get the original diagnostic on failure.
for (const failure of [null, 'vertex', 'fragment', 'link']) {
  let linked = 0, shaderChecks = 0, programChecks = 0;
  const gl = {
    VERTEX_SHADER: 'vertex', FRAGMENT_SHADER: 'fragment',
    createProgram: () => ({}), createShader: type => type,
    shaderSource() {}, compileShader() {}, attachShader() {},
    linkProgram() { linked++; },
    getProgramParameter() {
      assert.equal(linked, 3);
      programChecks++;
      return failure === null;
    },
    getShaderParameter(shader) { shaderChecks++; return shader !== failure; },
    getShaderInfoLog: shader => shader, getProgramInfoLog: () => 'link',
    getAttribLocation() { throw Error('ready for attribute lookups'); },
  };
  const message = failure === null ? 'ready for attribute lookups'
    : failure === 'link' ? 'hero-spores link: link' : 'hero-spores shader: ' + failure;
  assert.throws(() => subject.createPreludeCore(gl, null), { message });
  assert.equal(programChecks, failure ? 1 : 3);
  assert.equal(shaderChecks, failure === null ? 0 : failure === 'vertex' ? 1 : 2);
}

/** A booted worker-path preload with a scene waiting on its carry. */
function bootPreload() {
  timers = [];
  errors.length = 0;
  hidden = false;
  for (const k of Object.keys(listeners)) delete listeners[k];
  const worker = fakeWorker();
  window.__preludeWorker = worker;
  const pre = createPreload();
  pre.boot();
  assert.equal(pre.mode, 'worker', 'the fake world takes the worker path');
  // the worker's first frame: entry ramp starts
  worker.reply({ type: 'status', t: 0, landings: [], firstImpactAt: -1, released: false });
  advanceTo(clock + 2000);   // past ENTRY_MS
  const carried = pre.handOff(0.9);
  assert.ok(carried && carried.deferred, 'the worker path hands off a deferred carry');
  const begins = [];
  carried.whenAdopted((arg) => begins.push({ at: clock, ...arg }));
  const snapshot = () => ({ type: 'snapshot', field: fieldSnapshot(carried.field), epoch: performance.timeOrigin + clock });
  return { pre, worker, carried, begins, snapshot };
}
const asked = (w) => w.posted.filter((m) => m.type === 'adopt').length;

/* A — the normal path */
{
  const { pre, worker, begins, snapshot } = bootPreload();
  pre.adopt();
  pre.preludeStrike();
  assert.equal(asked(worker), 1, 'A: adopt asked once');
  advanceTo(clock + 5);
  worker.reply(snapshot());
  assert.equal(begins.length, 1, 'A: the snapshot begins the scene');
  assert.ok(worker.posted.some((m) => m.type === 'fade'), 'A: the worker is told to fade');
  advanceTo(clock + 10000);
  assert.equal(begins.length, 1, 'A: nothing begins twice (watchdog, teardown)');
  assert.deepEqual(errors, [], 'A: the normal path reports nothing');
}

/* B — the snapshot lands after the teardown */
{
  const { pre, worker, begins } = bootPreload();
  pre.adopt();
  pre.preludeStrike();
  // the worker is slow: nothing for 3.5 s; the watchdog has been delayed too
  // (a blocked thread), so the teardown is the first exit to run
  timers = timers.map((t) => (t.at - clock === 1500 ? { ...t, at: clock + 3500 } : t));
  advanceTo(clock + 3200);
  assert.equal(begins.length, 1, 'B: the teardown settles the waiting scene (the old code never did)');
  assert.equal(worker.onmessage, null, 'B: the teardown still detaches the worker');
  assert.ok(worker.posted.some((m) => m.type === 'stop'), 'B: and stops it');
  advanceTo(clock + 1000);
  assert.equal(begins.length, 1, 'B: exactly one begin (the delayed watchdog finds nothing to settle)');
  assert.ok(errors.some((e) => /adoption fell back/.test(e)), 'B: the fallback is on the page error channel');
}

/* C — a worker that never answers */
{
  const { pre, worker, begins, snapshot } = bootPreload();
  pre.adopt();
  pre.preludeStrike();
  const t0 = clock;
  advanceTo(clock + 1600);
  assert.equal(begins.length, 1, 'C: the watchdog begins the scene');
  assert.ok(begins[0].at - t0 <= 1600 && begins[0].at - t0 >= 1500, 'C: within the bound, before the teardown');
  assert.ok(errors.some((e) => /no snapshot/.test(e)), 'C: reported');
  worker.reply(snapshot());   // the late answer arrives anyway
  assert.equal(begins.length, 1, 'C: a late snapshot after the fallback begins nothing');
  advanceTo(clock + 5000);
  assert.equal(begins.length, 1, 'C: the teardown begins nothing more');
}

/* D — a worker error after the request */
{
  const { pre, worker, begins } = bootPreload();
  pre.adopt();
  pre.preludeStrike();
  const realError = console.error;
  console.error = () => {};
  try { worker.onerror({ message: 'boom' }); } finally { console.error = realError; }
  assert.equal(begins.length, 1, 'D: a failed worker begins the scene');
  advanceTo(clock + 6000);
  assert.equal(begins.length, 1, 'D: no second begin');
}

/* E — hidden past the bound, then shown */
{
  const { pre, begins } = bootPreload();
  pre.adopt();
  pre.preludeStrike();
  hidden = true;
  for (const fn of listeners.visibilitychange || []) fn();
  // a hidden page's timers are throttled: the watchdog has not run
  timers = [];
  clock += 2000;
  hidden = false;
  for (const fn of listeners.visibilitychange || []) fn();
  assert.equal(begins.length, 1, 'E: shown again past the bound settles at once');
}

/* G — preludeAbandon */
{
  const { pre, begins } = bootPreload();
  pre.preludeAbandon('test');
  assert.equal(begins.length, 1, 'G: an abandoned prelude settles the waiting scene');
  advanceTo(clock + 6000);
  assert.equal(begins.length, 1, 'G: once');
}

/* F — the scene side's hold */
{
  const holds = [];
  const animators = [];
  function attribute(length) {
    return {
      array: new Float32Array(length), version: 0,
      set needsUpdate(value) { if (value) this.version++; },
    };
  }
  const ctx = {
    holdRender: (on) => holds.push(on),
    addAnimator: (name, fn) => animators.push(fn),
    breeze: () => 0,
    pushC: (arr) => arr.push(1, 1, 1),
    scene: { add() {} },
    makePoints: (pos, col) => ({
      userData: {},
      layers: { mask: 1, disable(layer) { this.mask &= ~(1 << layer); } },
      geometry: { attributes: { position: attribute(pos.length), color: attribute(col.length) } },
      material: { uniforms: { uOpacity: { value: 0 } } },
    }),
  };
  // 1: a carry whose begin is called twice releases once
  {
    const { pre, worker, carried, snapshot } = bootPreload();
    let doors = 0;
    const realWhen = carried.whenAdopted;
    let door = null;
    carried.whenAdopted = (begin) => { doors++; door = begin; realWhen(begin); };
    const { points } = createHeroSporeField(ctx, carried, 0.9);
    assert.equal(doors, 1);
    assert.deepEqual(holds, [true], 'F1: the scene holds while it waits');
    pre.adopt();
    worker.reply(snapshot());
    assert.deepEqual(holds, [true, false], 'F1: the snapshot releases the hold');
    door({ fadeFromEpoch: performance.timeOrigin + clock, fadeMs: 900, epoch0: 0 });
    assert.deepEqual(holds, [true, false], 'F1: a second begin is inert');
    const gate = createHeroFieldGate({ groups: { heroField: points } });
    const { color, position } = points.geometry.attributes;
    const tick = a => {
      clock += 16;
      animators.forEach(fn => fn(clock / 1000, .016));
      gate.set(a);
    };
    tick(.3);
    const partial = position.version;
    tick(1);
    assert.equal(gate.shown, .3);
    assert.equal(points.layers.mask, 1);
    assert.ok(position.version > partial, 'a reversal at partial brightness keeps drifting');
    tick(0);
    assert.equal(points.layers.mask, 0);
    assert.ok(color.array.every(v => v === 0));
    const last = [color.version, position.version];
    for (let i = 0; i < 120; i++) tick(1);
    assert.equal(gate.shown, 0);
    assert.deepEqual([color.version, position.version], last, 'no more uploads after the final fade');
  }
  // 2: a carry that never begins is released by the ceiling
  {
    holds.length = 0; animators.length = 0; errors.length = 0;
    let released = -1;
    const stuck = {
      field: bootPreload().carried.field, view: bootPreload().carried.view, fadeDelay: 0, deferred: true,
      whenAdopted() { /* never calls back */ },
      releasedAt: () => released,
      settle: () => false,
    };
    errors.length = 0;
    const { points } = createHeroSporeField(ctx, stuck, 0.9);
    createHeroFieldGate({ groups: { heroField: points } }).set(0);
    assert.deepEqual(holds, [true]);
    const frame = () => animators.forEach((fn) => fn(0, 1 / 60));
    for (let i = 0; i < 10; i++) { clock += 1000; frame(); }
    assert.deepEqual(holds, [true], 'F2: before the release, the hold is legitimate however long');
    released = clock;
    clock += 6900; frame();
    assert.deepEqual(holds, [true], 'F2: inside the ceiling, still held');
    clock += 200; frame();
    assert.deepEqual(holds, [true, false], 'F2: past the ceiling, released');
    assert.ok(errors.some((e) => /ceiling/.test(e)), 'F2: and recorded on the page error channel');
    clock += 1000; frame();
    assert.deepEqual(holds, [true, false], 'F2: once');
  }
  // 3: a visitor who stays at Mission sees the whole stream drift off.
  {
    holds.length = 0; animators.length = 0;
    const { pre, worker, carried, snapshot } = bootPreload();
    const { field, points } = createHeroSporeField(ctx, carried, .9);
    pre.adopt();
    worker.reply(snapshot());
    field.released = true;
    const { color, position } = points.geometry.attributes;
    const frame = () => {
      clock += 50;
      animators.forEach(fn => fn(clock / 1000, .05));
    };
    frame();
    assert.equal(points.layers.mask, 1, 'release alone cannot truncate the stream');
    for (let i = 0; i < 6000 && points.layers.mask; i++) frame();
    assert.equal(points.layers.mask, 0, 'retire a drained field even without a departure');
    assert.equal(field.rings.length, 0);
    assert.ok(color.array.every(v => v === 0), 'every visible contribution finished');
    const last = position.version;
    frame();
    assert.equal(position.version, last);
  }
}

/* H — journey/boot/handoff.js releaseIntro: a throw in the prelude's half
   (adopt / strike) used to leave the latch set and the intro unstarted.
   The function is sliced from the shipped text and executed. */
{
  const handoff = readFileSync(new URL('../journey/boot/handoff.js', import.meta.url), 'utf8');
  const start = handoff.indexOf('  function releaseIntro() {');
  const end = handoff.indexOf('\n  }\n', start) + 4;
  assert.ok(start > 0 && end > start, 'H: releaseIntro is sliced');
  for (const where of ['adopt', 'preludeStrike']) {
    const calls = [];
    const reported = [];
    const fakeSpores = {
      preludeLandingStatus: () => ({ impactAgeSeconds: 0 }),
      adopt() { calls.push('adopt'); if (where === 'adopt') throw new Error('adopt threw'); },
      preludeStrike() { calls.push('strike'); if (where === 'preludeStrike') throw new Error('strike threw'); },
      preludeAbandon(why) { calls.push('abandon:' + why); },
    };
    const fakeScene = { setGroundEntryLead() {}, intro: { start() { calls.push('intro.start'); } } };
    const fakeDoc = { body: { classList: { add() {}, remove() {} } } };
    const run = new Function('scene', 'heroSpores', 'document', 'performance', 'reportPageError', 'console',
      'let introReleased = false; let introReleasedAt = 0;\n' + handoff.slice(start, end) + '\nreturn releaseIntro;');
    const releaseIntro = run(fakeScene, fakeSpores, fakeDoc, { now: () => 0, mark() {} },
      (m, e) => reported.push(m + ': ' + (e && e.message)), { error() {} });
    try { releaseIntro(); } catch { calls.push('threw'); }
    releaseIntro();   // failJourney's cleanup call: the latch holds
    assert.ok(calls.includes('intro.start'), `H: a throw in ${where} still starts the growth`);
    assert.equal(calls.filter((c) => c === 'intro.start').length, 1, `H: once (${where})`);
    assert.ok(calls.some((c) => c.startsWith('abandon:')), `H: the prelude takes its fallback (${where})`);
    assert.ok(reported.some((m) => m.includes(where === 'adopt' ? 'adopt threw' : 'strike threw')), `H: reported (${where})`);
  }
}

console.log('prelude adoption: every exit settles the waiting scene exactly once (A-H passed)');
