// Run against serve.py. Touch emulation in Chromium and WebKit, including rotation.
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';

const base = process.argv[2] || 'http://127.0.0.1:8137/mycelial/index.html';
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium && process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const errors = [];
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
      deviceScaleFactor: 2, reducedMotion: 'reduce',
    });
    page.on('pageerror', e => errors.push(e.message));
    const visit = async n => {
      await page.goto(base + '#' + n);
      await page.waitForFunction(n => window.deckNav?.to === n - 1 &&
        document.querySelectorAll('.slide')[n - 1]?.matches('.on[data-settled]'), n);
      await page.evaluate(() => document.fonts.ready);
    };

    await visit(5);
    const menu = page.locator('.progress-menu');
    for (const [width, height] of [[390, 844], [844, 390], [667, 375], [568, 320], [320, 568]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(() => ['.as-stage', '.as-chat', '.as-edit', '.as-player'].every(selector => {
        const r = document.querySelector(selector).getBoundingClientRect();
        return r.width > 100 && r.height > 40 && r.left >= 0 && r.right <= innerWidth + 1;
      }));
      const bounds = await menu.boundingBox();
      assert.ok(bounds && bounds.width >= 44 && bounds.height >= 44, 'slide list trigger fits a finger');
      assert.ok(await menu.evaluate(button => {
        const r = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(r.right - 2, r.top + r.height / 2));
      }), 'the previous arrow does not steal taps on the progress line');
      assert.equal(await page.locator('.progress-stop:visible').count(), 0);
    }

    const marker = page.locator('.as-note-editor:visible').first();
    const markerColor = () => marker.locator('span').evaluate(el => getComputedStyle(el).backgroundColor);
    const idleColor = await markerColor();
    await marker.tap();
    assert.equal(await marker.getAttribute('aria-expanded'), 'true');
    await marker.tap();
    assert.equal(await marker.getAttribute('aria-expanded'), 'false');
    assert.equal(await markerColor(), idleColor, 'a closed marker loses its highlight after a tap');
    await marker.tap();
    assert.ok(await page.locator('.as-note-card').isVisible());
    await menu.tap();
    const rows = page.locator('#list button');
    assert.equal(await rows.count(), 11);
    assert.equal(await menu.getAttribute('aria-expanded'), 'true');
    assert.equal(await rows.nth(4).getAttribute('aria-current'), 'step');
    assert.equal(await rows.nth(4).locator('.overview-short').innerText(), 'Meet Astrid');
    assert.ok(await rows.evaluateAll(items => items.every(item => item.getBoundingClientRect().height >= 44)));
    await page.locator('#overview-close').tap();
    assert.equal(await menu.getAttribute('aria-expanded'), 'false');
    assert.ok(await menu.evaluate(button => button === document.activeElement));
    await menu.tap();
    await rows.nth(2).tap();
    await page.waitForFunction(() => window.deckNav.to === 2 && document.querySelector('.gap-host.on[data-settled]'));
    assert.equal(await menu.getAttribute('aria-expanded'), 'false');
    const tools = await page.locator('.gp-dot').evaluateAll(nodes => nodes.map(node => {
      const icon = node.querySelector('i').getBoundingClientRect();
      const tip = node.querySelector('span').getBoundingClientRect();
      return { x: icon.x + icon.width / 2, y: icon.y + icon.height / 2,
        d: icon.width, fits: tip.left >= 0 && tip.right <= innerWidth };
    }));
    assert.ok(tools.length > 10);
    for (const [index, a] of tools.entries()) {
      assert.ok(a.d > 0 && a.fits, JSON.stringify(a));
      for (const b of tools.slice(index + 1)) {
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= (a.d + b.d) / 2, 'overlapping tool discs');
      }
    }

    // A touch browser can keep :hover even after .is-open has been removed.
    const tool = page.locator('.gp-dot i').first();
    await tool.tap();
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.gp-dot span')).opacity === '1');
    await tool.tap();
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.gp-dot span')).opacity === '0');
    await tool.tap();
    assert.equal(await page.locator('.gp-dot.is-open').count(), 1);
    await page.locator('#nextBtn').tap();
    await page.waitForFunction(() => window.deckNav.to === 3 && window.deckNav.terminal);
    await page.locator('#prevBtn').press('Space');
    await page.waitForFunction(() => window.deckNav.to === 2 && window.deckNav.terminal);

    await visit(6);
    const flags = page.locator('.slide.on .st-flag');
    assert.equal(await flags.count(), 5);
    for (const i of [1, 2, 3, 4, 0]) {
      await flags.nth(i).tap();
      await page.waitForFunction(i => {
        const flag = document.querySelectorAll('.slide.on .st-flag')[i];
        const card = document.querySelector('.slide.on .st-card.is-open');
        return flag.getAttribute('aria-expanded') === 'true' && card &&
          card.getBoundingClientRect().bottom <= document.querySelector('.chrome').getBoundingClientRect().top;
      }, i);
    }

    await page.setViewportSize({ width: 568, height: 320 });
    await page.waitForFunction(() => {
      const flags = [...document.querySelectorAll('.slide.on .st-flag')].map(el => el.getBoundingClientRect());
      return flags.every((r, i) => r.right <= innerWidth && (!i || r.top >= flags[i - 1].bottom))
        && document.querySelector('.slide.on h1').getBoundingClientRect().bottom
          <= document.querySelector('.chrome').getBoundingClientRect().top;
    });
    await page.setViewportSize({ width: 320, height: 568 });

    // Count synchronous reads on the measuring span, independent of CPU speed.
    await page.evaluate(() => {
      const measure = document.querySelector('.fl-measure');
      const read = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth').get;
      window.widthReads = 0;
      Object.defineProperty(measure, 'offsetWidth', { get() { window.widthReads++; return read.call(this); } });
    });
    await visit(8);
    await page.waitForFunction(() => [...document.querySelectorAll('.fl-ax:not(.fl-core, .fl-measure)')]
      .some(el => parseFloat(getComputedStyle(el).opacity) > .5));
    assert.equal(await page.evaluate(() => window.widthReads), 0, 'per-launch DOM measurements');

    for (const [width, height] of [[320, 568], [390, 664], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await visit(9);
      await page.waitForFunction(() => {
        const labels = [...document.querySelectorAll('.fw-scope, .fw-role')];
        return labels.length === 7 && labels.every(el => parseFloat(getComputedStyle(el).opacity) > .5);
      });
      const overlaps = await page.evaluate(() => {
        const labels = [...document.querySelectorAll('.fw-scope, .fw-role')];
        const hits = [];
        for (const scope of labels.filter(el => el.matches('.fw-scope'))) {
          const a = scope.getBoundingClientRect();
          for (const other of labels) {
            const b = other.getBoundingClientRect();
            if (scope !== other && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
              hits.push([scope.textContent, other.textContent]);
          }
        }
        return hits;
      });
      assert.deepEqual(overlaps, [], 'community labels at ' + width + '×' + height);
      await visit(10);
      await page.waitForFunction(() => {
        const cards = [...document.querySelectorAll('.fw-card .fw-cbody span')];
        return cards.length === 6 && cards.every(el => el.clientHeight > 0 &&
          el.scrollHeight <= el.clientHeight + 1 && parseFloat(getComputedStyle(el).fontSize) >= 13);
      });
    }
    // At landscape heights the photo supplies the first grid track's
    // intrinsic size. A later decode must not change the stored card height.
    await page.setViewportSize({ width: 844, height: 390 });
    await visit(10);
    const photos = await page.evaluate(async () => {
      const results = [];
      for (const img of document.querySelectorAll('.fw-full.is-wide :is(.fw-ad, .fw-rp) img')) {
        await img.decode();
        const card = img.closest('.fw-full');
        const pending = card.cloneNode(true);
        pending.querySelector('img').removeAttribute('src');
        card.parentNode.appendChild(pending);
        results.push([pending.offsetHeight, card.offsetHeight]);
        pending.remove();
      }
      return results;
    });
    assert.equal(photos.length, 2);
    for (const [pending, decoded] of photos) {
      assert.ok(decoded > 0);
      assert.equal(pending, decoded, 'a late photo changed the expanded card height');
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await visit(11);
    // The dot lives outside the slide tree and has its own 250 ms fade.
    const waitForDot = opacity => page.waitForFunction(expected =>
      getComputedStyle(document.querySelector('.dt-dot i')).opacity === expected, opacity);
    await waitForDot('0');
    for (const question of await page.locator('.fw-ask-q').all()) {
      await question.tap();
      const bounds = await page.locator('.fw-ask.is-open .fw-ask-card').boundingBox();
      assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390 && bounds.y >= 0);
      assert.equal(await page.locator('.fw-cards').evaluate(el => getComputedStyle(el).zIndex), '-1',
        'the halo stays behind an open question');
    }
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(() => window.deckNav?.to === 9 && window.deckNav.terminal);
    assert.equal(await page.locator('.fw-cards.behind-ask, .fw-ask.is-open').count(), 0);
    await waitForDot('1');
    assert.deepEqual(errors, []);
    console.log(engine.name(), 'mobile layout checks passed');
  } finally {
    await browser.close();
  }
}
