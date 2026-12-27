import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  ['/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);

test('popover retargets preserve entrances, park media once, and stop hidden animations', async t => {
  const bundle = await build({
    stdin: {
      contents: `export { createPopover } from './journey/ui/dom.js';
        export { createPopoverTier } from './journey/ui/popover-tier.js';`,
      resolveDir: process.cwd(),
    },
    bundle: true, globalName: 'detailTest', write: false,
  });
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // All media stays local to the test. The topic builder uses the real
  // fallback data and exercises its normal delayed hydration path.
  await page.route('**/*', route => {
    if (route.request().url() === 'http://localhost/') {
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body class="hero-entry-ready"><main></main></body>' });
    }
    if (route.request().url().endsWith('/assets/cards/discord/fallback.json')) {
      return route.fulfill({ path: 'assets/cards/discord/fallback.json' });
    }
    return route.abort();
  });
  await page.goto('http://localhost/');
  for (const path of ['journey/site.css', 'journey/cards/cards.css']) await page.addStyleTag({ path });
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const open = await page.evaluate(() => {
    const { createPopover, createPopoverTier } = detailTest;
    const host = document.querySelector('main');
    const shell = createPopover(host);
    const { pop } = shell;
    let active = null;
    const nothing = () => {};
    const tier = createPopoverTier({
      shell, owner: { listen: (el, ...args) => el.addEventListener(...args), timer: setTimeout.bind(window) },
      hotState: { hottest: accepts => active && accepts(active) ? active : null, disarm: nothing },
      selection: { reveal: nothing, clearReveal: nothing, setCommitted: nothing, dropCommittedIf: nothing },
      focusReturn: { remember: nothing, restore: nothing },
      announce: nothing, requireVesselFree: nothing, onOpen: nothing,
      reduceMotion: matchMedia('(prefers-reduced-motion: reduce)'),
    });
    let emptyLoads = 0, dotReads = 0;
    const load = HTMLMediaElement.prototype.load;
    HTMLMediaElement.prototype.load = function() {
      if (!this.hasAttribute('src')) emptyLoads++;
      return load.call(this);
    };
    const width = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { ...width, get() {
      if (this.classList.contains('dc-dot')) dotReads++;
      return width.get.call(this);
    } });
    const chips = {};
    for (const id of ['ados', 'hivemind', 'discord', 'agent', 'arca']) {
      const btn = document.createElement('button');
      btn.className = 'j-hot vis';
      host.appendChild(btn);
      chips[id] = { btn, id, preview: tier.previewFor(id) };
    }
    const show = id => { active = chips[id]; tier.sync(); };
    const hide = () => { active = null; tier.hide(); };
    const entry = () => pop.getAnimations().find(a => a.animationName === 'j-detail-arrive');
    const pin = id => { active = chips[id]; tier.pin(active, null); };
    window.detail = { show, hide, pin, tier, pop, entry, emptyLoads: () => emptyLoads, reads: () => dotReads };
    show('ados');
    const first = entry();
    tier.pin(active, active.btn);
    const pinned = first && entry() === first;
    const keyboard = [...pop.querySelectorAll('button')].every(button => button.tabIndex === 0);
    tier.unpin();
    const movie = pop.querySelector('video');
    hide();
    show('ados'); // return during the exit, before teardown
    const same = movie === pop.querySelector('video') && !pop.classList.contains('j-pop-exit');
    const writes = new MutationObserver(nothing);
    writes.observe(pop, { attributes: true, attributeFilter: ['data-side'] });
    for (let i = 0; i < 60; i++) tier.frame();
    const sides = writes.takeRecords().length;
    writes.disconnect();
    hide();
    return { pinned, keyboard, same, sides, emptyLoads };
  });
  assert.deepEqual(open, { pinned: true, keyboard: true, same: true, sides: 0, emptyLoads: 0 });
  await page.waitForFunction(() => !detail.tier.isShowing());
  const idle = await page.evaluate(() => {
    const { tier, pop, show, entry, emptyLoads, hide } = detail;
    for (let i = 0; i < 8; i++) tier.sync();
    show('hivemind');
    const count = emptyLoads();
    const current = entry();
    show('ados');
    const next = entry();
    show('hivemind');
    const restarts = !!current && !!next && current !== next && next !== entry();
    const spinner = getComputedStyle(pop.querySelector('.hm-spinner')).animationName;
    hide();
    return { count, restarts, again: emptyLoads(), spinner };
  });
  assert.deepEqual(idle, { count: 1, restarts: true, again: 2, spinner: 'hm-spin' });
  await page.waitForFunction(() => !detail.tier.isShowing());
  assert.equal(await page.evaluate(() => getComputedStyle(detail.pop.querySelector('.hm-spinner')).animationName), 'none');
  // A deep link pins the disclosure before any of its topic controls exist.
  await page.evaluate(() => detail.pin('discord'));
  await page.waitForSelector('.dc-live .dc-dot.dc-filling', { state: 'attached', timeout: 5000 });
  assert.deepEqual(await page.evaluate(() => {
    const dots = [...detail.pop.querySelectorAll('.dc-dot')];
    detail.firstDot = dots[0];
    const pinned = dots.every(b => b.tabIndex === 0);
    detail.tier.unpin();
    return { pinned, transient: dots.every(b => b.tabIndex === -1) };
  }), { pinned: true, transient: true });
  assert.equal(await page.evaluate(() => detail.reads()), 0);
  await page.evaluate(() => detail.pop.querySelectorAll('.dc-dot')[1].click());
  await page.waitForFunction(() => detail.pop.querySelectorAll('.dc-dot')[1].classList.contains('dc-filling'));
  assert.equal(await page.evaluate(() => detail.reads()), 0);
  await page.evaluate(() => detail.pop.querySelectorAll('.dc-dot')[1].click());
  await page.waitForFunction(() => detail.reads() === 1);
  assert.equal(await page.evaluate(() => getComputedStyle(detail.pop.querySelector('.dc-filling'), '::after').animationName), 'dc-fill');
  await page.evaluate(() => detail.hide());
  await page.waitForFunction(() => !detail.tier.isShowing());
  assert.equal(await page.locator('.dc-live').count(), 0);
  assert.equal(await page.evaluate(() => {
    detail.show('discord');
    return detail.firstDot === detail.pop.querySelector('.dc-dot');
  }), true, 'same topics reuse their controls');
  // Force the command to wrap. A growing line still follows the cursor,
  // without measuring scroll height for every character.
  await page.evaluate(() => {
    detail.show('agent');
    const body = detail.pop.querySelector('.ast-body');
    Object.assign(body.style, { width: '120px', height: '28px' });
    const scroll = body.scrollTo.bind(body);
    detail.scrolls = [];
    body.scrollTo = options => {
      detail.scrolls.push(options.top);
      scroll(options);
    };
  });
  await page.waitForSelector('.ast-agent', { state: 'attached', timeout: 8000 });
  const typed = await page.evaluate(() => ({
    rows: new Set(detail.scrolls).size, calls: detail.scrolls.length,
    text: detail.pop.querySelector('.ast-user .ast-text').textContent.length,
  }));
  assert.ok(typed.rows >= 2 && typed.calls < typed.text / 2, JSON.stringify(typed));
  await page.evaluate(() => detail.hide());
  await page.waitForFunction(() => !detail.tier.isShowing());
  assert.equal(await page.locator('.ast-line').count(), 0);
  // Deliver one delayed swap in this task, before the test's intentionally
  // blocked video URLs can report "error" and restore the poster themselves.
  const media = await page.evaluate(() => {
    const { show, pop } = detail;
    show('ados');
    const movie = pop.querySelector('.ad-preview');
    const poster = pop.querySelector('.ad-poster');
    const next = pop.querySelector('.ad-next');
    Object.defineProperty(movie, 'paused', { configurable: true, value: false });
    movie.dispatchEvent(new Event('playing'));
    const playing = movie.classList.contains('on') && poster.style.visibility === 'hidden';
    let swap;
    const schedule = window.setTimeout;
    try {
      window.setTimeout = (fn, delay, ...args) => {
        if (delay !== 500) return schedule(fn, delay, ...args);
        swap = fn;
        return -1;
      };
      next.click();
    } finally { window.setTimeout = schedule; }
    movie.play = () => Promise.reject(new Error('autoplay veto'));
    swap();
    const fallback = !movie.classList.contains('on') && !poster.style.visibility;
    delete movie.paused;
    show('arca');
    movie.dispatchEvent(new Event('playing'));
    const parked = !movie.classList.contains('on') && !poster.style.visibility;
    const fig = pop.querySelector('.ag-panel');
    const video = fig.querySelector('video');
    Object.defineProperty(video, 'paused', { configurable: true, value: false });
    fig.dispatchEvent(new Event('pointerenter'));
    video.dispatchEvent(new Event('playing'));
    const lit = video.classList.contains('playing');
    fig.dispatchEvent(new Event('pointerleave'));
    video.dispatchEvent(new Event('playing'));
    delete video.paused;
    return { playing, fallback, parked, lit, late: video.classList.contains('playing') };
  });
  assert.deepEqual(media, { playing: true, fallback: true, parked: true, lit: true, late: false });
  // An in-flight crossfade may not restart the decoder once motion stops.
  await page.evaluate(() => {
    detail.show('ados');
    detail.pop.querySelector('.ad-next').click();
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => !detail.pop.querySelector('.ad-preview').hasAttribute('src'));
  await page.evaluate(() => detail.pop.querySelector('.ad-next').click());
  await page.waitForTimeout(540);
  assert.equal(await page.evaluate(() =>
    !detail.pop.querySelector('.ad-preview').hasAttribute('src') &&
      detail.pop.querySelector('.ad-poster').src.endsWith('/paris-2025-thumb.jpg')), true);
  await page.evaluate(() => detail.show('agent'));
  assert.equal(await page.locator('.ast-line').count(), 7);
  await page.evaluate(() => detail.hide());
  assert.equal(await page.evaluate(() => detail.tier.isShowing()), false);
  assert.deepEqual(errors, []);
});
