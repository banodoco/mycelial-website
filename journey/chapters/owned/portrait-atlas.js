import * as THREE from 'three';
import { createCellPainter, readPortraitRows, unpackFace } from './portrait-cells.js';

/** Paints cells in index order and returns the configured GPU canvas texture. */
export function makePortraitAtlas(cells, columns, cellSize, draw, specs, existing = null, previous = null) {
  const painter = createAtlasPainter(cells, columns, cellSize, draw, specs, existing, previous);
  return painter.finish();
}

// Retain the chapter generator's per-cell checkpoints when the warm worker
// is unavailable or hasn't completed the matching set of silhouettes yet.
export function* paintPortraitAtlas(cells, columns, cellSize, draw, specs, existing = null) {
  const painter = createAtlasPainter(cells, columns, cellSize, draw, specs, existing);
  try {
    while (!painter.step()) yield;
    return painter.finish();
  } catch (error) {
    painter.cancel();
    throw error;
  }
}

// Keep the canvas private until the last cell. A foreground press can
// complete the same work immediately, without repainting earlier cells.
export function createAtlasPainter(cells, columns, cellSize, draw, specs, existing = null, previous = null) {
  const canvas = existing?.image ?? document.createElement('canvas');
  if (!existing) {
    canvas.width = columns * cellSize;
    canvas.height = Math.ceil(cells / columns) * cellSize;
  }
  const cellsPainter = createCellPainter(canvas, cells, columns, cellSize, draw, specs, existing && previous);
  // Only an incremental painter crosses idle periods. A restored 2D
  // context has already lost the earlier cells, even when it is live now.
  let watching = false, lost = false;
  const invalidate = () => { lost = true; };
  function step() {
    if (!watching) {
      canvas.addEventListener?.('contextlost', invalidate);
      watching = true;
    }
    if (lost || cellsPainter.isContextLost()) throw new Error('portrait canvas lost');
    return cellsPainter.step();
  }
  function stopWatching() {
    if (watching) canvas.removeEventListener?.('contextlost', invalidate);
  }
  function finish() {
    stopWatching();
    if (lost) throw new Error('portrait canvas lost');
    cellsPainter.finish();
    if (watching && cellsPainter.isContextLost()) throw new Error('portrait canvas lost');
    if (existing) {
      existing.needsUpdate = true;
      return existing;
    }
    return atlasTexture(canvas);
  }
  return { step, finish, cancel() { stopWatching(); canvas.width = canvas.height = 0; } };
}

function configureAtlas(texture) {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

function atlasTexture(canvas) {
  return configureAtlas(new THREE.CanvasTexture(canvas));
}

// The painter already flipped the rows. A DataTexture keeps their straight
// alpha, sRGB and original dimensions, including after context restoration.
export function atlasFromRows({ bytes, width, height }) {
  if (!(bytes instanceof ArrayBuffer) || !width || !height || bytes.byteLength !== width * height * 4) {
    throw new Error('incomplete portrait sheet');
  }
  const texture = new THREE.DataTexture(new Uint8Array(bytes), width, height);
  texture.needsUpdate = true;
  return configureAtlas(texture);
}

// Hover and pinning are synchronous. Share one scratch canvas across the
// outgoing and incoming deals. Each texture owns its own two rows, so a
// change to one face does not need to read back or regrade its neighbour.
export function createHoverPainter(cell, draw) {
  const stride = cell * 4, faceBytes = cell * stride;
  let canvas, readback = true;
  function release() {
    if (canvas) canvas.width = canvas.height = 0;
    canvas = null;
  }
  function paint(pair, existing, previous, cached) {
    if (readback) {
      try {
        if (!cached && !canvas) {
          canvas = document.createElement('canvas');
          canvas.width = cell;
          canvas.height = cell * 2;
        }
        if (!cached) createCellPainter(canvas, 2, 1, cell, draw, pair, previous).finish();
        const target = existing?.image.data ?? new Uint8Array(2 * faceBytes);
        for (let i = 0; i < 2; i++) {
          if (previous && pair[i] === previous[i]) continue;
          const offset = (1 - i) * faceBytes;
          if (!pair[i]) {
            target.fill(0, offset, offset + faceBytes);
            continue;
          }
          if (cached) {
            unpackFace(cached[i], new Uint32Array(target.buffer, offset, cell * cell), i === 1);
            continue;
          }
          const pixels = readPortraitRows(canvas.getContext('2d'), i * cell, cell, 1, 1);
          for (let from = 0, to = offset + faceBytes - stride; from < faceBytes; from += stride, to -= stride) {
            target.set(pixels.subarray(from, from + stride), to);
          }
        }
        if (!existing) return atlasFromRows({ bytes: target.buffer, width: cell, height: cell * 2 });
        existing.needsUpdate = true;
        return existing;
      } catch {
        // A browser may block canvas reads while still supporting uploads.
        readback = false;
        release();
      }
    }
    const reuse = existing?.isCanvasTexture;
    try {
      return makePortraitAtlas(2, 1, cell, draw, pair, reuse ? existing : null, reuse ? previous : null);
    } catch {
      // Even the fallback canvas can be unavailable under memory pressure.
      // The material can continue to show its correctly dealt resting photo.
      return null;
    }
  }
  return { paint, release, get canCache() { return readback; } };
}
