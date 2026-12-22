import assert from 'node:assert/strict';
import { createHotspotFrame } from '../journey/ui/hotspot-frame.js';

let textTop, blockTop;
const heading = { getBoundingClientRect: () => ({ top: textTop }) };
const block = {
  style: { visibility: 'visible' },
  classList: { contains: name => name === 'pos-bottom' },
  querySelector: selector => selector === '.j-h' ? heading : null,
  getBoundingClientRect: () => ({
    left: 40, right: window.innerWidth - 40, top: blockTop, bottom: blockTop + 180,
  }),
};
globalThis.getComputedStyle = () => ({ paddingTop: '25px', paddingBottom: '25px' });
const btn = {
  offsetWidth: 100, offsetHeight: 24,
  style: { setProperty() {}, removeProperty() {} },
  classList: { toggle() {} }, setAttribute() {}, removeAttribute() {},
};
const chip = {
  id: 'artcompute', chapter: 'inspire', iconTab: true, btn,
  reveal: () => 1, revealDirect: true, revealBand: { lo: -1, hi: 2 },
  world: () => ({ clone() { return this; } }), a: 0, hitR: 0, armAt: null,
};
const frame = createHotspotFrame({
  hotspots: [chip], blocks: { inspire: block }, sheetQuery: { matches: false },
});

function paint(y) {
  frame.measure();
  frame.place({
    chapterId: chip.chapter, p: 0.2, dt: 0, now: 0, copyEase: () => 1, excluded: new Set(),
    geom: { project: () => ({ x: 0, y: 1 - 2 * y / window.innerHeight, z: 0 }) },
  });
}

function checkVisible(y, expected) {
  paint(y);
  assert.equal(chip.sup, false);
  assert.equal(Number(btn.style.opacity), 1);
  assert.equal(btn.tabIndex, 0);
  assert.equal(btn.style.transform, `translate(${window.innerWidth / 2 + 11 - 50}px, ${expected.toFixed(1)}px)`);
}

for (const [width, height, top, y] of [
  [1280, 570, 283, 276.1], [800, 570, 291, 276.1], [390, 500, 263, 243],
  [700, 570, 296, 276.1], [390, 520, 283, 253],
  [1440, 900, 590, 436], [1280, 800, 490, 388], [390, 844, 580, 410],
]) {
  globalThis.window = { innerWidth: width, innerHeight: height };
  blockTop = top - 25;
  textTop = top;
  checkVisible(y, Math.min(y, top - 22));
}

// Neither the heading's arrival transform nor a translated block triggers resize.
blockTop = 260;
textTop = 290;
checkVisible(300, 268);
textTop = 285;
checkVisible(300, 263);
paint(370);
assert.equal(chip.sup, true);
assert.equal(Number(btn.style.opacity), 0);
assert.equal(btn.tabIndex, -1);
checkVisible(280, 263); // recover even inside the old 26px suppression margin
blockTop = 21;
textTop = 46;
checkVisible(60, 24);
blockTop = 20;
textTop = 45;
paint(60);
assert.equal(chip.sup, true, 'no room for the pill above the heading');
console.log('Hotspot copy clearance passed');
