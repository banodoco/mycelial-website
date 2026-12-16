// journey/symbols/data.js — THE SECTION SYMBOLS' DATA.
//
// F02 (2026-08-21): split out of journey/symbols.js, which used to hold this
// geometry AND the DOM-building code together. This module is the pure data
// half: symbol geometry, key order, and the signature() reducer that turns a
// rendered symbol back into a comparable string. It has NO dependency on
// `document` or any DOM global — it is importable and fully exercisable in
// bare Node. journey/symbols/render.js is the DOM-building half (buildSymbol,
// which calls document.createElementNS); journey/symbols.js re-exports both
// unchanged as a compatibility facade so no importer needs to change.
//
// One hairline mark per chapter, for the side navigator (journey/rail.js) and
// for the static tier's copy of it (static/index.html). This file is the ONLY
// place the geometry is authored; the static page authors the same markup by
// hand (it must render with scripting disabled) and its drift guard imports
// `SYMBOLS` + `signature()` from journey/symbols.js and asserts the two
// agree — exactly the arrangement content.js already has with the static
// page's copy (13-content-ops.md CO-2.2, "no duplicated strings", applied to
// drawings).
//
// All marks share: a 22x22 box, `fill:none` hairline paths at stroke-width 1
// with round caps, and FILLED circles for anything the scene renders as a
// lit point (spores, hubs, bodies, the crown). Colour is `currentColor`
// throughout, so a mark's state is set by the colour of the control it sits
// in and nothing here knows about hover, focus or "current".

import { JOURNEY_SCHEMA, validateJourneyStructure } from '../structure.js';

/** `p` = a hairline path (fill none, stroke currentColor).
 *  `c` = [cx, cy, r], a filled point of light. */
const SYMBOL_DEFINITIONS = {
  mission: {
    label: 'the specimen, whole',
    parts: [
      { p: 'M3 10 Q11 -1 19 10 Z M11 10 V19' },
    ],
  },
  inspire: {
    label: 'the cap releasing',
    parts: [
      { p: 'M2 7 Q8 7.5 14 14 Q9 16 2 16' },
      { c: [16.5, 11.5, 1.1] },
      { c: [15, 7.5, 1] },
      { c: [19.4, 5, 0.86] },
    ],
  },
  connect: {
    label: 'the ground network',
    parts: [
      { p: 'M2 16 L6.5 11 L12 15 L19 8 M6.5 11 L10 5.5 M12 15 L18.5 17' },
      { c: [6.5, 11, 1.45] },
      { c: [12, 15, 1.45] },
      { c: [19, 8, 1.35] },
      { c: [10, 5.5, 1.35] },
    ],
  },
  owned: {
    label: 'three roots sharing a stem',
    parts: [
      { p: 'M11 4 V17 M3 15 Q11 14 11 6 Q11 14 19 15' },
      { c: [3, 15, 1.4] },
      { c: [11, 17, 1.4] },
      { c: [19, 15, 1.4] },
    ],
  },
  manifesto: {
    label: 'the colony from above',
    parts: [
      { p: 'M6 11 A4.6 4.6 0 1 0 15.2 11 A4.6 4.6 0 1 0 6 11 Z M14 4.5 A2.5 2.5 0 1 0 19 4.5 A2.5 2.5 0 1 0 14 4.5 Z M14.5 17.5 A2.1 2.1 0 1 0 18.7 17.5 A2.1 2.1 0 1 0 14.5 17.5 Z' },
      { c: [3, 11.5, 1.45] },
      { c: [7, 4, 1.1] },
      { c: [8, 18.5, 1.15] },
    ],
  },
  final: {
    label: 'the field',
    parts: [
      { p: 'M6.5 8 Q11 2 15.5 8 Z M11 8 V18 M1 13 Q4.5 8 8 13 Z M4.5 13 V18 M14 14 Q17.5 9 21 14 Z M17.5 14 V18' },
    ],
  },
  equip: {
    label: 'the cap from beneath',
    parts: [
      { p: 'M2 10 Q11 1 20 10 Q11 21 2 10 Z M11 15.5 V5.5 M11 15.5 L6 7 M11 15.5 L16 7' },
    ],
  },
  menu: {
    label: 'the contents',
    parts: [
      { p: 'M3 8 H19 M3 14 H19' },
    ],
  },
};

// EQUIP NO LONGER RIDES ALONG. Until 2026-08-30 there was a third entry here,
// `['equip', SYMBOL_DEFINITIONS.equip]`, with the note that a placeholder has
// no chapter in the schema to derive it from, so the map above could never
// reach it. Equip is a chapter now and the map reaches it like every other
// mark — leaving the explicit entry would have declared the same key twice
// and, worse, would have kept a hand-maintained copy of something derived.
export const SYMBOLS = Object.fromEntries([
  ...JOURNEY_SCHEMA.chapters.map(({ symbol }) => [symbol, SYMBOL_DEFINITIONS[symbol]]),
  ['manifesto', SYMBOL_DEFINITIONS.manifesto],
  [JOURNEY_SCHEMA.menuSymbol, SYMBOL_DEFINITIONS[JOURNEY_SCHEMA.menuSymbol]],
]);

validateJourneyStructure(JOURNEY_SCHEMA, { symbols: SYMBOLS });

export const VIEW_BOX = '0 0 22 22';

/** A canonical string for a rendered symbol's geometry, computed from the DOM
 *  so it can be taken of an authored <svg> and of a built one with the same
 *  function. The static page's drift guard compares the two; nothing else
 *  needs this. Despite taking a DOM-shaped `svgEl`, this function itself
 *  touches no DOM global — it only reads the properties (`children`,
 *  `tagName`, `getAttribute`) it is handed, so it runs unmodified against a
 *  plain object built by hand as much as against a real or shimmed element. */
export function signature(svgEl) {
  const out = [];
  for (const n of svgEl.children) {
    if (n.tagName.toLowerCase() === 'path') {
      out.push('p:' + (n.getAttribute('d') || '').replace(/\s+/g, ' ').trim());
    } else if (n.tagName.toLowerCase() === 'circle') {
      out.push(`c:${+n.getAttribute('cx')},${+n.getAttribute('cy')},${+n.getAttribute('r')}`);
    }
  }
  return out.join('|');
}
