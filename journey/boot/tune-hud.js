// journey/boot/tune-hud.js — THE ROUND 1 MOTION TUNING PANEL. Loaded only
// when the URL asked for it (?tune=1 — see the mount block beside
// `const T = getTuning()` near the top of main.js, which runs BEFORE the
// scene graph is built so a Replay Intro never leaves the page without a
// panel while it boots), so a bare `/` fetches none of this: no module, no
// <style>, no element, no listener, no timer. That is a contract, not an
// optimisation: the shipped page must be byte-identical in behaviour with
// and without the HUD code in the tree.
//
// WHAT IT TUNES, AND WHY THAT IS THE ONLY THING IT CAN TUNE. The hero intro
// is deliberately ONE-SHOT — organism/organism.js disposes the canvases and
// retires the animators as the growth completes, and there is no in-place
// lifecycle reset to invent. So the timing values (durations, ramps, spore
// scale) cannot be applied to a running intro: the panel edits the URL and
// REPLAYS, which is the honest comparison anyway (A/B against the same entry
// lifecycle). The two COMPOSITION values are different — they are a function
// of the viewport, the camera and the stylesheet, none of which is
// one-shot — so those preview live through the callback main.js hands in.
//
// THE EVENT STORY, because a floating panel over a scroll-driven journey is
// exactly where input leaks live. Two mechanisms, and the split matters:
//   · claimInput(root) is the journey's OWN seam (journey/ownership.js).
//     The travel transport reads ownerOf(e.target) on its window-CAPTURE
//     wheel/touch/key listeners and returns before preventDefault() and
//     before push(), so a HUD drag or scroll can never scrub the ride.
//     That registry is the ONLY thing that can stop those listeners.
//   · bubble-phase stopPropagation on the root then keeps the same events
//     away from the page's bubble-phase listeners (main.js's `b` serif key,
//     the CTA and logo clicks) — the half a registry cannot express.
// A CAPTURE-phase stopPropagation here is the trap and was rejected: it runs
// before the panel's own controls, so the drag it is meant to protect never
// reaches the slider. Phase is load-bearing; the panel is registered at the
// root, in the bubble phase, for exactly that reason.

import { SCHEMA, DEFAULTS, createTuning, growthSchedule } from './tune.js';
import { claimInput, releaseInput } from '../ownership.js';

/** Query keys a replay must never carry: they would replace the entry
 *  lifecycle the replay exists to compare, and `#/` is the journey's route
 *  namespace (the panel must not write a chapter hash either). */
const REPLAY_STRIP = ['rt', 'prelude', 'nointro', 'capture', 'introat'];

/** Below this width the panel starts collapsed — it is 292px wide and would
 *  otherwise own most of a phone screen the moment ?tune=1 is opened. */
const SMALL = 640;

const SWALLOWED = [
  'pointerdown', 'pointerup', 'pointermove', 'pointercancel',
  'click', 'dblclick', 'contextmenu',
  'wheel', 'touchstart', 'touchmove', 'touchend',
  'keydown', 'keyup', 'keypress',
];

/** Decimal places implied by a SCHEMA step (0.05 -> 2, 0.1 -> 1, 1 -> 0). */
function decimals(step) {
  const s = String(step);
  const dot = s.indexOf('.');
  return dot === -1 ? 0 : s.length - dot - 1;
}

/** A number a URL and a readout can both use: no float tails, no "+". */
function fmt(value, dp) {
  return Number(value.toFixed(dp)).toString();
}

/** The readout's unit. `x` and the unitless ramps/amplitudes all read as
 *  multipliers; everything else is the SCHEMA's own unit. */
function unitOf(unit) {
  return !unit || unit === 'x' ? '\u00d7' : unit;
}

/** One value through its SCHEMA row: finite or the row's default, clamped to
 *  the row's range, and SNAPPED TO THE ROW'S OWN GRID. The snap is what makes
 *  the −/+ buttons land on exactly the value a drag to the same place would,
 *  so a stepped and a dragged configuration cannot differ by a float tail —
 *  which matters because every one of them is written into the URL. */
function coerceStep(raw, p) {
  const v = Number(raw);
  if (!Number.isFinite(v)) return p.default;
  const snapped = Math.round(v / p.step) * p.step;
  const clamped = Math.min(p.max, Math.max(p.min, snapped));
  return Number(clamped.toFixed(decimals(p.step)));
}

function styleText() {
  return `
  .tune-hud {
    position: fixed; top: 72px; right: 20px; width: 292px;
    max-width: calc(100vw - 24px); z-index: 900;
    background: rgba(19, 15, 10, 0.94);
    border: 1px solid rgba(220, 171, 94, 0.28);
    border-radius: 12px;
    color: #f1e4cd;
    font: 500 11px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    letter-spacing: 0.04em;
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.5);
    backdrop-filter: blur(7px) saturate(1.05);
    -webkit-backdrop-filter: blur(7px) saturate(1.05);
    -webkit-user-select: none; user-select: none;
  }
  .tune-hud *, .tune-hud *::before, .tune-hud *::after { box-sizing: border-box; }
  .tune-head {
    display: flex; align-items: center; justify-content: space-between;
    gap: 8px; width: 100%; padding: 10px 12px;
    background: none; border: 0; border-radius: 12px 12px 0 0;
    color: inherit; font: inherit; letter-spacing: 0.16em;
    text-align: left; cursor: pointer;
  }
  .tune-head:hover { background: rgba(220, 171, 94, 0.06); }
  .tune-head:focus-visible { outline: 1px solid rgba(240, 200, 120, 0.7); outline-offset: -3px; }
  .tune-title { color: #f0d9a8; font-size: 10.5px; }
  .tune-chev {
    flex: none; width: 7px; height: 7px; margin-right: 2px;
    border-right: 1px solid rgba(220, 171, 94, 0.85);
    border-bottom: 1px solid rgba(220, 171, 94, 0.85);
    transform: rotate(45deg) translate(-1px, -1px);
    transition: transform 0.18s ease;
  }
  .tune-hud[data-collapsed="1"] .tune-chev { transform: rotate(-45deg) translate(-1px, 1px); }
  .tune-hud[data-collapsed="1"] .tune-body { display: none; }
  .tune-body {
    padding: 0 12px 12px;
    max-height: calc(100vh - 190px);
    overflow: auto; overscroll-behavior: contain;
  }
  .tune-group + .tune-group { margin-top: 13px; }
  .tune-group-head {
    display: flex; align-items: baseline; justify-content: space-between;
    gap: 8px; margin: 0 0 7px; padding-bottom: 4px;
    border-bottom: 1px solid rgba(220, 171, 94, 0.16);
    font-size: 9.5px; font-weight: 600; letter-spacing: 0.18em;
    text-transform: uppercase; color: #c9a97a;
  }
  .tune-note {
    font-size: 9px; font-weight: 500; letter-spacing: 0.02em;
    text-transform: none; color: #9c8a63;
  }
  .tune-row { margin-bottom: 9px; }
  .tune-row:last-child { margin-bottom: 0; }
  .tune-label {
    display: flex; align-items: baseline; justify-content: space-between;
    gap: 8px; font-size: 10px; color: #e5d5b7; cursor: pointer;
  }
  .tune-out { flex: none; color: #f3c877; font-variant-numeric: tabular-nums; }
  .tune-slider {
    -webkit-appearance: none; appearance: none;
    display: block; width: 100%; height: 15px; margin: 2px 0 0;
    background: transparent; cursor: pointer; touch-action: pan-y;
  }
  .tune-slider::-webkit-slider-runnable-track {
    height: 2px; border-radius: 2px; background: rgba(220, 171, 94, 0.28);
  }
  .tune-slider::-webkit-slider-thumb {
    -webkit-appearance: none; appearance: none;
    width: 11px; height: 11px; margin-top: -4.5px; border-radius: 50%;
    background: #e9be74; border: 1px solid rgba(0, 0, 0, 0.45);
    box-shadow: 0 0 8px rgba(233, 190, 116, 0.45);
  }
  .tune-slider::-moz-range-track {
    height: 2px; border-radius: 2px; background: rgba(220, 171, 94, 0.28);
  }
  .tune-slider::-moz-range-thumb {
    width: 11px; height: 11px; border-radius: 50%; border: 1px solid rgba(0, 0, 0, 0.45);
    background: #e9be74;
  }
  .tune-slider:focus-visible { outline: 1px solid rgba(240, 200, 120, 0.75); outline-offset: 2px; }
  .tune-actions { display: flex; gap: 6px; margin-top: 13px; }
  .tune-actions button {
    flex: 1 1 0; padding: 7px 4px;
    font: inherit; font-size: 9.5px; letter-spacing: 0.1em; text-transform: uppercase;
    color: #f0dcb4; background: rgba(220, 171, 94, 0.1);
    border: 1px solid rgba(220, 171, 94, 0.28); border-radius: 7px;
    cursor: pointer; white-space: nowrap;
  }
  .tune-actions button:hover { background: rgba(220, 171, 94, 0.2); }
  .tune-actions button:active { transform: translateY(1px); }
  .tune-actions button:focus-visible { outline: 1px solid rgba(240, 200, 120, 0.75); outline-offset: 2px; }
  .tune-hint {
    margin: 8px 0 0; font-size: 9px; letter-spacing: 0.02em; color: #8d7a5c;
  }
  /* ---- THE STEPPED ROW -------------------------------------------------
     A slider is the wrong instrument for "one notch bigger": it cannot be
     driven from the keyboard at a known increment and its thumb hides the
     value it is setting. Hero scale gets both — the track, and a pair of
     crisp −/+ buttons at the SCHEMA's own step, so a size can be dialled in
     exactly and read off the same readout. */
  .tune-step {
    display: flex; align-items: center; gap: 6px; margin-top: 2px;
  }
  .tune-step .tune-slider { flex: 1 1 auto; margin: 0; }
  .tune-step-btn {
    flex: none; width: 22px; height: 18px; padding: 0;
    display: inline-flex; align-items: center; justify-content: center;
    font: inherit; font-size: 12px; line-height: 1;
    color: #f0dcb4; background: rgba(220, 171, 94, 0.1);
    border: 1px solid rgba(220, 171, 94, 0.28); border-radius: 5px;
    cursor: pointer;
  }
  .tune-step-btn:hover { background: rgba(220, 171, 94, 0.2); }
  .tune-step-btn:active { transform: translateY(1px); }
  .tune-step-btn:focus-visible { outline: 1px solid rgba(240, 200, 120, 0.75); outline-offset: 2px; }
  /* ---- THE TRANSPORT -------------------------------------------------
     A floating bottom bar, centred over the bottom nav rail (78px clears the
     rail's own height on every breakpoint the hero composes for) and dressed
     from the SAME palette as the panel above it — one look, two surfaces.
     Full-width on a phone, a fixed column on a desktop, and never wider than
     the viewport it floats in. */
  .tune-transport {
    position: fixed; left: 50%; transform: translateX(-50%);
    bottom: 78px; z-index: 901;
    display: flex; align-items: center; gap: 10px;
    width: max-content; max-width: calc(100vw - 20px);
    padding: 8px 12px;
    background: rgba(19, 15, 10, 0.94);
    border: 1px solid rgba(220, 171, 94, 0.28);
    border-radius: 12px;
    color: #f1e4cd;
    font: 500 11px/1.3 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    letter-spacing: 0.04em;
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.5);
    backdrop-filter: blur(7px) saturate(1.05);
    -webkit-backdrop-filter: blur(7px) saturate(1.05);
    -webkit-user-select: none; user-select: none;
  }
  .tune-transport * { box-sizing: border-box; }
  .tune-t-btn {
    flex: none; display: inline-flex; align-items: center; justify-content: center;
    min-width: 30px; height: 26px; padding: 0 8px;
    font: inherit; font-size: 11px; letter-spacing: 0.06em;
    color: #f0dcb4; background: rgba(220, 171, 94, 0.1);
    border: 1px solid rgba(220, 171, 94, 0.28); border-radius: 7px;
    cursor: pointer; white-space: nowrap;
  }
  .tune-t-btn:hover { background: rgba(220, 171, 94, 0.2); }
  .tune-t-btn:active { transform: translateY(1px); }
  .tune-t-btn:focus-visible { outline: 1px solid rgba(240, 200, 120, 0.75); outline-offset: 2px; }
  .tune-t-play { min-width: 38px; font-size: 13px; color: #f3c877; }
  .tune-t-btn[data-step] { min-width: 46px; font-size: 9.5px; letter-spacing: 0.02em; }
  .tune-t-track { flex: 1 1 auto; min-width: 120px; position: relative; display: flex; flex-direction: column; gap: 2px; }
  .tune-t-range {
    -webkit-appearance: none; appearance: none;
    display: block; width: 100%; height: 16px; margin: 0;
    background: transparent; cursor: pointer; touch-action: pan-y;
  }
  .tune-t-range::-webkit-slider-runnable-track {
    height: 3px; border-radius: 3px; background: rgba(220, 171, 94, 0.28);
  }
  .tune-t-range::-webkit-slider-thumb {
    -webkit-appearance: none; appearance: none;
    width: 13px; height: 13px; margin-top: -5px; border-radius: 50%;
    background: #e9be74; border: 1px solid rgba(0, 0, 0, 0.45);
    box-shadow: 0 0 9px rgba(233, 190, 116, 0.5);
  }
  .tune-t-range::-moz-range-track { height: 3px; border-radius: 3px; background: rgba(220, 171, 94, 0.28); }
  .tune-t-range::-moz-range-thumb {
    width: 13px; height: 13px; border-radius: 50%; border: 1px solid rgba(0, 0, 0, 0.45);
    background: #e9be74;
  }
  .tune-t-range:focus-visible { outline: 1px solid rgba(240, 200, 120, 0.75); outline-offset: 3px; }
  .tune-t-ticks {
    display: flex; justify-content: space-between; gap: 6px;
    font-size: 8px; letter-spacing: 0.04em; color: #9c8a63; text-transform: uppercase;
  }
  .tune-t-read {
    flex: none; min-width: 132px; text-align: right;
    font-variant-numeric: tabular-nums; color: #f3c877;
  }
  `;
}

/** Current URL with REPLAY_STRIP keys and the route hash removed. Everything
 *  else — ?tune=1, every tuning value, any other flag the visitor loaded
 *  with — is preserved verbatim. */
function replayUrl() {
  const url = new URL(location.href);
  for (const key of REPLAY_STRIP) url.searchParams.delete(key);
  url.hash = '';
  return url.toString();
}

/** Reset keeps ?tune=1 and deletes ONLY the SCHEMA's own keys. */
function resetUrl() {
  const url = new URL(location.href);
  for (const p of SCHEMA) url.searchParams.delete(p.key);
  url.searchParams.set('tune', '1');
  url.hash = '';
  return url.toString();
}

/** A same-URL assign is a no-op in some engines where only the hash differs;
 *  a replay must be a real navigation, so fall back to reload(). */
function goTo(url) {
  if (url === location.href) location.reload();
  else location.assign(url);
}

/** Selectable-text fallback: an off-screen textarea plus the native copy
 *  command, for engines with no clipboard API (or a page that never earned
 *  the permission). */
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
 * Mount the panel. `tuning` is main.js's resolved configuration (the same
 * frozen object the scene and the audio were given), and
 * `onCompositionPreview(draftTuning)` is the live composition path — it is
 * called with a fresh tuning object on every Composition slider move.
 *
 * Returns a handle with `unmount()`; the page never calls it (the panel is a
 * page-lifetime singleton), it exists so the module owns what it registers.
 */
export function mountTuneHUD({ tuning = DEFAULTS, transport = null, onCompositionPreview } = {}) {
  if (typeof document === 'undefined') return null;
  if (document.querySelector('.tune-hud')) return null; // one panel per page

  // The live draft: plain, mutable, one entry per SCHEMA key, seeded from the
  // URL-resolved configuration (so an edited URL reopens on its own values).
  const values = {};
  for (const p of SCHEMA) {
    const v = Number(tuning?.[p.key]);
    values[p.key] = Number.isFinite(v) ? v : p.default;
  }
  const draftTuning = () => createTuning(values);

  const style = document.createElement('style');
  style.setAttribute('data-tune-hud', '');
  style.textContent = styleText();
  document.head.appendChild(style);

  const root = document.createElement('div');
  root.className = 'tune-hud';
  /* Collapsed state is remembered across reloads, not re-derived from the
     viewport alone. An expanded panel on a phone is a deliberate state, and
     a Replay Intro (or any reload) used to throw it away and re-collapse the
     panel, because width was the only input. The URL/history entry is the
     authority: `tuneOpen` is written by writeUrl() below on every move, on
     collapse, and explicitly on replay. A first visit with no state still
     falls back to the width rule. */
  root.dataset.collapsed = window.innerWidth < SMALL && !history.state?.tuneOpen ? '1' : '0';
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', 'Motion tuning');

  const body = document.createElement('div');
  body.className = 'tune-body';
  body.id = 'tune-hud-body';

  const head = document.createElement('button');
  head.type = 'button';
  head.className = 'tune-head';
  head.setAttribute('aria-controls', body.id);
  head.setAttribute('aria-expanded', root.dataset.collapsed === '1' ? 'false' : 'true');
  head.innerHTML = '<span class="tune-title">MYCELIAL / MOTION</span>'
    + '<span class="tune-chev" aria-hidden="true"></span>';

  const out = {};   // key -> readout element
  const notes = {}; // group -> effective-duration note element
  const inputs = {}; // key -> slider

  const groups = [...new Set(SCHEMA.map(p => p.group))];

  /* The URL is the panel's state: every move is written back through
     history.replaceState, so a copy of the address bar is a complete
     description of what is on screen, and the replay reloads exactly it.
     Only SCHEMA keys, ?tune=1 and the panel's own `tuneOpen` flag are
     touched — every other param the visitor arrived with survives, and the
     route hash is left alone.

     `url` is optional so a caller can hand in a DIFFERENT address (the
     Replay Intro hands in the stripped replay URL) and still get this one
     serializer — one implementation, so the replayed page can never open
     with a different draft than the one that was on screen. */
  function writeUrl(url = new URL(location.href)) {
    url.searchParams.set('tune', '1');
    for (const p of SCHEMA) {
      url.searchParams.set(p.key, fmt(values[p.key], decimals(p.step)));
    }
    history.replaceState({ ...history.state, tuneOpen: root.dataset.collapsed === '0' }, '', url);
  }

  function refreshNotes() {
    const s = growthSchedule(draftTuning());
    if (notes.Ground) notes.Ground.textContent = 'groundDur ' + s.groundDur.toFixed(2) + 's';
    if (notes.Growth) notes.Growth.textContent = 'sporeDur ' + s.sporeDur.toFixed(2) + 's';
  }

  for (const group of groups) {
    const section = document.createElement('section');
    section.className = 'tune-group';

    const h = document.createElement('h3');
    h.className = 'tune-group-head';
    const name = document.createElement('span');
    name.textContent = group;
    h.appendChild(name);
    // The two constrained durations are the point of showing a note at all:
    // growthDur and groundDur are capped downstream (tune.js growthSchedule),
    // so a slider at its extreme is not the duration the intro will run.
    if (group === 'Ground' || group === 'Growth') {
      const note = document.createElement('span');
      note.className = 'tune-note';
      notes[group] = note;
      h.appendChild(note);
    }
    section.appendChild(h);

    for (const p of SCHEMA) {
      if (p.group !== group) continue;
      const dp = decimals(p.step);
      const row = document.createElement('div');
      row.className = 'tune-row';

      const label = document.createElement('label');
      label.className = 'tune-label';
      label.htmlFor = 'tune-' + p.key;
      const text = document.createElement('span');
      text.textContent = p.label;
      const readout = document.createElement('span');
      readout.className = 'tune-out';
      readout.textContent = values[p.key].toFixed(dp) + ' ' + unitOf(p.unit);
      out[p.key] = readout;
      label.append(text, readout);

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.className = 'tune-slider';
      slider.id = 'tune-' + p.key;
      slider.min = String(p.min);
      slider.max = String(p.max);
      slider.step = String(p.step);
      slider.value = String(values[p.key]);
      inputs[p.key] = slider;

      /** One move, from EITHER control: the slider and the −/+ buttons run
       *  this and nothing else, so a stepped value and a dragged one cannot
       *  disagree about what the URL, the readout or the live preview say. */
      const commit = (raw) => {
        const v = coerceStep(raw, p);
        values[p.key] = v;
        slider.value = String(v);
        out[p.key].textContent = v.toFixed(dp) + ' ' + unitOf(p.unit);
        writeUrl();
        refreshNotes();
        // Composition is the one group that is not part of the one-shot
        // intro: its values move the live camera and the page's own
        // composition variables, through the same path a resize uses.
        if (p.group === 'Composition') onCompositionPreview?.(draftTuning());
      };

      slider.addEventListener('input', () => commit(slider.value));

      /* The two COMPOSITION multipliers a visitor reaches for repeatedly —
       * Hero scale and Hero text scale — carry a pair of NOTCH buttons beside
       * their track. They are the SCHEMA's own step, snapped to the same grid
       * the slider uses, and they go through commit() — the single writer, so
       * a stepped value and a dragged one cannot disagree. */
      if (p.key === 'heroScale' || p.key === 'heroTextScale') {
        const stepRow = document.createElement('div');
        stepRow.className = 'tune-step';
        const notch = (dir) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'tune-step-btn';
          b.dataset.tuneStep = dir > 0 ? '+1' : '-1';
          b.textContent = dir > 0 ? '+' : '\u2212';
          b.setAttribute('aria-label', (dir > 0 ? 'Increase ' : 'Decrease ') + p.label);
          b.addEventListener('click', (e) => {
            e.preventDefault();
            commit(values[p.key] + dir * p.step);
          });
          return b;
        };
        stepRow.append(notch(-1), slider, notch(1));
        row.append(label, stepRow);
      } else {
        row.append(label, slider);
      }
      section.appendChild(row);
    }
    body.appendChild(section);
  }

  const actions = document.createElement('div');
  actions.className = 'tune-actions';
  const ACTIONS = [
    ['replay', 'Replay Intro'],
    ['reset', 'Reset'],
    ['copy', 'Copy URL'],
  ];
  for (const [act, label] of ACTIONS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.tuneAction = act;
    b.textContent = label;
    actions.appendChild(b);
  }
  const hint = document.createElement('p');
  hint.className = 'tune-hint';
  hint.textContent = 'Timing changes apply on replay.';
  body.append(actions, hint);

  actions.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-tune-action]');
    if (!btn) return;
    e.preventDefault();
    if (btn.dataset.tuneAction === 'replay') {
      /* Replay Intro is a REAL document reload, not an assign to a URL that
         may differ only in its hash. replayUrl() strips the entry-lifecycle
         flags and the route hash; writeUrl() then commits the complete
         CURRENT draft (tune=1 plus every live value) and persists the
         expanded/collapsed state onto that same entry — so the page that
         comes back is unambiguously the panel exactly as it stands. */
      writeUrl(new URL(replayUrl()));
      location.reload();
    } else if (btn.dataset.tuneAction === 'reset') {
      goTo(resetUrl());
    } else {
      const label = btn.textContent;
      const done = () => {
        btn.textContent = 'Copied';
        setTimeout(() => { btn.textContent = label; }, 900);
      };
      const url = location.href;
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(url).then(done, () => { fallbackCopy(url); done(); });
      } else {
        fallbackCopy(url);
        done();
      }
    }
  });

  head.addEventListener('click', () => {
    const collapsed = root.dataset.collapsed === '1' ? '0' : '1';
    root.dataset.collapsed = collapsed;
    head.setAttribute('aria-expanded', collapsed === '1' ? 'false' : 'true');
    // Same serializer as every slider move: it is what records `tuneOpen`.
    writeUrl();
  });

  root.append(head, body);
  document.body.appendChild(root);

  /* ---- THE TRANSPORT BOX --------------------------------------------
     Play/Pause, −/+50 ms nudges and one range over 0..durationMs, with the
     phase names the timing SCHEMA already implies printed under the track so
     a scrub reads as "before the handoff" / "in the ground crawl" / "the
     plume" rather than as a bare number.

     THIS BOX OWNS NO CLOCK (Astra R2; audit §2.E). It renders the
     controller's state and never invents it: there is no `playing` flag
     here, no `scrubbing` flag, no polling rAF. The controller advances on
     the scene's own frame callback and calls back into `render(frame)`;
     input handlers below only call the controller and let its next frame
     update the display. That is the whole of the fix for B9's "multiple
     contradictory playback states and clocks". A panel mounted without a
     controller (a probe, a future caller) renders the same box inert. */
  const ticks = ['Handoff 0s', 'Ground', 'Stalk', 'Rim', 'Dome', 'Spores', 'Rest'];
  const bar = document.createElement('div');
  bar.className = 'tune-transport';
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Sequence transport');

  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = 'tune-t-btn tune-t-play';
  playBtn.dataset.tuneTransport = 'play';
  playBtn.setAttribute('aria-label', 'Play');
  playBtn.textContent = '\u25b6';

  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'tune-t-btn';
  back.dataset.step = '-50';
  back.textContent = '\u221250ms';

  const fwd = document.createElement('button');
  fwd.type = 'button';
  fwd.className = 'tune-t-btn';
  fwd.dataset.step = '+50';
  fwd.textContent = '+50ms';

  const track = document.createElement('div');
  track.className = 'tune-t-track';
  const range = document.createElement('input');
  range.type = 'range';
  range.className = 'tune-t-range';
  range.min = '0';
  // INTEGER MILLISECONDS, so a value such as 5775 ms is exactly reachable
  // (Astra §2.E) — a 0.01 s step could not name it.
  range.max = String(Math.max(1, Math.round(transport?.durationMs ?? 1)));
  range.step = '1';
  range.value = '0';
  range.setAttribute('aria-label', 'Sequence position (milliseconds)');
  const tickRow = document.createElement('div');
  tickRow.className = 'tune-t-ticks';
  for (const label of ticks) {
    const span = document.createElement('span');
    span.textContent = label;
    tickRow.appendChild(span);
  }
  track.append(range, tickRow);

  const read = document.createElement('div');
  read.className = 'tune-t-read';
  read.textContent = 't = 0.00s \u00b7 p = 0.00';

  bar.append(playBtn, back, fwd, track, read);
  document.body.appendChild(bar);

  // The controller this box renders. It is bound lazily: main.js builds the
  // transport only once the scene exists, and the panel mounts before that,
  // so a controller may be null here and arrive via bind(). With no
  // controller the box still renders a consistent inert state — nothing
  // below asserts one exists.
  let ctrl = transport;
  // While the pointer is down on the track, the thumb is NOT written back —
  // a programmatic write would fight the drag. This is the only piece of
  // input state the box keeps, and it is transient by design (Astra §2.E).
  let dragging = false;

  function fmtSec(ms) { return (ms / 1000).toFixed(2) + 's'; }

  /** Render a frame the controller produced. The box never advances its own
   *  readout: every number here IS the authoritative position. */
  function render(frame) {
    const ms = Number(frame?.positionMs) || 0;
    const dur = Number(frame?.durationMs) || 0;
    /* NO PROBE, NO SECOND ANSWER. This box used to install its own reading of
       "is the handoff behind us?" on the entry (`setExitProbe`), refreshed
       every frame. The entry does not need it: whether an exit may destroy it
       is decided once, from the URL that opened this panel, and lives on the
       entry as `retainOnExit` (main.js sets it; see PARK / DISPOSE in
       organism/macro-entry.js). A probe that could be null, stale, or — at
       one call site — an error message in a boolean's place, is exactly the
       ambiguity this panel no longer maintains. */
    read.textContent = 't = ' + fmtSec(ms) + ' \u00b7 ' + fmtSec(dur);
    if (!dragging) range.value = String(Math.round(ms));
    const playing = !!frame?.playing;
    playBtn.textContent = playing ? '\u23f8' : '\u25b6';
    playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  }

  playBtn.addEventListener('click', () => {
    if (!ctrl) return;
    if (ctrl.playing) ctrl.pause(); else ctrl.play();
  });
  // ±50 ms on the AUTHORITATIVE position (Astra §2.E), and both nudges pause
  // first — you nudge to look at a frame.
  back.addEventListener('click', () => ctrl?.step(-50));
  fwd.addEventListener('click', () => ctrl?.step(50));
  // A drag pauses IMMEDIATELY and evaluates every input; releasing the
  // pointer leaves it paused (Astra §2.E). Keyboard seek takes the same path.
  range.addEventListener('pointerdown', () => {
    dragging = true;
    ctrl?.scrub(Number(range.value));
  });
  const endScrub = () => { dragging = false; };
  range.addEventListener('pointerup', endScrub);
  range.addEventListener('pointercancel', endScrub);
  range.addEventListener('input', () => { dragging = true; ctrl?.scrub(Number(range.value)); });
  range.addEventListener('change', () => { dragging = false; });

  // Space toggles play/pause — but never while a control has focus, where
  // Space already means "activate this button/slider".
  function onKey(e) {
    if (e.key !== ' ' && e.code !== 'Space') return;
    const el = document.activeElement;
    const tag = el?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return;
    e.preventDefault();
    if (!ctrl) return;
    if (ctrl.playing) ctrl.pause(); else ctrl.play();
  }
  window.addEventListener('keydown', onKey);

  render({ positionMs: 0, durationMs: Math.max(1, Math.round(ctrl?.durationMs ?? 1)), playing: false });

  /* The two halves of input isolation — see the module header. `claimInput`
   * is the journey's own registry (window-CAPTURE travel listeners read it);
   * the bubble-phase swallows keep the rest of the page's listeners out. */
  claimInput(root, { modal: false });
  claimInput(bar, { modal: false });
  const swallow = (e) => { e.stopPropagation(); };
  for (const type of SWALLOWED) { root.addEventListener(type, swallow); bar.addEventListener(type, swallow); }

  refreshNotes();

  return {
    root,
    transport: bar,
    /** Bind the controller once main.js has built it (Astra §2.E — the
     *  transport is disabled until its evaluator exists). The panel renders
     *  whatever frame the controller hands it through render(frame). */
    bind(controller) {
      ctrl = controller;
      if (ctrl) {
        range.max = String(Math.max(1, Math.round(ctrl.durationMs)));
        render({ positionMs: ctrl.positionMs, durationMs: ctrl.durationMs, playing: ctrl.playing });
      }
      return ctrl;
    },
    /** The controller's per-frame render hook (Astra §2.B: the evaluator runs
     *  before the render, and the HUD renders controller state). */
    render(frame) { render(frame); },
    unmount() {
      for (const type of SWALLOWED) { root.removeEventListener(type, swallow); bar.removeEventListener(type, swallow); }
      window.removeEventListener('keydown', onKey);
      releaseInput(root);
      releaseInput(bar);
      root.remove();
      bar.remove();
      style.remove();
    },
  };
}
