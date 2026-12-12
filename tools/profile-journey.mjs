// Run against a packaged release, e.g. TEST_URL=http://127.0.0.1:8137 node tools/profile-journey.mjs
// Keep timings descriptive. Software GL is useful for finding work, not for estimating device FPS.
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';

const url = process.env.TEST_URL || 'http://127.0.0.1:8137/';
const endpoint = process.argv.includes('--endpoint');
const aerial = endpoint || process.argv.includes('--aerial');
const mbps = Number(process.env.MBPS ?? (aerial ? 0 : 6));
const viewport = process.argv.includes('--portrait') ? { width: 390, height: 844 } : aerial ? { width: 1440, height: 900 } : { width: 412, height: 780 };
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  ['/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
const browser = await chromium.launch({ executablePath });
try {
  const page = await browser.newPage({ viewport, reducedMotion: endpoint ? 'reduce' : 'no-preference' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.text().startsWith('[baked]')) console.log(m.text()); });
  if (mbps > 0) {
    const session = await page.context().newCDPSession(page);
    await session.send('Network.emulateNetworkConditions', {
      offline: false, latency: 60, downloadThroughput: mbps * 125000, uploadThroughput: 1250000,
    });
  }
  await page.addInitScript(() => performance.setResourceTimingBufferSize(2000));
  const target = new URL(url);
  if (aerial) target.searchParams.set('nointro', '1');
  for (const visit of (aerial ? ['direct'] : ['cold', 'repeat'])) {
    await page.goto(target.href, { waitUntil: 'commit' });
    await page.waitForFunction(() => performance.getEntriesByName('journey-interactive').length ||
      performance.getEntriesByName('journey-fallback').length, null, { polling: 150, timeout: 90000 });
    const data = await page.evaluate(() => {
      const entries = performance.getEntriesByType('resource');
      const marks = ['paint', 'mark'].flatMap(type => performance.getEntriesByType(type));
      return {
        marksMs: Object.fromEntries(marks.map(m => [m.name, Math.round(m.startTime)])),
        resourceTransferBytes: entries.reduce((sum, e) => sum + e.transferSize, 0),
        geometry: entries.filter(e => e.name.includes('/static/geom/')).map(e => ({
          file: e.name.split('/').pop(), startMs: Math.round(e.startTime), endMs: Math.round(e.responseEnd),
          transferBytes: e.transferSize, decodedBytes: e.decodedBodySize,
        })),
      };
    });
    console.log(visit, data);
    assert.ok('journey-interactive' in data.marksMs, 'Journey failed to activate');
  }
  if (endpoint) {
    // At a fixed pose, count only the colony's instanced opaque shells.
    // Renderer totals include other geometry, and can include post-processing.
    await page.evaluate(() => {
      // Count the submission plan without queuing a continuous software draw.
      window.sceneApi.setRenderEnabled(false);
      window.journey.flyTo('manifesto');
    });
    await page.waitForSelector('.j-manifesto.is-open');
    const result = await page.evaluate(() => {
      const colony = window[Symbol.for('mycelial.manifesto.aerialColony')];
      let triangles = 0;
      for (const { isMesh, geometry: g } of colony.group.children) {
        if (isMesh && g.isInstancedBufferGeometry) {
          triangles += (g.index || g.attributes.position).count / 3 * g.instanceCount;
        }
      }
      return { drawn: colony.drawn, triangles };
    });
    console.log('Manifesto endpoint', viewport, result);
    assert.ok(result.triangles > 0, 'No aerial shells at the endpoint');
  } else if (aerial) {
    // The handler and the subsequent frames are different costs. A fast
    // click can still be followed by a stalled GPU.
    const result = await page.evaluate(async () => {
      const button = document.querySelector('.j-rail-manifesto-item');
      const start = performance.now();
      button.click();
      const clickMs = performance.now() - start;
      if (!document.querySelector('.j-manifesto.is-open')) throw Error('Manifesto did not open');
      const frame = () => new Promise(resolve => requestAnimationFrame(() => resolve(performance.now())));
      let previous = await frame();
      const firstCallbackMs = previous - start;
      const gaps = [];
      while (previous - start < 8000 || !gaps.length) {
        const now = await frame();
        gaps.push(now - previous);
        previous = now;
      }
      gaps.sort((a, b) => a - b);
      return { clickMs, firstCallbackMs, frames: gaps.length, medianGapMs: gaps[Math.floor(gaps.length / 2)],
        p95GapMs: gaps[Math.floor(gaps.length * .95)], longestGapMs: gaps.at(-1) };
    });
    console.log('Manifesto', result);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
