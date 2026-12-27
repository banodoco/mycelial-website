import { claimInput, releaseInput } from '../ownership.js';
import { el } from './dom.js';

// Read the standalone article in the chapter itself. Its shadow root keeps
// the ledger's table styles and IDs local. The live scene owns the backdrop.
//
// LOAD STATE (2026-12-22). Opening the reader used to be three cold round
// trips — the article HTML, the ledger module (which statically imported the
// 410.7 KB reasons.js), and the shadow-root stylesheet — piled on top of a
// "Loading ownership…" heading that was painted the instant the click landed.
// Two changes fix the feel without changing a byte of the contract:
//
//   · WARM-UP ON HOVER/FOCUS. `pointerenter`/`focusin` on the Learn-more link
//     starts the same idempotent fetch + stylesheet + module work the click
//     would. By the time a pointer has travelled to the link and pressed, the
//     article is usually already parsed. Nothing here changes what a cold
//     click does; it only means the click is rarely cold.
//
//   · NO STATUS FLASH, NO UNSTYLED REVEAL. The status line is scheduled, not
//     set: it only becomes visible if the load has not resolved after
//     STATUS_DELAY_MS, and every resolve/close path clears it. The article
//     stays hidden until BOTH the parsed HTML and the stylesheet have arrived,
//     so the first paint is the styled one — no reflow, no flash of Georgia.
//
// WHY THE STYLESHEET IS FETCHED, NOT <link>ED. The reader's shadow host is
// `hidden` (display:none) while it warms, and Chromium does NOT fire a
// stylesheet `<link>`'s `load` event inside a ShadowRoot whose host is
// display:none — so a `<link>`-based promise hangs forever and the article
// never reveals. Fetching the CSS text and installing it as an adopted style
// sheet (with a `<style>` fallback where `adoptedStyleSheets` is unavailable)
// resolves the instant the bytes land, hidden or not, and removes the late
// external `<link>` flash completely.
const STATUS_DELAY_MS = 220;

export function attachOwnership({ host, link, owner, rail, onReaderDepth }) {
  const chapter = link.closest('[data-chapter]').dataset.chapter;
  const panel = el('section', 'j-ownership-reader');
  panel.id = 'j-ownership-reader';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Ownership');
  link.setAttribute('aria-controls', panel.id);
  link.setAttribute('aria-expanded', 'false');
  const bar = el('div', 'j-ownership-bar');
  const back = el('button', 'j-ownership-back', 'Back to journey');
  bar.appendChild(back);
  const status = el('p', 'j-ownership-status');
  status.setAttribute('role', 'status');
  const article = el('div', 'j-ownership-article');
  const root = article.attachShadow({ mode: 'open' });
  article.hidden = true;
  panel.append(bar, status, article);
  host.appendChild(panel);

  // Base travel on distance read. Opening a disclosure or filtering the
  // ledger must not move the roots by changing the document's total height.
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  function descend() {
    if (panel.hidden) return;
    const screens = Math.max(0, host.scrollTop) / Math.max(560, host.clientHeight);
    onReaderDepth?.(chapter, reduced.matches ? null : screens * 2.05);
  }
  owner.listen(host, 'scroll', descend, { passive: true });
  owner.listen(reduced, 'change', descend);
  owner.listen(window, 'resize', descend);

  function close(focus = true) {
    if (panel.hidden) return;
    onReaderDepth?.(chapter, null, !focus && !reduced.matches);
    releaseInput(document.body);
    host.scrollTop = 0;
    panel.hidden = true;
    document.body.classList.remove('j-ownership-open');
    link.setAttribute('aria-expanded', 'false');
    status.hidden = true;
    if (statusTimer !== null) { clearTimeout(statusTimer); statusTimer = null; }
    if (focus) link.focus({ preventScroll: true });
  }

  /* --- the article itself, fetched and built exactly once --- */

  // Install the fetched CSS text once, into `root`, however the browser
  // supports it. Idempotent: called first during warm-up (hidden or not) and
  // a no-op thereafter.
  let sheetInstalled = false;
  function installSheet(cssText) {
    if (sheetInstalled) return;
    if (typeof CSSStyleSheet !== 'undefined' && 'adoptedStyleSheets' in root) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(cssText);
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    } else {
      root.appendChild(Object.assign(document.createElement('style'), { textContent: cssText }));
    }
    sheetInstalled = true;
  }

  // `warm` is the shared promise. The article HTML, the shadow-root stylesheet
  // text and the ledger module all start on the first call and are awaited by
  // every later one, so a hover, a focus and a click cost one network pass
  // between them — and each leg resolves while the host is still hidden.
  let warm = null;
  function warmUp() {
    if (warm) return warm;
    const cssHref = new URL('ownership.css', link.href).href;
    const controller = new AbortController();
    const read = async url => {
      const response = await fetch(url, { mode: 'same-origin', signal: controller.signal });
      if (!response.ok) throw new Error('Ownership unavailable');
      return response.text();
    };
    // Share one deadline across hover, click, and a close and quick reopen.
    // Install only the winning stylesheet, even if a stale fetch resolves late.
    let deadline;
    const timeout = new Promise((_, reject) => {
      deadline = owner.timer(() => reject(new Error('Ownership request timed out')), 15000);
    });
    const data = Promise.all([read(link.href), import('../../ownership/ledger.js'), read(cssHref)]);
    warm = Promise.race([data, timeout]).then(([html, ledger, css]) => {
      installSheet(css);
      return [html, ledger];
    }).catch(error => {
      controller.abort();
      warm = null;
      throw error;
    }).finally(() => clearTimeout(deadline));
    return warm;
  }

  // A speculative failure may be retried on click. Only an explicit open
  // has a status element on screen in which to report a failure.
  const prefetch = () => { warmUp().catch(() => {}); };
  owner.listen(link, 'pointerenter', prefetch);
  owner.listen(link, 'focusin', prefetch);

  let loading = false;
  let statusTimer = null;
  async function load() {
    if (loading || !article.hidden) return;
    loading = true;
    // The status line is scheduled, never painted up front: a warm open
    // resolves long before STATUS_DELAY_MS and the reader never says a word.
    status.hidden = true;
    statusTimer = owner.timer(() => { status.hidden = false; status.textContent = 'Loading ownership…'; }, STATUS_DELAY_MS);
    try {
      // Idempotent: a pre-warmed open awaits the same promise, and only the
      // first caller paid for it.
      const [html, { initLedger }] = await warmUp();
      if (panel.hidden || !panel.isConnected) return;
      const page = new DOMParser().parseFromString(html, 'text/html');
      const main = page.querySelector('main');
      const footer = page.querySelector('footer');
      if (!main || !footer) throw new Error('Ownership article missing');
      root.append(main, footer);
      initLedger(root);
      owner.listen(footer.querySelector('.return-link'), 'click', e => {
        e.preventDefault();
        close();
      });
      // The stylesheet promise resolved before this line, so the article is
      // revealed already styled — no unstyled frame is ever painted.
      article.hidden = false;
    } catch {
      warm = null;
      if (panel.hidden || !panel.isConnected) return;
      status.hidden = false;
      const fallback = el('a', '', 'Open the Ownership page');
      fallback.href = link.href;
      status.replaceChildren('The article couldn’t load. ', fallback);
    } finally {
      if (statusTimer !== null) { clearTimeout(statusTimer); statusTimer = null; }
      status.hidden = panel.hidden || !article.hidden;
      loading = false;
    }
  }

  owner.listen(link, 'click', e => {
    if (e.button || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    e.preventDefault();
    panel.hidden = false;
    link.setAttribute('aria-expanded', 'true');
    document.body.classList.add('j-ownership-open');
    // Include the fixed header and audio control outside the scrolling copy.
    claimInput(document.body, { modal: true });
    host.scrollTop = 0;
    descend();
    back.focus({ preventScroll: true });
    load();
  });
  owner.listen(back, 'click', () => close());
  owner.listen(document, 'keydown', e => {
    if (panel.hidden || e.key !== 'Escape' || rail.menuOpen || e.defaultPrevented) return;
    e.preventDefault();
    close();
  });

  // Site menu, brand and deep links may still navigate the journey.
  return chapterId => {
    if (!panel.hidden && (chapterId !== chapter || document.body.classList.contains('j-manifesto-open'))) close(false);
    return !panel.hidden;
  };
}
