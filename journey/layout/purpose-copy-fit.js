import { settledPurposeRowMarks } from './rail-geometry.js';
import { innerSize } from '../../visible-viewport.js';

// These faces are exclusive to the preview cards (cards/cards.css). Their
// rest-time loads can finish mid-flight without changing either reading box.
const CARD_FACES = new Set(['eubergine', 'geosans light', 'pilowlava', 'monoton', 'sixtyfour', 'rubik glitch']);

function cardFace(face) {
  const family = face?.family;
  return typeof family === 'string'
    && CARD_FACES.has(family.trim().replace(/^(['"])(.*)\1$/, '$2').toLowerCase());
}

/** Skip only a positively identified, nonempty card-only batch. Unknown,
 * synthetic and mixed loadingdone events still invalidate the copy. */
export function copyFontListener(refit) {
  return event => {
    const faces = event?.fontfaces;
    if (Array.isArray(faces) && faces.length && faces.every(cardFace)) return;
    refit();
  };
}

/** Preserve Purpose's type and bottom-left seat, lifting only the ink that
 * would meet the settled navigator. No animation-frame geometry is read. */
export function createPurposeCopyFit(block) {
  let lastWidth = -1, lastHeight = -1;
  return function fit(force = false) {
    if (!block) return;
    const { width: w, height: h } = innerSize();
    // Relevant faces force a fit via ui.js. A document-wide loading status
    // change alone says nothing about the metrics of these lines.
    if (!force && w === lastWidth && h === lastHeight) return;
    lastWidth = w;
    lastHeight = h;
    block.style.removeProperty('--purpose-copy-lift');
    block.style.removeProperty('--purpose-copy-measure');
    if (w <= 620 && h > w) {
      const branch = settledPurposeRowMarks(w, h).find(mark => mark.chapter === 'manifesto');
      const sub = block.querySelector('.j-sub'), style = getComputedStyle(block);
      const left = parseFloat(style.paddingLeft);
      // Only lines beside the branch need its narrow pocket. Earlier lines
      // can use the full measure, keeping this invitation to four lines.
      // Compare local ink against the settled bottom seat, never the entry
      // animation's transient transform.
      const range = document.createRange(); range.selectNodeContents(sub);
      const rect = sub.getBoundingClientRect();
      const top = h - parseFloat(style.bottom) - block.offsetHeight + sub.offsetTop;
      const meetsBranch = [...range.getClientRects()].some(line =>
        top + line.bottom - rect.top > branch.y - branch.radius - 8
        && top + line.top - rect.top < branch.y + branch.radius + 8
        && line.right > branch.x - branch.radius - 20);
      if (meetsBranch) block.style.setProperty('--purpose-copy-measure', `${Math.floor(branch.x - branch.radius - left - 20)}px`);
      return;
    }
    if (w <= 900) return;
    const marks = settledPurposeRowMarks(w, h);
    const footprints = marks.map(mark => ({ left: mark.x - mark.radius,
      right: mark.x + mark.radius, top: mark.y - mark.radius }));
    // Label dimensions and local offsets are intrinsic layout, unaffected by
    // the travelling ancestor transforms. Place them on the settled child
    // centres, so the words reserve space before the fork unfolds.
    for (const mark of marks.filter(mark => mark.chapter)) {
      const label = document.querySelector(`.j-rail-purpose-${mark.chapter} .j-rail-name`);
      const item = label?.offsetParent;
      if (!item) continue;
      const matrix = new DOMMatrixReadOnly(getComputedStyle(label).transform);
      const left = mark.x - item.offsetWidth / 2 + label.offsetLeft + matrix.m41;
      footprints.push({ left, right: left + label.offsetWidth,
        top: mark.y - item.offsetHeight / 2 + label.offsetTop + matrix.m42 });
    }
    let lift = 0;
    for (const element of block.querySelectorAll('.j-h, .j-sub, .j-actions')) {
      const range = document.createRange();
      range.selectNodeContents(element);
      for (const rect of range.getClientRects()) {
        for (const footprint of footprints) {
          if (rect.right < footprint.left - 12 || rect.left > footprint.right + 12) continue;
          lift = Math.max(lift, rect.bottom - (footprint.top - 30));
        }
      }
    }
    block.style.setProperty('--purpose-copy-lift', `${Math.ceil(lift)}px`);
  };
}
