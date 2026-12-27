import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
const read = f => readFileSync(new URL('../mycelial/'+f, import.meta.url),'utf8');
const flowers=read('flowers.js'), stack=read('stack.js'), html=read('index.html');
const section=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+a.length);assert.ok(i>=0&&j>i);return s.slice(i,j)};
const expose=(code,b,result)=>{const c=vm.createContext(b);return {c,fn:vm.runInContext(code+'\n'+result,c)}};
const surface=section(flowers,'  const sizeCanvas =','  const html =');
test('a same-size re-entry preserves the existing bitmap and skips the old size for a fresh layout', () => {
  const { fn, owner, canvas, c } = surfaces();
  const writes = [];
  for (const key of ['width', 'height']) {
    let value = canvas[key];
    Object.defineProperty(canvas, key, {
      get: () => value,
      set: next => { writes.push([key, next]); value = next; },
    });
  }
  assert.equal(fn.claimSurface(owner, false), true);
  assert.deepEqual(writes, []);
  fn.claimSurface(owner);
  fn.claimSurface(owner);
  assert.deepEqual(writes, [['width', 780], ['height', 1340]]);
  fn.parkSurface(owner);
  fn.parkSurface(owner);
  assert.deepEqual(writes.slice(2), [['width', 1], ['height', 1]]);
  for (const bucket of [...c.lvDim, ...c.lvLit]) {
    assert.equal(bucket.length, 0);
    assert.equal(bucket.values.length, 0);
  }
});
function surfaces() {
  let on = false, live = true;
  const owner = { isCurrent: () => live };
  const canvas = { style: { opacity: '0' }, width: 1, height: 1 };
  const bucket = () => ({ length: 1, values: [27, 38] });
  const f = expose(surface, {
    canvas, slide: { classList: { contains: () => on } }, W: 390, H: 670, dpr: 2,
    lvDim: [bucket()], lvLit: [bucket()],
  }, '({claimSurface,parkSurface})');
  return { ...f, owner, canvas, on: v => { on = v; }, live: v => { live = v; } };
}
test('return explicitly restores canvas visibility and resolution, retaining its node',()=>{const f=surfaces();assert.equal(f.fn.claimSurface(f.owner),true);assert.equal(f.canvas.style.opacity,'1');assert.equal(f.canvas.width,780);assert.equal(f.canvas.height,1340)});
test('departure releases pixels only after its own fade, not after a newer claim',()=>{const f=surfaces();f.fn.claimSurface(f.owner);f.fn.parkSurface(f.owner);assert.equal(f.canvas.width*f.canvas.height,1);const next={isCurrent:()=>true};f.fn.claimSurface(next);assert.equal(f.fn.parkSurface(f.owner),false);assert.equal(f.canvas.width,780)});
test('an active slide cannot lose its bitmap to departure cleanup',()=>{const f=surfaces();f.fn.claimSurface(f.owner);f.on(true);assert.equal(f.fn.parkSurface(f.owner),false);assert.equal(f.canvas.width,780)});
test('obsolete callbacks cannot claim or park a newer visible surface',()=>{const f=surfaces();f.fn.claimSurface(f.owner);f.live(false);assert.equal(f.fn.claimSurface(f.owner),false);assert.equal(f.fn.parkSurface(f.owner),false)});
const start=section(flowers,'  const start = (ctx = entryCtx)','  let frameRecoveredFor');
function loop(extra={}){let scheduled=0;const ctx={isCurrent:()=>true};const f=expose(start,{raf:0,running:true,entryCtx:ctx,surfaceLost:false,surfaceParked:false,still:false,document:{hidden:false,getElementById:()=>null},window:{deckStill:()=>false,deckNow:()=>1},requestAnimationFrame:()=>++scheduled,tick(){},...extra},'start');return{...f,ctx,count:()=>scheduled}}
test('flowers can restart a running flag with no scheduled animation frame',()=>{const f=loop();f.fn(f.ctx);f.fn(f.ctx);assert.equal(f.count(),1)});
for(const mode of ['surfaceLost','surfaceParked'])test('flowers does not spin a loop while '+mode,()=>{const f=loop({[mode]:true});f.fn(f.ctx);assert.equal(f.count(),0)});
test('a stale visit cannot schedule a flowers loop',()=>{const f=loop();f.fn({isCurrent:()=>false});assert.equal(f.count(),0)});
const recovery=section(flowers,'  const recoverFrame =','  const stop =');
test('draw failure recovers once without resetting scene clock or layout',()=>{let draws=0,restarts=0,stops=0;const ctx={isCurrent:()=>true},canvas={width:780},bins=[[1,2],[3]];const f=expose(recovery,{entryCtx:ctx,stop(){stops++},window:{deckReportSceneFault(){}},frameRecoveredFor:null,surfaceLost:false,canvas,lvDim:bins,lvLit:[],draw(){draws++},labels(){},start(){restarts++}},'recoverFrame');f.fn(ctx,Error('one'));f.fn(ctx,Error('two'));assert.equal(draws,1);assert.equal(restarts,1);assert.equal(stops,2);assert.ok(bins.every(x=>!x.length))});
const prepare=section(flowers,'    prepareReturn(ctx) {','    snapshot(ctx) {');
test('invalidated snapshot prepares a complete return; it does not launch a new entrance',()=>{let claims=0,started=0,draws=0;const ctx={isCurrent:()=>true,defer(){}},cl={add(){}};const f=expose('const api={'+prepare+'snapshot(){return {valid:true}}};',{end7(){},stop(){},retained:false,retainedSnapshot:null,ta:7.5,off:.9,END:3,reset(){},entryCtx:null,layout:()=>true,claimSurface(){claims++},root:{classList:cl},html:{classList:cl},draw(){draws++},labels(){},coreOwner:null,coreHeld:false,preparedReturn:null,begin(){started++}},'api');assert.equal(f.fn.prepareReturn(ctx).valid,true);assert.equal(started,0);assert.equal(draws,1);assert.equal(f.c.ta,6.6);assert.equal(f.c.off,0);assert.equal(f.c.coreOwner,ctx);assert.equal(f.c.coreHeld,true);assert.equal(claims,1)});
test('obsolete return preparation leaves the scene alone',()=>{let writes=0;const f=expose('const api={'+prepare+'snapshot(){return {valid:true}}};',{end7(){writes++},stop(){writes++}},'api');assert.equal(f.fn.prepareReturn({isCurrent:()=>false}),null);assert.equal(writes,0)});
const media=section(stack,'  const mayPlay =','  const recoverFrame =');
test('poster-only policy prevents stack play even with a decoded desktop video',()=>{let plays=0;const f=expose(media,{window:{deckStackPosterOnly:()=>true},current:()=>true,activeCtx:{},slide:{classList:{contains:()=>true}},running:true,paused:false,motionBlocked:()=>false,build:null,playRequest:null,video:{paused:true,getAttribute:()=>true,play(){plays++}}},'play');f.fn();assert.equal(plays,0)});
test('loader checks the same desktop-only policy both before and after async loading',()=>{assert.match(stack,/<video data-stack-preview/);assert.equal((html.match(/video\.hasAttribute\('data-stack-preview'\) && stackPosterOnly\.matches/g)||[]).length,2);assert.match(stack,/video\.removeAttribute\('src'\); video\.dataset\.src/)});
test('poster-only preview keeps a fixed playhead rather than the old desktop time',()=>{const f=expose(section(stack,'  const stepHead =','  // ---- Clock'),{window:{deckStackPosterOnly:()=>true},video:{currentTime:12},SPAN:14,headF:null,shownSec:-1,placeHead(){},timeEl:{},fmt:v=>v},'stepHead');f.fn();assert.equal(f.c.headF,0);assert.equal(f.c.timeEl.textContent,'0 / 14')});
test('copy rendering and stack/Flowers transition timing are not rewritten',()=>{assert.doesNotMatch(flowers,/deckCopy\.(show|retire|paint)/);assert.match(flowers,/const BACK7 = 2\.2/);assert.match(stack,/const FROM5 = \{ a: \{ 0: \[0.05, 1.3\]/)});

test('font and viewport changes invalidate snapshot geometry, not retained scene ownership',()=>{const f=expose(section(flowers,'  const invalidateReturnGeometry =','  const restore ='),{retained:true,retainedSnapshot:{},window:{deckOnResize(){}},document:{fonts:{addEventListener(){}}}},'invalidateReturnGeometry');f.fn();assert.equal(f.c.retained,true);assert.equal(f.c.retainedSnapshot,null)});

test('flowers skips expired launches after a long interruption and continues at the correct index', () => {
  const timing = section(flowers, '  const LAUNCH =', '  // People who could');
  const ensure = section(flowers, '  const ensure =', '  const layout =');
  const { fn } = expose(timing + `
    const WINDOW = 64, core = {};
    let appBase = 0, apps = [];
    const makeApp = n => apps.push(n);
  ` + ensure, {}, '({ visit(t) { ensure(t); return apps; }, launchAt })');
  assert.equal(fn.visit(0).length, 0);
  assert.deepEqual([...fn.visit(40)], Array.from({ length: 35 }, (_, i) => i));
  const recent = fn.visit(600);
  assert.equal(recent.length, 64);
  const last = recent.at(-1);
  assert.ok(fn.launchAt(last) <= 600.05 && fn.launchAt(last + 1) > 600.05);
  assert.equal(fn.visit(fn.launchAt(last + 1)).at(-1), last + 1);
});

function sceneLoop(scene) {
  const isCore = scene === 'core';
  const loop = section(isCore ? read('core.js') : flowers, '  let ambientFrame =', '  const start =');
  const ctx = { terminal: false, isCurrent: () => true };
  let clock = 100, seconds = 0, draws = 0, labels = 0, next;
  const { c, fn } = expose(loop, {
    loop: 1, entryCtx: ctx, running: true, frameRaf: 0, raf: 0, last: clock,
    window: { deckNow: () => clock }, pulses: [], ta: 1, back7: null, crossing: null,
    slide: { classList: { contains: () => false } },
    requestAnimationFrame(fn) { next = fn; return 1; },
    draw() { draws++; }, labels() { labels++; }, advance(dt) { seconds += dt; },
    step7(dt) { seconds += dt; return true; }, recoverFrame(_, error) { throw error; },
  }, isCore ? 'ctx => frameLoop(1, ctx)' : 'ctx => requestAnimationFrame(t => tick(ctx, t))');
  fn(ctx);
  return { ctx, c, frame(ms) { clock = 100 + ms * 2; next(ms); }, counts: () => ({ seconds, draws, labels }) };
}

test('Core advances behind the editor and paints on the first visible frame', () => {
  const f = sceneLoop('core');
  f.c.ta = -.5;
  f.frame(30);
  f.c.ta = 1;
  f.c.slide.classList.contains = name => name === 'dt-await';
  f.frame(60);
  assert.equal(f.counts().draws, 0);
  f.c.slide.classList.contains = () => false;
  f.frame(100);
  assert.equal(f.counts().draws, 1);
  assert.ok(Math.abs(f.counts().seconds - .2) < 1e-8);
});

test('Flowers keeps the release clock running while the last return pose is held', () => {
  const f = sceneLoop('flowers');
  f.c.back7 = {};
  f.frame(25);
  f.c.ta = 0;
  f.frame(50);
  f.frame(75);
  assert.equal(f.counts().draws, 1);
  assert.equal(f.counts().labels, 1);
  assert.ok(Math.abs(f.counts().seconds - .15) < 1e-8);
});

for (const scene of ['core', 'flowers']) {
  test(scene + ' limits ambient painting to 30 Hz without losing time or slowing handoffs', () => {
    const f = sceneLoop(scene);
    for (let i = 0; i < 120; i++) f.frame(i * 1000 / 120 + 1);
    assert.equal(f.counts().draws, 120);
    f.ctx.terminal = true;
    for (let i = 120; i < 240; i++) f.frame(i * 1000 / 120 + 1);
    assert.equal(f.counts().draws, 150);
    if (scene === 'flowers') assert.equal(f.counts().labels, 150);
    f.frame(3000); // A delayed callback includes the full interval on the 2× deck clock.
    assert.ok(Math.abs(f.counts().seconds - 6) < 1e-8);
    assert.equal(f.counts().draws, 151);
    if (scene === 'core') f.c.pulses.push({ interactive: true });
    else f.c.back7 = {};
    f.frame(3008);
    f.frame(3016);
    assert.equal(f.counts().draws, 153);
    f.ctx.isCurrent = () => false;
    f.frame(3100);
    assert.equal(f.counts().draws, 153);
  });
}

const opening = section(flowers, '  const FONT_WAIT =', '  const quiet =');
function pendingFonts() {
  let fontsIn, deadline = null, on = true, live = true;
  const disposers = [], started = [];
  const ctx = { isCurrent: () => live, defer: fn => disposers.push(fn) };
  const painted = [];
  const f = expose(opening, {
    html: { classList: { contains: () => false } }, slide: { classList: { contains: () => on } },
    document: { fonts: { ready: new Promise(r => { fontsIn = r; }) } },
    setTimeout: (fn, ms) => { deadline = { fn, ms }; return 1; }, clearTimeout: () => { deadline = null; },
    entryCtx: null, layout: () => { painted.push('layout'); return true; },
    draw() { painted.push('draw'); }, labels() { painted.push('labels'); },
  }, '({ whenOpen, leave() { gen++; } })');
  f.fn.whenOpen(ctx, c => { started.push(c); f.c.entryCtx = c; });
  return { ...f, ctx, started, painted, disposers, deadline: () => deadline, live: v => live = v,
    fonts: async () => { fontsIn(); await new Promise(r => setImmediate(r)); } };
}

test('stalled fonts start flowers at the deadline; late fonts repaint it once without replaying the entry', async () => {
  const f = pendingFonts();
  assert.equal(f.deadline().ms, 1000);
  f.deadline().fn();
  assert.deepEqual(f.started, [f.ctx]);
  assert.deepEqual(f.painted, []);
  await f.fonts();
  assert.equal(f.started.length, 1);
  assert.deepEqual(f.painted, ['layout', 'draw', 'labels']);
});

test('late fonts leave a visit that ended after the deadline alone', async () => {
  const f = pendingFonts();
  f.deadline().fn();
  f.live(false);
  await f.fonts();
  assert.deepEqual(f.painted, []);
});

test('fonts that arrive first start flowers once and cancel the deadline', async () => {
  const f = pendingFonts(), { fn } = f.deadline();
  await f.fonts();
  assert.equal(f.deadline(), null);
  fn();
  assert.equal(f.started.length, 1);
  assert.deepEqual(f.painted, []);
});

for (const [name, end] of [['aborted', f => f.disposers.forEach(d => d())], ['superseded', f => f.fn.leave()], ['stale', f => f.live(false)]]) {
  test(`neither fonts nor the deadline start an ${name} visit`, async () => {
    const f = pendingFonts(), { fn } = f.deadline();
    end(f);
    fn();
    await f.fonts();
    assert.equal(f.started.length, 0);
  });
}

const completion = section(flowers, '  let entryCtx = null, reverseCtx', '  // ---- Coming and going')
  + section(flowers, '  const begin =', '  // From slide 7: carry');
function entry({ laid = true, lost = false } = {}) {
  const results = [], ctx = { isCurrent: () => true, direct: true };
  const f = expose(completion, {
    surfaceLost: lost, layout: () => laid, motionOff: () => true, ta: 0, END: 2.2,
    root: { classList: { add() {} } }, draw() {}, labels() {}, start() {},
  }, '({ begin, pend(ctx, resolve) { entryDone = { ctx, resolve }; } })');
  f.fn.pend(ctx, v => results.push(v));
  f.fn.begin(ctx);
  return { ...f, results };
}

test('a flowers layout failure reports failed, never completed', () => {
  assert.deepEqual(entry({ laid: false }).results, ['failed']);
});
test('a lost flowers surface holds its entry until the surface returns', () => {
  assert.deepEqual(entry({ lost: true }).results, []);
  assert.deepEqual(entry().results, ['completed']);
});

const rest = section(flowers, "  canvas.addEventListener('contextlost'", '  // A layout change invalidates')
  + section(flowers, '  const atRest =', '  window.deckRegisterScene([7]');
function resting() {
  let on = true;
  const handlers = {}, canvas = { width: 780, height: 1340, addEventListener: (type, fn) => { handlers[type] = fn; } };
  const f = expose(rest, {
    canvas, slide: { classList: { contains: () => on } }, surfaceLost: false, surfaceParked: false,
    entryCtx: { isCurrent: () => true }, back7: null, from: null, ta: 3, off: 0, END: 2.2,
    claimSurface() {}, draw() {}, labels() {}, finishEntry() {}, start() {}, stop() {},
  }, 'atRest');
  return { ...f, canvas, handlers, faults: () => [...f.fn()], on: v => on = v };
}

test('a settled flowers picture is faulted while its context is lost, and clean once restored', () => {
  const f = resting();
  assert.deepEqual(f.faults(), []);
  f.handlers.contextlost();
  assert.deepEqual(f.faults(), ['flowers canvas context lost']);
  f.handlers.contextrestored();
  assert.deepEqual(f.faults(), []);
});

test('a parked flowers bitmap is a fault only on screen', () => {
  const f = resting();
  f.c.surfaceParked = true; f.canvas.width = f.canvas.height = 1;
  assert.deepEqual(f.faults(), ['flowers canvas collapsed']);
  f.on(false);
  assert.deepEqual(f.faults(), []);
});
