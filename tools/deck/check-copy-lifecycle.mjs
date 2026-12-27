// Focused actual-Chrome copy cancellation, restoration, and resize checks.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const url = process.argv[2] || 'http://127.0.0.1:8246/mycelial/index.html';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const settled = n => page.waitForFunction(n => { const s = document.querySelectorAll('.slide')[n - 1]; return s.classList.contains('on') && s.hasAttribute('data-settled'); }, n, { timeout: 30000 });
try {
  // Flowers still uses the disposable clone path. Wheel text is now
  // painted by spreading ink on the original elements.
  await page.goto(`${url}#8`); await settled(8);
  const cancellation = await page.evaluate(async () => {
    const slide = document.querySelector('.slide.on'), disposers = [];
    const context = { to: window.deckNav.to, isCurrent: () => true, isTransitionCurrent: () => true,
      transitionDefer: fn => { disposers.push(fn); }, geometry: null };
    const state = window.deckCopy.hide(slide, context, { x: 100, y: 100 });
    const during = window.deckCopy.liveCloneCount;
    disposers[0]();
    const result = await Promise.race([state.done, new Promise(resolve => setTimeout(() => resolve('pending'), 100))]);
    // Interruption preserves the mask for a new owner's gather. Only
    // explicit restoration may replace it with the original text.
    const interrupted = { count: window.deckCopy.liveCloneCount, hidden: !!slide.querySelector('.dt-copy-hidden') };
    const restored = window.deckCopy.show(slide);
    const after = { count: window.deckCopy.liveCloneCount, hidden: !!slide.querySelector('.dt-copy-hidden') };
    disposers[0]();
    return { during, result, interrupted, restored, after, staleHidden: !!slide.querySelector('.dt-copy-hidden') };
  });
  assert(cancellation.during > 0); assert.equal(cancellation.result, 'cancelled');
  assert.deepEqual(cancellation.interrupted, { count: cancellation.during, hidden: true });
  assert.equal(cancellation.restored, true);
  assert.deepEqual(cancellation.after, { count: 0, hidden: false }); assert.equal(cancellation.staleHidden, false);
  await page.goto(`${url}#9`); await settled(9);
  const failure = await page.evaluate(() => {
    const slide = document.querySelector('.slide.on');
    const column = slide.querySelector(':scope > .split > :first-child');
    const stat = column?.querySelector('.fw-stat');
    if (!column || !stat) return { missing: true };
    column.classList.add('dt-copy-hidden');
    const original = column.classList.toggle;
    column.classList.toggle = () => { throw new Error('injected copy failure'); };
    const result = window.deckCopy.show(slide);
    delete column.classList.toggle;
    const failed = column.classList.contains('dt-copy-hidden');
    window.deckCopy.show(slide);
    return { result, failed, covered: column.contains(stat), restored: !column.classList.contains('dt-copy-hidden'), original: typeof original };
  });
  assert.equal(failure.result, false); assert(failure.failed && failure.covered && failure.restored);
  await page.goto(`${url}#4`); await settled(4);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300); await page.setViewportSize({ width: 1024, height: 700 });
  await settled(5); await page.waitForTimeout(2000);
  const final = await page.evaluate(() => {
    const slide = document.querySelector('.slide.on'), h = slide.querySelector('h1,h2'), rect = h.getBoundingClientRect(), style = getComputedStyle(h);
    return { heading: h.textContent.trim(), visible: rect.width > 0 && rect.height > 0 && style.visibility === 'visible' && +style.opacity > 0,
      hidden: !!slide.querySelector('.dt-copy-hidden'), overlays: document.querySelectorAll('.dt-copy-overlay').length, clones: window.deckCopy.liveCloneCount };
  });
  assert(final.heading && final.visible && !final.hidden && !final.overlays && !final.clones); assert.deepEqual(errors, []);
  if (process.env.DECK_CAPTURE_DIR) await page.screenshot({ path: `${process.env.DECK_CAPTURE_DIR}/mycelial-p5-copy-resize.png` });
  console.log(JSON.stringify({ cancellation, failure, resize: final, errors }, null, 2));
} finally { await browser.close(); }
