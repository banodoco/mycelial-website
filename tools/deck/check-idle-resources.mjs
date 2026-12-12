// Run against serve.py with normal motion. Exercise release and re-entry in one document.
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';

const base = process.argv[2] || 'http://127.0.0.1:8137/mycelial/index.html';
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium && process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
    });
    const errors = [], media = new Set();
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', request => {
      const match = new URL(request.url()).pathname.match(/lantern-valley\/(guide|final)(-vp9)?\.(mp4|webm)$/);
      if (match) media.add(match[1]);
    });
    const visit = async n => {
      await page.goto(base + '#' + n);
      await page.waitForFunction(n => window.deckNav?.to === n - 1 && window.deckNav.terminal, n);
    };
    await visit(11);
    await page.waitForTimeout(1500);
    assert.equal(media.size, 0, 'deep links should not fetch the demo');
    await visit(5);
    await page.waitForFunction(() => document.querySelectorAll('.as-media video[src]').length === 2);
    const surfaces = { 2: '.ff-canvas', 4: '.ac-canvas', 7: '.pa-canvas', 8: '.fl-canvas' };
    for (const n of [2, 3, 4, 7, 8, 11, 8, 7, 4, 2, 11]) {
      await visit(n);
      // Allow the outgoing slide its fade before checking for retired surfaces.
      await page.waitForTimeout(900);
      const live = await page.evaluate(() => [...document.querySelectorAll('canvas')]
        .filter(c => c.width * c.height > 300 * 150)
        .map(c => '.' + c.classList[0]));
      if (n === 11) {
        for (const selector of [...Object.values(surfaces), '.gp-flight', '.sf-dust']) {
          assert.ok(!live.includes(selector), selector + ' should have released its buffer');
        }
      }
      if (surfaces[n]) {
        await page.waitForFunction(selector => {
          const canvas = document.querySelector(selector);
          if (!canvas || canvas.width <= 300) return false;
          const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
          for (let i = 3; i < data.length; i += 4 * 17) if (data[i]) return true;
          return false;
        }, surfaces[n], { polling: 200, timeout: 4000 });
      }
      if (n === 2) {
        const hidden = await page.evaluate(() => document.getAnimations()
          .filter(a => a.playState === 'running' && ['as-spin', 'fw-drift'].includes(a.animationName))
          .map(a => a.animationName));
        assert.deepEqual(hidden, []);
      }
    }
    assert.deepEqual(errors, []);
    assert.deepEqual([...media].sort(), ['final', 'guide']);
    console.log(engine.name(), 'media loading, canvas re-entry and idle checks passed');
  } finally {
    await browser.close();
  }
}
