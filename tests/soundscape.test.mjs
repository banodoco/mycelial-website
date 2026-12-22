// Run with serve.py up. Uses real Web Audio, even on a silent CI machine.
// TEST_URL=http://localhost:8137/ node --test tests/soundscape.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { cameraMix, windEnvelope } from '../journey/audio/soundscape.js';

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  ['/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);

test('movement distinguishes orbit, approach and climb, including reversals', () => {
  const pose = { x: 0, y: 1, z: 0, fwdX: 0, fwdZ: 1 };
  const still = { height: 0, turn: 0, approach: 0, climb: 0 };
  const moving = changes => cameraMix(pose, { ...pose, ...changes }, 0.1, 0);
  assert.deepEqual(cameraMix(null, pose, 0.1, 0), still);
  assert.deepEqual(moving({}), still);
  for (const [component, key] of [['z', 'approach'], ['y', 'climb'], ['fwdX', 'turn']]) {
    const forward = moving({ [component]: 0.1 + pose[component] });
    const reverse = moving({ [component]: pose[component] - 0.1 });
    assert.ok(Math.abs(forward[key]) > 0.05);
    assert.ok(Math.abs(forward[key] + reverse[key]) < 1e-8);
    assert.deepEqual({ ...forward, [key]: 0 }, still);
  }
  assert.deepEqual(cameraMix(pose, { ...pose, y: -2 }, 0, 0), { ...still, height: -1 });
  assert.deepEqual(cameraMix(pose, { ...pose, y: 20 }, 2, 0), { ...still, height: 1 });
  assert.ok(cameraMix(null, pose, 0, 1.5).height < 0);
});

test('the sky wind fades while the camera continues to rise', () => {
  assert.equal(windEnvelope(0.35), 1);
  assert.ok(windEnvelope(1) < 0.25);
  assert.ok(windEnvelope(2) < 0.015);
});

test('fresh loads always start muted regardless of storage and never start on background input', async t => {
  const browser = await chromium.launch({ executablePath, args: ['--autoplay-policy=no-user-gesture-required'] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const url = new URL('/flags.js', process.env.TEST_URL || 'http://localhost:8137/');
  await page.addInitScript(() => {
    window.starts = 0;
    window.AudioContext = class extends AudioContext {
      constructor() { super(); window.starts++; }
    };
  });
  const button = page.locator('button');
  async function visit() {
    await page.goto(url.href);
    await page.addScriptTag({ type: 'module', content: `
      import { attachSoundscape } from '/journey/audio/soundscape.js';
      document.body.innerHTML = '<button disabled>Sound</button>';
      attachSoundscape(document.querySelector('button'));
    ` });
    await page.waitForSelector('button:enabled');
  }
  await visit();
  await page.mouse.click(180, 130);
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate(() => window.starts), 0);
  assert.equal(await button.getAttribute('data-action'), 'Enable sound');
  assert.equal(await button.getAttribute('aria-pressed'), 'false');
  await button.click();
  await page.waitForSelector('button.playing');
  assert.equal(await button.getAttribute('data-action'), 'Mute sound');
  assert.equal(await page.evaluate(() => localStorage.getItem('mycelial.sound')), null);
  // Even if legacy storage contains 'on', a reload always begins muted.
  await page.evaluate(() => localStorage.setItem('mycelial.sound', 'on'));
  await visit();
  await page.mouse.click(180, 130);
  assert.equal(await page.evaluate(() => window.starts), 0);
  assert.equal(await button.getAttribute('aria-pressed'), 'false');
  assert.equal(await button.evaluate(el => el.classList.contains('waiting')), false);
  // Works when localStorage throws.
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('Storage disabled'); } });
  });
  await visit();
  assert.equal(await page.evaluate(() => window.starts), 0);
  await button.click();
  await page.waitForSelector('button.playing');
});

test('menu, title and sound button fade in together on entry', async t => {
  const browser = await chromium.launch({ executablePath, args: ['--autoplay-policy=no-user-gesture-required'] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const base = process.env.TEST_URL || 'http://localhost:8137/';
  await page.goto(new URL('/flags.js', base).href);
  for (const path of ['tokens.css', 'hero.css', 'journey/site.css', 'mycelial.css'])
    await page.addStyleTag({ url: new URL(path, base).href });
  await page.evaluate(async () => {
    const { attachSoundscape } = await import('/journey/audio/soundscape.js');
    const doc = new DOMParser().parseFromString(await (await fetch('/')).text(), 'text/html');
    const sound = doc.querySelector('.sound-toggle');
    document.body.classList.add('hero-entry-pending');
    document.body.replaceChildren(sound, doc.querySelector('h1'), doc.querySelector('.j-rail-preboot'));
    attachSoundscape(sound);
  });
  const button = page.locator('.sound-toggle');
  assert.equal(await button.isVisible(), false);
  assert.equal(await button.getAttribute('aria-pressed'), 'false');
  const fades = await page.evaluate(async () => {
    document.body.classList.remove('hero-entry-pending');
    return Promise.all(['.sound-toggle', 'h1 .hl', '.j-rail-preboot'].map(async selector => {
      const fade = document.querySelector(selector).getAnimations().find(a => a.animationName === 'fade-on');
      await fade.ready;
      return [fade.startTime, fade.effect.getTiming()];
    }));
  });
  assert.deepEqual(fades[0], fades[1]);
  assert.deepEqual(fades[0], fades[2]);
});

test('sound follows the live scene only after explicit activation and survives pagehide/pageshow', async t => {
  const browser = await chromium.launch({ executablePath,
    args: ['--enable-unsafe-swiftshader', '--autoplay-policy=document-user-activation-required'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 800, height: 550 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    window.contexts = [];
    window.AudioContext = class extends AudioContext {
      constructor(...args) { super(...args); window.contexts.push(this); }
      createBiquadFilter() {
        const node = super.createBiquadFilter();
        this.filters ??= [];
        this.filters.push(node);
        return node;
      }
    };
  });
  const url = new URL('?nointro=1&nowarm=1', process.env.TEST_URL || 'http://localhost:8137/');
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  const toggle = page.getByRole('button', { name: 'Soundscape' });
  await page.waitForFunction(() => window.journey, null, { timeout: 90000 });
  assert.equal(await toggle.getAttribute('data-action'), 'Enable sound');
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
  assert.equal(await page.evaluate(() => window.contexts.length), 0);
  // Background click must NOT start audio.
  await page.mouse.click(15, 150);
  assert.equal(await page.evaluate(() => window.contexts.length), 0);
  // Unlock between animation frames. A missed stem should never replay
  // if the clock has already reached the gills when audio begins.
  await page.evaluate(() => {
    window.stages = [];
    window.introClock = {
      current: 'stem',
      get growthStage() { window.stages.push(this.current); return this.current; },
    };
    window.sceneApi.soundscape.growth(window.introClock);
    window.introClock.current = 'gills';
  });
  await toggle.click();
  await page.waitForFunction(() => window.contexts[0]?.state === 'running');
  await page.waitForSelector('.sound-toggle.playing');
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await page.evaluate(() => window.stages), ['gills']);
  await page.evaluate(() => { window.introClock.complete = true; });
  // colony isolates the tap. Both stem and cap open the bass harmonics,
  // so compare them directly to measure the cap string ringing down.
  const levels = await page.evaluate(async () => {
    const { createColony } = await import(window.__runtimeBase + 'journey/audio/score.js');
    const rate = 44100;
    async function render(kind) {
      const ctx = new OfflineAudioContext(2, 4 * rate, rate);
      const song = createColony(ctx, 8723, () => 0.5);
      song.volume(0.82);
      song.schedule(4);
      if (kind) song.touch(kind, 0.04, undefined, 0.5);
      const audio = await ctx.startRendering();
      return audio.getChannelData(1);
    }
    const base = await render();
    const cap = await render('cap');
    const stem = await render('stem');
    const ground = await render('ground');
    function difference(a, b, start, end) {
      let sum = 0;
      for (let i = rate * start; i < rate * end; i++) sum += (a[i] - b[i]) ** 2;
      return Math.sqrt(sum / ((end - start) * rate));
    }
    return {
      before: difference(base, cap, 0, 0.45),
      strike: difference(base, cap, 0.5, 0.7),
      ring: difference(stem, cap, 0.8, 1.1),
      // The longest cap mode lasts just over two seconds after contact.
      late: difference(stem, cap, 2.6, 3.6),
      distinct: difference(stem, ground, 0.5, 0.7),
    };
  });
  assert.ok(levels.before < 1e-6); // Floating-point summation noise below -120 dBFS.
  assert.ok(levels.strike > 0.001 && levels.distinct > 0.001);
  assert.ok(levels.ring > 0.002 && levels.ring < levels.strike, JSON.stringify(levels));
  assert.ok(levels.late < levels.ring * 0.1, JSON.stringify(levels));

  for (const chapter of ['connect', 'owned', 'final']) {
    await page.evaluate(async id => {
      const { restProgress } = await import('/journey/route.js');
      window.journey.scrollTo(restProgress(id));
    }, chapter);
    await page.waitForFunction(id => {
      const cutoff = window.contexts[0].filters.find(n => n.type === 'lowpass').frequency.value;
      if (id === 'owned') return cutoff < 1400;
      if (id === 'connect') return cutoff > 6600;
      return cutoff > 4500 && cutoff < 6400;
    }, chapter);
  }
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await page.waitForFunction(() => window.contexts[0].state === 'suspended');
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await page.waitForFunction(() => window.contexts[0].state === 'running');
  assert.equal(await page.evaluate(() => window.contexts.length), 1);
  await page.evaluate(() => window.sceneApi.setRenderEnabled(false));

  await toggle.tap();
  await page.waitForFunction(() => window.contexts[0].state === 'suspended');
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await toggle.waitFor();
  await page.mouse.click(15, 150);
  assert.equal(await page.evaluate(() => window.contexts.length), 0);
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
  await toggle.press('Space');
  await page.waitForFunction(() => window.contexts[0]?.state === 'running');
  assert.deepEqual(errors, []);
});

test('a phone tap starts sound beside the menu without moving the journey', async t => {
  const browser = await chromium.launch({ executablePath,
    args: ['--enable-unsafe-swiftshader', '--autoplay-policy=document-user-activation-required'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
  const url = new URL('?nointro=1&nowarm=1', process.env.TEST_URL || 'http://localhost:8137/');
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.journey, null, { timeout: 90000 });
  await page.evaluate(() => window.sceneApi.setRenderEnabled(false));
  const sound = page.locator('.sound-toggle');
  assert.equal(await sound.getAttribute('data-action'), 'Enable sound');
  const wave = sound.locator('svg');
  const slash = wave.locator('.mute-slash');
  const bar = wave.locator('path').nth(2);
  const ink = () => bar.evaluate(el => {
    const style = getComputedStyle(el);
    return [style.stroke, Number(style.opacity)];
  });
  const [mutedStroke, mutedOpacity] = await ink();
  const checkStill = async () => {
    const before = await bar.getAttribute('d');
    await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
    assert.equal(await bar.getAttribute('d'), before, 'muted meter stays completely still');
    assert.equal(await bar.evaluate(el => el.getAnimations().length), 0);
    const [s, o] = await ink();
    assert.equal(s, mutedStroke);
    assert.ok(o < 0.6, `expected dimmed muted icon opacity, got ${o}`);
  };
  assert.ok(await slash.isVisible(), 'muted from first paint');
  assert.equal(await sound.evaluate(el => getComputedStyle(el).webkitTapHighlightColor), 'rgba(0, 0, 0, 0)');
  await checkStill();
  const box = await sound.boundingBox();
  const menu = await page.locator('.j-rail-menu').boundingBox();
  const logo = await page.locator('.ui .logo').boundingBox();
  assert.equal(box.y, menu.y);
  assert.ok(box.width >= 44 && box.height >= 44);
  assert.ok(logo.x + logo.width < box.x && box.x + box.width < menu.x);
  // A small movement beginning on the control must stay with the browser.
  const allowed = await sound.evaluate(button => {
    const { x, y } = button.getBoundingClientRect();
    return ['touchstart', 'touchmove', 'touchend'].map((type, i) => {
      const touch = new Touch({ identifier: 1, target: button, clientX: x + 20, clientY: y + 20 + i });
      return button.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true,
        touches: i === 2 ? [] : [touch], changedTouches: [touch] }));
    });
  });
  assert.deepEqual(allowed, [true, true, true]);
  assert.equal(await sound.getAttribute('aria-pressed'), 'false');
  await sound.tap();
  await page.waitForSelector('.sound-toggle.playing');
  assert.equal(await page.evaluate(() => window.journey.chapter), 'mission');
  assert.equal(await slash.isVisible(), false);
  assert.equal(await bar.evaluate(el => el.getAnimations().length), 0, 'only the live meter drives playback');
  const [playingStroke, playingOpacity] = await ink();
  assert.equal(playingStroke, mutedStroke, 'playback keeps the same gold');
  assert.equal(playingOpacity, 1, 'playing bars are full opacity');
  const shapeBefore = await bar.getAttribute('d');
  await page.waitForFunction(([el, d]) => el.getAttribute('d') !== d,
    [await bar.elementHandle(), shapeBefore], { timeout: 3500 });
  await sound.tap();
  assert.equal(await sound.getAttribute('aria-pressed'), 'false');
  assert.equal(await wave.locator('path').count(), 7);
  assert.ok(await slash.isVisible(), 'mute mark returns when playback stops');
  await checkStill();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await bar.evaluate(el => el.getAnimations().length), 0);
  assert.ok(await slash.isVisible(), 'muted state is independent of motion');
});

test('only explicit play requests the media session and releases it on mute or page hide', async t => {
  const browser = await chromium.launch({ executablePath,
    args: ['--autoplay-policy=document-user-activation-required'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ hasTouch: true });
  await page.goto(new URL('/flags.js', process.env.TEST_URL || 'http://localhost:8137/').href);
  await page.addScriptTag({ type: 'module', content: `
    import { attachSoundscape } from '/journey/audio/soundscape.js';
    Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' }, configurable: true });
    document.body.innerHTML = '<button hidden>Sound</button>';
    attachSoundscape(document.querySelector('button'));
  ` });
  const button = page.locator('button');
  const session = () => page.evaluate(() => navigator.audioSession.type);
  await button.waitFor();
  await page.touchscreen.tap(200, 200);
  assert.equal(await session(), 'auto');
  assert.equal(await button.getAttribute('aria-pressed'), 'false');
  await button.tap();
  await page.waitForSelector('button.playing');
  assert.equal(await session(), 'playback');
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  assert.equal(await session(), 'auto');
  assert.equal(await button.getAttribute('aria-pressed'), 'false');
  assert.equal(await button.evaluate(el => el.classList.contains('waiting')), false);
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await page.waitForSelector('button.playing');
  assert.equal(await session(), 'playback');
  await button.tap();
  assert.equal(await session(), 'auto');
  await page.evaluate(() => { navigator.audioSession.type = 'play-and-record'; });
  await button.tap();
  await page.waitForSelector('button.playing');
  assert.equal(await session(), 'play-and-record');
});

test('permitted autoplay and the distinct, bounded foreground voices', async t => {
  const browser = await chromium.launch({ executablePath, args: ['--autoplay-policy=no-user-gesture-required'] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const url = new URL('/flags.js', process.env.TEST_URL || 'http://localhost:8137/');
  await page.goto(url.href);
  await page.addScriptTag({ type: 'module', content: `
    import { attachSoundscape } from '/journey/audio/soundscape.js';
    document.body.innerHTML = '<button hidden></button>';
    attachSoundscape(document.querySelector('button'));
  ` });
  await page.locator('button').click();
  await page.waitForSelector('button.playing');
  const result = await page.evaluate(async () => {
    const { createColony } = await import('/journey/audio/score.js');
    const ctx = new OfflineAudioContext(2, 44100 * 6, 44100);
    const notes = [];
    const osc = ctx.createOscillator.bind(ctx);
    ctx.createOscillator = () => {
      const o = osc();
      const start = o.start.bind(o);
      o.start = time => { notes.push([time, o.frequency.value]); start(time); };
      return o;
    };
    let variation = 0;
    const colony = createColony(ctx, 8723, () => variation);
    notes.length = 0;
    const projects = ['hivemind', 'discord', 'ados'].map(id => {
      colony.arrive(id, 0, 0.1);
      return notes.splice(0);
    });
    colony.cue(false, 0, 'ados', 1);
    colony.cue(false, 0, 'ados', 1.05); // ignore pointer noise
    variation = 1;
    colony.cue(false, 0, 'ados', 1.5);
    const repeats = notes.splice(0);
    colony.word('soil', false, 0, 2);
    colony.word('soil', false, 0, 2.1);
    colony.word('sun', true, 0, 3);
    const words = notes.splice(0);
    for (const phase of ['fall', 'land', 'stem', 'gills', 'spores']) colony.grow(phase, 3.2);
    for (let i = 0; i < 74; i++) colony.bloom(i, i < 9 ? 1 : i < 24 ? 3 : 4, 0, 4);
    colony.volume(0.82, 0);
    const audio = (await ctx.startRendering()).getChannelData(0);
    return { projects, repeats, words, peak: audio.reduce((m, n) => Math.max(m, Math.abs(n)), 0) };
  });
  // Each project gets one onset, with no second answering note.
  for (const group of result.projects) assert.equal(new Set(group.map(n => n[0])).size, 1);
  const primary = result.projects.map(group => group[0]);
  assert.equal(new Set(primary.map(n => n[1])).size, 3);
  assert.ok(primary[2][0] - primary[0][0] > 0.3);
  assert.equal(result.repeats.length, 2);
  const cents = 1200 * Math.log2(result.repeats[1][1] / result.repeats[0][1]);
  assert.ok(Math.abs(cents - 14) < 0.01);
  assert.deepEqual([...new Set(result.words.map(([time]) => time))], [2, 3]);
  assert.ok(result.peak > 0.005 && result.peak < 0.4, String(result.peak));
});

test('opening and project lights stay distinct while words sit behind them', async t => {
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL('/flags.js', process.env.TEST_URL || 'http://localhost:8137/').href);
  const measurements = await page.evaluate(async () => {
    const { createColony } = await import('/journey/audio/score.js');
    const rate = 44100;
    async function render(withCues) {
      const ctx = new OfflineAudioContext(2, 7 * rate, rate);
      const song = createColony(ctx, 8723, () => 0.5);
      song.volume(0.82, 0, 0.026);
      song.schedule(7);
      if (withCues) {
        song.shimmer('arca', -0.3, false, 0.2);
        song.grow('stem', 0.55);
        song.grow('gills', 2.2);
        song.arrive('arca', -0.3, 3.8);
        song.arrive('tworp', 0, 4.3);
        song.arrive('artcompute', 0.3, 4.8);
        song.word('passage', false, 0, 6);
      }
      return ctx.startRendering();
    }
    const bed = await render(false), full = await render(true);
    function rms(a, b, t, seconds) {
      let sum = 0;
      const start = Math.round(t * rate), length = Math.round(seconds * rate);
      for (let ch = 0; ch < 2; ch++) {
        const left = a.getChannelData(ch), right = b?.getChannelData(ch);
        for (let i = start; i < start + length; i++) sum += (left[i] - (right?.[i] ?? 0)) ** 2;
      }
      return Math.sqrt(sum / (2 * length));
    }
    return {
      downbeat: rms(bed, null, 0.14, 0.08),
      rest: rms(bed, null, 0.39, 0.08),
      glint: rms(full, bed, 0.2, 0.15),
      attacks: [0.55, 2.2, 3.8, 4.3, 4.8].map(t => rms(full, bed, t, 0.15)),
      word: rms(full, bed, 6, 0.15),
      peak: Math.max(...[0, 1].map(ch => full.getChannelData(ch).reduce((m, n) => Math.max(m, Math.abs(n)), 0))),
    };
  });
  assert.ok(measurements.downbeat > 1.6 * measurements.rest, JSON.stringify(measurements));
  assert.ok(measurements.attacks.every(level => level > 0.017), JSON.stringify(measurements));
  assert.ok(measurements.glint > 0.001 && measurements.glint < Math.min(...measurements.attacks) / 4,
    JSON.stringify(measurements));
  assert.ok(measurements.word > 0.005 && measurements.word < Math.min(...measurements.attacks) / 2,
    JSON.stringify(measurements));
  assert.ok(measurements.peak < 0.5);
});

test('Manifesto phrases change texture, recover on exit and preserve all three closing beats', async t => {
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL('/flags.js', process.env.TEST_URL || 'http://localhost:8137/').href);
  const result = await page.evaluate(async () => {
    const { createColony } = await import('/journey/audio/score.js');
    const rate = 44100;
    const ctx = new OfflineAudioContext(2, 10 * rate, rate);
    const filters = [];
    const createFilter = ctx.createBiquadFilter.bind(ctx);
    ctx.createBiquadFilter = () => {
      const node = createFilter();
      filters.push(node);
      return node;
    };
    const song = createColony(ctx, 8723, () => 0.5);
    const hush = filters.find(f => f.type === 'highshelf');
    song.volume(0.82);
    const starts = [];
    const createOsc = ctx.createOscillator.bind(ctx);
    ctx.createOscillator = () => {
      const o = createOsc();
      const start = o.start.bind(o);
      o.start = time => { starts.push(time); start(time); };
      return o;
    };
    song.word('synthesis', false, 0, 0.2);
    song.word('hollow', false, 0, 1.6);
    song.word('vitality', false, 0, 5.25);
    starts.length = 0;
    song.word('soil', false, 0, 7.3);
    song.word('soil', true, 0, 7.6);
    song.word('sun', false, 0, 7.63);
    song.word('passage', false, 0, 8.07);
    const closing = [...new Set(starts)];
    song.word('hollow', false, 0, 8.7);
    song.endReading(9.25);
    const shelf = [];
    const checks = [2.6, 5.25, 9.2, 9.8].map(time => ctx.suspend(time).then(() => {
      shelf.push(hush.gain.value);
      return ctx.resume();
    }));
    const buffer = await ctx.startRendering();
    await Promise.all(checks);
    // The standing drones can be louder than a word. Subtract an identical
    // quiet scene so its panning doesn't masquerade as the brush or the rise.
    const empty = new OfflineAudioContext(2, 10 * rate, rate);
    const background = createColony(empty, 8723, () => 0.5);
    background.volume(0.82);
    const base = await empty.startRendering();
    function residual(ch) {
      const room = base.getChannelData(ch);
      return buffer.getChannelData(ch).map((value, i) => value - room[i]);
    }
    const left = residual(0), right = residual(1);
    function balance(t, seconds) {
      let l = 0, r = 0;
      for (let i = Math.round(t * rate); i < (t + seconds) * rate; i++) {
        l += left[i] ** 2;
        r += right[i] ** 2;
      }
      return (r - l) / (r + l);
    }
    return { closing, shelf, brush: [balance(0.2, 0.08), balance(0.51, 0.09)],
      rise: [balance(5.76, 0.045), balance(5.90, 0.045)] };
  });
  assert.deepEqual(result.closing, [7.3, 7.6, 7.63, 8.07]);
  assert.ok(result.shelf[0] < -7 && result.shelf[0] > -10 && result.shelf[1] > -1, JSON.stringify(result));
  assert.ok(result.shelf[2] < -6 && result.shelf[2] > -10 && result.shelf[3] > -0.1, JSON.stringify(result));
  assert.ok(result.brush[0] < -0.25 && result.brush[1] > 0.25, JSON.stringify(result));
  assert.ok(result.rise[0] * result.rise[1] < 0, JSON.stringify(result));
});

test('the bass holds its pitch as the voice opens and closes over eight bars', async t => {
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL('/flags.js', process.env.TEST_URL || 'http://localhost:8137/').href);
  const levels = await page.evaluate(async () => {
    const { createColony } = await import('/journey/audio/score.js');
    const rate = 22050, beat = 60 / 94;
    const ctx = new OfflineAudioContext(1, rate * 22, rate);
    const song = createColony(ctx);
    song.volume(0.82);
    for (let t = 0.5; t <= 22; t += 0.5) song.schedule(t);
    const samples = (await ctx.startRendering()).getChannelData(0);
    // Compare the same portion of the A after its initial attack, midway
    // between drum hits. Measure the fundamental, octave and fifth partial.
    return [0, 4, 8].map(bar => {
      const start = Math.round((0.14 + (bar * 4 + 0.75) * beat + 0.22) * rate);
      const n = Math.round(rate * 0.27);
      return [110, 220, 550].map(hz => {
        let re = 0, im = 0;
        for (let i = 0; i < n; i++) {
          const value = samples[start + i] * Math.sin(Math.PI * i / n) ** 2;
          const phase = 2 * Math.PI * hz * i / rate;
          re += value * Math.cos(phase);
          im += value * Math.sin(phase);
        }
        return Math.hypot(re, im) * 4 / n;
      });
    });
  });
  const [first, open, last] = levels;
  for (const closed of [first, last]) {
    assert.ok(closed[0] > 0.004 && Math.abs(closed[0] / open[0] - 1) < 0.15, JSON.stringify(levels));
    assert.ok(closed[1] > 2 * open[1] && open[2] > 5 * closed[2], JSON.stringify(levels));
  }
});

test('one meter follows the live mix while playing, rests still while muted, and respects reduced motion', async t => {
  const browser = await chromium.launch({ executablePath, args: ['--autoplay-policy=no-user-gesture-required'] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL('/flags.js', process.env.TEST_URL || 'http://localhost:8137/').href);
  await page.evaluate(async () => {
    const { attachSoundscape } = await import('/journey/audio/soundscape.js');
    const doc = new DOMParser().parseFromString(await (await fetch('/')).text(), 'text/html');
    const button = doc.querySelector('.sound-toggle');
    document.body.replaceChildren(button);
    const bars = [...button.querySelectorAll('path')];
    window.heights = () => bars.map(p => Number(p.getAttribute('d').split('v')[1]));
    window.still = heights().join();
    window.AudioContext = class extends AudioContext {
      createGain() {
        const node = super.createGain();
        const connect = node.connect.bind(node);
        node.connect = target => {
          if (target === this.destination) window.output = node;
          return connect(target);
        };
        return node;
      }
    };
    attachSoundscape(button);
  });
  const button = page.locator('.sound-toggle');
  assert.equal(await button.locator('path').count(), 7);
  assert.equal(await page.evaluate(() => heights().join()), await page.evaluate(() => still));
  await button.click();
  await page.waitForSelector('.sound-toggle.playing');
  await page.waitForFunction(() => heights()[0] >= 4.5);
  // The meter moves during the 26 ms exponential fade-in. Sample after
  // the audio clock has advanced, independent of the display frame rate.
  const start = await page.evaluate(() => output.context.currentTime);
  await page.waitForFunction(t => output.context.currentTime > t + 0.2, start, { timeout: 2500 });
  const gain = await page.evaluate(() => output.gain.value);
  assert.ok(Math.abs(gain - 0.39) < 0.01, 'quiet default playback gain');
  // Silence the actual output while keeping the transport and UI playing.
  await page.evaluate(() => {
    output.gain.cancelScheduledValues(0);
    output.gain.value = 0;
  });
  await page.waitForFunction(() => heights().every(h => h === 2), null, { timeout: 2500 });
  assert.equal(await button.getAttribute('aria-pressed'), 'true');
  // Restoring playback should climb gradually and stay within the icon.
  const motion = await page.evaluate(async level => {
    output.gain.value = level;
    const history = [heights()];
    for (let i = 0; i < 30; i++) {
      await new Promise(requestAnimationFrame);
      history.push(heights());
    }
    const changes = history.slice(1).flatMap((bars, i) => bars.map((h, j) => Math.abs(h - history[i][j])));
    return { peak: Math.max(...history.flat()), jump: Math.max(...changes) };
  }, gain);
  assert.ok(motion.peak > 4 && motion.peak <= 14, JSON.stringify(motion));
  assert.ok(motion.jump <= 5, JSON.stringify(motion));
  await page.waitForFunction(() => heights()[0] >= 4.5);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => heights().join() === still);
  assert.equal(await button.getAttribute('aria-pressed'), 'true');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.waitForFunction(() => heights()[0] >= 4.5);
  await button.click();
  assert.equal(await button.getAttribute('aria-pressed'), 'false');
  assert.equal(await page.evaluate(() => heights().join()), await page.evaluate(() => still), 'muting resets bars immediately');
  await page.waitForFunction(() => output.context.state === 'suspended');
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  assert.equal(await page.evaluate(() => heights().join()), await page.evaluate(() => still), 'muted bars stay still with zero rAF');
});

test('light cues lead the labels once and skip placements, muted frames and completed routes', async t => {
  const browser = await chromium.launch({ executablePath, args: ['--autoplay-policy=no-user-gesture-required'] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL('/flags.js', process.env.TEST_URL || 'http://localhost:8137/').href);
  await page.evaluate(async () => {
    const { attachSoundscape } = await import('/journey/audio/soundscape.js');
    window.starts = window.offset = 0;
    window.AudioContext = class extends AudioContext {
      get currentTime() { return super.currentTime + window.offset; }
      createOscillator() {
        window.starts++;
        return super.createOscillator();
      }
    };
    document.body.innerHTML = '<button hidden></button>';
    window.sound = attachSoundscape(document.querySelector('button'));
  });
  await page.locator('button').click();
  await page.waitForSelector('button.playing');
  const result = await page.evaluate(() => {
    function played(event) {
      // Advance past the collision guard so it cannot hide replay bugs.
      window.offset += 0.2;
      const before = starts;
      event();
      return starts > before;
    }
    const marker = { id: 'arca', chapter: 'inspire', sx: 115, a: 0, placeable: true };
    const inspire = [0, 0.21, 0.41, 0.7, 1, 1].map(level => {
      marker.reveal = () => level;
      if (level === 1) { marker.a = 1; marker.ariaShown = true; }
      return played(() => sound.present('inspire', [marker], null, 0.016));
    });
    const front = (id, progress, dt = 0.016) => played(() => sound.trail(id, progress, dt, () => 0.5));
    const inactive = front('ados', 0.3);
    sound.present('connect', [], null, 0.016);
    const connect = [0.02, 0.21, 0.48].map(level => front('ados', level));
    const skipped = [front('hivemind', 0.41, 0), front('discord', 1)];
    const reversed = ['ados', 'hivemind', 'discord'].map(id => front(id, 0.35));
    const toggle = document.querySelector('button');
    toggle.click();
    sound.present('equip', [], null, 0.016);
    sound.present('connect', [], null, 0.016);
    const muted = front('ados', 0.25);
    toggle.click();
    const resumed = front('ados', 0.42);
    const flight = (networkVisible, returning = false, dt = 0.016) => played(() =>
      sound.present('final', [], { active: true, networkVisible, returning }, dt));
    const ground = [flight(false), flight(true), flight(true), flight(true, true),
      flight(true, false, 0), flight(true), flight(true, true), flight(true)];
    const lateNotes = [-0.26, -0.24].map(delay => played(() => sound.highlight('passage', delay, 3)));
    return { inspire, inactive, connect, skipped, reversed, muted, resumed, ground, lateNotes };
  });
  assert.deepEqual(result, {
    inspire: [false, true, false, false, true, false],
    inactive: false, connect: [false, true, false],
    skipped: [false, false], reversed: [false, false, false],
    muted: false, resumed: false,
    ground: [false, true, false, false, false, false, false, true],
    lateNotes: [false, true],
  });
});

test('the action notes outlast the opening, stay audible through the motor and yield to vibrato', async t => {
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL('/flags.js', process.env.TEST_URL || 'http://localhost:8137/').href);
  const result = await page.evaluate(async () => {
    const { createColony } = await import('/journey/audio/score.js');
    const rate = 22050;
    async function render(phrases) {
      const ctx = new OfflineAudioContext(2, 22 * rate, rate);
      const song = createColony(ctx, 8723, () => 0.5);
      song.volume(0.39);
      if (phrases) {
        song.ground();
        song.word('passage', false, 0, 4, 0, true);
        // Scale the story's pauses down, keeping a common arrival on the brush.
        song.word('passage', false, 0, 7, 3, true);
        song.word('soil', false, 0, 8, 2, true);
        song.word('sun', false, 0, 9, 1, true);
        song.word('synthesis', false, 0, 10);
        song.word('hollow', false, 0, 12.33);
        song.word('vitality', false, 0, 15.98);
      }
      return ctx.startRendering();
    }
    const full = await render(true), base = await render(false);
    const [l, r] = [0, 1].map(ch => {
      const floor = base.getChannelData(ch);
      return full.getChannelData(ch).map((v, i) => v - floor[i]);
    });
    function rms(start, end, side = false) {
      let sum = 0;
      for (let i = Math.floor(start * rate); i < end * rate; i++)
        sum += side ? (l[i] - r[i]) ** 2 : (l[i] ** 2 + r[i] ** 2) / 2;
      return Math.sqrt(sum / ((end - start) * rate));
    }
    // A windowed projection of the sounding pitch distinguishes a chord
    // from a succession of attacks or an increase in master volume.
    function amplitude(t, hz) {
      let re = 0, im = 0;
      const n = Math.round(0.32 * rate);
      for (let j = 0; j < n; j++) {
        const i = Math.round(t * rate) + j;
        const x = (l[i] + r[i]) * Math.sin(Math.PI * j / n) ** 2;
        const phase = 2 * Math.PI * hz * j / rate;
        re += x * Math.cos(phase);
        im += x * Math.sin(phase);
      }
      return Math.hypot(re, im) / n;
    }
    return {
      growth: [rms(0, 0.4), rms(1.6, 2.2), rms(3.55, 3.95)],
      width: [rms(0, 0.4, true), rms(1.6, 2.2, true)],
      notes: [2, 2.25, 2.5].map((ratio, i) => [6.45 + i, 7.3 + i, 10.24, 13.65].map(t => amplitude(t, 146.8324 * ratio))),
      // The upper octave rings longer on "trains a LoRA" than on "Spores".
      ring: [4.67, 7.67].map(t => amplitude(t, 146.8324 * 4)),
      motor: [11.8, 13.65, 14.28, 15.86].map(t => amplitude(t, 146.8324 * 0.75)),
      layers: [rms(7.3, 7.8), rms(10.25, 11)],
      vibrato: [amplitude(18, 293.66 - 5.3), amplitude(18, 293.66 + 5.3)],
      tail: [rms(19.8, 20.45), rms(21.45, 21.95)],
    };
  });
  const detail = JSON.stringify(result);
  assert.ok(result.growth[1] > 4 * Math.max(result.growth[0], result.growth[2]), detail);
  assert.ok(result.width[1] > 6 * result.width[0], detail);
  for (const [before, start, chord, throughMotor] of result.notes)
    assert.ok(start > 0.0005 && start > 4 * before && chord > 0.65 * start && throughMotor > 0.3 * start, detail);
  assert.ok(result.ring[1] > 1.5 * result.ring[0], detail);
  const [beforeMotor, early, late, afterMotor] = result.motor;
  assert.ok(Math.min(early, late) > 4 * Math.max(beforeMotor, afterMotor), detail);
  assert.ok(result.layers[1] > 1.8 * result.layers[0], detail);
  assert.ok(result.vibrato.every(level => level > 0.0003), detail);
  assert.ok(result.tail[0] > 0.001 && result.tail[1] < 0.12 * result.tail[0], detail);
});

test('state machine handles double-tap cancel, closed context recovery, OS interruption, and stalled tab-return probe', async t => {
  const browser = await chromium.launch({ executablePath, args: ['--autoplay-policy=no-user-gesture-required'] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(new URL('/flags.js', process.env.TEST_URL || 'http://localhost:8137/').href);
  await page.evaluate(async () => {
    const { attachSoundscape } = await import('/journey/audio/soundscape.js');
    Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' }, configurable: true });
    window.contexts = [];
    window.mode = 'normal';
    window.pendingResumes = [];
    const Native = window.AudioContext;
    window.AudioContext = class extends Native {
      constructor(...args) {
        super(...args);
        this._fakeState = window.mode === 'defer' ? 'suspended' : null;
        this._freezeTime = null;
        window.contexts.push(this);
      }
      get state() { return this._fakeState ?? super.state; }
      get currentTime() { return this._freezeTime !== null ? this._freezeTime : super.currentTime; }
      resume() {
        if (window.mode === 'defer') {
          return new Promise(resolve => {
            window.pendingResumes.push(() => {
              this._fakeState = null;
              super.resume().then(resolve, resolve);
            });
          });
        }
        if (window.mode === 'stall') {
          this._freezeTime = super.currentTime;
          return super.resume();
        }
        this._freezeTime = null;
        this._fakeState = null;
        return super.resume();
      }
    };
    document.body.innerHTML = '<button>Sound</button>';
    attachSoundscape(document.querySelector('button'));
  });
  const button = page.locator('button');
  // 1. Double-tap while resume is pending: late resume completion must never flip to playing.
  await page.evaluate(() => { window.mode = 'defer'; });
  await button.click();
  assert.equal(await button.getAttribute('aria-pressed'), 'false');
  await button.click(); // cancel while starting
  await page.evaluate(async () => {
    while (window.pendingResumes.length) window.pendingResumes.shift()();
    await new Promise(r => setTimeout(r, 80));
  });
  assert.equal(await button.getAttribute('aria-pressed'), 'false');
  assert.equal(await page.evaluate(() => navigator.audioSession.type), 'auto');

  // 2. Normal play, then closed context -> next click recreates a fresh AudioContext.
  await page.evaluate(() => { window.mode = 'normal'; });
  await button.click();
  await page.waitForSelector('button.playing');
  await page.evaluate(async () => {
    await window.contexts[0].close();
    window.contexts[0].onstatechange?.();
  });
  assert.equal(await button.getAttribute('aria-pressed'), 'false');
  await button.click();
  await page.waitForSelector('button.playing');
  assert.equal(await page.evaluate(() => window.contexts.length), 2);

  // 3. External OS interruption while visible demotes cleanly to muted.
  await page.evaluate(() => {
    const c = window.contexts[1];
    c._fakeState = 'interrupted';
    c.onstatechange?.();
  });
  assert.equal(await button.getAttribute('aria-pressed'), 'false');
  assert.equal(await page.evaluate(() => navigator.audioSession.type), 'auto');

  // 4. Stalled tab-return probe: UI stays Muted during probe and demotes after 400ms timeout.
  await page.evaluate(() => { window.contexts[1]._fakeState = null; });
  await button.click();
  await page.waitForSelector('button.playing');
  await page.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(new Event('pagehide')); // coalesced
    window.mode = 'stall';
    window.dispatchEvent(new Event('pageshow'));
    window.dispatchEvent(new Event('pageshow')); // coalesced
  });
  assert.equal(await button.getAttribute('aria-pressed'), 'false', 'stays muted during return probe');
  await page.waitForTimeout(480);
  assert.equal(await button.getAttribute('aria-pressed'), 'false', 'demotes cleanly after stalled probe');
  assert.equal(await page.evaluate(() => navigator.audioSession.type), 'auto');
});
