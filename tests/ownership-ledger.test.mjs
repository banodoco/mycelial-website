import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { GRANTS, OWNERSHIP } from '../ownership/data.js';
import { REASONS } from '../ownership/reasons.js';
import { BLURBS } from '../ownership/blurbs.js';
import { prepareNearby } from '../ownership/ledger.js';
import { PERSON } from '../content/contributors.js';

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  ['/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);

test('the public description index matches every owner in the canonical registry', () => {
  assert.deepEqual(BLURBS, Object.fromEntries(Object.entries(PERSON).map(([key, person]) => [key, REASONS[key]?.sentence || person.blurb || null])));
});

test('ledger preparation parks on busy or hidden views and resumes at the next uncached row', t => {
  t.mock.method(performance, 'now', () => 0);
  const queue = new Map(), rows = [];
  let notify, disconnected = false, id = 0;
  const globals = {
    IntersectionObserver: class {
      constructor(fn) { notify = (...states) => fn(states.map(isIntersecting => ({ isIntersecting }))); }
      observe() {}
      disconnect() { disconnected = true; }
    },
    requestIdleCallback(fn) { queue.set(id, fn); return id++; },
    cancelIdleCallback(handle) { queue.delete(handle); },
  };
  for (const [name, value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => {
      if (old) Object.defineProperty(globalThis, name, old);
      else delete globalThis[name];
    });
  }
  const host = { closest() { return this.hidden; } };
  const button = { ...host, isConnected: true, ownerDocument: {}, getRootNode: () => ({ host }) };
  prepareNearby(button, 2, i => rows.push(i));
  function run(available) {
    assert.equal(queue.size, 1);
    const [[handle, fn]] = queue;
    queue.delete(handle);
    fn({ timeRemaining: () => available-- > 0 ? 8 : 1 });
  }
  notify(true, false);
  assert.equal(queue.size, 0);
  notify(true);
  notify(false);
  assert.equal(queue.size, 0, 'leaving cancels a queued idle callback');
  notify(true);
  run(0);
  run(0);
  assert.equal(queue.size, 0, 'a busy CPU does not poll forever');
  for (const view of [button, host, button.ownerDocument]) {
    notify(false, true);
    view.hidden = true;
    run(1);
    assert.equal(queue.size, 0);
    assert.deepEqual(rows, []);
    view.hidden = false;
  }
  notify(false, true);
  run(1);
  assert.deepEqual(rows, [0]);
  notify(false);
  notify(true);
  run(1);
  assert.deepEqual(rows, [0, 1]);
  assert.ok(disconnected);
  assert.equal(queue.size, 0);
});

test('lazy ledger preserves keyboard navigation, descriptions, row identity, sorting and both searches', async t => {
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const base = 'http://localhost/';
  for (const shadow of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 900, height: 640 }, reducedMotion: 'reduce' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.context().route('**/*', route => {
      const url = route.request().url();
      if (url === base) return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' });
      const path = new URL(url).pathname.slice(1);
      if (url.startsWith(base) && /^(ownership\/[a-z.-]+|mycelial\.css|journey\/(ui\/|symbols\/)?[a-z.-]+\.js)$/.test(path) && path !== 'ownership/reasons.js') {
        return route.fulfill({ path });
      }
      return route.abort();
    });
    if (shadow) {
      await page.goto(base);
      const interruption = await page.evaluate(async () => {
        // Exercise the compatibility path in the in-journey reader.
        Element.prototype.moveBefore = undefined;
        window.requestIdleCallback = undefined;
        const html = await fetch('/ownership/index.html').then(r => r.text());
        const stylesheet = await fetch('/ownership/ownership.css').then(r => r.text());
        const { attachOwnership } = await import('/journey/ui/ownership-reader.js');
        const { createOwner } = await import('/journey/ui/owner.js');
        await import('/ownership/ledger.js');
        const host = document.body.appendChild(document.createElement('div'));
        host.dataset.chapter = 'owned';
        const link = host.appendChild(document.createElement('a'));
        link.href = '/ownership/index.html';
        const owner = createOwner('reader');
        const schedule = owner.timer;
        let expire;
        owner.timer = (fn, ms) => { if (ms === 15000) expire = fn; return schedule(fn, ms); };
        const sync = attachOwnership({ host, link, owner, rail: {} });
        const root = host.querySelector('.j-ownership-article').shadowRoot;
        const back = host.querySelector('.j-ownership-back');
        const requests = [];
        const originalFetch = window.fetch;
        const styles = [];
        window.fetch = (url, { signal }) => new Promise(resolve => {
          (url.endsWith('ownership.css') ? styles : requests).push({ signal, resolve });
        });
        const open = async () => {
          link.click();
          styles.at(-1).resolve({ ok: true, text: () => stylesheet });
        };
        const sheets = () => root.querySelectorAll('style').length + (root.adoptedStyleSheets?.length || 0);
        const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));
        const fallback = () => host.querySelector('.j-ownership-status a')?.href === link.href;
        // Lose the first response and stylesheet. Even a late completion
        // from that attempt must not publish over a retry.
        link.dispatchEvent(new Event('pointerenter'));
        link.click();
        const stale = styles[0];
        expire();
        await nextTask();
        const timedOut = fallback() && requests[0].signal.aborted && stale.signal.aborted && !sheets();
        back.click();
        // A reopen during the original fetch shares it and can still fail.
        await open();
        stale.resolve({ ok: true, text: () => ':host { display: none }' });
        requests[0].resolve({ ok: true, text: () => html });
        await nextTask();
        const staleMain = !!root.querySelector('main');
        back.click();
        link.click();
        requests[1].resolve({ ok: false });
        await nextTask();
        const failed = fallback();
        back.click();
        // A retry can finish after a chapter turn. Build nothing until
        // reopening, then use that response once for the real ledger below.
        await open();
        sync('purpose');
        requests[2].resolve({ ok: true, text: () => html });
        await nextTask();
        const hiddenMain = !!root.querySelector('main');
        link.click();
        await nextTask();
        window.fetch = originalFetch;
        return { timedOut, staleMain, failed, hiddenMain, requests: requests.length,
          mounted: root.querySelectorAll('main').length, styles: sheets() };
      });
      assert.deepEqual(interruption, { timedOut: true, staleMain: false, failed: true, hiddenMain: false,
        requests: 3, mounted: 1, styles: 1 });
    } else {
      // The background must not gate a single grant or tab interaction.
      await page.route('**/ownership/mycelium-painter.js', route => route.abort());
      await page.goto(base + 'ownership/index.html');
    }

    const grants = page.locator('.grants-table tbody tr');
    const owners = page.locator('.ownership-table tbody tr');
    const list = page.locator('#contributors-list li');
    assert.equal(await grants.count(), 3);
    assert.equal(await owners.count(), 0);
    assert.equal(await list.count(), 0);
    await page.locator('#grants-more').click();
    assert.equal(await grants.count(), GRANTS.length);
    await page.locator('#grants-more').click();
    assert.equal(await page.locator('.grants-table tbody tr:visible').count(), 3);
    await page.locator('#tab-grants').press('ArrowRight');
    assert.equal(await page.locator('#tab-ownership').getAttribute('aria-selected'), 'true');
    assert.equal(await owners.count(), 25);
    const first = await owners.first().elementHandle();
    const username = await first.evaluate(row => row.cells[0].textContent);
    await page.locator('#ownership-more').click();
    assert.equal(await owners.count(), OWNERSHIP.length);
    const sort = page.locator('.sort-btn[data-key="username"]');
    await sort.click();
    assert.equal(await sort.evaluate(btn => btn.closest('th').ariaSort), 'ascending');
    assert.deepEqual(await owners.evaluateAll(rows => rows.map(row => row.cells[0].textContent)),
      await page.evaluate(names => names.sort((a, b) => a.localeCompare(b)), OWNERSHIP.map(o => o.username)));
    const search = page.locator('#ownership-filter');
    await search.fill('no-such-user-9982');
    assert.equal(await owners.count(), 0);
    assert.equal(await first.evaluate(el => el.isConnected), false);
    await search.fill(username.toUpperCase());
    assert.equal(await first.evaluate(el => el.isConnected), true, 'the original row is reattached');
    await search.fill('');
    const person = page.locator('.ownership-table td.has-reason').first();
    const tip = () => person.evaluate(td => getComputedStyle(td, '::after').opacity);
    assert.equal(await tip(), '0');
    await person.hover();
    assert.equal(await tip(), '1');
    await page.mouse.move(0, 0);
    await page.keyboard.press('Tab');
    await person.focus();
    assert.equal(await tip(), '1');
    assert.ok((await person.getAttribute('aria-label')).includes(await person.getAttribute('data-reason')));
    await page.locator('#tab-ownership').press('End');
    assert.equal(await list.count(), OWNERSHIP.length);
    const description = await page.locator('.contributor-why').first().textContent();
    await page.locator('#contributors-filter').fill(description);
    assert.ok(await list.count() >= 1);
    assert.ok(await list.count() < OWNERSHIP.length);
    await page.locator('#contributors-filter').fill('');
    assert.equal(await list.count(), OWNERSHIP.length);
    await page.locator('#tab-contributors').press('Home');
    assert.equal(await page.locator('#tab-grants').getAttribute('aria-selected'), 'true');
    assert.deepEqual(errors, []);
    await page.close();
  }
});
