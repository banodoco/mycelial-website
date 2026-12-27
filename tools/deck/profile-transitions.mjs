// CPU_RATE=3 node tools/deck/profile-transitions.mjs [--matrix] [--touch]
// Run with normal motion against a local serve.py. No page code is replaced.
// Optional BUSY_MS and DWELL_MS match tools/profile-journey.mjs.
// --route=4,3,4 repeats a specific handoff. --long-frames adds script details.
// --legacy-fragments reproduces the older matrix's inbound links for direct jumps.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
// Add --continuous to run the load across navigation boundaries.
import { observeDeck, visitDeck } from '../profile-visits.mjs';
import { allDestinations, browserMetrics, browserWork, contentionTimer, distribution, longFrameReader, profileLoad, trackProfileErrors, visitTimings, withDeadline } from '../transition-profile.mjs';

const matrix = process.argv.includes('--matrix');
const touch = process.argv.includes('--touch');
const legacyFragments = process.argv.includes('--legacy-fragments');
const rate = Number(process.env.CPU_RATE || 1);
const { busyMs, dwellMs, continuous } = profileLoad(750);
assert.ok(Number.isFinite(rate) && rate >= 1);
const url = new URL(process.env.TEST_URL || 'http://127.0.0.1:8137/mycelial/index.html');
url.hash = '';
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || process.env.CHROMIUM_PATH ||
  ['/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
const browser = await chromium.launch({ executablePath });
try {
  const viewport = touch ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  const page = await browser.newPage({ viewport, isMobile: touch, hasTouch: touch });
  const errors = trackProfileErrors(page, url.origin);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await page.addInitScript(observeDeck);
  await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.deckNav?.terminal && window.deckNav.to === 0, null, { timeout: 60000 });
  const slides = await page.locator('.slide').count();
  assert.ok(slides > 1, 'Expected a presentation with multiple slides');
  const views = Array.from({ length: slides }, (_, i) => i + 1);
  const selected = process.argv.find(arg => arg.startsWith('--route='))?.slice(8).split(',').map(Number);
  assert.ok(!selected || !matrix, 'Choose either --matrix or --route');
  if (selected) selected.forEach((to, i) => {
    assert.ok(views.includes(to) && to !== (selected[i - 1] ?? 1), 'Expected a different slide number for each turn');
  });
  const route = selected ?? (matrix ? allDestinations(views) : [...views.slice(1), ...views.slice(0, -1).reverse()]);
  console.log('Deck callback gaps in ms', { viewport, rate, touch, deviceScaleFactor: 1, turns: route.length, busyMs, dwellMs, continuous, legacyFragments });
  let from = 1;
  const startLoad = await contentionTimer(page, busyMs, continuous);
  const collect = await longFrameReader(page);
  for (const to of route) {
    const before = await browserMetrics(cdp);
    const data = await withDeadline(page.evaluate(visitDeck, { from, to, startLoad, dwellMs, legacyFragments }), `${from} to ${to}`, 55000 + dwellMs);
    const after = await browserMetrics(cdp);
    const { gaps, flight, handlerMs, faults } = data;
    console.log(JSON.stringify({ from, to, ...visitTimings(data.times), handlerMs, firstMs: +gaps[0].toFixed(1),
      travel: distribution(gaps.slice(0, flight)), settled: distribution(gaps.slice(flight)),
      ...browserWork(before, after, gaps.length),
      clean: data.clean, faults, errors, load: data.load, longFrames: await collect?.(data.times) }));
    assert.ok(data.clean, `Stale or missing endpoint ${from} to ${to}`);
    assert.deepEqual(errors, []);
    assert.deepEqual(faults, []);
    from = to;
  }
  const faults = await withDeadline(page.evaluate(() => window.turnErrors), 'checking deck errors', 10000);
  assert.deepEqual(errors, []);
  assert.deepEqual(faults, []);
  console.log('Profile complete');
} finally {
  await browser.close();
}
