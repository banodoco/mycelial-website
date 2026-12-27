// Run against a packaged release, e.g. TEST_URL=http://127.0.0.1:8137 node tools/profile-journey.mjs
// Keep timings descriptive. Software GL is useful for finding work, not for estimating device FPS.
// CPU_RATE=3 node tools/profile-journey.mjs --frames [--portrait] [--cpu-only]
// --matrix visits every ordered pair of views and tests mid-flight retargets.
// --route=connect,final,owned selects specific destinations from Mission.
// --touch emulates a phone, including coarse input and a mobile viewport.
// --camera measures through camera landing, excluding trailing chapter reveals.
// Each restCheck counts wakeups and residual movement after the first
// landing, including corrections that end before the last dwell sample.
// --long-frames adds the browser's longest frames and script attributions.
// --cpu-only uses the scene's diagnostic draw switch after boot. It still runs
// the camera, simulation, DOM, idle jobs and texture preparation.
// DWELL_MS=8000 observes each destination for longer. BUSY_MS=18 injects a
// short task every 180 ms on this test page only, after boot. These intervals
// include the artificial work and should only be compared at the same load.
// Add --continuous to run the load across navigation boundaries.
import { observeJourney, visitJourney } from './profile-visits.mjs';
import { allDestinations, browserMetrics, browserWork, contentionTimer, distribution, longFrameReader, profileLoad, trackProfileErrors, visitTimings, withDeadline } from './transition-profile.mjs';
import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';

const url = process.env.TEST_URL || 'http://127.0.0.1:8137/';
const cpuOnly = process.argv.includes('--cpu-only');
const matrix = process.argv.includes('--matrix');
const selected = process.argv.find(arg => arg.startsWith('--route='))?.slice(8).split(',');
const touch = process.argv.includes('--touch');
const cameraOnly = process.argv.includes('--camera');
const frames = matrix || cpuOnly || cameraOnly || selected || process.argv.includes('--frames') || process.argv.includes('--long-frames');
const rate = Number(process.env.CPU_RATE || 1);
const { busyMs, dwellMs, continuous } = profileLoad(1000);
assert.ok(Number.isFinite(rate) && rate >= 1, 'CPU_RATE must be a slowdown factor of at least 1');
assert.ok(frames || (!busyMs && !process.env.DWELL_MS), 'Use --frames, --matrix or --route for load and dwell tests');
const endpoint = process.argv.includes('--endpoint');
const aerial = endpoint || process.argv.includes('--aerial');
assert.ok(!(frames && aerial), 'Measure frames and aerial poses in separate runs');
const mbps = Number(process.env.MBPS ?? (aerial || frames ? 0 : 6));
const viewport = touch || process.argv.includes('--portrait') ? { width: 390, height: 844 } : aerial || frames ? { width: 1440, height: 900 } : { width: 412, height: 780 };
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  ['/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
const browser = await chromium.launch({ executablePath });
try {
  const page = await browser.newPage({ viewport, isMobile: touch, hasTouch: touch, reducedMotion: endpoint ? 'reduce' : 'no-preference' });
  const errors = trackProfileErrors(page, new URL(url).origin);
  page.on('console', m => { if (m.text().startsWith('[baked]')) console.log(m.text()); });
  if (mbps > 0) {
    const session = await page.context().newCDPSession(page);
    await session.send('Network.emulateNetworkConditions', {
      offline: false, latency: 60, downloadThroughput: mbps * 125000, uploadThroughput: 1250000,
    });
  }
  await page.addInitScript(observeJourney);
  const target = new URL(url);
  if (aerial || frames) target.searchParams.set('nointro', '1');
  for (const visit of (aerial || frames ? ['direct'] : ['cold', 'repeat'])) {
    await page.goto(target.href, { waitUntil: 'commit' });
    await page.waitForFunction(() => performance.getEntriesByName('journey-interactive').length ||
      performance.getEntriesByName('journey-fallback').length, null, { polling: 150, timeout: 90000 });
    const data = await page.evaluate(() => {
      const entries = performance.getEntriesByType('resource');
      const marks = ['paint', 'mark'].flatMap(type => performance.getEntriesByType(type));
      return {
        contextChanges: window.__profileContextChanges,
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
    assert.deepEqual(data.contextChanges, [], 'WebGL context changed during startup');
    assert.deepEqual(errors, []);
  }
  if (frames) {
    await measureFrames(page);
  } else if (endpoint) {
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
    const result = await withDeadline(page.evaluate(async () => {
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
      return { clickMs, firstCallbackMs, gaps };
    }), 'Manifesto', 90000);
    const { frames: count, p50, p95, max } = distribution(result.gaps);
    console.log('Manifesto', { clickMs: result.clickMs, firstCallbackMs: result.firstCallbackMs, frames: count,
      medianGapMs: p50, p95GapMs: p95, longestGapMs: max });
  }
  const reported = await withDeadline(page.evaluate(() => ({
    errors: window.__pageErrors ?? 0, contextChanges: window.__profileContextChanges,
  })), 'checking journey errors', 10000);
  assert.deepEqual(errors, []);
  assert.deepEqual(reported, { errors: 0, contextChanges: [] }, 'Journey reported errors during profiling');
  if (frames) console.log('Profile complete');
} finally {
  await browser.close();
}

async function measureFrames(page) {
  await page.waitForFunction(() => window.journey?.atRest, null, { timeout: 90000 });
  if (cpuOnly) await page.evaluate(() => window.sceneApi.setRenderEnabled(false));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  const landingPredicate = cameraOnly ? await page.evaluate(() =>
    typeof window.journey.cameraAtRest === 'boolean' ? 'cameraAtRest' : 'legacyAtRest') : 'atRest';
  console.log('Frame gaps in ms', { viewport, rate, touch, deviceScaleFactor: 1, cameraOnly, landingPredicate, drawing: !cpuOnly, busyMs, dwellMs, continuous });
  const views = ['mission', 'inspire', 'equip', 'connect', 'owned', 'final', 'manifesto'];
  const route = [{ chapter: 'rest' }];
  if (selected) {
    assert.ok(!matrix, 'Choose either --matrix or --route');
    for (const [i, chapter] of selected.entries()) {
      assert.ok(views.includes(chapter), `Unknown chapter: ${chapter}`);
      assert.notEqual(chapter, selected[i - 1] ?? 'mission', 'Select a different chapter for each flight');
      route.push({ chapter });
    }
  } else if (matrix) {
    for (const chapter of allDestinations(views)) route.push({ chapter });
    route.push({ via: 'final', chapter: 'mission' }, { via: 'equip', chapter: 'connect' },
      { via: 'owned', chapter: 'final' }, { via: 'manifesto', chapter: 'final' });
  } else {
    for (const chapter of [...views.slice(1, -1), 'mission']) route.push({ chapter });
  }
  let from = 'mission';
  const startLoad = await contentionTimer(page, busyMs, continuous);
  const collect = await longFrameReader(page);
  for (const { chapter, via } of route) {
    const before = await browserMetrics(cdp);
    const { gaps, flight, handlerMs, redirect, load, times, restCheck } = await withDeadline(page.evaluate(visitJourney, { chapter, via, cameraOnly, startLoad, dwellMs }), [from, via, chapter].filter(Boolean).join(' to '), 135000 + dwellMs);
    const after = await browserMetrics(cdp);
    console.log(JSON.stringify({
      from, via, chapter, ...visitTimings(times), handlerMs: +handlerMs.toFixed(1), firstMs: +gaps[0].toFixed(1),
      ...(redirect && { redirectHandlerMs: +redirect.handlerMs.toFixed(1),
        redirectAtMs: +redirect.atMs.toFixed(1), redirectInFlight: redirect.inFlight,
        redirectGapMs: +gaps[redirect.index].toFixed(1) }),
      travel: distribution(gaps.slice(0, flight)), settled: distribution(gaps.slice(flight)),
      ...distribution(gaps),
      ...browserWork(before, after, gaps.length), restCheck, load, longFrames: await collect?.(times),
    }));
    if (chapter !== 'rest') {
      assert.ok(flight > 1, `Unexpected single-frame landing from ${from} to ${chapter}`);
      from = chapter;
    }
  }
}
