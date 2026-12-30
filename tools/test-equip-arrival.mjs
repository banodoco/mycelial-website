// Exercise real navigation. Compare on scene time so a slow software
// renderer can't skip over a whole formation between two sampled frames.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { INSPIRE_COPY_VISIBLE, INSPIRE_ONSETS_S } from '../journey/constants/copy.js';

const browser = await chromium.launch(process.env.CHROME_BIN
  ? { executablePath: process.env.CHROME_BIN, args: ['--enable-unsafe-swiftshader'] }
  : { channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`${process.env.TEST_URL || 'http://localhost:8137'}/?nointro=1&nowarm=1&pr=.4`);
  const landed = () => page.waitForFunction(() => window.journey?.atRest, null, { timeout: 120000 });
  await landed();
  // On software Chromium keep the camera, shader clocks and DOM running
  // without drawing the WebGL scene on every timing sample.
  if (process.env.CHROME_BIN) await page.evaluate(() => window.sceneApi.setRenderEnabled(false));
  for (const source of ['mission', 'inspire', 'final', 'owned']) {
    if (source !== 'mission') {
      await page.evaluate(id => window.journey.flyTo(id), source);
      await landed();
    }
    const timing = await page.evaluate(async () => {
      const j = window.journey, api = window.sceneApi, equip = j.chapters.equip;
      const markers = j.ui.hotspots.filter(h => h.chapter === 'equip');
      const heading = document.querySelector('.j-block[data-chapter="equip"]');
      const pulses = [], previous = [0, 0], largestStep = [0, 0];
      let lastFrame = null, time = 0, ready = null, visible = null, maxDt = 0;
      const original = api.welcomeFrom;
      api.welcomeFrom = (...args) => {
        pulses.push({ at: time + api.frame().dt, slot: args[2], delay: args[3],
          cameraY: api.camera.position.y, heading: Number(heading.style.opacity) });
        return original(...args);
      };
      try {
        j.flyTo('equip');
        do {
          await new Promise(requestAnimationFrame);
          const { seq, dt } = api.frame();
          if (seq === lastFrame) continue;
          lastFrame = seq;
          time += dt;
          maxDt = Math.max(maxDt, dt);
          if (ready === null && equip.entryReady()) ready = time;
          if (visible === null && markers.some(h => h.a > .05)) visible = time;
          markers.forEach((h, i) => {
            largestStep[i] = Math.max(largestStep[i], h.a - previous[i]);
            previous[i] = h.a;
          });
        } while (!j.atRest && time < 10);
        return { ready, visible, pulses, maxDt, largestStep, final: previous };
      } finally { api.welcomeFrom = original; }
    });
    const { pulses, maxDt, ready, visible } = timing;
    assert.deepEqual(pulses.map(p => p.slot), [0, 1], `${source}: one welcome per icon`);
    const intro = source === 'mission';
    const lead = pulses[0].at - ready;
    assert.ok(ready !== null && Math.abs(lead - (intro ? 0 : .10)) <= maxDt + 1e-6,
      `${source}: camera-safe arrival without a second long wait: ${JSON.stringify(timing)}`);
    assert.ok(visible !== null && visible >= ready && visible < pulses[0].at + .22,
      `${source}: icon becomes visible before its pulse starts: ${JSON.stringify(timing)}`);
    assert.ok(pulses.every(p => p.cameraY > 0), `${source}: welcomes cannot spend underground`);
    assert.ok(pulses.every(p => p.delay === .22), 'keep the icon-before-pulse offset');
    const gap = intro ? INSPIRE_ONSETS_S[1] : .80;
    assert.ok(Math.abs(pulses[1].at - pulses[0].at - gap) <= maxDt + 1e-6, 'two distinct beats');
    if (intro) {
      assert.ok(pulses[0].heading >= INSPIRE_COPY_VISIBLE, 'Otto waits for the heading');
      assert.ok(timing.largestStep.every(step => step < .3), 'neither icon jumps in');
      assert.deepEqual(timing.final, [1, 1], 'both icons finish forming');
    }
    console.log(`PASS ${source} → Equip`, timing);
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
