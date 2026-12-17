// iOS can settle its fixed box and its visual viewport independently.
// Pin the mushroom clock so only layout can move the headline.
// Needs the dev server: TEST_URL (default http://localhost:8137/).
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const URL = process.env.TEST_URL || 'http://localhost:8137/';
const VISIBLE = 738;
const browser = await chromium.launch({ headless: true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : { channel: 'chrome' }) });
try {
  const page = await browser.newPage({ viewport: { width: 430, height: 880 },
    deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await page.addInitScript(visible => {
    window.__fakeVisible = visible;
    const real = Object.getOwnPropertyDescriptor(VisualViewport.prototype, 'height');
    Object.defineProperty(VisualViewport.prototype, 'height', { configurable: true,
      get() { return window.__fakeVisible || real.get.call(this); } });
  }, VISIBLE);
  const url = new globalThis.URL(URL);
  url.searchParams.set('introat', '0');
  await page.goto(url.href);
  await page.waitForFunction(() => document.body.classList.contains('hero-entry-ready'),
    null, { timeout: 30000 });
  const top = () => page.evaluate(() =>
    document.querySelector('.ui .hero h1 .hl').getBoundingClientRect().top);
  const before = await top();

  assert.ok(before > 200 && before < 260, 'starts centred in the shorter visible area');

  const checkStable = async label => {
    // Includes the end of the former 600ms re-centring transition.
    const positions = await page.evaluate(async () => {
      const line = document.querySelector('.ui .hero h1 .hl');
      const end = performance.now() + 800;
      const samples = [];
      do {
        await new Promise(requestAnimationFrame);
        samples.push(line.getBoundingClientRect().top);
      } while (performance.now() < end);
      return samples;
    });
    const drift = Math.max(...positions.map(y => Math.abs(y - before)));
    console.log({ label, before, drift });
    assert.ok(drift < 3, `${label}: headline moved ${drift}px`);
  };
  const visibleHeight = height => page.evaluate(value => {
    window.__fakeVisible = value;
    visualViewport.dispatchEvent(new Event('resize'));
  }, height);

  await visibleHeight(880);
  await checkStable('toolbar collapsed');
  await visibleHeight(VISIBLE);
  await checkStable('toolbar restored');
  await page.setViewportSize({ width: 430, height: VISIBLE });
  await visibleHeight(0);
  await checkStable('layout box settled');
  await page.setViewportSize({ width: 430, height: 880 });
  await checkStable('layout box expanded');

  // Rotation must release the old start position, even on return to portrait.
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForFunction(() => matchMedia('(orientation: landscape)').matches);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() =>
    document.querySelector('.ui .hero h1 .hl').getBoundingClientRect().top > 260,
    null, { timeout: 5000 });
  await page.close();

  // Isolate the first frame from the later camera move. Test both a
  // temporary short visual viewport and a fixed box taller than innerHeight.
  // A status bar can make the fixed box a little shorter than the screen
  // even when that box still includes both browser toolbars.
  for (const [fixed, visual, inner = 682] of [[682, 480], [852, 682], [836, 682, 836], [836, 836, 836]]) {
    const phone = await browser.newPage({ viewport: { width: 393, height: fixed },
      screen: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
    await phone.addInitScript(([height, layout]) => {
      window.__fakeInner = layout;
      Object.defineProperty(window, 'innerHeight', { get: () => window.__fakeInner });
      window.__fakeVisible = height;
      Object.defineProperty(VisualViewport.prototype, 'height',
        { get: () => window.__fakeVisible });
    }, [visual, inner]);
    await phone.route('**/main.js', route => route.fulfill({ contentType: 'text/javascript', body: '' }));
    // This case exercises the worker camera. The macro shot instead
    // starts with its copy high and has its own tests in macro-entry.
    const workerURL = new globalThis.URL(URL);
    workerURL.searchParams.set('prelude', 'worker');
    await phone.goto(workerURL.href);
    await phone.waitForSelector('body.hero-entry-ready');
    const opening = () => phone.evaluate(async () => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const mark = rect('.j-rail [data-chapter="equip"] .j-rail-mark');
      const { mobileLandingY } = await import(window.__runtimeBase + 'journey/layout/rail-geometry.js');
      const vp = window.__visibleViewport.get();
      return {
        title: rect('.hero h1').top,
        gapAbove: rect('.hero h1').top - rect('#site-nav .logo').bottom,
        gapBelow: mark.top + mark.height / 2 - 17.25 - rect('.hero-cues').bottom,
        stage: rect('#stage').height, spores: rect('#stage + .spill + div canvas').height,
        target: mobileLandingY(vp.width, vp.height),
      };
    });
    const first = await opening();
    console.log({ fixed, visual, first });
    assert.ok(Math.abs(first.gapAbove - first.gapBelow) < 3, 'opening copy centred between logo and rail');
    const lateToolbar = visual === 836;
    assert.equal(first.stage, lateToolbar ? 836 : 682);
    assert.equal(first.spores, first.stage);
    if (lateToolbar) {
      // iOS can silently change just the visible area. Keep the fixed box
      // tall until the title and camera have both corrected themselves.
      await phone.evaluate(() => { window.__fakeVisible = 682; });
      await phone.waitForFunction(() => window.__visibleViewport.get().height === 682,
        null, { timeout: 3000 });
      const silent = await opening();
      assert.equal(silent.stage, 682);
      assert.equal(silent.spores, 682);
      assert.ok(Math.abs(silent.gapAbove - silent.gapBelow) < 3, 'centred without any resize event');
      assert.ok(Math.abs(silent.target - 584.75) < 1, 'camera follows the silent change');
    }
    await phone.evaluate(() => {
      window.__fakeInner = 682;
      window.__fakeVisible = 682;
      visualViewport.dispatchEvent(new Event('resize'));
    });
    await phone.setViewportSize({ width: 393, height: 682 });
    await phone.waitForFunction(() => window.__visibleViewport.get().layoutHeight === 682);
    const settled = await opening();
    assert.ok(Math.abs(settled.gapAbove - settled.gapBelow) < 3, 'copy centred after toolbar settlement');
    assert.ok(Math.abs(settled.target - 584.75) < 1, 'opening camera aims just above Equip');
    if (!lateToolbar) {
      assert.ok(Math.abs(settled.title - first.title) < 2, 'opening stays put as browser settles');
      assert.equal(settled.target, first.target);
    }
    await phone.close();
  }
  console.log('hero lift settle: ok');
} finally {
  await browser.close();
}
