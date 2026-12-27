// Version F, slide 3: where today's creative AI tools sit, hard ↔ easy to use
// against limited ↔ powerful, with the powerful-and-easy corner empty.
// Each tool is a small disc with its own logo, ringed in its group's colour.
// Arriving from slide 2, the field's own dots fly into place as the tools
// (changing colour as they land, then opening into their logos), its dust
// settles where the axes will run, and then the axes draw through it.
// Hovering a tool lifts it and extends it into its name and what it is, and
// eases its neighbours aside; hovering the empty corner raises a few question
// marks.
(() => {
  const root = document.querySelector('[data-gap]');
  if (!root) return;
  const slide = root.closest('.slide');
  const field = document.querySelector('[data-scatter-field]');
  const fieldSlide = field && field.closest('.slide');
  const tools = [...root.querySelectorAll('.gp-dot')];
  const empty = root.querySelector('.gp-empty');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const motionOff = () => still || window.deckStill?.();
  // An open copy of the previous controller uses the browser clock.
  const scheduleFrame = window.deckFrame || requestAnimationFrame;
  const cancelFrame = window.deckCancelFrame || cancelAnimationFrame;
  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
  const rnd = Math.random;
  const rgb = (hex) => { const n = parseInt(hex.replace('#', '').slice(0, 6), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };

  // ---- Idle ---------------------------------------------------------------
  // Each logo's halo breathes on its own slow clock (CSS, paused off-slide).
  tools.forEach((el) => {
    // Keep the tap explanation over the chart as its tool expands.
    el.style.setProperty('--anchor', el.style.left);
    el.style.setProperty('--bp', `${(6 + rnd() * 3).toFixed(2)}s`);
    el.style.setProperty('--bd', `${(-rnd() * 9).toFixed(2)}s`);
  });

  // ---- Hovering ---------------------------------------------------------
  // The tool in focus lifts and glows (CSS); its neighbours ease a little out
  // of its way.
  let focused = null;
  const pct = (el, k) => parseFloat(el.style[k]) / 100;
  const focus = (el) => {
    if (el === focused) return;
    focused = el;
    if (!el) {
      tools.forEach((t) => { t.style.removeProperty('--nx'); t.style.removeProperty('--ny'); });
      return;
    }
    const w = root.clientWidth, h = root.clientHeight;
    const d = el.querySelector('i').offsetWidth;
    const x0 = pct(el, 'left') * w, y0 = pct(el, 'top') * h;
    // Neighbours within a third of the chart drift away from it, the nearest most (a few px).
    const reach = w * 0.3, push = d * 0.35;
    tools.forEach((t) => {
      if (t === el || still) { t.style.removeProperty('--nx'); t.style.removeProperty('--ny'); return; }
      const dx = pct(t, 'left') * w - x0, dy = pct(t, 'top') * h - y0, dist = Math.hypot(dx, dy) || 1;
      const k = Math.pow(clamp(1 - dist / reach), 1.2) * push;
      t.style.setProperty('--nx', `${((dx / dist) * k).toFixed(2)}px`);
      t.style.setProperty('--ny', `${((dy / dist) * k).toFixed(2)}px`);
    });
  };
  // Mobile browsers can keep :hover after a tap. Only an actual hovering
  // pointer should expand a tool when it isn't pinned or keyboard-focused.
  tools.forEach((el) => {
    el.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'touch') return;
      el.classList.add('is-hovered');
      focus(el);
    });
    el.addEventListener('pointerleave', (e) => {
      el.classList.remove('is-hovered');
      if (e.pointerType !== 'touch') focus(root.querySelector('.gp-dot.is-open'));
    });
    el.addEventListener('focus', () => focus(el));
    el.addEventListener('blur', () => focus(root.querySelector('.gp-dot.is-open')));
  });

  // Taps (and clicks) open a tool the way hovering does, and never turn the slide.
  root.addEventListener('click', (e) => {
    let hit = e.target.closest('.gp-dot, .gp-empty');
    if (!hit) return;
    if (hit.matches('.gp-dot')) {
      let nearest = null, nearestDistance = Infinity;
      for (const dot of tools) {
        const box = dot.getBoundingClientRect();
        if (e.clientX < box.left - 12 || e.clientX > box.right + 12 || e.clientY < box.top - 12 || e.clientY > box.bottom + 12) continue;
        const icon = dot.querySelector('i').getBoundingClientRect();
        const distance = Math.hypot(e.clientX - (icon.left + icon.width / 2), e.clientY - (icon.top + icon.height / 2));
        if (distance < nearestDistance) { nearest = dot; nearestDistance = distance; }
      }
      if (nearest) hit = nearest;
    }
    e.stopPropagation();
    const open = !hit.classList.contains('is-open');
    root.querySelectorAll('.is-open').forEach((el) => el.classList.remove('is-open'));
    hit.classList.toggle('is-open', open);
    if (hit === empty && open) ask();
    if (hit !== empty) focus(open ? hit : null);
  });
  window.deckOverlay?.register({
    isOpen: () => !!root.querySelector('.is-open'),
    contains: target => !!root.querySelector('.is-open')?.contains(target),
    close: () => {
      root.querySelectorAll('.is-open').forEach((el) => el.classList.remove('is-open'));
      focus(null);
    },
  });
  // The empty corner: question marks drift up while you look at it.
  let asking = 0, watching = false;
  const canAsk = () => !motionOff() && !document.hidden && slide.classList.contains('on')
    && !document.documentElement.classList.contains('deck-overview-open');
  const ask = () => {
    if (!canAsk()) return;
    const q = document.createElement('b');
    q.className = 'gp-q';
    q.textContent = '?';
    q.style.setProperty('--dx', `${Math.round((rnd() - 0.5) * 52)}px`);
    q.addEventListener('animationend', () => q.remove());
    empty.appendChild(q);
  };
  const syncQuestions = () => {
    clearInterval(asking);
    asking = 0;
    if (watching && canAsk()) asking = setInterval(ask, 420);
    if (motionOff() || !slide.classList.contains('on')) empty.querySelectorAll('.gp-q').forEach(q => q.remove());
  };
  empty.addEventListener('pointerenter', () => { watching = true; ask(); syncQuestions(); });
  empty.addEventListener('pointerleave', () => { watching = false; syncQuestions(); });
  document.addEventListener('visibilitychange', syncQuestions);
  window.addEventListener('deck-overview', syncQuestions);
  window.addEventListener('deck-motion', syncQuestions);

  // ---- Arriving -----------------------------------------------------------
  // Every tool arrives as an orb that eases up to the disc's size in its
  // group's colour, lands, and then opens into its logo: the orb's fill and
  // glow melt away while the logo inside resolves (--m runs 0 → 1). From the
  // field the orbs are its own dots, flying in; otherwise they bloom in place.
  const sky = document.createElement('canvas');
  sky.className = 'gp-flight';
  sky.setAttribute('aria-hidden', 'true');
  document.body.appendChild(sky);
  const g = sky.getContext('2d');
  // The bitmap and its CSS-space extent change together in size(). Using
  // innerWidth here forces a layout after other animation callbacks write.
  let skyW = 1, skyH = 1;
  const clearFlight = () => g?.clearRect(0, 0, skyW, skyH);
  let flights = [], flying = false, exitTimer = null, forwardRaf = 0, visitCtx = null, forwardGeneration = 0;
  // The settled chart is DOM. Allocate its full-screen flight surface only
  // while either direction is actually drawing, keeping the node for reuse.
  const show = (on) => {
    if (on) size();
    sky.style.display = on ? '' : 'none';
    if (!on && (sky.width !== 1 || sky.height !== 1)) sky.width = sky.height = 1;
  };
  const retireForward = (keepCanvas = false) => {
    forwardGeneration++;
    if (forwardRaf) cancelFrame(forwardRaf);
    forwardRaf = 0; flying = false; flights = [];
    if (keepCanvas) clearFlight();
    else show(false);
  };
  const MORPH = 0.5; // seconds from landing to the settled logo

  // The overview and a hidden tab stop the deck clock, but script animations run on the document's own: the
  // captions' fades and the runs are held with the deck, so nothing moves or finishes unseen.
  const suspended = () => document.hidden || document.documentElement.classList.contains('deck-overview-open');
  const withDeck = (a) => {
    if (!suspended()) {
      if (a.playState === 'paused') a.play();
    } else if (a.playState === 'running') {
      a.pause();
      const current = a.currentTime;
      a.currentTime = current; // holds it now, not at the next frame, which a hidden tab doesn't have
    }
    return a;
  };
  const syncSuspension = () => { captionFades.forEach(withDeck); runs.forEach(withDeck); };
  document.addEventListener('visibilitychange', syncSuspension);
  window.addEventListener('deck-overview', syncSuspension);

  const captions = [...root.querySelectorAll('.gp-ax, .gp-zone')];
  let captionFades = [];
  const clearCaptions = () => {
    captionFades.forEach((a) => a.cancel());
    captionFades = [];
    root.classList.remove('is-labelled');
  };
  const showCaptions = (ms = 700, delay = 0) => {
    clearCaptions();
    root.classList.add('is-labelled');
    if (!ms || motionOff()) return;
    // The controller already applies deck pace to every slide animation's playbackRate.
    const timing = { duration: ms, delay, easing: 'ease-in-out', fill: 'backwards' };
    const frames = [{ opacity: 0 }, { opacity: 1 }];
    for (const el of captions) captionFades.push(withDeck(el.animate(frames, timing)));
  };

  // keepRuns: tools running off to slide 4 finish their runs.
  const reset = (keepRuns = false) => {
    retireForward(Boolean(backs.length || backRaf || departRaf));
    window.deckCancelLater(exitTimer);
    exitTimer = null;
    root.classList.remove('is-drawn');
    clearCaptions();
    tools.forEach((el) => { el.classList.remove('is-in', 'is-open', 'is-hovered'); el.style.removeProperty('--m'); });
    if (!keepRuns) settle();
    else if (!pack) root.classList.remove('is-away');
    empty.classList.remove('is-open');
    focus(null);
  };
  const size = () => {
    const dpr = Math.min(2, devicePixelRatio || 1);
    skyW = innerWidth; skyH = innerHeight;
    const width = Math.round(skyW * dpr), height = Math.round(skyH * dpr);
    if (sky.width !== width) sky.width = width;
    if (sky.height !== height) sky.height = height;
    g?.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  show(false);
  // Where each disc will be once the slide has finished rising into place.
  const lift = () => { const m = getComputedStyle(slide).transform; return m && m !== 'none' ? new DOMMatrixReadOnly(m).f : 0; };
  const disc = (el, dy) => {
    const r = el.querySelector('i').getBoundingClientRect();
    return { x1: r.left + r.width / 2, y1: r.top + r.height / 2 - dy, r1: r.width / 2 + 1.5 }; // the orb covers the ring too
  };
  const tint = (el) => {
    const inline = el.style.getPropertyValue('--c').trim();
    return rgb(/^#[\da-f]{6}$/i.test(inline) ? inline : getComputedStyle(el).getPropertyValue('--c').trim() || '#e0ab5e');
  };
  // The workflow's dust starts and ends in this same gold. Older field
  // snapshots can have several hues, and still interpolate individually.
  const gold = [224, 171, 94];
  const dustTint = (color) => color === '#e0ab5e' ? gold : rgb(color);
  // Stretch the generated flight itself: its randomized endpoint still gains exactly half a second.
  const stretchFlight = (ctx) => {
    if (ctx.from !== 1 || ctx.to !== 2 || ctx.direct || ctx.rest) return 1;
    const end = Math.max(0, ...flights.map((f) => f.delay + f.dur + (f.dot ? MORPH : 0)));
    return end > 0 ? (end + 0.5) / end : 1;
  };
  const land = (ctx, captionMs = 0) => {
    retireForward();
    settle();
    root.classList.add('is-drawn');
    tools.forEach((el) => { el.classList.add('is-in'); el.style.removeProperty('--m'); });
    // The last orb can land mid-fade. Only recovery should cut that fade short.
    if (!captionMs || !root.classList.contains('is-labelled')) showCaptions(captionMs);
    entryFinish?.(ctx, 'completed');
  };
  // Frame exceptions happen outside the controller's synchronous entry/exit hooks.
  const flightFrame = (draw, recover) => (now) => {
    const ctx = visitCtx;
    if (!ctx?.isTransitionCurrent()) return;
    try { draw(now); }
    catch (error) {
      recover(ctx);
      window.deckReportSceneFault?.('gap', 'flight', error, ctx);
    }
  };
  // Only the flight advances the chart. A timer can run while paint is stalled,
  // or lose to the final frame and leave the captions to a completion callback.
  const fire = (ctx, drawAt, labelAt) => {
    const generation = ++forwardGeneration, stretch = stretchFlight(ctx);
    const start = window.deckNow();
    let drawn = false, labelled = false;
    const step = flightFrame(() => {
      if (generation !== forwardGeneration || ctx !== visitCtx) return;
      const t = (window.deckNow() - start) / (1000 * stretch);
      if (!drawn && t >= drawAt) {
        root.classList.add('is-drawn');
        drawn = true;
      } else if (!labelled && t >= labelAt) {
        showCaptions(700);
        labelled = true;
      }
      fly(t);
      if (flights.length || !labelled) forwardRaf = scheduleFrame(step);
      else land(ctx, 700);
    }, land);
    flying = true;
    show(true);
    forwardRaf = scheduleFrame(step);
  };

  // Without the field to fly from: the axes draw, then the tools bloom one by one.
  const enter = (ctx) => {
    visitCtx = ctx;
    reset();
    if (motionOff() || (ctx.direct && ctx.from === null)) return land(ctx, 0);
    if (ctx.reversal) return land(ctx, 450);
    if (ctx.rest || ctx.direct) return land(ctx, 500);
    const dy = lift();
    tools.forEach((el, i) => {
      const p = disc(el, dy), color = tint(el);
      flights.push({ el, ...p, x0: p.x1, y0: p.y1, cx: p.x1, cy: p.y1, r0: 1, c0: color, c1: color,
        delay: 0.45 + i * 0.03, dur: 0.42, dot: true });
    });
    fire(ctx, 0.15, 0.9);
  };

  // From the field: its dots become the tools, its dust becomes the axes.
  const arrive = (ctx) => {
    const snap = field?.snapshot?.();
    if (!snap || motionOff()) return enter(ctx);
    reset();
    const dy = lift();
    const sources = snap.named.slice().sort((a, b) => b.p - a.p);
    const spare = snap.dust.slice();
    const curve = (x0, y0, x1, y1) => {
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, d = Math.hypot(x1 - x0, y1 - y0);
      const bend = (rnd() < 0.5 ? -1 : 1) * d * (0.12 + rnd() * 0.25);
      return { cx: mx + ((y0 - y1) / (d || 1)) * bend, cy: my + ((x1 - x0) / (d || 1)) * bend };
    };
    tools.forEach((el, i) => {
      const p = disc(el, dy);
      const src = sources[i] || spare.pop() || { x: rnd() * innerWidth, y: rnd() * innerHeight, color: '#e0ab5e', r: 2 };
      flights.push({
        el, x0: src.x, y0: src.y, ...p, ...curve(src.x, src.y, p.x1, p.y1),
        r0: Math.max(1.2, src.r || 2), c0: rgb(src.color), c1: tint(el),
        delay: i * 0.025 + rnd() * 0.15, dur: 0.95 + rnd() * 0.35, dot: true,
      });
    });
    // Dust settles along the two axes.
    const box = root.querySelector('.gp-axes').getBoundingClientRect();
    const along = (k) => (k < 0.5
      ? { x: box.left + box.width * (0.04 + 0.92 * (k * 2)), y: box.top - dy + box.height / 2 }
      : { x: box.left + box.width / 2, y: box.top - dy + box.height * (0.04 + 0.92 * ((k - 0.5) * 2)) });
    const dustCount = Math.min(150, spare.length);
    for (let i = 0; i < dustCount; i++) {
      const d = spare[Math.floor((i * spare.length) / dustCount)];
      const p = along((i + rnd() * 0.6) / dustCount);
      flights.push({
        x0: d.x, y0: d.y, x1: p.x, y1: p.y, ...curve(d.x, d.y, p.x, p.y),
        r0: 1.1, r1: 1.1, c0: dustTint(d.color), c1: gold, delay: rnd() * 0.25, dur: 0.75 + rnd() * 0.35, dot: false,
      });
    }
    fire(ctx, 0.95, 1.5);
  };

  const smooth = (k) => k * k * (3 - 2 * k);
  let goldAlpha = -1;
  const orb = (x, y, r, c, a, glow) => {
    if (!g) return;
    if (glow > 0.004) {
      goldAlpha = -1;
      const halo = g.createRadialGradient(x, y, 0, x, y, r * 2.4);
      halo.addColorStop(0, `rgba(${c},${glow.toFixed(3)})`);
      halo.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = halo;
      g.beginPath(); g.arc(x, y, r * 2.4, 0, 7); g.fill();
    }
    if (a > 0.004) {
      // Reuse the paint for consecutive gold specks. Give each its own
      // fill so overlapping translucent circles still composite in order.
      if (c !== gold || a !== goldAlpha) {
        g.fillStyle = `rgba(${c},${a.toFixed(3)})`;
        goldAlpha = c === gold ? a : -1;
      }
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
  };
  // Where a flight is a fraction k of the way: its curve, eased in and out; a tool's orb takes its size and colour as it lands.
  const along = (f, k) => {
    const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    const u = 1 - e;
    const x = u * u * f.x0 + 2 * u * e * f.cx + e * e * f.x1;
    const y = u * u * f.y0 + 2 * u * e * f.cy + e * e * f.y1;
    const w = smooth(clamp((k - 0.35) / 0.65)); // size and colour come in as it lands
    const r = f.r0 + (f.r1 - f.r0) * (f.dot ? w : e);
    const c = f.c0 === f.c1 ? f.c0 : f.c0.map((v, j) => Math.round(v + (f.c1[j] - v) * (f.dot ? w : e)));
    return { x, y, r, c };
  };
  const fly = (t) => {
    goldAlpha = -1;
    clearFlight();
    const drawn = t > 0.95; // once the axes start drawing, the settled dust fades into them
    flights = flights.filter((f) => {
      const k = clamp((t - f.delay) / f.dur);
      if (k <= 0) return true;
      if (f.dot && k >= 1) {
        // Landed: the disc is there beneath the orb; the orb melts into it as the logo resolves.
        if (!f.el.classList.contains('is-in')) f.el.classList.add('is-in');
        const m = clamp((t - f.delay - f.dur) / MORPH);
        f.el.style.setProperty('--m', smooth(m).toFixed(3));
        if (m >= 1) { f.el.style.removeProperty('--m'); return false; }
        const fade = 1 - smooth(clamp(m / 0.8));
        orb(f.x1, f.y1, f.r1, f.c1, 0.92 * fade, 0.35 * (1 - smooth(m)));
        return true;
      }
      const { x, y, r, c } = along(f, k);
      let a = f.dot ? 0.92 * Math.min(1, k * 6) : 0.75;
      if (!f.dot && drawn) a *= clamp(1 - (t - 0.95) / 0.7);
      if (!f.dot && a <= 0.01) return false;
      orb(x, y, r, c, a, f.dot ? a * 0.35 : 0);
      return true;
    });
  };

  // ---- Leaving for slide 4, and coming back ---------------------------------
  const vis = root.parentElement;
  // On to slide 4 the tools scatter like startled mice, rippling out from the empty ring: each freezes for a beat,
  // then dashes off towards the bottom right on desktop (bottom left on portrait phones), away from the ring, gathering
  // speed and veering once or twice as it goes, and towards the end of its run shrinks and is gone. The chart's axes
  // and labels fade with the slide, and the ring is left to lift off alone and become the core's bright eye (core.js);
  // the tools are still running as it lands, and the last are gone as the core's lens begins to draw. They never cross
  // slide 4's words once those may be showing: a tool whose way lies across them veers further toward that side, or
  // fades out before it reaches them. Back from slide 4 it is the same runs played backwards, unhurried: the tools
  // creep back in from that same corner while slide 4's
  // picture comes apart, weaving gently, slowing as they come, and settle in their places as the ring lands home.
  // While they run they are copies on a layer of their own over both slides (the chart's own discs wait hidden), so
  // the run outlasts slide 3's fade and slide 4's arrival; the layer goes when the last run ends or the visit does.
  const RUN = 1.7; // seconds from the first tool freezing to the last gone: the ring's 1.1 s flight, then the 0.6 s
  // until core.js's lens begins to draw (its T.core)
  const WORDS = 0.85; // seconds into the run after which slide 4's words may be showing
  const HOME_LEAD = 0.15; // deck seconds into a step back before the first tool sets off home
  const FREEZE = 0.08, RAMP = 0.4; // of each run: the stillness, then the speeding up to a steady dash
  let runs = [], pack = null, packBack = false, awaiting = null, expected = null;
  let fading = null;
  const mountPack = (layer) => {
    // Both directions measure the neighbouring slide in this same task.
    // Keep the twenty animated copies out of those layout passes. Their
    // effects already have the original start times, and the layer mounts
    // before paint unless a second navigation has retired it.
    queueMicrotask(() => {
      if (pack !== layer || fading === layer) return;
      root.classList.add('is-away');
      document.body.appendChild(layer);
    });
  };
  const settle = () => {
    runs.forEach((a) => a.cancel());
    runs = [];
    pack?.remove();
    pack = fading = null;
    awaiting = null;
    root.classList.remove('is-away');
  };
  // The run layer lives on body, outside the inactive slide's visibility rules: the departure that leaves it running
  // owns it, until `done` settles or a replacement takes the visit. settle() takes it away at once.
  const ownPack = (ctx, done) => {
    const mine = pack;
    const finish = () => { if (pack === mine) settle(); };
    done.then(finish, finish);
    ctx.defer(finish);
  };
  // Fade the interrupted copies where they are, handing the chart back its own discs.
  const scatter = (ctx) => {
    fading = pack;
    awaiting = null;
    root.classList.remove('is-away');
    const fade = pack.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' });
    runs.push(withDeck(fade));
    ownPack(ctx, fade.finished);
  };
  const dash = (q) => (q < RAMP ? (q * q) / (2 * RAMP) : RAMP / 2 + (q - RAMP)) / (1 - RAMP / 2); // how far out
  // All runs share the same 41 samples. Only distance, heading, bend
  // and a possible early fade vary between tools.
  const steps = Array.from({ length: 41 }, (_, i) => {
    const t = i / 40, q = clamp((t - FREEZE) / (1 - FREEZE));
    const o = 1 - smooth(clamp((t - 0.62) / 0.38));
    return { t, q, a: dash(q), sway: smooth(clamp(q * 2.5)), o, opacity: o.toFixed(3),
      scale: (1 - 0.5 * smooth(clamp((t - 0.58) / 0.42))).toFixed(3) };
  });
  // Where slide 4's words sit, line by line, with room for a disc.
  const wordBoxes = (pad) => {
    const s4 = document.querySelector('[data-astrid-core]')?.closest('.slide');
    const boxes = [];
    for (const el of s4 ? s4.querySelectorAll('.num, h1') : []) {
      const range = document.createRange();
      range.selectNodeContents(el);
      for (const r of range.getClientRects()) if (r.width && r.height) boxes.push([r.left - pad, r.top - pad, r.right + pad, r.bottom + pad]);
    }
    return boxes;
  };
  // Each tool's run, in its own time t (0 → 1): a moment's stillness, then off towards the bottom right on desktop
  // (bottom left on portrait phones), leaning away from the ring, speeding up to a steady dash, weaving gently once or
  // twice about its heading; it stays whole for most of the run and shrinks and fades over its last stretch. Laid out
  // in the leaving's own time (RUN); coming back plays the same frames backwards over `span` seconds.
  const scurry = (back = false, span = RUN) => {
    settle();
    const phone = matchMedia('(max-width: 760px) and (orientation: portrait)').matches;
    const h = empty.querySelector('i').getBoundingClientRect(), box = root.getBoundingClientRect();
    const hx = h.left + h.width / 2, hy = h.top + h.height / 2;
    const reach = Math.max(110, Math.min(box.width, box.height) * 0.62);
    const disc = parseFloat(getComputedStyle(tools[0]).height) || 24;
    const words = wordBoxes(disc / 2 + 6);
    const hits = (x, y) => words.some(([l, t, r, b]) => x > l && x < r && y > t && y < b);
    const mice = tools.map((el) => {
      const r = el.querySelector('i').getBoundingClientRect();
      if (!r.width || (!back && !el.classList.contains('is-in'))) return null;
      const x = r.left + r.width / 2, y = r.top + r.height / 2, d = Math.hypot(x - hx, y - hy) || 1;
      const base = getComputedStyle(el).transform;
      return { el, x, y, d, ax: (x - hx) / d, ay: (y - hy) / d, base: base === 'none' ? '' : base };
    }).filter(Boolean);
    if (!mice.length) return;
    const near = Math.min(...mice.map((m) => m.d)), far = Math.max(near + 1, ...mice.map((m) => m.d));
    mice.forEach((m) => {
      m.delay = 0.5 * ((m.d - near) / (far - near)) + 0.03 * rnd(); // rippling out from the ring
      if (hits(m.x, m.y)) m.delay = Math.min(m.delay, 0.15); // one sitting where the words will be leaves early
      m.dur = 1 + 0.12 * rnd();
    });
    const end = Math.max(...mice.map((m) => m.delay + m.dur)), slow = RUN / end;
    pack = document.createElement('div');
    pack.className = 'gp-run';
    pack.setAttribute('aria-hidden', 'true');
    pack.style.setProperty('--d', getComputedStyle(root).getPropertyValue('--d'));
    packBack = back;
    const plans = mice.map((m) => {
      const t0 = m.delay * slow, t1 = m.dur * slow; // seconds, in the leaving's time
      // A weave of one bend or a gentle S (1 to 1.6 half-waves), to one side or the other.
      const dist0 = reach * (0.88 + 0.24 * rnd()), sway = 0.08 + 0.03 * rnd(), side = rnd() < 0.5 ? -1 : 1, bends = 1 + 0.6 * rnd();
      // Only test samples that can still clash with the words. Compute
      // the bend once per sample and keep just the winning heading.
      const wave = steps.map(s => Math.sin(Math.PI * bends * s.q));
      const firstClash = (ux, uy, dist) => {
        for (let i = 0; i < steps.length; i++) {
          const s = steps[i];
          if (t0 + s.t * t1 <= WORDS || s.o <= .05) continue;
          const w = side * sway * dist * wave[i] * s.sway;
          const x = ux * dist * s.a - uy * w, y = uy * dist * s.a + ux * w;
          if (hits(m.x + x, m.y + y)) return i;
        }
        return -1;
      };
      // The first heading that keeps clear of the words, turning from bottom right towards plain right
      // (on portrait phones, from bottom left towards plain left).
      let bx = phone ? -0.55 + 0.45 * m.ax : 0.55 - 0.45 * m.ax, by = 0.55 + 0.45 * m.ay, best = null;
      for (const k of [0, 0.25, 0.5, 0.75, 1]) {
        let ux = bx * (1 - k) + (phone ? -k : k), uy = by * (1 - k) - 0.1 * k;
        const n = Math.hypot(ux, uy) || 1; ux /= n; uy /= n;
        const d0 = phone
          ? Math.max(dist0, Math.min((m.x + disc) / Math.max(0.2, -ux), uy > 0 ? (window.innerHeight - m.y + disc) / uy : Infinity))
          : dist0;
        for (const dist of [d0, d0 * 0.75]) {
          const clash = firstClash(ux, uy, dist);
          if (!best || clash < 0 || clash > best.clash) best = { ux, uy, dist, clash };
          if (clash < 0) break;
        }
        if (best.clash < 0) break;
      }
      // Still in their way: gone before it reaches them.
      const { ux, uy, dist, clash } = best;
      const tc = clash < 0 ? 0 : Math.max(0.12, steps[clash].t), fade = Math.min(0.25, tc);
      const frames = steps.map((s, i) => {
        const w = side * sway * dist * wave[i] * s.sway;
        const x = ux * dist * s.a - uy * w, y = uy * dist * s.a + ux * w;
        return {
          transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) ${m.base} scale(${s.scale})`,
          opacity: clash < 0 ? s.opacity : Math.min(s.o, 1 - smooth(clamp((s.t - (tc - fade)) / fade))).toFixed(3),
        };
      });
      return { m, t0, t1, frames };
    });
    const scale = span / RUN;
    plans.forEach(({ m, t0, t1, frames }) => {
      // These short-lived, aria-hidden copies only carry the icon.
      // Names and popovers remain on the interactive chart underneath.
      const c = m.el.cloneNode(false);
      c.appendChild(m.el.querySelector('i').cloneNode(true));
      c.removeAttribute('type');
      c.setAttribute('tabindex', '-1');
      c.classList.add('is-in');
      c.classList.remove('is-open', 'is-hovered');
      c.style.left = `${m.x.toFixed(1)}px`;
      c.style.top = `${m.y.toFixed(1)}px`;
      ['--nx', '--ny', '--m'].forEach((v) => c.style.removeProperty(v));
      pack.appendChild(c);
      if (back) frames.reverse();
      // Coming home the ripple is half as wide and each tool takes the rest of the time, walking rather than dashing.
      const delay = back ? (RUN - t0 - t1) * scale * 0.5 : t0, dur = back ? span - (RUN - t1) * scale * 0.5 : t1;
      runs.push(withDeck(c.animate(frames, { duration: dur * 1000, delay: delay * 1000, fill: 'both' })));
    });
    window.deckTrackAnimations?.(runs);
    mountPack(pack);
  };
  // On to slide 4: the run belongs to slide 4's visit, and its layer goes when the last tool has gone.
  const run = (ctx) => {
    scurry();
    // Without a pack, scurry already settled the chart; no exit tail to own.
    if (pack) ownPack(ctx, Promise.all(runs.map((a) => a.finished)));
  };
  // Back from slide 4: the tools set off home as soon as slide 4 starts to come apart, timed to settle as the ring
  // lands (core.js gives the time to its landing, and the moment its flight begins, to keep them to it).
  const await_ = (ctx, landingTime) => {
    reset();
    root.classList.add('is-drawn');
    tools.forEach((el) => el.classList.add('is-in'));
    scurry(true, Math.max(0.5, landingTime - HOME_LEAD));
    const mine = pack;
    if (!mine) return land(ctx, 700);
    runs.forEach((a) => a.effect.updateTiming({ delay: a.effect.getTiming().delay + HOME_LEAD * 1000 }));
    awaiting = ctx;
    const finish = () => {
      if (pack === mine && awaiting === ctx && ctx.isTransitionCurrent()) land(ctx, 700);
    };
    Promise.all(runs.map((a) => a.finished)).then(finish, finish);
  };
  window.GapScurry = {
    // A step back to slide 3 is starting; the ring lands home in `land` deck seconds.
    expect: (ctx, land) => { expected = { ctx, land }; },
    // The ring has begun its flight home, lasting `flight` seconds: keep the runs to it.
    home: (ctx, flight) => {
      if (awaiting !== ctx || !ctx.isCurrent() || !runs.length) return;
      const last = Math.max(...runs.map((a) => { const t = a.effect.getTiming(); return t.delay + t.duration; }));
      const now = Math.max(0, last - flight * 1000);
      runs.forEach((a) => { a.currentTime = now; });
      // Core lifts dt-await 500 deck ms into the ring's 1.1 s flight.
      showCaptions(700, 500);
    },
  };

  // ---- Going back ----------------------------------------------------------
  // A step back to slide 2: the arrival from the field, played backwards. Each logo melts back into its orb, which
  // flies back along a curve to one of the field's dots, shrinking and taking on its colour as it goes; the dust
  // lifts off the axes as they fade and flies back out into the field, which waits, still, for its dots.
  let backs = [], backT = 0, backLast = 0, backRaf = 0, departRaf = 0, backShown = false;
  const unfly = flightFrame((now) => {
    backRaf = 0;
    const clock = window.deckNow?.() ?? now;
    const dt = Math.max(0, (clock - (backLast || clock)) / 1000);
    backLast = clock;
    backT += dt;
    if (!backShown && backT >= 1.05) {
      backShown = true;
      if (fieldSlide) visitCtx?.present?.(fieldSlide, '', 'dt-await');
    }
    goldAlpha = -1;
    clearFlight();
    backs = backs.filter((f) => {
      const t = f.end - backT; // the arrival's own clock, running backwards
      if (f.dot) {
        const m = clamp((t - f.delay - f.dur) / MORPH);
        if (m > 0) { // still landed: the logo resolving back into the orb
          f.el.style.setProperty('--m', smooth(m).toFixed(3));
          orb(f.x1, f.y1, f.r1, f.c1, 0.92 * (1 - smooth(clamp(m / 0.8))), 0.35 * (1 - smooth(m)));
          return true;
        }
      }
      const k = clamp((t - f.delay) / f.dur);
      if (k <= 0) return false; // back where it came from
      const { x, y, r, c } = along(f, k);
      let a = f.dot ? 0.92 * Math.min(1, k * 6) : 0.75 * clamp(1 - (t - 0.95) / 0.7) * smooth(clamp(k * 5));
      orb(x, y, r, c, a, f.dot ? a * 0.35 : 0);
      return true;
    });
    if (backs.length) backRaf = scheduleFrame(unfly);
    else endDepart();
  }, endDepart);
  function endDepart() {
    if (departRaf) cancelAnimationFrame(departRaf);
    departRaf = 0;
    if (backRaf) cancelFrame(backRaf);
    backRaf = 0; backs = []; backShown = false;
    if (fieldSlide) visitCtx?.present?.(fieldSlide, '', 'dt-return dt-await');
    clearFlight();
    if (!flying) show(false);
    if (!slide.classList.contains('on')) reset();
    reverseFinish?.(visitCtx, 'completed');
  }
  const depart = (ctx) => {
    visitCtx = ctx;
    backShown = false;
    const signal = ctx?.signal;
    field.hold?.(2.2);
    if (fieldSlide) ctx?.present?.(fieldSlide, 'dt-return dt-await');
    // Once the field has drawn a frame, its dots are where they will be met.
    departRaf = requestAnimationFrame(flightFrame(() => {
      departRaf = 0;
      if (signal?.aborted || slide.classList.contains('on') || !fieldSlide.classList.contains('on')) return endDepart();
      const snap = field.snapshot();
      const targets = snap.named.slice().sort((a, b) => b.p - a.p), spare = snap.dust.slice();
      const curve = (x0, y0, x1, y1) => {
        const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, d = Math.hypot(x1 - x0, y1 - y0);
        const bend = (rnd() < 0.5 ? -1 : 1) * d * (0.12 + rnd() * 0.25);
        return { cx: mx + ((y0 - y1) / (d || 1)) * bend, cy: my + ((x1 - x0) / (d || 1)) * bend };
      };
      backs = [];
      tools.forEach((el, i) => {
        const p = disc(el, 0);
        const src = targets[i] || spare.pop() || { x: rnd() * innerWidth, y: innerHeight * (0.6 + 0.3 * rnd()), color: '#e0ab5e', r: 2 };
        const f = { el, x0: src.x, y0: src.y, ...p, ...curve(src.x, src.y, p.x1, p.y1), r0: Math.max(1.2, src.r || 2), c0: rgb(src.color), c1: tint(el), delay: 0, dur: 0.95 + rnd() * 0.35, dot: true };
        f.end = f.dur + MORPH; // every logo starts turning back at once, as the chart fades
        backs.push(f);
      });
      const box = root.querySelector('.gp-axes').getBoundingClientRect();
      const along_ = (k) => (k < 0.5
        ? { x: box.left + box.width * (0.04 + 0.92 * (k * 2)), y: box.top + box.height / 2 }
        : { x: box.left + box.width / 2, y: box.top + box.height * (0.04 + 0.92 * ((k - 0.5) * 2)) });
      const dustCount = Math.min(150, spare.length);
      for (let i = 0; i < dustCount; i++) {
        const d = spare[Math.floor((i * spare.length) / dustCount)];
        const p = along_((i + rnd() * 0.6) / dustCount);
        backs.push({ x0: d.x, y0: d.y, x1: p.x, y1: p.y, ...curve(d.x, d.y, p.x, p.y), r0: 1.1, r1: 1.1, c0: dustTint(d.color), c1: gold,
          delay: rnd() * 0.25, dur: 0.75 + rnd() * 0.35, dot: false, end: 1.65 });
      }
      backT = 0; backLast = window.deckNow?.() ?? performance.now();
      show(true);
      backRaf = scheduleFrame(unfly);
    }, endDepart));
  };

  let entryFinish = null, reverseFinish = null;
  const completion = (ctx, assign, cleanup) => {
    let resolve, done = false;
    const promise = new Promise((r) => { resolve = r; });
    const finish = (owner, result) => {
      if (owner !== ctx || done) return;
      done = true; assign(null); resolve(result);
    };
    assign(finish);
    ctx.defer(() => { finish(ctx, 'cancelled'); cleanup(); });
    return promise;
  };
  // Caption animations belong to clearCaptions; retire any borrowed frame effects separately.
  const frame = [vis, root, ...root.querySelectorAll('.gp-axes, .gp-axes path, .gp-empty')];
  const cleanFrame = () => {
    // getAnimations() resolves styles. Inspect every chart element before
    // cancelling an effect or changing any of the inline styles.
    const animations = frame.flatMap((el) => el.getAnimations());
    for (const a of animations) if (!(a instanceof CSSAnimation) && !(a instanceof CSSTransition)) a.cancel();
    for (const el of frame) {
      for (const property of ['opacity', 'visibility', 'transition', 'animation']) el.style.removeProperty(property);
    }
  };
  const sceneEnter = (ctx) => {
    const promise = completion(ctx, (fn) => { entryFinish = fn; }, () => {
      retireForward();
      // Leave the homing pack intact for sceneExit to scatter from its current positions.
      if (awaiting === ctx) awaiting = null;
    });
    visitCtx = ctx;
    cleanFrame();
    const ringBack = expected?.ctx === ctx ? expected : null; // core.js is about to fly the ring home
    expected = null;
    if (backs.length || backRaf || departRaf) endDepart();
    if (ringBack && ctx.back && !motionOff()) await_(ctx, ringBack.land); // a step back lands at rest, but with its tools running home
    else if (ctx.from === 1 && !ctx.reversal && !ctx.rest && !ctx.direct) arrive(ctx);
    else enter(ctx);
    return promise;
  };
  const sceneExit = (ctx) => {
    watching = false;
    syncQuestions();
    focus(null);
    // Only a paced step on to slide 4 may leave copies running behind it; anything else removes them now.
    const paced = ctx.to === 3 && !ctx.direct && !ctx.rest && !motionOff();
    const homing = !!(pack && packBack); // cut short on their way home: they scatter where they are
    if (!paced) settle();
    else if (homing) scatter(ctx);
    // The neighbouring scene can measure before the network starts its turn.
    if (paced || (ctx.to === 1 && ctx.back)) ctx.present(slide, 'dt-leaving');
    if (ctx.to === 1 && field?.snapshot && ctx.back && !motionOff() && tools.every((el) => el.classList.contains('is-in'))) {
      retireForward(true);
      const promise = completion(ctx, (fn) => { reverseFinish = fn; }, () => endDepart());
      depart(ctx);
      return promise;
    }
    retireForward();
    // On to slide 4: the tools run off as the ring lifts off.
    if (paced && !homing) run(ctx);
    // A direct navigation can settle before this departure tail has elapsed.
    // Keep the cleanup visit-owned, just like the motion it retires.
    exitTimer = window.deckLater(() => { if (!slide.classList.contains('on')) reset(true); }, 700, ctx);
  };
  window.addEventListener('deck-motion', () => {
    if (!motionOff()) return;
    if (slide.classList.contains('on')) enter(visitCtx);
    else if (pack) settle();
  });
  const sceneRestore = (ctx) => {
    if (backs.length || backRaf || departRaf) endDepart();
    if (ctx.to !== 2) { reset(); return true; }
    // Flight endpoints were measured in the old viewport. Keep open tools and land at the new positions.
    window.deckCancelLater(exitTimer);
    exitTimer = null;
    land(ctx, 0);
    return true;
  };
  const atRest = (ctx) => {
    const faults = [];
    if (ctx && ctx.to !== 2) return faults;
    const chart = root.getBoundingClientRect();
    if (chart.width <= 0 || chart.height <= 0) faults.push('chart collapsed');
    if (!root.classList.contains('is-drawn')) faults.push('axes missing');
    if (!root.classList.contains('is-labelled')) faults.push('captions missing');
    if (root.classList.contains('is-away')) faults.push('tools hidden');
    if (!tools.every((el) => el.classList.contains('is-in'))) faults.push('tools missing');
    if (sky.style.display !== 'none') faults.push('flight canvas visible');
    return faults;
  };
  const sceneResize = (ctx) => {
    if (flying || backs.length) size();
    return ctx.to !== 2 || (sky.width > 0 && sky.height > 0);
  };
  // ---- Preparing ahead ----------------------------------------------------
  // Nothing in this slide is painted until it is shown (hidden slides are visibility: hidden), so the first visit in
  // a page load used to meet its one-off work as the captions faded: the logos' first decodes (one as each tool
  // lands), the captions' first shaping and glyph raster (their face, and the system fallback for the arrows ← →,
  // which the italic Cormorant subset does not carry). Do that work once per page load while the viewer is still on
  // slide 2 (as flywheel.js does for its wheel): every logo decoded, the captions' face loaded, and the captions'
  // exact text painted once in a near-transparent copy that is removed again.
  const captionFaces = () => {
    const faces = new Map();
    captions.forEach((el) => {
      const s = getComputedStyle(el), font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      faces.set(font, (faces.get(font) || '') + el.textContent);
    });
    return faces;
  };
  const paintAhead = () => {
    if (motionOff()) return;
    const primer = document.createElement('div');
    primer.setAttribute('aria-hidden', 'true');
    primer.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;opacity:.02;will-change:opacity;white-space:nowrap;';
    captions.forEach((el) => {
      const copy = el.cloneNode(true);
      copy.removeAttribute('style');
      copy.style.cssText = 'position:static;display:block;opacity:1;transition:none;';
      primer.appendChild(copy);
    });
    document.body.appendChild(primer);
    requestAnimationFrame(() => requestAnimationFrame(() => primer.remove()));
  };
  // The controller promotes the chart's image sources as slide 2 enters, even
  // if the viewer steps again before it settles. A slow logo must not hold up text.
  const prepareAhead = () => {
    for (const img of root.querySelectorAll('.gp-dot img[src]')) img.decode?.().catch(() => {});
    if (document.fonts?.load) {
      Promise.allSettled([...captionFaces()].map(([font, text]) => document.fonts.load(font, text))).then(paintAhead);
    } else paintAhead();
  };
  slide.addEventListener('deck-pictures', () => queueMicrotask(prepareAhead), { once: true });
  window.deckRegisterScene?.([2], { enter: sceneEnter, exit: sceneExit, restore: sceneRestore, resize: sceneResize, atRest });
})();
