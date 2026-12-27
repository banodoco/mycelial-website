// Draw the same cells in the same order on a regular or offscreen canvas.
export function createCellPainter(canvas, cells, columns, cellSize, draw, specs, previous = null) {
  /* PAINTED ON THE CPU, NOT THE GPU (2026-10-04 — load lag). An accelerated
     2D canvas rasterises its draw calls in the GPU process, on the same
     thread every WebGL context's commands wait behind: this atlas — a few
     thousand gradient, image and composite calls over a 2048-px sheet —
     was a single 60 ms GPU task in the middle of the cold load, the one
     dropped frame left in the load prelude's worker. `willReadFrequently`
     is the standard way to ask for a CPU-backed canvas: the painting now
     costs the page's own thread, which nothing on screen depends on while
     it runs, and the GPU only ever sees the finished sheet as a texture
     upload. */
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  if (!previous) context.clearRect(0, 0, canvas.width, canvas.height);
  let index = 0;
  function step() {
    const i = index++;
    if (previous && previous[i] === specs[i]) return index >= cells;
    const x = (i % columns) * cellSize, y = Math.floor(i / columns) * cellSize;
    if (previous) context.clearRect(x, y, cellSize, cellSize);
    if (specs[i] != null) draw(context, x, y, cellSize, specs[i]);
    return index >= cells;
  }
  return {
    step,
    finish() { while (index < cells) step(); },
    isContextLost: () => context.isContextLost?.() === true,
  };
}

// A lost canvas or blocked read can yield the right number of bytes and
// still return a blank image. Each bust and photo has a solid centre and
// clear corners. Check both before using the rows in place of the canvas.
export function readPortraitRows(context, y, cell, columns, count) {
  const width = cell * columns, height = cell * Math.ceil(count / columns);
  const pixels = context.getImageData(0, y, width, height).data;
  if (pixels.length !== width * height * 4 || context.isContextLost?.()) throw new Error('incomplete portrait');
  const centre = 4 * (width + 1) * Math.floor(cell / 2);
  for (let i = 0; i < count; i++) {
    const alpha = 4 * cell * (Math.floor(i / columns) * width + i % columns) + 3;
    if (pixels[alpha] >= 8 || pixels[alpha + centre] <= 200) throw new Error('invalid portrait mask');
  }
  return pixels;
}

// Each 512px face is mostly transparent. Keep only the occupied span of
// each scanline, in WebGL row order. Painting at the second y coordinate
// can change antialiasing at a few edge pixels. Record those too, so both
// hover and selection retain their own exact raster.
export function packFace(pixels, cell, rgba = new Uint32Array(cell * cell)) {
  const size = cell * cell;
  const spans = new Uint16Array(cell * 2);
  const changes = [];
  let count = 0;
  for (let y = 0; y < cell; y++) {
    const from = (cell - 1 - y) * cell;
    let left = cell, end = 0;
    for (let x = 0; x < cell; x++) {
      const hover = pixels[from + x], pin = pixels[from + size + x];
      if (hover) { left = Math.min(left, x); end = x + 1; }
      if (hover !== pin) {
        // Do not grow an unbounded patch list on noisy canvas readback.
        if (changes.length >= 8192) return null;
        changes.push(y * cell + x, pin);
      }
    }
    if (!end) continue;
    spans[y * 2] = left;
    spans[y * 2 + 1] = end - left;
    rgba.set(pixels.subarray(from + left, from + end), count);
    count += end - left;
  }
  return { spans, colors: rgba.slice(0, count), pin: new Uint32Array(changes) };
}

export function unpackFace({ spans, colors, pin }, target, selected) {
  const cell = spans.length / 2;
  let start = 0;
  target.fill(0);
  for (let y = 0; y < cell; y++) {
    const n = spans[y * 2 + 1];
    if (!n) continue;
    target.set(colors.subarray(start, start + n), y * cell + spans[y * 2]);
    start += n;
  }
  if (selected) for (let i = 0; i < pin.length; i += 2) target[pin[i]] = pin[i + 1];
}
