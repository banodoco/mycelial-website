// Browser callbacks for the transition profilers. Playwright serializes
// each one independently, so none may capture variables from the runner.
// The clocks measure animation callback gaps, not compositor frame delivery.

export function observeJourney() {
  performance.setResourceTimingBufferSize(2000);
  // The application handles context loss, so it needn't cause a page
  // error. A restore can also switch drawing back on during --cpu-only.
  window.__profileContextChanges = [];
  for (const type of ['webglcontextlost', 'webglcontextrestored']) {
    addEventListener(type, () => window.__profileContextChanges.push(type), true);
  }
}

export async function visitJourney({ chapter, via, cameraOnly, startLoad, dwellMs }) {
  const frame = () => new Promise(resolve => requestAnimationFrame(() => resolve(performance.now())));
  let previous = await frame();
  const start = previous, gaps = [];
  const target = chapter === 'rest' ? 'mission' : chapter;
  const current = () => document.querySelector('.j-manifesto.is-open') ? 'manifesto' : window.journey.chapter;
  const cameraLanded = () => window.journey.cameraAtRest ?? window.journey.atRest;
  const resting = cameraOnly ? cameraLanded : () => window.journey.atRest;
  if (chapter === 'rest' && current() !== target) throw Error('Expected to start at Mission');
  if (chapter !== 'rest') window.journey.flyTo(via || chapter);
  const handlerMs = performance.now() - start;
  let landed = chapter === 'rest' ? start : null, flight = 0, redirect = null;
  let anchor = window.journey.p;
  const restCheck = { samples: 0, active: 0, moving: 0, peakRate: 0, maxOffset: 0 };
  const stopLoad = startLoad?.();
  do {
    const now = await frame();
    if (document.hidden) throw Error('A hidden tab cannot produce comparable frame data');
    if (window.__profileContextChanges.length) throw Error(`WebGL context changed at ${target}`);
    if (landed === null && now - start > 120000) throw Error(`Timed out measuring ${chapter}`);
    gaps.push(now - previous);
    previous = now;
    if (via && !redirect && now - start >= 300) {
      const inFlight = !cameraLanded();
      if (!inFlight && current() !== via) throw Error(`The flight to ${via} did not start`);
      const before = performance.now();
      window.journey.flyTo(chapter);
      redirect = { index: gaps.length, handlerMs: performance.now() - before, atMs: before - start, inFlight };
    }
    if (landed !== null) {
      const j = window.journey, speed = Math.abs(j.scroll.rate);
      restCheck.samples++;
      if (!resting()) restCheck.active++;
      if (speed > 1e-5) restCheck.moving++;
      restCheck.peakRate = Math.max(restCheck.peakRate, speed);
      restCheck.maxOffset = Math.max(restCheck.maxOffset, Math.abs(j.p - anchor));
    } else if ((!via || (redirect && gaps.length > redirect.index)) && resting() && current() === target) {
      landed = now;
      anchor = window.journey.p;
      flight = gaps.length;
    }
  } while (landed === null || previous - landed < (chapter === 'rest' ? Math.max(3500, dwellMs) : dwellMs));
  if (!resting() || current() !== target) {
    const j = window.journey;
    throw Error(`Left ${target} during dwell: ${JSON.stringify({
      current: current(), atRest: j.atRest, cameraAtRest: j.cameraAtRest, p: j.p, travelP: j.travelP,
      flight, transitionSeconds: j.transitionSeconds, rate: j.scroll?.rate, resolving: j.scroll?.resolving,
      warmSkip: j.warmReport?.()?.lastSkip, pageErrors: window.__pageErrors,
    })}`);
  }
  if (window.__pageErrors) throw Error(`Journey reported errors at ${target}`);
  return { gaps, flight, handlerMs, redirect, restCheck, load: stopLoad?.(), times: [start, flight ? landed : start, previous] };
}

export function observeDeck() {
  window.turnErrors = [];
  for (const type of ['deck-failure', 'deck-watchdog', 'deck-scene-fault']) {
    addEventListener(type, e => window.turnErrors.push([type, e.detail]));
  }
  addEventListener('deck-transaction', e => {
    if (e.detail.reason === 'recover') window.turnErrors.push(['recovery', e.detail]);
    if (e.detail.reason === 'finish' && e.detail.success) window.finishedTurn = e.detail.generation;
  });
}

export async function visitDeck({ from, to, startLoad, dwellMs, legacyFragments = false }) {
  const frame = () => new Promise(resolve => requestAnimationFrame(() => resolve(performance.now())));
  const prior = window.deckNav;
  if (!prior.terminal || prior.to !== from - 1 || history.state?.deckSlide !== from) {
    throw Error(`Invalid starting slide for ${from} to ${to}`);
  }
  const address = location.href, entries = history.length;
  const adjacent = Math.abs(to - from) === 1;
  const start = await frame();
  // Match the controls on the live page. Both buttons and progress stops
  // dispatch their handlers synchronously. An old inbound fragment instead
  // navigates asynchronously, so it has no comparable handler duration.
  let handlerMs = null;
  if (adjacent || !legacyFragments) {
    const control = adjacent ? document.querySelector(to < from ? '#prevBtn' : '#nextBtn')
      : document.querySelectorAll('.progress-stop')[to - 1];
    control.click();
    handlerMs = +(performance.now() - start).toFixed(1);
  } else location.hash = '#' + to;
  let prev = start, end = null, flight = 0;
  const stopLoad = startLoad?.();
  const gaps = [];
  do {
    const now = await frame();
    if (document.hidden || now - start > 45000 + dwellMs) throw Error(`Invalid trace ${from} to ${to}`);
    gaps.push(now - prev);
    prev = now;
    const ctx = window.deckNav;
    if (ctx.generation > prior.generation + 1) throw Error(`Unexpected navigation on ${from} to ${to}`);
    if (!end && ctx.generation === prior.generation + 1 && ctx.to === to - 1 && ctx.terminal) {
      if (window.finishedTurn !== ctx.generation) throw Error(`Forced endpoint on ${from} to ${to}`);
      end = now;
      flight = gaps.length;
    }
  } while (!end || prev - end < dwellMs);
  const current = document.querySelectorAll('.slide.on');
  // A turn changes history.state in place. Compare URLs locally so the
  // presentation key never leaves the browser with the measurements.
  const locationOK = legacyFragments ? (!location.hash || location.hash === '#' + to)
    : !location.hash && location.href === address && history.length === entries;
  const clean = locationOK && current.length === 1 && current[0] === document.querySelectorAll('.slide')[to - 1]
    && current[0].matches('[data-settled]:not([inert])') && history.state?.deckSlide === to
    && !document.querySelector('[data-deck-failed], [data-deck-present], .dt-copy-overlay, .slide.on .dt-copy-hidden, .slide:not(.on):not([inert])');
  return { clean, gaps, flight, handlerMs, faults: window.turnErrors, load: stopLoad?.(),
    times: [start, end, prev] };
}
