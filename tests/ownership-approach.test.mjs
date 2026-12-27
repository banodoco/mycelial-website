import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  ['/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);

test('the direct Ownership descent staggers resting sheets and only paints active hover cells', async t => {
  const browser = await chromium.launch({ executablePath, args: ['--enable-unsafe-swiftshader'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 0.4 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', e => { if (e.text().includes('Shader Error')) errors.push(e.text()); });
  await page.goto(new URL('?nointro=1', process.env.TEST_URL || 'http://localhost:3000/').href,
    { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.journey && window.sceneApi.intro.complete, null, { timeout: 90000 });
  const data = await page.evaluate(async () => {
    const { renderer, camera } = window.sceneApi;
    const { owned, inspire } = window.journey.chapters;
    const p = owned.portraits;
    await p.photosReady;
    const u = p.orbLayers[0].material.uniforms;
    const sheets = new Set([u.uMapA.value, u.uMapB.value, u.uMapP.value]);
    const uploads = [];
    let frame = 0, plume = false;
    const init = renderer.initTexture.bind(renderer);
    renderer.initTexture = texture => {
      if (sheets.has(texture)) uploads.push({ frame, y: camera.position.y });
      return init(texture);
    };
    // Keep real WebGL texture uploads but skip expensive software rasterization.
    window.sceneApi.setRenderEnabled(false);
    const next = () => new Promise(resolve => requestAnimationFrame(resolve));
    window.journey.flyTo('owned');
    while (window.journey.transitionSeconds > 0) {
      await next();
      frame++;
      plume ||= inspire.group.visible;
    }
    const before = sheets.has(u.uMapH.value);
    p.setHover(1);
    p.setSelected(3);
    await next();
    const sheet = u.uMapH.value;
    const { width, height } = sheet.image;
    const filled = y => sheet.isDataTexture
      ? sheet.image.data[((height - y - 1) * width + 256) * 4 + 3] > 0
      : sheet.image.getContext('2d').getImageData(256, y, 1, 1).data[3] > 0;
    const both = filled(256) && filled(768);
    const version = sheet.version;
    await next();
    const steady = version === sheet.version;
    p.setHover(2);
    await next();
    const reused = u.uMapH.value === sheet && sheet.version > version;
    p.remix();
    await next();
    const incoming = u.uMapH2.value;
    window.sceneApi.setRenderEnabled(true);
    await next();
    await next();
    return { uploads, plume, before, both, steady, reused, width, height,
      incoming: incoming !== sheet && incoming.image.width === width && incoming.image.height === height };
  });
  assert.equal(new Set(data.uploads.map(x => x.frame)).size, 3);
  assert.ok(data.uploads.every(x => x.y > 0));
  assert.equal(data.plume, false);
  assert.deepEqual([data.width, data.height], [512, 1024]);
  for (const key of ['before', 'both', 'steady', 'reused', 'incoming']) assert.ok(data[key], key);
  assert.deepEqual(errors, []);
});
