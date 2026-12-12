// Run PORT=8137 python3 serve.py, then node tools/deck/refresh-previews.mjs.
// Use the actual reduced-motion scenes, including the final frame of the demo.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const base = process.argv[2] || 'http://127.0.0.1:8137/mycelial/index.html';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 680 }, deviceScaleFactor: 2, reducedMotion: 'reduce',
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  // Keep the 640 × 340 JPEGs sharp by downsampling a full-resolution capture.
  const thumb = await browser.newPage({ viewport: { width: 640, height: 340 } });
  await thumb.setContent('<style>body{margin:0}img{display:block;width:100%}</style><img alt="">');
  await page.goto(base + '#1');
  await page.addStyleTag({ content: '.chrome, #motion, .dt-name { visibility: hidden !important; }' });
  const count = await page.locator('#deck .slide').count();
  assert.ok(count > 0, 'No slides found. Check the local deck URL.');
  const images = [];
  for (let i = 0; i < count; i++) {
    if (i) await page.evaluate(n => { location.hash = '#' + n; }, i + 1);
    await page.waitForFunction(i => window.deckNav?.to === i && window.deckNav.terminal &&
      document.querySelectorAll('#deck .slide')[i].matches('.on[data-settled]'), i);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('.slide.on img[src], .fw-cards.is-on img[src]')]
        .map(img => img.decode()));
    });
    if (await page.locator('.slide.on.as-host').count()) {
      await page.waitForFunction(() => [...document.querySelectorAll('.slide.on video')]
        .some(video => video.readyState >= 2 && !video.seeking && video.currentTime > 0));
    }
    const png = await page.screenshot({ animations: 'disabled' });
    await thumb.evaluate(async data => {
      const image = document.querySelector('img');
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
    }, png.toString('base64'));
    images.push(await thumb.screenshot({ type: 'jpeg', quality: 90 }));
    console.log(`Captured slide ${i + 1} of ${count}`);
  }
  assert.deepEqual(errors, []);
  // Leave the previous set alone if any scene or asset failed to load.
  for (const [i, data] of images.entries()) {
    await writeFile(new URL(`../../mycelial/previews/slide-${i + 1}.jpg`, import.meta.url), data);
  }
} finally {
  await browser.close();
}
