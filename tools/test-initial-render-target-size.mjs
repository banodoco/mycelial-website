import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const organismSource = await readFile(join(root, 'organism/organism.js'), 'utf8');
const rendererSource = await readFile(join(root, 'organism/renderer.js'), 'utf8');

// Initial construction has two size spaces. Scene, post and TAA targets
// are physical drawing-buffer pixels; composer bookkeeping and
// bloom remain CSS pixels.
const composerConstruction = organismSource.indexOf('const composer = new SceneComposer');
const logicalSizeNormalization = organismSource.indexOf(
  'composer.setSize(_cssSize.width, _cssSize.height)');
const taaRegistration = organismSource.indexOf('composer.addPass(taaPass)');
assert.ok(composerConstruction >= 0
  && logicalSizeNormalization > composerConstruction
  && logicalSizeNormalization < taaRegistration,
'the composer logical CSS size must be normalized before TAA is registered');
for (const target of ['sceneTarget', 'composer.renderTarget1', 'composer.renderTarget2', 'taaPass']) {
  assert.ok(organismSource.indexOf(`${target}.setSize(_dbSize.width, _dbSize.height);`) > taaRegistration,
    `${target} must use integer drawing-buffer dimensions after pass registration`);
}
assert.match(organismSource,
  /const _cssSize = renderer\.getSize\(new THREE\.Vector2\(\)\);/,
  'initial logical sizing must come from the renderer');
assert.match(organismSource,
  /const _dbSize = renderer\.getDrawingBufferSize\(new THREE\.Vector2\(\)\);/,
  'initial physical sizing must come from the renderer drawing buffer');
assert.match(organismSource,
  /new THREE\.WebGLRenderTarget\([\s\S]{0,300}?_dbSize\.width, _dbSize\.height,/,
  'initial composer targets must be allocated at drawing-buffer dimensions');
assert.match(organismSource,
  /const taaPass = new TemporalAccumulatePass\(_dbSize\.width, _dbSize\.height\);/,
  'initial TAA history must be allocated at drawing-buffer dimensions');
assert.match(organismSource,
  /composer\.addPass\(bloom\);[\s\S]*?bloom\.setSize\(_cssSize\.width, _cssSize\.height\);/,
  'initial bloom sizing must match the CSS-pixel contract');

// The merged refactor owns subsequent sizing in createViewportSync. Assert the
// production wiring, including both callers: window resize and adaptive DPR.
const viewportStart = organismSource.indexOf('const viewport = createViewportSync({');
const viewportEnd = organismSource.indexOf('\n});', viewportStart);
assert.ok(viewportStart >= 0 && viewportEnd > viewportStart,
  'organism must construct the shared viewport synchronizer');
const viewportBlock = organismSource.slice(viewportStart, viewportEnd + 4);
for (const [pattern, message] of [
  [/sceneTarget\.setSize\(db\.width, db\.height\);/,
    'sceneTarget must take drawing-buffer dimensions'],
  [/composer\.renderTarget1\.setSize\(db\.width, db\.height\);/,
    'renderTarget1 must take drawing-buffer dimensions'],
  [/composer\.renderTarget2\.setSize\(db\.width, db\.height\);/,
    'renderTarget2 must take drawing-buffer dimensions'],
  [/taaPass\.setSize\(db\.width, db\.height\);/,
    'TAA must take drawing-buffer dimensions'],
  [/bloom\.setSize\(cssW, cssH\);/,
    'bloom must take CSS dimensions'],
  [/sceneTarget\.viewport\.set\(0, 0, w, h\);/,
    'only the active scene rectangle is drawn, anchored to the canvas origin'],
  [/_denseMats\) m\.uniforms\.uRes\.value\.set\(w, h\);/,
    'dense-line spacing must use the active viewport in physical pixels'],
]) {
  assert.match(viewportBlock, pattern, message);
}
assert.match(organismSource, /visibleViewport\.subscribe\(viewport\.resize\);/,
  'every change of the visible box (window resize included) must route through viewport.resize');
assert.match(organismSource,
  /createAdaptiveResolution\(\{[\s\S]*?syncSizes: viewport\.sync,/,
  'adaptive pixel-ratio changes must route through viewport.sync');
assert.match(organismSource, /viewport\.track\(next\)/,
  'a live resize must reach the camera and screen rectangle before the trim');
assert.match(organismSource, /const db = sceneTarget\.viewport;/,
  'projection jitter must use visible pixels, excluding spare storage');
assert.match(rendererSource,
  /renderer\.setSize\(w, h\);[\s\S]*?renderer\.getDrawingBufferSize\(physical\);[\s\S]*?onSize\(db, w, h\);/,
  'read authoritative physical dimensions after resizing the renderer');

// Load createViewportSync itself with its browser-only imports replaced by
// inert bindings. This exercises the refactored production function rather
// than duplicating its sequencing in the test.
const executableRendererSource = rendererSource
  .replace("import * as THREE from 'three';",
    'const THREE = { Vector2: class Vector2 { set(x, y) { this.x = x; this.y = y; return this; } } };')
  .replace("import { OrbitControls } from 'three/addons/controls/OrbitControls.js';",
    'class OrbitControls {}')
  .replace("import { createPixelRatioPolicy } from './performance.js';",
    'function createPixelRatioPolicy() { throw new Error("not used by viewport contract"); }')
  // the module's node behaviour: the stubbed window globals, read live
  .replace("import { visibleSize } from '../visible-viewport.js';",
    'const visibleSize = () => ({ width: globalThis.innerWidth, height: globalThis.innerHeight });');
const rendererModuleUrl = `data:text/javascript;base64,${Buffer.from(executableRendererSource).toString('base64')}`;
const { createViewportSync } = await import(rendererModuleUrl);

function sizeTarget() {
  return {
    width: 0,
    height: 0,
    calls: [],
    setSize(width, height) {
      this.width = width;
      this.height = height;
      this.calls.push([width, height]);
    },
  };
}

function vectorTarget() {
  return {
    x: 0,
    y: 0,
    calls: [],
    set(x, y) {
      this.x = x;
      this.y = y;
      this.calls.push([x, y]);
    },
  };
}

const originalWidth = globalThis.innerWidth;
const originalHeight = globalThis.innerHeight;
try {
  for (const initialDpr of [1, 2]) {
    globalThis.innerWidth = 1440;
    globalThis.innerHeight = 900;

    const renderer = {
      dpr: initialDpr,
      cssWidth: 0,
      cssHeight: 0,
      sizeWrites: 0,
      getSize(out) {
        return out.set(this.cssWidth, this.cssHeight);
      },
      setSize(width, height) {
        this.sizeWrites++;
        this.cssWidth = width;
        this.cssHeight = height;
      },
      getPixelRatio() { return this.dpr; },
      getDrawingBufferSize(out) {
        return out.set(Math.floor(this.cssWidth * this.dpr), Math.floor(this.cssHeight * this.dpr));
      },
    };
    const camera = {
      aspect: 0,
      projectionUpdates: 0,
      updateProjectionMatrix() { this.projectionUpdates += 1; },
    };
    const sceneTarget = sizeTarget();
    const composer = {
      renderTarget1: sizeTarget(),
      renderTarget2: sizeTarget(),
    };
    const taa = sizeTarget();
    const bloom = sizeTarget();
    const uRes = vectorTarget();
    const onSizeCalls = [];
    const viewport = createViewportSync({
      renderer,
      camera,
      onSize(db, cssWidth, cssHeight) {
        onSizeCalls.push({
          db: { width: db.x, height: db.y },
          css: { width: cssWidth, height: cssHeight },
        });
        sceneTarget.setSize(db.x, db.y);
        composer.renderTarget1.setSize(db.x, db.y);
        composer.renderTarget2.setSize(db.x, db.y);
        taa.setSize(db.x, db.y);
        bloom.setSize(cssWidth, cssHeight);
      },
      onViewport(width, height) {
        uRes.set(width, height);
      },
    });

    viewport.sync();
    const initialBuffer = {
      width: 1440 * initialDpr,
      height: 900 * initialDpr,
    };
    assert.deepEqual(onSizeCalls.at(-1), {
      db: initialBuffer,
      css: { width: 1440, height: 900 },
    }, `DPR${initialDpr} initial sync must separate drawing-buffer and CSS sizes`);
    assert.deepEqual([sceneTarget.width, sceneTarget.height], [initialBuffer.width, initialBuffer.height],
      `DPR${initialDpr} scene target must equal the renderer drawing buffer`);
    assert.deepEqual(
      [composer.renderTarget1.width, composer.renderTarget1.height],
      [initialBuffer.width, initialBuffer.height],
      `DPR${initialDpr} composer target 1 must equal the renderer drawing buffer`);
    assert.deepEqual(
      [composer.renderTarget2.width, composer.renderTarget2.height],
      [initialBuffer.width, initialBuffer.height],
      `DPR${initialDpr} composer target 2 must equal the renderer drawing buffer`);
    assert.deepEqual([taa.width, taa.height], [initialBuffer.width, initialBuffer.height],
      `DPR${initialDpr} TAA must equal the renderer drawing buffer`);
    assert.deepEqual([uRes.x, uRes.y], [initialBuffer.width, initialBuffer.height],
      `DPR${initialDpr} uRes must equal the renderer drawing buffer`);
    assert.deepEqual([bloom.width, bloom.height], [1440, 900],
      `DPR${initialDpr} bloom must remain in CSS pixels`);

    // Adaptive DPR changes call viewport.sync without changing camera aspect.
    renderer.dpr = initialDpr === 1 ? 2 : 1.5;
    viewport.sync();
    assert.equal(renderer.sizeWrites, 1, 'a pixel-ratio change has already resized the canvas');
    assert.deepEqual([sceneTarget.width, sceneTarget.height], [1440 * renderer.dpr, 900 * renderer.dpr],
      'adaptive sync must resize the scene target');
    assert.deepEqual([taa.width, taa.height],
      [1440 * renderer.dpr, 900 * renderer.dpr],
      'adaptive sync must re-read the new renderer drawing buffer');
    assert.deepEqual([bloom.width, bloom.height], [1440, 900],
      'adaptive sync must keep bloom in CSS pixels');
    assert.equal(camera.projectionUpdates, 0,
      'adaptive sync must not rebuild an unchanged camera projection');

    // A window resize uses the same physical/CSS routing after updating aspect.
    globalThis.innerWidth = 1200;
    globalThis.innerHeight = 800;
    viewport.resize();
    assert.equal(renderer.sizeWrites, 2, 'a new logical size still resizes the canvas');
    assert.equal(camera.aspect, 1.5);
    assert.equal(camera.projectionUpdates, 1);
    for (const target of [sceneTarget, composer.renderTarget1, composer.renderTarget2]) {
      assert.deepEqual([target.width, target.height], [1200 * renderer.dpr, 800 * renderer.dpr],
        'resize must route drawing-buffer dimensions to scene and post targets');
    }
    assert.deepEqual([taa.width, taa.height],
      [1200 * renderer.dpr, 800 * renderer.dpr],
      'resize must route drawing-buffer dimensions to TAA');
    assert.deepEqual([uRes.x, uRes.y],
      [1200 * renderer.dpr, 800 * renderer.dpr],
      'resize must route drawing-buffer dimensions to uRes');
    assert.deepEqual([bloom.width, bloom.height], [1200, 800],
      'resize must route CSS dimensions to bloom');

    function drag(width, height) {
      globalThis.innerWidth = width;
      globalThis.innerHeight = height;
      viewport.track({ width, height });
      assert.equal(camera.aspect, width / height);
      assert.deepEqual([uRes.x, uRes.y],
        [Math.floor(width * renderer.dpr), Math.floor(height * renderer.dpr)],
        'live lines and particles keep their final density, even at fractional DPR');
      assert.ok(sceneTarget.width >= uRes.x && sceneTarget.height >= uRes.y);
      assert.deepEqual([bloom.width, bloom.height], [renderer.cssWidth, renderer.cssHeight]);
      assert.ok(renderer.cssWidth - width <= 256 && renderer.cssHeight - height <= 256);
    }
    const allocations = onSizeCalls.length;
    for (let w = 1201; w <= 1299; w++) drag(w, 800);
    for (let w = 1298; w >= 1200; w--) drag(w, 800);
    assert.equal(onSizeCalls.length, allocations + 1,
      'a slow drag and reversal reuse storage across frames');
    viewport.resize();
    assert.deepEqual([renderer.cssWidth, renderer.cssHeight], [1200, 800],
      'returning to the original size must still release spare capacity');

    drag(1211, 819);
    assert.ok(renderer.cssWidth > 1211 && renderer.cssHeight > 819);
    const density = [uRes.x, uRes.y];
    viewport.resize();
    assert.deepEqual([uRes.x, uRes.y], density, 'trimming leaves visible pixel density unchanged');
    assert.deepEqual([renderer.cssWidth, renderer.cssHeight], [1211, 819]);
    for (const [width, height] of [[1680, 800], [936, 706], [700, 960]]) {
      drag(width, height);
      assert.deepEqual([renderer.cssWidth, renderer.cssHeight], [width, height],
        'a large jump needs no second allocation at rest');
      const count = onSizeCalls.length, updates = camera.projectionUpdates;
      assert.equal(viewport.track({ width, height }), false);
      viewport.resize();
      assert.equal(camera.projectionUpdates, updates);
      assert.equal(onSizeCalls.length, count, 'a duplicate frame or settle preserves history');
    }
    assert.equal(viewport.track({ width: 900, height: 0 }), false);
    assert.equal(camera.aspect, 700 / 960);
    assert.deepEqual([renderer.cssWidth, renderer.cssHeight], [700, 960]);
  }
} finally {
  globalThis.innerWidth = originalWidth;
  globalThis.innerHeight = originalHeight;
}

// EffectComposer treats a supplied target's dimensions as its logical size.
// Normalizing to CSS before pass registration prevents multiplying a target
// that is already physical by DPR a second time.
class ComposerContract {
  constructor(target, pixelRatio) {
    this.logical = { ...target };
    this.pixelRatio = pixelRatio;
    this.targets = { ...target };
  }

  setSize(width, height) {
    this.logical = { width, height };
    this.targets = {
      width: width * this.pixelRatio,
      height: height * this.pixelRatio,
    };
  }

  addPass(pass) {
    pass.setSize(
      this.logical.width * this.pixelRatio,
      this.logical.height * this.pixelRatio,
    );
  }
}

const css = { width: 1440, height: 900 };
for (const dpr of [1, 2]) {
  const drawingBuffer = {
    width: css.width * dpr,
    height: css.height * dpr,
  };

  const composer = new ComposerContract(drawingBuffer, dpr);
  composer.setSize(css.width, css.height);
  const taa = sizeTarget();
  composer.addPass(taa);

  assert.deepEqual(composer.targets, drawingBuffer,
    `DPR${dpr} initial composer targets must match the drawing buffer`);
  assert.deepEqual({ width: taa.width, height: taa.height }, drawingBuffer,
    `DPR${dpr} initial TAA must match the drawing buffer`);

  const priorComposer = new ComposerContract(drawingBuffer, dpr);
  const priorTaa = sizeTarget();
  priorComposer.addPass(priorTaa);
  if (dpr === 2) {
    assert.equal(priorTaa.width * priorTaa.height,
      taa.width * taa.height * 4,
      'without CSS normalization, DPR2 allocates four times the intended TAA pixels');
  }
}

console.log('initial render-target sizing: PASS');
