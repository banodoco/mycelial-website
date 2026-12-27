import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium } from 'playwright-core';

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  ['/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);

test('offscreen busts and photos retain the foreground painter’s orientation, colours and masks', async t => {
  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage();
  // Use only local files, but load native modules in the worker just as the
  // browser will. Import maps are available in the window only.
  const base = 'http://localhost/';
  let spriteRequests = 0;
  await page.context().route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith('blob:' + base)) return route.continue();
    if (url === base) return route.fulfill({ contentType: 'text/html', body:
      '<!doctype html><script type="importmap">{"imports":{"three":"/vendor/three/three.module.js"}}</script>' });
    const path = new URL(url).pathname.slice(1);
    if (url.startsWith(base) && /^(journey\/chapters\/owned\/portrait-[a-z-]+\.js|journey\/lib\/rng\.js|page-error\.js|vendor\/three\/three\.module\.js|assets\/contributor-portraits\/(?:profile-sprite\.jpg|manifest\.js))$/.test(path)) {
      if (path.endsWith('.jpg')) spriteRequests++;
      return route.fulfill({ path });
    }
    return route.abort();
  });
  await page.goto(base);
  const result = await page.evaluate(async () => {
    const path = '/journey/chapters/owned/';
    const { warmOffThread } = await import(path + 'portrait-warm.js');
    const { drawBust, drawPhotoCell, HOVER_GRADE } = await import(path + 'portrait-paint.js');
    const { makePortraitAtlas, createHoverPainter } = await import(path + 'portrait-atlas.js');
    const { loadPortraitSprite } = await import(path + 'portrait-photo-loader.js');
    const { sheet: source, blob } = await loadPortraitSprite(10000, true);
    if (!blob?.size || !source.naturalWidth) throw Error('missing compressed or foreground source');
    const busts = [131, 10104, 37, 800];
    const photos = busts.map((seed, i) => ({
      sx: i * 96, sy: 0, sw: 96, sh: 96, bustSeed: seed, seed,
      exposure: .9 + .04 * i, warmth: .15 * i, mirror: false,
    }));
    const painted = {};
    const create = window.createImageBitmap;
    window.createImageBitmap = () => { throw Error('bitmap copy on the main thread'); };
    await new Promise((resolve, reject) => {
      warmOffThread({ columns: 2, cell: 256, busts, photos, source: blob }, (key, texture, done) => {
        painted[key] = texture;
        if (done) resolve();
      }, () => reject(Error('worker failed')));
    });
    window.createImageBitmap = create;
    const fromImage = await new Promise((resolve, reject) => {
      warmOffThread({ columns: 2, cell: 256, photos, source }, (_, texture) => resolve(texture),
        () => reject(Error('image fallback failed')));
    });
    const bytes = fromImage.image.data;
    if (!painted.photo.image.data.every((byte, i) => byte === bytes[i])) throw Error('worker JPEG colours changed');
    fromImage.dispose();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    function pixels(texture) {
      g.fillStyle = '#100a04';
      g.fillRect(0, 0, 512, 512);
      if (texture.isDataTexture) {
        const { data, width, height } = texture.image;
        const copy = document.createElement('canvas');
        copy.width = width;
        copy.height = height;
        const pixels = new ImageData(new Uint8ClampedArray(data.buffer), width, height);
        copy.getContext('2d').putImageData(pixels, 0, 0);
        g.save();
        if (!texture.flipY) { g.translate(0, height); g.scale(1, -1); }
        g.drawImage(copy, 0, 0);
        g.restore();
      } else g.drawImage(texture.image, 0, 0);
      texture.dispose();
      return g.getImageData(0, 0, 512, 512).data;
    }
    const sheets = ['bust', 'photo'].map(key => {
      const expected = pixels(key === 'bust' ? makePortraitAtlas(4, 2, 256, drawBust, busts)
        : makePortraitAtlas(4, 2, 256, drawPhotoCell, photos.map(s => ({ ...s, img: source }))));
      const actual = pixels(painted[key]);
      let total = 0, max = 0;
      for (let i = 0; i < expected.length; i++) {
        const delta = Math.abs(expected[i] - actual[i]);
        total += delta;
        max = Math.max(max, delta);
      }
      return { key, mean: total / expected.length, max };
    });
    // Keep each 512px face at its own coordinates. Copying an equal face
    // from the other row changes some antialiased edge pixels.
    const specs = photos.map(s => ({ ...s, img: source, grade: HOVER_GRADE }));
    const warm = task => new Promise((resolve, reject) => {
      warmOffThread({ cell: 512, columns: 1, source, ...task }, (_, result) => resolve(result),
        () => reject(Error('hover warmup failed')));
    });
    const cold = specs.map(s => ({ ...s, img: null }));
    const cached = await warm({ hover: cold, source: blob });
    const cacheBytes = cached.reduce((n, face) => n + face.spans.byteLength + face.colors.byteLength + face.pin.byteLength, 0);
    const warmPainter = createHoverPainter(512, () => { throw Error('repainted a cached face'); });
    let warmSheet, cachedPair;
    for (const [a, b] of [[0, 0], [1, 0], [2, 1], [3, 2], [-1, 3]]) {
      const pair = [specs[a], specs[b]];
      warmSheet = warmPainter.paint(pair, warmSheet, cachedPair, [cached[a], cached[b]]);
      cachedPair = pair;
      const image = warmSheet.image.data;
      const sample = await warm({ photos: [cold[Math.max(0, a)], cold[b]] });
      for (let i = 0; i < image.length; i++) {
        const expected = a === -1 && i >= image.length / 2 ? 0 : sample.image.data[i];
        if (image[i] !== expected) throw Error('cached hover or pin differs at byte ' + i);
      }
      sample.dispose();
    }
    warmSheet.dispose();
    warmPainter.release();
    let active = null, previous = null, incoming = null, other = null;
    let draws = 0, differences = 0;
    function paint(...args) { draws++; drawPhotoCell(...args); }
    const painter = createHoverPainter(512, paint);
    function compare(texture, pair) {
      const fresh = makePortraitAtlas(2, 1, 512, drawPhotoCell, pair);
      const ref = fresh.image.getContext('2d').getImageData(0, 0, 512, 1024).data;
      if (!texture.isDataTexture || texture.flipY) throw Error('expected upload-order bytes');
      const pixels = texture.image.data;
      for (let y = 0; y < 1024; y++) {
        const from = (1023 - y) * 2048, to = y * 2048;
        for (let x = 0; x < 2048; x++) if (pixels[from + x] !== ref[to + x]) differences++;
      }
      fresh.dispose();
    }
    for (const [hover, selected] of [[0, -1], [0, 0], [-1, 0], [1, 0], [1, 2], [3, -1]]) {
      const pair = [specs[hover], specs[selected]];
      const before = active;
      active = painter.paint(pair, active, previous);
      if (before && before !== active) throw Error('hover sheet replaced');
      previous = pair;
      const next = [specs[2], specs[3]];
      incoming = painter.paint(next, incoming, other);
      other = next;
      compare(active, pair);
      compare(incoming, next);
    }
    // A denied read during a later interaction must not reuse a partially
    // updated buffer, including on the other side of a swap.
    const original = CanvasRenderingContext2D.prototype.getImageData;
    const priorDraws = draws;
    let fallback, blank;
    try {
      CanvasRenderingContext2D.prototype.getImageData = () => { throw Error('blocked'); };
      const a = painter.paint([specs[1], specs[3]], active, previous);
      const b = painter.paint([specs[3], specs[0]], incoming, other);
      fallback = a.isCanvasTexture && b.isCanvasTexture && a !== b;
      a.dispose(); b.dispose();
      CanvasRenderingContext2D.prototype.getImageData = (x, y, w, h) => new ImageData(w, h);
      const silent = createHoverPainter(512, paint);
      const sheet = silent.paint([specs[1], specs[3]]);
      blank = sheet.isCanvasTexture && !silent.canCache;
      sheet.dispose();
      silent.release();
    } finally { CanvasRenderingContext2D.prototype.getImageData = original; }
    painter.release();
    incoming.dispose();
    active.dispose();
    return { sheets, draws: priorDraws, differences, fallback, blank, cacheBytes };
  });
  // Chromium rasterizes a few antialiased edge pixels differently between
  // canvas types. Compare composited pixels, including transparent edges.
  for (const sheet of result.sheets) assert.ok(sheet.mean < .5 && sheet.max <= 16, JSON.stringify(sheet));
  assert.equal(result.draws, 7);
  assert.equal(result.differences, 0);
  assert.equal(result.fallback, true);
  assert.equal(result.blank, true);
  assert.ok(result.cacheBytes > 0 && result.cacheBytes < 2 * 1024 * 1024);
  assert.equal(spriteRequests, 1, 'one download serves both the background and live painters');

  const recovery = await page.evaluate(async () => {
    const { loadPortraitSprite } = await import('/journey/chapters/owned/portrait-photo-loader.js');
    const fetch = window.fetch;
    try {
      window.fetch = () => Promise.reject(new Error('blocked fetch'));
      const { sheet, blob } = await loadPortraitSprite(10000, true);
      let aborted = false, timedOut = false;
      window.fetch = (_, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => {
        aborted = true;
        reject(signal.reason);
      }));
      try { await loadPortraitSprite(20, true); } catch (e) { timedOut = /timed out/.test(e.message); }
      return { direct: !!sheet.naturalWidth && !blob, aborted, timedOut };
    } finally { window.fetch = fetch; }
  });
  assert.deepEqual(recovery, { direct: true, aborted: true, timedOut: true });
  assert.equal(spriteRequests, 2, 'a timed-out fetch cannot start a second request');
  const invalid = await page.evaluate(async () => {
    const { loadPortraitSprite } = await import('/journey/chapters/owned/portrait-photo-loader.js');
    const { fetch } = window, { revokeObjectURL } = URL;
    let revoked = 0;
    try {
      window.fetch = async () => new Response(new Blob(['invalid'], { type: 'image/jpeg' }));
      URL.revokeObjectURL = url => { revoked++; revokeObjectURL.call(URL, url); };
      const { sheet, blob } = await loadPortraitSprite(10000, true);
      return { direct: !!sheet.naturalWidth && !blob, revoked };
    } finally { window.fetch = fetch; URL.revokeObjectURL = revokeObjectURL; }
  });
  assert.deepEqual(invalid, { direct: true, revoked: 1 }, 'a refused blob URL is released before retrying the image directly');
});
