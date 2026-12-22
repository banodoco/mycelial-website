import * as THREE from 'three';

/** Runtime remixes and single-photo updates need the texture immediately. */
export function makePortraitAtlas(cells, columns, cellSize, draw, specs, existing = null) {
  const job = paintPortraitAtlas(cells, columns, cellSize, draw, specs, existing);
  let step;
  do { step = job.next(); } while (!step.done);
  return step.value;
}

/** Give chapter preparation a checkpoint per cell. Publish only a finished sheet. */
export function* paintPortraitAtlas(cells, columns, cellSize, draw, specs, existing = null) {
  const canvas = existing?.image ?? document.createElement('canvas');
  if (!existing) {
    canvas.width = columns * cellSize;
    canvas.height = Math.ceil(cells / columns) * cellSize;
  }
  /* PAINTED ON THE CPU, NOT THE GPU (2026-10-04 — load lag). An accelerated
     2D canvas rasterises its draw calls in the GPU process, on the same
     thread every WebGL context's commands wait behind: this atlas — a few
     thousand gradient, image and composite calls over a 2048-px sheet —
     was a single 60 ms GPU task in the middle of the cold load, the one
     dropped frame left in the load prelude's worker. `willReadFrequently`
     is the standard way to ask for a CPU-backed canvas. The page thread
     paints the cells and the GPU receives only the finished texture. */
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  context.clearRect(0, 0, canvas.width, canvas.height);
  for (let index = 0; index < cells; index++) {
    if (specs[index] == null) continue;
    draw(
      context,
      (index % columns) * cellSize,
      Math.floor(index / columns) * cellSize,
      cellSize,
      specs[index],
    );
    yield;
  }
  if (existing) {
    existing.needsUpdate = true;
    return existing;
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}
