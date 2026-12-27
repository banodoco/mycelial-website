import { claimInput, releaseInput } from '../ownership.js';
import { el } from './dom.js';

// Read the standalone article in the chapter itself. Its shadow root keeps
// the ledger's table styles and IDs local. The live scene owns the backdrop.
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
    if (focus) link.focus({ preventScroll: true });
  }

  async function fetchArticle() {
    const controller = new AbortController();
    const css = el('link');
    css.rel = 'stylesheet';
    css.href = new URL('ownership.css', link.href).href;
    const styled = new Promise((resolve, reject) => {
      css.onload = resolve;
      css.onerror = reject;
    });
    root.replaceChildren(css);
    // One deadline for the stylesheet, ledger and complete response body.
    // A close and quick reopen share this attempt, including its deadline.
    let timer;
    try {
      const request = Promise.all([
        fetch(link.href, { mode: 'same-origin', signal: controller.signal }).then(response => {
          if (!response.ok) throw new Error('Ownership unavailable');
          return response.text();
        }),
        import('../../ownership/ledger.js'),
        styled,
      ]);
      return await Promise.race([request, new Promise((_, reject) => {
        timer = owner.timer(() => reject(new Error('Ownership request timed out')), 15000);
      })]);
    } catch (error) {
      controller.abort();
      css.remove();
      throw error;
    } finally {
      clearTimeout(timer);
      css.onload = css.onerror = null;
    }
  }

  let loading = false, request = null;
  async function load() {
    if (loading || !article.hidden) return;
    loading = true;
    status.textContent = 'Loading ownership…';
    try {
      request ??= fetchArticle();
      const [html, { initLedger }] = await request;
      // A turn away can finish before the download. Save the response for
      // the next opening without building a hidden ledger during the turn.
      if (panel.hidden && panel.isConnected) return;
      request = null;
      if (!panel.isConnected) return;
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
      status.hidden = true;
      article.hidden = false;
    } catch {
      request = null;
      if (panel.hidden || !panel.isConnected) return;
      const fallback = el('a', '', 'Open the Ownership page');
      fallback.href = link.href;
      status.replaceChildren('The article couldn’t load. ', fallback);
    } finally {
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
