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
  console.log('hero lift settle: ok');
} finally {
  await browser.close();
}
