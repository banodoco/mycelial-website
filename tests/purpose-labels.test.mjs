import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  ['/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);

test('both desktop labels fade when the open tree returns to Purpose', async t => {
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  for (const path of ['journey/site.css', 'mycelial.css']) await page.addStyleTag({ path });
  // The tree stays open (label progress 1) while the two children are gathered.
  // The return can release the labels before the camera ticket is retired.
  const samples = await page.evaluate(() => {
    const rail = document.createElement('nav');
    rail.className = 'j-rail on j-rail-purpose-visible j-rail-purpose-gathering j-rail-purpose-travelling j-rail-purpose-arriving';
    rail.style.setProperty('--purpose-child-label-u', '1');
    rail.innerHTML = ['ownership', 'manifesto'].map(name =>
      `<div class="j-rail-slot j-rail-minor j-rail-purpose-child j-rail-purpose-${name}">
         <a class="j-rail-item"><span class="j-rail-name">${name}</span></a>
       </div>`).join('');
    document.body.append(rail);
    const labels = [...rail.querySelectorAll('.j-rail-name')];
    const opacity = () => labels.map(label => Number(getComputedStyle(label).opacity));
    const hidden = opacity();
    rail.classList.remove('j-rail-purpose-gathering');
    rail.classList.add('j-rail-purpose-labels-above');
    const start = opacity();
    const fades = labels.flatMap(label => label.getAnimations().filter(a => a.transitionProperty === 'opacity'));
    for (const fade of fades) {
      fade.pause();
      fade.currentTime = fade.effect.getTiming().duration / 2;
    }
    const mid = opacity();
    rail.classList.remove('j-rail-purpose-arriving', 'j-rail-purpose-travelling');
    const landed = opacity();
    for (const fade of fades) fade.finish();
    return { hidden, start, mid, landed, end: opacity() };
  });
  assert.deepEqual(samples.hidden, [0, 0]);
  assert.deepEqual(samples.start, [0, 0], 'opening the branches must not flash either name');
  assert.ok(samples.mid.every(value => value > 0.1 && value < 0.9));
  assert.deepEqual(samples.landed, samples.mid, 'retiring the ticket preserves the fade');
  assert.deepEqual(samples.end, [1, 1]);
});
