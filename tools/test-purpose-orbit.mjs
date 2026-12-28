// Run against serve.py with TEST_URL pointing to the site root.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
});
try {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: width < 600 });
    const url = new URL('?nointro=1&nowarm=1&pose=inspire&pr=.4', process.env.TEST_URL || 'http://localhost:8137');
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.journey?.atRest, null, { timeout: 120000 });
    // Keep the live chapter animators and camera clock. Software WebGL
    // needn't draw the colony in order to measure the cap's position.
    await page.evaluate(() => window.sceneApi.setRenderEnabled(false));
    const fly = id => page.evaluate(async dest => {
      const { camera } = window.sceneApi;
      const cap = camera.position.clone();
      const az = () => Math.atan2(camera.position.x, camera.position.z);
      let prev = az(), turn = 0, retreat = 0, maxOffset = 0, reveal = null;
      document.querySelector('.j-rail:not(.j-rail-preboot) .j-rail-item[data-chapter="' + dest + '"]').click();
      const { duration } = window.journey.transitionTelemetry().flight;
      const deadline = performance.now() + 20000;
      while (performance.now() < deadline) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        const { flight, final } = window.journey.transitionTelemetry();
        const d = az() - prev;
        const step = Math.atan2(Math.sin(d), Math.cos(d)) * 180 / Math.PI;
        turn += step;
        retreat += Math.max(0, -step);
        prev = az();
        camera.updateMatrixWorld();
        cap.set(0, 3.3, 0).project(camera);
        maxOffset = Math.max(maxOffset, Math.abs(cap.x), Math.abs(cap.y));
        if (reveal === null && final.bodies.some(value => value >= .1)) reveal = flight.elapsed / duration;
        if (!flight.active) return { duration, turn, retreat, maxOffset, reveal, chapter: window.journey.chapter };
      }
      throw new Error('Camera failed to settle at ' + dest);
    }, id);

    const out = await fly('final');
    assert.equal(out.chapter, 'final');
    assert.ok(out.turn > 340 && out.turn < 359 && out.retreat < .1, JSON.stringify(out));
    assert.ok(out.maxOffset < .9, 'the cap stays in frame throughout');
    assert.equal(out.duration, 4.65);
    assert.ok(out.reveal >= .48 && out.reveal < .56, 'the colony emerges halfway through the orbit');
    const back = await fly('inspire');
    assert.ok(back.turn > 0 && back.turn < 15 && back.duration === 3.12, JSON.stringify(back));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const short = await fly('final');
    assert.ok(short.turn < 0 && short.turn > -15 && short.duration === 3.12, JSON.stringify(short));
    console.log(width, 'Purpose orbit, return and reduced motion passed', out);
    await page.close();
  }
} finally {
  await browser.close();
}
