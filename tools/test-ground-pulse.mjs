import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Exercise the drawing core shared by the preload worker and its fallback.
const url = new URL('../organism/hero-spores.js', import.meta.url);
const source = readFileSync(url, 'utf8').replace(/from\s+'(\.[^']+)'/g,
  (_, path) => `from '${new URL(path, url).href}'`);
const { createGround, strikeNeed } = await import('data:text/javascript;base64,' +
  Buffer.from(source + '\nexport { createGround, strikeNeed };').toString('base64'));

for (const mode of ['desktop', 'mobile']) {
  const view = { mode, camX: 0.15, camY: 2, camZ: 9, tgtX: 0, tgtY: 1,
    tanHalfFov: 0.5, aspect: mode === 'mobile' ? 390 / 684 : 1.6 };
  const still = createGround(view, true);
  assert.ok(still.glowO[0] > 0 && still.glowO[1] === 0, 'only a wash in the reduced-motion still');
  const g = createGround(view, false);
  assert.equal(g.relight(1), false, 'no threads before impact');
  assert.equal(g.glowO[1], 0);
  g.wake(0, 2);
  assert.equal(g.relight(2), false, 'no flash at impact');
  assert.ok(g.relight(2.32));
  const first = g.glowO[1];
  const count = () => g.colors.filter(v => v > 0).length;
  const inner = count();
  assert.ok(inner > 0 && g.ribbon.every(Number.isFinite));
  assert.equal(g.ribbon.length / 8, g.colors.length / 3);
  g.relight(3.42);
  assert.ok(count() > inner, 'the light reaches farther out');
  const low = g.glowO[1];
  assert.ok(low > 0 && low < first * 0.65, 'the centre softens without going dark');
  g.relight(4.52);
  assert.ok(g.glowO[1] > low * 1.6, 'a long wait has another crest');
  const short = strikeNeed({ firstImpactAt: 2, t: 2 });
  const remaining = strikeNeed({ firstImpactAt: 2, t: 4.52 });
  assert.ok(short >= 1 && short < 1.5 && remaining > 0 && remaining < 0.6,
    'an existing wait counts toward anticipation');
  g.armConvergence(4.52, remaining);
  const release = 4.52 + remaining;
  g.relight(release);
  const peak = g.glowO[1], lit = g.colors.slice();
  assert.ok(peak >= first);
  g.strike(release);
  g.relight(release, 0);
  assert.equal(g.glowO[1], peak);
  assert.deepEqual(g.colors, lit, 'no brightness jump at handoff');
  assert.ok(g.relight(release + 2, 0.32), 'a slow frame still overlaps the stem');
  assert.ok(g.glowO[1] > 0 && g.glowO[1] < peak);
  assert.equal(g.relight(release + 2.1, 1.5), false);
  assert.equal(g.glowO[1], 0);

  const early = createGround(view, false);
  early.wake(0, 1);
  early.relight(1.3);
  const before = early.glowO[1];
  early.strike(1.3);
  early.relight(1.3);
  assert.equal(early.glowO[1], before, 'a chapter request skips the return pulse');
  early.fadeLights();
  early.relight(1.31);
  assert.equal(early.relight(1.71), false);
  assert.equal(early.glowO[1], 0, 'leaving the hero retires the light');
}
console.log('Ground pulse passed on desktop and mobile');
