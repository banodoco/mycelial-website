// Run against serve.py, as for navigation-entry.test.mjs.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { chromium } from 'playwright-core';

const base = process.env.TEST_URL || 'http://localhost:8137/';
const launchOptions = {
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || '/usr/bin/chromium',
  args: process.platform === 'darwin'
    ? ['--headless=new', '--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist']
    : ['--enable-unsafe-swiftshader'],
};

// Keep the native animation timeline independent of JS frames. Advancing
// Playwright's page.clock moves timers and rAF together, leaving WAAPI on
// real time, so it cannot reproduce a stall at a precise point in the fall.
function flightClock(search = '', hash = '', { reveal = true } = {}) {
  const animations = [], elements = [];
  const noop = () => {};
  const gradient = () => ({ addColorStop: noop });
  const canvas = {
    createLinearGradient: gradient, createRadialGradient: gradient, translate: noop,
    scale: noop, beginPath: noop, moveTo: noop, lineTo: noop, clip: noop, stroke: noop,
    fill: noop, fillRect: noop, clearRect: noop, drawImage: noop, save: noop, restore: noop,
  };
  let now = 0, frame, visibility, writes = 0, paints = 0;
  canvas.clearRect = () => { paints++; };
  class Element {
    style = { setProperty(k, v) { this[k] = v; }, removeProperty(k) { this[k] = ''; } };
    dataset = {};
    isConnected = true;
    getBoundingClientRect() { return { left: 0, top: 0, width: 1440, height: 900 }; }
    getContext() { return canvas; }
    setAttribute() {}
    appendChild(child) { child.parentElement = this; this.firstElementChild ??= child; }
    querySelectorAll() { return []; }
    remove() { this.isConnected = false; }
    animate(frames, timing) {
      let held;
      const effect = {
        startTime: now, timing, playState: 'running', playbackRate: 1,
        get currentTime() { return held ?? now - this.startTime; },
        set currentTime(ms) { writes++; held = ms; },
        pause() {
          if (this.playState === 'paused') return;
          held ??= now - this.startTime;
          this.startTime = null;
          this.playState = 'paused';
        },
        play() {
          this.startTime = now - (held ?? 0);
          held = undefined;
          this.playState = 'running';
        },
        cancel() { this.playState = 'idle'; },
        updatePlaybackRate(rate) { this.playbackRate = rate; },
      };
      animations.push(effect);
      return effect;
    }
  }
  const window = {}, stage = new Element();
  const document = {
    body: { classList: { add: noop, remove: noop } }, currentScript: { before: noop }, hidden: false,
    createElement() { const el = new Element(); elements.push(el); return el; },
    getElementById: () => stage, querySelector: noop,
    addEventListener(type, fn) { if (type === 'visibilitychange') visibility = fn; }, removeEventListener: noop,
  };
  runInNewContext(readFileSync(new URL('../organism/macro-entry.js', import.meta.url), 'utf8'), {
    window, document, Element, URLSearchParams, location: { search, hash },
    matchMedia: () => ({ matches: false }), innerWidth: 1440, innerHeight: 900, devicePixelRatio: 1,
    performance: { now: () => now, mark: noop }, addEventListener: noop, removeEventListener: noop,
    requestAnimationFrame(fn) { frame = fn; }, cancelAnimationFrame() { frame = null; },
    setTimeout: noop, clearTimeout: noop, console: { warn(message, error) { throw error; } },
  });
  if (reveal) window.__macroEntry?.launch();
  return {
    entry: window.__macroEntry, stage, animations, horizon: elements.find(el => el.className === 'entry-horizon'),
    light: elements.find(el => el.className === 'entry-above-ground')?.firstElementChild,
    aura: elements.find(el => el.className === 'entry-aura'), paints: () => paints,
    advance(ms) { now += ms; }, paint() { frame?.(now); }, writes: () => writes,
    hide(hidden) { document.hidden = hidden; visibility(); },
  };
}

test('the flight plays at home, including #/mission, but not on deeper routes', () => {
  assert.ok(flightClock('', '#/mission').entry);
  for (const hash of ['#/inspire', '#/equip', '#/connect', '#/purpose']) {
    assert.equal(flightClock('', hash).entry, undefined, hash);
  }
});

test('delayed fonts hold the flight at its first frame until the reveal', () => {
  const run = flightClock('', '', { reveal: false });
  run.advance(1500);
  run.paint();
  assert.equal(run.entry.elapsedMs(), 0);
  assert.ok(run.animations.every(a => a.playState === 'paused' && a.currentTime === 0));
  run.entry.launch();
  assert.equal(run.entry.elapsedMs(), 0);
  run.advance(100);
  run.entry.launch();
  assert.ok(run.animations.every(a => a.playState === 'running' && a.currentTime === 100));
});

test('a reveal in a hidden tab waits for the tab before flying', () => {
  const run = flightClock('', '', { reveal: false });
  run.hide(true);
  run.entry.launch();
  assert.ok(run.animations.every(a => a.playbackRate === 0));
  run.hide(false);
  assert.ok(run.animations.every(a => a.playbackRate === 1));
});

test('the approach needs no JavaScript opacity updates, root strokes or seeks', () => {
  const run = flightClock();
  const { entry, horizon, animations, light, aura } = run;
  for (let el = aura; el; el = el.parentElement) assert.notEqual(el, light);
  run.paint();
  run.advance(entry.fall * .42);
  for (let i = 0; i < 9; i++) {
    run.advance(210);
    run.paint();
    assert.equal(horizon.style.opacity, undefined);
    assert.equal(light.style.opacity, undefined);
  }
  assert.equal(run.paints(), 0);
  assert.equal(run.writes(), 0);
  assert.ok(animations.every(a => a.playState === 'running' && a.currentTime > 3000));
});

test('a blocked frame preserves the root gather without seeking the native flight', () => {
  const run = flightClock();
  const { entry, stage, animations } = run;
  entry.layout();
  run.paint();
  const anchor = entry.contact;
  run.advance(entry.fall + 300);
  assert.equal(entry.status().impactAgeSeconds, .3);
  entry.configure({}, () => ({ x: .1, y: .1 }));
  assert.deepEqual(entry.contact, anchor, 'late configuration moved the landing');
  run.paint();
  assert.equal(entry.takeRoots().rootAge, 32);
  assert.equal(entry.gather(), entry.gatherMs - 32);
  for (const a of animations.slice(-2)) {
    assert.equal(a.startTime + a.timing.delay + a.timing.duration, entry.releaseMs + 300 - 32);
  }
  for (let i = 0; i < 39; i++) { run.advance(30); run.paint(); }
  assert.equal(entry.gather(), 0, 'already painted roots must not delay a late renderer');
  run.hide(true);
  assert.ok(animations.every(a => a.playbackRate === 0));
  run.hide(false);
  entry.strike();
  entry.grow(anchor.x, anchor.y, 1, .16);
  assert.equal(+stage.style.opacity, .5);
  assert.equal(stage.style.animation, 'none');
  assert.equal(run.writes(), 0);
  assert.ok(animations.every(a => a.playState === 'running' && a.playbackRate === 1));
});

test('a stall past release still leaves the whole unpainted gather', () => {
  const run = flightClock();
  run.advance(run.entry.releaseMs + 500);
  assert.equal(run.entry.gather(), run.entry.gatherMs);
  run.entry.strike();
  assert.equal(run.entry.takeRoots().rootAge, 0);
});

test('early disposal fades the stage over painted frames without restarting bloom', () => {
  const run = flightClock();
  run.entry.layout();
  run.entry.stop();
  run.paint();
  run.advance(700);
  run.paint();
  assert.equal(run.stage.style.animation, 'none');
  assert.ok(+run.stage.style.opacity > 0 && +run.stage.style.opacity < .03);
  for (let i = 0; i < 9; i++) { run.advance(32); run.paint(); }
  assert.equal(+run.stage.style.opacity, 1);
  assert.equal(run.stage.style.animation, 'none');
});

test('the tuning transport alone can hold and rewind the entire flight', () => {
  const run = flightClock('?tune=1');
  const { entry, animations, horizon, stage } = run;
  entry.setRetainOnExit(true);
  entry.renderAt(entry.releaseMs + 160, { x: .6, y: .7, scale: .8, released: true });
  assert.equal(+stage.style.opacity, .5);
  entry.stop();
  assert.ok(entry.parked);
  assert.ok(entry.renderAt(750, { released: false }));
  run.hide(true);
  run.hide(false);
  run.advance(500);
  run.paint();
  assert.equal(horizon.style.top, 100 * entry.contact.y + '%');
  assert.equal(stage.style.opacity, '');
  assert.ok(animations.every(a => a.playState === 'paused' && a.currentTime === 750));
});

test('a scrub hands the painted gather to the 3D roots and rewinds the budding seed', () => {
  const { entry, stage, aura } = flightClock('?tune=1');
  const spark = aura.parentElement.parentElement;
  const sample = ms => entry.renderAt(entry.releaseMs + ms,
    { ...entry.contact, released: ms >= 0 });
  sample(160);
  assert.equal(entry.takeRoots().rootAge, entry.gatherMs, 'the 3D trace must not start over');
  assert.equal(+stage.style.opacity, .5);
  const overlap = +spark.style.opacity;
  assert.ok(overlap > .5 && overlap < 1, 'keep the seed lit while the shoot emerges');
  sample(500);
  assert.equal(+spark.style.opacity, 0);
  sample(-50);
  assert.equal(spark.style.opacity, '');
  assert.equal(spark.style.scale, '');
  sample(160);
  assert.equal(+spark.style.opacity, overlap);
});

test('desktop entry tracks the spore at mid-height before the scene loads', async t => {
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  for (const name of ['main.js', 'hero-spores.js']) {
    await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  }
  await page.goto(base);
  await page.waitForFunction(() => document.body.classList.contains('hero-entry-ready'));
  const fade = await page.evaluate(() => {
    const sky = document.querySelector('#macro-entry');
    const ink = document.querySelector('h1 .hl');
    const rail = document.querySelector('.j-rail-preboot');
    const particles = sky.querySelector('canvas[data-depth]');
    const animations = [sky, ink, rail].map(el => el.getAnimations().find(a => a.animationName === 'fade-on'));
    const timing = animations.map(a => [a.startTime, a.effect.getTiming().duration, a.effect.getTiming().delay]);
    const samples = [160, 510].map(time => {
      for (const a of [...animations, ...sky.getAnimations({subtree:true})]) {
        a.pause();
        a.currentTime = time;
      }
      return { sky: +getComputedStyle(sky).opacity, ink: +getComputedStyle(ink).opacity,
        rail: +getComputedStyle(rail).opacity, y: particles.getBoundingClientRect().top };
    });
    return { timing, samples };
  });
  assert.deepEqual(fade.timing[0], fade.timing[1]);
  assert.deepEqual(fade.timing[0], fade.timing[2]);
  for (const frame of fade.samples) {
    assert.ok(frame.sky > 0 && frame.sky < 1);
    assert.equal(frame.ink, frame.sky);
    assert.equal(frame.rail, frame.sky);
  }
  assert.ok(fade.samples[0].y > fade.samples[1].y + 25);
  const samples = await page.evaluate(() => {
    const entry = window.__macroEntry;
    const root = document.querySelector('#macro-entry');
    const spore = root.querySelector('canvas[width="80"]');
    const animations = root.getAnimations({ subtree: true });
    const result = [0, 900, 2375, 4500, 4750, 4950, 9000].map(ms => {
      for (const a of animations) {
        a.pause();
        a.currentTime = ms;
      }
      const { x, y, width, height } = spore.getBoundingClientRect();
      const contact = root.querySelector('.entry-above-ground').firstElementChild.getBoundingClientRect();
      const diameter = parseFloat(getComputedStyle(spore).width);
      return { x: (x + width / 2) / innerWidth, y: (y + height / 2) / innerHeight,
        diameter, rimGap: contact.top - (y + height / 2 + .44 * diameter),
        ground: +getComputedStyle(root.querySelector('.entry-soil')).opacity,
        roots: +getComputedStyle(root.querySelector('.entry-roots')).opacity,
        ...entry.status() };
    });
    // Paint the crossover frame explicitly. Seeking compositor effects
    // alone does not advance the individual branch strokes.
    const lateWait = entry.gather();
    entry.strike();
    entry.grow(.69, .5, 1, .30);
    // The undulating surface stays within 12 design pixels of the
    // contact point. No thread should protrude into the open sky.
    const threads = [...root.querySelectorAll('.entry-roots canvas')];
    const aboveSurface = threads.some(canvas => {
      const height = Math.floor(canvas.height * .05);
      return canvas.getContext('2d').getImageData(0, 0, canvas.width, height).data.some(value => value !== 0);
    });
    const particles = [...root.querySelectorAll('canvas[data-depth]')];
    const start = particles.map(el => el.getBoundingClientRect());
    /* THE PIVOT IS THE ENTRY'S CONTACT, AND THE POSITION RESIDUAL IS THE SKY
       WRAPPER'S OWN TRANSLATION — a CONSTANT, the same at every zoom row.
       The dust planes sit inside `sky`, which `position()` translates by the
       desktop truck `-(skyShiftX*W, skyShiftY*H)`, while `applyGrow()` places
       the field with `translate3d((x - scale*anchorX)*W, …)` about a
       `transform-origin: 0 0`. A plane's `getBoundingClientRect()` is therefore
       `skyShift*W + local*scale + T`, and the test's own `(start - anchor)`
       subtraction never removes that leading wrapper term at all. The residue
       is `-skyShift * W` in x and `-skyShift * H` in y — `-34.56 / -15.30` at
       1440x900, identical at scale 1, .71 and .38 (measured across all three
       planes and all three rows). That is a WRAPPER-COORDINATE offset of this
       test's frame, not a projection error: the size terms and every other
       term stay sub-pixel, as asserted below.
       So the term is DERIVED from the shift the entry itself wrote on `sky`,
       never from a literal — a drifted shift reds here instead of hiding. */
    const anchor = entry.contact;
    const sky = new DOMMatrix(getComputedStyle(root.firstElementChild).transform);
    const skyShift = { x: -sky.m41 / innerWidth, y: -sky.m42 / innerHeight };
    const zoom = [[.69,.5,1,0],[.7,.65,.71,.65],[.71,.81,.38,1.9]];
    const errors = zoom.flatMap(([x,y,scale,seconds]) => {
      entry.grow(x,y,scale,seconds);
      return particles.flatMap((el,i) => {
        const rect = el.getBoundingClientRect();
        // Compare both the projected size and position with the moving foot.
        // The position terms carry the sky wrapper's constant `skyShift`.
        return [rect.width - start[i].width * scale, rect.height - start[i].height * scale,
          rect.x - x * innerWidth - (start[i].x - anchor.x * innerWidth) * scale
            + skyShift.x * innerWidth,
          rect.y - y * innerHeight - (start[i].y - anchor.y * innerHeight) * scale
            + skyShift.y * innerHeight];
      });
    });
    entry.grow(.7, .8, .4, 2.4);
    return { result, lateWait, threads: threads.length, aboveSurface, errors,
      anchor, removed: !root.isConnected };
  });
  assert.ok(samples.removed);
  assert.equal(samples.lateWait, 1200, 'seeking WAAPI alone cannot advance the painted root clock');
  assert.equal(samples.errors.length, 36);
  /* Every one of the four terms per plane is sub-pixel: the two projected
     sizes AND both position residuals, the latter already net of the sky
     wrapper's constant translation derived above. A projection or a shift
     that drifted would leave a tens-of-pixels residue here. */
  assert.ok(samples.errors.every(px => Math.abs(px) < .1), JSON.stringify(samples.errors));
  assert.equal(samples.threads, 1);
  assert.equal(samples.aboveSurface, false);
  for (const sample of samples.result) {
    assert.ok(Math.abs(sample.x - .69) < .06);
    assert.ok(Math.abs(sample.y - .5) < .055);
  }
  const impact = samples.result[4];
  assert.ok(samples.result[3].falling && impact.firstImpact);
  /* THE SPECIMEN LANDS ON THE COMPOSITION'S CONTACT, NOT ON A LITERAL `.69`.
     The desktop truck moves the whole shot left/up, so the naive `.69/.5`
     frame is `.024/.017` away from where the spore actually comes to rest
     (the loop above tolerates that distance; this tight pin must not). Read
     the entry's own contact — the same anchor the dust-field block derives
     its wrapper term from — so a drifted shift reds here too. */
  assert.ok(Math.abs(impact.x - samples.anchor.x) < .001, `impact ${impact.x} vs contact ${samples.anchor.x}`);
  assert.ok(Math.abs(impact.y - .5) < .057, `impact y ${impact.y}`);
  assert.ok(Math.abs(impact.rimGap) < .5, 'the lower rim should touch the crest');
  const approach = samples.result[3], pressing = samples.result[5], settled = samples.result[6];
  assert.ok(approach.rimGap > 0 && approach.y < impact.y, 'the spore should descend into contact');
  assert.ok(pressing.rimGap < 0 && settled.rimGap < pressing.rimGap, 'the spore should settle into the crest');
  const depth = -settled.rimGap / settled.diameter;
  assert.ok(depth > .2 && depth < .35, 'the spore should stay partially visible through a late load');
  assert.equal(samples.result[0].ground, 0);
  assert.ok(samples.result[3].ground > 0);
  assert.equal(samples.result[3].roots, 0);
  assert.equal(impact.roots, 0);
  assert.ok(samples.result[5].roots > 0);
  assert.ok(samples.result[6].impactAgeSeconds > 4 && !samples.result[6].released);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  assert.equal(await page.locator('#macro-entry').count(), 0);
});

test('phone copy and spore exchange places before growth while tablets retain the fixed cue', async t => {
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  for (const [width, height] of [[320, 568], [393, 681], [390, 684], [430, 932], [768, 1024]]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true });
    for (const name of ['main.js', 'hero-spores.js']) {
      await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
    }
    await page.goto(base);
    await page.waitForSelector('body.hero-entry-ready');
    const result = await page.evaluate(async () => {
      await document.fonts.ready;
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const entry = document.querySelector('#macro-entry');
      const flight = window.__macroEntry;
      const sample = ms => {
        flight.renderAt(ms, { released: false });
        const spore = rect('#macro-entry canvas[width="80"]');
        return {
          x: spore.x + spore.width / 2,
          centre: spore.y + spore.height / 2,
          title: rect('.ui .hero h1').top,
          copy: rect('.ui .hero .sub').bottom,
          cue: +getComputedStyle(document.querySelector('.ui .hero-cue')).opacity,
        };
      };
      const start = sample(0);
      // A late module configures the desktop shift while the text has moved.
      // It must not move the already measured phone landing.
      flight.configure({}, () => null);
      const tracked = [500, 1000].map(sample);
      const header = rect('#site-nav .logo').bottom;
      const nav = rect('.j-rail-slot[data-chapter="equip"] .j-sym').top;
      // Check at one second, before the gap narrows appreciably.
      // Check the visible sky in the centre half of that gap, clear of the
      // spore's halo. A separate test checks the sky around the landed spore.
      const top = rect('#macro-entry canvas[width="80"]').bottom + 12;
      const bottom = tracked[1].title - 8;
      const cells = new Set();
      if (bottom > top) for (const plane of entry.querySelectorAll('canvas[data-depth]')) {
        const bounds = plane.getBoundingClientRect();
        const sx = plane.width / bounds.width, sy = plane.height / bounds.height;
        const area = plane.getContext('2d').getImageData((innerWidth * .25 - bounds.left) * sx,
          (top - bounds.top) * sy, innerWidth * .5 * sx, (bottom - top) * sy);
        for (let i = 3; i < area.data.length; i += 4) {
          if (area.data[i] < 45) continue;
          const pixel = (i - 3) / 4;
          cells.add(Math.floor(pixel % area.width / sx / 10) + ',' + Math.floor(pixel / area.width / sy / 10));
        }
      }
      tracked.push(...[1500, 2000, 2500, 3000].map(sample));
      const crossing = sample(3600);
      const landed = sample(flight.fall);
      const gathered = sample(flight.releaseMs - 1);
      const cue = rect('.ui .hero-cue-word').bottom;
      const diameter = parseFloat(getComputedStyle(entry.querySelector('canvas[width="80"]')).width);
      const rimGap = rect('.entry-above-ground > :first-child').top - landed.centre - .44 * diameter;
      const depth = (gathered.centre - landed.centre) / diameter;
      document.querySelector('.ui .hero').style.setProperty('--hero-growth-progress', '1');
      window.__macroEntry.strike();
      window.__macroEntry.grow(.5, .82, .46, 1.4);
      const field = rect('.entry-particles');
      const projected = field.top + field.height * window.__macroEntry.landingY;
      const frame = rect('#macro-entry');
      const anchor = frame.top + frame.height * window.__macroEntry.landingY;
      return { fall: flight.fall, gather: flight.gatherMs, header, nav, start, tracked, crossing, landed, gathered,
        speckles: cells.size, anchorOffset: anchor - (cue + nav) / 2, rimGap, depth, delta: landed.centre - (cue + nav) / 2,
        zoomError: projected - (rect('#macro-entry').top + .82 * rect('#macro-entry').height) };
    });
    const details = JSON.stringify({ width, ...result });
    const { start, tracked, crossing, landed, gathered } = result;
    assert.equal(result.gather, 1200);
    if (width <= 620) {
      assert.equal(result.fall, 5450);
      assert.ok(Math.abs(start.centre - result.header - (result.nav - start.copy)) < .1, details);
      assert.ok(start.title - start.centre > 55, details);
      const offsets = tracked.slice(0, 4).map(frame => frame.x - width / 2);
      assert.ok(Math.max(...offsets) > width * .01 && Math.min(...offsets) < -width * .01, details);
      assert.ok(offsets.every(x => Math.abs(x) < width * .02), details);
      // A slight, balanced approach in the first second, accelerating
      // through the former hold and into the text without a second start.
      const firstSecond = tracked[1];
      const down = firstSecond.centre - start.centre;
      const up = start.title - firstSecond.title;
      assert.ok(down > .5 && down < 2 && Math.abs(up - down) < .3, details);
      let previous = start, closed = 0;
      for (const frame of tracked) {
        const fall = frame.centre - previous.centre;
        const rise = previous.title - frame.title;
        assert.ok(Math.abs(previous.copy - frame.copy - rise) < .1, details);
        assert.ok(fall > 0 && rise > 0 && fall + rise > closed, details);
        closed = fall + rise;
        previous = frame;
      }
      assert.ok(crossing.centre > crossing.title && crossing.centre < crossing.copy, details);
      assert.ok(Math.abs(landed.x - width / 2) < .1, details);
      assert.ok(Math.abs(landed.centre - start.copy) < .1 && Math.abs(landed.title - start.centre) < .1, details);
      assert.ok(Math.abs(gathered.title - landed.title) < .1, details);
      assert.ok([start, ...tracked, crossing, landed, gathered].every(frame => frame.cue === 0), details);
      assert.ok(result.speckles >= 5, details);
    } else {
      assert.equal(result.fall, 4950);
      assert.ok(Math.abs(result.anchorOffset - 4) < .1 && Math.abs(result.delta) < 4, details);
      assert.ok(Math.abs(landed.title - start.title) < 1, details);
    }
    assert.ok(result.depth > .2 && result.depth < .35, details);
    assert.ok(Math.abs(result.zoomError) < .1 && Math.abs(result.rimGap) < .5, details);
    await page.close();
  }
});

test('phone browser bars can settle after reveal without stranding the headline near the rail', async t => {
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await stalledPhone(browser);
  await page.goto(base);
  await page.waitForSelector('body.hero-entry-ready');
  await page.evaluate(async () => {
    await document.fonts.ready;
    for (const a of document.getAnimations()) { a.pause(); a.currentTime = 1020; }
  });
  const sample = () => page.evaluate(async () => {
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    const rect = s => document.querySelector(s).getBoundingClientRect();
    const ball = rect('#macro-entry canvas[width="80"]');
    return {
      spore: ball.top + ball.height / 2,
      header: rect('#site-nav .logo').bottom,
      rail: rect('.j-rail-slot[data-chapter="equip"] .j-sym').top,
      title: rect('.ui .hero h1').top,
      bottom: rect('.ui .hero .sub').bottom,
      elapsed: window.__macroEntry.elapsedMs(),
    };
  });
  const checkOpening = async () => {
    const start = await sample();
    const { spore, header, rail, title, bottom, elapsed } = start;
    assert.ok(Math.abs((spore - header) - (rail - bottom)) < 1, JSON.stringify(start));
    assert.ok(title - spore > 70 && rail - bottom > 100, JSON.stringify(start));
    assert.ok(Math.abs(elapsed - 1020) < .1, 'keep the flight clock');
    return start;
  };
  for (const height of [670, 844]) {
    await page.setViewportSize({ width: 390, height });
    await checkOpening();
  }
  // A late font can change the line count without resizing the viewport.
  const normal = await sample();
  const description = page.locator('.ui .hero .sub');
  await description.evaluate(el => { el.style.maxWidth = '215px'; });
  const taller = await checkOpening();
  assert.ok(taller.bottom - taller.title > normal.bottom - normal.title + 10);
  await description.evaluate(el => { el.style.maxWidth = ''; });
  await checkOpening();
  // iOS can also change the visual viewport alone, with 100vh still 844px.
  await page.evaluate(async () => {
    Object.defineProperty(VisualViewport.prototype, 'height', { get: () => 670 });
    await import('/visible-viewport.js');
    window.__visibleViewport.refresh();
  });
  const moving = await checkOpening();
  assert.ok(moving.rail < 600, 'the lower toolbar moved the rail');
  // The text and spore are already approaching at 1020 ms. Their original
  // positions still define the swapped positions at touchdown.
  await page.evaluate(() => window.__macroEntry.renderAt(0, { released: false }));
  const start = await sample();
  assert.ok(moving.spore > start.spore && moving.title < start.title);
  await page.evaluate(() => window.__macroEntry.renderAt(window.__macroEntry.fall, { released: false }));
  const landed = await sample();
  assert.ok(Math.abs(landed.title - start.spore) < 1 && Math.abs(landed.spore - start.bottom) < 1,
    JSON.stringify({ start, landed }));
});

test('phone copy rises with cap growth and early navigation restores the hero', async t => {
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await stalledPhone(browser, { width: 393, height: 681 });
  await page.goto(base);
  await page.waitForSelector('body.hero-entry-ready');
  const result = await page.evaluate(async () => {
    const { createHeroMode } = await import('./journey/boot/hero-mode.js');
    const rest = createHeroMode().viewFor('mobile');
    const flight = window.__macroEntry;
    const cue = document.querySelector('.ui .hero-cue');
    const title = document.querySelector('.ui .hero h1');
    const cap = { start: .37, end: .842, height: 4.37 };
    flight.renderAt(flight.releaseMs, { released: false });
    const samples = Array.from({ length: 101 }, (_, i) => {
      flight.zoomText(i / 100, rest, cap);
      return { y: title.getBoundingClientRect().top, alpha: +getComputedStyle(cue).opacity };
    });
    flight.zoomText(0, rest, cap);
    flight.renderAt(2600, { released: false });
    flight.strike(true);
    return { samples, after: [title.style.transform, document.querySelector('.hero .sub').style.transform,
      cue.style.opacity, cue.style.transform, cue.style.visibility, cue.style.pointerEvents],
      restored: title.getBoundingClientRect().top };
  });
  const { samples } = result;
  assert.ok(samples.every((s, i) => !i || (s.y <= samples[i - 1].y && s.alpha >= samples[i - 1].alpha)));
  assert.ok(samples[0].y > samples[37].y && samples[66].y > samples[85].y + 5);
  assert.equal(samples[37].alpha, 0);
  assert.ok(samples[66].alpha > 0 && samples[66].alpha < 1);
  assert.equal(samples[85].alpha, 1);
  assert.ok(result.after.every(value => value === ''));
  assert.equal(result.restored, samples[100].y);
});

test('golden specks still surround the phone spore through a stalled load', async t => {
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  for (const [width, height] of [[390, 684], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true });
    for (const name of ['main.js', 'hero-spores.js']) {
      await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
    }
    await page.goto(base);
    await page.waitForSelector('body.hero-entry-ready');
    const counts = await page.evaluate(async () => {
      await document.fonts.ready;
      const entry = document.querySelector('#macro-entry');
      const animations = entry.getAnimations({ subtree: true });
      return [6000, 10000].map(ms => {
        for (const a of animations) { a.pause(); a.currentTime = ms; }
        const spore = entry.querySelector('canvas[width="80"]').getBoundingClientRect();
        // Distinct lit patches in the current's band beside and above the spore.
        const left = innerWidth * .25, top = spore.top - innerHeight * .24;
        const cells = new Set();
        for (const plane of entry.querySelectorAll('canvas[data-depth]')) {
          const bounds = plane.getBoundingClientRect();
          const sx = plane.width / bounds.width, sy = plane.height / bounds.height;
          const area = plane.getContext('2d').getImageData((left - bounds.left) * sx,
            (top - bounds.top) * sy, innerWidth * .5 * sx, innerHeight * .24 * sy);
          for (let i = 3; i < area.data.length; i += 4) {
            if (area.data[i] < 45) continue;
            const pixel = (i - 3) / 4;
            cells.add(Math.floor(pixel % area.width / sx / 10) + ',' + Math.floor(pixel / area.width / sy / 10));
          }
        }
        return cells.size;
      });
    });
    assert.ok(counts.every(n => n >= 20), JSON.stringify({ width, height, counts }));
    await page.close();
  }
});

// Lit specks either side of the spore's column, read from the dust planes as
// they sit on screen at each flight time.
function sideSpecks(page, times) {
  return page.evaluate(async times => {
    await document.fonts.ready;
    const entry = document.querySelector('#macro-entry');
    const animations = entry.getAnimations({ subtree: true });
    const view = entry.getBoundingClientRect();
    return times.map(ms => {
      for (const a of animations) { a.pause(); a.currentTime = ms; }
      const ground = window.__macroEntry.landingY * view.height;
      const left = new Set(), right = new Set(), topLeft = new Set(), topRight = new Set();
      const lit = new Set(), bright = new Set(), brightBehindCopy = new Set();
      for (const plane of entry.querySelectorAll('canvas[data-depth]')) {
        const bounds = plane.getBoundingClientRect();
        const sx = plane.width / bounds.width, sy = plane.height / bounds.height;
        const { data } = plane.getContext('2d').getImageData(0, 0, plane.width, plane.height);
        for (let i = 3; i < data.length; i += 4) {
          if (data[i] < 45) continue;
          const pixel = (i - 3) / 4;
          const x = bounds.left + (pixel % plane.width) / sx;
          const y = bounds.top + Math.floor(pixel / plane.width) / sy;
          if (x < 0 || x >= view.width || y < 0 || y >= view.height) continue;
          const cell = Math.floor(x / 10) + ',' + Math.floor(y / 10);
          // Before the ground rises, the whole field is visible, including
          // the bands drifting up behind Explore and the bottom navigation.
          lit.add(cell);
          if (data[i] >= 100) bright.add(cell);
          if (y >= ground) continue;
          const side = x < view.width * .35 ? left : x > view.width * .65 ? right : null;
          side?.add(cell);
          if (y < view.height * .2) (x < view.width / 2 ? topLeft : topRight).add(cell);
          // A bright core spans multiple pixels. Count it once per 10px
          // patch across the central area occupied by the phone copy.
          if (data[i] >= 153 && y < view.height * .4 && Math.abs(x / view.width - .5) < .3) {
            brightBehindCopy.add(cell);
          }
        }
      }
      return { ms, left: left.size, right: right.size, topLeft: topLeft.size, topRight: topRight.size,
        lit: lit.size, bright: bright.size, brightBehindCopy: brightBehindCopy.size };
    });
  }, times);
}

async function stalledPhone(browser, viewport = { width: 390, height: 844 }) {
  const page = await browser.newPage({ viewport, isMobile: true, hasTouch: true });
  for (const name of ['main.js', 'hero-spores.js']) {
    await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  }
  return page;
}

test('phone entry keeps the moving field sparse across the full viewport', async t => {
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  // With the browser bars visible, the lower currents cross the copy early.
  const page = await stalledPhone(browser, { width: 393, height: 681 });
  await page.goto(base);
  await page.waitForSelector('body.hero-entry-ready');
  const counts = await sideSpecks(page, [0, 500, 950, 1500, 2200, 3200, 4500, 6000, 10000]);
  for (const sample of counts) {
    assert.ok(sample.lit <= 280 && sample.bright <= 55, JSON.stringify(sample));
    assert.ok(Math.min(sample.topLeft, sample.topRight) >= 12, JSON.stringify(sample));
  }
});

test('the stalled phone sky is as alive on the left as on the right', async t => {
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await stalledPhone(browser);
  await page.goto(base);
  await page.waitForSelector('body.hero-entry-ready');
  const counts = await sideSpecks(page, [0, 500, 1000, 2500, 6000, 10000]);
  assert.ok(counts.every(({ left, right }) => right > 0 && left >= .6 * right), JSON.stringify(counts));
  assert.ok(counts.every(({ topLeft, topRight }) => Math.min(topLeft, topRight) >= 12), JSON.stringify(counts));
  assert.ok(counts.every(({ brightBehindCopy }) => brightBehindCopy <= 10), JSON.stringify(counts));
  // Check travel as well as density. A stationary layer behind the title
  // would pass the coverage check while the other specks swept past it.
  assert.equal(await page.locator('.spill canvas').count(), 0);
  const travel = await page.evaluate(() => {
    const field = document.querySelector('.entry-particles');
    const planes = [...field.querySelectorAll('canvas[data-depth]')];
    const sample = ms => {
      for (const a of field.getAnimations({ subtree: true })) a.currentTime = ms;
      return planes.map(el => el.getBoundingClientRect().top);
    };
    const start = sample(300), later = sample(1300);
    return start.map((y, i) => (y - later[i]) / innerHeight);
  });
  assert.equal(travel.length, 3);
  assert.ok(travel.every(distance => distance > .10), JSON.stringify(travel));
});

test('the drifting 3D dust reaches the top of the settled phone view', async t => {
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
  await page.goto(new URL('?nointro=1&nowarm=1&pr=0.4', base).href, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.journey?.atRest, null, { timeout: 80000 });
  const result = await page.evaluate(async () => {
    const { scene, steadyProject, camera } = window.sceneApi;
    const dust = scene.children.find(o => o.material?.defines?.AIR_MOTES);
    const points = dust.geometry.attributes.position;
    const v = camera.position.clone();
    const bands = [0, 0, 0, 0];
    for (let i = 0; i < points.count; i++) {
      steadyProject(v.fromBufferAttribute(points, i));
      if (Math.abs(v.x) > 1 || Math.abs(v.z) > 1 || v.y <= 0 || v.y > 1) continue;
      bands[Math.floor((1 - v.y) * 4)]++;
    }
    const clock = dust.material.uniforms.time;
    const start = clock.value;
    for (let i = 0; i < 4; i++) await new Promise(resolve => requestAnimationFrame(resolve));
    return { bands, moving: dust.visible && !!dust.material.defines.AIR_DRIFT && clock.value !== start };
  });
  assert.ok(result.moving && result.bands.every(n => n >= 12), JSON.stringify(result));
});

test('the opening dust still paints light during the pullback and above the finished mushroom', async t => {
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  for (const [width, height] of [[390, 844], [1120, 700]]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: width < height });
    await page.goto(new URL('?tune=1&nowarm=1&pr=1', base).href, { waitUntil: 'commit' });
    await page.waitForFunction(() => window.__tuneTransport?.ready, null, { timeout: 80000 });
    let first;
    for (const ms of [900, 1600, 2400, 5300]) {
      await page.evaluate(t => window.__tuneTransport.scrub(window.__macroEntry.releaseMs + t), ms);
      await page.waitForFunction(s => Math.abs(window.sceneApi.landingPulseSec() - s) < 1e-6, ms / 1000);
      const lit = await page.evaluate(overlap => {
        const { renderer, camera, groups, scene } = window.sceneApi;
        const dust = scene.children.find(o => o.material?.defines?.AIR_MOTES);
        if (!dust?.visible || dust !== groups.heroField) return { top: 0, sky: 0 };
        // Projected point counts miss subpixel grains that emit no visible
        // light. Read just the air pass so the plume cannot satisfy this test.
        const gl = renderer.getContext();
        const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
        const pixels = new Uint8Array(w * h * 4);
        const target = renderer.getRenderTarget();
        renderer.setRenderTarget(null);
        renderer.render(dust, camera);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        renderer.setRenderTarget(target);
        const top = new Set(), sky = new Set();
        for (let y = Math.floor(h * .42); y < h; y++) {
          for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4;
            if (pixels[i] < 15 || pixels[i + 1] < 6) continue;
            const cell = Math.floor(y / 10) * w + Math.floor(x / 10);
            sky.add(cell);
            if (y >= .8 * h) top.add(cell);
          }
        }
        // Check real pixels at the original moving canvas positions. An
        // unrelated cloud can fill the sky yet drop every familiar fleck.
        const matches = [];
        if (overlap) {
          const { grains } = window.__macroEntry.dustField;
          const planes = [...document.querySelectorAll('canvas[data-depth]')]
            .map(el => el.parentElement.getBoundingClientRect());
          for (let i = 0; i < grains.length; i += 4) {
            const rect = planes[Math.floor(grains[i + 3])];
            const x = Math.floor((rect.left + rect.width * grains[i]) * w / innerWidth);
            const y = h - 1 - Math.floor((rect.top + rect.height * grains[i + 1]) * h / innerHeight);
            if (x < 2 || x >= w - 2 || y < 2 || y >= h - 2) continue;
            let peak = 0;
            for (let j = y - 2; j <= y + 2; j++) {
              for (let k = x - 2; k <= x + 2; k++) peak = Math.max(peak, pixels[4 * (j * w + k)]);
            }
            if (peak >= 6) matches.push(i);
          }
        }
        return { top: top.size, sky: sky.size, matches };
      }, ms <= 1600);
      if (ms === 900) first = new Set(lit.matches);
      if (ms === 1600) {
        const tracked = lit.matches.filter(i => first.has(i)).length;
        assert.ok(tracked >= 12, JSON.stringify({ width, tracked, initial: first.size }));
      }
      if (ms >= 1600) assert.ok(lit.top >= 3 && lit.sky >= 14, JSON.stringify({ width, ms, lit }));
    }
    await page.close();
  }
});

test('the landed desktop sky keeps golden dust left of the spore, not over the headline', async t => {
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  for (const name of ['main.js', 'hero-spores.js']) {
    await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  }
  await page.goto(base);
  await page.waitForSelector('body.hero-entry-ready');
  const counts = await page.evaluate(async () => {
    await document.fonts.ready;
    const entry = document.querySelector('#macro-entry');
    for (const a of entry.getAnimations({ subtree: true })) { a.pause(); a.currentTime = 6000; }
    const ground = window.__macroEntry.landingY * innerHeight;
    // Lit 10px patches in equal-width columns of the sky above the ground.
    const headline = new Set(), beside = new Set();
    for (const plane of entry.querySelectorAll('canvas[data-depth]')) {
      const bounds = plane.getBoundingClientRect();
      const sx = plane.width / bounds.width, sy = plane.height / bounds.height;
      const { data } = plane.getContext('2d').getImageData(0, 0, plane.width, plane.height);
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] < 45) continue;
        const pixel = (i - 3) / 4;
        const x = bounds.left + (pixel % plane.width) / sx;
        const y = bounds.top + Math.floor(pixel / plane.width) / sy;
        if (x < 0 || y < 0 || y >= ground) continue;
        const column = x < innerWidth * .3 ? headline
          : x >= innerWidth * .35 && x < innerWidth * .65 ? beside : null;
        column?.add(Math.floor(x / 10) + ',' + Math.floor(y / 10));
      }
    }
    return { headline: headline.size, beside: beside.size };
  });
  assert.ok(counts.beside >= 120 && counts.headline < counts.beside * .4, JSON.stringify(counts));
});

test('an upright phone that cold-loads reporting a 980px viewport still paints phone dust', async t => {
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await stalledPhone(browser);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, get: () => 980 });
    Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => 3 });
    Object.defineProperty(screen, 'width', { configurable: true, get: () => 390 });
    Object.defineProperty(screen, 'height', { configurable: true, get: () => 844 });
  });
  await page.goto(base);
  await page.waitForSelector('body.hero-entry-ready');
  assert.equal(await page.evaluate(() => innerWidth), 980, 'the misread must be in force');
  // Phone: the 780px floor times the near plane's .88. Desktop would be ~1207.
  const dustWidth = await page.locator('#macro-entry canvas[data-depth="0"]').evaluate(el => el.width);
  assert.equal(dustWidth, 686);
  const [{ left, right }] = await sideSpecks(page, [500]);
  assert.ok(left > 0 && left >= .6 * right, JSON.stringify({ left, right }));
});

function maxDelta(page, before, after) {
  return page.evaluate(async images => {
    const ctx = document.createElement('canvas').getContext('2d');
    const pixels = [];
    for (const src of images) {
      const image = new Image();
      image.src = 'data:image/png;base64,' + src;
      await image.decode();
      ctx.drawImage(image, 0, 0);
      pixels.push(ctx.getImageData(0, 0, image.width, image.height).data);
    }
    return pixels[0].reduce((max, v, i) => Math.max(max, Math.abs(v - pixels[1][i])), 0);
  }, [before.toString('base64'), after.toString('base64')]);
}

test('the phone ridge is visible before impact even if no JS frames run during the approach', async t => {
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await stalledPhone(browser, { width: 393, height: 681 });
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto(base);
  await page.evaluate(() => document.fonts.ready);
  await page.clock.runFor(500);
  await page.waitForSelector('body.hero-entry-ready');
  // Hold rAF at startup. Advance only the native effects, never renderAt(),
  // which explicitly paints the roots for the tuning transport.
  const samples = await page.evaluate(async () => {
    const animations = document.getAnimations();
    await Promise.all(animations.map(a => { a.pause(); return a.ready.then(() => true); }));
    const { fall } = window.__macroEntry;
    const bed = document.querySelector('.entry-soil canvas');
    const horizon = document.querySelector('.entry-horizon');
    function sample(ms) {
      for (const a of animations) a.currentTime = ms;
      // The canvas can be fully painted yet invisible through an ancestor.
      let opacity = 1;
      for (let el = bed; el; el = el.parentElement) opacity *= +getComputedStyle(el).opacity;
      return { opacity, horizon: +getComputedStyle(horizon).opacity };
    }
    const start = sample(fall * .42);
    const midpoint = sample(fall * .42 + 350);
    const impact = sample(fall);
    const settled = sample(fall + 1120);
    const approach = sample(fall - 450);
    const crest = document.querySelector('.entry-above-ground > div').getBoundingClientRect();
    return { start, midpoint, approach, impact, settled, y: crest.top };
  });
  const { start, midpoint, approach, impact, settled, y } = samples;
  assert.ok(approach.opacity > .6 && approach.opacity < impact.opacity,
    `ridge opacity before contact was ${approach.opacity}, at contact ${impact.opacity}`);
  assert.equal(start.horizon, 0);
  assert.ok(Math.abs(midpoint.horizon - .5) < .001);
  assert.equal(midpoint.opacity, 0);
  assert.equal(approach.horizon, 1);
  assert.ok(Math.abs(impact.opacity - .78) < .001);
  assert.ok(Math.abs(settled.opacity - .39) < .001);
  // Compare the painted crest away from the spore to the same frozen
  // frame with just the soil removed.
  const crop = () => page.screenshot({clip:{x:52, y:Math.floor(y) - 10, width:105, height:34}});
  const ridge = await crop();
  await page.evaluate(() => { document.querySelector('.entry-soil').style.visibility = 'hidden'; });
  assert.ok(await maxDelta(page, ridge, await crop()) > 8, 'missing soil texture on approach');
});

test('the moving sky is occluded below the earth during a slow load', async t => {
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  for (const name of ['main.js', 'hero-spores.js']) {
    await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  }
  await page.goto(base);
  const movement = await page.evaluate(async () => {
    await document.fonts.ready;
    const root = document.querySelector('#macro-entry');
    const animations = root.getAnimations({ subtree: true });
    const sample = ms => {
      for (const a of animations) {
        a.pause();
        a.currentTime = ms;
      }
      return [...root.querySelectorAll('[data-depth]')].map(el => el.getBoundingClientRect().top);
    };
    const start = sample(0);
    const firstSecond = sample(1000);
    const late = sample(3800);
    const end = sample(4750);
    return start.map((y,i) => ({ first: y - firstSecond[i], total: y - end[i], late: late[i] - end[i] }));
  });
  // Even the slowest visible pocket must pass the spore and clear the top.
  // It used to travel just 26% of the height, retaining a diagonal stripe.
  assert.equal(movement.length, 3);
  assert.ok(movement[0].total > 800 * .75);
  for (const [i, layer] of movement.entries()) {
    assert.ok(layer.first > 135 && layer.late > 48);
    if (i) assert.ok(layer.total > movement[i - 1].total + 140);
  }
  // Use two crops of the actual rendered page. Hiding every airborne layer
  // should affect the upper crop but leave the lower one byte-identical.
  const crop = y => page.screenshot({clip:{x:615, y, width:450, height:145}});
  // Let the page's independent entry fade and the pending pauses settle
  // before making pixel comparisons.
  await page.waitForFunction(() => +getComputedStyle(document.querySelector('h1 .hl')).opacity === 1);
  await page.evaluate(() => Promise.all(document.querySelector('#macro-entry')
    .getAnimations({ subtree: true }).map(animation => animation.ready.then(() => true))));
  await page.waitForFunction(() => +getComputedStyle(document.querySelector('.entry-horizon')).opacity === 1);
  const sky = await crop(145);
  const earth = await crop(475);
  await page.evaluate(() => { document.querySelector('#macro-entry').firstElementChild.style.visibility = 'hidden'; });
  assert.ok(!sky.equals(await crop(145)));
  assert.ok(earth.equals(await crop(475)));
});

test('the halo follows the pulse and stops at the soil during a slow load', async t => {
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  for (const [width, height, fall] of [[1280, 800, 4750], [390, 684, 5450]]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: width < 500 });
    for (const name of ['main.js', 'hero-spores.js']) {
      await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
    }
    // Pausing WAAPI alone does not freeze the root canvas: traceRoots has
    // its own timeout and rAF. Stop both clocks before comparing soil pixels.
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1000);
    await page.goto(base);
    await page.evaluate(() => document.fonts.ready);
    await page.clock.runFor(500);
    await page.waitForSelector('body.hero-entry-ready');
    const light = await page.evaluate(async fall => {
      const root = document.querySelector('#macro-entry');
      const animations = document.getAnimations();
      await Promise.all(animations.map(a => { a.pause(); return a.ready.then(() => true); }));
      const aura = root.querySelector('.entry-aura');
      const core = root.querySelector('canvas[width="80"]').parentElement;
      const sample = ms => {
        for (const a of animations) a.currentTime = ms;
        return { width: aura.getBoundingClientRect().width, scale: new DOMMatrix(getComputedStyle(core).transform).a };
      };
      const rest = sample(0), peak = sample(785), echo = sample(950);
      const landed = sample(fall + 350), waiting = sample(fall + 1000);
      const soil = root.querySelector('.entry-roots canvas');
      const firstLight = age => {
        window.__macroEntry.renderAt(fall + age, { released: false });
        const crest = root.querySelector('.entry-above-ground').firstElementChild.getBoundingClientRect();
        const box = soil.getBoundingClientRect();
        const y = Math.ceil((crest.y - box.y) * soil.height / box.height);
        const alpha = (dx, dy) => soil.getContext('2d').getImageData(soil.width / 2 + dx, y + dy, 1, 1).data[3];
        return { below: alpha(0, 2), above: alpha(0, -3), away: alpha(30, 2) };
      };
      const touch = firstLight(0), rooted = firstLight(45);
      window.__macroEntry.renderAt(fall + 1000, { released: false });
      const crest = root.querySelector('.entry-above-ground').firstElementChild.getBoundingClientRect();
      return { rest, peak, echo, landed, waiting, touch, rooted, x: crest.x, y: crest.y };
    }, fall);
    assert.equal(light.touch.below, 0);
    assert.ok(light.rooted.below > 0, 'light enters the soil where the first thread starts');
    assert.equal(light.rooted.above, 0);
    assert.equal(light.rooted.away, 0);
    assert.ok(light.peak.scale > light.rest.scale && light.peak.scale / light.rest.scale < 1.08);
    assert.ok(light.echo.width > light.peak.width && light.echo.scale < light.peak.scale);
    assert.ok(light.waiting.width > light.landed.width);
    // Compare the rendered light to the identical frame with only the
    // above-ground layer removed. The root network should be unaffected.
    const crop = dy => page.screenshot({clip:{x: Math.floor(light.x) - 25,
      y: Math.floor(light.y) + dy, width: 50, height: 28}});
    const near = await crop(-30), below = await crop(9);
    await page.locator('.entry-above-ground').evaluate(el => { el.style.visibility = 'hidden'; });
    // Metal can round the plus-lighter composite by one 8-bit step even
    // outside the clip. Compare every channel, with the same noise floor
    // for both the positive control and the occluded region.
    assert.ok(await maxDelta(page, near, await crop(-30)) > 1, 'halo must light the sky');
    assert.ok(await maxDelta(page, below, await crop(9)) <= 1, 'light spilled through the crest');
    await page.close();
  }
});

test('the phone grows a stalk even while the optional film grade is pending', async t => {
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 393, height: 681 }, isMobile: true });
  let pending;
  await page.route('**/journey/lens.js', route => { pending = route; });
  await page.goto(base, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.sceneApi?.intro.growthProgress > .10, null, { timeout: 25000 });
  assert.ok(pending, 'the test must intercept the grading request');
  const state = await page.evaluate(() => ({
    starts: performance.getEntriesByName('hero-intro-start').length,
    visible: +getComputedStyle(document.querySelector('#stage')).opacity,
    recovery: !!document.querySelector('#runtime-load-failure'),
  }));
  assert.deepEqual(state, { starts: 1, visible: 1, recovery: false });
  assert.equal(await page.evaluate(() => window.sceneApi.spores.sporePts.visible), false,
    'skip uploads for the dark plume while the stalk grows');
  // The moving tip and thickening tissue use one clock across the
  // strands, lattice and motes. The root must never scale with the tip.
  const snapshot = () => page.evaluate(() => {
    const { groups: { stem }, renderer } = window.sceneApi;
    const layers = stem.children.filter(layer => !layer.isMesh);
    const shoot = layers[0].material.uniforms.uShoot.value;
    const tops = stem.children.map(({ geometry }) => {
      const axis = geometry.attributes.aStemAxis;
      let top = 0;
      for (let i = 0; i < axis.count; i++) top = Math.max(top, axis.getZ(i));
      return top;
    });
    return {
      scale: stem.scale.toArray(),
      shared: layers.every(layer => layer.material.uniforms.uShoot.value === shoot),
      compiled: !renderer.info.programs.some(program => program.diagnostics?.runnable === false),
      tops, height: shoot.x,
      settled: shoot.w,
    };
  });
  const plumeReady = await page.evaluate(() => {
    let installed = false;
    window.sceneApi.spores.sporePts.traverse(o => {
      if (o.material?.uniforms?.uCapOcc?.value === 0) installed = true;
    });
    return installed;
  });
  assert.ok(plumeReady, 'the spore shader already supports Equip while the journey is blocked');
  const rim = await page.evaluate(() => {
    const { mushroom } = window.sceneApi.groups;
    const wall = mushroom.children[2];
    const keys = wall.geometry.attributes.aBodyGrowth.array;
    const bands = new Set(Array.from(keys, k => Math.floor(k * 10)));
    return { bands: bands.size, end: Math.max(...keys) };
  });
  assert.equal(rim.bands, 10, 'the rim occluder sweeps around the cap instead of filling at once');
  assert.ok(rim.end <= .988, 'the shader inset leaves no gap at the closing seam');
  const sprout = await snapshot();
  assert.deepEqual(sprout.scale, [1, 1, 1]);
  assert.ok(sprout.shared && sprout.compiled && sprout.height > 0);
  await pending.continue();
  await page.waitForFunction(() => window.sceneApi.intro.growthProgress > .45);
  const adult = await snapshot();
  assert.equal(adult.settled, 1);
  assert.ok(adult.tops.every(top => top >= adult.height && top < adult.height + .08),
    'the shoulder and its core end inside the first gills');
  assert.ok(adult.height >= sprout.height && adult.compiled);
  await page.evaluate(() => window.sceneApi.intro.finish());
  await page.waitForFunction(() => window.sceneApi.spores.sporePts.visible, null, { timeout: 5000 });
});

test('the first shoot and projected roots meet the lit seed before the wider web wakes', async t => {
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  await page.goto(new URL('?tune=1&nowarm=1&pr=0.5', base).href, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__tuneTransport?.ready, null, { timeout: 80000 });
  const sample = async ms => {
    await page.evaluate(offset => window.__tuneTransport.scrub(window.__macroEntry.releaseMs + offset), ms);
    // The transport seeks immediately. The next painted frame updates the
    // stalk, projected filaments and pulse together.
    await page.waitForFunction(s => Math.abs(window.sceneApi.landingPulseSec() - s) < 1e-6, ms / 1000);
    return page.evaluate(() => {
      const { scene, steadyProject, groups, groundY } = window.sceneApi;
      const trace = scene.getObjectByName('landing-filaments');
      const p = trace.position.clone().fromBufferAttribute(trace.geometry.attributes.position, 0);
      steadyProject(trace.localToWorld(p));
      const crest = document.querySelector('.entry-above-ground > :first-child').getBoundingClientRect();
      const spark = document.querySelector('.entry-aura').parentElement.parentElement;
      const { uShoot, uLandingPulse } = groups.stem.children.find(o => o.isPoints).material.uniforms;
      return {
        offset: Math.hypot((1 + p.x) * innerWidth / 2 - crest.x, (1 - p.y) * innerHeight / 2 - crest.y),
        seed: +getComputedStyle(spark).opacity,
        height: uShoot.value.x - groundY(0, 0),
        light: uShoot.value.z,
        wave: uLandingPulse.value.x,
        raised: groups.ground.getObjectByName('stem-root-strands').material.color.r,
      };
    });
  };
  const bud = await sample(200), shoot = await sample(480);
  assert.ok(bud.offset < 1, `the 3D trace doubled the canvas roots by ${bud.offset}px`);
  assert.ok(bud.seed > 0 && bud.light > 0 && bud.height > 0, 'the seed went dark before the tip emerged');
  assert.ok(shoot.seed === 0 && shoot.height > bud.height && shoot.light > bud.light);
  assert.ok(shoot.wave > bud.wave && shoot.wave < shoot.height, 'the ground flashed ahead of the sprout');
  assert.equal(shoot.raised, 0, 'raised roots must wait for the stem to reach their attachment points');
  const opened = await sample(860);
  assert.ok(opened.raised > 0 && opened.raised < 1, 'raised roots must join the web gradually');
});

test('each root starts behind its parent tip and keeps growing past the crossover', async t => {
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 393, height: 681 }, isMobile: true });
  for (const name of ['main.js', 'hero-spores.js']) {
    await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  }
  await page.goto(base);
  const result = await page.evaluate(() => {
    const {paths} = window.__macroEntry.takeRoots();
    let branches = 0;
    const joins = new Map();
    for (const {path, side, arrival, order} of paths) {
      const key = (i, level) => [side, level, ...path[i]].join(',');
      if (order) {
        const parentTime = joins.get(key(0, order - 1));
        if (!(parentTime < arrival[0])) throw new Error('an unattached fork lit up');
        branches++;
      }
      for (let i = 0; i < path.length; i++) {
        if (i && arrival[i] <= arrival[i-1]) throw new Error('growth reversed or stalled');
        joins.set(key(i, order), arrival[i]);
      }
    }
    const age = 1200;
    const times = paths.flatMap(path => path.arrival);
    const count = ms => times.filter(time => time <= ms).length;
    return { branches, counts: [0, 400, 800, age, age + 320, age + 950].map(count), total: times.length };
  });
  assert.ok(result.branches > 50);
  assert.equal(result.counts[0], 0);
  assert.ok(result.counts.slice(1).every((count, i) => count > result.counts[i]));
  assert.ok(result.counts.at(-1) < result.total);
});

test('startup progress buys time while a genuine stall still offers recovery', async t => {
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await browser.newPage();
  for (const name of ['main.js', 'hero-spores.js']) {
    await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  }
  await page.clock.install();
  await page.goto(base);
  const note = page.locator('#runtime-load-failure[data-slow]');
  assert.equal(await page.locator('link[rel=manifest]').getAttribute('crossorigin'), 'use-credentials');
  await page.clock.fastForward(9500);
  await page.evaluate(() => window.__macroEntry.startupProgress());
  await page.clock.fastForward(4000);
  assert.equal(await note.count(), 0, 'the original deadline passed during real progress');
  await page.clock.fastForward(5000);
  assert.equal(await note.count(), 1, 'a stalled load still offers recovery');
  await page.evaluate(() => {
    // The test clock advances timers, but not compositor animations.
    for (const a of document.querySelector('#macro-entry').getAnimations({ subtree: true })) {
      a.currentTime = 18500;
    }
    window.__macroEntry.strike();
    window.__macroEntry.grow(.5, .5, 1, .05);
  });
  assert.equal(await note.count(), 0);
  await page.clock.fastForward(15000);
  assert.equal(await note.count(), 0, 'the notice stays retired after growth begins');
});

test('cold release starts growth on a high-latency connection without a recovery flash', async t => {
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1511, height: 789 } });
  // Source mode deliberately serves individual files. Exercise the actual
  // production graph with an empty browser cache and delayed round trips.
  const map = await page.request.get(new URL('runtime-release.js', base).href);
  if (!(await map.text()).includes('./runtime/')) return t.skip('requires RUNTIME_MODE=release');
  const network = await page.context().newCDPSession(page);
  await network.send('Network.enable');
  await network.send('Network.emulateNetworkConditions', {
    offline: false, latency: 875, downloadThroughput: 1500000, uploadThroughput: 1000000,
  });
  await page.addInitScript(() => {
    window.sawRecovery = false;
    new MutationObserver(changes => {
      if (changes.some(change => [...change.addedNodes].some(el => el.id === 'runtime-load-failure'))) {
        window.sawRecovery = true;
      }
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto(new URL('?pr=0.46', base).href, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.sceneApi?.intro.growthProgress > .02, null, { timeout: 35000 });
  const result = await page.evaluate(() => ({
    scripts: performance.getEntriesByType('resource').filter(r => r.name.endsWith('.js')).length,
    recovery: window.sawRecovery,
    starts: performance.getEntriesByName('hero-intro-start').length,
  }));
  assert.equal(result.starts, 1);
  assert.equal(result.recovery, false);
  assert.ok(result.scripts < 30, `loaded ${result.scripts} scripts by the first stalk frames`);
});
