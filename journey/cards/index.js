// journey/cards — rich hover-preview internals for the six initiative nodes
// (Hannah, 2026-08-17: "Replace Project Hover Cards with Dynamic 'Show,
// Don't Tell' Previews" — each popover becomes a tiny living window into the
// project it names, visual first, text second).
//
// THE SPLIT THE BRIEF ASKS FOR, and where each half lives:
//
//   OUTSIDE the card — one building. The shell is still ui.js's single
//   `.j-pop` aside: same panel, same gold hairline, same unfurl + filament
//   entry, same placement, same a11y contract (the chip is the disclosure
//   control, the `short` line is still the accessible description, Escape
//   still dismisses, click still pins). Nothing here touches any of that.
//
//   INSIDE the card — six worlds. Each module below owns one node's stage
//   and speaks that project's own visual language with that project's own
//   assets (assets/cards/, see PROVENANCE.md there): Arca Gidan's four hero
//   posters under real Eubergine; ArtCompute's terminal ledger; 2RP's
//   editorial cover; ADOS's trailers in real Pilowlava; Hivemind's replayed
//   query; the Discord's own daily summaries, fetched live. Do NOT extract a
//   shared "stat pill"/"media strip" component from these: convergence here
//   is exactly the flattening the brief forbids.
//
// CONTRACT (consumed by ui.js showPop/hidePop): the builder registry and the
// shape every builder must satisfy now live in ONE owner, ./registry.js
// (U01b, 2026-08-22). This module re-exports it; read the contract there.
//
// STATS POLICY (amends content/content.js's NO LIVE MODULES note, CO-3.1,
// deliberately — per the 2026-08-17 brief, which asks for verified figures
// and prefers dynamically-derived ones): a number may ship here only as
//   (a) a dated fact of a COMPLETED artefact (an edition's final tally, a
//       ledger sum, an inventory snapshot), carrying its as-of date in a
//       provenance comment where it is defined, or
//   (b) a LIVE fetch from the project's own source of record, with a baked,
//       date-labeled fallback (the Discord card).
// Never a hand-maintained "current" counter. Every figure below was verified
// against its source on 2026-08-17 (four research passes; two of the brief's
// own assumed numbers — Arca "208 entries", Hivemind "4,000 workflows" —
// failed verification and are corrected in the modules).

// Warming reads the asset base straight off the acyclic runtime leaf; it does
// not depend on the registry.
import { CARD_ASSETS, REDUCE } from './runtime.js';

// U01b (2026-08-22): the six builder imports, the null-filtered CARD_BUILDERS
// map and the CARD_ASSETS/REDUCE configuration re-exports moved to
// ./registry.js — one acyclic owner for the registry, unchanged in content.
// They are re-exported here so ./cards/index.js remains the single import
// site ui.js sees, with identical binding identities (a re-export forwards
// the live binding; it does not copy it).
export { CARD_BUILDERS, CARD_ASSETS, REDUCE } from './registry.js';

// The journey registers these tasks after activation. Posters are useful
// even when motion is off. The seven optional clips cost ~2.94 MB and the
// card builders can always request them on demand.
const WARM_FONTS = ['Eubergine', 'Geosans Light', 'Pilowlava', 'Monoton', 'Sixtyfour', 'Rubik Glitch'];
const WARM_LIGHT = [
  'arca/poster-1.jpg', 'arca/poster-2.jpg', 'arca/poster-3.jpg', 'arca/poster-4.jpg',
  'ados/paris-2026-thumb.jpg', 'ados/la-2025-thumb.jpg', 'ados/paris-2025-thumb.jpg',
  'artcompute/loreweavr.jpg', 'artcompute/ashmotv.jpg', 'artcompute/persoon.jpg',
  'tworp/cover.jpg', 'hivemind/mascot.png', 'discord/fallback.json',
];
const WARM_HEAVY_BY_ID = {
  ados: ['ados/paris-2026-preview.mp4', 'ados/la-2025-preview.mp4', 'ados/paris-2025-preview.mp4'],
  arca: ['arca/video-1.mp4', 'arca/video-2.mp4', 'arca/video-3.mp4', 'arca/video-4.mp4'],
};

// The journey starts one warming session on activation. Before that (or
// with ?nowarm), hotspot events never initiate speculative requests.
let activeWarming = null;

// Hover, focus and press often arrive together. Share one batch per card
// until the UI calls its cancellation handle on chapter departure.
export function warmCard(id) {
  return activeWarming?.warm(id);
}

export function startCardWarming(overrides = {}) {
  const setTimeoutFn = overrides.setTimeoutFn || setTimeout;
  const clearTimeoutFn = overrides.clearTimeoutFn || clearTimeout;
  const fetchFn = overrides.fetchFn || fetch;
  const doc = overrides.doc || document;
  const connection = overrides.connection ?? globalThis.navigator?.connection;

  activeWarming?.cancel();
  if (connection?.saveData) return () => {};

  const light = new AbortController();
  const previews = new Map();
  let timerId;
  function prefetch(path, signal) {
    fetchFn(`${CARD_ASSETS}/${path}`, { priority: 'low', signal }).catch(() => {});
  }

  function warm(id) {
    if (!Object.hasOwn(WARM_HEAVY_BY_ID, id) || connection?.saveData
        || (overrides.reduceMotion ?? REDUCE.matches)
        || ['slow-2g', '2g', '3g'].includes(connection?.effectiveType)) return;
    if (previews.has(id)) return previews.get(id);
    const controller = new AbortController();
    const cancel = () => {
      if (controller.signal.aborted) return;
      previews.delete(id);
      controller.abort();
    };
    previews.set(id, cancel);
    for (const path of WARM_HEAVY_BY_ID[id]) prefetch(path, controller.signal);
    return cancel;
  }

  function cancelCardWarming() {
    if (light.signal.aborted) return;
    activeWarming = null;
    if (timerId !== undefined) clearTimeoutFn(timerId);
    light.abort();
    for (const cancel of previews.values()) cancel();
  }
  activeWarming = { warm, cancel: cancelCardWarming };

  // Both schedulers run the same light-only jobs. Check Save-Data again
  // when a slice runs, as registration may precede it by several seconds.
  const queue = [
    () => { for (const f of WARM_FONTS) doc.fonts.load(`1em '${f}'`).catch(() => {}); },
    ...WARM_LIGHT.map(path => () => prefetch(path, light.signal)),
  ];
  const run = job => {
    if (!light.signal.aborted && !connection?.saveData) job();
  };
  if (typeof overrides.enqueue === 'function') {
    for (const job of queue) overrides.enqueue(() => run(job));
  } else {
    const ric = overrides.requestIdleCallbackFn
      || (typeof requestIdleCallback === 'function' ? requestIdleCallback : fn => setTimeoutFn(fn, 400));
    const step = () => {
      if (light.signal.aborted || !queue.length) return;
      run(queue.shift());
      ric(step);
    };
    timerId = setTimeoutFn(() => ric(step), 1500);
  }
  return cancelCardWarming;
}

/* NO SELF-START any more (2026-11, hitch pass P1). The import-time
   `startCardWarming()` began ~6 MB of fetches 1.5 s after the journey's
   module graph evaluated — inside the intro, against the baked geometry and
   the module graph themselves. The explicit call site U01c planned is now
   journey.js's rest-time warm queue (see `enqueue` above). */

/* Chip glyphs — the `I()` helper and the CARD_ICONS table.
   U01c (2026-08-22): moved to ./icons.js, one data-only owner, unchanged in
   content. Re-exported here so ./cards/index.js remains the single import site
   ui.js and rail.js see, with an identical binding identity (a re-export
   forwards the live binding; it does not copy it) and an unchanged export
   surface. The move is deliberately inert with respect to the warming cascade
   above: ./icons.js imports nothing and schedules nothing, so the self-start's
   epoch — evaluation of THIS module — has not moved. */
export { CARD_ICONS } from './icons.js';
