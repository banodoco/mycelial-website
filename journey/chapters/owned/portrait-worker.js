// One job per worker. Transfer finished RGBA8 rows in texture order so
// uploading a sheet doesn't flip and unpremultiply a canvas on the UI thread.
import { createCellPainter, packFace, readPortraitRows } from './portrait-cells.js';
import { drawBust, drawPhotoCell } from './portrait-paint.js';

self.onmessage = ({ data }) => {
  if (!data.blob) return prepare(data);
  // Decode the original compressed bytes here. A missing decoder, refused
  // readback or allocation failure hands control back to the cell painter.
  Promise.resolve().then(() => createImageBitmap(data.blob))
    .then(sheet => prepare({ ...data, sheet }))
    .catch(() => self.postMessage(null));
};

function prepare({ columns, cell, busts, photos, hover, sheet }) {
  // Only for the current deal, after the next remix is ready. This cache
  // never allocates a GPU texture and is optional on constrained browsers.
  if (hover) {
    const canvas = new OffscreenCanvas(cell, 2 * cell);
    const faces = [], buffers = [];
    let remaining = 8 * 1024 * 1024;
    try {
      const scratch = new Uint32Array(cell * cell);
      for (const spec of hover) {
        spec.img = sheet;
        createCellPainter(canvas, 2, 1, cell, drawPhotoCell, [spec, spec]).finish();
        const pixels = readPortraitRows(canvas.getContext('2d'), 0, cell, 1, 2);
        const face = packFace(new Uint32Array(pixels.buffer), cell, scratch);
        if (!face) break;
        const { spans, colors, pin } = face;
        remaining -= spans.byteLength + colors.byteLength + pin.byteLength;
        if (remaining < 0) break;
        faces.push(face);
        buffers.push(spans.buffer, colors.buffer, pin.buffer);
      }
    } finally {
      sheet.close();
      canvas.width = canvas.height = 0;
    }
    self.postMessage(faces, buffers);
    return;
  }
  function paint(specs, draw, source) {
    const canvas = new OffscreenCanvas(columns * cell, Math.ceil(specs.length / columns) * cell);
    const { width, height } = canvas;
    let pixels;
    try {
      createCellPainter(canvas, specs.length, columns, cell, draw, specs).finish();
      pixels = readPortraitRows(canvas.getContext('2d'), 0, cell, columns, specs.length);
    } finally {
      source?.close();
      canvas.width = canvas.height = 0;
    }
    const stride = width * 4;
    const row = new Uint8ClampedArray(stride);
    for (let top = 0, bottom = pixels.length - stride; top < bottom; top += stride, bottom -= stride) {
      row.set(pixels.subarray(top, top + stride));
      pixels.copyWithin(top, bottom, bottom + stride);
      pixels.set(row, bottom);
    }
    self.postMessage({ width, height, bytes: pixels.buffer }, [pixels.buffer]);
  }
  if (busts) paint(busts, drawBust);
  if (photos) {
    for (const spec of photos) spec.img = sheet;
    paint(photos, drawPhotoCell, sheet);
  }
}
