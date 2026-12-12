// Run with serve.py up, e.g. TEST_URL=http://localhost:3000/ node --test tests/ownership-reader.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  ['/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);

test('Learn More serves the entire interactive Ownership article over the same scene', async t => {
  const browser = await chromium.launch({ executablePath, args: ['--enable-unsafe-swiftshader'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1170, height: 780 }, hasTouch: true });
  const errors = [];
  // Exercise the text alternative independently of the external image host.
  await page.context().route('https://banodoco.s3.amazonaws.com/**', route => route.abort());
  page.on('pageerror', e => errors.push(e.message));
  const url = new URL('?nointro=1&nowarm=1#/owned', process.env.TEST_URL || 'http://localhost:8137/');
  await page.goto(new URL('/ownership/', url).href, { waitUntil: 'domcontentloaded' });
  await page.locator('.contributor-item').first().waitFor({ state: 'attached' });
  const copy = 'main h1, main h2, main p, main summary, main figcaption, main [role="tab"], footer p';
  const expected = await page.locator(copy).allTextContents();
  const total = await page.locator('.contributor-item').count();
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.journey && window.sceneApi, null, { timeout: 90000 });
  await page.evaluate(async () => {
    const { restProgress } = await import('/journey/route.js');
    window.journey.scrollTo(restProgress('owned'));
  });
  const learn = page.locator('[data-action="owned-learn"]');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.j-block[data-chapter=owned]')).opacity > .99);
  const original = page.url();
  // Skip expensive offscreen paints while we exercise native browser inputs.
  await page.evaluate(() => window.sceneApi.setRenderEnabled(false));
  const reader = page.locator('.j-ownership-article');
  assert.equal(await reader.locator('main').count(), 0);
  // Opening from the keyboard with a pointer still on a contributor can
  // hide that hit area without a pointerleave event.
  const hovered = page.locator('.j-hot[data-chapter=owned].vis').first();
  await hovered.dispatchEvent('pointerenter', { pointerType: 'mouse' });
  assert.ok(await page.evaluate(() => window.journey.chapters.owned.portraits.hoverIdx >= 0));
  await learn.press('Enter');
  await reader.locator('h1').waitFor();
  assert.equal(page.url(), original);
  assert.deepEqual(await reader.locator(copy).allTextContents(), expected);
  await reader.locator('.plate-key').first().waitFor();
  assert.equal(await page.locator('.j-rail-purpose-tree').isVisible(), false);
  const depth = () => page.evaluate(() => window.sceneApi.scene.position.y);
  assert.equal(await depth(), 0);
  assert.ok(await page.evaluate(() => window.journey.chapters.owned.portraits.hoverIdx < 0));
  assert.equal(await page.locator('.j-hotzone.vis').count(), 0);
  const surfaceAndRoots = () => page.evaluate(() => {
    const { groups } = window.sceneApi;
    return [groups.ground, window.journey.chapters.owned.group].map(obj =>
      obj.getWorldPosition(obj.position.clone()).y);
  });
  const start = await surfaceAndRoots();
  await page.locator('.j-copy').evaluate(el => { el.scrollTop = 90; });
  await page.waitForFunction(() => window.sceneApi.scene.position.y > 0);
  const scrolled = await surfaceAndRoots();
  assert.ok(scrolled[0] > start[0], 'the surface moves out of view from the first scroll');
  assert.equal(scrolled[0] - start[0], scrolled[1] - start[1], 'no gap above the root network');
  await page.mouse.move(485, 420);
  await page.mouse.wheel(0, 1000);
  await page.waitForFunction(() => document.querySelector('.j-copy').scrollTop > 500);
  assert.equal(await page.evaluate(() => window.journey.chapter), 'owned');
  await page.waitForFunction(() => window.sceneApi.scene.position.y > 0);
  const firstDepth = await depth();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => window.sceneApi.scene.position.y === 0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForFunction(() => window.sceneApi.scene.position.y > 0);
  assert.equal(await depth(), firstDepth);
  await reader.locator('summary').first().click();
  assert.ok(await reader.locator('details[open] .acc-body').isVisible());
  await reader.locator('#tab-grants').focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(await reader.locator('#tab-ownership').getAttribute('aria-selected'), 'true');
  assert.ok(await reader.locator('.ownership-table tbody tr').count() > 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await reader.locator('#tab-contributors').tap();
  const entries = reader.locator('.contributor-item');
  assert.equal(await entries.count(), total);
  // Extending the text should keep the roots moving with distance read.
  await entries.last().scrollIntoViewIfNeeded();
  await page.waitForFunction(() => window.sceneApi.scene.position.y > 24);
  const deep = await surfaceAndRoots();
  assert.equal(deep[0] - start[0], deep[1] - start[1], 'the ground stays above deep roots');
  await reader.locator('#contributors-filter').fill('hannah');
  assert.ok(await entries.count() > 0 && await entries.count() < total);
  await reader.locator('.return-link').tap();
  assert.equal(await depth(), 0);
  assert.equal(await page.evaluate(() => window.journey.chapters.owned.group.rotation.y), 0);
  assert.equal(await learn.getAttribute('aria-expanded'), 'false');
  assert.ok(await learn.evaluate(el => document.activeElement === el));
  assert.equal(page.url(), original);
  await learn.tap();
  await reader.locator('h1').waitFor();
  assert.equal(await page.locator('.j-copy').evaluate(el => el.scrollTop), 0);
  await page.keyboard.press('Escape');
  await learn.tap();
  await page.evaluate(async () => {
    const { restProgress } = await import('/journey/route.js');
    window.journey.scrollTo(restProgress('connect'));
  });
  await reader.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => window.journey.chapter), 'connect');
  await page.evaluate(async () => {
    const { restProgress } = await import('/journey/route.js');
    window.journey.scrollTo(restProgress('owned'));
  });
  await learn.tap();
  await reader.locator('h1').waitFor();
  await page.locator('.j-copy').evaluate(el => { el.scrollTop = 3200; });
  await page.waitForFunction(() => window.sceneApi.scene.position.y > 4);
  const leavingDepth = await depth();
  await page.locator('a.logo').tap();
  await reader.waitFor({ state: 'hidden' });
  assert.ok(Math.abs((await depth()) - leavingDepth) < .05, 'no roots reset on the click');
  await page.waitForFunction(() => window.sceneApi.camera.position.y >= 0);
  assert.ok(await page.evaluate(() => window.sceneApi.controls.target.y > window.sceneApi.camera.position.y),
    'the camera looks up as it emerges');
  await page.waitForFunction(() => window.journey.transitionSeconds === 0);
  assert.equal(await depth(), 0);
  assert.deepEqual(await surfaceAndRoots(), start);
  assert.equal(await page.evaluate(() => window.journey.chapter), 'mission');
  assert.deepEqual(errors, []);
});
