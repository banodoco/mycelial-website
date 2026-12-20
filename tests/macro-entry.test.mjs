// Run against serve.py, as for navigation-entry.test.mjs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright-core';

const base = process.env.TEST_URL || 'http://localhost:8137/';

test('desktop entry tracks the spore at mid-height before the scene loads', async t => {
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || '/usr/bin/chromium',
  });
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
      return { x: (x + width / 2) / innerWidth, y: (y + height / 2) / innerHeight,
        rimGap: contact.top - (y + height / 2 + .44 * parseFloat(getComputedStyle(spore).width)),
        ground: +getComputedStyle(root.querySelector('.entry-soil')).opacity,
        roots: +getComputedStyle(root.querySelector('.entry-roots')).opacity,
        ...entry.status() };
    });
    // Paint the crossover frame explicitly. Seeking compositor effects
    // alone does not advance the individual branch strokes.
    const lateWait = entry.gather();
    entry.strike();
    entry.grow(.69, .5, 1, .30);
    // Check every thread pixel strictly above the actual soil ridge crest.
    const threads = [...root.querySelectorAll('.entry-roots canvas')];
    const bedRect = root.querySelector('.entry-soil canvas').getBoundingClientRect();
    const ridgeAtScreenX = sx => {
      const bx = ((sx - bedRect.left) / bedRect.width) * 1280 - 640;
      const ry = 4 + Math.sin(bx / 88) * 7 + Math.sin(bx / 35) * 3 + Math.sin(bx / 13) * 1.4;
      return bedRect.top + ((ry + 160) / 320) * bedRect.height;
    };
    const aboveSurface = threads.some(canvas => {
      const r = canvas.getBoundingClientRect();
      const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      for (let py = 0; py < canvas.height; py++) {
        const sy = r.top + ((py + 0.5) / canvas.height) * r.height;
        for (let px = 0; px < canvas.width; px++) {
          const idx = (py * canvas.width + px) * 4;
          if (data[idx + 3] === 0) continue;
          const sx = r.left + ((px + 0.5) / canvas.width) * r.width;
          if (sy < ridgeAtScreenX(sx) - 0.5) return true;
        }
      }
      return false;
    });
    const particles = [...root.querySelectorAll('canvas[data-depth]')];
    const start = particles.map(el => el.getBoundingClientRect());
    const zoom = [[.69,.5,1,0],[.7,.65,.71,.65],[.71,.81,.38,1.9]];
    const errors = zoom.flatMap(([x,y,scale,seconds]) => {
      entry.grow(x,y,scale,seconds);
      return particles.flatMap((el,i) => {
        const rect = el.getBoundingClientRect();
        // Compare both the projected size and position with the moving foot.
        return [rect.width - start[i].width * scale, rect.height - start[i].height * scale,
          rect.x - x * innerWidth - (start[i].x - .69 * innerWidth) * scale,
          rect.y - y * innerHeight - (start[i].y - .5 * innerHeight) * scale];
      });
    });
    entry.grow(.7, .8, .4, 2.4);
    return { result, lateWait, threads: threads.length, aboveSurface, errors, removed: !root.isConnected };
  });
  assert.ok(samples.removed);
  assert.equal(samples.lateWait, 0, 'a late renderer should not schedule a second pause');
  assert.equal(samples.errors.length, 36);
  assert.ok(samples.errors.every(px => Math.abs(px) < .1), JSON.stringify(samples.errors));
  assert.equal(samples.threads, 1);
  assert.equal(samples.aboveSurface, false);
  for (const sample of samples.result) {
    assert.ok(Math.abs(sample.x - .69) < .06);
    assert.ok(Math.abs(sample.y - .5) < .055);
  }
  const impact = samples.result[4];
  assert.ok(samples.result[3].falling && impact.firstImpact);
  assert.ok(Math.abs(impact.x - .69) < .001);
  assert.ok(Math.abs(impact.rimGap) < .5, 'the lower rim should touch the crest');
  assert.ok(samples.result[3].rimGap > 0 && Math.abs(samples.result[6].rimGap) < .5);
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

test('no lit root pixel protrudes above the soil ridge crest at 1200ms on desktop and phones', async t => {
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || '/usr/bin/chromium',
  });
  t.after(() => browser.close());
  const viewports = [
    [1440, 900, false, 4750],
    [390, 844, true, 4950],
    [430, 932, true, 4950],
  ];
  for (const [width, height, isMobile, fall] of viewports) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile, hasTouch: isMobile });
    await page.addInitScript(() => {
      const realSetTimeout = window.setTimeout.bind(window);
      const realRAF = window.requestAnimationFrame.bind(window);
      window.__traceStart = null;
      window.__traceStep = null;
      window.setTimeout = (fn, delay, ...args) => {
        if (typeof fn === 'function' && fn.name === 'traceRoots') {
          window.__traceStart = () => fn(...args);
          return 999001;
        }
        return realSetTimeout(fn, delay, ...args);
      };
      window.requestAnimationFrame = fn => {
        if (typeof fn === 'function' && fn.name === 'traceRoots') {
          window.__traceStep = () => fn(performance.now());
          return 999002;
        }
        return realRAF(fn);
      };
    });
    for (const name of ['main.js', 'hero-spores.js']) {
      await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
    }
    await page.goto(base);
    await page.waitForFunction(() => document.body.classList.contains('hero-entry-ready'));
    const check = await page.evaluate(async fallMs => {
      await document.fonts.ready;
      const root = document.querySelector('#macro-entry');
      const anims = root.getAnimations({ subtree: true });
      const seek = ms => { for (const a of anims) { a.pause(); a.currentTime = ms; } };
      seek(fallMs);
      window.__traceStart?.();
      for (let ms = fallMs + 64; ms <= fallMs + 1200; ms += 64) {
        seek(ms);
        window.__traceStep?.();
      }
      seek(fallMs + 1200);
      window.__traceStep?.();
      const bed = root.querySelector('.entry-soil canvas');
      const threads = root.querySelector('.entry-roots canvas');
      const bedRect = bed.getBoundingClientRect();
      const tRect = threads.getBoundingClientRect();
      const ridgeAtScreenX = sx => {
        const bx = ((sx - bedRect.left) / bedRect.width) * 1280 - 640;
        const ry = 4 + Math.sin(bx / 88) * 7 + Math.sin(bx / 35) * 3 + Math.sin(bx / 13) * 1.4;
        return bedRect.top + ((ry + 160) / 320) * bedRect.height;
      };
      const data = threads.getContext('2d').getImageData(0, 0, threads.width, threads.height).data;
      let aboveLit = 0, belowLit = 0, maxAboveAlpha = 0, maxAbovePx = 0;
      for (let py = 0; py < threads.height; py++) {
        const sy = tRect.top + ((py + 0.5) / threads.height) * tRect.height;
        for (let px = 0; px < threads.width; px++) {
          const a = data[(py * threads.width + px) * 4 + 3];
          if (a === 0) continue;
          const sx = tRect.left + ((px + 0.5) / threads.width) * tRect.width;
          const delta = ridgeAtScreenX(sx) - sy;
          if (delta > 0.5) {
            aboveLit++;
            if (a > maxAboveAlpha) maxAboveAlpha = a;
            if (delta > maxAbovePx) maxAbovePx = delta;
          } else {
            belowLit++;
          }
        }
      }
      return {
        rootAgeMs: window.__macroEntry.status().rootAgeMs,
        aboveLit, belowLit, maxAboveAlpha, maxAbovePx,
        canvasW: threads.width, canvasH: threads.height,
      };
    }, fall);
    assert.ok(check.rootAgeMs >= 1150, `${width}x${height} rootAgeMs=${check.rootAgeMs}`);
    assert.ok(check.belowLit > 50, `${width}x${height} expected lit roots below ridge, got ${check.belowLit}`);
    assert.equal(check.aboveLit, 0, `${width}x${height} lit root pixels above ridge: ${JSON.stringify(check)}`);
    await page.close();
  }
});

test('phone entry stays between the fixed Explore cue and navigation', async t => {
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || '/usr/bin/chromium',
  });
  t.after(() => browser.close());
  for (const [width, height] of [[320, 568], [393, 681], [390, 684], [430, 932], [768, 1024]]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true });
    for (const name of ['main.js', 'hero-spores.js']) {
      await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
    }
    await page.goto(base);
    const result = await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const heading = () => rect('.ui .hero h1').top;
      const before = heading();
      const cue = rect('.ui .hero-cue-word').bottom;
      const nav = rect('.j-rail-slot[data-chapter="equip"] .j-sym').top;
      const entry = document.querySelector('#macro-entry');
      const layers = entry.getAnimations({ subtree: true });
      for (const a of layers) { a.pause(); a.currentTime = 0; }
      // Count distinct lit patches in the sky between Explore and the
      // spore, excluding the spore's own halo and the side clusters.
      const cells = new Set();
      const bottom = rect('#macro-entry canvas[width="80"]').top - 12;
      for (const plane of entry.querySelectorAll('canvas[data-depth]')) {
        const bounds = plane.getBoundingClientRect();
        const sx = plane.width / bounds.width, sy = plane.height / bounds.height;
        const area = plane.getContext('2d').getImageData((innerWidth * .38 - bounds.left) * sx,
          (cue + 8 - bounds.top) * sy, innerWidth * .28 * sx, (bottom - cue - 8) * sy);
        for (let i = 3; i < area.data.length; i += 4) {
          if (area.data[i] < 45) continue;
          const pixel = (i - 3) / 4;
          cells.add(Math.floor(pixel % area.width / sx / 10) + ',' + Math.floor(pixel / area.width / sy / 10));
        }
      }
      for (const a of layers) a.currentTime = 5000;
      const spore = rect('#macro-entry canvas[width="80"]');
      const center = spore.y + spore.height / 2;
      const diameter = parseFloat(getComputedStyle(entry.querySelector('canvas[width="80"]')).width);
      const rimGap = rect('.entry-above-ground > :first-child').top - center - .44 * diameter;
      document.querySelector('.ui .hero').style.setProperty('--hero-growth-progress', '1');
      window.__macroEntry.strike();
      window.__macroEntry.grow(.5, .82, .46, 1.4);
      const field = rect('.entry-particles');
      const projected = field.top + field.height * window.__macroEntry.landingY;
      const frame = rect('#macro-entry');
      const anchor = frame.top + frame.height * window.__macroEntry.landingY;
      return { speckles: cells.size, anchorOffset: anchor - (cue + nav) / 2, moved: heading() - before, cue, nav, center, rimGap, delta: center - (cue + nav) / 2,
        zoomError: projected - (rect('#macro-entry').top + .82 * rect('#macro-entry').height) };
    });
    if (width <= 620) assert.ok(result.speckles >= 5, JSON.stringify({ width, ...result }));
    assert.ok(Math.abs(result.anchorOffset - 4) < .1, JSON.stringify({ width, ...result }));
    assert.ok(Math.abs(result.zoomError) < .1 && Math.abs(result.delta) < 4 && Math.abs(result.rimGap) < .5 && Math.abs(result.moved) < 1, JSON.stringify({ width, ...result }));
    await page.close();
  }
});

test('the moving sky is occluded below the earth during a slow load', async t => {
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || '/usr/bin/chromium',
  });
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
  const sky = await crop(145);
  const earth = await crop(475);
  await page.evaluate(() => { document.querySelector('#macro-entry').firstElementChild.style.visibility = 'hidden'; });
  assert.ok(!sky.equals(await crop(145)));
  assert.ok(earth.equals(await crop(475)));
});

test('the halo follows the pulse and stops at the soil during a slow load', async t => {
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || '/usr/bin/chromium',
  });
  t.after(() => browser.close());
  for (const [width, height, fall] of [[1280, 800, 4750], [390, 684, 4950]]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: width < 500 });
    for (const name of ['main.js', 'hero-spores.js']) {
      await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
    }
    await page.goto(base);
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
      const crest = root.querySelector('.entry-above-ground').firstElementChild.getBoundingClientRect();
      return { rest, peak, echo, landed, waiting, x: crest.x, y: crest.y };
    }, fall);
    assert.ok(light.peak.scale > light.rest.scale && light.peak.scale / light.rest.scale < 1.08);
    assert.ok(light.echo.width > light.peak.width && light.echo.scale < light.peak.scale);
    assert.ok(light.waiting.width > light.landed.width);
    // Compare the rendered light to the identical frame with only the
    // above-ground layer removed. The root network should be unaffected.
    const crop = dy => page.screenshot({clip:{x: Math.floor(light.x) - 25,
      y: Math.floor(light.y) + dy, width: 50, height: 28}});
    const near = await crop(-30), below = await crop(9);
    await page.locator('.entry-above-ground').evaluate(el => { el.style.visibility = 'hidden'; });
    assert.ok(!near.equals(await crop(-30)));
    assert.ok(below.equals(await crop(9)), 'light spilled through the crest');
    await page.close();
  }
});

test('the phone grows a stalk even while the optional film grade is pending', async t => {
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  });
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
  const groundState = await page.evaluate(() => ({
    groundChildren: window.sceneApi.groups.ground.children.length,
    hasLandingFilaments: !!window.sceneApi.scene.getObjectByName('landing-filaments'),
  }));
  assert.equal(groundState.groundChildren, 7, 'groundGroup must keep its exact 7 children for hero-ground-dim');
  assert.equal(groundState.hasLandingFilaments, false, 'landing-filaments middleman must be deleted');
  await pending.continue();
  await page.waitForFunction(() => window.sceneApi.intro.growthProgress > .45);
  const adult = await snapshot();
  assert.equal(adult.settled, 1);
  assert.ok(adult.tops.every(top => top >= adult.height && top < adult.height + .08),
    'the shoulder and its core end inside the first gills');
  assert.ok(adult.height >= sprout.height && adult.compiled);
});

test('each root starts behind its parent tip and keeps growing past the crossover', async t => {
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || '/usr/bin/chromium',
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 393, height: 681 }, isMobile: true });
  for (const name of ['main.js', 'hero-spores.js']) {
    await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  }
  await page.goto(base);
  const result = await page.evaluate(() => {
    const hasTakeRoots = typeof window.__macroEntry?.takeRoots === 'function';
    const { paths } = window.__buildNearFootRoots();
    let branches = 0, maxR = 0;
    const joins = new Map();
    const key = (pt, level) => [level, pt[0].toFixed(5), pt[1].toFixed(5), pt[2].toFixed(5)].join(',');
    for (const { points, arrival, order } of paths) {
      if (order) {
        const parentTime = joins.get(key(points[0], order - 1));
        if (!(parentTime < arrival[0])) throw new Error('an unattached fork lit up');
        branches++;
      }
      for (let i = 0; i < points.length; i++) {
        if (i && arrival[i] <= arrival[i - 1]) throw new Error('growth reversed or stalled');
        joins.set(key(points[i], order), arrival[i]);
        maxR = Math.max(maxR, Math.hypot(points[i][0], points[i][2]));
      }
    }
    const age = 1200;
    const times = paths.flatMap(path => path.arrival);
    const count = ms => times.filter(time => time <= ms).length;
    return { hasTakeRoots, branches, maxR, counts: [0, 400, 800, age, age + 320, age + 950].map(count), total: times.length };
  });
  assert.equal(result.hasTakeRoots, false, 'takeRoots must be deleted');
  assert.ok(result.branches > 50);
  assert.ok(result.maxR > 1.8 && result.maxR <= 2.3, `unexpected near-foot radius ${result.maxR}`);
  assert.equal(result.counts[0], 0);
  assert.ok(result.counts.slice(1).every((count, i) => count > result.counts[i]));
  assert.ok(result.counts.at(-1) < result.total);
});

test('startup progress buys time while a genuine stall still offers recovery', async t => {
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || '/usr/bin/chromium',
  });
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
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  });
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
