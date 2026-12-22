// journey/boot/cam-studio.js — THE CAMERA STUDIO + JOURNEY LEG READOUT.
// Loaded ONLY when the URL asked for it (`?cam=1` — see the lazy hook in
// main.js), so a bare `/` fetches none of this: no module, no <style>, no
// element, no listener. That is a contract, not an optimisation.
//
// WHAT IT IS FOR. Every rest on the route is an authored pose, and the only
// way to judge one is to stand in it. Pick a stage and land on its REAL lit
// rest (journey.scrollTo, the same placement a deep link makes) with the
// camera handed to you (director.setOwned(false) + controls.enabled — the one
// seam the director already owns for this); orbit; read the pose back in the
// units the chapters are authored in (az/r/y about the target, as in
// inspire/camera.js and equip/camera.js); and feel the move in and out of it,
// per leg, before committing a number.
//
// INPUT ISOLATION — a floating panel over a scroll-driven journey is where
// input leaks live. Two mechanisms, both the page's own (this module adds no
// window-CAPTURE claim of its own):
//   · claimInput(root) is journey/ownership.js's registry. The ride's
//     window-capture wheel/touch/key listeners read it and return before
//     preventDefault(), so a panel wheel can never scrub the ride.
//   · bubble-phase stopPropagation on the root keeps the same events away
//     from the page's bubble-phase listeners. PHASE IS LOAD-BEARING: a
//     CAPTURE-phase swallow would run before the panel's own controls and eat
//     the drag it exists to protect.
// Nothing in either is needed for the CANVAS half: the organism's journey
// input policy disables orbit/zoom/pan AT THE SOURCE, so while the studio is
// live we lift those flags and restore them on unmount.

import * as THREE from 'three';
import { claimInput, releaseInput } from '../ownership.js';
import { applyCameraRoll } from '../camera-roll.js';
import { poseAt } from '../director.js';
import { CHAPTER_IDS, restProgress } from '../route.js';

/** The specimen's centre — what a leg's mid-arc clearance is measured from
 *  (the stalk axis; the hero target sits at y 2.4-2.6, the cap above y 3). */
const CORE = { x: 0, y: 1.8, z: 0 };

/** A leg is Smooth / Wide / Clip by these bounds — the panel's whole
 *  aesthetic contract, named together so a reader can judge them at once. */
const FEEL = {
  smooth: { az: 125, distHi: 15, look: 60, fov: 14, clear: 1.8 },
  wide: { az: 150, distHi: 20, fov: 20 },
  clip: { az: 150, distHi: 20, look: 75 },
};

/** Route order, then the Manifesto — a branch of Purpose, not a chapter. */
const STAGES = [...CHAPTER_IDS, 'manifesto'];
const LABELS = {
  mission: 'Mission', inspire: 'Inspire', equip: 'Equip',
  connect: 'Connect', owned: 'Owned', final: 'Purpose', manifesto: 'Manifesto',
};
const FEEL_LABEL = { smooth: 'Smooth', wide: 'Wide', clip: 'Clip / Whiplash' };
const SWALLOWED = [
  'pointerdown', 'pointerup', 'pointermove', 'pointercancel',
  'click', 'dblclick', 'contextmenu',
  'wheel', 'touchstart', 'touchmove', 'touchend',
  'keydown', 'keyup', 'keypress',
];

const DEG = 180 / Math.PI;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smoother = (x) => x * x * x * (x * (x * 6 - 15) + 10);
const num = (v, dp = 2) => Number(v.toFixed(dp));
const minus = (v) => (v < 0 ? '\u2212' : '+') + Math.abs(v).toFixed(1);

/** Shortest signed azimuth delta, -180..+180 degrees. */
function azDeltaDeg(a, b) {
  return ((((b - a) * DEG + 180) % 360) + 360) % 360 - 180;
}

/** The cylindrical reading of a pose, in the chapters' own units: azimuth in
 *  degrees about the stipe axis, radius and eye height in world units. */
function cylOf(pos, target) {
  const dx = pos.x - target.x, dy = pos.y - target.y, dz = pos.z - target.z;
  return { az: Math.atan2(dx, dz), r: Math.hypot(dx, dz), y: pos.y, dist: Math.hypot(dx, dy, dz) };
}

const poseOf = (camera, controls) => ({
  pos: camera.position.clone(),
  target: controls.target.clone(),
  fov: camera.fov,
  roll: camera.userData?.journeyRoll || 0,
});

const copyPose = (p) => ({ pos: p.pos.clone(), target: p.target.clone(), fov: p.fov, roll: p.roll });

/** A commuting arc from `a` to `b`: the azimuth turns the short way, radius
 *  and height run straight, the gaze and the lens interpolate with them. */
function blendPose(a, b, e, out) {
  const ca = cylOf(a.pos, a.target), cb = cylOf(b.pos, b.target);
  const d = azDeltaDeg(ca.az, cb.az) / DEG;
  const az = ca.az + d * e, r = ca.r + (cb.r - ca.r) * e, y = ca.y + (cb.y - ca.y) * e;
  out.pos.set(Math.sin(az) * r, y, Math.cos(az) * r);
  out.target.lerpVectors(a.target, b.target, e);
  out.fov = a.fov + (b.fov - a.fov) * e;
  out.roll = a.roll + (b.roll - a.roll) * e;
  return out;
}

/** Everything the eye does travelling `from` -> `to`, plus the clearance of
 *  the arc it paints around the specimen. Pure in the two poses. */
function legStats(from, to) {
  const a = cylOf(from.pos, from.target), b = cylOf(to.pos, to.target);
  const az = azDeltaDeg(a.az, b.az);
  const dist = from.pos.distanceTo(to.pos);
  const dy = to.pos.y - from.pos.y;
  const lookA = to.target.clone().sub(from.pos).normalize();
  const lookB = to.target.clone().sub(to.pos).normalize();
  const look = Math.acos(Math.min(1, Math.max(-1, lookA.dot(lookB)))) * DEG;
  const dFov = to.fov - from.fov;
  const mid = blendPose(from, to, 0.5, { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 0, roll: 0 });
  const clear = Math.hypot(mid.pos.x - CORE.x, mid.pos.y - CORE.y, mid.pos.z - CORE.z);
  const s = FEEL.smooth, w = FEEL.wide, c = FEEL.clip;
  const clip = clear < s.clear || Math.abs(az) > c.az || dist > c.distHi || look > c.look;
  const wide = !clip && (Math.abs(az) > s.az || dist > s.distHi || Math.abs(dFov) > s.fov
    || Math.abs(az) > w.az || dist > w.distHi || Math.abs(dFov) > w.fov);
  return { az, dist, dy, look, dFov, clear, feel: clip ? 'clip' : wide ? 'wide' : 'smooth' };
}

/** One dark-gold block of CSS, matching journey/boot/tune-hud.js. Compact on
 *  purpose: the rules are one per line so the panel's look reads at a glance. */
function styleText() {
  return `
  .cam-studio { position: fixed; top: 72px; left: 20px; width: 262px; max-width: calc(100vw - 24px); z-index: 902; color: #f1e4cd; border-radius: 12px; border: 1px solid rgba(220,171,94,.28); background: rgba(19,15,10,.94); box-shadow: 0 18px 48px rgba(0,0,0,.5); font: 500 11px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; letter-spacing: .04em; backdrop-filter: blur(7px) saturate(1.05); -webkit-backdrop-filter: blur(7px) saturate(1.05); -webkit-user-select: none; user-select: none; }
  .cam-studio *, .cam-studio *::before, .cam-studio *::after { box-sizing: border-box; }
  .cam-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 9px 10px 9px 12px; font-size: 10.5px; letter-spacing: .16em; color: #f0d9a8; border-bottom: 1px solid rgba(220,171,94,.16); }
  .cam-title { display: flex; align-items: baseline; gap: 8px; white-space: nowrap; overflow: hidden; }
  .cam-title b { font-weight: 600; color: #f3c877; letter-spacing: .06em; }
  .cam-min { flex: none; width: 20px; height: 20px; padding: 0; display: inline-flex; align-items: center; justify-content: center; font: inherit; font-size: 13px; line-height: 1; color: #f0dcb4; cursor: pointer; border-radius: 5px; background: rgba(220,171,94,.1); border: 1px solid rgba(220,171,94,.28); }
  .cam-min:hover { background: rgba(220,171,94,.2); }
  .cam-min:focus-visible { outline: 1px solid rgba(240,200,120,.75); outline-offset: 2px; }
  .cam-studio[data-minimized="true"] { width: 220px; }
  .cam-studio[data-minimized="true"] .cam-head { border-bottom: 0; }
  .cam-studio[data-minimized="true"] .cam-body { display: none; }
  .cam-body { padding: 10px 12px 12px; max-height: calc(100vh - 190px); overflow: auto; overscroll-behavior: contain; }
  .cam-group + .cam-group { margin-top: 12px; }
  .cam-group-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 0 6px; padding-bottom: 4px; border-bottom: 1px solid rgba(220,171,94,.16); font-size: 9.5px; font-weight: 600; letter-spacing: .18em; text-transform: uppercase; color: #c9a97a; }
  .cam-copy { flex: none; font: inherit; padding: 2px 8px; font-size: 9px; line-height: 1.5; letter-spacing: .12em; text-transform: uppercase; color: #f0dcb4; cursor: pointer; border-radius: 5px; background: rgba(220,171,94,.1); border: 1px solid rgba(220,171,94,.28); }
  .cam-copy:hover { background: rgba(220,171,94,.2); }
  .cam-copy:active { transform: translateY(1px); }
  .cam-copy[data-copied="true"] { background: rgba(140,190,90,.24); color: #dff0c0; border-color: rgba(150,200,100,.45); }
  .cam-copy:focus-visible { outline: 1px solid rgba(240,200,120,.75); outline-offset: 2px; }
  .cam-stages { display: grid; grid-template-columns: repeat(2, 1fr); gap: 5px; }
  .cam-stages button, .cam-act { font: inherit; color: #f0dcb4; cursor: pointer; border-radius: 7px; background: rgba(220,171,94,.1); border: 1px solid rgba(220,171,94,.28); padding: 6px 4px; font-size: 9.5px; text-transform: uppercase; letter-spacing: .08em; white-space: nowrap; }
  .cam-stages button:hover, .cam-act:hover { background: rgba(220,171,94,.2); }
  .cam-stages button:active, .cam-act:active { transform: translateY(1px); }
  .cam-stages button[aria-pressed="true"] { background: rgba(233,190,116,.26); color: #fbe8c2; }
  .cam-stages button:focus-visible, .cam-act:focus-visible { outline: 1px solid rgba(240,200,120,.75); outline-offset: 2px; }
  .cam-act:disabled { opacity: .38; cursor: default; }
  .cam-acts { display: flex; gap: 6px; }
  .cam-acts .cam-act { flex: 1 1 0; }
  .cam-arcs { display: flex; gap: 5px; }
  .cam-arc-btn { flex: 1 1 0; font: inherit; color: #f0dcb4; cursor: pointer; border-radius: 7px; background: rgba(220,171,94,.1); border: 1px solid rgba(220,171,94,.28); padding: 6px 3px; font-size: 9px; text-transform: uppercase; letter-spacing: .04em; white-space: nowrap; }
  .cam-arc-btn:hover { background: rgba(220,171,94,.2); }
  .cam-arc-btn:active { transform: translateY(1px); }
  .cam-arc-btn[aria-pressed="true"] { background: rgba(233,190,116,.28); color: #fbe8c2; border-color: rgba(240,200,120,.55); }
  .cam-arc-btn:focus-visible { outline: 1px solid rgba(240,200,120,.75); outline-offset: 2px; }
  .cam-seg { display: flex; gap: 0; margin: 2px 0 9px; border-radius: 7px; overflow: hidden; border: 1px solid rgba(220,171,94,.28); }
  .cam-seg-btn { flex: 1 1 0; font: inherit; padding: 6px 4px; font-size: 9.5px; letter-spacing: .1em; text-transform: uppercase; color: #d9c49a; cursor: pointer; background: rgba(220,171,94,.06); border: 0; border-left: 1px solid rgba(220,171,94,.22); }
  .cam-seg-btn:first-child { border-left: 0; }
  .cam-seg-btn:hover { background: rgba(220,171,94,.18); }
  .cam-seg-btn[aria-pressed="true"] { background: rgba(233,190,116,.28); color: #fbe8c2; }
  .cam-seg-btn:focus-visible { outline: 1px solid rgba(240,200,120,.75); outline-offset: -2px; }
  .cam-pad { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; margin-bottom: 6px; }
  .cam-pad-z { grid-template-columns: repeat(2, 1fr); }
  .cam-pad-btn { font: inherit; padding: 7px 0; font-size: 12px; line-height: 1; color: #f0dcb4; cursor: pointer; border-radius: 7px; background: rgba(220,171,94,.1); border: 1px solid rgba(220,171,94,.28); touch-action: none; }
  .cam-pad-btn:hover { background: rgba(220,171,94,.2); }
  .cam-pad-btn:active { background: rgba(233,190,116,.3); transform: translateY(1px); }
  .cam-pad-btn:focus-visible { outline: 1px solid rgba(240,200,120,.75); outline-offset: 2px; }
  .cam-pad-z .cam-pad-btn { font-size: 9.5px; letter-spacing: .08em; text-transform: uppercase; }
  .cam-row { margin-bottom: 8px; }
  .cam-row:last-child { margin-bottom: 0; }
  .cam-label { display: flex; justify-content: space-between; gap: 8px; font-size: 10px; color: #e5d5b7; }
  .cam-out { flex: none; color: #f3c877; font-variant-numeric: tabular-nums; }
  .cam-slider { -webkit-appearance: none; appearance: none; display: block; width: 100%; height: 15px; margin: 2px 0 0; background: transparent; cursor: pointer; touch-action: pan-y; }
  .cam-slider::-webkit-slider-runnable-track { height: 2px; border-radius: 2px; background: rgba(220,171,94,.28); }
  .cam-slider::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; width: 11px; height: 11px; margin-top: -4.5px; border-radius: 50%; background: #e9be74; border: 1px solid rgba(0,0,0,.45); box-shadow: 0 0 8px rgba(233,190,116,.45); }
  .cam-slider::-moz-range-track { height: 2px; border-radius: 2px; background: rgba(220,171,94,.28); }
  .cam-slider::-moz-range-thumb { width: 11px; height: 11px; border-radius: 50%; border: 1px solid rgba(0,0,0,.45); background: #e9be74; }
  .cam-slider:focus-visible { outline: 1px solid rgba(240,200,120,.75); outline-offset: 2px; }
  .cam-read { white-space: pre; font-size: 9.5px; line-height: 1.5; color: #e8d7b4; font-variant-numeric: tabular-nums; padding: 7px 8px; border-radius: 7px; background: rgba(0,0,0,.28); border: 1px solid rgba(220,171,94,.16); }
  .cam-read b { color: #f3c877; font-weight: 600; }
  .cam-leg { margin-top: 7px; padding-top: 6px; border-top: 1px solid rgba(220,171,94,.12); }
  .cam-leg:first-child { margin-top: 0; padding-top: 0; border-top: 0; }
  .cam-leg-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .cam-leg-name { font-size: 9.5px; letter-spacing: .06em; color: #c9a97a; }
  .cam-feel { flex: none; padding: 1px 6px; border-radius: 999px; font-size: 8.5px; letter-spacing: .1em; text-transform: uppercase; }
  .cam-feel[data-feel="smooth"] { color: #cfe6a8; background: rgba(140,190,90,.18); border: 1px solid rgba(150,200,100,.35); }
  .cam-feel[data-feel="wide"] { color: #f3d089; background: rgba(220,171,94,.18); border: 1px solid rgba(220,171,94,.4); }
  .cam-feel[data-feel="clip"] { color: #f0a48f; background: rgba(224,110,84,.18); border: 1px solid rgba(224,110,84,.42); }
  .cam-leg-stats { margin: 4px 0 5px; white-space: pre; font-size: 9.5px; line-height: 1.45; color: #cbb78f; }
  .cam-leg .cam-act { display: block; width: 100%; font-size: 9px; }
  .cam-hint { margin: 8px 0 0; font-size: 9px; letter-spacing: .02em; color: #8d7a5c; }`;
}

/** Selectable-text fallback for engines without a clipboard API. */
function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0;';
  document.body.appendChild(ta);
  try {
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    document.execCommand('copy');
  } finally {
    ta.remove();
  }
}

/**
 * Mount the studio. `sceneApi`, `journey` and `director` are the page's own
 * handles; `heroMode` is kept in the contract for a future viewport-shaped
 * stage. Returns a handle with `unmount()`; the page never calls it (the
 * panel is a page-lifetime singleton), it exists so the module owns exactly
 * what it registers.
 *
 * NOTE ON THE CALL SHAPE: main.js also passes `heroMode`, the viewport-mode
 * owner. This mount does not read it today — a stage's rest is already a
 * function of the live camera's aspect, which is the composition heroMode
 * resolves — so the property is simply ignored rather than destructured into
 * an unused binding. If a future stage needs the mode by name, take it here.
 *
 * THE HANDLES ARRIVE ON THE PAGE'S TERM, and a partial call mounts nothing:
 * `sceneApi` is published at scene creation, but `journey`/`director` only
 * exist once journey.js's `activate()` runs — after the intro handoff, which
 * on a slow or software GPU can be many seconds later. Waiting for that is
 * the PAGE's job, because the page is what publishes the handle late (see
 * the `?cam=1` hook in main.js); this mount is pure and rejects a partial
 * call with null rather than inventing a second clock to poll on.
 */
export function mountCamStudio({ sceneApi, journey, director } = {}) {
  if (typeof document === 'undefined') return null;
  if (!sceneApi || !journey || !director) return null;
  if (document.querySelector('.cam-studio')) return null; // one panel per page

  const { camera, controls, renderer } = sceneApi;
  const canvas = renderer?.domElement || null;
  // The journey input policy zeroed the orbit flags AT THE SOURCE (organism.js
  // setInputPolicy), and the site's controls have polar/distance limits tuned
  // for the hero. The studio lifts all of them for free inspection; unmount
  // puts back exactly what it found.
  const orbit = {
    rotate: controls.enableRotate, zoom: controls.enableZoom, pan: controls.enablePan,
    minDistance: controls.minDistance, maxDistance: controls.maxDistance,
    minPolarAngle: controls.minPolarAngle, maxPolarAngle: controls.maxPolarAngle,
  };
  const edited = poseOf(camera, controls);   // the live pose, then yours
  const tmp = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 0, roll: 0 };
  let stage = 'mission';
  let locked = true;                        // site keeps the wheel; free cam owns itself
  let anim = null;                          // { from, to, t } — one glide at a time
  const GLIDE_S = 2.2;

  /** TAKE THE CAMERA BACK, and keep taking it. THE JOURNEY RE-OWNS THE CAMERA
   *  ON EVERY FRAME IT IS PAST THE HERO: journey.js's applyFrame() calls
   *  `director.setOwned(p > HERO_OWNED_P)`, which is TRUE for every stage
   *  except Mission, and then writes the authored pose — so a single
   *  `setOwned(false)` at mount lasts exactly one frame on Inspire, Equip,
   *  Connect, Owned and Purpose, and the user's drag is overwritten before it
   *  can be seen. This is the one call that puts the flags back and says the
   *  director does not own the pose; the animator below re-runs it every frame
   *  while `locked`, which is what makes the takeover STICK. */
  function claimFreeCam() {
    director.setOwned(false);
    controls.enabled = true;
    controls.enableRotate = true;
    controls.enableZoom = true;
    controls.enablePan = true;
    // SCREEN-SPACE PAN, ALWAYS. With it off, OrbitControls pans along the
    // world-up plane, so a trackpad user pushing "up" slides toward the
    // horizon instead of up the frame. On, pan is solved in the camera's own
    // right/up basis — which is what "move left/right/up/down" has to mean.
    controls.screenSpacePanning = true;
    controls.minDistance = 0.5;
    controls.maxDistance = 80;
    controls.minPolarAngle = 0.05;
    controls.maxPolarAngle = Math.PI - 0.05;
  }

  /* ---- TRANSLATION: the movement a MacBook trackpad was missing ---------
     OrbitControls' pan needs a right-drag or a Shift+drag, which a trackpad
     makes awkward, so the panel also offers three direct routes to the same
     motion — a LEFT-drag Pan mode, a nudge pad, and arrows/WASD/QE. All
     three translate camera and target TOGETHER along the camera's own
     right/up/forward axes, so the frame slides rather than rotates. The step
     is scaled to the orbit distance so a nudge feels the same zoomed into
     Equip's gills as it does out on Purpose. */
  const _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _up = new THREE.Vector3();
  const _pan = new THREE.Vector3();

  /** Move camera + target by (dx, dy, dz) in the camera's screen basis: dx
   *  right, dy up, dz forward. Pure translation — the two points move by the
   *  same vector, so the orbit radius and the framing are untouched. The
   *  low-level primitive shared by the nudge pad and the held-key flight. */
  function translate(dx, dy, dz) {
    if (!locked) return;
    camera.getWorldDirection(_fwd);
    _right.crossVectors(_fwd, camera.up).normalize();
    _up.crossVectors(_right, _fwd).normalize();
    _pan.set(0, 0, 0)
      .addScaledVector(_right, dx)
      .addScaledVector(_up, dy)
      .addScaledVector(_fwd, dz);   // +dz is forward (camera look)
    camera.position.add(_pan);
    controls.target.add(_pan);
    controls.update();
    anim = null;
  }

  /** One nudge-pad step: translate, then redraw. In world units, a fraction
   *  of the orbit distance with a floor, so it is never imperceptible up
   *  close and never wild far out. */
  function nudge(dx, dy, dz) {
    translate(dx, dy, dz);
    render();
  }

  function stepSize(k = 1) {
    const dist = camera.position.distanceTo(controls.target);
    return Math.max(0.08, dist * 0.02) * k;
  }

  /* ---- DOM ------------------------------------------------------------ */
  const style = document.createElement('style');
  style.setAttribute('data-cam-studio', '');
  style.textContent = styleText();
  document.head.appendChild(style);

  const root = document.createElement('div');
  root.className = 'cam-studio';
  root.dataset.minimized = 'false';
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', 'Camera studio');
  const body = document.createElement('div');
  body.className = 'cam-body';
  body.id = 'cam-studio-body';

  // The header is one row: the title, the live stage name, and the minimize
  // toggle. Minimizing hides `.cam-body` only — free-cam orbit/pan/dolly stay
  // live, so the panel can be collapsed to a pill and the framing worked on.
  const defaultBody = document.createElement('div');
  const stageName = document.createElement('b');
  defaultBody.className = 'cam-title';
  defaultBody.append(document.createTextNode('CAMERA STUDIO'), stageName);
  const minBtn = action('\u2212', toggleMinimized, 'cam-min');
  minBtn.setAttribute('aria-expanded', 'true');
  minBtn.setAttribute('aria-controls', 'cam-studio-body');
  minBtn.setAttribute('aria-label', 'Minimize camera studio');
  const head = document.createElement('div');
  head.className = 'cam-head';
  head.append(defaultBody, minBtn);

  /** One element, configured: the panel builds a dozen and the terse form is
   *  what keeps the construction readable beside its behaviour. */
  function el(tag, props = {}, text = '') {
    const node = document.createElement(tag);
    Object.assign(node, props);
    if (text) node.textContent = text;
    return node;
  }

  /** One group with its header. `action` — an optional node — is placed on the
   *  header's right, opposite the title (used by the POSE card's Copy button,
   *  so the pose can be lifted without scrolling to the free-camera actions). */
  function group(title, note = '', action = null) {
    const s = el('section', { className: 'cam-group' });
    const h = el('h3', { className: 'cam-group-head' });
    h.appendChild(el('span', {}, title));
    if (action) h.appendChild(action);
    else if (note) h.appendChild(el('span', {}, note));
    s.appendChild(h);
    body.appendChild(s);
    return s;
  }

  /** A panel button, wired to one click handler. */
  function action(label, onClick, className = 'cam-act') {
    return el('button', { type: 'button', className, textContent: label, onclick: onClick });
  }

  /** A nudge button: fires on press and then repeats while held, so a long
   *  press slides the frame rather than stepping once. Uses pointer capture
   *  so the repeat survives the cursor leaving the button. */
  function holdButton(label, title, onStep) {
    const b = action(label, onStep, 'cam-pad-btn');
    b.title = title;
    b.setAttribute('aria-label', title);
    let timer = null;
    const stop = () => { if (timer !== null) { clearInterval(timer); timer = null; } };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      stop();
      timer = setInterval(onStep, 90);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(type, stop);
    b.addEventListener('blur', stop);
    return b;
  }

  // Stage picker.
  const stages = el('div', { className: 'cam-stages' });
  const stageButtons = new Map();
  for (const id of STAGES) {
    const b = action(LABELS[id], () => placeStage(id), '');
    b.setAttribute('aria-pressed', 'false');
    stageButtons.set(id, b);
    stages.appendChild(b);
  }
  group('Stage').appendChild(stages);

  /* ---- ARC — which of the three trial compositions the ride is aimed at ----
     `?arc=` is read ONCE per module graph (journey/lib/rot-y.js), so it cannot
     be switched live: the camera legs and the ground groups bake the angle in
     at import. The switcher therefore RELOADS the current URL with the arc
     changed, preserving `?cam=1`, the current STAGE, and every other query
     key, and lands on the stage's REAL lit rest again — a one-click A/B on the
     three layouts instead of hand-editing the address bar. The buttons show
     which one is live by reading the same parameter back. */
  const ARC_CHOICES = [
    { id: 'c', label: 'C \u00b7 305\u00b0+90\u00b0' },
    { id: 'a', label: 'A \u00b7 240\u00b0' },
    { id: 'orig', label: 'Orig \u00b7 68\u00b0' },
  ];
  const currentArc = new URLSearchParams(location.search).get('arc') || 'c';
  const arcs = el('div', { className: 'cam-arcs' });
  for (const { id, label } of ARC_CHOICES) {
    const b = action(label, () => {
      const url = new URL(location.href);
      url.searchParams.set('arc', id);
      url.searchParams.set('cam', '1');
      const p = restProgress(stage === 'manifesto' ? 'final' : stage);
      url.searchParams.set('pose', stage);
      url.searchParams.set('p', String(p));
      location.assign(url.href);
    }, 'cam-arc-btn');
    b.setAttribute('aria-pressed', String(id === currentArc));
    b.dataset.arc = id;
    arcs.appendChild(b);
  }
  group('Arc', '?arc= reloads').appendChild(arcs);

  // Free-cam sliders + stage actions + the release toggle.
  const camGroup = group('Free Camera');
  const sliders = {};
  const SLIDERS = [
    { key: 'fov', label: 'FOV', min: 22, max: 80, step: 0.5 },
    { key: 'roll', label: 'Roll', min: -15, max: 15, step: 0.5 },
  ];
  for (const s of SLIDERS) {
    const label = el('label', { className: 'cam-label', htmlFor: 'cam-' + s.key });
    const out = el('span', { className: 'cam-out' });
    label.append(el('span', {}, s.label), out);
    const slider = el('input', {
      type: 'range', className: 'cam-slider', id: 'cam-' + s.key,
      min: String(s.min), max: String(s.max), step: String(s.step),
    });
    slider.addEventListener('input', () => {
      const v = Number(slider.value);
      if (s.key === 'fov') {
        camera.fov = v;
        camera.updateProjectionMatrix();
      } else {
        applyCameraRoll(camera, controls.target, v / DEG);
      }
      anim = null;      // a hand on a slider owns the pose
      render();
    });
    sliders[s.key] = { slider, out };
    const row = el('div', { className: 'cam-row' });
    row.append(label, slider);
    camGroup.appendChild(row);
  }
  // LEFT-drag mode: Orbit (default) or Pan. Pan sets LEFT = MOUSE.PAN so a
  // plain drag slides the frame; screenSpacePanning is already true (see
  // claimFreeCam), so it moves up/down/left/right in screen space.
  const modeRow = el('div', { className: 'cam-seg', role: 'group', 'aria-label': 'Left-drag mode' });
  const modeButtons = {};
  for (const [mode, label] of [['orbit', 'Orbit'], ['pan', 'Pan']]) {
    const b = action(label, () => setDragMode(mode), 'cam-seg-btn');
    b.setAttribute('aria-pressed', mode === 'orbit' ? 'true' : 'false');
    modeButtons[mode] = b;
    modeRow.appendChild(b);
  }
  camGroup.appendChild(modeRow);

  // The nudge pad: click (or hold) to translate camera + target. One button
  // per axis direction plus Fwd/Back, all scaled to the orbit distance.
  const pad = el('div', { className: 'cam-pad', role: 'group', 'aria-label': 'Nudge camera' });
  for (const [glyph, title, dx, dy, dz] of [
    ['\u2190', 'Move left', -1, 0, 0], ['\u2191', 'Move up', 0, 1, 0],
    ['\u2193', 'Move down', 0, -1, 0], ['\u2192', 'Move right', 1, 0, 0],
  ]) {
    pad.appendChild(holdButton(glyph, title, () => nudge(dx * stepSize(), dy * stepSize(), dz * stepSize())));
  }
  const fwdBack = el('div', { className: 'cam-pad cam-pad-z' });
  fwdBack.append(
    holdButton('Back', 'Move backward', () => nudge(0, 0, -stepSize())),
    holdButton('Fwd', 'Move forward', () => nudge(0, 0, stepSize())),
  );
  camGroup.append(pad, fwdBack);

  const copyBtn = action('Copy Pose', () => copyPoseToClipboard(copyBtn));
  const acts = el('div', { className: 'cam-acts' });
  acts.append(action('Reset Stage', () => placeStage(stage)), copyBtn);
  camGroup.appendChild(acts);
  const lockBtn = action('Lock Free Cam', toggleLock);
  lockBtn.style.width = '100%';
  lockBtn.setAttribute('aria-pressed', 'true');
  const lockRow = el('div', { className: 'cam-row' });
  lockRow.appendChild(lockBtn);
  camGroup.appendChild(lockRow);

  // Live pose readout. The Copy button lives on this card's own header — the
  // pose is the thing a working session quotes most, and reaching it should
  // not mean scrolling past the free-camera pad.
  const read = el('div', { className: 'cam-read' });
  const poseCopyBtn = action('Copy', () => copyPoseToClipboard(poseCopyBtn), 'cam-copy');
  poseCopyBtn.title = 'Copy pos / target / az / r / y / fov / roll';
  poseCopyBtn.setAttribute('aria-label', poseCopyBtn.title);
  group('Pose', '', poseCopyBtn).appendChild(read);

  // The Prev -> Here -> Next leg readout.
  const legGroup = group('Legs', 'prev \u2192 here \u2192 next');
  const legs = { '-1': makeLeg(-1, 'Prev'), 1: makeLeg(1, 'Next') };
  legGroup.append(legs['-1'].el, legs[1].el);
  legGroup.appendChild(el('p', { className: 'cam-hint' }, 'Drag orbit/pan \u00b7 Arrows/WASD/QE move \u00b7 wheel dolly.'));

  function makeLeg(dir, label) {
    const box = el('div', { className: 'cam-leg' });
    const nameEl = el('span', { className: 'cam-leg-name' });
    const feelEl = el('span', { className: 'cam-feel' });
    feelEl.dataset.feel = 'smooth';
    const statsEl = el('div', { className: 'cam-leg-stats' });
    const headRow = el('div', { className: 'cam-leg-head' });
    headRow.append(nameEl, feelEl);
    const btn = action('Preview ' + label + (dir < 0 ? ' \u2192 Here' : ' \u2192 Next'), () => previewLeg(dir));
    box.append(headRow, statsEl, btn);
    return { el: box, dir, nameEl, feelEl, statsEl, btn };
  }

  root.append(head, body);
  document.body.appendChild(root);

  /* ---- pose writers --------------------------------------------------- */
  /* The authored rest of a stage, through the director's own PURE sampler —
     the same path a nav click lands on, read with the live aspect and the
     hero boundary condition the page booted with. It writes nothing, which
     is what makes it safe on every readout frame. */
  function restOf(id) {
    const pose = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 38, roll: 0 };
    poseAt(restProgress(id === 'manifesto' ? 'final' : id), pose, director.heroPose, camera.aspect, window.innerWidth);
    return pose;
  }

  function adopt(pose) {
    camera.position.copy(pose.pos);
    controls.target.copy(pose.target);
    if (camera.fov !== pose.fov) {
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
    }
    applyCameraRoll(camera, controls.target, pose.roll);
    controls.update();
    edited.pos.copy(pose.pos);
    edited.target.copy(pose.target);
    edited.fov = pose.fov;
    edited.roll = pose.roll;
  }

  /** The camera is the truth after any gesture; read it back into `edited`. */
  function captureEdited() {
    edited.pos.copy(camera.position);
    edited.target.copy(controls.target);
    edited.fov = camera.fov;
    edited.roll = camera.userData?.journeyRoll || 0;
    return edited;
  }

  /** Land the journey on a stage's REAL lit rest — the state a visitor sees
   *  after scrolling there — and hand the camera over. `scrollTo` is the
   *  journey's own no-travel placement, so chapters, seams and copy arrive at
   *  the rest in this tick, exactly as a deep link does. */
  function placeStage(id) {
    anim = null;
    stage = id;
    stageName.textContent = LABELS[id] || id;
    for (const [k, b] of stageButtons) b.setAttribute('aria-pressed', k === id ? 'true' : 'false');
    journey.scrollTo(restProgress(id === 'manifesto' ? 'final' : id));
    if (locked) {
      // scrollTo ran journey's applyFrame, which re-owned the camera and
      // re-locked the gestures for every stage past the hero — take it back
      // BEFORE writing the rest, then advect the readout from our own pose.
      claimFreeCam();
      adopt(restOf(id));
    }
    render();
  }

  /** Glide from a neighbouring stage's authored rest into the CUSTOM pose on
   *  screen (dir -1), or out of it into the next stage's (dir +1) — so the
   *  approach to an edited angle can be felt without leaving it behind. */
  function previewLeg(dir) {
    const other = STAGES[STAGES.indexOf(stage) + dir];
    if (!other || !locked) return;
    claimFreeCam();
    const here = copyPose(captureEdited());
    const there = copyPose(restOf(other));
    anim = dir < 0 ? { from: there, to: here, t: 0 } : { from: here, to: there, t: 0 };
  }

  function stepPreview(dt) {
    if (!anim) return false;
    anim.t += dt;
    const e = smoother(clamp01(anim.t / GLIDE_S));
    blendPose(anim.from, anim.to, e, tmp);
    adopt(tmp);
    if (anim.t >= GLIDE_S) anim = null;
    return true;
  }

  /** Left-drag mode. `pan` re-points OrbitControls' LEFT button at PAN so a
   *  plain drag slides the frame; `orbit` puts it back at ROTATE. Both keep
   *  screenSpacePanning on, so pan moves in the camera's own basis. */
  function setDragMode(mode) {
    const pan = mode === 'pan';
    controls.mouseButtons.LEFT = pan ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    controls.screenSpacePanning = true;
    for (const [k, b] of Object.entries(modeButtons)) b.setAttribute('aria-pressed', k === mode ? 'true' : 'false');
  }

  /* ---- KEYBOARD FLIGHT: WASD/QE, 60fps, from a held-key set ------------
     NOT one nudge per keydown. The OS key-repeat rate is ~30 Hz with a
     ~500 ms delay and jitter between machines, so a `keydown`-driven step
     reads as a stutter. Instead we track what is HELD in a Set and translate
     by `speed * dt` inside the per-frame animator — the same clock the scene
     renders on — so a held W glides forward smoothly at any refresh rate,
     with Shift as a boost and Alt as fine control. */
  const keysDown = new Set();
  const KEY_AXES = {
    w: [0, 0, 1], s: [0, 0, -1],          // forward / back (camera look)
    a: [-1, 0, 0], d: [1, 0, 0],          // strafe left / right (camera right)
    e: [0, 1, 0], ArrowUp: [0, 1, 0],     // up
    q: [0, -1, 0], ArrowDown: [0, -1, 0], // down
    ArrowLeft: [-1, 0, 0], ArrowRight: [1, 0, 0], // pan left / right
  };

  function inputFocused() {
    const el = document.activeElement;
    const tag = el?.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!el?.isContentEditable;
  }

  /** Map a keyboard event to a KEY_AXES name. Letters use the physical key
   *  (`KeyW`) so the layout travels, normalised to lower case so Shift+W
   *  still reads as forward; arrows use their own `key` name. */
  function axisName(e) {
    if (e.code && KEY_AXES[e.code]) return e.code;
    if (e.code && /^Key[A-Z]$/.test(e.code)) {
      const lower = e.code.slice(3).toLowerCase();
      if (KEY_AXES[lower]) return lower;
    }
    const k = typeof e.key === 'string' ? e.key : '';
    return KEY_AXES[k] ? k : (KEY_AXES[k.toLowerCase()] ? k.toLowerCase() : null);
  }

  function onKeyDown(e) {
    if (!locked || inputFocused()) return;
    const name = axisName(e);
    if (!name) return;
    keysDown.add(name);
    e.preventDefault();   // arrows must never scroll the page under the studio
  }

  function onKeyUp(e) {
    const name = axisName(e);
    if (name) keysDown.delete(name);
  }

  /** One frame of held-key flight. `speed` is world units/second: a fraction
   *  of the orbit distance with a floor, so it is brisk on a wide Purpose
   *  shot and precise down at Equip's gills. Shift 3x, Alt 0.35x. */
  function stepKeys(dt) {
    if (!locked || !keysDown.size || inputFocused()) return false;
    const dist = camera.position.distanceTo(controls.target);
    let speed = Math.max(0.5, dist * 0.1625);
    if (shiftHeld) speed *= 3;
    else if (altHeld) speed *= 0.35;
    let dx = 0, dy = 0, dz = 0;
    for (const k of keysDown) { const a = KEY_AXES[k]; dx += a[0]; dy += a[1]; dz += a[2]; }
    if (!dx && !dy && !dz) return false;
    translate(dx * speed * dt, dy * speed * dt, dz * speed * dt);
    return true;
  }

  let shiftHeld = false, altHeld = false;
  function onModifiers(e) { shiftHeld = e.shiftKey; altHeld = e.altKey; }
  function clearKeys() { keysDown.clear(); shiftHeld = altHeld = false; }

  /** Collapse the panel to its header pill. The body is the only thing hidden
   *  — the free cam, the re-claim animator and the canvas listeners all keep
   *  running, so a minimized studio still orbits. */
  function toggleMinimized() {
    const min = root.dataset.minimized !== 'true';
    root.dataset.minimized = min ? 'true' : 'false';
    minBtn.textContent = min ? '+' : '\u2212';
    minBtn.setAttribute('aria-expanded', min ? 'false' : 'true');
    minBtn.setAttribute('aria-label', (min ? 'Expand' : 'Minimize') + ' camera studio');
  }

  /** Hand the camera between the studio and the site. Locked = the studio owns
   *  it (the director is un-owned, so nothing writes the pose back); released
   *  = the director takes it and the next frame re-poses from journey p, which
   *  is how normal navigation can be tested from here. */
  function toggleLock() {
    locked = !locked;
    lockBtn.textContent = locked ? 'Lock Free Cam' : 'Release to Site';
    lockBtn.setAttribute('aria-pressed', locked ? 'true' : 'false');
    if (locked) {
      claimFreeCam();
      adopt(captureEdited());
    } else {
      anim = null;
      controls.enabled = false;
      const p = journey.p;
      director.setOwned(p > 1e-4);   // re-own only away from the hero pose
      if (director.owned) director.apply(p, 0);
    }
    render();
  }

  /** Copy the pose on screen to the clipboard and flash `Copied!` on the
   *  button that asked for it. `btn` is passed in rather than closed over so
   *  the POSE header's Copy and the free-camera card's Copy Pose share one
   *  implementation and each flashes its own label. */
  function copyPoseToClipboard(btn) {
    const c = cylOf(captureEdited().pos, edited.target);
    const payload = {
      stage,
      pos: [num(edited.pos.x), num(edited.pos.y), num(edited.pos.z)],
      target: [num(edited.target.x), num(edited.target.y), num(edited.target.z)],
      azDeg: num(c.az * DEG, 1),
      r: num(c.r),
      y: num(c.y),
      fov: num(edited.fov, 1),
      roll: num(edited.roll * DEG, 1),
      viewport: [window.innerWidth, window.innerHeight],
      prevLeg: legSummary(-1),
      nextLeg: legSummary(1),
    };
    const text = JSON.stringify(payload, null, 2);
    const label = btn.textContent;
    let restore = null;
    const done = () => {
      btn.textContent = 'Copied!';
      btn.dataset.copied = 'true';
      clearTimeout(restore);
      restore = setTimeout(() => {
        btn.textContent = label;
        delete btn.dataset.copied;
      }, 900);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(done, () => { fallbackCopy(text); done(); });
    } else {
      fallbackCopy(text);
      done();
    }
  }

  /** The leg from a neighbour's authored rest into the pose on screen
   *  (dir -1 = Prev -> Here), out of it (dir +1), or null at an end. */
  function legOf(dir) {
    const i = STAGES.indexOf(stage) + dir;
    if (i < 0 || i >= STAGES.length) return null;
    const here = copyPose(captureEdited());
    const there = restOf(STAGES[i]);
    return { name: LABELS[STAGES[i]], stats: dir < 0 ? legStats(there, here) : legStats(here, there) };
  }

  function legSummary(dir) {
    const leg = legOf(dir);
    if (!leg) return null;
    const s = leg.stats;
    return {
      to: leg.name, feel: s.feel,
      azDeg: num(s.az, 1), dist: num(s.dist), dy: num(s.dy),
      lookDeg: num(s.look, 1), fovDeg: num(s.dFov, 1), clear: num(s.clear),
    };
  }

  function renderLeg(leg, dir) {
    const label = dir < 0 ? 'Prev' : 'Next';
    const found = legOf(dir);
    if (!found) {
      leg.nameEl.textContent = label + ' \u2014';
      leg.feelEl.textContent = '\u2014';
      leg.feelEl.dataset.feel = 'smooth';
      leg.statsEl.textContent = 'no ' + (dir < 0 ? 'earlier' : 'later') + ' stage';
      leg.btn.disabled = true;
      return;
    }
    const s = found.stats;
    leg.nameEl.textContent = label + ' \u00b7 ' + found.name;
    leg.feelEl.textContent = FEEL_LABEL[s.feel];
    leg.feelEl.dataset.feel = s.feel;
    leg.statsEl.textContent = '\u0394az ' + minus(s.az) + '\u00b0   dist ' + s.dist.toFixed(1) + 'u   \u0394y ' + minus(s.dy) + 'u\n'
      + '\u0394look ' + s.look.toFixed(0) + '\u00b0   \u0394fov ' + minus(s.dFov) + '\u00b0   clear ' + s.clear.toFixed(1) + 'u';
    leg.btn.disabled = false;
  }

  const v3 = (v) => v.x.toFixed(2) + ', ' + v.y.toFixed(2) + ', ' + v.z.toFixed(2);

  function render() {
    captureEdited();
    const c = cylOf(edited.pos, edited.target);
    read.innerHTML = 'pos   <b>[' + v3(edited.pos) + ']</b>\n'
      + 'target <b>[' + v3(edited.target) + ']</b>\n'
      + 'az <b>' + (c.az * DEG).toFixed(1) + '\u00b0</b>  r <b>' + c.r.toFixed(2) + '</b>  y <b>' + c.y.toFixed(2) + '</b>\n'
      + 'fov <b>' + edited.fov.toFixed(1) + '</b>  roll <b>' + (edited.roll * DEG).toFixed(1) + '\u00b0</b>  stage <b>' + stage + '</b>';
    sliders.fov.slider.value = String(num(edited.fov, 1));
    sliders.fov.out.textContent = edited.fov.toFixed(1) + '\u00b0';
    sliders.roll.slider.value = String(num(edited.roll * DEG, 1));
    sliders.roll.out.textContent = (edited.roll * DEG).toFixed(1) + '\u00b0';
    renderLeg(legs['-1'], -1);
    renderLeg(legs[1], 1);
  }

  /* ---- registrations --------------------------------------------------
     ONE FRAME HOOK, TWO JOBS, AND THE ORDER IS WHY IT WORKS. journey.js's
     spine animator is registered before this one (main.js parks its slot at
     boot), so by the time this runs, applyFrame() has already re-owned the
     camera and written the authored pose for any stage past Mission. So the
     FIRST thing here is the re-claim: while `locked`, if the director took
     the camera back this frame (`owned` flipped true) — or the gesture flags
     were re-zeroed by the input policy — put them back before the frame is
     drawn. Without it, a drag on Inspire/Equip/Connect/Owned/Purpose is
     overwritten in the same frame it is made. OrbitControls' own damping
     needs no call here: the scene's existing 'controls' animator drives it. */
  const removeAnimator = sceneApi.addAnimator?.('cam-studio-preview', (_t, dt) => {
    if (locked && (director.owned || !controls.enabled || !controls.enableRotate)) claimFreeCam();
    // Held-key flight rides the render clock, so a held W is a smooth glide
    // rather than a key-repeat stutter (see the KEYBOARD FLIGHT block).
    const flying = stepKeys(dt);
    if (stepPreview(dt) || flying) render();
  });

  // Input isolation — see the module header. A gesture on the canvas while a
  // preview runs belongs to the user, so it stops the glide.
  claimInput(root, { modal: false });
  const swallow = (e) => { e.stopPropagation(); };
  for (const type of SWALLOWED) root.addEventListener(type, swallow);
  const onCanvas = (e) => { if (!root.contains(e.target)) anim = null; };
  canvas?.addEventListener('pointerdown', onCanvas, true);
  // Keyboard flight is page-wide (the canvas is not focusable), then filtered
  // by focus and by `locked` inside the handlers. `blur` clears the held set
  // so a key released while the tab is away never sticks.
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clearKeys);
  window.addEventListener('keydown', onModifiers);
  window.addEventListener('keyup', onModifiers);
  setDragMode('orbit');

  // Free cam: the site's journey policy lets go of the gesture flags and the
  // director says it does not own the pose (the animator keeps saying so).
  claimFreeCam();
  adopt(restOf('mission'));
  render();

  return {
    root,
    placeStage,
    /** The live proof surface: what the readout reads, no copies. */
    inspect() {
      const c = cylOf(edited.pos, edited.target);
      return {
        stage, locked,
        pos: [num(edited.pos.x), num(edited.pos.y), num(edited.pos.z)],
        target: [num(edited.target.x), num(edited.target.y), num(edited.target.z)],
        azDeg: num(c.az * DEG, 1), r: num(c.r), y: num(c.y),
        fov: num(edited.fov, 1), roll: num(edited.roll * DEG, 1),
      };
    },
    unmount() {
      for (const type of SWALLOWED) root.removeEventListener(type, swallow);
      canvas?.removeEventListener('pointerdown', onCanvas, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearKeys);
      window.removeEventListener('keydown', onModifiers);
      window.removeEventListener('keyup', onModifiers);
      clearKeys();
      if (typeof removeAnimator === 'function') removeAnimator();
      controls.enableRotate = orbit.rotate;
      controls.enableZoom = orbit.zoom;
      controls.enablePan = orbit.pan;
      controls.minDistance = orbit.minDistance;
      controls.maxDistance = orbit.maxDistance;
      controls.minPolarAngle = orbit.minPolarAngle;
      controls.maxPolarAngle = orbit.maxPolarAngle;
      releaseInput(root);
      root.remove();
      style.remove();
    },
  };
}
