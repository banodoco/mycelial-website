import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { compileForFrame, prepareGpuWarmup, prepareHeroGpu } from '../journey/boot/hero-gpu.js';
import { readFileSync } from 'node:fs';
import { loadPortraitSprite } from '../journey/chapters/owned/portrait-photo-loader.js';

// Three sets its current target before allocating the backing buffers.
// The first speculative bind can therefore change state even when it fails.
{
  const saved = {}, readBuffer = {};
  let bound = saved;
  const renderer = {
    getRenderTarget: () => bound,
    setRenderTarget(target) {
      bound = target;
      if (target === readBuffer) throw new Error('allocation failed');
    },
    compile() { assert.fail('compiling with an unbound target'); },
  };
  assert.throws(() => compileForFrame({ renderer, sceneTarget: readBuffer }, {}), /allocation failed/);
  assert.equal(bound, saved);
}

// Execute the shipped preparation closure with a controllable driver and
// timers. This checks behavior without needing a deliberately hung GPU.
const journey = readFileSync(new URL('../journey/journey.js', import.meta.url), 'utf8');
const start = journey.indexOf('  async function prepareGpu()');
// Include the compile marker passed to the subsequent rest queue.
const end = journey.indexOf('\n', journey.indexOf('  let preparedProperties = null;', start));
assert(start >= 0 && end > start);
const prepare = new Function('sceneApi', 'chapters', 'performance', 'prepareGpuWarmup', 'opts', 'NOWARM', 'RUNTIME_CHAPTER_IDS',
  journey.slice(start, end) + '\nreturn prepareGpu().then(() => preparedProperties);');
function rig(compileAsync, lateBoot = false) {
  const timers = new Map(), marks = [], warnings = [];
  let nextId = 0, renders = 0;
  const renderer = { getContext: () => ({}), compileAsync, properties: {},
    render: () => { renders++; } };
  mock.method(globalThis, 'setTimeout', (callback, ms) => {
    const id = ++nextId;
    timers.set(id, { callback, ms });
    return id;
  });
  mock.method(globalThis, 'clearTimeout', id => timers.delete(id));
  mock.method(console, 'warn', message => warnings.push(message));
  const promise = prepare({ renderer, scene: 'full', rendererName: 'hardware renderer' },
    { inspire: { group: 'next' }, owned: { portraits: { photosReady: new Promise(() => {}), prepareRemix() { throw new Error('optional remix must not gate startup'); } } } },
    { mark: name => marks.push(name) }, prepareGpuWarmup, { lateBoot }, false, ['inspire', 'owned']).finally(() => mock.restoreAll());
  return { promise, timers, marks, warnings, get renders() { return renders; } };
}
const compiled = [];
const normal = rig(async target => { compiled.push(target); });
assert.ok(await normal.promise, 'successful link marks its renderer generation');
assert.deepEqual(normal.marks, ['journey-gpu-ready'], 'unresolved portraits do not gate the intro');
assert.equal(normal.renders, 0, 'normal startup never runs hidden chapter draws');
assert.equal(normal.timers.size, 0, 'successful compile clears its deadline');
const late = rig(async target => { compiled.push(target); }, true);
await late.promise;
assert.deepEqual(compiled, ['full', 'next'], 'late boot leaves distant chapters to the idle queue');
// Late boot with scene-parented extraRoots (Inspire lipHolder) and lazy
// onBeforeCompile warmPrograms (Final/Manifesto) compiles them all at boot.
{
  const extraCompiled = [];
  const r = { getContext: () => ({}), compileAsync: async (t) => { extraCompiled.push(t); }, render: () => {} };
  await prepare({ renderer: r, scene: 'full', rendererName: 'hardware renderer' },
    { inspire: { group: 'next', extraRoots: ['lip'] }, final: { group: 'final', warmPrograms: ['p1', 'p2'] } },
    { mark() {} }, prepareGpuWarmup, { lateBoot: true }, false, ['inspire', 'final']);
  assert.deepEqual(extraCompiled, ['next', 'lip', 'p1', 'p2'], 'late boot compiles Inspire extraRoots and lazy onBeforeCompile warmPrograms');
}
let rejectLate;
const stalled = rig(() => new Promise((_, reject) => { rejectLate = reject; }));
await Promise.resolve();
const deadline = [...stalled.timers.values()][0];
assert(deadline.ms > 0 && deadline.ms <= 8000, 'shader preparation has a bounded deadline');
deadline.callback();
assert.equal(await stalled.promise, null, 'a timeout cannot claim coverage of hidden shaders');
assert.deepEqual(stalled.marks, ['journey-gpu-ready']);
assert.equal(stalled.renders, 0, 'timeout does not leave hidden render work running');
assert.equal(stalled.warnings.length, 1);
rejectLate(new Error('late driver failure'));
await new Promise(resolve => setImmediate(resolve));
assert.deepEqual(stalled.marks, ['journey-gpu-ready'], 'late failure does not publish readiness twice');
const degraded = rig(() => Promise.reject(new Error('compile failed')));
assert.equal(await degraded.promise, null, 'fallback frame draw does not cover hidden shaders');
assert.equal(degraded.renders, 1);
const changed = rig(() => { changed.renderer.properties = {}; });
assert.equal(await changed.promise, null, 'a new renderer cannot inherit program readiness');

// The hero's own warm-up (journey/boot/hero-gpu.js) gates the growth, so it
// a timeout can release it, but a failed compile needs a verified draw.
{
  const warned = [];
  const previousWarn = console.warn;
  console.warn = (message) => warned.push(message);
  try {
    const hung = { renderer: { compileAsync: () => new Promise(() => {}) } };
    assert.equal(await prepareHeroGpu(hung, { timeoutMs: 5 }), true,
      'a hung hero compile still releases the growth');
    assert.equal(warned.length, 1, 'and says so once');
    let draws = 0;
    const failing = { renderer: {
      compileAsync: () => Promise.reject(new Error('driver')),
      render: () => { draws++; },
    } };
    assert.equal(await prepareHeroGpu(failing, { timeoutMs: 1000 }), true);
    assert.equal(draws, 1, 'a successful draw verifies recovery from a failed compile');
    failing.renderer.render = () => { throw new Error('draw failed'); };
    await assert.rejects(prepareHeroGpu(failing), /draw failed/);
    assert.equal(await prepareHeroGpu({}), false, 'no renderer, nothing to prepare');
  } finally {
    console.warn = previousWarn;
  }
}

// The real loader must settle a hung request and ignore a later onload.
const previousImage = globalThis.Image;
let image;
globalThis.Image = class { constructor() { image = this; } };
try {
  const pending = loadPortraitSprite(5);
  await assert.rejects(pending, /timed out/);
  image.onload();
  await assert.rejects(pending, /timed out/);
  const loaded = loadPortraitSprite(50);
  image.onload();
  assert.equal((await loaded).sheet, image);
  const decoding = loadPortraitSprite(10);
  let finishDecode;
  image.decode = () => new Promise(resolve => { finishDecode = resolve; });
  image.onload();
  assert.equal((await decoding).sheet, image, 'a stalled decoder still releases a loaded portrait');
  finishDecode();
} finally {
  if (previousImage === undefined) delete globalThis.Image;
  else globalThis.Image = previousImage;
}

console.log('intro readiness: stalled and late shader/image preparation regressions passed, hero warm-up bounded');
