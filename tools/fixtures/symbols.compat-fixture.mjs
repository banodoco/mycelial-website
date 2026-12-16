// GENERATED FIXTURE — S02 (2026-08-21-elegance-run-01).
//
// This file was produced by IMPORTING journey/route.js, journey/symbols.js,
// journey/constants.js, journey/structure.js and journey/navigation.js and
// serializing exactly what they export/return TODAY — not hand-transcribed
// from reading source. Purpose: pin every symbol's identity, geometry hash and journey/symbols.js's two exported function signatures so a later order that removes
// a competing/duplicate source of route, copy, symbol or constant data (the
// F-series) is caught immediately if it changes a value, rather than at a
// capture gate.
//
// TO REGENERATE DELIBERATELY (only when a value legitimately changed):
//   node docs/code-health/evidence/2026-08-21-elegance-run-01/s02/generate-snapshot.mjs
// Then record the before/after in the run ledger. See the re-baselining
// protocol in docs/code-health/evidence/2026-08-21-elegance-run-01/c01/
// limitations.md §10 (this fixture follows the same convention) and this
// generator's own header. Do NOT hand-edit the assertions below to make them
// pass — regenerate, or transcription error creeps back in.

import assert from 'node:assert/strict';
import { SYMBOLS, VIEW_BOX, buildSymbol, signature } from '../../journey/symbols.js';
import crypto from 'node:crypto';

function sha256(s) { return crypto.createHash('sha256').update(s, 'utf8').digest('hex'); }

// Minimal DOM shim — see the generator's header for why this is sufficient
// for buildSymbol()/signature() (they touch no other DOM surface).
function createElementNS(_ns, tag) {
  return {
    tagName: tag,
    _attrs: {},
    children: [],
    setAttribute(k, v) { this._attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this._attrs, k) ? this._attrs[k] : null; },
    appendChild(child) { this.children.push(child); },
  };
}
const savedDocument = globalThis.document;
globalThis.document = { createElementNS };

assert.equal(VIEW_BOX, "0 0 22 22", '[symbols fixture] VIEW_BOX drifted');
// Re-recorded 2026-08-30. `equip` used to be LAST because it was the one mark
// with no chapter behind it and rode along explicitly after the schema-derived
// set (journey/symbols/data.js said so, at length). Equip is a chapter now, so
// the mark arrives through the same map as every other and sits where its
// chapter sits — between `inspire` and `connect`. The SET is unchanged; only
// the order moved, and it moved because the explicit ride-along was deleted.
assert.deepEqual(Object.keys(SYMBOLS), [
  "mission",
  "inspire",
  "equip",
  "connect",
  "owned",
  "final",
  "manifesto",
  "menu"
], '[symbols fixture] SYMBOLS key set/order drifted');

assert.deepEqual(
  { name: buildSymbol.name, length: buildSymbol.length },
  {
  "name": "buildSymbol",
  "length": 1
},
  '[symbols fixture] buildSymbol signature drifted',
);
assert.deepEqual(
  { name: signature.name, length: signature.length },
  {
  "name": "signature",
  "length": 1
},
  '[symbols fixture] signature() signature drifted',
);

const EXPECTED = [
  {
    "id": "mission",
    "label": "the specimen, whole",
    "partCount": 1,
    "svgClass": "j-sym j-sym-mission",
    "svgViewBox": "0 0 22 22",
    "svgAriaHidden": "true",
    "svgFocusable": "false",
    "childCount": 1,
    "signature": "p:M3 10 Q11 -1 19 10 Z M11 10 V19",
    "signatureSha256": "10c78cb09087c60b64e9392e3ce19466416518481f1ab811b0c8c62b02c0e32a"
  },
  {
    "id": "inspire",
    "label": "the cap releasing",
    "partCount": 4,
    "svgClass": "j-sym j-sym-inspire",
    "svgViewBox": "0 0 22 22",
    "svgAriaHidden": "true",
    "svgFocusable": "false",
    "childCount": 4,
    "signature": "p:M2 7 Q8 7.5 14 14 Q9 16 2 16|c:16.5,11.5,1.1|c:15,7.5,1|c:19.4,5,0.86",
    "signatureSha256": "b8843792fcf5ecec9d12fd61cdf5a95dae1d903b2ebc03b23419cd937f40db9d"
  },
  {
    "id": "equip",
    "label": "the cap from beneath",
    "partCount": 1,
    "svgClass": "j-sym j-sym-equip",
    "svgViewBox": "0 0 22 22",
    "svgAriaHidden": "true",
    "svgFocusable": "false",
    "childCount": 1,
    "signature": "p:M2 10 Q11 1 20 10 Q11 21 2 10 Z M11 15.5 V5.5 M11 15.5 L6 7 M11 15.5 L16 7",
    "signatureSha256": "1ef67ef1d975cea1f18b2a08c070883d5225a1023c7f5c54603461600e782523"
  },
  {
    "id": "connect",
    "label": "the ground network",
    "partCount": 5,
    "svgClass": "j-sym j-sym-connect",
    "svgViewBox": "0 0 22 22",
    "svgAriaHidden": "true",
    "svgFocusable": "false",
    "childCount": 5,
    "signature": "p:M2 16 L6.5 11 L12 15 L19 8 M6.5 11 L10 5.5 M12 15 L18.5 17|c:6.5,11,1.45|c:12,15,1.45|c:19,8,1.35|c:10,5.5,1.35",
    "signatureSha256": "3ccc4bc77c59c7da40e96ccf0e2b50f3e6bcf29bba765d598e0b34c8826399e2"
  },
  {
    "id": "owned",
    "label": "three roots sharing a stem",
    "partCount": 4,
    "svgClass": "j-sym j-sym-owned",
    "svgViewBox": "0 0 22 22",
    "svgAriaHidden": "true",
    "svgFocusable": "false",
    "childCount": 4,
    "signature": "p:M11 4 V17 M3 15 Q11 14 11 6 Q11 14 19 15|c:3,15,1.4|c:11,17,1.4|c:19,15,1.4",
    "signatureSha256": "28194ae585723ba698420c9bb77b7bed0b71dbe4d5c61b8204a30d3b95e46689"
  },
  {
    "id": "final",
    "label": "the field",
    "partCount": 1,
    "svgClass": "j-sym j-sym-final",
    "svgViewBox": "0 0 22 22",
    "svgAriaHidden": "true",
    "svgFocusable": "false",
    "childCount": 1,
    "signature": "p:M6.5 8 Q11 2 15.5 8 Z M11 8 V18 M1 13 Q4.5 8 8 13 Z M4.5 13 V18 M14 14 Q17.5 9 21 14 Z M17.5 14 V18",
    "signatureSha256": "cca25e8fc165818be78439b89773c3d5f8593861776ef7112132f2802fe4316d"
  },
  {
    "id": "manifesto",
    "label": "the colony from above",
    "partCount": 4,
    "svgClass": "j-sym j-sym-manifesto",
    "svgViewBox": "0 0 22 22",
    "svgAriaHidden": "true",
    "svgFocusable": "false",
    "childCount": 4,
    "signature": "p:M6 11 A4.6 4.6 0 1 0 15.2 11 A4.6 4.6 0 1 0 6 11 Z M14 4.5 A2.5 2.5 0 1 0 19 4.5 A2.5 2.5 0 1 0 14 4.5 Z M14.5 17.5 A2.1 2.1 0 1 0 18.7 17.5 A2.1 2.1 0 1 0 14.5 17.5 Z|c:3,11.5,1.45|c:7,4,1.1|c:8,18.5,1.15",
    "signatureSha256": "b9002e9e10592850822fb696a98cca0f1cc05a81c76992a96ccba59a8122c040"
  },
  {
    "id": "menu",
    "label": "the contents",
    "partCount": 1,
    "svgClass": "j-sym j-sym-menu",
    "svgViewBox": "0 0 22 22",
    "svgAriaHidden": "true",
    "svgFocusable": "false",
    "childCount": 1,
    "signature": "p:M3 8 H19 M3 14 H19",
    "signatureSha256": "4abb906971bb894c07248537ab3c6c6fa770a3c69771eec8e1e9705ea6fdfcef"
  }
];

for (const exp of EXPECTED) {
  const svg = buildSymbol(exp.id);
  const sig = signature(svg);
  assert.equal(SYMBOLS[exp.id].label, exp.label, `[symbols fixture] ${exp.id} label drifted`);
  assert.equal(SYMBOLS[exp.id].parts.length, exp.partCount, `[symbols fixture] ${exp.id} part count drifted`);
  assert.equal(svg._attrs.class, exp.svgClass, `[symbols fixture] ${exp.id} built class drifted`);
  assert.equal(svg._attrs.viewBox, exp.svgViewBox, `[symbols fixture] ${exp.id} built viewBox drifted`);
  assert.equal(svg._attrs['aria-hidden'], exp.svgAriaHidden, `[symbols fixture] ${exp.id} aria-hidden drifted`);
  assert.equal(svg._attrs.focusable, exp.svgFocusable, `[symbols fixture] ${exp.id} focusable drifted`);
  assert.equal(svg.children.length, exp.childCount, `[symbols fixture] ${exp.id} child count drifted`);
  assert.equal(sig, exp.signature, `[symbols fixture] ${exp.id} geometry signature (exact source) drifted`);
  assert.equal(sha256(sig), exp.signatureSha256, `[symbols fixture] ${exp.id} geometry SHA-256 drifted`);
}

// buildSymbol() on an id with no SYMBOL_DEFINITIONS entry: early-return branch.
const unknownSvg = buildSymbol('__unknown_symbol_id__');
assert.equal(unknownSvg._attrs.class, "j-sym j-sym-__unknown_symbol_id__",
  '[symbols fixture] buildSymbol() unknown-id class drifted');
assert.equal(unknownSvg._attrs.viewBox, "0 0 22 22",
  '[symbols fixture] buildSymbol() unknown-id viewBox drifted');
assert.equal(unknownSvg.children.length, 0,
  '[symbols fixture] buildSymbol() unknown-id child count drifted (spec undefined branch)');

globalThis.document = savedDocument;

console.log('symbols compat fixture: ok');
