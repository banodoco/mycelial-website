/** Live reduced-motion query, shared by card builders. */
export const REDUCE = typeof matchMedia === 'function'
  ? matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false, addEventListener() {} };

/** Root-relative asset base — index.html is served from glowshroom/. */
export const CARD_ASSETS = './assets/cards';

// Preserve native cadence while the visitor can see a preview. If a
// step comes due in a hidden tab, keep just that step until it returns.
// Run it in a new task, never inside the visibility event.
export function cardTimer(repeating = false) {
  let job = null, id = null, delay = 0, interval = false;
  function cancel() {
    if (!job) return;
    if (id === null) document.removeEventListener('visibilitychange', resume);
    else if (interval) clearInterval(id);
    else clearTimeout(id);
    job = id = null;
  }
  function resume() {
    if (document.hidden) return;
    document.removeEventListener('visibilitychange', resume);
    interval = false;
    id = setTimeout(run, 0);
  }
  function run() {
    if (document.hidden) {
      if (interval) clearInterval(id);
      id = null;
      document.addEventListener('visibilitychange', resume);
      return;
    }
    const fn = job;
    if (!repeating) job = id = null;
    else if (!interval) arm();
    fn();
  }
  function arm() {
    interval = repeating;
    id = interval ? setInterval(run, delay) : setTimeout(run, delay);
  }
  return {
    get active() { return !!job; },
    start(fn, ms) { cancel(); job = fn; delay = ms; arm(); },
    cancel,
  };
}
