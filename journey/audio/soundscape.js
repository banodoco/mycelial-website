import { claimInput, releaseInput } from '../ownership.js';
import { createColony } from './score.js';

const preference = 'mycelial.sound';
const playbackGain = 0.39;
const panAt = x => Math.min(0.6, Math.max(-0.6, (x / window.innerWidth - 0.5) * 1.2));
const markerPan = h => Number.isFinite(h.sx) ? panAt(h.sx) : 0;
const worldPan = x => Math.max(-0.65, Math.min(0.65, x * 0.65));
const controls = 'a[href], button, .j-hotzone, [data-strand]';

// These are the camera coordinates used to render the Gills study. Measure
// movement from the last audible pose, including blended and reversed flights.
// Orbit and approach have direction. A seek or resumed tab has no velocity.
export function cameraMix(previous, pose, seconds, soilY) {
  const h = pose.y - soilY;
  const height = h < 0.4 ? -Math.min(1, (0.4 - h) / 1.44) : Math.max(0, Math.min(1, (h - 2.8) / 6));
  if (!previous || seconds <= 0 || seconds > 0.6) return { height, turn: 0, approach: 0, climb: 0 };
  const turn = previous.fwdX * pose.fwdZ - previous.fwdZ * pose.fwdX;
  const approach = (pose.x - previous.x) * pose.fwdX + (pose.z - previous.z) * pose.fwdZ;
  return {
    height,
    turn: Math.tanh(0.76 * turn / seconds),
    approach: Math.tanh(approach / (6 * seconds)),
    climb: Math.tanh((pose.y - previous.y) / (3 * seconds)),
  };
}

// On a long ascent let the first movement breathe, then leave the sky
// quiet for reading. A new descent gets its own, slightly different breath.
export function windEnvelope(seconds) {
  return Math.exp(-Math.max(0, seconds - 0.48) / 0.34);
}

// Two bars of the site's score rendered offline at playbackGain (seed 8723,
// beats 5–12). Each group is one sample of the seven bands, scaled to 0–9.
// The muted meter can follow the music without starting an AudioContext.
const previewBands = `
  1454040 1351342 9640022 0140333 0352342 1062023 1462443 1052334
  6275334 3254024 2774024 2135234 2235133 2235334 2336434 2226235
  1347046 1237343 8554215 3105025 0015225 0015333 2754345 1344433
  7353434 2045323 0656334 1256333 1367545 1367444 1868444 1357434
  1546534 1026134 9534323 5125322 1326233 1026332 1436132 1015232
  7454430 3123010 1823220 1104430 1304430 1314430 6422110 0003321
  0116640 1115631 9531412 1202523 0002533 1013532 2755743 1224743
  1024623 1024622 1644632 1114643 1103642 1003742 1103740 1103730
`.trim().split(/\s+/);
const sampleMs = 60000 / 94 / 8; // Eight samples per beat at the score's tempo.

// Read the final mix on a parallel tap. The seven strokes cover the kick,
// low strings, voice, upper harmonics and fine grain, from left to right.
function soundMeter(button) {
  const paths = [...button.querySelectorAll('svg path')];
  const still = paths.map(p => p.getAttribute('d'));
  const edges = [35, 118, 190, 300, 520, 900, 1800, 6000];
  const floor = [-60, -66, -67, -68, -74, -80, -92];
  const travel = [6, 9, 12, 10, 12, 9, 6];
  const range = [16, 20, 19, 18, 19, 22, 25];
  const levels = new Float32Array(paths.length);
  // Read the opening wave once before paint() retires its CSS animation.
  // Begin the meter at those heights instead of collapsing all seven bars.
  if (button.takeSoundRequest && paths.length === travel.length) {
    const svg = paths[0].ownerSVGElement;
    const unit = svg.getBoundingClientRect().height / svg.viewBox.baseVal.height;
    if (unit > 0) paths.forEach((path, i) => {
      const height = path.getBoundingClientRect().height / unit;
      levels[i] = Math.max(0, Math.min(1, (height - 2) / travel[i]));
    });
  }
  let connected = null, frame = null;
  let analyser, bins, edgesInBins, lastTime;

  function liveLevel(i) {
    let db = floor[i];
    for (let j = edgesInBins[i]; j < edgesInBins[i + 1]; j++) db = Math.max(db, bins[j]);
    return Math.min(1, (db - floor[i]) / range[i]);
  }

  function draw(time) {
    analyser?.getFloatFrequencyData(bins);
    const sample = previewBands[Math.floor(time / sampleMs) % previewBands.length];
    // Ease into each hit and let go more slowly. Cap the elapsed time
    // so one long frame cannot snap a bar across its full range.
    const dt = Math.min(40, Math.max(0, time - lastTime));
    const attack = 1 - Math.exp(-dt / 75);
    const release = 1 - Math.exp(-dt / 190);
    lastTime = time;
    for (let i = 0; i < paths.length; i++) {
      const target = analyser ? liveLevel(i) : Number(sample[i]) / 9;
      const delta = target - levels[i];
      levels[i] += delta * (delta > 0 ? attack : release);
      const half = 1 + Math.round(levels[i] * travel[i] * 2) / 4;
      const d = `M${4 + 4 * i} ${12 - half}v${2 * half}`;
      if (paths[i].getAttribute('d') !== d) paths[i].setAttribute('d', d);
    }
    frame = requestAnimationFrame(draw);
  }

  return (source, animate) => {
    if (!animate) source = null;
    if (paths.length !== travel.length || (source === connected && animate === (frame !== null))) return;
    if (connected) connected.disconnect(analyser);
    connected = source;
    analyser = null;
    if (!animate) {
      cancelAnimationFrame(frame);
      frame = null;
      levels.fill(0);
      paths.forEach((p, i) => p.setAttribute('d', still[i]));
      return;
    }
    if (source) {
      const ctx = source.context;
      analyser = ctx.createAnalyser();
      analyser.fftSize = ctx.sampleRate > 64000 ? 4096 : 2048;
      analyser.smoothingTimeConstant = 0;
      bins = new Float32Array(analyser.frequencyBinCount);
      edgesInBins = edges.map(hz => Math.min(bins.length, Math.ceil(hz * analyser.fftSize / ctx.sampleRate)));
      connected.connect(analyser);
    }
    // Keep the same animation and bar heights across a mute or unmute.
    if (frame === null) {
      lastTime = performance.now();
      draw(lastTime); // Commit the starting heights in the same frame as the handoff.
    }
  };
}

export function attachSoundscape(button, landingStatus) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!button || !Audio) return null;
  const meter = soundMeter(button);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  reduced.addEventListener('change', paint);
  // Only an explicit opt-in can start sound. Missing or unavailable storage
  // leaves this visit silent until the visitor presses the button.
  const request = button.takeSoundRequest?.();
  let enabled = request?.enabled ?? false;
  try {
    if (request) localStorage.setItem(preference, enabled ? 'on' : 'off');
    else enabled = localStorage.getItem(preference) === 'on';
  } catch {}
  let ctx = request?.context;
  if (ctx) ctx.onstatechange = stateChanged;
  let score, timer, pauseTimer, previous, pending, mix;
  let explicitPlay = !!request?.enabled, usingPlayback = false;
  let sampledAt = -1;
  let liveIntro, heardStage;
  let sky = 0, windStart, windDuration;
  const audible = () => enabled && score && ctx.state === 'running' && !document.hidden;

  function paint() {
    const playing = !!audible();
    button.setAttribute('aria-pressed', String(playing));
    button.dataset.action = playing ? 'Mute sound' : enabled ? 'Play sound' : 'Enable sound';
    button.classList.toggle('waiting', enabled && !playing);
    button.classList.toggle('playing', playing);
    meter(playing ? score.output : null, !reduced.matches && !document.hidden && !button.hidden);
  }

  // On iOS, Web Audio in the default session can run silently with the
  // ringer off. Only an explicit Play should claim the media channel, which
  // may interrupt audio from another app. Leave other session types alone.
  function playbackSession(active) {
    try {
      const session = navigator.audioSession;
      if (active && session?.type === 'auto') {
        session.type = 'playback';
        usingPlayback = true;
      } else if (!active && usingPlayback) {
        if (session?.type === 'playback') session.type = 'auto';
        usingPlayback = false;
      }
    } catch { /* The host may not allow changing the audio session. */ }
  }

  function pause() {
    playbackSession(false);
    clearInterval(timer);
    timer = null;
    clearTimeout(pauseTimer);
    pending = previous = mix = null;
    sampledAt = -1;
    if (!score) return;
    if (sky) score.endReading();
    score.volume(0, ctx.currentTime, 0.018);
    const suspend = () => ctx.suspend().catch(() => {});
    if (document.hidden) suspend();
    else pauseTimer = setTimeout(suspend, 145);
  }

  function failed() {
    playbackSession(false);
    meter(null, false);
    enabled = false;
    clearInterval(timer);
    releaseInput(button);
    button.hidden = true;
    ctx?.close().catch(() => {});
  }

  function stateChanged() {
    if (enabled && !document.hidden && ctx.state === 'running' && !timer) {
      try {
        // Only the room and grain are seeded per visit. Resuming a muted
        // or backgrounded page keeps its existing voices and clock.
        score ??= createColony(ctx, Math.floor(Math.random() * 2 ** 32));
        score.volume(playbackGain, ctx.currentTime, 0.026);
        // Audio can start between slow WebGL frames. Read the growth clock
        // now and give the output fade a short lead over the first strike.
        if (liveIntro && !liveIntro.complete) growth(liveIntro, 0.035);
        const schedule = () => score.schedule(ctx.currentTime + 1.6);
        schedule();
        timer = setInterval(schedule, 500);
      } catch { failed(); }
    }
    paint();
  }

  // Try autoplay without building the synth or running a scheduler while
  // the browser is waiting for activation. Resume on the gesture itself.
  function start(gesture = false) {
    if (!enabled || document.hidden) return;
    clearTimeout(pauseTimer);
    if (explicitPlay) playbackSession(true);
    try {
      if (!ctx) {
        ctx = new Audio();
        ctx.onstatechange = stateChanged;
      }
      if (ctx.state !== 'running' && (gesture || score)) {
        ctx.resume().then(stateChanged, () => {
          if (ctx.state !== 'running') playbackSession(false);
          paint();
        });
      }
      stateChanged();
    } catch { failed(); }
  }

  function gesture(event) {
    if (!event.isTrusted || button.contains(event.target) || !enabled || audible()) return;
    if (event.type === 'keydown' && (event.repeat || event.metaKey || event.ctrlKey || event.altKey)) return;
    if (event.type === 'pointerdown' && event.pointerType !== 'mouse') return;
    start(true);
  }

  function cue(event) {
    if (!event.isTrusted || !audible()) return;
    const target = event.target.closest?.(controls);
    if (!target || target === button || target.closest('[inert], [aria-disabled="true"]')) return;
    if (event.type === 'pointerover' && (event.pointerType === 'touch' || target.contains(event.relatedTarget))) return;
    if (event.type === 'focusin' && !target.matches(':focus-visible')) return;
    const pan = event.clientX ? panAt(event.clientX) : 0;
    const strand = target.dataset.strand || target.querySelector('[data-strand]')?.dataset.strand;
    if (strand) {
      score.word(strand, true, pan);
      return;
    }
    const id = target.dataset.node || target.dataset.chapter || target.getAttribute('href') || target.className;
    score.cue(event.type === 'click', pan, String(id));
  }

  button.addEventListener('click', () => {
    enabled = !audible();
    explicitPlay = enabled;
    try { localStorage.setItem(preference, enabled ? 'on' : 'off'); } catch {}
    if (enabled) start(true);
    else pause();
    paint();
  });
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'])
    document.addEventListener(type, gesture, true);
  for (const type of ['pointerover', 'focusin', 'click'])
    document.addEventListener(type, cue, true);
  const hide = () => { meter(null, false); pause(); };
  const restore = () => enabled ? start() : paint();
  document.addEventListener('visibilitychange', () => document.hidden ? hide() : restore());
  window.addEventListener('pagehide', hide);
  window.addEventListener('pageshow', restore);
  // The intro and journey capture touchmove and can cancel the native click.
  // Leave contacts that start on this button with the browser.
  claimInput(button);
  button.hidden = false;
  button.disabled = false;
  paint();
  start(explicitPlay);

  // The prelude can arrive before the first scene frame. Sample its worker
  // mirror only until impact. Never replay a landing after a late unlock.
  const preludeDeadline = performance.now() + 30000;
  let fell = false;
  function followSpore() {
    if (!landingStatus || performance.now() > preludeDeadline) return;
    const state = landingStatus();
    if (state.firstImpact) {
      if (audible() && state.impactAgeSeconds < 0.25) score.grow('land');
      landingStatus = null;
      return;
    }
    if (!fell && state.falling) {
      fell = true;
      if (audible()) score.grow('fall');
    }
    setTimeout(followSpore, 65);
  }
  if (landingStatus) followSpore();

  function growth(intro, lead = 0) {
    landingStatus = null;
    liveIntro = intro;
    if (!audible()) return;
    const stage = intro.growthStage;
    if (!stage || stage === heardStage) return;
    heardStage = stage;
    score.grow(stage, ctx.currentTime + lead);
  }

  // Light and label are separate moments. Consume each on its visual
  // frame, including silent placements, so enabling audio cannot replay it.
  const lit = new Set();
  const revealed = new Set();
  let chapter, networkSeen = false;
  function present(id, hotspots, manifesto, dt) {
    const direction = manifesto?.active ? (manifesto.returning ? -1 : 1) : 0;
    if (direction !== sky) {
      if (sky === 1) score?.endReading();
      sky = direction;
      networkSeen = false;
      windStart = null;
      windDuration = 0.88 + 0.24 * Math.random();
    }
    // The mobile camera exposes the ground later. Follow the actual field
    // gate once, consuming silent placements and never sounding the descent.
    if (sky === 1 && manifesto.networkVisible && !networkSeen) {
      networkSeen = true;
      if (dt > 0 && audible()) score.ground();
    }
    if (chapter !== id) {
      chapter = id;
      lit.clear();
      revealed.clear();
    }
    if (sky || !['inspire', 'equip', 'connect'].includes(id)) return;
    for (const h of hotspots) {
      if (h.chapter !== id || revealed.has(h.id)) continue;
      const light = h.reveal?.() ?? 0;
      // The lip's glow leads the slower formation of its text marker.
      if (id === 'inspire' && !lit.has(h.id) && light > 0.08) {
        lit.add(h.id);
        if (dt > 0 && audible()) score.shimmer(h.id, markerPan(h), false);
      }
      // A small screen can suppress the label while the actual hub still
      // lights. In that case follow the ember's own reveal.
      const shown = h.ariaShown && h.a >= 0.2;
      if (!shown && (h.placeable || light < 0.78)) continue;
      revealed.add(h.id);
      if (dt > 0 && audible()) score.arrive(h.id, markerPan(h));
    }
  }

  function trail(id, progress, dt, hubX) {
    if (chapter !== 'connect' || sky || progress < 0.12 || lit.has(id)) return;
    lit.add(id);
    // If a slow frame has already reached the hub, keep just its pluck.
    if (progress < 0.85 && dt > 0 && audible())
      score.shimmer(id, worldPan(hubX(id)), true);
  }

  function bloom(index, tier, x) {
    if (audible() && !sky) score.bloom(index, tier, worldPan(x));
  }

  function highlight(strand, delay, hold = 0, featured = false) {
    // Allow one slow flight frame, but never catch up a backlog. A late
    // attack shortens the held note so it still blooms on the brush beat.
    if (!audible() || sky !== 1 || delay < -0.25) return;
    const remaining = Math.max(0, hold + Math.min(0, delay));
    score.word(strand, false, 0, ctx.currentTime + Math.max(0, delay), remaining, featured);
  }

  // A field mushroom can claim a provisional floor hit later in the same
  // pointerup. Only play the final contact, alongside its first painted wave.
  function contact(kind, x, body) {
    if (enabled && ctx && !document.hidden) pending = { kind, x, body };
  }

  function update(frame, groundY) {
    if (!audible()) return;
    if (pending) {
      const { kind, x, body } = pending;
      score.touch(kind, panAt(x), body);
      pending = null;
    }
    const now = ctx.currentTime;
    if (!frame || now - sampledAt < 1 / 30) return;
    const pose = frame.cameraPose;
    const next = cameraMix(previous, pose, frame.dt > 0 ? now - sampledAt : 0, groundY(pose.x, pose.z));
    next.wind = 1;
    if (sky) {
      if (windStart == null && Math.abs(next.climb) + Math.abs(next.approach) + Math.abs(next.turn) > 0.08)
        windStart = now;
      if (windStart != null) next.wind = windEnvelope((now - windStart) / windDuration);
    }
    previous = pose;
    sampledAt = now;
    // Ignore tiny idle camera drift. Compare with the last *written* values
    // so even very slow movements eventually reach the audio graph.
    if (mix && Math.abs(next.wind - mix.wind) < 0.002
        && Math.abs(next.height - mix.height) < 0.002
        && Math.abs(next.turn - mix.turn) < 0.005
        && Math.abs(next.climb - mix.climb) < 0.005
        && Math.abs(next.approach - mix.approach) < 0.005) return;
    mix = next;
    score.listen(mix.height, mix.turn, mix.approach, mix.climb, now, mix.wind);
  }
  return { contact, update, growth, present, trail, bloom, highlight };
}
