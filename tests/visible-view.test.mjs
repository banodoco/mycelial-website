// The gate and the deck's opening share one definition of the visible screen (visibleView, visibleMiddle).
// Run: node --test tests/visible-view.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const deckHtml = readFileSync(new URL('../mycelial/index.html', import.meta.url), 'utf8');
const gateHtml = readFileSync(new URL('../mycelial/gate.html', import.meta.url), 'utf8');
const networkSource = readFileSync(new URL('../mycelial/dot-transitions.js', import.meta.url), 'utf8');

const snippet = (html) => {
  const start = html.indexOf('/* visible-view:begin');
  const end = html.indexOf('/* visible-view:end */');
  assert.ok(start >= 0 && end > start, 'visible-view block present');
  return html.slice(start, end).split('\n').map((line) => line.trim()).join('\n');
};

const load = (win) => {
  const context = vm.createContext({ ...win, Math });
  context.window = context;
  vm.runInContext(`${snippet(deckHtml)}\nthis.visibleView = visibleView; this.visibleMiddle = visibleMiddle;`, context);
  return context;
};

test('the gate and the deck carry the same definition', () => {
  assert.equal(snippet(gateHtml), snippet(deckHtml));
});

test('the visible screen is the visual viewport, not a large innerHeight', () => {
  // Chrome on an iPhone while loading: the page told 880, 738 on screen.
  const ios = load({ innerWidth: 430, innerHeight: 880, visualViewport: { width: 430, height: 738, scale: 1, offsetTop: 0, offsetLeft: 0 } });
  assert.deepEqual({ ...ios.visibleView() }, { x: 215, y: 369, w: 430, h: 738, top: 0, bottom: 738 });
  const offset = load({ innerWidth: 400, innerHeight: 800, visualViewport: { width: 400, height: 500, scale: 1, offsetTop: 40, offsetLeft: 0 } });
  assert.equal(offset.visibleView().y, 290);
  // Pinch zoom or no visual viewport: the layout viewport.
  const zoomed = load({ innerWidth: 400, innerHeight: 800, visualViewport: { width: 200, height: 400, scale: 2, offsetTop: 100, offsetLeft: 50 } });
  assert.equal(zoomed.visibleView().y, 400);
  assert.equal(load({ innerWidth: 400, innerHeight: 800 }).visibleView().y, 400);
});

test('the middle is re-read every call and glides to a change without a hop', () => {
  const vv = { width: 430, height: 880, scale: 1, offsetTop: 0, offsetLeft: 0 };
  const win = load({ innerWidth: 430, innerHeight: 880, visualViewport: vv });
  const middle = win.visibleMiddle(0.6);
  assert.equal(middle(0.016), 440); // the first read is taken as it is
  vv.height = 738; // the bars settle, with no event
  let at = 440, worst = 0;
  for (let i = 0; i < 40; i++) {
    const next = middle(1 / 60);
    worst = Math.max(worst, Math.abs(next - at));
    at = next;
  }
  assert.equal(at, 369);
  assert.ok(worst < 3, `largest step ${worst.toFixed(2)} px`);
  vv.height = 738.6; // sub-pixel noise is taken directly
  assert.equal(middle(1 / 60), 369.3);
});

test('the deck opening seats its mark from the shared definition', () => {
  assert.match(networkSource, /window\.deckView\?\.\(\)/);
  assert.match(networkSource, /window\.deckMiddle\?\.\(/);
  assert.match(deckHtml, /window\.deckView = visibleView;/);
  assert.match(deckHtml, /window\.deckMiddle = visibleMiddle;/);
});

const guardSnippet = (html) => {
  const start = html.indexOf('/* resize-guard:begin');
  const end = html.indexOf('/* resize-guard:end */');
  assert.ok(start >= 0 && end > start, 'resize-guard block present');
  return html.slice(start, end);
};

// Run the deck's real resize wiring with one visual viewport and no turn in flight.
const guardRig = ({ innerWidth, innerHeight, visualViewport }) => {
  const transactions = [], timers = [];
  const context = vm.createContext({
    innerWidth, innerHeight, visualViewport,
    performance: { now: () => 0 },
    setTimeout: (fn) => timers.push(fn),
    clearTimeout: () => { timers.length = 0; },
    resizeTimer: 0, turn: null, layoutGeneration: 0,
    paused: () => false,
    addEventListener: () => {},
    window: {
      visualViewport, deckNav: {},
      deckTransaction: (reason, nav, size) => transactions.push({ reason, size }),
    },
  });
  vm.runInContext(`${guardSnippet(deckHtml)}\nthis.fire = scheduleResize; this.settle = layoutViewport; this.pinch = pinchedOnly;`, context);
  return { context, transactions, timers, fire: context.fire, settle: context.settle, pinch: context.pinch };
};

test('a pinch-only visual viewport change is not a layout change', () => {
  // Pinched to 1.75x: the visual viewport is a window onto the page, and the page itself has not moved.
  const at = (scale) => ({ width: scale > 1 ? 200 : 400, height: scale > 1 ? 400 : 800, scale, offsetTop: 0, offsetLeft: 0, addEventListener: () => {} });
  const zoomed = guardRig({ innerWidth: 400, innerHeight: 800, visualViewport: at(1.75) });
  zoomed.fire();
  assert.equal(zoomed.transactions.length, 0, 'a pinch lays nothing out');
  assert.equal(zoomed.timers.length, 0, 'and schedules nothing later');
  assert.equal(zoomed.pinch(), true);

  // A phone's toolbar sliding while unzoomed still lays out once, at the size it settled on.
  const bar = at(1);
  const unzoomed = guardRig({ innerWidth: 400, innerHeight: 800, visualViewport: bar });
  unzoomed.context.innerHeight = bar.height = 738;
  unzoomed.fire();
  assert.equal(unzoomed.timers.length, 1);
  unzoomed.settle();
  assert.deepEqual(unzoomed.transactions, [{ reason: 'resize', size: '400x738 400x738' }]);

  // A layout viewport that really moved lays out even while zoomed.
  const turned = guardRig({ innerWidth: 400, innerHeight: 800, visualViewport: at(1.75) });
  turned.context.innerWidth = 800;
  turned.fire();
  turned.settle();
  assert.equal(turned.transactions.length, 1);

  // No visual viewport (a desktop) is never a pinch.
  const plain = guardRig({ innerWidth: 400, innerHeight: 800 });
  assert.equal(plain.pinch(), false);
});

test('a pinch cancels a debounce an earlier unzoomed change left pending', () => {
  // Astra's sequence: pinch to 2x, release through 1x, pinch to 1.7x — one frame apart. The 1x moment
  // schedules a resize debounce; the 1.7x pinch must cancel it, or the stale timer fires mid-pinch, lays the
  // page out and emits a resize transaction about nothing.
  const vv = { width: 400, height: 800, scale: 1, offsetTop: 0, offsetLeft: 0, addEventListener: () => {} };
  const rig = guardRig({ innerWidth: 400, innerHeight: 800, visualViewport: vv });
  for (const scale of [2, 1, 1.7]) {
    vv.scale = scale;
    vv.width = Math.round(400 / scale);
    vv.height = Math.round(800 / scale);
    rig.fire();
  }
  assert.equal(rig.timers.length, 0, 'the final pinch left no debounce pending');
  rig.timers.splice(0).forEach((fn) => fn()); // run anything that was still queued
  assert.equal(rig.transactions.length, 0, 'no resize transaction came of the pinch');
});

test('a debounce that fires after a pinch began lays nothing out', () => {
  // A visual-viewport-only difference schedules a debounce; a pinch then begins before it fires — its resize
  // event has not reached scheduleResize, so the timer itself must re-check the pinch before it lays out.
  const vv = { width: 400, height: 800, scale: 1, offsetTop: 0, offsetLeft: 0, addEventListener: () => {} };
  const rig = guardRig({ innerWidth: 400, innerHeight: 800, visualViewport: vv });
  vv.height = 700; // unzoomed, layout viewport unmoved
  rig.fire();
  assert.equal(rig.timers.length, 1, 'the difference scheduled a debounce');
  vv.scale = 1.5; // a pinch begins; no resize event has cleared the debounce
  rig.settle();
  assert.equal(rig.transactions.length, 0, 'a debounce that runs after a pinch began lays nothing out');
});
