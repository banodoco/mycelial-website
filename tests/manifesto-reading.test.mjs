import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { CONTENT } from '../content/content.js';

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  ['/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);

test('Manifesto keeps the clipped heading and mobile reading insets local across resizes', async t => {
  const browser = await chromium.launch({ executablePath, args: ['--disable-webgl'] });
  t.after(() => browser.close());
  const phone = { width: 390, height: 844 };
  const page = await browser.newPage({ viewport: phone, reducedMotion: 'no-preference' });
  // Load the shipped styles and fonts without a server or a graphics context.
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== 'http://manifesto.test') return route.abort();
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: `
      <!DOCTYPE html><link rel="stylesheet" href="/hero.css">
      <link rel="stylesheet" href="/journey/site.css">
      <link rel="stylesheet" href="/journey/cards/cards.css">
      <link rel="stylesheet" href="/mycelial.css"><body></body>` });
    return route.fulfill({ path: fileURLToPath(new URL(`..${url.pathname}`, import.meta.url)) });
  });
  await page.goto('http://manifesto.test/');
  await page.evaluate(async () => {
    const { createManifestoBranch } = await import('/journey/manifesto/branch.js');
    const vector = (x, y, z) => ({
      x, y, z, clone() { return vector(this.x, this.y, this.z); },
      set(x, y, z) { Object.assign(this, { x, y, z }); },
    });
    const camera = { position: vector(-14.72, 2.73, 2.7), up: vector(0, 1, 0), aspect: innerWidth / innerHeight,
      fov: 45.5, far: 100, userData: {}, updateProjectionMatrix() {}, lookAt() {} };
    const controls = { target: vector(-3.06, .83, -1.94), enabled: true, update() {} };
    window.branch = createManifestoBranch({ camera, controls,
      scene: { fog: { near: 7, far: 20 } }, groups: { sway: { traverse() {} } } });
    await document.fonts.ready;
    window.branch.begin();
  });
  const title = page.getByRole('heading', { name: CONTENT.manifesto.title, exact: true });
  assert.equal(await title.count(), 1);
  assert.equal(await page.getByRole('region', { name: CONTENT.manifesto.title, exact: true }).count(), 2);
  for (const viewport of [phone, { width: 720, height: 900 }, { width: 721, height: 900 },
    { width: 1440, height: 900 }, phone]) {
    await page.setViewportSize(viewport);
    const state = await title.evaluate(async heading => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const style = getComputedStyle(heading);
      return [style.position, style.width, style.height, style.clipPath, heading.getAnimations({ subtree: true }).length];
    });
    assert.deepEqual(state, ['absolute', '1px', '1px', 'inset(50%)', 0]);
  }
  const result = await page.evaluate(() => {
    const lines = document.querySelector('.j-manifesto-lines');
    const tick = n => { for (let i = 0; i < n; i++) window.branch.update(.049); };
    tick(80);
    const top = parseFloat(getComputedStyle(lines).paddingTop);
    const inherited = ['--reading-pad-top', '--reading-pad-bottom', '--reading-mask-top']
      .map(name => getComputedStyle(lines.firstElementChild).getPropertyValue(name));
    const scroll = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop');
    let writes = 0;
    Object.defineProperty(lines, 'scrollTop', {
      get: scroll.get,
      set(value) { writes++; scroll.set.call(this, value); },
    });
    const paragraphs = lines.querySelectorAll('.j-manifesto-line');
    let absorbed = 0, overflowing = 0, redundant = 0;
    for (let i = 0; i < 700; i++) {
      const fits = lines.scrollTop === 0 && lines.scrollHeight <= lines.clientHeight;
      const visible = window.branch.shownLines;
      const inset = parseFloat(getComputedStyle(lines).paddingTop);
      writes = 0;
      tick(1);
      const remaining = parseFloat(getComputedStyle(lines).paddingTop);
      if (window.branch.shownLines === visible && lines.scrollTop === 0 && remaining > 0 && remaining < inset) {
        if (fits) absorbed++;
        else if (visible >= 2 && paragraphs[visible - 1].getBoundingClientRect().bottom
            > lines.getBoundingClientRect().bottom + 6) overflowing++;
        else continue;
        redundant += writes;
      }
    }
    writes = 0;
    tick(30);
    const settled = [lines.scrollTop, parseFloat(getComputedStyle(lines).paddingTop), writes];
    return { top, inherited, settled, absorbed, overflowing, redundant };
  });
  assert.ok(result.top > 24, 'first paragraph is centred');
  assert.deepEqual(result.inherited, ['', '', '']);
  assert.ok(result.absorbed > 0, 'the opening inset absorbs movement while the column fits');
  assert.ok(result.overflowing > 0, 'the inset also absorbs movement with a paragraph below the fold');
  assert.equal(result.redundant, 0, 'no scroll writes while the inset absorbs movement and neither edge can change');
  assert.ok(result.settled[0] > 0, 'the follower has reached the later paragraphs');
  assert.equal(result.settled[1], 0, 'the opening inset has retired');
  assert.equal(result.settled[2], 0, 'a settled reading box has no per-frame scroll writes');

  const finishReturn = () => page.evaluate(() => {
    for (let i = 0; i < 300 && window.branch.active; i++) window.branch.update(.049);
    if (window.branch.active) throw Error('return did not finish');
  });
  // Hold the camera still while the panel fades. Only the text should
  // retire. The reading shade and the return camera have a longer clock.
  await page.evaluate(() => {
    const panel = document.querySelector('.j-manifesto-panel');
    if (getComputedStyle(panel).opacity !== '1') throw Error('manuscript is not visible');
    if (!panel.querySelector('.manifesto-vitality-glyph').getAnimations().length) throw Error('missing letter animation');
    window.branch.returnTo();
    const duration = '--manifesto-return-s';
    const root = panel.closest('.j-manifesto');
    if (!getComputedStyle(root, '::before').getPropertyValue(duration)) throw Error('missing shade timing');
    if (getComputedStyle(panel.querySelector('.j-manifesto-word')).getPropertyValue(duration)) {
      throw Error('return timing leaked to manuscript words');
    }
  });
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.j-manifesto-panel')).opacity === '0'
    && !document.querySelector('.manifesto-vitality-glyph').getAnimations().length, null, { timeout: 5000 });
  const chrome = await page.evaluate(() => {
    const root = document.querySelector('.j-manifesto');
    const style = () => {
      const css = getComputedStyle(root);
      return [css.getPropertyValue('--manifesto-pad'), css.paddingBottom];
    };
    const before = style();
    for (let i = 0; i < 300 && document.body.classList.contains('j-manifesto-open'); i++) window.branch.update(.049);
    return { before, after: style(), open: root.classList.contains('is-open'),
      closing: document.body.classList.contains('j-manifesto-closing') };
  });
  assert.ok(chrome.open && chrome.closing && chrome.before[0]);
  assert.deepEqual(chrome.after, chrome.before, 'restoring the controls must not restyle every hidden word');
  await finishReturn();
  assert.equal(await page.locator('.j-manifesto-panel.ink-retired').count(), 0);
  const partial = await page.evaluate(() => {
    window.branch.begin();
    const lines = document.querySelector('.j-manifesto-lines');
    if (lines.querySelector('.is-arriving, .is-done, .is-settled')) throw Error('ink survived reopening');
    for (let i = 0; i < 80; i++) window.branch.update(.049);
    if (!lines.querySelector('.is-arriving')) throw Error('word clock failed to restart');
    const hidden = document.querySelectorAll('.j-manifesto-line[hidden]').length;
    window.branch.returnTo();
    return hidden;
  });
  assert.ok(partial > 0, 'the phone visit ended with some paragraphs still hidden');
  await finishReturn();
  await page.setViewportSize({ width: 1280, height: 720 });
  const desktop = await page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    window.branch.prewarm();
    const hidden = document.querySelectorAll('.j-manifesto-line[hidden]').length;
    window.branch.begin();
    const lines = document.querySelector('.j-manifesto-lines');
    const panel = document.querySelector('.j-manifesto-panel');
    const bottom = lines.lastElementChild.getBoundingClientRect().bottom;
    const limit = panel.getBoundingClientRect().bottom;
    const accent = lines.querySelector('[data-strand]:not(a *)');
    const paragraph = accent.closest('.j-manifesto-line');
    paragraph.classList.add('shown');
    paragraph.classList.remove('is-settled');
    accent.classList.add('is-arriving');
    const before = getComputedStyle(accent).pointerEvents;
    window.branch.returnTo();
    const after = getComputedStyle(accent).pointerEvents;
    window.branch.destroy();
    return { hidden, bottom, limit, before, after };
  });
  assert.equal(desktop.hidden, 0, 'desktop prewarm measures the complete manuscript');
  assert.deepEqual([desktop.before, desktop.after], ['auto', 'none'], 'the departing accent releases the pointer');
  assert.ok(desktop.bottom <= desktop.limit + 1, JSON.stringify(desktop));
});
