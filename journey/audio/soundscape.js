import { claimInput, releaseInput } from '../ownership.js';
import { createColony } from './score.js';
import { getTuning } from '../boot/tune.js';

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

// Read the final mix on a parallel tap while playing. The seven strokes cover
// the kick, low strings, voice, upper harmonics and fine grain, left to right.
// When muted the bars rest still at their SVG markup heights with zero rAF.
const METER_INTERVAL_MS = 50; // 20 Hz: a meter reads as smooth at half the frame rate.
function soundMeter(button) {
  const paths = [...button.querySelectorAll('svg path')];
  const still = paths.map(p => p.getAttribute('d'));
  const edges = [35, 118, 190, 300, 520, 900, 1800, 6000];
  const floor = [-60, -66, -67, -68, -74, -80, -92];
  const travel = [6, 9, 12, 10, 12, 9, 6];
  const range = [16, 20, 19, 18, 19, 22, 25];
  const levels = new Float32Array(paths.length);
  let connected = null, frame = null;
  let analyser, bins, edgesInBins, lastTime;

  function liveLevel(i) {
    let db = floor[i];
    for (let j = edgesInBins[i]; j < edgesInBins[i + 1]; j++) db = Math.max(db, bins[j]);
    return Math.min(1, (db - floor[i]) / range[i]);
  }

  // The one rAF loop, run only while the meter has a source to read. It is
  // re-armed from this single site every frame, but the analyser tap and the
  // seven `d` writes only happen on the frames that land at least one
  // METER_INTERVAL_MS after the last sample, so a playing meter costs 20 Hz
  // of work and a muted, hidden, frozen or reduced-motion meter holds no loop
  // at all.
  function draw(time) {
    frame = null;
    if (analyser && time - draw.last >= METER_INTERVAL_MS) {
      draw.last = time;
      sample(time);
    }
    if (analyser) frame = requestAnimationFrame(draw);
  }
  draw.last = 0;

  function sample(time) {
    analyser.getFloatFrequencyData(bins);
    // Ease into each hit and let go more slowly. Cap the elapsed time
    // so one long frame cannot snap a bar across its full range.
    const dt = Math.min(40, Math.max(0, time - lastTime));
    const attack = 1 - Math.exp(-dt / 75);
    const release = 1 - Math.exp(-dt / 190);
    lastTime = time;
    for (let i = 0; i < paths.length; i++) {
      const delta = liveLevel(i) - levels[i];
      levels[i] += delta * (delta > 0 ? attack : release);
      const half = 1 + Math.round(levels[i] * travel[i] * 2) / 4;
      const d = `M${4 + 4 * i} ${12 - half}v${2 * half}`;
      if (paths[i].getAttribute('d') !== d) paths[i].setAttribute('d', d);
    }
  }

  return source => {
    if (paths.length !== travel.length) return;
    if (source === connected && (source !== null) === (frame !== null)) return;
    if (connected) {
      try { connected.disconnect(analyser); } catch {}
    }
    connected = source;
    analyser = null;
    if (!source) {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      levels.fill(0);
      paths.forEach((p, i) => {
        if (p.getAttribute('d') !== still[i]) p.setAttribute('d', still[i]);
      });
      return;
    }
    const ctx = source.context;
    analyser = ctx.createAnalyser();
    analyser.fftSize = ctx.sampleRate > 64000 ? 4096 : 2048;
    analyser.smoothingTimeConstant = 0;
    bins = new Float32Array(analyser.frequencyBinCount);
    edgesInBins = edges.map(hz => Math.min(bins.length, Math.ceil(hz * analyser.fftSize / ctx.sampleRate)));
    connected.connect(analyser);
    lastTime = performance.now();
    draw.last = lastTime;
    draw(lastTime);
  };
}

const RETURN_PROBE_MS = 400;
const WATCHDOG_MS = 500;

export function attachSoundscape(button, landingStatus) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!button || !Audio) return null;
  const meter = soundMeter(button);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  reduced.addEventListener('change', paint);

  // Fresh load always starts muted. Only an explicit pre-module tap on the
  // control carries an initial play request into the transport state machine.
  const request = button.takeSoundRequest?.();
  let state = 'muted'; // 'muted' | 'starting' | 'playing'
  let opId = 0;
  let resumeOnReturn = !!(request?.enabled && request.resumeOnReturn);
  let hiddenByLifecycle = document.hidden || Boolean(request?.hiddenByLifecycle);
  let probingReturn = false;
  let usingPlayback = !!(request?.enabled && request.usingPlayback);
  let ctx = request?.enabled && request.context && request.context.state !== 'closed'
    ? request.context
    : null;
  if (ctx) ctx.onstatechange = onStateChange;
  let score, timer, pauseTimer, probeTimer, probePoll, watchdogTimer;
  let previous, pending, mix;
  let sampledAt = -1;
  let liveIntro, heardStage;
  let preludeTimer, fell = false, landed = false, threadIndex = -1;
  let waitingForPulse = !!landingStatus, duration;
  let sky = 0, windStart, windDuration;
  const audible = () => state === 'playing' && !!score && ctx?.state === 'running' && !document.hidden;

  function clearTimers() {
    clearTimeout(preludeTimer);
    clearInterval(timer);
    timer = null;
    clearTimeout(pauseTimer);
    pauseTimer = null;
    clearTimeout(probeTimer);
    probeTimer = null;
    clearInterval(probePoll);
    probePoll = null;
    clearTimeout(watchdogTimer);
    watchdogTimer = null;
    probingReturn = false;
  }

  function paint() {
    const playing = state === 'playing';
    button.setAttribute('aria-pressed', String(playing));
    button.dataset.action = playing ? 'Mute sound' : 'Enable sound';
    button.classList.toggle('playing', playing);
    meter(playing && !reduced.matches && !document.hidden && !button.hidden ? score?.output ?? null : null);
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

  function ensureContext() {
    if (ctx && ctx.state === 'closed') {
      ctx.onstatechange = null;
      ctx = null;
      score = null;
      meter(null);
    }
    if (!ctx) {
      ctx = new Audio();
      ctx.onstatechange = onStateChange;
    } else if (ctx.onstatechange !== onStateChange) {
      ctx.onstatechange = onStateChange;
    }
    return ctx;
  }

  function failed() {
    opId++;
    clearTimers();
    resumeOnReturn = false;
    state = 'muted';
    playbackSession(false);
    meter(null);
    releaseInput(button);
    button.hidden = true;
    if (ctx) {
      ctx.onstatechange = null;
      ctx.close().catch(() => {});
      ctx = null;
    }
    score = null;
  }

  function silenceScore(hard = false) {
    if (!score || !ctx || ctx.state === 'closed') return;
    if (sky) score.endReading();
    score.volume(0, ctx.currentTime, hard ? 0 : 0.018);
  }

  function demoteMuted(expectedId, suspendCtx = true, targetCtx = ctx) {
    if (expectedId !== opId) return;
    opId++;
    clearTimers();
    resumeOnReturn = false;
    state = 'muted';
    playbackSession(false);
    pending = previous = mix = null;
    sampledAt = -1;
    paint();
    silenceScore(true);
    if (suspendCtx && targetCtx && targetCtx.state !== 'closed' && targetCtx.state !== 'suspended') {
      targetCtx.suspend().catch(() => {});
    }
  }

  function enterPlaying(id) {
    if (id !== opId || state !== 'starting' || document.hidden || !ctx || ctx.state !== 'running') return;
    clearTimers();
    try {
      // Only the room and grain are seeded per visit. Resuming a muted
      // or backgrounded page keeps its existing voices and clock.
      score ??= createColony(ctx, Math.floor(Math.random() * 2 ** 32), Math.random, waitingForPulse);
      score.volume(playbackGain, ctx.currentTime, 0.026);
      state = 'playing';
      if (!waitingForPulse) score.grow('settle');
      // Audio can start between slow WebGL frames. Read the growth clock
      // now and give the output fade a short lead over the first strike.
      if (liveIntro && !liveIntro.complete) growth(liveIntro, undefined, duration, 0.035);
      else if (landingStatus) followSpore();
      const schedule = () => {
        if (id !== opId || state !== 'playing' || !ctx || ctx.state !== 'running') return;
        score.schedule(ctx.currentTime + 1.6);
      };
      schedule();
      timer = setInterval(schedule, 500);
      paint();
      // Zombie watchdog: if the audio clock fails to advance while running,
      // demote cleanly to muted so the UI never claims silent playback.
      const watchBase = ctx.currentTime;
      watchdogTimer = setTimeout(() => {
        if (id !== opId || state !== 'playing') return;
        if (!ctx || ctx.state !== 'running' || ctx.currentTime <= watchBase + 1e-4) {
          demoteMuted(id);
        }
      }, WATCHDOG_MS);
    } catch { failed(); }
  }

  function onStateChange(event) {
    const sourceCtx = event?.target || ctx;
    if (!sourceCtx || sourceCtx !== ctx) return;
    if (state === 'muted') {
      if (sourceCtx.state === 'running') {
        silenceScore(true);
        sourceCtx.suspend().catch(() => {});
      }
      return;
    }
    if (state === 'playing' && ctx.state !== 'running') {
      demoteMuted(opId, false);
    } else if (state === 'starting' && !probingReturn && !document.hidden && ctx.state === 'running') {
      enterPlaying(opId);
    }
  }

  function start({ fromReturn = false } = {}) {
    if (document.hidden) return;
    const id = ++opId;
    clearTimers();
    resumeOnReturn = false;
    state = 'starting';
    probingReturn = fromReturn;
    paint();
    playbackSession(true);
    try {
      const activeCtx = ensureContext();
      if (fromReturn) {
        const baseTime = activeCtx.currentTime;
        const waitClock = () => {
          if (id !== opId || state !== 'starting' || document.hidden || ctx !== activeCtx) {
            if ((activeCtx !== ctx || state === 'muted' || document.hidden) && activeCtx.state === 'running') {
              if (ctx === activeCtx) silenceScore(true);
              activeCtx.suspend().catch(() => {});
            }
            return;
          }
          if (activeCtx.state !== 'running') {
            demoteMuted(id, true, activeCtx);
            return;
          }
          if (activeCtx.currentTime > baseTime + 1e-4) {
            enterPlaying(id);
            return;
          }
          clearInterval(probePoll);
          probePoll = setInterval(() => {
            if (id !== opId || state !== 'starting' || document.hidden || ctx !== activeCtx) {
              clearInterval(probePoll);
              probePoll = null;
              return;
            }
            if (activeCtx.state !== 'running') {
              demoteMuted(id, true, activeCtx);
            } else if (activeCtx.currentTime > baseTime + 1e-4) {
              enterPlaying(id);
            }
          }, 20);
        };
        probeTimer = setTimeout(() => demoteMuted(id, true, activeCtx), RETURN_PROBE_MS);
        if (activeCtx.state === 'running') {
          waitClock();
        } else {
          activeCtx.resume().then(waitClock, () => demoteMuted(id, true, activeCtx));
        }
      } else if (activeCtx.state === 'running') {
        enterPlaying(id);
      } else {
        activeCtx.resume().then(() => {
          if (id !== opId || state !== 'starting' || document.hidden || ctx !== activeCtx) {
            if ((activeCtx !== ctx || state === 'muted' || document.hidden) && activeCtx.state === 'running') {
              if (ctx === activeCtx) silenceScore(true);
              activeCtx.suspend().catch(() => {});
            }
            return;
          }
          if (activeCtx.state === 'running') enterPlaying(id);
          else demoteMuted(id, true, activeCtx);
        }, () => demoteMuted(id, true, activeCtx));
      }
    } catch { failed(); }
  }

  function suspendNow({ keepReturn = false, immediate = false } = {}) {
    const id = ++opId;
    clearTimers();
    resumeOnReturn = keepReturn;
    state = 'muted';
    playbackSession(false);
    pending = previous = mix = null;
    sampledAt = -1;
    paint();
    if (!ctx || ctx.state === 'closed') return;
    silenceScore(immediate || document.hidden);
    const targetCtx = ctx;
    const doSuspend = () => {
      if (id !== opId || targetCtx !== ctx || targetCtx.state === 'closed') return;
      targetCtx.suspend().catch(() => {});
    };
    if (immediate || document.hidden) doSuspend();
    else pauseTimer = setTimeout(doSuspend, 145);
  }
  function cue(event) {
    if (!event.isTrusted || !audible()) return;
    const target = event.target.closest?.(controls);
    if (!target || target === button || target.closest('[inert], [aria-disabled="true"]')) return;
    if (event.type === 'pointerover' && (event.pointerType === 'touch' || target.contains(event.relatedTarget))) return;
    if (event.type === 'focusin' && !target.matches(':focus-visible')) return;
    const pan = event.clientX ? panAt(event.clientX) : 0;
    if (event.type === 'click' && target.matches('.j-rail-item, .j-rail-menu, [data-chapter]:not([data-node]), .callouts a.tag, a[href="#/mission"]')) {
      score.engage(target.dataset.chapter || target.getAttribute('href')?.slice(2), pan);
      return;
    }
    const strand = target.dataset.strand || target.querySelector('[data-strand]')?.dataset.strand;
    if (strand) {
      score.word(strand, true, pan);
      return;
    }
    const id = target.dataset.node || target.dataset.chapter || target.getAttribute('href') || target.className;
    score.cue(event.type === 'click', pan, String(id));
  }

  button.addEventListener('click', () => {
    if (state === 'muted') start({ fromReturn: false });
    else suspendNow({ keepReturn: false, immediate: state === 'starting' });
  });
  for (const type of ['pointerover', 'focusin', 'click'])
    document.addEventListener(type, cue, true);

  function handleHide() {
    if (hiddenByLifecycle) return;
    hiddenByLifecycle = true;
    const wasActive = state !== 'muted';
    suspendNow({ keepReturn: wasActive || resumeOnReturn, immediate: true });
  }
  function handleShow() {
    if (document.hidden) return;
    hiddenByLifecycle = false;
    if (state !== 'muted') return;
    if (resumeOnReturn) {
      resumeOnReturn = false;
      start({ fromReturn: true });
    } else {
      paint();
    }
  }
  document.addEventListener('visibilitychange', () => document.hidden ? handleHide() : handleShow());
  window.addEventListener('pagehide', handleHide);
  window.addEventListener('pageshow', handleShow);

  // The intro and journey capture touchmove and can cancel the native click.
  // Leave contacts that start on this button with the browser.
  claimInput(button);
  button.hidden = false;
  button.disabled = false;
  paint();
  if (request?.enabled) {
    if (hiddenByLifecycle || document.hidden) {
      hiddenByLifecycle = true;
      resumeOnReturn = true;
      playbackSession(false);
      if (ctx && ctx.state !== 'closed' && ctx.state !== 'suspended') {
        ctx.suspend().catch(() => {});
      }
    } else if (request.resumeOnReturn) {
      resumeOnReturn = false;
      start({ fromReturn: true });
    } else {
      start({ fromReturn: false });
    }
  }
  // Poll only during playback. Threads use impact age, not a guessed delay
  // until WebGL is ready. Consume missed onsets rather than catching up.
  function followSpore() {
    if (!landingStatus || !audible()) return;
    const { firstImpact, falling, impactAgeSeconds: age } = landingStatus();
    if (firstImpact) {
      if (!landed && age < 0.25) score.grow('land');
      landed = true;
      const index = Math.floor((age - 0.18) / 0.21);
      if (index > threadIndex) {
        threadIndex = index;
        score.thread(index, age);
      }
    } else if (!fell && falling) {
      fell = true;
      score.grow('fall');
    }
    if (!firstImpact || age < 12) preludeTimer = setTimeout(followSpore, 32);
  }

  /* Retire the prelude's falling-spore voice, audible or not. It is the one
     voice whose owner is the descent itself, so the landing, the intro — or a
     scene that failed to start — must end it. Latched on `fell`, so at most
     one retire per descent, and safe on a score that was never built. */
  function retireFall() {
    if (!fell) return;
    fell = false;
    score?.grow?.('ground');
  }

  function growth(intro, seconds, length, lead = 0) {
    landingStatus = null;
    liveIntro = intro;
    duration = length;
    /* The intro now owns the landing, so retire the prelude's fall voice HERE,
       including while muted: muting before impact and resuming after growth
       used to replay the old descent over the settled page. */
    retireFall();
    // Consume silent crossings too. A resumed score may still own a closed
    // gate, but it must never replay the missed foot strike.
    if (waitingForPulse && (intro.complete || seconds >= 0.12)) {
      waitingForPulse = false;
      if (audible()) score.grow(!intro.complete && seconds < 0.4 ? 'pulse' : 'settle');
    }
    if (intro.complete || !audible()) return;
    const now = ctx.currentTime + lead;
    const p = intro.growthProgress;
    if (p >= 0.555) score.sweep(p, now);
    const stage = p >= 0.555 && p < 0.78 ? (p < 0.662 ? 'rim' : 'dome') : intro.growthStage;
    if (!stage || stage === heardStage) return;
    heardStage = stage;
    // The ONE tuning read, so the score's ground creep ramps at exactly the
    // pace the shader's front does (Astra R2 — groundRamp).
    score.grow(stage, now, length, getTuning().groundRamp);
  }

  /** The scene's own entry has taken the landing over — or the scene failed to
   *  start — so no prelude pulse is ever coming. Stop waiting for one, drop
   *  any fall voice, and let a score already playing settle where it is. A
   *  failed scene init reaches this from main.js's catch, so `waitingForPulse`
   *  can never be left stranded on the page. Safe on a soundscape that never
   *  started (score null, state muted). */
  function settle() {
    waitingForPulse = false;
    clearTimeout(preludeTimer);
    preludeTimer = null;
    retireFall();
    if (state === 'playing' && score) score.grow('settle');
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
      if (chapter === 'mission' && id === 'inspire' && !sky && dt > 0 && audible()) score.grow('depart');
      // Purpose (the `final` colony) arrives with its fruiting bodies
      // kindling up the register, but nothing owned the moment they come
      // AWAY again — a nav click to Inspire/Equip/Connect/Intro, or a scroll
      // back out of Purpose, left the mushrooms folding away in silence.
      // The chapter edge is the one place both departures surface: a nav
      // jump snaps `stateP` to the destination, so `present` sees the new id
      // on the next frame, and a scrub reports it the frame the chapter
      // changes. Consume the edge once, on a real frame, only while audible;
      // the score's own `retract` guard collapses a click-then-scroll pair
      // (or a scrub that re-crosses the boundary) into a single fold-away.
      if (chapter === 'final' && !sky && dt > 0 && audible()) score.grow('retract');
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
        if (dt > 0 && audible()) score.shimmer(h.id, markerPan(h) * 1.6, false);
      }
      // A small screen can suppress the label while the actual hub still
      // lights. In that case follow the ember's own reveal.
      const shown = h.ariaShown && h.a >= 0.2;
      if (!shown && (h.placeable || light < 0.78)) continue;
      revealed.add(h.id);
      if (dt > 0 && audible()) score.arrive(h.id, markerPan(h) * (id === 'inspire' ? 1.6 : 1));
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
    if (audible()) pending = { kind, x, body };
  }

  function update(frame, groundY, openingCamera) {
    if (!audible()) return;
    if (pending) {
      const { kind, x, body } = pending;
      score.touch(kind, panAt(x), body);
      pending = null;
    }
    const now = ctx.currentTime;
    if ((!frame && !openingCamera) || now - sampledAt < 1 / 30) return;
    // The growth camera already moves before the journey publishes a frame.
    // Snapshot its mutable position, looking down -Z along the pullback.
    const pose = openingCamera ? { x: openingCamera.x, y: openingCamera.y, z: openingCamera.z,
      fwdX: 0, fwdZ: -1 } : frame.cameraPose;
    const dt = openingCamera || frame.dt > 0 ? now - sampledAt : 0;
    const next = cameraMix(previous, pose, dt, groundY(pose.x, pose.z));
    next.wind = openingCamera ? 1.65 : chapter === 'inspire' ? 1.32 : 1;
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
  return { contact, update, growth, present, trail, bloom, highlight, settle };
}
