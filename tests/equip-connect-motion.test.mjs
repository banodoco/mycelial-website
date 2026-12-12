import assert from 'node:assert/strict';
import test from 'node:test';
import { blendEase, blendEaseRate, blendPhase, blendPhaseRate } from '../journey/camera-blend.js';

test('Equip to Connect spreads the turn without changing its endpoints or interrupt momentum', () => {
  const flight = { slowedEquipExit: true };
  for (const f of [0, 1]) {
    assert.equal(blendPhase(flight, f), f);
    assert.equal(blendPhaseRate(flight, f), 0);
  }
  const h = 1e-5;
  for (let i = 1; i < 1000; i++) {
    const f = i / 1000;
    const rate = blendPhaseRate(flight, f);
    const measured = (blendPhase(flight, f + h) - blendPhase(flight, f - h)) / (2 * h);
    assert.ok(Math.abs(rate - measured) < 1e-7, 'a click should inherit the visible turn rate');
    assert.ok(rate > 0 && rate < 0.9 * blendEaseRate(0.5), 'no stall, reversal or mid-turn rush');
  }
});

test('the return and other jumps keep the original clock', () => {
  for (const flight of [{ slowedEquipExit: false }, { routeFaithful: true }, {}]) {
    for (const f of [0, 0.15, 0.4, 0.5, 0.85, 1]) {
      assert.equal(blendPhase(flight, f), blendEase(f));
      assert.equal(blendPhaseRate(flight, f), blendEaseRate(f));
    }
  }
});
