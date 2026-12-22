#!/usr/bin/env node
/* ==================================================================== *
 * tools/test-prelude-adoption.mjs — THE SCENE'S RENDER HOLD ALWAYS SETTLES.
 *
 * WHAT THIS SUITE IS NOW (2026-12-21). The legacy WebGL preload layer that
 * used to live in organism/hero-spores.js — createPreload(), its worker half
 * (preludeWorker / organism/hero-spores-worker.js) and their adoption
 * protocol — has been removed; the macro entry (organism/macro-entry.js) is
 * the one airborne prelude. The A–E/G rows that executed createPreload's
 * worker-path adoption went with it. The two rows that pin code which is
 * STILL SHIPPED remain:
 *
 *   F  the scene side: createHeroSporeField()'s render hold — a carry whose
 *      `begin` releases the hold exactly once (a second `begin` is inert),
 *      and a carry that never begins is released by the frame loop's
 *      ceiling HOLD_CEILING_MS after the growth's release, with a page
 *      error recorded;
 *   H  journey/boot/handoff.js releaseIntro, sliced and executed: a throw
 *      in adopt() or preludeStrike() is reported, takes the fallback
 *      (preludeAbandon), and the growth still starts exactly once (the old
 *      latch cancelled it).
 *
 * WHAT THIS SUITE IS BLIND TO: the removed legacy layer's own adoption
 * arithmetic is no longer exercised here because it no longer exists; the
 * bare-`/` macro path is covered by the browser suite (tests/macro-entry.
 * test.mjs) and tools/test-hero-handoff.mjs.
 * ==================================================================== */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* ---------- the world: fake clock, timers, DOM ---------- */
let clock = 1000;
const errors = [];
globalThis.setTimeout = (fn, ms = 0) => { void fn; void ms; return 0; };
globalThis.clearTimeout = () => {};
Object.defineProperty(globalThis.performance, 'now', { configurable: true, value: () => clock });

const el = () => ({
  style: {}, classList: { contains: () => false, add() {}, remove() {} },
  setAttribute() {}, appendChild() {}, getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
  offsetWidth: 1, parentNode: null,
});
const doc = {
  hidden: false,
  body: el(),
  getElementById: () => null,
  querySelector: () => null,
  createElement: () => el(),
  addEventListener() {},
  removeEventListener() {},
  dispatchEvent: (e) => { errors.push(e.message); return true; },
};
globalThis.document = doc;
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
globalThis.devicePixelRatio = 1;
globalThis.innerWidth = 1440;
globalThis.innerHeight = 900;
globalThis.window = { document: doc, innerWidth: 1440, innerHeight: 900 };

/* ---------- the subject, executed ---------- */
const moduleUrl = new URL('../organism/hero-spores.js', import.meta.url);
const source = readFileSync(moduleUrl, 'utf8').replace(/from\s+'(\.[^']+)'/g,
  (_, specifier) => `from '${new URL(specifier, moduleUrl).href}'`);
const { createField, createHeroSporeField } = await import('data:text/javascript;base64,' +
  Buffer.from(source + '\nexport { createField };').toString('base64'));

/** A minimal field + view of the shape createHeroSporeField's deferred carry
 *  expects, built through the module's own createField (no createPreload). */
function makeCarry() {
  const view = { mode: 'desktop', camX: 0.15, camY: 2, camZ: 9,
    tgtX: 0, tgtY: 1, tanHalfFov: 0.5, aspect: 1.6 };
  const field = createField(view, 0x5be1);
  return { field, view, fadeDelay: 0, deferred: true };
}

/* F — the scene side's hold */
{
  const holds = [];
  const animators = [];
  const ctx = {
    holdRender: (on) => holds.push(on),
    addAnimator: (name, fn) => animators.push(fn),
    breeze: () => 0,
    pushC: (arr) => arr.push(1, 1, 1),
    scene: { add() {} },
    makePoints: (pos, col) => ({
      geometry: { attributes: { position: { array: new Float32Array(pos.length) }, color: { array: new Float32Array(col.length) } } },
      material: { uniforms: { uOpacity: { value: 0 } } },
    }),
  };
  // 1: a carry whose begin is called twice releases once
  {
    const base = makeCarry();
    let doors = 0;
    let door = null;
    const carried = {
      ...base,
      whenAdopted(begin) { doors++; door = begin; },
      releasedAt: () => -1,
      settle: () => false,
    };
    createHeroSporeField(ctx, carried, 0.9);
    assert.equal(doors, 1);
    assert.deepEqual(holds, [true], 'F1: the scene holds while it waits');
    door({ fadeFromEpoch: performance.timeOrigin + clock, fadeMs: 900, epoch0: 0 });
    assert.deepEqual(holds, [true, false], 'F1: begin releases the hold');
    door({ fadeFromEpoch: performance.timeOrigin + clock, fadeMs: 900, epoch0: 0 });
    assert.deepEqual(holds, [true, false], 'F1: a second begin is inert');
  }
  // 2: a carry that never begins is released by the ceiling
  {
    holds.length = 0; animators.length = 0; errors.length = 0;
    let released = -1;
    const stuck = {
      ...makeCarry(),
      whenAdopted() { /* never calls back */ },
      releasedAt: () => released,
      settle: () => false,
    };
    errors.length = 0;
    // reportPageError falls through to console.error in node (page-error.js);
    // record it there so the ceiling's report is really observed.
    const realError = console.error;
    console.error = (msg) => errors.push(String(msg));
    try {
      createHeroSporeField(ctx, stuck, 0.9);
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
    } finally { console.error = realError; }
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

console.log('prelude adoption: the scene hold settles exactly once and releaseIntro recovers (F, H passed)');
