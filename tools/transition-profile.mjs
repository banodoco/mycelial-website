// Both the journey and the deck have a prime number of views. Each stride
// takes one complete lap back to the start, covering that offset exactly
// once from every view. Start with forward and backward navigation.
export function allDestinations(views) {
  const size = views.length;
  const route = [];
  for (let k = 1; k < size; k++) {
    const stride = k % 2 ? (k + 1) / 2 : size - k / 2;
    for (let i = 1; i <= size; i++) {
      const index = i * stride % size;
      if (!index && i < size) throw Error('A complete lap requires a prime number of views');
      route.push(views[index]);
    }
  }
  return route;
}

// A caught failure can snap a flight to its endpoint or retire an animator
// without throwing a Playwright pageerror. Don't count it as a faster route.
export function trackProfileErrors(page, origin) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const text = message.text();
    if (!text.startsWith('Failed to load resource:')) errors.push(text);
  });
  // A missing optional asset can make a visit artificially cheap. Report
  // it separately from application failures and leave URL keys out of logs.
  if (origin) {
    const seen = new Set();
    const report = (url, status) => {
      const resource = new URL(url);
      if (resource.origin !== origin) return;
      const warning = `${status} ${resource.pathname}`;
      if (seen.has(warning)) return;
      seen.add(warning);
      console.warn('Check profile resource', warning);
    };
    page.on('response', r => { if (r.status() >= 400) report(r.url(), r.status()); });
    page.on('requestfailed', r => {
      if (r.failure()?.errorText !== 'net::ERR_ABORTED') report(r.url(), 'failed');
    });
  }
  return errors;
}

// Keep elapsed wall time alongside the gap distribution. Smoother callbacks
// do not necessarily mean a faster arrival. A rest visit has no travel.
export function visitTimings([start, landing, end]) {
  if (!(start <= landing && landing <= end)) throw Error('Invalid visit timestamps');
  return {
    arrivalMs: +(landing - start).toFixed(1),
    dwellMs: +(end - landing).toFixed(1),
  };
}

// A stalled renderer may never issue the next animation frame. Keep the
// watchdog in the Node process so a stalled route still produces a result.
export async function withDeadline(promise, route, ms) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error(`No result for ${route} after ${ms} ms`)), ms);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

// Chromium reports cumulative seconds. Take one snapshot either side of
// the visit, outside the page's timing loop, to avoid a per-frame probe.
export async function browserMetrics(cdp) {
  const { metrics } = await withDeadline(cdp.send('Performance.getMetrics'), 'reading performance metrics', 10000);
  return Object.fromEntries(metrics.map(({ name, value }) => [name, value]));
}

export function browserWork(before, after, frames) {
  if (!(frames > 0)) throw Error('A visit must have at least one frame');
  const perFrame = key => {
    const delta = after[key] - before[key];
    if (!Number.isFinite(delta) || delta < 0) throw Error(`Invalid performance counter: ${key}`);
    return +(delta * 1000 / frames).toFixed(2);
  };
  return {
    scriptMsPerFrame: perFrame('ScriptDuration'),
    styleMsPerFrame: perFrame('RecalcStyleDuration'),
    layoutMsPerFrame: perFrame('LayoutDuration'),
  };
}

export function distribution(gaps) {
  if (!gaps.length) return null;
  gaps.sort((a, b) => a - b);
  const percentile = q => +gaps[Math.ceil(gaps.length * q) - 1].toFixed(1);
  return {
    frames: gaps.length, p50: percentile(.5), p95: percentile(.95), p99: percentile(.99),
    // Subtracting fractional timestamps can turn exactly 50 ms into 50.000000000000455.
    max: percentile(1), over50ms: gaps.filter(ms => Math.round(ms * 1000) > 50000).length,
  };
}

export function profileLoad(defaultDwellMs) {
  const busyMs = Number(process.env.BUSY_MS || 0);
  const dwellMs = Number(process.env.DWELL_MS || defaultDwellMs);
  if (!Number.isFinite(busyMs) || busyMs < 0 || busyMs > 40) throw Error('BUSY_MS must be between 0 and 40');
  if (!Number.isFinite(dwellMs) || dwellMs < 100 || dwellMs > 60000) throw Error('DWELL_MS must be between 100 and 60000');
  const continuous = process.argv.includes('--continuous');
  if (continuous && !busyMs) throw Error('--continuous requires a nonzero BUSY_MS');
  return { busyMs, dwellMs, continuous };
}

// Opt-in diagnostics on the test tab. Keep the aggregate callback timings
// separate from the browser's long animation frames. A gap can contain
// browser work, scheduling delays or multiple tasks with no script entry.
export async function longFrameReader(page, enabled = process.argv.includes('--long-frames')) {
  if (!enabled) return;
  const reader = await withDeadline(page.evaluateHandle(() => {
    const type = 'long-animation-frame';
    if (!PerformanceObserver.supportedEntryTypes.includes(type)) throw Error('Long animation frames unavailable');
    const frames = [];
    const observer = new PerformanceObserver(entries => frames.push(...entries.getEntries()));
    observer.observe({ type });
    const round = n => Math.round(n * 10) / 10;
    return async (start, landing, end) => {
      // Let the browser complete the last measured frame before collecting.
      await new Promise(resolve => requestAnimationFrame(resolve));
      const observed = frames.splice(0).concat(observer.takeRecords()).filter(e =>
        e.startTime < end && e.startTime + e.duration > start);
      function summarize(entries) {
        const longest = entries.sort((a, b) => b.duration - a.duration).slice(0, 5);
        return {
          count: entries.length,
          blockingMs: round(entries.reduce((sum, e) => sum + e.blockingDuration, 0)),
          longest: longest.map(e => ({
            atMs: round(e.startTime - start), ms: round(e.duration),
            renderTailMs: e.styleAndLayoutStart ? round(e.startTime + e.duration - e.styleAndLayoutStart) : null,
            scripts: Array.from(e.scripts).sort((a, b) => b.duration - a.duration).slice(0, 3).map(s => ({
              file: s.sourceURL.split(/[?#]/)[0].split('/').at(-1),
              fn: s.sourceFunctionName || s.invokerType,
              ms: round(s.duration), forcedStyleAndLayoutMs: round(s.forcedStyleAndLayoutDuration),
            })),
          })),
        };
      }
      return {
        travel: summarize(observed.filter(e => Math.max(start, e.startTime) < landing)),
        dwell: summarize(observed.filter(e => Math.max(start, e.startTime) >= landing)),
      };
    };
  }), 'observing long frames', 10000);
  return times => withDeadline(reader.evaluate((read, args) => read(...args), times), 'reading long frames', 10000);
}

// Optional, bounded interference on the profiled tab. An interval can be
// delayed by other work, so report how much actually ran for each visit.
export async function contentionTimer(page, busyMs, continuous = false) {
  if (!busyMs) return null;
  return withDeadline(page.evaluateHandle(({ duration, continuous }) => {
    let tasks = 0, elapsed = 0;
    const work = () => {
      const start = performance.now();
      while (performance.now() - start < duration) { /* opt-in synthetic contention */ }
      tasks++;
      elapsed += performance.now() - start;
    };
    // A continuous run can interrupt the first callback of the next visit.
    // This timer lives only in the profiler tab and ends when it is closed.
    if (continuous) setInterval(work, 180);
    return () => {
      const startTasks = tasks, startElapsed = elapsed;
      const timer = continuous ? null : setInterval(work, 180);
      return () => {
        if (timer !== null) clearInterval(timer);
        return { tasks: tasks - startTasks, elapsedMs: Math.round(elapsed - startElapsed) };
      };
    };
  }, { duration: busyMs, continuous }), 'starting contention', 10000);
}
