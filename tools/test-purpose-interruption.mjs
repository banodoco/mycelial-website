// Redirect during early and late growth, then turn back after landing.
// The reveal uses the flight clock and completes by touchdown.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch(process.env.CHROME_BIN
  ? { executablePath: process.env.CHROME_BIN } : { channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const url = new URL(process.env.TEST_URL || 'http://localhost:8137');
  url.search = '?nointro=1&nowarm=1&pose=equip&pr=.4';
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.journey?.chapter === 'equip', null, { timeout: 60000 });
  await page.evaluate(() => {
    // Keep every animator running. We only need the values sent to the GPU.
    window.sceneApi.setRenderEnabled(false);
    const { group } = window.journey.chapters.final;
    const amounts = new Set();
    let pull;
    group.traverse(object => {
      const u = object.material?.uniforms;
      if (u?.uAmount) amounts.add(u.uAmount);
      if (u?.uPull) pull = u.uPull;
    });
    window.readPurpose = () => ({
      visible: group.visible, pull: pull.value, amounts: [...amounts].map(u => u.value),
      flying: window.journey.transitionSeconds > 0,
    });
  });
  for (const [from, threshold] of [['equip', .3], ['inspire', .65], ['equip', null]]) {
    if (from === 'inspire') {
      await page.evaluate(() => window.journey.flyTo('inspire'));
      await page.waitForFunction(() => window.journey.atRest && window.journey.chapter === 'inspire');
    }
    await page.evaluate(() => window.journey.flyTo('final'));
    await page.waitForFunction(target => {
      const frame = window.readPurpose();
      return frame.visible && (target === null ? !frame.flying : frame.pull >= target);
    }, threshold, { timeout: 15000 });
    const [before, after] = await page.evaluate(async () => {
      const start = window.readPurpose();
      window.journey.flyTo('equip');
      await new Promise(resolve => requestAnimationFrame(resolve));
      return [start, window.readPurpose()];
    });
    assert.equal(before.flying, threshold !== null, 'redirected at the intended stage');
    if (threshold === null) assert.ok(before.pull > 1.1, 'fully grown on arrival from Equip');
    else assert.ok(before.pull < .95, 'interrupted before growth finishes');
    assert.ok(after.visible, 'redirect must keep the field visible');
    assert.ok(after.pull <= before.pull && after.pull > before.pull - .08, 'growth reverses continuously');
    assert.ok(before.amounts.length >= 3, 'sampled the ground, sky and mushrooms');
    before.amounts.forEach((v, i) => assert.ok(Math.abs(after.amounts[i] - v) < .1, 'no flash when turning back'));
    await page.waitForFunction(() => window.journey.transitionSeconds === 0, null, { timeout: 15000 });
    assert.equal(await page.evaluate(() => window.readPurpose().visible), false, 'retired before Equip rest');
  }
  console.log('PASS Purpose → Equip keeps the field through a reversal before and after camera landing.');
} finally {
  await browser.close();
}
