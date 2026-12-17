// Run with serve.py up, like tests/soundscape.test.mjs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  ['/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
const base = process.env.TEST_URL || 'http://localhost:8137/';

test('phone navigation clears browser bars before either module graph loads', async t => {
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const page = await browser.newPage({ viewport: { width: 393, height: 836 },
      screen: { width: 393, height: 852 }, isMobile: true, hasTouch: true, reducedMotion });
    // The fixed box stays tall. The toolbar eats the last 154 pixels.
    await page.addInitScript(() => {
      Object.defineProperty(window, 'innerHeight', { get: () => 682 });
      Object.defineProperty(VisualViewport.prototype, 'height', { get: () => 682 });
    });
    for (const name of ['main.js', 'hero-spores.js']) {
      await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
    }
    await page.goto(base);
    if (reducedMotion === 'no-preference') {
      await page.waitForFunction(() => +getComputedStyle(document.querySelector('h1 .hl')).opacity > .05);
    }
    const measure = () => page.evaluate(() => {
      const rail = document.querySelector('.j-rail-preboot');
      const list = rail.querySelector('.j-rail-list').getBoundingClientRect();
      const slots = [...rail.querySelectorAll('.j-rail-list > .j-rail-slot')];
      return {
        centre: list.y + list.height / 2,
        opacity: +getComputedStyle(rail).opacity,
        title: +getComputedStyle(document.querySelector('h1 .hl')).opacity,
        labelBottom: rail.querySelector('.j-rail-major .j-rail-name').getBoundingClientRect().bottom,
        lines: slots.map(s => getComputedStyle(s, '::after').content !== 'none'),
      };
    });
    const first = await measure();
    assert.ok(first.opacity > 0 && Math.abs(first.opacity - first.title) < .01);
    assert.ok(first.labelBottom < 682);
    assert.equal(first.centre, 612);
    assert.deepEqual(first.lines, [true, true, true, true, false]);
    await page.evaluate(async () => { await import('/visible-viewport.js'); });
    assert.equal((await measure()).centre, first.centre, 'no jump when viewport tracking takes over');
    await page.close();
  }
});

test('desktop sound stays opposite the menu through playback and section changes', async t => {
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  for (const name of ['main.js', 'hero-spores.js']) {
    await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  }
  await page.goto(base);
  await page.evaluate(async () => {
    const { attachSoundscape } = await import('/journey/audio/soundscape.js');
    attachSoundscape(document.querySelector('.sound-toggle'));
    document.body.classList.add('scene-intro-live');
    window.__heroEntryRelease();
  });
  const button = page.locator('.sound-toggle');
  await page.waitForSelector('body.hero-entry-ready');
  const box = await button.boundingBox();
  const menu = await page.locator('.j-rail-menu').boundingBox();
  assert.ok(Math.abs(900 - box.y - box.height - menu.y) < .1);
  assert.equal(box.x, menu.x);
  const wave = await button.locator('svg').boundingBox();
  const bars = await page.locator('.j-rail-menu svg').boundingBox();
  assert.equal(wave.x + wave.width / 2, bars.x + bars.width / 2);
  assert.ok(Math.abs(900 - wave.y - wave.height / 2 - bars.y - bars.height / 2) < .1);
  assert.deepEqual(await button.evaluate(el => {
    const hint = getComputedStyle(el, '::before');
    return [hint.animationName, hint.opacity];
  }), ['none', '0']);
  await button.click();
  await page.waitForSelector('.sound-toggle.playing');
  await page.locator('.j-rail').evaluate(el => { el.dataset.layout = 'chapter'; });
  assert.deepEqual(await button.boundingBox(), box);
  await button.click();
  assert.equal(await button.getAttribute('aria-pressed'), 'false');
  assert.deepEqual(await button.boundingBox(), box);
});
