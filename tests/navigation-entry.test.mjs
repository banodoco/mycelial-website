// Run with serve.py up, like tests/soundscape.test.mjs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  ['/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
const base = process.env.TEST_URL || 'http://localhost:8137/';
const shortMission = 'We help the open source AI art ecosystem thrive.';
const fullMission = 'We’re working to help the open source AI art ecosystem thrive.';

const mountLiveRail = page => page.evaluate(async () => {
  const { createRail } = await import(window.__runtimeBase + 'journey/rail.js');
  const { continueRailEntry } = await import(window.__runtimeBase + 'journey/boot/rail-entry.js');
  const live = createRail();
  live.reveal({ skipEntrance: true });
  continueRailEntry(live.root, document.querySelector('.j-rail-preboot'));
});

test('Intro matches the static Inspire description and sidebar rows fit at normal text size', async t => {
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ isMobile: true, hasTouch: true });
  for (const name of ['main.js', 'hero-spores.js']) {
    await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  }
  const description = async selector => page.locator(selector).evaluate(async el => {
    await document.fonts.ready;
    const s = getComputedStyle(el);
    return [s.fontFamily, s.fontSize, s.fontWeight, s.letterSpacing, s.lineHeight, s.color, s.textTransform];
  });
  const checkMenu = async (prefix, openingText) => {
    const heading = page.locator(prefix + 'h');
    assert.equal(await heading.textContent(), 'Mycelial');
    assert.equal(await heading.evaluate(el => el.offsetHeight), 1, 'keep the menu name visually hidden');
    assert.deepEqual(await page.locator(prefix + 'name').allTextContents(),
      ['By Inspiring:', 'By Equipping:', 'By Connecting:']);
    const statements = page.locator(prefix + 'thesis');
    assert.deepEqual(await statements.allInnerTexts(), [
      openingText,
      'The open source ecosystem can accelerate a second Renaissance.',
    ]);
    assert.equal(await statements.first().evaluate(async el => {
      await document.fonts.ready;
      return Math.round(el.offsetHeight / parseFloat(getComputedStyle(el).lineHeight));
    }), 2, 'two lines for the opening statement at ' + page.viewportSize().width);
    const layout = await page.locator(prefix + 'list').evaluate((list, prefix) => {
      const panel = list.closest('.j-menu, .rail-menu-wrap');
      const rect = selector => panel.querySelector(selector).getBoundingClientRect();
      const middle = box => box.top + box.height / 2;
      const opening = rect(prefix + 'item');
      const close = rect('.j-menu-x, summary.rail-menu');
      const legal = rect(prefix + 'legal');
      const socials = [...panel.querySelectorAll(prefix + 'footer a')];
      return {
        openingOffset: opening.top - panel.getBoundingClientRect().top,
        closeGap: close.left - rect(prefix + 'thesis').right,
        centres: [rect(prefix + 'thesis'), rect(prefix + 'mark'), close]
          .map(box => Math.abs(middle(box) - middle(opening))),
        links: socials.map(a => a.getAttribute('aria-label')),
        aligned: socials.every(a => {
          const box = a.getBoundingClientRect();
          // Measure the actual hit box before subpixel translation during entry.
          return box.left >= legal.right && Math.abs(middle(box) - middle(legal)) < 1 &&
            a.offsetWidth >= 44 && a.offsetHeight >= 44;
        }),
      };
    }, prefix);
    assert.ok(layout.openingOffset < 48 && layout.closeGap >= 0, 'close beside opening statement');
    assert.ok(layout.centres.every(d => d < 1), 'text, mark and close centred on the highlight');
    assert.deepEqual(layout.links, ['X', 'Discord', 'GitHub']);
    assert.ok(layout.aligned, 'touch targets beside the copyright at ' + page.viewportSize().width);
    const titles = await page.locator(prefix + 'il').evaluateAll(elements => elements.map(el => {
      const style = getComputedStyle(el);
      return style.textTransform === 'none' && style.color === 'rgb(247, 235, 215)';
    }));
    assert.ok(titles.length && titles.every(Boolean), 'project titles retain their own case and cream colour');
    const selector = prefix + 'is';
    const rows = await page.locator(selector).evaluateAll(async elements => {
      await document.fonts.ready;
      return elements.map(el => {
        const height = parseFloat(getComputedStyle(el).lineHeight);
        return el.clientWidth && el.scrollWidth <= el.clientWidth + 1 && el.offsetHeight <= height + 1;
      });
    });
    assert.ok(rows.length && rows.every(Boolean), selector + ' at ' + page.viewportSize().width);
    const misaligned = await page.locator(prefix + 'sub').evaluateAll((lists, prefix) => {
      // Match the drawn edge, including the SVG's own whitespace and scale.
      const rightEdge = svg => {
        const { x, width } = svg.getBBox();
        const { a, e } = svg.getScreenCTM();
        return (x + width) * a + e;
      };
      return lists.flatMap(list => {
        const chapter = list.previousElementSibling;
        const edge = rightEdge(chapter.querySelector('svg'));
        const start = chapter.querySelector(prefix + 'txt').getBoundingClientRect().left;
        const offset = node => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return Math.abs(range.getBoundingClientRect().left - start);
        };
        return [...list.querySelectorAll(prefix + 'il')].filter(title => {
          const description = title.parentElement.querySelector(prefix + 'is');
          return Math.abs(rightEdge(title.querySelector('svg')) - edge) > 1 ||
            offset(title.lastChild) > 1 || (getComputedStyle(description).gridRowStart === '2' && offset(description) > 1);
        }).map(title => title.textContent);
      });
    }, prefix);
    assert.deepEqual(misaligned, [], prefix + 'icon edges and text columns at ' + page.viewportSize().width);
    const arca = page.locator('[data-menu-icon="arca"] svg');
    assert.ok(await arca.evaluate(svg => [...svg.children].every(shape => {
      const { a, b, c, d } = shape.getScreenCTM();
      return Math.abs(Math.hypot(a, b) - Math.hypot(c, d)) < 0.001;
    })), prefix + 'Arca retains the scene icon proportions at ' + page.viewportSize().width);
  };
  for (const [width, height, openingText] of [
    [320, 568, shortMission], [393, 852, shortMission], [430, 932, fullMission], [1440, 900, fullMission],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto(base + '?nointro=1');
    const intro = await description('.ui .hero .sub');
    assert.equal(intro.at(-1), 'uppercase');
    const cueSize = await page.locator('.hero-cue').evaluate(el => parseFloat(getComputedStyle(el).fontSize));
    assert.equal(cueSize, width <= 600 ? 12 : 14, 'Explore keeps its primary action size');
    await mountLiveRail(page);
    await page.locator('.j-rail-menu').evaluate(el => el.click());
    await checkMenu('.j-menu-', openingText);
    await page.goto(base + 'static/#/inspire');
    assert.deepEqual(await description('.chapter.is-current .sub'), intro);
    assert.equal((await description('.manifesto-static .sub')).at(-1), 'none');
    await page.locator('.rail-menu-wrap').evaluate(el => { el.open = true; });
    await checkMenu('.menu-', openingText);
    await page.locator('.menu-row-link[href="#manifesto"]').click();
    const reading = page.getByRole('region', { name: 'Mycelial Manifesto' });
    await reading.waitFor({ state: 'visible' });
    assert.equal(await page.locator('.rail-menu-wrap[open]').count(), 0);
    assert.equal(await reading.locator('#h-manifesto').evaluate(el => el.offsetHeight), 1);
    assert.equal(await reading.locator('.sub').evaluate(el => getComputedStyle(el).textTransform), 'none');
    await reading.locator('.go').click();
    await page.locator('.chapter.is-current[data-chapter="final"]').waitFor({ state: 'visible' });
  }
});

test('desktop sidebar supports backdrop and Escape, skips the mobile close control and matches press colours', async t => {
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  for (const name of ['main.js', 'hero-spores.js']) {
    await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  }
  for (const live of [true, false]) {
    await page.goto(base + (live ? '?nointro=1' : 'static/#/inspire'));
    if (live) await mountLiveRail(page);
    const opener = page.locator(live ? '.j-rail-menu' : 'summary.rail-menu');
    const panel = page.locator(live ? '.j-menu.open' : '.rail-menu-wrap[open]');
    await opener.click();
    await panel.waitFor();
    assert.ok(await panel.locator(live ? '.j-menu-x' : '.rail-menu-x').isHidden());
    const opening = panel.locator('[data-menu-section="mission"]');
    await page.evaluate(() => document.fonts.ready);
    // Vary the actual text column without changing the viewport or reopening.
    for (const [width, expected] of [['266px', fullMission], ['232px', shortMission], ['', fullMission]]) {
      const { text, lines } = await opening.evaluate((link, width) => {
        const column = link.querySelector('.j-menu-txt, .menu-txt');
        column.style.maxWidth = width;
        const line = column.firstElementChild;
        return { text: line.innerText, lines: Math.round(line.offsetHeight / parseFloat(getComputedStyle(line).lineHeight)) };
      }, width);
      assert.equal(text, expected);
      assert.equal(lines, 2, `opening text at ${width || 'normal width'}`);
    }
    await page.mouse.click(80, 360);
    await panel.waitFor({ state: 'hidden' });
    await opener.press('Enter');
    await page.waitForFunction(() => document.activeElement?.dataset.menuSection === 'mission');
    if (live) {
      await page.keyboard.press('Shift+Tab');
      assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'GitHub');
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.menuSection), 'mission');
    }
    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'hidden' });
    assert.ok(await opener.evaluate(el => document.activeElement === el));

    await opener.click();
    const equip = panel.locator('[data-menu-section="equip"]');
    const colours = () => equip.evaluate(link => [...link.querySelectorAll('svg, em, .j-menu-name, .menu-name')]
      .map(el => getComputedStyle(el).color));
    await equip.hover();
    assert.deepEqual(await colours(), Array(3).fill('rgb(246, 202, 138)'), 'gold on hover');
    await page.mouse.down();
    assert.deepEqual(await colours(), Array(3).fill('rgb(247, 235, 215)'), 'icon, heading and italic word press together');
    await page.mouse.up();
    await panel.waitFor({ state: 'hidden' });
  }
});

test('phone navigation clears browser bars before either module graph loads', async t => {
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const page = await browser.newPage({ viewport: { width: 393, height: 836 },
      screen: { width: 393, height: 852 }, isMobile: true, hasTouch: true, reducedMotion });
    // The fixed box stays tall. The toolbar eats the last 154 pixels.
    await page.addInitScript(() => {
      Object.defineProperty(window, 'innerHeight', { get: () => 682 });
      Object.defineProperty(VisualViewport.prototype, 'height', { get: () => 682 });
    });
    for (const name of ['main.js', 'hero-spores.js']) {
      await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
    }
    await page.goto(base);
    if (reducedMotion === 'no-preference') {
      await page.waitForFunction(() => +getComputedStyle(document.querySelector('h1 .hl')).opacity > .05);
    }
    const measure = () => page.evaluate(() => {
      const rail = document.querySelector('.j-rail-preboot');
      const list = rail.querySelector('.j-rail-list').getBoundingClientRect();
      const slots = [...rail.querySelectorAll('.j-rail-list > .j-rail-slot')];
      return {
        centre: list.y + list.height / 2,
        opacity: +getComputedStyle(rail).opacity,
        title: +getComputedStyle(document.querySelector('h1 .hl')).opacity,
        labelBottom: rail.querySelector('.j-rail-major .j-rail-name').getBoundingClientRect().bottom,
        lines: slots.map(s => getComputedStyle(s, '::after').content !== 'none'),
      };
    });
    const first = await measure();
    assert.ok(first.opacity > 0 && Math.abs(first.opacity - first.title) < .01);
    assert.ok(first.labelBottom < 682);
    assert.equal(first.centre, 612);
    assert.deepEqual(first.lines, [true, true, true, true, false]);
    await page.evaluate(async () => { await import('/visible-viewport.js'); });
    assert.equal((await measure()).centre, first.centre, 'no jump when viewport tracking takes over');
    await page.close();
  }
});

test('hero rail keeps its painted size without forcing separate transform layers for the artwork and copy', async t => {
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  for (const [width, height, scale, fit, major, centreY] of [
    [1440, 900, 1.28, .9, 44, 900 * .865],
    [393, 682, 1.15, .85, 40, 682 - 70],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: width < 600 });
    for (const name of ['main.js', 'hero-spores.js']) {
      await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
    }
    await page.goto(base + '?nointro=1');
    // Load the real styles without booting the scene or starting a chapter arrival.
    await page.evaluate(() => document.body.insertAdjacentHTML('beforeend',
      '<div class="j-copy"><div class="j-block"><h2 class="j-h">Equip</h2><p class="j-sub">Copy</p></div></div>'));
    for (const stage of ['shell', 'live']) {
      if (stage === 'live') await mountLiveRail(page);
      const { promoted, threeD, icon, label } = await page.evaluate(async () => {
        await document.fonts.ready;
        const row = document.querySelector('.j-rail-list');
        const box = selector => {
          const r = row.querySelector('[data-chapter="equip"] ' + selector).getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width, height: r.height };
        };
        return {
          promoted: ['.j-rail-active-ring', '.j-h', '.j-sub'].filter(selector =>
            getComputedStyle(document.querySelector(selector)).willChange.includes('transform')),
          // A flattened matrix hides the distinction between translate3d(0,0,0) and translate(0,0).
          threeD: [...row.querySelectorAll('.j-sym')].filter(svg =>
            svg.computedStyleMap().get('transform').is2D === false).map(svg => svg.closest('li').dataset.chapter),
          icon: box('.j-sym'), label: box('.j-rail-name'),
        };
      });
      const context = stage + ' at ' + width;
      assert.deepEqual(promoted, [], context);
      assert.deepEqual(threeD, [], context);
      const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < .1,
        context + ': expected ' + expected + ', got ' + actual);
      near(icon.width, 30 * fit * scale);
      near(icon.height, 30 * fit * scale);
      near(icon.x, width / 2);
      near(icon.y, centreY);
      near(label.height, 10 * scale);
      near(label.x, icon.x);
      near(label.y, centreY + (major / 2 + 4 + 5) * scale);
    }
    await page.close();
  }
});

test('phone rail reuses the shadows while moving and preserves tap and focus feedback', async t => {
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 393, height: 682 },
    isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  await page.route('**/main.js', route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  await page.goto(base);
  const readRow = () => page.evaluate(() => {
    const marks = document.querySelectorAll('.j-rail-list > .j-rail-slot .j-rail-mark');
    return [...marks].map(mark => {
      const shade = getComputedStyle(mark, '::before');
      const glow = getComputedStyle(mark, '::after');
      return [getComputedStyle(mark.querySelector('.j-sym')).filter, shade.maskPosition, glow.maskPosition];
    });
  });
  const shell = await readRow();
  assert.deepEqual(shell, [0, 25, 50, 75, 100].map(x => ['none', x + '% 0px', x + '% 100%']));
  const size = await page.evaluate(async () => {
    const mask = getComputedStyle(document.querySelector('.j-rail-mark'), '::before').maskImage;
    const image = new Image();
    image.src = mask.match(/^url\("(.+)"\)$/)[1];
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  });
  assert.deepEqual(size, [280, 112]);
  await mountLiveRail(page);
  assert.deepEqual(await readRow(), shell);
  const item = page.locator('.j-rail-item[data-chapter="equip"]');
  const filter = () => item.locator('.j-sym').evaluate(el => getComputedStyle(el).filter);
  const glow = await item.evaluate(el => {
    const mark = el.querySelector('.j-rail-mark');
    const opacity = () => Number(getComputedStyle(mark, '::after').opacity);
    const before = opacity();
    el.parentElement.style.setProperty('--glyph-glow', '.25');
    return [before, opacity()];
  });
  assert.ok(glow[1] > glow[0], 'the glow follows the camera');
  await item.evaluate(el => el.classList.add('j-rail-engaged'));
  assert.match(await filter(), /drop-shadow/);
  await item.evaluate(el => el.classList.remove('j-rail-engaged'));
  assert.equal(await filter(), 'none');
  await item.focus();
  assert.match(await filter(), /drop-shadow/);
});

test('phone entry waits for the copy and a settled rail across the live handoff', async t => {
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 393, height: 682 },
    screen: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.addInitScript(() => {
    window.visualHeight = 480;
    Object.defineProperty(VisualViewport.prototype, 'height', { get: () => window.visualHeight });
  });
  let releaseFont;
  const font = new Promise(resolve => { releaseFont = resolve; });
  await page.route('**/dm-sans-regular.woff2', async route => {
    await font;
    await route.continue();
  });
  await page.route('**/main.js', route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  const read = () => page.evaluate(() => {
    const rect = selector => document.querySelector(selector).getBoundingClientRect();
    const list = rect('.j-rail-list');
    const frame = rect('#macro-entry');
    const copy = rect('.hero .sub').bottom;
    const mover = document.querySelector('#macro-entry canvas[width="80"]').parentElement.parentElement;
    const nav = rect('.j-rail [data-chapter="equip"] .j-sym').top;
    return {
      pending: document.body.classList.contains('hero-entry-pending'),
      start: document.body.dataset.heroEntryStart,
      ink: +getComputedStyle(document.querySelector('h1 .hl')).opacity,
      rail: +getComputedStyle(document.querySelector('.j-rail')).opacity,
      flight: window.__macroEntry.elapsedMs(),
      centre: list.top + list.height / 2, height: frame.height,
      gap: nav - copy, contact: frame.top + frame.height * window.__macroEntry.landingY,
      target: copy - parseFloat(getComputedStyle(mover).top),
    };
  });
  // The old 350ms timeout exposed a fallback line break and lifted the
  // icons 202px. Neither the copy nor the flight may start on that frame.
  await page.clock.runFor(450);
  const shell = await read();
  assert.ok(shell.pending);
  assert.deepEqual([shell.ink, shell.rail, shell.flight], [0, 0, 0]);
  assert.equal(shell.centre, 612);
  assert.equal(shell.height, 682);
  await mountLiveRail(page);
  await page.clock.runFor(64);
  const live = await read();
  assert.equal(live.centre, shell.centre);
  assert.deepEqual([live.ink, live.rail, live.flight], [0, 0, 0]);
  releaseFont();
  await page.evaluate(() => document.fonts.ready);
  await page.clock.runFor(16);
  assert.ok((await read()).pending, 'one sample cannot establish stability');
  // Relayout between frames, without dispatching a resize event.
  await page.evaluate(() => {
    window.visualHeight = 682;
    document.querySelector('.hero-cues').style.marginTop = '32px';
  });
  await page.clock.runFor(16);
  assert.ok((await read()).pending, 'a moving cue resets the sample');
  await page.clock.runFor(64);
  const first = await read();
  assert.ok(!first.pending && first.gap > 100);
  assert.equal(first.centre, shell.centre);
  assert.ok(Math.abs(first.contact - first.target) < .5, 'contact uses the final copy and live icon');
  await page.clock.runFor(1800);
  const settled = await read();
  assert.equal(settled.centre, first.centre);
  assert.ok(first.start && settled.start === first.start, 'the timeout never restarts the fade');
});

test('a stalled mobile font cannot hide the landing indefinitely', async t => {
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.route('**/title-regular.woff2', () => {});
  await page.route('**/main.js', route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.clock.runFor(500);
  assert.ok(await page.locator('body.hero-entry-pending').count());
  await page.clock.runFor(1400);
  assert.ok(await page.locator('body.hero-entry-ready').count());
  assert.equal(await page.evaluate(() => document.fonts.status), 'loading');
});

test('desktop sound stays opposite the menu through playback and section changes', async t => {
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  for (const name of ['main.js', 'hero-spores.js']) {
    await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  }
  await page.goto(base);
  await page.evaluate(async () => {
    const { attachSoundscape } = await import('/journey/audio/soundscape.js');
    attachSoundscape(document.querySelector('.sound-toggle'));
    document.body.classList.add('scene-intro-live');
    window.__heroEntryRelease();
  });
  const button = page.locator('.sound-toggle');
  await page.waitForSelector('body.hero-entry-ready');
  const box = await button.boundingBox();
  const menu = await page.locator('.j-rail-menu').boundingBox();
  assert.ok(Math.abs(900 - box.y - box.height - menu.y) < .1);
  assert.equal(box.x, menu.x);
  const stroke = selector => page.locator(selector).first().evaluate(path => getComputedStyle(path).stroke);
  const opacity = selector => page.locator(selector).first().evaluate(path => Number(getComputedStyle(path).opacity));
  const gold = await stroke('.sound-toggle svg path');
  assert.equal(await stroke('.j-rail-menu .j-sym-menu path'), gold);
  assert.ok(await opacity('.sound-toggle svg path') < 0.6, 'muted bars are dimmed');
  const wave = await button.locator('svg').boundingBox();
  const bars = await page.locator('.j-rail-menu svg').boundingBox();
  assert.equal(wave.x + wave.width / 2, bars.x + bars.width / 2);
  assert.ok(Math.abs(900 - wave.y - wave.height / 2 - bars.y - bars.height / 2) < .1);
  assert.deepEqual(await button.evaluate(el => {
    const hint = getComputedStyle(el, '::before');
    return [hint.animationName, hint.opacity];
  }), ['none', '0']);
  await button.click();
  await page.waitForSelector('.sound-toggle.playing');
  assert.equal(await stroke('.sound-toggle svg path'), gold);
  assert.equal(await opacity('.sound-toggle svg path'), 1, 'playing bars are full opacity');
  await page.locator('.j-rail').evaluate(el => { el.dataset.layout = 'chapter'; });
  assert.deepEqual(await button.boundingBox(), box);
  await button.click();
  await page.mouse.move(2, 2);
  assert.equal(await button.getAttribute('aria-pressed'), 'false');
  assert.ok(await opacity('.sound-toggle svg path') < 0.6, 'muted bars dim again');
  assert.deepEqual(await button.boundingBox(), box);
});

test('the opening waveform responds before sound or scene code has loaded', async t => {
  const browser = await chromium.launch({ executablePath,
    args: ['--autoplay-policy=document-user-activation-required'] });
  t.after(() => browser.close());
  for (const cancel of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 393, height: 682 }, isMobile: true, hasTouch: true });
    const logos = [];
    page.on('request', r => { if (r.url().includes('mycelial-mark-')) logos.push(r.url()); });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' }, configurable: true });
      window.starts = 0;
      window.AudioContext = class extends AudioContext {
        constructor(...args) { super(...args); window.starts++; }
      };
    });
    for (const name of ['main.js', 'hero-spores.js']) {
      await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
    }
    await page.route('**/dm-sans-regular.woff2', route => route.abort());
    await page.goto(base);
    await page.waitForSelector('body.hero-entry-ready');
    const sound = page.locator('.sound-toggle');
    assert.ok(await sound.isVisible());
    assert.ok(await sound.isEnabled());
    assert.equal(await sound.getAttribute('aria-pressed'), 'false');
    assert.equal(logos.length, 1);
    const mark = 'assets/brand/mycelial-mark-header.svg';
    const version = createHash('sha256').update(readFileSync(new URL('../' + mark, import.meta.url)))
      .digest('hex').slice(0, 8);
    assert.equal(logos[0], new URL(mark + '?v=' + version, page.url()).href);
    assert.equal(await page.locator('link[rel="preload"][as="image"][href*="mycelial-mark-"]').evaluate(el => el.href), logos[0]);
    assert.equal(await page.locator('.mushroom-flat').evaluate(img => img.currentSrc), logos[0]);
    assert.ok(await page.locator('.mushroom-flat').evaluate(img => img.naturalWidth >= 180));
    assert.ok(await page.evaluate(() => document.fonts.check('16px "Mycelial Wordmark"', 'MYCELIAL')));
    const opening = await page.evaluate(() => ['#site-nav', 'h1 .hl', '.sound-toggle'].map(selector => {
      const animation = document.querySelector(selector).getAnimations().find(a => a.animationName === 'fade-on');
      return [animation.startTime, animation.effect.getTiming()];
    }));
    assert.deepEqual(opening[0], opening[1]);
    assert.deepEqual(opening[0], opening[2]);
    const wave = sound.locator('path').nth(2);
    assert.equal(await wave.evaluate(el => el.getAnimations().length), 0, 'muted bars stay still before module load');
    assert.ok(await wave.evaluate(el => Number(getComputedStyle(el).opacity)) < 0.6, 'muted bars stay dim before module load');
    assert.equal(await page.evaluate(() => window.starts), 0);
    assert.equal(await page.evaluate(() => navigator.audioSession.type), 'auto');
    await sound.tap();
    assert.equal(await sound.getAttribute('aria-busy'), 'true');
    assert.equal(await page.evaluate(() => navigator.audioSession.type), 'playback');
    if (cancel) {
      await sound.tap();
      assert.equal(await page.evaluate(() => navigator.audioSession.type), 'auto');
    }
    await page.evaluate(async () => {
      const { attachSoundscape } = await import('/journey/audio/soundscape.js');
      attachSoundscape(document.querySelector('.sound-toggle'));
    });
    if (!cancel) await page.waitForSelector('.sound-toggle.playing');
    assert.equal(await sound.getAttribute('aria-busy'), null);
    assert.equal(await sound.getAttribute('aria-pressed'), String(!cancel));
    assert.equal(await page.evaluate(() => window.starts), 1);
    assert.equal(await page.evaluate(() => localStorage.getItem('mycelial.sound')), null);
    assert.equal(await page.evaluate(() => navigator.audioSession.type), cancel ? 'auto' : 'playback');
    if (!cancel) {
      await sound.tap();
      assert.equal(await sound.getAttribute('aria-pressed'), 'false');
      assert.equal(await page.evaluate(() => navigator.audioSession.type), 'auto');
    }
    await page.close();
  }
});

test('Intro uses the same navigation colours as Inspire at rest and on hover', async t => {
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1320, height: 780 } });
  for (const name of ['main.js', 'hero-spores.js']) {
    await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  }
  await page.goto(base);
  await page.addStyleTag({ content: '.j-rail * { transition: none !important; }' });
  await page.evaluate(async () => {
    const { createRail } = await import('/journey/rail.js');
    const { restProgress } = await import('/journey/route.js');
    document.querySelector('.j-rail-preboot')?.remove();
    const rail = createRail();
    rail.reveal();
    window.placeRail = id => rail.update(restProgress(id));
    document.body.classList.add('scene-intro-live');
    window.__heroEntryRelease();
  });
  const button = id => page.locator(`.j-rail-list > [data-chapter="${id}"] > .j-rail-item`);
  const colours = id => button(id).evaluate(el => {
    const icon = getComputedStyle(el.querySelector('.j-sym'));
    const name = getComputedStyle(el.querySelector('.j-rail-name'));
    return [icon.color, name.color, name.opacity];
  });
  const sample = async (chapter, peer) => {
    await page.mouse.move(2, 2);
    await page.evaluate(id => window.placeRail(id), chapter);
    const active = await colours(chapter);
    const resting = await colours(peer);
    await button(peer).hover();
    const hovered = await colours(peer);
    await button(chapter).hover();
    return { selectedIcon: active[0], resting, hovered, selectedHover: await colours(chapter) };
  };
  const intro = await sample('mission', 'inspire');
  assert.notDeepEqual(intro.hovered, intro.resting);
  assert.deepEqual(intro, await sample('inspire', 'equip'));
});

test('the slow and failed loading messages keep Reload legible and usable', async t => {
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();
  for (const name of ['main.js', 'hero-spores.js']) {
    await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  }
  await page.goto(base);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 700 });
    for (const slow of [true, false]) {
      await page.evaluate(flag => window.__runtimeLoadFailed(flag), slow);
      const reload = page.locator('#runtime-load-failure button');
      assert.deepEqual(await reload.evaluate(el => {
        const s = getComputedStyle(el);
        return [s.color, s.backgroundColor, getComputedStyle(el.parentElement).backgroundColor];
      }), ['rgb(242, 235, 221)', 'rgba(0, 0, 0, 0)', 'rgb(28, 22, 11)']);
      assert.equal(await reload.evaluate(el => getComputedStyle(el).color ===
        getComputedStyle(el.parentElement.querySelector('a')).color), true);
      await page.locator('.sound-toggle').click({ trial: true });
      await reload.click({ trial: true });
    }
    await Promise.all([page.waitForEvent('load'), page.locator('#runtime-load-failure button').click()]);
  }
});

test('Intro lighting travels with the camera and keeps its value on reversal', async t => {
  const browser = await chromium.launch({ executablePath, args: ['--enable-unsafe-swiftshader'] });
  t.after(() => browser.close());
  for (const [width, height] of [[1280, 790], [393, 682]]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: width < 600 });
    await page.goto(new URL('?nointro=1&nowarm=1&pr=0.32', base).href, { waitUntil: 'commit' });
    await page.waitForFunction(() => !!window.journey, null, { timeout: 80000 });
    // Keep the real camera, navigation and DOM running without a GPU draw
    // for every sample. Measure the fade against motion, not wall time.
    const result = await page.evaluate(async () => {
      const { journey, sceneApi } = window;
      sceneApi.setRenderEnabled(false);
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      const go = id => document.querySelector(`.j-rail-list [data-chapter="${id}"] .j-rail-item`).click();
      const opacity = s => Number(getComputedStyle(document.querySelector(s)).opacity);
      const light = () => opacity('.spill');
      async function sample(id) {
        const points = [];
        go(id);
        do {
          await frame();
          points.push([sceneApi.camera.position.z, light(), opacity('.scrim')]);
        } while (journey.transitionSeconds);
        const middle = (points[0][0] + points.at(-1)[0]) / 2;
        const closest = points.reduce((a, b) => Math.abs(a[0] - middle) < Math.abs(b[0] - middle) ? a : b);
        return { midpoint: closest[1], end: points.at(-1)[1], matched: points.every(([, a, b]) => a === b) };
      }
      const outward = await sample('inspire');
      const home = await sample('mission');
      go('inspire');
      while (light() > .55 && journey.transitionSeconds) await frame();
      const before = light();
      go('mission');
      const after = light();
      while (journey.transitionSeconds) await frame();
      return { outward, home, before, after, end: light() };
    });
    for (const flight of [result.outward, result.home]) {
      assert.ok(flight.matched && flight.midpoint > .15 && flight.midpoint < .85, JSON.stringify(result));
    }
    assert.equal(result.outward.end, 0);
    assert.equal(result.home.end, 1);
    assert.ok(result.before > .35 && result.before <= .55);
    assert.equal(result.after, result.before, 'changing direction preserves the painted light');
    assert.equal(result.end, 1);
    await page.close();
  }
});

test('pre-module pagehide with hidden=false defers playback session reclaim until pageshow', async t => {
  const browser = await chromium.launch({ executablePath,
    args: ['--autoplay-policy=document-user-activation-required'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 393, height: 682 }, isMobile: true, hasTouch: true });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' }, configurable: true });
    window.contexts = [];
    window.AudioContext = class extends AudioContext {
      constructor(...args) { super(...args); window.contexts.push(this); }
    };
  });
  for (const name of ['main.js', 'hero-spores.js']) {
    await page.route('**/' + name, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  }
  await page.goto(base);
  await page.waitForSelector('body.hero-entry-ready');
  const sound = page.locator('.sound-toggle');
  await sound.tap();
  assert.equal(await page.evaluate(() => navigator.audioSession.type), 'playback');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { get: () => false, configurable: true });
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
  });
  assert.equal(await page.evaluate(() => navigator.audioSession.type), 'auto');
  await page.evaluate(async () => {
    const { attachSoundscape } = await import('/journey/audio/soundscape.js');
    attachSoundscape(document.querySelector('.sound-toggle'));
  });
  await page.waitForTimeout(120);
  assert.equal(await page.evaluate(() => navigator.audioSession.type), 'auto',
    'must not reclaim playback before pageshow while hiddenByLifecycle is true');
  assert.equal(await sound.getAttribute('aria-pressed'), 'false');
  assert.equal(await sound.evaluate(el => el.classList.contains('playing')), false);
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await page.waitForSelector('.sound-toggle.playing');
  assert.equal(await page.evaluate(() => navigator.audioSession.type), 'playback');
  assert.equal(await sound.getAttribute('aria-pressed'), 'true');
});
