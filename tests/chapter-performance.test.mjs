import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import { createTubeIndex, tubeCell } from '../organism/spore-tubes.js';
import { chapterAt, restProgress, REST_STOPS, startOf, TERMINAL_P } from '../journey/route.js';
import { createScrollModel } from '../journey/scroll.js';
import { normaliseNode } from '../journey/navigation.js';
import { DEEP_LINK_DETAIL_DELAY_MS } from '../journey/constants.js';
import { visibleViewport } from '../visible-viewport.js';
import { installVendorResolver } from '../tools/render-report-lib.mjs';

installVendorResolver();
const THREE = await import('three');
const anatomy = await import('../journey/anatomy.js');
const { createSpores } = await import('../organism/spores.js');
const { createLogoMorph } = await import('../journey/ui/logo-morph.js');
const { capOcclusionFor } = await import('../journey/cap-occlusion.js');
const { createEquip } = await import('../journey/chapters/equip/index.js');

test('a steady hero skips style writes but still withdraws click and keyboard access immediately', async () => {
  const src = await readFile(new URL('../journey/journey.js', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('  function paintHeroFurniture('), src.indexOf('  // Error isolation for the spine'));
  const writes = [], transition = { heroExiting: false };
  const styles = new Map();
  const logo = createLogoMorph({ style: { setProperty(k, v) { styles.set(k, v); writes.push(k); } } });
  const calloutsEl = { inert: false, style: {
    set opacity(a) { writes.push(['opacity', a]); },
    set pointerEvents(v) { writes.push(['hit', v]); },
  } };
  const paint = runInNewContext(`let heroShown = 1, heroInert = null, heroLight = 1; ${body}; paintHeroFurniture`,
    { heroLightLayers: [], heroField: { set() {} }, calloutsEl, transition });
  paint(1);
  assert.deepEqual(writes.splice(0), ['--logo-away-u', '--logo-reading-u', ['opacity', 1], ['hit', '']]);
  for (let i = 0; i < 180; i++) { paint(1); logo.update(null, false, .016); }
  assert.deepEqual(writes, []);
  transition.heroExiting = true;
  paint(1);
  assert.equal(calloutsEl.inert, true);
  assert.deepEqual(writes.splice(0), [['hit', 'none']]);
  calloutsEl.inert = false;
  paint(1);
  assert.equal(calloutsEl.inert, true);
  transition.heroExiting = false;
  paint(0);
  logo.update(null, true, .016);
  assert.deepEqual(writes.splice(0), [['opacity', 0], '--logo-away-u']);
  const passage = { phase: .75, key: {}, away: true, reading: true };
  logo.update(null, true, .016, passage);
  logo.update(null, true, .016, passage);
  assert.equal(styles.get('--logo-reading-u'), '0.75');
  assert.deepEqual(writes, ['--logo-reading-u']);
  paint(.4);
  assert.equal(calloutsEl.inert, false);
});

// Use the shipped geometry reader with local files, including its validation.
const originalFetch = globalThis.fetch;
try {
  globalThis.fetch = async url => new Response(await readFile(new URL(url)));
  const baked = await import('../journey/lib/baked.js');
  await baked.ready;
  assert.ok(baked.isBaked('connect') && baked.isBaked('inspire'));
} finally {
  globalThis.fetch = originalFetch;
}
const { createInspire } = await import('../journey/chapters/inspire/index.js');
const { createConnect } = await import('../journey/chapters/connect/index.js');
const { buildTendrils } = await import('../journey/chapters/connect/tendrils.js');
const { readBakedTendrils } = await import('../journey/chapters/connect/tendrils-baked.js');

test('click navigation stays exactly at rest through slow frames and disabled resizes', t => {
  let resize;
  globalThis.window = {
    innerHeight: 844,
    addEventListener(type, fn) { if (type === 'resize') resize = fn; },
  };
  t.after(() => { delete globalThis.window; });
  const scroll = createScrollModel({ onScrollAttempt() {} });
  scroll.attach();
  scroll.enabled = true;
  for (const q of [...REST_STOPS, TERMINAL_P]) {
    scroll.setProgress(q);
    for (const height of [844, 390, 932, 320, 900, 844]) {
      assert.equal(scroll.surface, q);
      for (let frame = 0; frame < 60; frame++) {
        assert.equal(scroll.update([.016, .008, .041, .15][frame % 4]), q);
        assert.equal(scroll.rate, 0);
        assert.equal(scroll.gliding || scroll.resolving, false);
      }
      scroll.enabled = false;
      window.innerHeight = height;
      for (let i = 0; i < 8; i++) resize();
      scroll.enabled = true;
      assert.equal(scroll.surface, q);
    }
  }
  // An unanchored placement still resolves towards its nearest chapter.
  const between = (REST_STOPS[0] * 2 + REST_STOPS[1]) / 3;
  scroll.setProgress(between);
  scroll.update(.016);
  assert.ok(scroll.progress < between && scroll.gliding);
  scroll.setProgress(REST_STOPS[1]);
  assert.equal(scroll.gliding, false);
  const deepLink = (REST_STOPS[1] + REST_STOPS[2] * 2) / 3;
  scroll.setProgress(deepLink);
  for (let frame = 0; frame < 600; frame++) scroll.update(.016);
  for (let frame = 0; frame < 100; frame++) {
    assert.equal(scroll.update(.016), REST_STOPS[2]);
    assert.equal(scroll.surface, REST_STOPS[2]);
    assert.equal(scroll.rate, 0);
    assert.equal(scroll.gliding || scroll.resolving, false);
  }
});

test('a late detail card cannot interrupt a new placement, route or disclosure', async () => {
  const source = await readFile(new URL('../journey/journey.js', import.meta.url), 'utf8');
  const part = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
  const calls = [], timers = new Set();
  const context = {
    DEEP_LINK_DETAIL_DELAY_MS, chapterAt, normaliseNode, startupFailed: false,
    NODE_CHAPTER: { discord: 'connect', ados: 'connect' }, transition: {}, scroll: { setProgress() {} },
    journey: { snapTo(p) { this.progress = p; } },
    ui: { openCard(node) { calls.push(node); return true; }, closeCard() {} },
    applyFrame() {}, snapChapters() {}, guarded() {},
    setTimeout(fn, ms) { assert.equal(ms, DEEP_LINK_DETAIL_DELAY_MS); timers.add(fn); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
  };
  const { placeAt, handleRoute, openDetail } = runInNewContext(
    part('  let detailNode =', '  let ui =')
    + part('  function openDetail(', '  /* ===')
    + part('  function placeAt(', '  const qp =')
    + '({ placeAt, handleRoute, openDetail })', context);
  const visit = () => placeAt(restProgress('connect'), { detail: 'discord' });
  const flush = () => { for (const fn of timers) { timers.delete(fn); fn(); } };
  visit();
  assert.equal(timers.size, 1);
  flush();
  assert.deepEqual(calls.splice(0), ['discord']);
  visit();
  placeAt(restProgress('equip'));
  assert.equal(timers.size, 0);
  visit();
  openDetail('ados', null);
  flush();
  assert.deepEqual(calls.splice(0), ['ados']);
  visit();
  handleRoute({ chapter: 'connect', sameChapter: true });
  assert.equal(timers.size, 0);
  visit();
  context.startupFailed = true;
  flush();
  assert.deepEqual(calls, []);
});

test('a late Ownership reader import respects closes, chapter departures and quick reopens', async () => {
  const source = await readFile(new URL('../journey/chapters/owned/index.js', import.meta.url), 'utf8');
  const part = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
  const requests = [], depths = [], failures = [];
  let builds = 0;
  const { setReaderDepth, tickDeparture } = runInNewContext(
    part('  let readerDepth,', '  let recomposeIn =').replace("import('./reader-depth.js')", 'loadDepth()')
    + 'function tickDeparture(depth, sink, blending) {'
    + part('    if (leavingReader) {', '    if (!group.visible) {')
    + '} ({ setReaderDepth, tickDeparture })', {
      sceneApi: {}, group: { visible: true }, portraits: {}, PAL: {},
      console: { warn(message, error) { failures.push(error); } },
      loadDepth() { return new Promise((resolve, reject) => requests.push({ resolve, reject })); },
    });
  async function finish(error) {
    assert.equal(requests.length, 1, 'one shared import');
    const request = requests.shift();
    if (error) request.reject(error);
    else request.resolve({
      createReaderDepth() {
        builds++;
        return { setDepth(...args) { depths.push(args); } };
      },
    });
    await new Promise(resolve => setImmediate(resolve));
  }

  setReaderDepth(null); // reduced motion
  assert.equal(requests.length, 0);
  setReaderDepth(0);
  setReaderDepth(null); // Back before the import resolves
  await finish();
  assert.equal(builds, 0);
  setReaderDepth(30);
  setReaderDepth(null, true); // leave with the article scrolled down
  tickDeparture(1, .5, true);
  await finish();
  assert.equal(builds, 0);
  tickDeparture(0, 0, true);

  const error = new Error('module unavailable');
  setReaderDepth(0);
  await finish(error);
  assert.deepEqual(failures, [error]);
  setReaderDepth(12);
  setReaderDepth(null);
  setReaderDepth(0); // reopening at the top still wants the field
  await finish();
  assert.equal(builds, 1);
  assert.deepEqual(depths.splice(0), [[0]]);

  // Once built, the visible roots still rise during a chapter transition.
  setReaderDepth(30);
  setReaderDepth(null, true);
  tickDeparture(1, .5, true);
  tickDeparture(0, 0, true);
  setReaderDepth(7);
  setReaderDepth(null);
  assert.deepEqual(depths, [[30], [30 - 2.05 * .5, .5], [0], [7], [0]]);
  assert.equal(requests.length, 0);
});

function scene(t) {
  globalThis.innerWidth = 390;
  globalThis.innerHeight = 844;
  globalThis.document = {
    createElement: () => ({ getContext: () => ({
      createRadialGradient: () => ({ addColorStop() {} }), fillRect() {},
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {},
    }) }),
  };
  t.after(() => {
    delete globalThis.innerWidth;
    delete globalThis.innerHeight;
    delete globalThis.document;
  });
  const scene = new THREE.Scene(), sway = new THREE.Group(), mushroom = new THREE.Group();
  scene.add(sway);
  sway.add(mushroom);
  const camera = new THREE.PerspectiveCamera(56, innerWidth / innerHeight, .1, 80);
  const animators = {};
  return { scene, camera, frame: () => null, groups: { sway, mushroom }, consts: anatomy, animators,
    addAnimator(id, fn) { animators[id] = fn; } };
}

test('moving tube index retains every exact hit at cell edges and outside the grid', () => {
  const random = anatomy.makeRng(), index = createTubeIndex();
  const stride = 60;
  const seg = { n: [20, 20, 20] };
  for (const name of ['axA', 'ayA', 'azA', 'dxA', 'dyA', 'dzA', 'r12A']) {
    seg[name] = new Float32Array(3 * stride);
  }
  const lookup = (exit, p) => index.candidatesAt(exit, tubeCell(p.x), tubeCell(p.y), tubeCell(p.z));
  let tested = 0, retained = 0, hits = 0;
  for (let frame = 0; frame < 50; frame++) {
    index.clear();
    const segments = [];
    for (let exit = 0; exit < 3; exit++) {
      for (let i = 0; i < seg.n[exit]; i++) {
        const start = () => Math.floor((random() - .5) * 160) / 8;
        const delta = () => i === 0 ? 0 : Math.fround(random() - .5);
        const a = new THREE.Vector3(start(), start(), start());
        const d = new THREE.Vector3(delta(), delta(), delta());
        const r2 = Math.fround((.34 + random() * .28) ** 2);
        const o = stride * exit + i;
        seg.axA[o] = a.x; seg.ayA[o] = a.y; seg.azA[o] = a.z;
        seg.dxA[o] = d.x; seg.dyA[o] = d.y; seg.dzA[o] = d.z;
        seg.r12A[o] = r2;
        segments.push({ a, d, exit, i, r2 });
      }
      index.addRoute(exit, stride * exit, seg);
    }
    const v = new THREE.Vector3();
    for (const { a, d, i, r2 } of segments) {
      // Include near-boundary hits at both endpoints and along the tube.
      const p = a.clone().addScaledVector(d, i % 3 === 0 ? 0 : i % 3 === 1 ? 1 : random());
      const axis = frame % 3, offset = Math.sqrt(r2) * .999999;
      p.setComponent(axis, p.getComponent(axis) + (i % 2 ? offset : -offset));
      for (const s of segments) {
        const match = lookup(s.exit, p) & (1 << s.i);
        tested++;
        if (match) retained++;
        v.copy(p).sub(s.a);
        const q = Math.max(0, Math.min(1, v.dot(s.d) / (s.d.lengthSq() || 1)));
        if (v.addScaledVector(s.d, -q).lengthSq() < s.r2) {
          hits++;
          assert.ok(match, 'an exact distance test could have changed the winner');
        }
      }
    }
    index.clear();
    for (const { a, exit } of segments) assert.equal(lookup(exit, a), 0);
  }
  assert.ok(hits >= 3000 && retained < tested / 4);
  seg.n[1] = 33;
  assert.throws(() => index.addRoute(1, stride, seg), RangeError);
});

test('Inspire sparse lighting, overlapping dims and reversals restore every spore', t => {
  const api = scene(t), rand = anatomy.makeRng();
  const spores = api.spores = createSpores({
    ...anatomy, capUnderY: (u, a) => anatomy.capUnderPt(u, a).y, rand, gauss: () => anatomy.gaussOf(rand), scene: api.scene,
    mushroom: api.groups.mushroom, tiltX: 0, leanZ: 0,
    pushC: (out, c) => anatomy.heat(c).toArray(out, out.length),
    makePoints(position, color, psize) {
      const geo = new THREE.BufferGeometry();
      for (const [name, values] of Object.entries({ position, color, psize })) {
        geo.setAttribute(name, new THREE.Float32BufferAttribute(values, name === 'psize' ? 1 : 3));
      }
      return new THREE.Points(geo, new THREE.ShaderMaterial());
    },
  });
  const chapter = createInspire(api), seat = chapter._sporeSeat;
  const { color, psize } = spores.sporePts.geometry.attributes;
  const snapshot = () => [color.array.slice(), psize.array.slice()];
  const base = snapshot();
  const drive = t.mock.method(seat, 'drive');
  api.camera.position.set(6, 2, -3);
  chapter.setArmed(true);
  for (const [i, level] of [.35, 1, .2, 1, .45].entries()) {
    chapter.setReveal(level, level, level);
    api.animators['spike-plumes'](i, 1 / 60);
    const state = drive.mock.calls.at(-1).arguments[0];
    const drawn = snapshot();
    assert.notDeepEqual(drawn[0], base[0]);
    // An active, unreachable gradient forces the dense path without dimming.
    // Reversing and duplicating the regions must preserve the same maximum.
    const grad = level < .55 ? { ...state.grad, k: 1, d0: 100, d1: 101 } : state.grad;
    seat.drive({ ...state, grad, regions: [...state.regions].reverse().concat(state.regions) });
    assert.deepEqual(snapshot(), drawn);
  }
  chapter.setArmed(false);
  api.animators['spike-plumes'](10, 0);
  assert.deepEqual(snapshot(), base);
});

test('Equip phone marker uses one current transform and follows heading reflow', t => {
  const api = scene(t), { camera, groups: { sway } } = api;
  camera.position.set(-.82, .85, -2.25);
  camera.lookAt(.45, 3.85, 0);
  camera.updateMatrixWorld();
  const box = visibleViewport.get();
  t.mock.method(visibleViewport, 'get', () => box);
  let reads = 0, offset = 550, invalidate;
  const head = { isConnected: true, offsetHeight: 64, get offsetTop() { reads++; return offset; } };
  document.querySelector = () => head;
  globalThis.ResizeObserver = class { constructor(fn) { invalidate = fn; } observe() {} };
  t.after(() => { delete globalThis.ResizeObserver; });
  const chapter = createEquip(api);
  const refresh = t.mock.method(sway, 'updateWorldMatrix');
  for (let i = 0; i < 30; i++) {
    sway.rotation.z = Math.sin(i) * .03;
    if (i === 20) { offset += 40; invalidate(); }
    const p = chapter.visibility.nodeWorld('agent').project(camera);
    const y = (.5 - .5 * p.y) * box.height;
    assert.ok(Math.abs(y - (offset - 48)) < .01);
  }
  assert.equal(refresh.mock.callCount(), 30);
  assert.equal(reads, 2);
});

test('Equip cap occlusion refreshes cold transforms without visiting unrelated children', t => {
  const api = scene(t), { sway, mushroom } = api.groups;
  const stem = new THREE.Group();
  sway.add(stem);
  const visit = t.mock.method(stem, 'updateMatrixWorld');
  const material = new THREE.ShaderMaterial({ vertexShader: 'void main() { gl_PointSize = sz; }' });
  api.spores = { sporePts: new THREE.Points(new THREE.BufferGeometry(), material) };
  api.renderer = { getDrawingBufferSize: v => v.set(780, 1688) };
  const occ = capOcclusionFor(api);
  api.scene.position.set(-1, .5, 2);
  sway.rotation.z = .03;
  sway.scale.set(.85, 1.2, 1);
  mushroom.rotation.x = -.07;
  occ.set(1);
  assert.equal(visit.mock.callCount(), 0);
  const center = sway.localToWorld(new THREE.Vector3(0, anatomy.CAP_Y, 0));
  const edge = sway.localToWorld(new THREE.Vector3(anatomy.CAP_R, anatomy.CAP_Y, 0));
  assert.deepEqual(material.uniforms.uCapC.value, center);
  assert.equal(material.uniforms.uCapR.value, center.distanceTo(edge));
  mushroom.updateWorldMatrix(true, false);
  assert.deepEqual(material.uniforms.uCapWorldToLocal.value, mushroom.matrixWorld.clone().invert());
});

test('Connect reads baked weights and resumes drift exactly after a dark interval', t => {
  const api = scene(t);
  const { strands, points } = readBakedTendrils();
  for (const g of [strands, points]) {
    assert.equal(g.attributes.aAdosShiftW.count, g.attributes.position.count);
  }
  api.camera.position.set(6, 7, -4);
  api.camera.lookAt(0, 0, 0);
  const chapter = createConnect(api);
  const reference = buildTendrils(new THREE.Group(), { uLitMax: { value: new THREE.Vector3() } });
  const field = chapter.group.children.find(o => o.isPoints);
  const { attributes } = field.geometry;
  const clones = t.mock.method(THREE.Vector3.prototype, 'clone');
  const drawAt = (p, time) => {
    chapter.drive(p);
    chapter.snap();
    api.animators['journey-connect'](time, 0);
  };
  chapter.setArmed(true);
  drawAt(startOf('connect'), 0);
  field.geometry.computeBoundingSphere(); // Three's initial transparent sort
  for (const time of [2, 47.15, 215.7]) {
    const version = attributes.position.version;
    drawAt(startOf('connect'), time - 1);
    assert.equal(field.material.uniforms.uPartAmp.value, 0);
    assert.equal(attributes.position.version, version);
    drawAt(restProgress('connect'), time);
    assert.ok(field.material.uniforms.uPartAmp.value > 0);
    reference.updateParticles(time);
    for (const name of ['position', 'aLife', 'aP']) {
      assert.deepEqual(attributes[name].array, reference.geometries.points.attributes[name].array);
    }
    // Independently check the arc search against the authored polyline.
    const { particles, counts } = reference.bakePayload;
    for (const [i, d] of particles.entries()) {
      const { arcs, poly } = reference.routes[d.route];
      const target = (d.phase + time * d.speed) % 1 * arcs.at(-1);
      let end = 1;
      while (arcs[end] < target) end++;
      const t = (target - arcs[end - 1]) / (arcs[end] - arcs[end - 1]);
      const p = new THREE.Vector3().lerpVectors(poly[end - 1], poly[end], t);
      assert.equal(attributes.position.getX(counts.glints + i), Math.fround(p.x));
      assert.equal(attributes.position.getZ(counts.glints + i), Math.fround(p.z));
    }
  }
  assert.equal(clones.mock.callCount(), 0);
});

test('hidden card previews retain only their next step and release it on dismissal', async () => {
  const src = await readFile(new URL('../journey/cards/runtime.js', import.meta.url), 'utf8');
  for (const repeat of [false, true]) {
    const timers = new Map(), listeners = new Set();
    let serial = 0, calls = 0;
    const schedule = interval => (fn, delay) => {
      timers.set(++serial, { fn, delay, interval });
      return serial;
    };
    const document = {
      hidden: false,
      addEventListener(type, fn) { assert.equal(type, 'visibilitychange'); listeners.add(fn); },
      removeEventListener(type, fn) { listeners.delete(fn); },
    };
    const make = runInNewContext(src.replace(/^export /gm, '') + '\ncardTimer', {
      document, setTimeout: schedule(false), setInterval: schedule(true),
      clearTimeout: id => timers.delete(id), clearInterval: id => timers.delete(id),
    });
    const timer = make(repeat);
    const step = delay => {
      assert.equal(timers.size, 1);
      const [id, job] = timers.entries().next().value;
      assert.equal(job.delay, delay);
      if (!job.interval) timers.delete(id);
      job.fn();
    };
    for (const end of ['resume', 'before', 'after']) {
      timer.start(() => calls++, 340);
      document.hidden = true;
      step(340);
      assert.equal(timers.size, 0);
      assert.equal(listeners.size, 1);
      if (end === 'before') timer.cancel();
      document.hidden = false;
      for (const fn of listeners) fn();
      assert.equal(listeners.size, 0);
      assert.equal(calls, 0, 'visibility event does no rendering');
      if (end === 'resume') {
        step(0);
        if (repeat) step(340);
        assert.equal(calls, repeat ? 2 : 1);
        calls = 0;
      }
      timer.cancel();
      assert.equal(timers.size, 0);
      assert.equal(timer.active, false);
    }
  }
});
