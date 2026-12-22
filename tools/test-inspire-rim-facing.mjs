import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 800 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${process.env.TEST_URL || 'http://localhost:8137'}/?nointro=1&pose=inspire`);
    await page.waitForFunction(() => window.journey, null, { timeout: 60000 });
    await page.waitForTimeout(1700);
    const result = await page.evaluate(async () => {
      const T = await import('three'), api = window.sceneApi, chapter = window.journey.chapters.inspire;
      const phone = innerWidth <= 620;
      const sprites = chapter.extraRoots[0].children;
      const lips = sprites.slice(0, 3), cores = sprites.slice(3);
      const sources = [];
      chapter.group.traverse(o => { if (o.material?.userData.baseOpacity === .5) sources.push(o.material); });
      const normal = (az, y) => new T.Vector3(Math.cos(az), y, Math.sin(az))
        .transformDirection(api.groups.mushroom.matrix);
      const normals = chapter.exits.map((e, i) => phone ? normal(e.az, 0.5) : normal([6, 6.84, 5.16][i], 0));
      const sourceNormals = chapter.exits.map(e => normal(e.az, 0));
      const measure = () => lips.map((lip, i) => {
        const view = api.camera.position.clone().sub(lip.position).normalize();
        return {
          dot: view.dot(normals[i]), sourceDot: view.dot(sourceNormals[i]),
          lip: lip.material.opacity, core: cores[i].material.opacity,
          source: sources[i].uniforms.uOpacity.value, reveal: sources[i].uniforms.uFade.value,
        };
      });
      const rest = measure();
      window.journey.flyTo('equip');
      const start = performance.now(), inward = [];
      while (performance.now() - start < 1800) {
        await new Promise(requestAnimationFrame);
        for (const sample of measure()) {
          if ((sample.dot < -.005 || (phone && sample.sourceDot < -.005)) && sample.reveal > .01) inward.push(sample);
        }
      }
      api.freezeTime(0); api.camera.position.set(0, 1, 0); chapter.snap();
      const snap = measure();
      return { rest, inward, snap, phone, transform: chapter.transform };
    });
    assert.equal(result.rest.length, 3);
    const { phone, transform } = result;
    for (const sample of result.rest) {
      assert.ok(sample.dot > .12, 'all three exterior lights retain full facing weight');
      assert.equal(sample.lip, (phone ? .22 : .16) * transform);
      assert.equal(sample.core, phone ? 0 : .34 * transform);
      const facing = Math.min(1, Math.max(0, sample.sourceDot / .12));
      const weight = facing * facing * (3 - 2 * facing);
      assert.ok(Math.abs(sample.source - (phone ? .5 * transform * weight : 0)) < 1e-10);
    }
    assert.ok(result.inward.length > 0, 'actual entry exposes the inner rim');
    for (const sample of result.inward) {
      if (sample.dot < -.005) {
        assert.equal(sample.lip, 0, 'no lip light from inside');
        assert.equal(sample.core, 0, 'no hot core from inside');
      }
      if (!phone || sample.sourceDot < -.005) assert.equal(sample.source, 0, 'no white source fan from inside');
    }
    for (const sample of result.snap) {
      assert.deepEqual([sample.lip, sample.core, sample.source], [0, 0, 0]);
    }
    assert.deepEqual(errors, []);
    console.log(`PASS ${width}: exterior lights match rest, ${result.inward.length} actual inward frames and snap remain dark`);
    await page.close();
  }
} finally { await browser.close(); }
