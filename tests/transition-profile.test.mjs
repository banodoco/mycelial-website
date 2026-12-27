import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { observeJourney, observeDeck, visitJourney, visitDeck } from '../tools/profile-visits.mjs';
import { allDestinations, browserMetrics, browserWork, contentionTimer, distribution, longFrameReader, trackProfileErrors, visitTimings, withDeadline } from '../tools/transition-profile.mjs';

test('browser counters report milliseconds per callback and detect missing or reset values', async () => {
  const cdp = { send: async command => {
    assert.equal(command, 'Performance.getMetrics');
    return { metrics: [
      { name: 'ScriptDuration', value: 2.06 },
      { name: 'LayoutDuration', value: .0018 },
      { name: 'RecalcStyleDuration', value: .0258 },
    ] };
  } };
  const a = { ScriptDuration: 2, LayoutDuration: .001, RecalcStyleDuration: .023 };
  const b = await browserMetrics(cdp);
  assert.deepEqual(browserWork(a, b, 5), { scriptMsPerFrame: 12, styleMsPerFrame: .56, layoutMsPerFrame: .16 });
  assert.throws(() => browserWork(a, b, 0), /frame/);
  assert.throws(() => browserWork(b, a, 5), /ScriptDuration/);
  assert.throws(() => browserWork({ ...a, LayoutDuration: undefined }, b, 5), /LayoutDuration/);
});

test('caught jump failures also invalidate the measurement', () => {
  const listeners = {};
  const errors = trackProfileErrors({ on(name, fn) { listeners[name] = fn; } });
  const send = (type, text) => listeners.console({ type: () => type, text: () => text });
  send('warning', 'Slow frame');
  send('error', 'Failed to load resource: net::ERR_ABORTED');
  assert.deepEqual(errors, []);
  send('error', '[journey] the jump did not launch');
  listeners.pageerror(new Error('Uncaught'));
  assert.deepEqual(errors, ['[journey] the jump did not launch', 'Uncaught']);
});

test('resource notices omit keys, retries, third-party loads and aborted requests', t => {
  const listeners = {}, notices = [];
  t.mock.method(console, 'warn', (...args) => notices.push(args.join(' ')));
  const errors = trackProfileErrors({ on(name, fn) { listeners[name] = fn; } }, 'https://example.test');
  const mock = { status: () => 404, url: () => 'https://example.test/clip.mp4?key=private' };
  listeners.response(mock);
  listeners.response(mock);
  listeners.response({ ...mock, status: () => 200 });
  listeners.response({ ...mock, url: () => 'https://other.test/clip.mp4' });
  listeners.requestfailed({ ...mock, failure: () => ({ errorText: 'net::ERR_ABORTED' }) });
  listeners.requestfailed({ ...mock, failure: () => ({ errorText: 'net::ERR_CONNECTION_REFUSED' }) });
  assert.deepEqual(errors, []);
  assert.deepEqual(notices, ['Check profile resource 404 /clip.mp4', 'Check profile resource failed /clip.mp4']);
});

for (const size of [7, 11]) {
  test(`the ${size}-view profile measures every ordered pair exactly once`, () => {
    const views = Array.from({ length: size }, (_, i) => i + 1);
    const route = allDestinations(views);
    const expected = new Set(views.flatMap(from => views.filter(to => to !== from).map(to => [from, to].join('/'))));
    let previous = views[0];
    for (const to of route) {
      assert.ok(expected.delete([previous, to].join('/')), `unexpected pair ${previous} → ${to}`);
      previous = to;
    }
    assert.equal(expected.size, 0);
    assert.equal(previous, views[0]);
  });
}

test('callback gaps use the nearest rank, including one-frame jumps and a strict 50 ms threshold', () => {
  assert.equal(distribution([]), null);
  assert.deepEqual(distribution([50]), { frames: 1, p50: 50, p95: 50, p99: 50, max: 50, over50ms: 0 });
  assert.equal(distribution([4145.6 - 4095.6, 50.001]).over50ms, 1);
  assert.deepEqual(distribution([125.3, ...Array(18).fill(16), 50.1]),
    { frames: 20, p50: 16, p95: 50.1, p99: 125.3, max: 125.3, over50ms: 2 });
});

test('arrival and dwell preserve wall time, including overshoot and rest-only samples', () => {
  assert.deepEqual(visitTimings([155, 155, 3660.2]), { arrivalMs: 0, dwellMs: 3505.2 });
  assert.deepEqual(visitTimings([72.4, 2783.3, 3543.8]), { arrivalMs: 2710.9, dwellMs: 760.5 });
  assert.throws(() => visitTimings([3, 1, 5]), /Invalid/);
});

// Use the browser callbacks exactly as Playwright receives them, including
// the isolated page scope and the application's synchronous completion path.
function pageClock(observe, visit) {
  let t = 0;
  const events = {};
  const window = { journey: { atRest: true, chapter: 'mission', p: 0, scroll: { rate: 0 } } };
  const document = { querySelector: () => null };
  window.history = { state: { deckSlide: 1 }, length: 1 };
  window.location = { href: 'https://example.test/deck/?key=private', hash: '' };
  const env = {
    history: window.history, location: window.location,
    window, document, performance: { now: () => t, setResourceTimingBufferSize() {} },
    addEventListener(type, fn, capture) { events[type] = { fn, capture }; },
    requestAnimationFrame(fn) {
      t += 20;
      assert.ok(t < 6000, 'test visit should finish');
      window.tick?.(t);
      fn(t);
    },
  };
  runInNewContext('(' + observe + ')()', env);
  return { window, document, events, run: runInNewContext('(' + visit + ')', env) };
}

test('a rest visit counts motion from the very first gap and rejects a recovered context', async () => {
  const { window, events, run } = pageClock(observeJourney, visitJourney);
  window.tick = t => {
    window.journey.atRest = t !== 40;
    window.journey.p = t === 40 ? .05 : 0;
    window.journey.scroll.rate = t === 40 ? .03 : 0;
  };
  const args = { chapter: 'rest', dwellMs: 100, cameraOnly: true };
  const { gaps, flight, restCheck } = await run(args);
  assert.equal(flight, 0);
  assert.deepEqual({ ...restCheck }, { samples: gaps.length, active: 1, moving: 1, peakRate: .03, maxOffset: .05 });
  assert.equal(events.webglcontextlost.capture, true);
  events.webglcontextlost.fn();
  events.webglcontextrestored.fn();
  await assert.rejects(run(args), /WebGL context changed/);
});

test('redirects need a real first leg and a subsequent callback, even on an instant return', async () => {
  const args = { chapter: 'final', via: 'manifesto', dwellMs: 0, cameraOnly: true };
  for (const inFlight of [true, false]) {
    const { window, run } = pageClock(observeJourney, visitJourney);
    const j = window.journey;
    j.chapter = 'final';
    j.flyTo = id => {
      j.cameraAtRest = id === 'final' || !inFlight;
      if (j.cameraAtRest) j.chapter = id;
    };
    const { gaps, flight, redirect } = await run(args);
    assert.equal(redirect.inFlight, inFlight);
    assert.equal(redirect.atMs, 300);
    assert.equal(gaps[redirect.index], 20);
    assert.equal(flight, redirect.index + 1);
  }
  const { window, run } = pageClock(observeJourney, visitJourney);
  window.journey.chapter = 'final';
  window.journey.flyTo = () => {};
  await assert.rejects(run(args), /did not start/);
});

test('a resize that forces a deck landing cannot count as a completed turn', async () => {
  const { window, document, events, run } = pageClock(observeDeck, visitDeck);
  window.deckNav = { generation: 1, to: 0, terminal: true };
  const transaction = events['deck-transaction'].fn;
  transaction({ detail: { reason: 'finish', generation: 1, success: true } });
  document.querySelector = () => ({ click() {
    window.deckNav = { generation: 2, to: 1, terminal: true };
    transaction({ detail: { reason: 'resize', generation: 2, success: true } });
  } });
  await assert.rejects(run({ from: 1, to: 2, dwellMs: 0 }), /Forced endpoint/);
});

test('deck jumps use progress stops, verify clean URLs and reject extra history entries', async () => {
  for (const fault of [null, 'history', 'fragment', 'query', 'saved', 'second turn']) {
    const { window, document, events, run } = pageClock(observeDeck, visitDeck);
    window.deckNav = { generation: 1, to: 0, terminal: true };
    const slides = [{}, {}, { matches: s => s === '[data-settled]:not([inert])' }];
    const jump = { click() {
      window.deckNav = { generation: fault === 'second turn' ? 3 : 2, to: 2, terminal: true };
      events['deck-transaction'].fn({ detail: { reason: 'finish', generation: window.deckNav.generation, success: true } });
      if (fault !== 'saved') window.history.state.deckSlide = 3;
      if (fault === 'history') window.history.length++;
      if (fault === 'fragment') window.location.hash = '#3';
      if (fault === 'query') window.location.href = 'https://example.test/deck/';
    } };
    document.querySelectorAll = s => s === '.progress-stop' ? [null, null, jump]
      : s === '.slide.on' ? [slides[2]] : slides;
    const visit = run({ from: 1, to: 3, dwellMs: 40 });
    if (fault === 'second turn') {
      await assert.rejects(visit, /Unexpected navigation/);
      continue;
    }
    const data = await visit;
    assert.equal(data.clean, !fault);
    assert.equal(data.flight, 1);
    assert.equal(data.handlerMs, 0);
    assert.doesNotMatch(JSON.stringify(data), /private/);
  }
});

test('older deck comparisons can still visit a slide by inbound link', async () => {
  const { window, document, events, run } = pageClock(observeDeck, visitDeck);
  const active = { matches: () => true };
  document.querySelectorAll = s => s === '.slide.on' ? [active] : [{}, {}, active];
  window.deckNav = { generation: 1, to: 0, terminal: true };
  window.tick = t => {
    if (t !== 60) return;
    assert.equal(window.location.hash, '#3');
    window.history.state.deckSlide = 3;
    window.deckNav = { generation: 2, to: 2, terminal: true };
    events['deck-transaction'].fn({ detail: { reason: 'finish', generation: 2, success: true } });
  };
  const data = await run({ from: 1, to: 3, dwellMs: 40, legacyFragments: true });
  assert.equal(data.clean, true);
  assert.equal(data.handlerMs, null);
  assert.equal(data.flight, 2);
});

test('continuous load spans commands and reports only the work inside each visit', async () => {
  let now = 0, tick = null;
  const page = {
    evaluateHandle(fn, opts) {
      return runInNewContext('(' + fn + ')(opts)', {
        opts, performance: { now: () => now++ },
        setInterval(run, ms) { assert.equal(ms, 180); assert.equal(tick, null); tick = run; return 42; },
        clearInterval(id) { assert.equal(id, 42); tick = null; },
      });
    },
  };
  assert.equal(await contentionTimer(page, 0), null);
  const start = await contentionTimer(page, 18);
  assert.equal(tick, null);
  const stop = start();
  tick();
  assert.equal(stop().tasks, 1);
  assert.equal(tick, null);
  const sample = await contentionTimer(page, 18, true);
  tick();
  const first = sample();
  tick(); tick();
  assert.deepEqual({ ...first() }, { tasks: 2, elapsedMs: 38 });
  tick();
  const next = sample();
  tick();
  assert.deepEqual({ ...next() }, { tasks: 1, elapsedMs: 19 });
});

test('a stalled page is reported with the route even if no further callback fires', async () => {
  await assert.rejects(withDeadline(new Promise(() => {}), 'Mission to Ownership', 1), /Mission to Ownership/);
  assert.equal(await withDeadline(Promise.resolve(42), 'done', 5000), 42);
});

test('long frames are opt-in, bounded, attributed by start time and drained between visits', async () => {
  assert.equal(await longFrameReader(null, false), undefined);
  let emit, pending = [];
  const page = {
    evaluateHandle(fn) {
      const read = runInNewContext('(' + fn + ')()', {
        requestAnimationFrame: done => done(),
        PerformanceObserver: class {
          static supportedEntryTypes = ['long-animation-frame'];
          constructor(callback) { emit = entries => callback({ getEntries: () => entries }); }
          observe({ type }) { assert.equal(type, 'long-animation-frame'); }
          takeRecords() { return pending.splice(0); }
        },
      });
      return { evaluate: (call, args) => call(read, args) };
    },
  };
  const collect = await longFrameReader(page, true);
  const entry = (startTime, duration) => ({
    startTime, duration, blockingDuration: duration - 50, styleAndLayoutStart: startTime + 40,
    scripts: [10, 7, 30, 8].map(ms => ({
      sourceURL: 'https://example.test/one/two.js?query=private', sourceFunctionName: 'draw',
      duration: ms, forcedStyleAndLayoutDuration: ms / 2,
    })),
  });
  emit([entry(0, 60), entry(20, 80), entry(90, 110), ...Array.from({ length: 5 }, (_, i) => entry(210 + 80 * i, 70))]);
  pending.push(entry(700, 80), entry(900, 110));
  const { travel, dwell } = await collect([100, 700, 900]);
  assert.equal(travel.count, 6);
  assert.equal(travel.blockingMs, 160);
  assert.equal(travel.longest.length, 5);
  assert.equal(travel.longest[0].atMs, -10);
  assert.equal(travel.longest[0].renderTailMs, 70);
  assert.equal(travel.longest[0].scripts.length, 3);
  assert.deepEqual({ ...travel.longest[0].scripts[0] }, { file: 'two.js', fn: 'draw', ms: 30, forcedStyleAndLayoutMs: 15 });
  assert.equal(dwell.count, 1);
  assert.equal((await collect([100, 700, 900])).travel.count, 0);
});
