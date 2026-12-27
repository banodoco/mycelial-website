import assert from 'node:assert/strict';
import test from 'node:test';
import { buildField, buildRealField, makeContributors, portraitsModule, THREE } from '../tools/test-portrait-harness.mjs';
import { packFace, unpackFace } from '../journey/chapters/owned/portrait-cells.js';

// Drive one browser idle period at a time, including timeout callbacks.
function idleQueue(t) {
  const queue = new Map();
  let id = 0;
  globalThis.requestIdleCallback = fn => { queue.set(++id, fn); return id; };
  globalThis.cancelIdleCallback = key => queue.delete(key);
  t.after(() => {
    delete globalThis.requestIdleCallback;
    delete globalThis.cancelIdleCallback;
  });
  return {
    get size() { return queue.size; },
    run(remaining = 0, didTimeout = true) {
      assert.equal(queue.size, 1, 'only one outstanding cell');
      const [[key, callback]] = queue;
      queue.delete(key);
      callback({ didTimeout, timeRemaining: () => remaining });
    },
  };
}

test('a remix prepares one cell per idle period and publishes only complete sheets', async t => {
  const idle = idleQueue(t);
  const field = buildField({ nodeCount: 4 });
  t.after(() => field.dispose());
  await flushImage();
  for (let i = 0; i < 4; i++) idle.run();
  assert.ok(await field.photosReady);
  const u = field.orbLayers[0].material.uniforms;
  const names = () => field.nodes.map(node => node.content.name);
  const before = names();
  const original = u.uMapA.value, incoming = u.uMapA2.value;
  assert.equal(idle.size, 0);
  field.setRemixWarming(true);
  field.setRemixWarming(true);
  idle.run(.2, false); // too little time left in this frame, defer the first cell
  idle.run(7, false);
  idle.run();
  field.setRemixWarming(false);
  assert.equal(idle.size, 0, 'leaving pauses the partial sheet');
  field.setRemixWarming(true);
  for (let i = 2; i < 8; i++) idle.run();
  assert.equal(idle.size, 0, 'two four-cell sheets, including the first two cells');
  assert.equal(u.uMapA.value, original);
  assert.equal(u.uMapA2.value, incoming);
  assert.deepEqual(names(), before);
  assert.equal(field.remix().arrangement, 1);
  assert.notEqual(u.uMapA2.value, incoming);
  assert.notEqual(u.uMapA2.value, u.uMapP2.value);
  assert.deepEqual(names(), before);
  assert.equal(field.remix(), null);
  assert.equal(idle.size, 0);
  field.tickSwap(2);
  assert.equal(u.uMapA.value, u.uMapA2.value);
  idle.run();
  assert.equal(field.remix().arrangement, 2, 'an early press finishes the current sheet');
  assert.equal(idle.size, 0);
  field.tickSwap(2);
  idle.run();
  field.dispose();
  assert.equal(idle.size, 0);
});

test('denied hover canvases preserve the right photo and retry on new input only', async t => {
  const idle = idleQueue(t);
  const field = buildField({ nodeCount: 4 });
  t.after(() => field.dispose());
  await flushImage();
  for (let i = 0; i < 4; i++) idle.run();
  assert.ok(await field.photosReady);
  const u = field.orbLayers[0].material.uniforms;
  const photo = u.uMapP.value, mix = u.uDeSepia.value;
  field.setFade(1);
  field.setMode('photo');
  field.setHover(1);
  const denied = t.mock.method(document, 'createElement', () => ({ getContext: () => null })).mock;
  field.update(.1, .1);
  assert.equal(u.uDeSepia.value, 0);
  assert.equal(u.uMapP.value, photo);
  assert.equal(denied.callCount(), 2, 'one scratch and one direct canvas');
  for (let i = 0; i < 30; i++) field.update(.03, 1 + .03 * i);
  assert.equal(denied.callCount(), 2);
  denied.restore();
  field.setSelected(1);
  field.update(.1, 2);
  assert.equal(u.uDeSepia.value, mix);
  assert.notEqual(u.uMapH.value, photo);
  assert.equal(u.uMapH.value.image.width, 512);
});

test('a failed remix cell discards the whole scratch canvas and never advances the deal', async t => {
  const idle = idleQueue(t);
  const field = buildField({ nodeCount: 4 });
  t.after(() => field.dispose());
  await flushImage();
  for (let i = 0; i < 4; i++) idle.run();
  assert.ok(await field.photosReady);
  const u = field.orbLayers[0].material.uniforms;
  const original = u.uMapP.value, incoming = u.uMapP2.value;
  const create = document.createElement;
  const sheets = [];
  let blocked = true;
  t.mock.method(console, 'warn', () => {});
  t.mock.method(document, 'createElement', tag => {
    const canvas = create(tag);
    const context = canvas.getContext('2d');
    let drawn = 0;
    context.drawImage = () => {
      if (++drawn === 2 && blocked) throw Error('failed image draw');
    };
    canvas.getContext = () => context;
    sheets.push({ canvas, count: () => drawn });
    return canvas;
  });
  field.setRemixWarming(true);
  for (let i = 0; i < 6; i++) idle.run();
  assert.equal(idle.size, 0, 'a failing canvas does not cause a retry loop');
  assert.equal(sheets[1].canvas.width, 0);
  assert.equal(field.remix(), null);
  assert.equal(sheets[2].canvas.width, 0);
  assert.equal(u.uMapP.value, original);
  assert.equal(u.uMapP2.value, incoming);
  blocked = false;
  assert.equal(field.remix().arrangement, 1);
  assert.equal(sheets.length, 4, 'the completed bust sheet survives both failures');
  assert.equal(sheets[3].count(), 4);
  assert.equal(u.uMapP2.value.image, sheets[3].canvas);
});

test('a context restored while an idle sheet is parked cannot publish erased cells', t => {
  const idle = idleQueue(t);
  const field = buildField({ nodeCount: 4, photosEnabled: false });
  t.after(() => field.dispose());
  const create = document.createElement;
  const canvases = [];
  t.mock.method(console, 'warn', () => {});
  t.mock.method(document, 'createElement', tag => {
    const canvas = Object.assign(new EventTarget(), create(tag));
    canvases.push(canvas);
    return canvas;
  });
  field.setRemixWarming(true);
  idle.run();
  field.setRemixWarming(false);
  canvases[0].dispatchEvent(new Event('contextlost'));
  canvases[0].dispatchEvent(new Event('contextrestored'));
  field.setRemixWarming(true);
  idle.run();
  assert.equal(idle.size, 0);
  assert.equal(canvases[0].width, 0);
  assert.equal(field.remix().arrangement, 1);
  assert.equal(field.orbLayers[0].material.uniforms.uMapA2.value.image, canvases[1]);
});

test('a procedural remix needs one sheet and explicit preparation drains partial work', async t => {
  const idle = idleQueue(t);
  const field = buildField({ nodeCount: 4, photosEnabled: false });
  t.after(() => field.dispose());
  assert.equal(await field.photosReady, false);
  field.setRemixWarming(true);
  for (let i = 0; i < 4; i++) idle.run();
  assert.equal(idle.size, 0);
  field.remix();
  const u = field.orbLayers[0].material.uniforms;
  assert.equal(u.uMapP2.value, u.uMapA2.value);
  field.tickSwap(2);
  idle.run();
  const uploaded = [];
  field.prepareRemix({ initTexture(texture) { uploaded.push(texture); } });
  assert.equal(idle.size, 0);
  field.remix();
  assert.equal(uploaded.length, 1);
  assert.equal(u.uMapA2.value, uploaded[0]);
});

function workerQueue(t) {
  const jobs = [];
  const original = Object.fromEntries(['Worker', 'OffscreenCanvas', 'createImageBitmap', '__runtimeBase', 'document'].map(
    name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  t.after(() => {
    for (const [name, descriptor] of Object.entries(original)) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });
  globalThis.OffscreenCanvas = class { getContext() {} };
  globalThis.createImageBitmap = async () => ({ close() {} });
  globalThis.Worker = class {
    constructor(url, options) { this.url = url; this.options = options; jobs.push(this); }
    postMessage(data) { this.data = data; }
    terminate() { this.closed = true; }
  };
  return jobs;
}

test('a packed page resolves its portrait worker against the release selected by its import map', t => {
  const jobs = workerQueue(t);
  globalThis.document = { ...globalThis.document, baseURI: 'https://example.test/preview/index.html?release=older' };
  const contributors = makeContributors(4);
  for (const [base, expected] of [
    ['./runtime/older/', 'https://example.test/preview/runtime/older/journey/chapters/owned/portrait-worker.js'],
    ['./', 'https://example.test/preview/journey/chapters/owned/portrait-worker.js'],
  ]) {
    globalThis.__runtimeBase = base;
    const takeBusts = portraitsModule.prepareBusts(contributors);
    assert.equal(typeof takeBusts, 'function');
    takeBusts();
    const job = jobs.at(-1);
    assert.equal(job.url.href, expected);
    assert.equal(job.options.type, 'module');
    assert.equal(job.closed, true);
  }
});

test('a late worker cannot publish into another arrangement or a disposed field', async t => {
  const jobs = workerQueue(t);
  const field = buildField({ nodeCount: 4, photosEnabled: false });
  t.after(() => field.dispose());
  field.setRemixWarming(true);
  assert.equal(jobs[0].data.busts.length, 4);
  assert.equal(field.remix().arrangement, 1, 'press can overtake a worker');
  assert.equal(jobs[0].closed, true);
  field.tickSwap(2);
  assert.equal(jobs.length, 2);
  let reads = 0;
  const reply = { data: { get bytes() { reads++; return new ArrayBuffer(4); }, width: 1, height: 1 } };
  jobs[0].onmessage(reply);
  assert.equal(reads, 0, 'stale rows never reach the texture constructor');
  assert.equal(jobs[1].closed, undefined);
  field.dispose();
  assert.equal(jobs[1].closed, true);
  jobs[1].onmessage(reply);
  assert.equal(reads, 0);
});

const flushImage = () => new Promise(resolve => setImmediate(resolve));
const rows = () => ({ data: { width: 2048, height: 256, bytes: new ArrayBuffer(2048 * 256 * 4) } });

test('boot uses an already painted bust sheet once, only for the actual node order', t => {
  const jobs = workerQueue(t);
  const contributors = makeContributors(4);
  const takeBusts = portraitsModule.prepareBusts(contributors);
  const reply = rows();
  jobs[0].onmessage(reply);
  const field = buildField({ contributors, photosEnabled: false, takeBusts });
  t.after(() => field.dispose());
  const first = field.orbLayers[0].material.uniforms.uMapA.value;
  assert.equal(first.image.data.buffer, reply.data.bytes);
  assert.equal(takeBusts(jobs[0].data.busts), null);
  const mismatch = portraitsModule.prepareBusts(contributors);
  const retire = t.mock.method(THREE.DataTexture.prototype, 'dispose').mock;
  jobs[1].onmessage(rows());
  const reversed = buildField({ contributors: contributors.slice().reverse(), photosEnabled: false, takeBusts: mismatch });
  t.after(() => reversed.dispose());
  assert.ok(reversed.orbLayers[0].material.uniforms.uMapA.value.isCanvasTexture);
  assert.equal(retire.callCount(), 1);
  assert.equal(retire.calls[0].this.image.data, null);
});

test('incomplete or late bust sheets never hold up the first frame', t => {
  const jobs = workerQueue(t);
  const contributors = makeContributors(4);
  for (const data of [null, { width: 1, height: 1, bytes: new ArrayBuffer(4) },
    { width: 2048, height: 256, bytes: new ArrayBuffer(4) }]) {
    const takeBusts = portraitsModule.prepareBusts(contributors);
    const job = jobs.at(-1);
    if (data) job.onmessage({ data });
    const field = buildField({ contributors, photosEnabled: false, takeBusts });
    t.after(() => field.dispose());
    assert.ok(job.closed);
    job.onmessage(rows());
    assert.ok(field.orbLayers[0].material.uniforms.uMapA.value.isCanvasTexture);
    assert.equal(takeBusts(job.data.busts), null);
  }
  globalThis.Worker = class { constructor() { throw new Error('blocked'); } };
  assert.equal(portraitsModule.prepareBusts(contributors), null);
});

test('procedural remixes release the old sheet once and leave only live hover placeholders', t => {
  const jobs = workerQueue(t);
  const contributors = makeContributors(4);
  const takeBusts = portraitsModule.prepareBusts(contributors);
  jobs[0].onmessage(rows());
  const field = buildField({ contributors, photosEnabled: false, takeBusts });
  const u = field.orbLayers[0].material.uniforms;
  const first = u.uMapA.value, glyphs = u.uMapB.value;
  let releases = 0;
  first.addEventListener('dispose', () => releases++);
  for (let i = 1; i <= 3; i++) {
    const previous = u.uMapA.value;
    field.remix();
    assert.equal(u.uMapA.value, previous);
    field.tickSwap(2);
    const current = u.uMapA.value;
    assert.notEqual(current, previous);
    assert.equal(releases, 1);
    assert.equal(first.image.data, null);
    if (previous.isCanvasTexture) assert.equal(previous.image.width, 0);
    assert.equal(u.uMapB.value, glyphs);
    for (const slot of [u.uMapA2, u.uMapP, u.uMapP2, u.uMapH, u.uMapH2]) assert.equal(slot.value, current);
    assert.equal(current.image.width, 2048);
  }
  field.dispose();
  assert.equal(releases, 1);
});

test('the first sheet follows a procedural remix that overtakes the image loader', async t => {
  const jobs = workerQueue(t);
  const field = buildField({ nodeCount: 4 });
  t.after(() => field.dispose());
  await flushImage();
  assert.equal(jobs[0].data.photos.length, 4);
  assert.equal(field.photosAvailable, false);
  const u = field.orbLayers[0].material.uniforms;
  const seen = new Set(field.approachTextures());
  assert.equal(field.nextApproachTexture(seen), null);
  assert.equal(field.remix().arrangement, 1);
  const retire = t.mock.method(THREE.DataTexture.prototype, 'dispose').mock;
  jobs[0].onmessage(rows());
  await flushImage();
  assert.equal(retire.callCount(), 1);
  assert.equal(retire.calls[0].this.image.data, null, 'release the discarded pixels immediately');
  assert.equal(field.photosAvailable, false);
  assert.notDeepEqual(jobs[0].data.photos, jobs[1].data.photos);
  jobs[1].onmessage(rows());
  assert.ok(await field.photosReady);
  assert.equal(field.swapping, true);
  field.setFade(1);
  field.setMode('photo');
  field.setHover(0);
  const priorHover = u.uMapH.value;
  field.update(.1, .1);
  assert.equal(u.uPhoto.value, 0, 'no photos over the outgoing placeholder names');
  assert.equal(u.uMapH.value, priorHover, 'do not paint the outgoing hover with a random identity');
  field.tickSwap(2);
  field.update(.1, .2);
  assert.ok(u.uPhoto.value > 0);
  const next = field.nextApproachTexture(seen);
  assert.equal(next, u.uMapA.value);
  seen.add(next);
  assert.equal(field.nextApproachTexture(seen), u.uMapP.value);
  assert.ok(field.photosAvailable);
  assert.equal(field.arrangement, 1);
});

test('compact faces preserve empty rows, step edges and selection-only pixels', () => {
  const hover = [0, 0, 0, 0, 0, 10, 0, 12, 14, 0, 18, 19, 122, 103, 1, 0];
  const pin = [0, 16, 0, 0, 0, 9, 2, 0, 15, 0, 18, 19, 122, 103, 1, 8];
  const packed = packFace(new Uint32Array([...hover, ...pin]), 4);
  const out = new Uint32Array(16).fill(255);
  for (const [i, values] of [hover, pin, hover].entries()) {
    unpackFace(packed, out, i === 1);
    for (let j = 0; j < 16; j++) assert.equal(out[j], values[(3 - Math.floor(j / 4)) * 4 + j % 4]);
  }
  const noise = new Uint32Array(2 * 128 * 128).fill(1, 128 * 128);
  assert.equal(packFace(noise, 128), null, 'stop when the browser perturbs every pixel');
});

test('only the settled current deal may warm its faces, and late packets cannot replace a new deal', async t => {
  const jobs = workerQueue(t);
  const field = buildField({ nodeCount: 4 });
  t.after(() => field.dispose());
  await flushImage();
  jobs[0].onmessage(rows());
  assert.ok(await field.photosReady);
  assert.equal(jobs.length, 1);
  field.setRemixWarming(true);
  await flushImage();
  jobs[1].onmessage(rows());
  jobs[1].onmessage(rows());
  await flushImage();
  assert.equal(jobs[2].data.hover.length, 4);
  assert.equal(jobs[2].data.cell, 512);
  field.setRemixWarming(false);
  assert.ok(jobs[2].closed);
  field.setRemixWarming(true);
  await flushImage();
  let stale = 0;
  const late = new Proxy([], { get() { stale++; } });
  jobs[2].onmessage({ data: late });
  const u = field.orbLayers[0].material.uniforms;
  const initial = u.uMapA.value;
  assert.equal(field.remix().arrangement, 1);
  assert.ok(jobs[3].closed);
  jobs[3].onmessage({ data: late });
  assert.equal(stale, 0);
  field.tickSwap(2);
  assert.notEqual(u.uMapA.value, initial);
  assert.equal(u.uMapH.value, u.uMapA.value);
  assert.equal(u.uMapH2.value, u.uMapA.value);
  field.dispose();
  assert.ok(jobs.at(-1).closed);
});

test('a same-turn return reuses completed faces, but changing the deal discards them', async t => {
  const jobs = workerQueue(t);
  const field = buildField({ nodeCount: 4 });
  t.after(() => field.dispose());
  await flushImage();
  jobs[0].onmessage(rows());
  assert.ok(await field.photosReady);
  field.setRemixWarming(true);
  await flushImage();
  jobs[1].onmessage(rows());
  jobs[1].onmessage(rows());
  await flushImage();
  jobs[2].onmessage({ data: Array(4).fill(null) });
  // Weak references cannot be cleared in the same JavaScript job.
  field.setRemixWarming(false);
  field.setRemixWarming(true);
  await flushImage();
  assert.equal(jobs.length, 3, 'no repeat worker for the current photos');
  field.setRemixWarming(false);
  assert.equal(field.remix().arrangement, 1);
  field.tickSwap(2);
  field.setRemixWarming(true);
  await flushImage();
  jobs[3].onmessage(rows());
  jobs[3].onmessage(rows());
  await flushImage();
  assert.equal(jobs[4].data.hover.length, 4);
  assert.notDeepEqual(jobs[4].data.hover, jobs[2].data.hover);
});

test('a late photo can still use a staggered upload on the same approach', async t => {
  const jobs = workerQueue(t);
  const field = buildField({ nodeCount: 4 });
  t.after(() => field.dispose());
  await flushImage();
  const seen = new Set(field.approachTextures());
  assert.equal(field.nextApproachTexture(seen), null);
  const reply = rows();
  jobs[0].onmessage(reply);
  assert.equal(await field.photosReady, true);
  const photo = field.nextApproachTexture(seen);
  assert.equal(photo.image.data.buffer, reply.data.bytes, 'no second copy on the page thread');
  assert.equal(photo.flipY, false);
  assert.equal(photo.generateMipmaps, true);
  assert.equal(photo.minFilter, THREE.LinearMipmapLinearFilter);
  assert.equal(photo.magFilter, THREE.LinearFilter);
  assert.equal(photo.colorSpace, THREE.SRGBColorSpace);
  assert.equal(photo, field.orbLayers[0].material.uniforms.uMapP.value);
  seen.add(photo);
  assert.equal(field.nextApproachTexture(seen), null);
});

test('discarding the first sheet settles readiness without letting a late reply through', async t => {
  const jobs = workerQueue(t);
  const field = buildField({ nodeCount: 4 });
  await flushImage();
  field.dispose();
  assert.equal(jobs[0].closed, true);
  assert.equal(await field.photosReady, false);
  jobs[0].onmessage(rows());
  assert.equal(field.photosAvailable, false);
});

test('a blocked worker switches to incremental painting, including future swaps', async t => {
  const idle = idleQueue(t);
  const jobs = workerQueue(t);
  const field = buildField({ nodeCount: 4 });
  t.after(() => field.dispose());
  await flushImage();
  assert.equal(jobs[0].data.photos.length, 4);
  jobs[0].onerror({ preventDefault() {} });
  await flushImage();
  for (let i = 0; i < 4; i++) {
    assert.equal(field.photosAvailable, false);
    idle.run();
  }
  assert.ok(await field.photosReady);
  field.setRemixWarming(true);
  assert.equal(jobs[0].closed, true);
  for (let i = 0; i < 8; i++) idle.run();
  assert.equal(idle.size, 0);
  field.remix();
  field.tickSwap(2);
  assert.equal(jobs.length, 1);
  assert.equal(idle.size, 1);
  field.dispose();
  assert.equal(idle.size, 0);
});

test('a partially painted first sheet can be cancelled without a worker', async t => {
  const idle = idleQueue(t);
  const field = buildField({ nodeCount: 4 });
  await flushImage();
  idle.run();
  assert.equal(idle.size, 1);
  field.dispose();
  assert.equal(idle.size, 0);
  assert.equal(await field.photosReady, false);
});

test('only changed masks or recomposed portraits upload all five visibility buffers', async t => {
  const { api } = await buildRealField({ width: 1280, height: 800 });
  t.after(() => api.dispose());
  const ids = [api.nodes[1].id, api.nodes[8].id];
  const scratch = api.worldOf(ids[0]);
  function checkPositions() {
    for (const node of api.nodes) {
      const first = api.nodes.find(other => other.id === node.id);
      assert.equal(api.indexOf(node.id), first.i);
      assert.equal(api.worldOf(node.id, scratch), scratch);
      assert.ok(scratch.equals(first.pos));
      assert.equal(api.radiusOf(node.id), first.size * .80);
      scratch.set(0, 0, 0);
      assert.ok(!first.pos.equals(scratch));
    }
    assert.equal(api.worldOf('missing', scratch), null);
  }
  checkPositions();
  const layers = [];
  api.group.traverse(obj => {
    if (obj.geometry?.attributes.aRailVis) layers.push(obj);
  });
  assert.equal(layers.length, 5);
  function checkMask(indices) {
    assert.deepEqual(api.railExcludedIndices, indices);
    return layers.map(({ geometry }) => {
      const { aNode, aRailVis } = geometry.attributes;
      assert.ok(aRailVis.array.every((v, i) => v === (indices.includes(Math.round(aNode.array[i])) ? 0 : 1)));
      return aRailVis.version;
    });
  }
  api.setRailExcluded(new Set(ids));
  const first = checkMask([1, 8]);
  api.setRailExcluded(new Set([ids[1], ids[0], 'unrelated']));
  assert.deepEqual(checkMask([1, 8]), first);
  assert.ok(api.recompose(390 / 844));
  checkPositions();
  api.setRailExcluded(ids);
  const resized = checkMask([1, 8]);
  api.setRailExcluded([]);
  assert.deepEqual(checkMask([]), resized.map(v => v + 1));
});
