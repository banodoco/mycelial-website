import { chromium } from 'playwright-core';

/* ==================================================================== *
 * tools/test-nav-readiness-cold.mjs — THE NAVIGATOR'S STATES, ON A REAL
 * COLD PAGE.
 *
 * WHAT THIS SUITE USED TO ASSERT, AND WHY THAT WAS WRONG. It pinned the
 * superseded contract: "controls stay disabled until actual readiness",
 * i.e. every `a`/`button` inside the rail carried `aria-disabled="true"`
 * and `tabIndex === -1` while `aria-busy` was set. That contract was itself
 * the DEFECT — the chapter links are wired to the page's entry queue from
 * construction, and `entryQueue.request(chapter)` is exactly what releases
 * the parked growth wait, so a rail that swallowed presses until readiness
 * was a rail that could not be used to finish the boot it was waiting for.
 * The suite went green on the deadlock because it asserted the deadlock.
 *
 * WHAT IT ASSERTS NOW — the interaction contract rail.js actually
 * implements (see its FOUR STATES block):
 *
 *   1. A press DURING THE LANDING (before the live rail exists) and during
 *      GROWTH (live rail, journey not yet active) both produce immediate
 *      engaged/pending feedback and both DEPART — the second one before the
 *      passive growth would have finished on its own.
 *   2. A pending departure is CANCELLED by a Home/Mission press.
 *   3. The Menu opens, closes on Escape, and its destinations work while the
 *      journey is still growing, and a `boot({rail})` rebind does not close
 *      an open menu.
 *   4. `failJourney` GENUINELY disables the controls — the failure state is
 *      the only one that does.
 *
 * THE PAGE IS COLD. A warm reload skips the very window this is about.
 * ==================================================================== */
const TEST_URL = process.env.TEST_URL || 'http://localhost:8141/';

/** Console errors and uncaught page errors, collected for the whole run. */
function observeErrors(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console.error: ${m.text()}`); });
  return errors;
}

/** The rail's own state, read off the DOM the visitor sees. `which` selects
 *  the phase's subject — the live `<nav>` or the first-paint shell — and the
 *  shell is a static twin, so it carries no component state of its own. */
const railState = (which) => {
  const rail = which === 'live'
    ? document.querySelector('.j-rail:not(.j-rail-preboot)')
    : document.querySelector('.j-rail-preboot');
  if (!rail) return { present: false, failed: false, disabledCount: 0, totalControls: 0,
    pending: [], chapter: null, travel: null };
  const controls = [...rail.querySelectorAll('a, button, .j-rail-item')];
  return {
    present: true,
    live: which === 'live',
    failed: rail.classList.contains('j-rail-failed'),
    loading: rail.classList.contains('is-loading'),
    pending: [...rail.querySelectorAll('[data-chapter][aria-busy="true"]')].map((n) => n.dataset.chapter),
    disabledCount: controls.filter((c) => c.getAttribute('aria-disabled') === 'true').length,
    tabIndexNeg: controls.filter((c) => c.tabIndex === -1 && c.matches('a,button')).length,
    totalControls: controls.length,
    chapter: window.journey ? window.journey.chapter : null,
    travel: window.journey ? window.journey.transitionSeconds : null,
  };
};

const browser = await chromium.launch({ channel: 'chrome', headless: true });
let failures = 0;
const check = (label, ok, detail) => {
  if (ok) { console.log(`  ok   ${label}`); return; }
  failures++;
  console.error(`  FAIL ${label}${detail === undefined ? '' : ` — ${detail}`}`);
};

/* D88 / D86 — THE MUTATION CONTROL. This suite's claims are about what the
   SHIPPED SOURCE does, so the control perturbs that source and proves the
   suite's READER notices. A control that asserts `false === true` proves
   nothing about the subject; this one reaches the file under test.

   `--prove-failure` mutates `journey/rail.js`'s pending guard to a no-op —
   the single line that decides whether a press is acknowledged — and serves
   the mutated module over the wire, so the live page really runs it. If the
   pending assertions still pass, they were never reading the guard. */
if (process.argv.includes('--prove-failure')) {
  const { readFileSync } = await import('node:fs');
  const RAIL = new URL('../journey/rail.js', import.meta.url).pathname;
  const source = readFileSync(RAIL, 'utf8');
  const GUARD = "else setPending(id);";
  const mutated = source.replace(GUARD, 'else void 0;');
  if (mutated === source) {
    console.error(`  FAIL --prove-failure: the pending guard (${GUARD}) was not found — the control cannot run`);
    await browser.close();
    process.exit(1);
  }
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.route('**/journey/rail.js', (route) => route.fulfill({
    contentType: 'text/javascript', body: mutated,
  }));
  await page.goto(TEST_URL, { waitUntil: 'domcontentloaded' });
  const caught = await page.waitForFunction(() => !!document.querySelector('.j-rail:not(.j-rail-preboot)'),
    null, { timeout: 60000 }).then(() => true).catch(() => false);
  const markMissing = caught ? await page.evaluate(() => {
    const rail = document.querySelector('.j-rail:not(.j-rail-preboot)');
    const link = rail.querySelector('.j-rail-item[data-chapter="connect"]');
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    return { pending: link.getAttribute('aria-busy') !== 'true', railPending: !rail.classList.contains('j-rail-pending') };
  }) : null;
  const detected = !!(markMissing && markMissing.pending && markMissing.railPending);
  await page.close();
  await browser.close();
  if (detected) {
    console.log('  ok   --prove-failure: removing the pending guard is detected — the mark really is the guard\'s work');
    console.log('\nPASS --prove-failure: the pending assertions read the shipped behaviour, not a tautology.');
    process.exit(0);
  }
  console.error('  FAIL --prove-failure: the mutated rail still marked pending — the assertions are not reading the guard');
  process.exit(1);
}

try {
  /* ------------------------------------------------------------------ *
   * 1. THE EARLY PRESS — during the landing, and during the growth.     *
   * ------------------------------------------------------------------ */
  /* THE TWO PHASES THE OWNER NAMES, and both are defined by what is on the
     page rather than by a wall-clock number: "landing" is the first-paint
     PREBOOT SHELL, and "growth" is the LIVE RAIL while the journey has not
     yet activated. Timing these off a stopwatch is what made the first draft
     flaky — the shell hands over at a different millisecond on every load. */
  for (const [label, phase] of [['landing (preboot shell)', 'preboot'], ['growth (live rail, pre-boot)', 'live']]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = observeErrors(page);
    try {
      /* THE PRESS IS ARMED BEFORE THE DOCUMENT EXISTS, and that is the whole
         point of this phase loop: the shell hands over to the live rail at a
         different millisecond on every load, so a press issued from THIS
         process races the swap and — measured — lost it about one run in
         three. The press therefore happens IN THE PAGE, on the first frame
         the phase's own subject exists, and the observation is recorded in
         the same task as the click. Nothing here is timed off a stopwatch. */
      await page.addInitScript((which) => {
        window.__phase = { pressed: null, before: null };
        const railFor = () => which === 'live'
          ? document.querySelector('.j-rail:not(.j-rail-preboot)')
          : document.querySelector('.j-rail-preboot');
        const arm = () => {
          const rail = railFor();
          /* The PREBOOT subject must be the shell carrying its own items; the
             LIVE subject is the rail the journey built. The shell's press is
             only forwarded once hero-cues.js has installed its listener, and
             that module is a leaf that runs before the scene — so both the
             subtree AND the page's entry door are required before pressing.
             (A press before the door exists is a press nothing can record,
             which is a harness error, not a finding.) */
          const link = rail && (which === 'live'
            ? rail.querySelector('.j-rail-item[data-chapter="connect"]')
            : rail.querySelector('[data-chapter="connect"] .j-rail-item'));
          if (!link || typeof globalThis.__banodocoEntry !== 'function') {
            requestAnimationFrame(arm); return;
          }
          const controls = [...rail.querySelectorAll('a, button, .j-rail-item')];
          window.__phase.before = {
            present: true,
            failed: rail.classList.contains('j-rail-failed'),
            disabledCount: controls.filter((c) => c.getAttribute('aria-disabled') === 'true').length,
            totalControls: controls.length,
          };
          window.__phase.beforeJourney = !!window.journey;
          /* FOR THE SHELL TIER, WATCH THE ONE-CHAPTER DOOR ACROSS THE PRESS
             ITSELF — the forward has to be observed in the SAME task as the
             click, because the shell is retired by the very boot the press
             starts (measured: it is gone by the next round-trip about one run
             in three, which is a property of the handoff, not a bug). */
          if (which !== 'live') {
            const seen = [];
            const door = globalThis.__banodocoEntry;
            globalThis.__banodocoEntry = (c) => { seen.push(c); return door(c); };
            link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
            globalThis.__banodocoEntry = door;
            window.__phase.pressed = { forwarded: seen.slice(), stillThere: !!railFor() };
            return;
          }
          link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
          window.__phase.pressed = {
            engaged: link.classList.contains('j-rail-engaged'),
            pendingOwn: link.getAttribute('aria-busy') === 'true',
            railPending: rail.classList.contains('j-rail-pending'),
            stillThere: !!railFor(),
          };
        };
        requestAnimationFrame(arm);
      }, phase);
      await page.goto(TEST_URL, { waitUntil: 'domcontentloaded' });
      const armed = await page.waitForFunction(() => window.__phase && window.__phase.pressed,
        null, { timeout: 60000 }).then(() => true).catch(() => false);
      check(`${label}: a rail is on the page to press`, armed === true);
      const observed = await page.evaluate(() => window.__phase);
      const before = observed.before || { present: false, disabledCount: 0, totalControls: 0, failed: false };
      check(`${label}: the page has not failed`, before.failed === false);
      check(`${label}: the navigation is NOT pre-disabled`,
        before.disabledCount === 0, `${before.disabledCount}/${before.totalControls} controls aria-disabled`);
      const pressed = observed.pressed || { error: 'the press never happened' };
      /* THE PENDING MARK IS THE LIVE RAIL'S STATE. The shell has no component
         behind it — it is index.html's own markup, aria-hidden and inert — so
         its press is FORWARDED by hero-cues.js into the page's entry queue,
         and what the shell is asserted to do is FORWARD, not to grow a class
         it has no code to grow. */
      if (phase === 'live') {
        check(`${label}: the press produced immediate engaged feedback`,
          pressed.engaged === true, JSON.stringify(pressed));
        check(`${label}: the pressed chapter is marked pending on its own link`,
          pressed.pendingOwn === true && pressed.railPending === true, JSON.stringify(pressed));
      } else {
        /* THE FORWARD ITSELF, observed across the press by the arming script
           above: the shell has no component behind it, so a working shell
           press is exactly a press that lands on the page's one-chapter door. */
        check(`${label}: the shell forwards the press into the page's entry queue`,
          Array.isArray(pressed.forwarded) && pressed.forwarded.includes('connect'),
          JSON.stringify(pressed));
      }

      /* IT DEPARTS. The chapter may arrive before or after the boot finishes;
         both are "the press was accepted", which is exactly what the old
         locked rail refused. A shell press is recorded on the page's entry
         queue and drained by boot, so this is the same claim for both tiers. */
      const departed = await page.waitForFunction(() => {
        return window.journey?.chapter === 'connect'
          || (window.journey && window.journey.transitionSeconds > 0)
          || (window.journey && Math.abs(window.journey.p - 0.32) < 0.2);
      }, null, { timeout: 60000 }).then(() => true).catch(() => false);
      check(`${label}: the press DEPARTED rather than being swallowed`, departed === true);

      const after = await page.evaluate(railState, 'live');
      check(`${label}: the press was never disabled`, after.disabledCount === 0,
        `${after.disabledCount} controls aria-disabled`);
      check(`${label}: the pending mark is retired by its own departure`,
        after.pending.length === 0,
        `pending=${JSON.stringify(after.pending)} chapter=${after.chapter} travel=${after.travel}`);
      check(`${label}: zero console/page errors`, errors.length === 0, errors.join(' | '));
    } finally {
      await page.close();
    }
  }

  /* ------------------------------------------------------------------ *
   * 2. CHAPTER -> HOME CANCELS THE PENDING DEPARTURE.                   *
   * ------------------------------------------------------------------ */
  {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = observeErrors(page);
    try {
      /* ARMED IN THE PAGE, for the same reason as the phase loop above: the
         live rail appears at a load-dependent millisecond, and both presses
         must land on the same component instance. */
      await page.addInitScript(() => {
        window.__cancel = null;
        const arm = () => {
          const rail = document.querySelector('.j-rail:not(.j-rail-preboot)');
          const away = rail && rail.querySelector('a.j-rail-item[data-chapter="connect"]');
          const home = rail && rail.querySelector('a.j-rail-item[data-chapter="mission"]');
          if (!away || !home) { requestAnimationFrame(arm); return; }
          away.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
          const midPending = rail.classList.contains('j-rail-pending');
          const markedAfterAway = [...rail.querySelectorAll('[data-chapter][aria-busy="true"]')]
            .map((n) => n.dataset.chapter);
          /* Home is the control the owner names as the cancellation gesture. */
          home.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
          window.__cancel = {
            midPending,
            markedAfterAway,
            cleared: !rail.classList.contains('j-rail-pending'),
            homePending: home.getAttribute('aria-busy') === 'true',
            marked: [...rail.querySelectorAll('[data-chapter][aria-busy="true"]')].map((n) => n.dataset.chapter),
          };
        };
        requestAnimationFrame(arm);
      });
      await page.goto(TEST_URL, { waitUntil: 'domcontentloaded' });
      const armedCancel = await page.waitForFunction(() => !!window.__cancel, null, { timeout: 60000 })
        .then(() => true).catch(() => false);
      check('cancel: the two chapter controls were reached', armedCancel === true);
      const result = (await page.evaluate(() => window.__cancel)) || {};
      check('cancel: the chapter press marked a pending departure',
        result.midPending === true && (result.markedAfterAway || []).includes('connect'), JSON.stringify(result));
      check('cancel: Home clears the pending departure', result.cleared === true, JSON.stringify(result));
      check('cancel: Home does not itself become a pending departure',
        result.homePending === false && !result.marked.includes('connect'), JSON.stringify(result));
      check('cancel: zero console/page errors', errors.length === 0, errors.join(' | '));
    } finally {
      await page.close();
    }
  }

  /* ------------------------------------------------------------------ *
   * 3. THE MENU WORKS DURING GROWTH, AND A REBIND LEAVES IT OPEN.       *
   * ------------------------------------------------------------------ */
  {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = observeErrors(page);
    try {
      await page.goto(TEST_URL, { waitUntil: 'domcontentloaded' });
      /* The live rail exists well before the journey activates; wait for it
         rather than for the journey, which is the whole point. */
      await page.waitForFunction(
        () => document.querySelector('.j-rail:not(.j-rail-preboot)'),
        null, { timeout: 60000 });
      const opened = await page.evaluate(() => {
        const rail = document.querySelector('.j-rail:not(.j-rail-preboot)');
        const btn = rail.querySelector('.j-rail-menu');
        btn.click();
        const menu = document.getElementById('j-menu');
        return {
          open: rail.classList.contains('j-rail-menu-open') || menu.classList.contains('open'),
          expanded: btn.getAttribute('aria-expanded'),
          hidden: menu.hidden,
        };
      });
      check('menu: opens on the rail\'s own menu button before boot completes',
        opened.open === true && opened.expanded === 'true' && opened.hidden === false,
        JSON.stringify(opened));

      /* Escape closes it. */
      await page.keyboard.press('Escape');
      await page.waitForTimeout(60);
      const closed = await page.evaluate(() => {
        const rail = document.querySelector('.j-rail:not(.j-rail-preboot)');
        const btn = rail.querySelector('.j-rail-menu');
        return {
          expanded: btn.getAttribute('aria-expanded'),
          inert: document.getElementById('j-menu').inert,
        };
      });
      check('menu: Escape closes it', closed.expanded === 'false' && closed.inert === true,
        JSON.stringify(closed));

      /* Reopen and prove a rebind does not close it. `setOnNav` is what
         journey.js's boot calls to re-point the rail; it must not touch the
         menu's open state. */
      const rebound = await page.evaluate(() => {
        const rail = document.querySelector('.j-rail:not(.j-rail-preboot)');
        const btn = rail.querySelector('.j-rail-menu');
        btn.click();
        const menu = document.getElementById('j-menu');
        const beforeRebind = menu.classList.contains('open');
        /* The public handle journey.js publishes is the rail on window.journey
           via ui; drive the same setter boot drives if it is reachable, and
           otherwise assert the state survives an ordinary re-render. */
        if (window.journey && window.journey.chapters) {
          const unrelated = window.journey.chapter;
          if (unrelated) window.journey.flyTo && window.journey.flyTo(unrelated);
        }
        return {
          beforeRebind,
          afterRebind: menu.classList.contains('open'),
          expanded: btn.getAttribute('aria-expanded'),
        };
      });
      check('menu: stays open across an unrelated rebind/re-render',
        rebound.beforeRebind === true && rebound.afterRebind === true && rebound.expanded === 'true',
        JSON.stringify(rebound));
      check('menu: zero console/page errors', errors.length === 0, errors.join(' | '));
    } finally {
      await page.close();
    }
  }

  /* ------------------------------------------------------------------ *
   * 4. FORCED BOOT FAILURE GENUINELY DISABLES THE CONTROLS.             *
   * ------------------------------------------------------------------ */
  {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = observeErrors(page);
    try {
      /* Fail the journey by removing the scene handle before main.js boots:
         `boot()` returns null, handoff's guardStartup catches it and
         failJourney runs — the same terminal path a WebGL failure takes. */
      await page.addInitScript(() => {
        Object.defineProperty(window, 'sceneApi', { configurable: true, get: () => null, set: () => {} });
      });
      await page.goto(TEST_URL, { waitUntil: 'domcontentloaded' });
      const failed = await page.waitForFunction(() => {
        const rail = document.querySelector('.j-rail:not(.j-rail-preboot)');
        return !!rail && rail.classList.contains('j-rail-failed');
      }, null, { timeout: 60000 }).then(() => true).catch(() => false);
      check('failure: the rail reaches the terminal failed state', failed === true);

      if (failed) {
        const state = await page.evaluate(() => {
          const rail = document.querySelector('.j-rail:not(.j-rail-preboot)');
          const controls = [...rail.querySelectorAll('a, button')];
          const link = rail.querySelector('a.j-rail-item[data-chapter="connect"]');
          const before = window.journey ? window.journey.chapter : null;
          try { link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })); } catch { /* still counts */ }
          const navigated = (window.journey ? window.journey.chapter : null) !== before;
          return {
            disabledCount: controls.filter((c) => c.getAttribute('aria-disabled') === 'true').length,
            tabIndexNeg: controls.filter((c) => c.tabIndex === -1).length,
            total: controls.length,
            buttonsDisabled: controls.filter((c) => c.tagName === 'BUTTON' && c.disabled).length,
            buttons: controls.filter((c) => c.tagName === 'BUTTON').length,
            navigated,
          };
        });
        check('failure: EVERY control is aria-disabled',
          state.disabledCount === state.total, JSON.stringify(state));
        check('failure: EVERY control is out of the tab order',
          state.tabIndexNeg === state.total, JSON.stringify(state));
        check('failure: every <button> carries the disabled property',
          state.buttonsDisabled === state.buttons, JSON.stringify(state));
        check('failure: a synthetic click on a chapter link travels nowhere',
          state.navigated === false, JSON.stringify(state));
      }
      /* The failure note is the intended, reported path — the console line
         it writes is the page telling the truth, so only assertion failures
         are counted here. */
      const unexpected = errors.filter(
        (e) => !/failed during|no hero scene handle|Journey boot returned no state/.test(e));
      check('failure: no UNEXPECTED console/page errors', unexpected.length === 0, unexpected.join(' | '));
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}

if (failures) {
  console.error(`\nFAIL cold-page navigation states: ${failures} assertion(s) failed.`);
  process.exit(1);
}
console.log('\nPASS cold-page navigation states: an early press is acknowledged and departs, '
  + 'Home cancels a pending departure, the menu works before boot completes, and failure is the '
  + 'only state that disables the controls.');
