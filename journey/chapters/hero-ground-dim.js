/* One scene-lifetime owner for chapter dimming of the hero ground network.
 *
 * Connect and Final/Purpose both borrow the same seven organism materials.
 * Independent "capture base / scale / restore" loops are not reversible:
 * when their active windows overlap, the later chapter can capture the
 * earlier chapter's already-dimmed value as its base and restore that darker
 * value forever. This ledger captures the authored values once and lets each
 * chapter publish only its requested factor. The darkest active request wins
 * per material; requests never multiply, and releasing one cannot erase a
 * sibling request that is still live. */

const LEDGERS = new WeakMap();

function groundEntries(sceneApi) {
  const ground = sceneApi.groups && sceneApi.groups.ground;
  if (!ground) return [];
  return ground.children
    .filter(o => o.material && (
      (o.material.uniforms && o.material.uniforms.uWin)
      || (o.material.userData && o.material.userData.uWin)))
    .map(o => {
      const material = o.material;
      const uniform = material.uniforms && material.uniforms.uOpacity;
      return {
        object: o,
        uniform: uniform || null,
        material: uniform ? null : material,
        base: uniform ? uniform.value : material.opacity,
        visible: o.visible,
      };
    })
    .filter(entry => typeof entry.base === 'number');
}

function ledgerFor(sceneApi) {
  let ledger = LEDGERS.get(sceneApi);
  if (ledger) return ledger;
  ledger = { entries: groundEntries(sceneApi), claims: new Map() };
  LEDGERS.set(sceneApi, ledger);
  return ledger;
}

function paint(ledger) {
  ledger.entries.forEach((entry, index) => {
    let factor = 1;
    let visible = entry.visible;
    for (const claim of ledger.claims.values()) {
      const keep = claim.keeps[index] ?? claim.fallback;
      const requested = 1 - claim.reach * (1 - keep);
      factor = Math.min(factor, requested);
      if (entry.object.isPoints && claim.pointThreshold !== null
          && requested <= claim.pointThreshold) visible = false;
    }
    if (entry.uniform) entry.uniform.value = entry.base * factor;
    else entry.material.opacity = entry.base * factor;
    entry.object.visible = visible;
  });
}

function createLedgerClaim(sceneApi, {
  keeps,
  fallback = 0.5,
  pointThreshold = null,
} = {}) {
  const ledger = ledgerFor(sceneApi);
  const token = Symbol('hero-ground-dim');
  const claim = { keeps: keeps || [], fallback, pointThreshold, reach: 0 };
  let active = false;

  return {
    set(reach) {
      const next = Math.max(0, Math.min(1, Number(reach) || 0));
      if (next <= 0.001) {
        if (active) {
          ledger.claims.delete(token);
          active = false;
          paint(ledger);
        }
        return;
      }
      claim.reach = next;
      ledger.claims.set(token, claim);
      active = true;
      paint(ledger);
    },
    /** A flight may let the point clouds fade in from zero instead of
     *  flipping visible at the rest threshold; restore the threshold after. */
    setPointThreshold(v) { claim.pointThreshold = v; },
    clear() {
      if (!active) return;
      ledger.claims.delete(token);
      active = false;
      paint(ledger);
    },
    get active() { return active; },
    get reach() { return active ? claim.reach : 0; },
  };
}

/** A direct flight inherits the outgoing treatment even when the chapter's
 * own meshes retire early. Keep this independent of the destination name.
 * The bookend lap and Manifesto-to-Mission descent own their relight in Final. */
export function createHeroGroundDimClaim(sceneApi, options) {
  const live = createLedgerClaim(sceneApi, options);
  const departure = createHeroGroundDepartureHold(sceneApi, options);
  return {
    set: live.set,
    setPointThreshold: live.setPointThreshold,
    clear: live.clear,
    get active() { return live.active; },
    setFlight(on, ownsRelight = false) { departure.setFlight(on && !ownsRelight, live.reach); },
    step: departure.step,
    resetFlight: departure.clear,
  };
}


/** Keep a departing chapter's ground treatment while its camera crosses the
 * floor. This is a second ledger claim, so retiring the chapter cannot release
 * it early or overwrite other chapters. Retargeting/landing releases smoothly
 * from the value actually held, rather than restoring a full-bright frame. */
export function createHeroGroundDepartureHold(sceneApi, options) {
  const claim = createLedgerClaim(sceneApi, options);
  let held = 0, releasing = false, releaseFrom = 0, elapsed = 0;
  return {
    clear() {
      held = 0;
      releasing = false;
      claim.clear();
    },
    setFlight(hold, reach) {
      if (hold) {
        held = Math.max(held, Math.max(0, Math.min(1, reach || 0)));
        releasing = false;
      } else if (!releasing && held > 0) {
        releaseFrom = held;
        elapsed = 0;
        releasing = true;
      }
      claim.set(held);
    },
    step(dt) {
      if (!releasing || !(dt > 0)) return;
      elapsed = Math.min(1, elapsed + dt / 1.5);
      const eased = elapsed * elapsed * (3 - 2 * elapsed);
      held = releaseFrom * (1 - eased);
      claim.set(held);
      if (elapsed === 1) releasing = false;
    },
  };
}
