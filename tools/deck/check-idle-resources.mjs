// Run against serve.py with normal motion. Exercise release and re-entry in one document.
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright-core';

const base = process.argv[2] || 'http://127.0.0.1:8137/mycelial/index.html';
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium && process.env.CHROMIUM_PATH
    ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
    });
    const errors = [], media = new Set();
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', request => {
      const match = new URL(request.url()).pathname.match(/lantern-valley\/(guide|final)(-vp9)?\.(mp4|webm)$/);
      if (match) media.add(match[1]);
    });
    const visit = async n => {
      await page.goto(base + '#' + n);
      await page.waitForFunction(n => window.deckNav?.to === n - 1 && window.deckNav.terminal, n);
    };
    await visit(11);
    await page.waitForTimeout(1500);
    assert.equal(media.size, 0, 'deep links should not fetch the demo');
    await visit(5);
    await page.waitForFunction(() => document.querySelectorAll('.as-media video[src]').length === 2);
    const surfaces = { 2: '.ff-canvas', 4: '.ac-canvas', 7: '.pa-canvas', 8: '.fl-canvas' };
    for (const n of [2, 3, 4, 7, 8, 11, 8, 7, 4, 2, 11]) {
      await visit(n);
      // Allow the outgoing slide its fade before checking for retired surfaces.
      await page.waitForTimeout(900);
      const live = await page.evaluate(() => [...document.querySelectorAll('canvas')]
        .filter(c => c.width * c.height > 300 * 150)
        .map(c => '.' + c.classList[0]));
      if (n === 11) {
        for (const selector of [...Object.values(surfaces), '.gp-flight', '.sf-dust']) {
          assert.ok(!live.includes(selector), selector + ' should have released its buffer');
        }
      }
      if (n === 2) {
        // Workflow's flight hands over to an interactive SVG at rest.
        // The animation canvas must have released its large backing store.
        await page.waitForFunction(() => {
          const box = document.querySelector('.workflow-box.wf-ready');
          const svg = box?.querySelector('.workflow svg');
          const canvas = document.querySelector('.ff-canvas');
          return svg && !box.inert && svg.checkVisibility({ opacityProperty: true, visibilityProperty: true })
            && svg.getBoundingClientRect().width > 0 && canvas?.width === 1 && canvas.height === 1;
        }, null, { polling: 200, timeout: 4000 });
      } else if (surfaces[n]) {
        await page.waitForFunction(selector => {
          const canvas = document.querySelector(selector);
          if (!canvas || canvas.width <= 300) return false;
          const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
          for (let i = 3; i < data.length; i += 4 * 17) if (data[i]) return true;
          return false;
        }, surfaces[n], { polling: 200, timeout: 4000 });
      }
      if (n === 2) {
        const hidden = await page.evaluate(() => document.getAnimations()
          .filter(a => a.playState === 'running' && ['as-spin', 'fw-drift'].includes(a.animationName))
          .map(a => a.animationName));
        assert.deepEqual(hidden, []);
      }
    }
    await visit(6);
    await page.waitForTimeout(900);
    await page.evaluate(() => document.getElementById('nextBtn').click());
    await page.waitForSelector('.slide.on.pa-arrive', { state: 'attached', timeout: 8000 });
    const paints = await page.evaluate(async () => {
      const ctx = document.querySelector('.pa-canvas').getContext('2d');
      const clear = ctx.clearRect;
      const key = name => window.dispatchEvent(new KeyboardEvent('keydown', { key: name }));
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      let n = 0;
      ctx.clearRect = function (...args) { n++; return clear.apply(this, args); };
      try {
        key('o');
        if (!document.querySelector('#overview.on')) throw Error('overview did not open');
        await frame(); await frame();
        const paused = n;
        key('Escape');
        await frame(); await frame(); await frame();
        return { paused, resumed: n > paused };
      } finally { ctx.clearRect = clear; }
    });
    assert.deepEqual(paints, { paused: 0, resumed: true }, 'a paused stack flight must resume before its deadline');
    await page.waitForFunction(() => window.deckNav.terminal);
    await visit(3);
    const handoff = await page.evaluate(async () => {
      const key = name => window.dispatchEvent(new KeyboardEvent('keydown', { key: name }));
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      document.getElementById('nextBtn').click();
      await Promise.resolve(); // the icon layer mounts at the end of dispatch
      const effects = document.getAnimations().filter(a =>
        !a.animationName && !a.transitionProperty && a.effect.target?.closest('.gp-run, .ac-seed'));
      key('o');
      await frame(); await frame();
      const positions = effects.map(a => a.currentTime);
      await frame(); await frame();
      const parked = effects.filter((a, i) => a.playState === 'paused' && a.currentTime === positions[i]).length;
      key('Escape');
      const resumed = effects.filter(a => a.playState === 'running').length;
      return [effects.length, parked, resumed];
    });
    assert.deepEqual(handoff, [24, 24, 24], 'the twenty chart icons and four parts of the ring freeze with the scene');
    await page.waitForFunction(() => window.deckNav.terminal);
    for (const n of [3, 4]) {
      await visit(n);
      const start = await page.evaluate(n => {
        document.querySelector(n === 3 ? '#nextBtn' : '#prevBtn').click();
        return Promise.resolve().then(() => {
          const flying = Boolean(document.querySelector('.gp-run'));
          document.getElementById('motion').click();
          return flying;
        });
      }, n);
      assert.equal(start, true, 'the switch must interrupt a live chart flight');
      await page.waitForFunction(() => window.deckNav.terminal);
      const clean = () => page.evaluate(() => !document.querySelector('.gp-run, .ac-seed, [data-deck-failed]')
        && document.querySelector('.gp-empty i').style.visibility === '');
      assert.ok(await clean(), 'motion off must release the flying layer and restore the ring');
      await page.evaluate(() => document.getElementById('motion').click());
      assert.ok(await clean(), 'motion on must not restart a retired flight');
    }
    // Interrupt before the first frame. Neither the normal handoff callback
    // nor the outgoing fade timer may have run before the second turn.
    for (const n of [4, 7, 8]) {
      await visit(n);
      await page.waitForTimeout(900);
      const interrupted = await page.evaluate(selector => {
        const next = document.getElementById('nextBtn');
        const canvas = document.querySelector(selector);
        const pixels = canvas.width * canvas.height;
        next.click();
        const step = !window.deckNav.direct && window.deckNav.to;
        next.click();
        return { pixels, step, target: window.deckNav.to };
      }, surfaces[n]);
      assert.ok(interrupted.pixels > 300 * 150 && interrupted.step === n && interrupted.target === n + 1);
      await page.waitForFunction(() => window.deckNav.terminal);
      const surface = () => page.locator(surfaces[n]).evaluate(c => c.width * c.height);
      assert.equal(await surface(), 1, 'a superseded visit must release the outgoing bitmap on ' + n);
      if (n === 8) {
        await visit(9);
        await page.waitForTimeout(900);
        await page.evaluate(() => document.getElementById('prevBtn').click());
        await page.waitForFunction(() => window.deckNav.to === 7 && window.deckNav.terminal);
        assert.equal(await surface(), interrupted.pixels, 'returning must restore the full crowd surface');
      }
    }
    // Toggling the overview must not rebuild any already settled still,
    // including the inactive crowd canvas behind unrelated slides.
    await page.evaluate(() => { if (!window.deckStill()) document.getElementById('motion').click(); });
    for (const n of [4, 6, 7, 8, 9, 10, 11]) {
      await visit(n);
      const paints = await page.evaluate(() => {
        const ov = document.getElementById('overview'), p = CanvasRenderingContext2D.prototype;
        const before = p.clearRect, cleared = [];
        p.clearRect = function (...args) {
          cleared.push(this.canvas.className);
          return before.apply(this, args);
        };
        try {
          for (const open of [true, false]) {
            ov.classList.toggle('on', open);
            dispatchEvent(new Event('deck-overview'));
          }
        } finally { p.clearRect = before; }
        return { cleared, still: window.deckStill(), settled: window.deckNav.terminal };
      });
      assert.deepEqual(paints, { cleared: [], still: true, settled: true }, 'static overview on ' + n);
    }
    assert.deepEqual(errors, []);
    assert.deepEqual([...media].sort(), ['final', 'guide']);
    console.log(engine.name(), 'media loading, canvas re-entry and idle checks passed');
  } finally {
    await browser.close();
  }
}
