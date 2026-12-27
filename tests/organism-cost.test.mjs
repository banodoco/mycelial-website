import assert from 'node:assert/strict';
import test from 'node:test';
import { installVendorResolver } from '../tools/render-report-lib.mjs';
import { createHubNeighbors } from '../organism/neighbors.js';
import { createCapFlow } from '../organism/spore-cap-flow.js';
import { createAdaptiveResolution } from '../organism/performance.js';

installVendorResolver();
const { createAnimationLifecycle } = await import('../organism/animation.js');
const { Matrix4, PerspectiveCamera, Vector3 } = await import('../vendor/three/three.module.js');
const { capUnderPt, makeRng, rimRad, rimYoff } = await import('../journey/anatomy.js');
const { createRoutePace } = await import('../journey/route-pace.js');
const { createDirector, poseAt } = await import('../journey/director.js');

test('outbound idle samples survive the real Cartesian camera handoff exactly', () => {
  for (const [width, height] of [[390, 844], [1440, 900], [375, 812]]) {
    const camera = new PerspectiveCamera(38, width / height);
    camera.position.set(-2.2, 2.45, 10.1);
    const director = createDirector({ camera, controls: { target: new Vector3(.3, 2.6, 0) }, scene: {} });
    const sample = createRoutePace(poseAt);
    const warm = sample(0, .2, director.departureHeroPose, camera.aspect, width);
    director.setTransitioning(true);
    director.applyHeroPose();
    director.setOwned(true);
    assert.equal(sample(0, .2, director.heroPose, camera.aspect, width), warm);
  }
});

test('a click finishes a partial pace table with exact positions and no duplicated samples', () => {
  const hero = { az: .06, r: 10.2, y: 2.45, fov: 38, target: new Vector3(.3, 2.6, 0) };
  let samples = 0;
  const sample = createRoutePace((...args) => { samples++; return poseAt(...args); });
  const aspect = 390 / 844;
  const args = [0, .2, hero, aspect, 390];
  let budget = 1;
  assert.equal(sample(...args, { timeRemaining: () => budget-- > 0 ? 8 : 0 }), undefined);
  assert.ok(samples > 0 && samples < 257);
  const forward = sample(...args);
  assert.equal(samples, 257);
  const back = sample(.2, 0, hero, aspect, 390);
  assert.equal(sample(...args), forward);
  assert.equal(samples, 514);
  for (const [table, a, b] of [[forward, 0, .2], [back, .2, 0]]) {
    let length = 0, total = 0;
    const prev = new Vector3();
    for (let i = 0; i <= 256; i++) {
      const { pos } = poseAt(a + (b - a) * (i / 256), undefined, hero, aspect, 390);
      if (i) length += pos.distanceTo(prev);
      assert.equal(table.camCum[i], length);
      prev.copy(pos);
    }
    for (let i = 1; i <= 256; i++) {
      total += Math.max(table.camCum[i] - table.camCum[i - 1], a > b ? .15 * length / 256 : 0);
      assert.equal(table.cum[i], total);
    }
    assert.equal(table.total, total);
  }
  hero.target.x += .2;
  const revised = sample(...args);
  assert.notEqual(revised, forward);
  assert.notEqual(sample(0, .2, hero, aspect, 620), revised);
  assert.notEqual(sample(.2, 0, hero, 1.6, 1440), back);
  assert.notEqual(sample(.1, .2, hero, aspect, 390), forward);
});

test('resolution changes wait for landing, including starved and no-intro calibration', () => {
  for (const [calibrateAt, dt, stored, expected] of [
    // A starved first calibration makes no GPU verdict. Two sustained
    // windows after it can still queue a quarter step for a safe landing.
    [6.8, .03, null, 1.25], [6.8, .05, null, 1.75], [2.5, .03, null, 1.25],
    [2.5, .05, 2, 1.75], // two fully clamped windows on a returning visit
  ]) {
    let ratio = 2, atRest = false, checks = 0;
    const calls = [];
    const frame = createAdaptiveResolution({
      renderer: {
        getPixelRatio: () => ratio,
        setPixelRatio: value => { ratio = value; calls.push(['set', value]); },
      },
      policy: { stored, remember: value => calls.push(['remember', value]) },
      syncSizes: () => calls.push('sync'),
      calibrateAt, canStep: () => { checks++; return atRest; },
    });
    for (let t = 0; t < 15; t += dt) frame(t, dt);
    assert.ok(checks > 0);
    assert.deepEqual(calls, []);
    atRest = true;
    frame(15, dt);
    frame(15 + dt, dt);
    assert.deepEqual(calls, [['set', expected], 'sync', ['remember', expected]]);
  }
});

test('a saved ratio ignores slow setup and still responds to sustained slow drawing', () => {
  let booted = false, ratio = 1.5;
  const seen = [];
  const frame = createAdaptiveResolution({
    renderer: { getPixelRatio: () => ratio, setPixelRatio: value => { ratio = value; seen.push(value); } },
    policy: { stored: 1.5, remember: value => seen.push(value) },
    syncSizes: () => seen.push('sync'), bootSettled: () => booted, calibrateAt: 2.5,
  });
  for (let i = 0; i < 120; i++) frame(i * .06, .05);
  assert.deepEqual(seen, []);
  booted = true;
  for (let i = 120; i < 215; i++) frame(i * .06, .05);
  assert.deepEqual(seen, []);
  for (let i = 215; i < 240; i++) frame(i * .06, .05);
  assert.deepEqual(seen, [1.25, 'sync', 1.25]);
});

test('calibration remembers a full-budget display without a size sync', () => {
  const seen = [];
  const frame = createAdaptiveResolution({
    renderer: { getPixelRatio: () => 2 },
    policy: { stored: null, remember: value => seen.push(value) },
    syncSizes: () => assert.fail('unexpected resize'), calibrateAt: 2.5, canStep: () => false,
  });
  for (let i = 0; i < 400; i++) frame(i / 100, .01);
  assert.deepEqual(seen, [2]);
});

test('resolution ignores a suspended rAF, throttled hidden ticks and the first visible frame', () => {
  const saved = new Map(['document', 'requestAnimationFrame', 'cancelAnimationFrame'].map(key =>
    [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const doc = new EventTarget();
  let step;
  const app = createAnimationLifecycle({ beforeRender() {}, render() {} });
  let stop;
  try {
    globalThis.document = doc;
    globalThis.requestAnimationFrame = fn => { step = fn; return 1; };
    globalThis.cancelAnimationFrame = () => {};
    const seen = [], samples = [];
    const sample = createAdaptiveResolution({
      renderer: { getPixelRatio: () => 2, setPixelRatio: () => seen.push('resize') },
      policy: { stored: null, remember: value => seen.push(value) },
      syncSizes: () => seen.push('sync'), calibrateAt: 2.5, canSample: app.canSampleFrame,
    });
    let time = 0, dt = .01;
    app.addAnimator('sample', () => {
      samples.push(app.canSampleFrame());
      sample(time, dt);
    });
    const visit = hidden => { doc.hidden = hidden; doc.dispatchEvent(new Event('visibilitychange')); };
    const advance = seconds => { time += seconds; dt = Math.min(.05, seconds); step(); };
    stop = app.start();
    for (let i = 0; i < 10; i++) advance(.01);
    visit(true); visit(false); advance(20);
    assert.equal(samples.at(-1), false);
    for (let i = 0; i < 200; i++) advance(.01);
    visit(true);
    for (let i = 0; i < 120; i++) advance(1);
    visit(false); advance(1);
    assert.deepEqual(seen, []);
    for (let i = 0; i < 50; i++) advance(.01);
    assert.deepEqual(seen, [2]);
    app.setRenderEnabled(false);
    for (let i = 0; i < 120; i++) advance(.05);
    app.setRenderEnabled(true); advance(2);
    assert.equal(samples.at(-1), false);
    advance(.01);
    assert.equal(samples.at(-1), true);
    app.holdRender(true, 0);
    for (let i = 0; i < 120; i++) advance(.06);
    assert.ok(samples.slice(-120).every(v => !v));
    app.holdRender(false); advance(1);
    assert.equal(samples.at(-1), false);
    app.setCadenceSource(() => 0);
    for (let i = 0; i < 120; i++) advance(.06);
    assert.ok(samples.slice(-119).every(v => !v));
    app.setCadenceSource(() => 2);
    advance(1);
    assert.equal(samples.at(-1), false);
    for (let i = 0; i < 12; i++) advance(.015);
    assert.ok(samples.slice(-12).every(Boolean));
    app.freezeTime(0); advance(2);
    app.freezeTime(null); advance(3);
    assert.deepEqual(samples.slice(-2), [false, false]);
    advance(.01);
    assert.equal(samples.at(-1), true);
    assert.deepEqual(seen, [2]);
  } finally {
    stop?.();
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});

test('ground web neighbors match a stable sort including ties and the range boundary', () => {
  const random = makeRng();
  const points = [new Vector3(), new Vector3(2.3, 0, 0), new Vector3(-2.3, 0, 0)];
  for (let i = 0; i < 120; i++) points.push(new Vector3(
    Math.floor(random() * 8), Math.floor(random() * 8), Math.floor(random() * 8)));
  const hubs = points.map((p, index) => ({ p, index }));
  for (const nodes of [hubs, hubs.slice(0, 3)]) {
    const neighbors = createHubNeighbors(nodes, 2.3);
    for (const origin of nodes) {
      const distance = node => node.p.distanceTo(origin.p);
      const expected = nodes.filter(node => node !== origin && distance(node) <= 2.3)
        .sort((a, b) => distance(a) - distance(b)).slice(0, 3);
      assert.deepEqual(neighbors(origin.index), expected.map(node => node.index));
    }
  }
});

test('only nearby spore proposals need a second world-to-cap transform', () => {
  const flow = createCapFlow(capUnderPt, rimRad);
  const inverse = new Matrix4().makeRotationY(.2).setPosition(.05, -.042, .16);
  const next = new Vector3(.3, 2.92, .4);
  const from = new Vector3(0, 0, 1);
  for (const [x, y, z] of [[0, 0, 1], [1, 4.6, 0], [1, 3, 3]]) {
    const proposal = next.clone();
    assert.equal(flow.advance(from.set(x, y, z), proposal, 1 / 60, inverse), undefined);
    assert.ok(proposal.equals(next));
  }
  for (const y of [2.2, 2.8, 3.2, 3.6, 4.5]) {
    from.set(.43, y, .5);
    const proposal = next.clone(), local = next.clone().applyMatrix4(inverse);
    const corrected = flow.advance(from, local, 1 / 60);
    assert.equal(flow.advance(from, proposal, 1 / 60, inverse), corrected);
    assert.ok(proposal.equals(local));
  }
});

test('one frame can serve every spore while the cap moves and the frame rate varies', () => {
  const flow = createCapFlow(capUnderPt, rimRad, (u, a) => capUnderPt(u, a).y, rimYoff);
  const inverse = new Matrix4();
  const frame = { dt: 0, worldToCap: inverse };
  const from = new Vector3(), next = new Vector3();
  const random = makeRng();
  let adjusted = 0;
  for (const dt of [0, 1 / 120, .05, 1 / 60, 1 / 24, 0]) {
    frame.dt = dt;
    inverse.makeRotationY(random()).setPosition(.05, -.042, .16);
    const world = inverse.clone().invert();
    for (let i = 0; i < 300; i++) {
      from.set(random() * 6 - 3, 0, random() * 6 - 3);
      from.y = (flow.surface(from.x, from.z) ?? 3) - random() * .28;
      next.copy(from).addScalar(.012).applyMatrix4(world);
      const local = next.clone().applyMatrix4(inverse);
      const expected = flow.advance(from, local, dt);
      if (expected) adjusted++;
      assert.equal(flow.advanceFrame(from, next, frame), expected);
      if (expected) assert.ok(next.equals(local));
    }
    assert.ok(frame.worldToCap === inverse && frame.dt === dt);
  }
  assert.ok(adjusted > 100, 'exercise actual contact with the moving cap');
});

test('the cap radius keeps the native two-axis result through all four gill iterations', () => {
  const flow = createCapFlow(capUnderPt, rimRad), random = makeRng();
  for (let i = 0; i < 10000; i++) {
    const x = i % 23 ? random() * 6 - 3 : 0;
    const z = i % 47 ? random() * 6 - 3 : 0;
    let u = 0, a = 0;
    for (let j = 0; j < 4; j++) {
      const qx = x + .075 * (1 - Math.min(u * u, 1));
      a = Math.atan2(z, qx);
      u = Math.hypot(qx, z) / rimRad(a);
    }
    const expected = u >= 1 || u <= .09 ? null : capUnderPt(u, a).y - .056;
    assert.equal(flow.surface(x, z), expected);
  }
});

test('bounded cap tests preserve exact motion across tiles, the rim and the upper shell', () => {
  const random = makeRng();
  let fullCalls = 0, boundedCalls = 0;
  const geometry = createCapFlow(capUnderPt, rimRad);
  const full = createCapFlow(capUnderPt, a => { fullCalls++; return rimRad(a); });
  const bounded = createCapFlow(capUnderPt, a => { boundedCalls++; return rimRad(a); },
    (u, a) => capUnderPt(u, a).y, rimYoff);
  const from = new Vector3(), proposal = new Vector3(), reference = new Vector3();
  for (let i = 0; i < 50000; i++) {
    const x = random() * 6 - 3, z = random() * 6 - 3;
    from.set(i % 5 ? x : Math.floor(x * 16) / 16, 2.2 + random() * 2.3,
      i % 10 ? z : Math.floor(z * 16) / 16);
    if (i % 3 === 0) from.y = geometry.topHeight(from.x, from.z) + (random() - .5) * .02;
    const step = i % 7 ? .05 : 1;
    proposal.set(from.x + (random() - .5) * step, from.y + (random() - .5) * step,
      from.z + (random() - .5) * step);
    reference.copy(proposal);
    const expected = full.advance(from, reference, 1 / 60);
    assert.equal(bounded.advance(from, proposal, 1 / 60), expected);
    assert.ok(reference.equals(proposal), `motion changed at ${from.toArray()}`);
    const seed = from.clone(), precomputed = from.clone(), exact = from.clone();
    const seeded = full.seed(exact);
    assert.equal(bounded.seed(seed), seeded);
    assert.equal(bounded.seed(precomputed, .16, geometry.surface(from.x, from.z)), seeded);
    assert.ok(seed.equals(exact) && precomputed.equals(exact), `birth changed at ${from.toArray()}`);
  }
  // Count evaluations rather than asserting wall time on a shared machine.
  assert.ok(boundedCalls < fullCalls, `${boundedCalls} bounded vs ${fullCalls} full`);
});

test('spores retain their corrections at the inner edge, rolled margin and angular seam', () => {
  const full = createCapFlow(capUnderPt, rimRad);
  const bounded = createCapFlow(capUnderPt, rimRad, (u, a) => capUnderPt(u, a).y, rimYoff);
  const from = new Vector3(), exact = new Vector3(), fast = new Vector3();
  for (const a of [-1e-10, 0, 1e-10, 1.2, 3.6, 5.3, 5.83]) {
    for (const u of [.09, .09000001, .5, .78, .99999, 1, 1.00001]) {
      const r = rimRad(a) * u;
      const x = r * Math.cos(a) - .075 * Math.max(0, 1 - u * u), z = r * Math.sin(a);
      const top = full.topHeight(x, z), bottom = full.surface(x, z) ?? 3;
      // The top has a non-periodic ripple. Crossing its seam can change
      // the height even when the horizontal displacement is tiny.
      for (const dz of [-1e-8, 1e-8, -.005, .005]) {
        const nextTop = full.topHeight(x, z + dz);
        for (const y of [top - .003, top + .01, bottom - .28, bottom - .16]) {
          from.set(x, y, z);
          exact.set(x, y < top - .05 ? y + .02 : nextTop - 1e-9, z + dz);
          fast.copy(exact);
          assert.equal(bounded.advance(from, fast, 1 / 60), full.advance(from, exact, 1 / 60));
          assert.deepEqual(fast, exact);
          exact.copy(from);
          fast.copy(from);
          assert.equal(bounded.seed(fast), full.seed(exact));
          assert.deepEqual(fast, exact);
        }
      }
    }
  }
});
