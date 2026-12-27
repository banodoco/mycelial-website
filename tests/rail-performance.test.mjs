import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  ['/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);

test('rail placements survive orientation changes and blocked travel inputs at every stop', async t => {
  const bundle = await build({
    stdin: {
      contents: `export { createScrollModel } from './journey/scroll.js';
        export { REST_STOPS } from './journey/route.js';`,
      resolveDir: process.cwd(),
    },
    bundle: true, globalName: 'navTest', write: false,
  });
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await page.setContent('<body style="height:100vh"></body>');
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const stops = await page.evaluate(() => {
    window.attempts = [];
    window.model = navTest.createScrollModel({ onScrollAttempt: kind => attempts.push(kind) });
    model.attach();
    model.enabled = true;
    return navTest.REST_STOPS;
  });
  const cdp = await page.context().newCDPSession(page);
  for (const [i, stop] of stops.entries()) {
    await page.evaluate(q => { attempts.length = 0; model.setProgress(q); }, stop);
    await page.mouse.wheel(0, 340);
    await page.waitForFunction(() => attempts.includes('wheel'));
    await page.keyboard.press('PageDown');
    for (const [type, y] of [['touchStart', 210], ['touchMove', 80], ['touchEnd', 0]]) {
      await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y ? [{ x: 120, y }] : [] });
    }
    await page.setViewportSize(i % 2 ? { width: 390, height: 844 } : { width: 844, height: 390 });
    const state = await page.evaluate(async () => {
      let peak = 0;
      for (let frame = 0; frame < 8; frame++) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        model.update(frame % 2 ? .016 : .08);
        peak = Math.max(peak, Math.abs(model.rate));
      }
      return { attempts: [...new Set(attempts)], p: model.progress, surface: model.surface, peak };
    });
    assert.deepEqual(state, { attempts: ['wheel', 'key', 'touch'], p: stop, surface: stop, peak: 0 });
  }
});

test('the real rail rests without DOM writes and projects both branches during travel', async t => {
  const bundle = await build({
    stdin: {
      contents: `export { createRail } from './journey/rail.js';
        export { createCopyArrival } from './journey/ui/copy-arrival.js';
        export { restProgress } from './journey/route.js';`,
      resolveDir: process.cwd(),
    },
    bundle: true, globalName: 'navTest', write: false,
  });
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  await page.setContent('<body class="hero-entry-ready scene-static"></body>');
  for (const path of ['hero.css', 'journey/site.css', 'mycelial.css']) await page.addStyleTag({ path });
  await page.addStyleTag({ content: '*,*::before,*::after { transition: none !important; animation: none !important }' });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const trace = await page.evaluate(async () => {
    const { restProgress: rest, createRail } = window.navTest;
    const rail = createRail({ onNav() {} });
    const { root } = rail;
    const list = root.querySelector('.j-rail-list');
    const scrims = [...list.querySelectorAll('.j-rail-scrim')];
    const backdrop = [
      getComputedStyle(list, '::before').content,
      ...scrims.map(el => [el.getAttribute('aria-hidden'), getComputedStyle(el).position]),
    ];
    const update = (chapter, state) => {
      rail.update(rest(chapter), state);
      rail.setHeroEase();
    };
    rail.reveal();
    update('mission');
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const labels = [...root.querySelectorAll('.j-rail-purpose-child .j-rail-name')];
    const opacity = () => labels.map(el => Number(getComputedStyle(el).opacity));
    const observer = new MutationObserver(() => {});
    observer.observe(root, { attributes: true, childList: true, subtree: true });
    function settle(chapter) {
      update(chapter);
      update(chapter);
      observer.takeRecords();
      for (let i = 0; i < 30; i++) update(chapter);
      return observer.takeRecords().map(record => record.attributeName);
    }
    const mission = settle('mission');
    const ticket = { fromP: rest('mission'), targetP: rest('final'), phase: 0 };
    const ride = [];
    for (let i = 0; i <= 40; i++) {
      ticket.phase = i / 40;
      update('final', { cameraStateDisagree: true, railFlight: ticket });
      ride.push(opacity());
    }
    const purpose = settle('final');
    const branchLabels = opacity();
    const owned = settle('owned');
    const gathered = opacity();
    const returned = settle('final');
    const restored = opacity();
    observer.disconnect();
    return { backdrop, writes: { mission, purpose, owned, returned }, ride, branchLabels, gathered, restored };
  });
  assert.deepEqual(trace.backdrop, ['none', ['true', 'absolute']], 'one decorative backdrop replaces the legacy pseudo-element');
  assert.deepEqual(trace.writes, { mission: [], purpose: [], owned: [], returned: [] });
  assert.deepEqual(trace.branchLabels, [1, 1]);
  assert.deepEqual(trace.gathered, [0, 0]);
  assert.deepEqual(trace.restored, [1, 1]);
  // The rail changes both labels at the same authored threshold.
  // CSS alone handles the intermediate opacity on a desktop.
  assert.deepEqual(trace.ride[0], [0, 0]);
  assert.deepEqual(trace.ride.at(-1), [1, 1]);
  assert.ok(trace.ride.every(([a, b]) => a === b && (a === 0 || a === 1)));

  await page.setViewportSize({ width: 390, height: 844 });
  const phone = await page.evaluate(async () => {
    const { restProgress: rest, createRail } = window.navTest;
    const rail = createRail({ onNav() {} });
    const labels = [...rail.root.querySelectorAll('.j-rail-purpose-child .j-rail-name')];
    const dot = rail.root.querySelector('.j-rail-purpose-indicator');
    let ms = 1000;
    performance.now = () => ms;
    rail.reveal();
    const tick = (chapter, count = 1) => {
      for (let i = 0; i < count; i++) {
        ms += 30;
        rail.update(rest(chapter));
        rail.setHeroEase();
      }
      return labels.map(label => Number(label.style.opacity));
    };
    tick('mission', 3);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const start = tick('final'), mid = tick('final', 7), end = tick('final', 30);
    const writes = [];
    const set = CSSStyleDeclaration.prototype.setProperty;
    CSSStyleDeclaration.prototype.setProperty = function (key, ...args) {
      writes.push(key);
      return set.call(this, key, ...args);
    };
    try { tick('final', 30); } finally { CSSStyleDeclaration.prototype.setProperty = set; }
    rail.setManifesto(true);
    const path = [0, .35, .9, 1].map(u => {
      rail.setManifestoArrive(u);
      tick('final');
      return getComputedStyle(dot).getPropertyValue('--purpose-indicator-y');
    });
    const hidden = tick('final', 34);
    rail.setManifesto(false);
    tick('final', 45);
    return { start, mid, end, hidden, writes, path, restored: tick('final') };
  });
  assert.deepEqual(phone.start, [0, 0]);
  assert.ok(phone.mid.every(alpha => alpha > 0 && alpha < 1));
  assert.deepEqual(phone.end, [1, 1]);
  assert.deepEqual(phone.writes, []);
  assert.equal(new Set(phone.path).size, 4, 'arriving camera still drives the dot after the ticket ends');
  assert.deepEqual(phone.hidden, [0, 0]);
  assert.deepEqual(phone.restored, [1, 1]);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const menu = await page.evaluate(() => {
    const timers = new Map(), schedule = window.setTimeout, cancel = window.clearTimeout;
    let id = -1;
    window.setTimeout = (fn, delay, ...args) => {
      if (delay !== 320) return schedule(fn, delay, ...args);
      timers.set(--id, fn);
      return id;
    };
    window.clearTimeout = key => { if (!timers.delete(key)) cancel(key); };
    const button = document.querySelector('.j-rail-menu');
    const panel = document.querySelector('.j-menu');
    const close = panel.querySelector('.j-menu-x');
    button.click();
    close.click();
    const first = id;
    button.click();
    close.click();
    const state = [timers.size, timers.has(first), panel.hidden, panel.inert];
    timers.get(id)();
    return [...state, panel.hidden];
  });
  assert.deepEqual(menu, [1, false, false, true, true], 'reopening cancels only the previous close timer');

  // A fresh tab with cached styles has no scrim marker or local property
  // registrations. The same geometry must still reach the pseudo-element.
  const cached = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await cached.setContent('<body class="hero-entry-ready scene-static"></body>');
  await cached.addStyleTag({ path: 'journey/site.css' });
  await cached.addStyleTag({ content: ':root { --j-rail-own-scrim: initial }' });
  await cached.addScriptTag({ content: bundle.outputFiles[0].text });
  const legacy = await cached.evaluate(() => {
    const rail = navTest.createRail();
    rail.reveal();
    rail.update(navTest.restProgress('owned'));
    rail.setHeroEase();
    const list = rail.root.querySelector('.j-rail-list');
    const before = getComputedStyle(list, '::before');
    const result = ['--nav-scrim-extra', '--nav-scrim-height', '--purpose-scrim-u', '--purpose-rail-lift']
      .every(key => rail.root.style.getPropertyValue(key) && before.getPropertyValue(key) === rail.root.style.getPropertyValue(key));
    return [!!list.querySelector('.j-rail-scrim'), before.content, result];
  });
  assert.deepEqual(legacy, [false, '""', true]);
});

test('unchanged copy stops writing while visibility, rise and tab order still reverse', async () => {
  const { createCopyArrival } = await import('../journey/ui/copy-arrival.js');
  const { restProgress } = await import('../journey/route.js');
  let writes = 0;
  const node = () => ({
    style: new Proxy({ removeProperty(k) { delete this[k]; writes++; }, setProperty(k, v) { this[k] = v; } },
      { set(target, k, v) { target[k] = v; writes++; return true; } }),
    classList: { add() {}, remove() {} },
    querySelector() { return this.head; }, querySelectorAll() { return []; },
  });
  const heroBlock = node(), final = node(), row = { inert: false };
  final.head = node();
  const copy = createCopyArrival({ blocks: { final }, actionRows: { final: row }, heroBlock,
    rail: { setHeroEase() {} }, reduceMotion: { matches: true } });
  function settle(chapterId) {
    const frame = { chapterId, dt: 0, travelP: restProgress(chapterId) };
    copy.step(frame);
    writes = 0;
    for (let i = 0; i < 30; i++) copy.step(frame);
    assert.equal(writes, 0);
    return [heroBlock.style.visibility, final.style.visibility, row.inert, final.head.style.transform];
  }
  const start = settle('mission');
  assert.deepEqual(start, ['', 'hidden', true, 'translateY(0.1600em)']);
  assert.deepEqual(settle('final'), ['hidden', 'visible', false, 'translateY(0.0000em)']);
  assert.deepEqual(settle('mission'), start);
});
