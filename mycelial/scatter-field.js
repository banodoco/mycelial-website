// Version E, slide 2: "scattered across thousands of repos and threads" as a
// field you can feel, quietly: it should reward noticing, not demand it.
// We fly slowly forward through an endless field of specialist tools, LoRAs, LUTs,
// workflows, threads and guides: each appears faint at the vanishing point,
// grows as it nears, slides past the edges and comes round again far ahead.
// Whatever approaches nearest the middle carries its name. Pointer motion only
// inspects items; it never steers the field. Scrolling flies you through it,
// forward or back, as far as you like; hovering a dot shows what it is,
// clicking pulls it forward. Every named resource has a recorded source;
// short titles describe the useful technique rather than reproduce repository names.
// Arriving from slide 1, its films come apart into motes of their own colours
// that fly at us and become the field.
(() => {
  const root = document.querySelector('[data-scatter-field]');
  if (!root) return;
  const slide = root.closest('.slide');
  const stage = root.querySelector('.sf-stage');
  const canvas = root.querySelector('.sf-dust');
  const legend = root.querySelector('.sf-legend');
  const card = root.querySelector('.sf-card');
  const labels = [...root.querySelectorAll('.sf-whisper')];
  const ctx = canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const motionOff = () => still || window.deckStill?.();

  // share = each kind's slice of the long-tail dust.
  const TYPES = {
    model: { label: 'Upscalers', color: '#e0ab5e', share: 0.10 },
    lora: { label: 'LoRAs', color: '#c89fb5', share: 0.18 },
    repo: { label: 'Tools & LUTs', color: '#9fc8a6', share: 0.18 },
    workflow: { label: 'Workflows', color: '#9fb5c8', share: 0.24 },
    thread: { label: 'Q&A threads', color: '#c7b9ed', share: 0.16 },
    guide: { label: 'Guides', color: '#d9b98f', share: 0.14 },
  };

  // Short editorial titles for real resources; provenance: docs/slide-2-resources.md.
  // [kind, resource format / community, title, what you can learn or make]
  const ITEMS = [
    ["model", "Upscaler · FlashVSR", "Streaming video super-resolution", "A one-step diffusion upscaler designed to process video as a stream."],
    ["model", "Upscaler · SeedVR2", "Restore detail in low-res footage", "SeedVR2 7B: diffusion-based restoration for images and video."],
    ["model", "Upscaler · ComfyUI", "Tile an H3 upscale through time", "Temporal splitting and overlap controls for the H3 latent upscaler."],
    ["lora", "LoRA · FLUX.2 Klein", "One object, four sprite-sheet views", "fal’s sprite-sheet LoRA makes a 2×2 set of isometric, side and top-down views."],
    ["lora", "LoRA · LTX-2", "A controlled dolly-out camera move", "Lightricks’ camera-control LoRA biases a shot toward pulling back from its subject."],
    ["lora", "LoRA · MOSS", "Remove stripe artefacts with SFT", "Nynxz’s small MOSS SFT Destripe adapter, with downloadable weights."],
    ["lora", "LoRA · Wan", "FlippinRad Motion Morph", "A specialised motion LoRA for dynamic, stylised movement in Wan 2.1 14B."],
    ["lora", "LoRA · LTX 2.3", "ICEdit Insight video editing", "Joyfox’s instruction-based video-editing adapter for LTX 2.3."],
    ["repo", "LUT tool · Kijai", "Build a colour LUT from a reference", "VideoColorGrading generates a 3D LUT from a reference image and source footage."],
    ["repo", "LUT tool · ComfyUI", "Match a shot to a colour palette", "MLUT applies LUTs, swatches and palettes inside a ComfyUI graph."],
    ["repo", "Tool · PixelPipeline", "Clean pixel grids and pack sprites", "Grid restoration, palette reduction, background removal and sprite-sheet packing."],
    ["repo", "Tool · WanVaceAdvanced", "Schedule VACE strength frame by frame", "Control nodes for adjusting how strongly VACE follows its conditioning over time."],
    ["repo", "Tool · Klippbok", "Curate and caption a video dataset", "A dedicated workspace for preparing clips before training a video LoRA."],
    ["repo", "Tool · Flimmer", "Raw footage to a trained video LoRA", "Scene detection, captions, validation, encoding and phased Wan training."],
    ["repo", "Tool · H3 ToneCompensate", "Balance tone between chained clips", "A focused helper for colour continuity in chained H3 video segments."],
    ["workflow", "Workflow · Banodoco", "Wan 2.2 AnimateDiff looping pack", "Brbbbq’s shared graphs combine keyframes, depth maps and VACE animation."],
    ["workflow", "Workflow · ComfyUI", "Edit a still with multiple references", "Wan Humo image-editing graphs use reference-conditioned video to produce a still."],
    ["workflow", "Workflow · H3", "Reference-to-video with pose control", "A shared 448×800 API graph for conditioning video on a reference and pose."],
    ["workflow", "Workflow · Banodoco", "Upscale anchors, then fill between", "A community recipe: upscale key images, interpolate with VACE, colour-match and stitch."],
    ["workflow", "Workflow · Banodoco", "Swap a character, keep the scene", "A shared approach using Qwen Image Edit for a reference, then Wan Animate."],
    ["workflow", "Workflow · Banodoco", "Relight a subject in a new scene", "Separate foreground, edges and background before feeding the shot into VACE."],
    ["workflow", "Workflow · Banodoco", "Guide an eight-second video loop", "A community H3 recipe using a tiny guide video and overlapping end frames."],
    ["workflow", "Workflow · Banodoco", "VACE first, Animate second", "Nathan Shipley’s two-pass approach: VACE followed by a partial-denoise Animate pass."],
    ["workflow", "Workflow · ComfyUI", "One character, layered sprite sheets", "Base animation and separately tintable cosmetic layers, aligned for compositing."],
    ["thread", "Q&A · Banodoco", "Why does a fast face escape its mask?", "A discussion of rapid motion, changing scale and the limits of temporal mask tracking."],
    ["thread", "Q&A · Banodoco", "Why do colours drift between cuts?", "Ablejones explains matching a frame per clip instead of rematching every frame."],
    ["thread", "Q&A · Banodoco", "Pose or depth: which should lead?", "Community notes on balancing motion control against character accuracy."],
    ["thread", "Q&A · LoRA training", "What should go in a training caption?", "PineAmbassador discusses captioning the concepts you want to vary later."],
    ["thread", "Q&A · LoRA training", "Why does identity fade at higher res?", "Spacepxl explains the gap between training resolution and inference resolution."],
    ["thread", "Q&A · Banodoco", "Can an upscale hide a clip join?", "A community comparison of temporal FlashVSR and frame-by-frame upscaling."],
    ["guide", "Video guide · YouTube", "Repair smeared frames with a hold map", "SmallKino’s walkthrough: extend the damaged frames, denoise, then restore the timing."],
    ["guide", "Video guide · YouTube", "Use Wan Humo as an image editor", "A walkthrough of reference-guided image editing with a video model."],
    ["guide", "Guide · Klippbok", "Caption a dataset with intent", "A dedicated captioning guide for preparing video training data."],
    ["guide", "Comparison · WanTests", "Compare distilled VACE samplers", "Side-by-side test results for making a more informed sampling choice."],
    ["guide", "Guide · ComfyUI", "Turn animation into RGBA sprites", "A documented video-to-sprite-sheet pipeline for layered 2D characters."],
    ["guide", "Field notes · Banodoco", "Test the motion before the long render", "Atom.p’s image-shift prototype checks the move before committing to full animation."],
  ];

  // Seeded, so the field has the same shape on every visit.
  let seed = 20261015;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

  // World units: the camera looks down +z; a body at depth z and offset (x, y)
  // lands x / z focal lengths from the vanishing point.
  const NEAR = 0.32, FAR = 7, SPREAD = 1.8;
  const scatter = (o, z) => {
    const r = SPREAD * Math.sqrt(rnd()) + 0.08, a = rnd() * Math.PI * 2;
    o.x = r * Math.cos(a); o.y = r * Math.sin(a) * 0.8; o.z = z;
    return o;
  };

  const kinds = Object.keys(TYPES);
  // The same verified resource catalogue also labels the filament journey.
  root.filamentItems = ITEMS.map((item) => item.slice());
  const named = ITEMS.map(([type, where, name, detail]) =>
    scatter({ type, where, name, detail, sx: 0, sy: 0, p: 1, a: 0, vis: false, score: 0, rest: 0, rad: 3 },
      NEAR + rnd() * (FAR - NEAR)));
  const dust = kinds.flatMap((type) =>
    Array.from({ length: Math.round(2400 * TYPES[type].share) }, () => scatter({ type }, NEAR + rnd() * (FAR - NEAR))));
  const SIZE = { model: 1.5, repo: 1.15, guide: 1.1 }; // bigger bodies for the bigger things

  const keys = kinds.map((type) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sf-key';
    b.dataset.type = type;
    b.style.setProperty('--c', TYPES[type].color);
    b.textContent = TYPES[type].label;
    legend.appendChild(b);
    return b;
  });
  const more = document.createElement('span');
  more.className = 'sf-more';
  more.textContent = 'and thousands more';
  legend.appendChild(more);

  const fill = (el, item, withDetail) => {
    el.style.setProperty('--c', TYPES[item.type].color);
    el.querySelector('.sf-where').textContent = item.where;
    el.querySelector('.sf-name').textContent = item.name;
    if (withDetail) el.querySelector('.sf-detail').textContent = item.detail;
  };
  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
  // Measure the same wrapping and fonts as a visible name, once per item/layout.
  // A fixed allowance penalises short windows and short names alike.
  const labelMeasure = document.createElement('div');
  labelMeasure.className = 'sf-whisper';
  labelMeasure.setAttribute('aria-hidden', 'true');
  labelMeasure.style.visibility = 'hidden';
  labelMeasure.innerHTML = '<span class="sf-where"></span><span class="sf-name"></span>';
  root.appendChild(labelMeasure);
  const labelSizes = new Map();
  const labelSize = (item) => {
    if (!labelSizes.has(item)) {
      fill(labelMeasure, item, false);
      labelSizes.set(item, { width: labelMeasure.offsetWidth, height: labelMeasure.offsetHeight });
    }
    return labelSizes.get(item);
  };
  const labelScale = (item) => 0.9 + 0.12 * clamp(item.p / 2);

  let w = 0, h = 0, dpr = 1, F = 1, cx = 0, cy = 0;
  let speed = 1, boost = 0, glide = 0, since = 9, roll = 0, settled = 1;
  // Arriving from slide 1 the vanishing point starts at the collage, holds, then glides home.
  let shift = { x: 0, y: 0, age: 9 };
  let pointer = null, touched = false, hot = null, front = null, f = 0, shown = null, keyHover = null, keyLock = null, lastLit;
  let featured = null, held = 0, live = 0, clock = 0, running = false, last = 0, frameRaf = 0, holdFor = 0, busy = -9, back = false, entryCtx = null, fontHandler = null;
  const FEATURE_HOLD = 2.6, LABEL_FADE = 0.75, READ_WINDOW = FEATURE_HOLD + LABEL_FADE;
  let skipOpeningFeature = false, mutedFeature = false;
  const OPENING_LEAD = 1.5; // seconds cut from a wide screen's silent first beat, so the first name shown arrives that much sooner
  const tags = labels.map((el) => ({ el, item: null, box: null, until: 0 }));
  const clearHighlights = () => {
    pointer = hot = front = shown = featured = null;
    live = held = f = 0; back = false; keyHover = null; lastLit = null;
    tags.forEach((tag) => {
      tag.item = tag.box = null; tag.until = 0;
      tag.el.style.transitionDuration = '120ms';
      tag.el.classList.remove('is-on', 'is-back', 'is-hush');
    });
    card.style.transitionDuration = '120ms';
    card.classList.remove('is-on', 'is-front');
    keys.forEach((key) => key.classList.remove('is-lit'));
    slide.style.cursor = '';
  };

  // Names and cards live in the lower screen: below the headline (floor) and
  // above the legend (ceil), never behind either.
  const text = slide.querySelector('.split > :first-child');
  let floor = 0, ceil = 0, mid = 0, raised = false;
  const measure = () => {
    labelSizes.clear();
    // On a phone held upright, names and cards live between the legend and the words.
    raised = w <= 760 && (h >= w || h > 500);
    const s = stage.getBoundingClientRect(), t = text && text.getBoundingClientRect(), l = legend.getBoundingClientRect();
    if (raised) {
      floor = l.height ? l.bottom - s.top + 18 : 44;
      ceil = t && t.height ? t.top - s.top - 22 : h * 0.55;
      slide.style.setProperty('--sf-top', `${Math.round(ceil + 22)}px`); // where the stage's mask quietens behind the words
      return;
    }
    slide.style.removeProperty('--sf-top');
    floor = t && t.height ? t.bottom - s.top + 12 : h * 0.5;
    ceil = l.height ? l.top - s.top - 10 : h - 40;
    // F's field is centred in the free space between the headline and the legend.
    mid = t && t.height && l.height ? (t.bottom + l.top) / 2 - s.top : h * 0.68;
  };
  // Filament draws slide 2. The old starfield only paints the return flight
  // into slide 1, or serves as the fallback when Filament is unavailable.
  const parkDust = () => {
    if (canvas.width !== 1 || canvas.height !== 1) canvas.width = canvas.height = 1;
  };
  const resize = (paintDust = !window.FilamentField) => {
    const nextW = stage.clientWidth, nextH = stage.clientHeight;
    const nextDpr = Math.min(2, devicePixelRatio || 1);
    const pixelW = Math.round(nextW * nextDpr), pixelH = Math.round(nextH * nextDpr);
    if (paintDust) {
      if (canvas.width !== pixelW) canvas.width = pixelW;
      if (canvas.height !== pixelH) canvas.height = pixelH;
    }
    w = nextW; h = nextH; dpr = nextDpr;
    measure();
  };
  // Fonts can reflow the headline while the field is hidden. Measuring
  // then writes a portrait mask for a zero-sized stage. Both directions
  // measure the stage on entry, including the return to the film ring.
  if (text) new ResizeObserver(() => {
    if (running && w && h) measure();
  }).observe(text);
  const sceneResize = (ctx) => {
    if (rewind) endRewind(); // its motes were placed for the old screen
    if (!slide.classList.contains('on')) return;
    entryCtx = ctx;
    const oldW = w, oldH = h;
    resize();
    if (oldW && oldH) {
      const sx = w / oldW, sy = h / oldH;
      shift.x *= sx; shift.y *= sy;
      for (const m of motes) { m.sx0 *= sx; m.sy0 *= sy; m.cw *= sx; m.ch *= sy; }
      if (pointer) { pointer.x *= sx; pointer.y *= sy; }
    }
    if (motes.length) {
      motes = [];
      glide = 0; boost = 0; since = 9; settled = 1;
      shift = { x: 0, y: 0, age: 9 };
      collageSlide?.classList.remove('vc-dissolve');
      slide.classList.remove('sf-arrive');
    }
    aim();
    if (!w || !h) return false;
    if (!running) start(false, ctx);
    else if (motionOff()) frame(performance.now(), ctx);
    return true;
  };

  // E: the field opens in the right half beside the text. F: below the text, full width.
  const below = () => document.documentElement.dataset.ver === 'f' || w <= 760;
  const aim = () => {
    if (raised) { cx = w / 2; cy = floor + (ceil - floor) * 0.56; F = Math.min(w * 0.42, h * 0.62) * 0.75; }
    else if (below()) { cx = w / 2; cy = mid || h * 0.68; F = Math.min(w * 0.42, h * 0.62) * 0.75; }
    else { cx = w * 0.7; cy = h * 0.48; F = Math.min(w * 0.5, h) * 0.38; }
    // The glide home is one unhurried curve: it sets off with no jolt (zero
    // speed and acceleration), peaks gently about a second in, and fades out
    // over a long tail, so the heading drifts into place rather than turning.
    const g = shift.age * 1.8;
    const k = shift.k ?? (shift.age < 0 ? 1 : (1 + g + g * g / 2) * Math.exp(-g)); // k: set while gathering back
    cx += shift.x * k; cy += shift.y * k;
    cosR = Math.cos(roll); sinR = Math.sin(roll);
  };

  // Project a body; a is its visibility: it fades in out of the distance and
  // out again just before it would touch the lens.
  const P = { x: 0, y: 0, p: 1, a: 0 };
  let cosR = 1, sinR = 0;
  const place = (o) => {
    const x = o.x * cosR - o.y * sinR, y = o.x * sinR + o.y * cosR;
    const p = 1 / o.z;
    P.x = cx + x * p * F; P.y = cy + y * p * F; P.p = p;
    P.a = clamp((FAR - o.z) / 1.8) * clamp((o.z - NEAR) / 0.35);
    return P;
  };
  // Past the camera, or slid well off the edge: round again, far ahead. Flying
  // backwards, whatever recedes past the far plane comes round close behind us.
  const travel = (o, dz) => {
    o.z -= dz;
    if (rewind && dz < 0) return; // gathering back into slide 1, the field recedes into the distance and is put back after
    // Test this body, never the previous body's shared projection scratchpad.
    const q = place(o);
    if (dz >= 0 && (o.z < NEAR || q.x < -80 || q.x > w + 80 || q.y < -80 || q.y > h + 80)) scatter(o, FAR - rnd() * 0.5);
    else if (o.z > FAR) scatter(o, NEAR + 0.3 + rnd() * 1.2);
  };

  // A label must fit for its reading beat AND fade, not just this frame.
  // With pointer steering removed, its future projection is deterministic.
  const shiftWeight = (age) => {
    if (age < 0) return 1;
    const g = age * 1.8;
    return (1 + g + g * g / 2) * Math.exp(-g);
  };
  const labelBox = (item, seconds = 0) => {
    const t = motionOff() ? 0 : seconds;
    // Bound the glide by its slowest decay; scroll momentum uses its own decay.
    const distance = 0.36 * (t + boost * (1 - Math.exp(-2.2 * t)) / 2.2
      + Math.max(0, glide) * (1 - Math.exp(-0.95 * t)) / 0.95);
    const z = item.z - distance;
    if (z < NEAR + 0.22 || z > FAR - 1.08) return null;
    const p = 1 / z, a = roll + t * 0.025;
    const offset = shiftWeight(shift.age + t) - shiftWeight(shift.age);
    const sx = cx + shift.x * offset + (item.x * Math.cos(a) - item.y * Math.sin(a)) * p * F;
    const sy = cy + shift.y * offset + (item.x * Math.sin(a) + item.y * Math.cos(a)) * p * F;
    const rad = clamp(4.6 * p * (SIZE[item.type] || 1), 0.9, 15) * Math.sqrt(F / 240);
    const scale = labelScale({ p }), size = labelSize(item), width = size.width * scale, height = size.height * scale;
    const leftEdge = below() ? 8 : w * 0.5 + 8;
    if (width > w - leftEdge - 8 || sx - rad < leftEdge || sx + rad > w - 8) return null;
    const x = clamp(sx, leftEdge + width / 2, w - 8 - width / 2), y = sy - rad - 8;
    return { left: x - width / 2, right: x + width / 2, top: y - height,
      bottom: sy + rad, x, y, scale };
  };
  const boxFits = (box) => !!box && box.top >= (below() ? floor + 8 : 8) && box.bottom <= ceil - 8;
  const apart = (a, b) => {
    const gap = clamp(w * 0.02, 18, 28);
    return a.right + gap <= b.left || b.right + gap <= a.left || a.bottom + gap <= b.top || b.bottom + gap <= a.top;
  };
  const canIntroduce = (item) => {
    // Reserve the old label's measured rectangle until its fade is complete.
    // It stays at that rectangle rather than following a recycled/offscreen dot.
    return [0, 0.25, 0.5, 0.75, 1.5, 2.4, READ_WINDOW].every((t) => {
      const box = labelBox(item, t);
      return boxFits(box) && tags.every((tag) => tag.item === item || !tag.box
        || tag.until <= clock + t || apart(box, tag.box));
    });
  };

  const frame = (now, visitCtx = entryCtx) => {
    frameRaf = 0;
    if (!running || visitCtx !== entryCtx || !visitCtx?.isCurrent?.()) return;
    try { paintFrame(now, visitCtx); } catch (error) { recoverFrame(visitCtx, error); }
  };
  // One bad frame is painted over by the next. A second fault in the same visit cancels the successor (scheduled
  // before the paint) and lands the visit where it was going, so nothing stays held behind a failing loop.
  let faultedVisit = null, frameFaults = 0;
  const recoverFrame = (visitCtx, error) => {
    window.deckReportSceneFault?.('scatter', 'frame', error, visitCtx);
    if (faultedVisit !== visitCtx) { faultedVisit = visitCtx; frameFaults = 0; }
    if (++frameFaults < 2) { scheduleFrame(); return; }
    if (rewind) { endRewind(); return; }
    const workflowOwns = workflowOwnedEntry; // stop() forgets it
    stop();
    motes = []; glide = 0; boost = 0; since = 9; settled = 1;
    shift = { x: 0, y: 0, age: 9 };
    collageSlide?.classList.remove('vc-dissolve');
    slide.classList.remove('sf-arrive');
    if (!workflowOwns) entryFinish?.(visitCtx, 'failed');
  };
  const paintFrame = (now, visitCtx) => {
    // Keep the entry clock for its original duration. Once the grid is in
    // charge, no hidden canvas or legacy label needs a parallel render loop.
    const gridOnly = window.FilamentField && !rewind;
    if (!motionOff() && (!gridOnly || entryFinish)) frameRaf = requestAnimationFrame((t) => frame(t, visitCtx));
    const clockNow = window.deckNow?.() ?? now;
    const elapsed = Math.max(0, (clockNow - (last || clockNow)) / 1000);
    const dt = Math.min(0.05, elapsed); // capped integration for camera and motes
    last = clockNow;
    if (!gridOnly && (!w || !h)) return;
    const ease = (rate) => 1 - Math.exp(-rate * dt);

    holdFor -= elapsed;
    const wantSpeed = motionOff() ? 0 : front ? 0.08 : hot ? 0.04 : holdFor > 0 ? 0 : 1;
    speed += (wantSpeed - speed) * ease(2.5);
    boost *= Math.exp(-2.2 * dt); // scroll momentum settles back to the drift
    // The arrival rush: the burst past slide 1's films is quick, then it eases
    // off more slowly, so slowing down and the heading's glide home settle together.
    since += elapsed;
    if (!rewind && !workflowOwnedEntry && since >= 2.5) entryFinish?.(visitCtx, 'completed');
    glide *= Math.exp(-(2.2 - 1.25 * (t => t * t * (3 - 2 * t))(clamp((since - 0.6) / 0.8))) * dt);
    // Gathering back into slide 1 (rewind): the arrival's flight runs backwards, the field rushing away from us.
    if (rewind) { // the vanishing point drifts back to the collage, coming to rest there as the motes land
      rewind.t += elapsed;
      const q = clamp(rewind.t / 1.15);
      shift.k = rewind.k0 + (1 - rewind.k0) * q * q * q * (q * (q * 6 - 15) + 10);
    }
    const vel = rewind ? rewindSpeed() : speed + boost + glide, dz = dt * 0.36 * vel;
    clock += elapsed; shift.age += elapsed;
    roll += dt * 0.025 * speed;
    // Arrival readiness only: the pointer never changes camera coordinates.
    settled = Math.min(1, settled + dt / 2.5);
    if (gridOnly) return;
    const highlightsAllowed = slide.classList.contains('on') && !rewind;
    // Labels and hovering stay in the lower screen, clear of the headline.
    const low = below();
    const clear = (n) => (low ? n.sy > floor + 6 && (!raised || n.sy < ceil) : n.sx > w * 0.5);
    aim();
    const grain = Math.sqrt(F / 240);

    for (const n of named) {
      travel(n, dz);
      const q = place(n);
      n.sx = q.x; n.sy = q.y; n.p = q.p; n.a = q.a; n.vis = q.a > 0.05;
    }
    // Hover: the dot under the pointer, nearer bodies winning ties. Not while
    // still arriving: a pointer resting where it clicked shouldn't brake the flight.
    hot = null;
    if (highlightsAllowed && pointer && settled > 0.7) {
      let best = Infinity;
      for (const n of named) {
        if (!n.vis || !clear(n)) continue;
        const reach = 10 + n.rad;
        const dd = (n.sx - pointer.x) ** 2 + (n.sy - pointer.y) ** 2;
        if (dd < reach * reach && dd - n.p * 60 < best) { best = dd - n.p * 60; hot = n; }
      }
    }
    slide.style.cursor = hot ? 'pointer' : '';

    const lit = highlightsAllowed ? keyHover || keyLock || (hot && hot.type) || null : null;
    if (lit !== lastLit) {
      keys.forEach((k) => k.classList.toggle('is-lit', k.dataset.type === lit));
      lastLit = lit;
    }
    const calm = front ? 0.45 : 1;

    if (!ctx) { if (rewind) stepRewind(); return; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    let paint = null;
    for (const o of dust) {
      if (rewind && rewind.targetLens > 0) break;
      travel(o, dz);
      const q = place(o);
      if (q.a <= 0) continue;
      if (o.type !== paint) { paint = o.type; ctx.fillStyle = TYPES[paint].color; ctx.strokeStyle = TYPES[paint].color; }
      const kin = lit ? (o.type === lit ? 1.8 : 0.3) : 1;
      ctx.globalAlpha = clamp((0.09 + 0.6 * clamp(q.p / 1.6)) * q.a * kin * calm);
      const s = clamp(1.7 * q.p, 0.45, 4) * grain;
      // Near motes streak faintly outward: the sense of moving forward.
      const sx = q.x, sy = q.y, streak = Math.min(90, q.p * q.p * Math.abs(vel) * 1.6);
      if (streak > 1.4) {
        const k = streak / Math.hypot(sx - cx, sy - cy || 1);
        ctx.lineWidth = s * 0.7;
        ctx.beginPath(); ctx.moveTo(sx - (sx - cx) * k, sy - (sy - cy) * k); ctx.lineTo(sx, sy); ctx.stroke();
      } else ctx.fillRect(sx - s / 2, sy - s / 2, s, s);
    }
    if (motes.length) {
      if (rewind && rewind.useLive && rewind.globe) {
        const emergeProgress = clamp(rewind.t / Math.max(0.01, rewind.landed));
        rewind.globe.setEmerge(emergeProgress);
        rewind.globe.projectTargets(rewind.liveBundle);
      }
      // Rewind keeps every mote until the collage has returned. Only the
      // outward flight retires particles, compacting in the same order.
      const t = rewind ? rewind.A - rewind.t : 0;
      const distance = rewind ? flown(t) : 0;
      const fade = rewind ? smooth(clamp(rewind.t / 0.24)) : 0;
      const liveFade = rewind ? smooth(clamp(rewind.t / 0.22)) : 0;
      let kept = 0, ink = null;
      for (const m of motes) {
        let go;
        if (rewind) {
          go = clamp((t - m.delay) / 0.9);
          m.z = t > m.delay ? m.z0 - (distance - m.onset) : m.z0;
        } else {
          m.age += dt;
          go = clamp((m.age - m.delay) / 0.9); // 0: still part of the picture; 1: a star in the field
          if (go > 0) m.z -= dz; // released, it flies with the field
        }
        // Grid points already have screen coordinates. Their size and
        // brightness need depth, but never the starfield projection.
        const q = rewind && m.grid ? null : place(m);
        if (!(rewind && (m.grid || m.targetIdx >= 0)) && (m.z < NEAR || (go >= 1 && (q.x < -60 || q.x > w + 60 || q.y < -60 || q.y > h + 60)))) { continue; }
        const depth = q ? q.p : 1 / m.z;
        const e = go * go * (3 - 2 * go);
        const star = clamp(1.7 * depth, 0.45, 4) * grain;
        let x, y, mw, mh, alpha, tint;
        if (rewind && rewind.useLive && m.targetIdx >= 0) {
          const ti = m.targetIdx;
          const lx = rewind.liveBundle.tx[ti] - rewind.base.left;
          const ly = rewind.liveBundle.ty[ti] - rewind.base.top;
          const tVis = rewind.liveBundle.tVis[ti];
          const visMul = Math.max(tVis, smooth(clamp((e - 0.14) / 0.34)));
          if (visMul <= 0.02) { continue; }
          const targetSize = rewind.liveBundle.tSize[ti];
          const arc = 4 * e * (1 - e);
          const swell = 1 + 0.28 * (m.zArc || 0.5) * arc;
          mw = mh = (targetSize + (star - targetSize) * e) * swell;
          const sx = m.grid ? m.grid.x : q.x;
          const sy = m.grid ? m.grid.y : q.y;
          x = lx + (sx - lx) * e + (m.bend || 0) * arc;
          y = ly + (sy - ly) * e - (m.lift || 0) * arc;
          alpha = visMul * (0.88 * (1 - e) + 0.72 * e) * liveFade;
          tint = m.inks[Math.round(e * INK_STEPS)];
        } else {
          mw = m.cw + (star - m.cw) * e;
          mh = m.ch + (star - m.ch) * e;
          const target = rewind && m.grid ? m.grid : q;
          const arc = rewind && m.grid ? 4 * e * (1 - e) : 0;
          x = m.sx0 + (target.x - m.sx0) * e + (m.bend || 0) * arc;
          y = m.sy0 + (target.y - m.sy0) * e - (m.lift || 0) * arc;
          const glow = 1 + ((0.09 + 0.6 * clamp(depth / 1.6)) - 1) * e;
          alpha = glow * (rewind && m.grid ? 1 : q.a) * (rewind ? fade : clamp((5.6 - m.age) / 2));
          if (rewind && m.rgb) {
            const src = m.srcRgb || GOLD_RGB;
            const cm = e <= 0 ? 0 : e >= 1 ? 1 : smooth(clamp((e - 0.04) / 0.92));
            if (cm >= 0.996) tint = m.srcHex || GOLD_HEX;
            else tint = `rgb(${(m.rgb[0] + (src[0] - m.rgb[0]) * cm) | 0},${(m.rgb[1] + (src[1] - m.rgb[1]) * cm) | 0},${(m.rgb[2] + (src[2] - m.rgb[2]) * cm) | 0})`;
          } else {
            tint = m.inks[Math.round(e * INK_STEPS)];
          }
        }
        if (alpha <= 0.01) { continue; }
        // Filament canvas draws the same motes on paths *toward* the strands.
        // The old starfield's outward flight must not leak through on entry.
        if (!root.filamentSuppressMotes || rewind) {
          ctx.globalAlpha = alpha;
          if (tint !== ink) { ink = tint; ctx.fillStyle = ink; }
          ctx.fillRect(x - mw / 2, y - mh / 2, mw, mh);
        }
        if (!rewind) motes[kept++] = m;
      }
      if (!rewind) motes.length = kept;
      ctx.globalAlpha = 1;
    }
    if (rewind) {
      const isGlobe = rewind.targetLens > 0;
      stepRewind();
      if (isGlobe) return;
    }
    named.sort((a, b) => b.z - a.z);
    ctx.lineWidth = 1;
    for (const n of named) {
      if (!n.vis) continue;
      const kin = lit ? (n.type === lit ? 1.6 : 0.3) : 1;
      n.rad = clamp(4.6 * n.p * (SIZE[n.type] || 1), 0.9, 15) * grain;
      const glow = clamp(n.p / 2.5);
      ctx.fillStyle = TYPES[n.type].color;
      ctx.globalAlpha = (0.05 + 0.1 * glow) * n.a * kin * calm;
      ctx.beginPath(); ctx.arc(n.sx, n.sy, n.rad * 2.6, 0, 7); ctx.fill();
      ctx.globalAlpha = clamp((0.25 + 0.75 * glow) * n.a * kin * calm);
      ctx.beginPath(); ctx.arc(n.sx, n.sy, n.rad, 0, 7); ctx.fill();
      if (n === hot || n === front || (n === featured && live > 0.5)) {
        ctx.globalAlpha = (n === hot || n === front ? 0.9 : 0.5 * live) * n.a;
        ctx.strokeStyle = TYPES[n.type].color;
        ctx.beginPath(); ctx.arc(n.sx, n.sy, n.rad + 5, 0, 7); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    // The name belongs to whichever body is approaching nearest the middle.
    // It holds a moment before handing over, so the label never flickers, and
    // gives way after a couple of seconds so the names keep turning over at
    // an even, unhurried beat.
    const quiet = highlightsAllowed && !hot && !front && clock - busy > 0.5 && (!motes.length || since >= 1.1);
    if (featured && quiet) held += elapsed;
    const tired = held > (mutedFeature ? FEATURE_HOLD - OPENING_LEAD : FEATURE_HOLD);
    let best = null, bestScore = 0;
    // The camera still glides from slide 1 when the first name appears. Choose
    // names around the usable text area's stable centre, not that moving origin.
    const focusX = low ? w / 2 : cx, focusY = low ? (floor + ceil) / 2 : cy;
    for (const n of named) {
      n.score = 0;
      if (!highlightsAllowed || !quiet || !n.vis || n.a < 0.6 || n.z > 3.2
        || !clear(n) || (n.rest > clock && n !== featured)) continue;
      const box = labelBox(n);
      const returning = n === featured && !mutedFeature && !tags.some((tag) => tag.item === n && tag.el.classList.contains('is-on'));
      if (!boxFits(box) || ((n !== featured || returning) && !canIntroduce(n))) continue;
      const dx = (n.sx - focusX) / (F * 0.55), dy = ((box.top + box.y) / 2 - focusY) / (F * 0.55);
      n.score = n.p * Math.exp(-(dx * dx + dy * dy));
      if (n.score > bestScore && !(tired && n === featured)) { bestScore = n.score; best = n; }
    }
    const keep = featured && !tired && boxFits(labelBox(featured)) && (!quiet || mutedFeature || featured.score > 0);
    const freeTag = tags.find((tag) => !tag.box || tag.until <= clock);
    if (quiet && !keep && best !== featured && (best || featured) && (!best || freeTag)) {
      if (featured) featured.rest = clock + 14; // let others have a turn
      featured = best; held = 0;
      // Desktop's first automatic beat is intentionally silent. Start with the
      // second item; no resource is removed and mobile keeps its first beat.
      mutedFeature = !!featured && skipOpeningFeature;
      if (featured) skipOpeningFeature = false;
      if (featured) {
        tags.splice(tags.indexOf(freeTag), 1); tags.unshift(freeTag);
        tags[0].box = null; tags[0].until = 0;
      }
      if (featured) { fill(tags[0].el, featured, false); tags[0].item = featured; }
    }
    // Let the first name surface just after the initial dissolve, while its remaining motes drift away. A pointer on
    // a dot (or a card in front) quietens the name at once; once it lets go, the name waits a moment (so passing over
    // dots never flickers it), then comes back slowly, wherever its dot has drifted to on its way, or the name of
    // whichever dot has taken its place meanwhile.
    if (hot || front) busy = clock;
    if (!quiet && clock - busy < 0.05) back = true; // put out by the pointer, not by the arrival
    const liveTarget = quiet && featured && !mutedFeature ? 1 : 0;
    live = motionOff() ? liveTarget : live + (liveTarget - live) * ease(3);
    tags.forEach((tag, i) => {
      const it = tag.item;
      const on = i === 0 && quiet && !mutedFeature && it === featured && !!it && it.vis && boxFits(labelBox(it));
      if (on && back && !tag.el.classList.contains('is-on')) { tag.el.classList.add('is-back'); back = false; held = Math.min(held, 0.6); } // and has its turn again
      if (!on || clock - busy > 2) tag.el.classList.remove('is-back');
      tag.el.classList.toggle('is-hush', !on && (!!hot || !!front));
      tag.el.classList.toggle('is-on', on);
      if (!on) {
        if (tag.until <= clock && tag.item !== featured) { tag.item = null; tag.box = null; }
        return; // fading labels retain their last position and measured space
      }
      const box = labelBox(it);
      tag.box = box; tag.until = clock + LABEL_FADE;
      tag.el.style.transform = `translate(${box.x.toFixed(1)}px, ${box.y.toFixed(1)}px) translate(-50%, -100%) scale(${box.scale.toFixed(3)})`;
    });

    // The card: beside a hovered dot, or drawn to the centre when clicked.
    f = motionOff() ? (front ? 1 : 0) : f + ((front ? 1 : 0) - f) * ease(6);
    const target = highlightsAllowed ? front || (f > 0.02 ? shown : hot) : null;
    if (target !== shown) { if (target) fill(card, target, true); shown = target; }
    card.classList.toggle('is-on', !!target);
    card.classList.toggle('is-front', !!front);
    if (target) {
      const e = f * f * (3 - 2 * f);
      const flip = target.sx > (low ? w * 0.6 : w * 0.78);
      const gap = target.rad + 12;
      const bx = target.sx + (flip ? -gap : gap), by = target.sy;
      const x = bx + (cx - bx) * e, scale = 0.92 + 0.2 * e, half = (card.offsetHeight * scale) / 2;
      let y = by + (cy - by) * e;
      if (low) y = Math.max(floor + half, Math.min(y, (raised ? ceil : h - 8) - half)); // the card never goes behind the text
      const px = (flip ? -100 : 0) + (flip ? 50 : -50) * e;
      card.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(${px.toFixed(1)}%, -50%) scale(${scale.toFixed(3)})`;
    }
  };
  const scheduleFrame = () => {
    if (!running || frameRaf) return;
    if (still) last = window.deckNow?.() ?? performance.now();
    const ctx = entryCtx;
    frameRaf = requestAnimationFrame((t) => frame(t, ctx));
  };

  // Slide 1's films come apart: each tile is sampled into a grid of motes in
  // its own colours, placed in the world exactly where the camera sees the
  // tile now, then released (edges first) to fly at us and thin into stars.
  const collage = document.querySelector('[data-collage]');
  const collageSlide = collage && collage.closest('.slide');
  // Two views of the seven-film ring plus the shared poster size. A change
  // of angle or viewport can otherwise retain another canvas for every tile.
  const samplers = new Map(), SAMPLE_LIMIT = 15;
  let motes = [];
  // The ring's centre, in the stage's px.
  const middle = (base) => {
    const boxes = [...collage.querySelectorAll('.vc-tile')].map((t) => t.getBoundingClientRect()).filter((r) => r.width);
    return boxes.length ? {
      x: (Math.min(...boxes.map((r) => r.left)) + Math.max(...boxes.map((r) => r.right))) / 2 - base.left,
      y: (Math.min(...boxes.map((r) => r.top)) + Math.max(...boxes.map((r) => r.bottom))) / 2 - base.top,
    } : { x: cx, y: cy };
  };
  const dissolve = (ctx) => {
    collageSlide.classList.add('vc-dissolve'); // both slides hold still while they cross
    slide.classList.add('sf-arrive');
    const clear = () => { collageSlide.classList.remove('vc-dissolve'); slide.classList.remove('sf-arrive'); };
    const cancel = ctx.transitionLater(clear, 1100);
    ctx.transitionDefer(() => { cancel(); clear(); });
    resize(); aim();
    const base = stage.getBoundingClientRect();
    // The collage's centre, which the picture bursts outward from.
    const mid = middle(base);
    // We fly into the collage: for a moment the field opens from its centre.
    shift = { x: 0, y: 0, age: 9 };
    aim();
    shift = { x: mid.x - cx, y: mid.y - cy, age: -0.6 };
    aim();
    motes = tileMotes(base, !!window.FilamentField);
    // The same sampled artwork pixels become the entrance material of the
    // filament field instead of flying out into the old perspective starfield.
    // The reverse samples the collage again at its current position.
    const fieldBox=root.getBoundingClientRect();
    const { left, top } = base, { left: fx, top: fy } = fieldBox;
    const coloredCount = motes.reduce((n, m) => n + (m.r != null ? 1 : 0), 0);
    const hasGold = coloredCount > 0 && coloredCount < motes.length;
    const stride = hasGold
      ? Math.max(1, Math.ceil((motes.length - coloredCount) / Math.max(400, 1350 - coloredCount)))
      : Math.max(1, Math.ceil(motes.length / 1350));
    root.filamentArtwork=motes.filter((m,i)=>(hasGold&&m.r!=null)||i%stride===0).map((m,i)=>({
      id:i,angle:m.angle,x:m.sx0+left-fx,y:m.sy0+top-fy,
      color:m.inks[0],size:Math.min(5,Math.max(1.1,m.cw*.65)),delay:m.delay,
      ...(m.r != null && m.g != null && m.b != null ? { r: m.r, g: m.g, b: m.b } : {}),
    }));
    root.filamentSuppressMotes=!!window.FilamentField;
    if (root.filamentSuppressMotes) motes = [];
  };
  // A mote leaves the picture in its own colour and arrives in the field as a star of the same hue, lighter and softer
  // like the field's own kinds, so a dark film still comes apart into light rather than into the black.
  const INK_STEPS = 6;
  const GOLD_RGB = [224, 171, 94];
  const GOLD_HEX = '#e0ab5e';
  const parseColorRgb = (color) => {
    if (typeof color !== 'string') return GOLD_RGB;
    const hex = color.trim().match(/^#([0-9a-f]{6})$/i);
    if (hex) {
      const n = parseInt(hex[1], 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    const rgb = color.match(/rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (rgb) return [+rgb[1], +rgb[2], +rgb[3]];
    return GOLD_RGB;
  };
  const inkCache = new Map();
  const unsampled = Array(INK_STEPS + 1).fill(TYPES.model.color);
  const inksOf = (r, g, b) => {
    const key = (r << 16) | (g << 8) | b;
    const saved = inkCache.get(key);
    if (saved) return saved;
    const hi = Math.max(r, g, b) / 255, lo = Math.min(r, g, b) / 255, l = (hi + lo) / 2, c = hi - lo;
    const sat = c ? c / (1 - Math.abs(2 * l - 1)) : 0;
    const L = 0.7, k = c ? ((1 - Math.abs(2 * L - 1)) * Math.min(sat, 0.42)) / c : 0; // the star: same hue, softer, lighter
    const delta = v => (L + (v / 255 - l) * k) * 255 - v;
    const dr = delta(r), dg = delta(g), db = delta(b);
    const inks = [];
    for (let i = 0; i <= INK_STEPS; i++) {
      const t = i / INK_STEPS;
      inks.push(`rgb(${Math.round(r + dr * t)},${Math.round(g + dg * t)},${Math.round(b + db * t)})`);
    }
    inkCache.set(key, inks);
    return inks;
  };
  // Each film, sampled into a grid of motes in its own colours, placed in the world where the camera sees it now. On
  // slide 1's ring (collage.js faces()) each film is a quad in perspective, dimmed and paled with its distance round
  // the ring and partly hidden by the films nearer the front: its motes start exactly as it looks there, and the
  // further round it stood, the deeper they sit, so the back of the ring stays on longest as stars.
  const BG = [13, 10, 7]; // the deck's ground, which the ring's veil dims toward
  const inside = (pts, x, y) => {
    let sign = 0;
    for (let k = 0; k < pts.length; k++) {
      const a = pts[k], b = pts[(k + 1) % pts.length];
      const c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
      if (c && sign && Math.sign(c) !== sign) return false;
      sign = sign || Math.sign(c);
    }
    return true;
  };
  const facesOf = () => (collage.faces ? collage.faces() : [...collage.querySelectorAll('.vc-tile')].map((tile) => {
    const r = tile.getBoundingClientRect();
    return { tile, shade: 1, sat: 1, far: 0, depth: 0, aspect: r.width / r.height, at: (u, v) => [r.left + u * r.width, r.top + v * r.height] };
  }));
  // A card's picture as it shows on the card (its crop to the card's shape), drawn into a grid of cols × rows.
  const cropOf = (pic, w, h, aspect) => {
    const [ox, oy] = getComputedStyle(pic).objectPosition.split(' ').map((n) => parseFloat(n) / 100);
    let sw = w, sh = h, sx = 0, sy = 0;
    if (sw / sh > aspect) { sw = sh * aspect; sx = (w - sw) * ox; } else { sh = sw / aspect; sy = (h - sh) * oy; }
    return [sx, sy, sw, sh];
  };
  const grab = (pic, w, h, aspect, cols, rows) => {
    const key = `${cols}x${rows}`;
    let sctx = samplers.get(key);
    if (sctx === undefined) {
      let sampler;
      if (samplers.size >= SAMPLE_LIMIT) {
        const oldest = samplers.keys().next().value;
        sampler = samplers.get(oldest)?.canvas;
        samplers.delete(oldest);
      }
      sampler ??= document.createElement('canvas');
      sampler.width = cols; sampler.height = rows;
      sctx = sampler.getContext('2d', { willReadFrequently: true });
    } else samplers.delete(key);
    samplers.set(key, sctx);
    if (!sctx) return null;
    sctx.clearRect(0, 0, cols, rows);
    try { sctx.drawImage(pic, ...cropOf(pic, w, h, aspect), 0, 0, cols, rows); return sctx.getImageData(0, 0, cols, rows).data; } catch { return null; }
  };
  const loadFilmSamples = () => import('./film-samples.js').then(module => module.default);
  // The first image read can take tens of milliseconds per poster. Start
  // after the ring lands, taking one still per idle turn. Sample the
  // playing card last because the dissolve will use its live video frame.
  const STILL = 64, stills = new Map();
  let readingStills = false, stillQueue = null;
  let samples = null, checkedSamples = false;
  const sampleKey = (img, aspect, pos) => {
    const name = aspect === 1 && img.currentSrc.match(/\/assets\/cards\/arca\/([^/]+\.avif)$/)?.[1];
    return name && [name, pos, img.naturalWidth, img.naturalHeight].join('|');
  };
  const unpackSample = (table, key) => {
    const encoded = table?.[key];
    if (!encoded) return null;
    const rgb = atob(encoded);
    if (rgb.length !== STILL * STILL * 3) return null;
    const rgba = new Uint8ClampedArray(STILL * STILL * 4);
    for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) {
      rgba[j] = rgb.charCodeAt(i);
      rgba[j + 1] = rgb.charCodeAt(i + 1);
      rgba[j + 2] = rgb.charCodeAt(i + 2);
      rgba[j + 3] = 255;
    }
    return rgba;
  };
  const canReadStills = () => !collage.inert && !(collage.activeLens?.() > 0) && collage.faces && !document.hidden && !motionOff() &&
    collageSlide.hasAttribute('data-settled') && collageSlide.classList.contains('on') && !document.getElementById('overview')?.classList.contains('on');
  const readStills = () => {
    // A late image load can make a skipped tile ready while the next idle
    // callback is pending. Revisit the list without queuing a second job.
    stillQueue = null;
    if (readingStills || !canReadStills()) return;
    const queue = () => {
      readingStills = true;
      if (window.requestIdleCallback) window.requestIdleCallback(next, { timeout: 40 });
      else setTimeout(next, 25);
    };
    const next = () => {
      readingStills = false;
      if (!canReadStills()) return;
      // Copy can settle over a second before the ring. Even a timed-out
      // idle callback must not decode a poster during arrival or a drag.
      if (collage.ringMoving?.()) {
        collage.addEventListener('vc-rest', readStills, { once: true });
        return;
      }
      if (!stillQueue) {
        stillQueue = collage.faces();
        const front = collage.frontFilm?.();
        const live = stillQueue[front] && stillQueue.splice(front, 1)[0];
        if (!checkedSamples && stillQueue.length > 1) {
          // Make the first read on the smallest available poster.
          let least = Infinity, first = 0;
          stillQueue.forEach(({ tile }, i) => {
            const img = tile.querySelector('img');
            const area = img?.naturalWidth * img?.naturalHeight;
            if (area && area < least) { first = i; least = area; }
          });
          if (first) stillQueue.unshift(...stillQueue.splice(first, 1));
        }
        if (live) stillQueue.push(live);
      }
      while (stillQueue.length) {
        const { tile, aspect } = stillQueue.shift(), img = tile.querySelector('img');
        if (!img?.complete || !img.naturalWidth) continue;
        // Warm the same square crop used by the globe and the ring. Avoid
        // capturing a live video in the background. It changes every frame.
        if (collage.tileColorSampler) {
          if (!tile.classList.contains('is-live')) collage.tileColorSampler.getSample(tile);
          if (stillQueue.length) queue();
          return;
        }
        const pos = getComputedStyle(img).objectPosition;
        const src = img.currentSrc + pos + aspect;
        if (stills.get(tile)?.src === src) continue;
        const key = sampleKey(img, aspect, pos);
        const start = key && !checkedSamples ? performance.now() : 0;
        const data = (key && unpackSample(samples, key))
          || grab(img, img.naturalWidth, img.naturalHeight, aspect, STILL, STILL);
        if (data) stills.set(tile, { src, data });
        // Only fetch the optional table after a costly read. Browsers
        // downsample AVIF differently. Require the exact same colours on
        // a real card before using it. Live video always keeps its own path.
        if (key && data && !checkedSamples && performance.now() - start > 8 && stillQueue.length
            && !navigator.connection?.saveData && !['2g', 'slow-2g'].includes(navigator.connection?.effectiveType)) {
          checkedSamples = true;
          readingStills = true;
          // A slow optional request must not lock every later visit out of
          // native warming. A late match can still serve the remaining cards.
          let waiting = true;
          const resume = () => {
            if (!waiting) return;
            waiting = false;
            clearTimeout(timeout);
            readingStills = false;
            if (canReadStills()) queue();
          };
          const timeout = setTimeout(resume, 1200);
          loadFilmSamples().then(table => {
            const check = unpackSample(table, key);
            if (check?.every((value, i) => value === data[i])) samples = table;
          }).catch(() => {}).finally(resume);
          return;
        }
        if (stillQueue.length) queue();
        return;
      }
    };
    queue();
  };
  // The cached still, averaged down to cols × rows.
  const fromStill = (d, cols, rows) => {
    const out = new Uint8ClampedArray(cols * rows * 4);
    for (let j = 0; j < rows; j++) {
      const y0 = Math.floor((j * STILL) / rows), y1 = Math.max(y0 + 1, Math.floor(((j + 1) * STILL) / rows));
      for (let i = 0; i < cols; i++) {
        const x0 = Math.floor((i * STILL) / cols), x1 = Math.max(x0 + 1, Math.floor(((i + 1) * STILL) / cols));
        let r = 0, g = 0, b = 0, n = 0;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const k = (y * STILL + x) * 4; r += d[k]; g += d[k + 1]; b += d[k + 2]; n++; }
        const o = (j * cols + i) * 4;
        out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
      }
    }
    return out;
  };
  const bounds = (q) => [Math.min(...q.map((p) => p[0])), Math.min(...q.map((p) => p[1])), Math.max(...q.map((p) => p[0])), Math.max(...q.map((p) => p[1]))];
  const tileMotes = (base, artworkOnly = false) => {
    const { left: baseX, top: baseY } = base;
    const currentLens = collage.activeLens ? collage.activeLens() : (collage.inert ? 1 : 0);
    if (currentLens > 0) {
      const globe = collage.globeParticles?.();
      if (!globe || !globe.length) return [];
      const inks = [inksOf(151, 110, 67), inksOf(206, 155, 87), inksOf(248, 214, 159)];
      return globe.map(({ x, y, size, depth, angle, r, g, b }, i) => {
        const hasRgb = r != null && g != null && b != null && Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b);
        const rr = hasRgb ? Math.max(0, Math.min(255, Math.round(r))) : null;
        const gg = hasRgb ? Math.max(0, Math.min(255, Math.round(g))) : null;
        const bb = hasRgb ? Math.max(0, Math.min(255, Math.round(b))) : null;
        return {
          sx0: x - baseX, sy0: y - baseY, cw: size, ch: size,
          x: 0, y: 0, z: 2, age: 0, angle,
          ...(hasRgb ? { r: rr, g: gg, b: bb } : {}),
          inks: hasRgb ? inksOf(rr | 7, gg | 7, bb | 7) : inks[i % 3],
          delay: hasRgb
            ? 0.03 + (1 - depth) * 0.16 + (i % 9) * 0.014
            : 0.06 + (1 - depth) * 0.31 + (i % 11) * 0.016,
        };
      });
    }
    // Keep insertion order within each colour and the original lexical
    // draw order. Only the distinct inks need sorting, not every particle.
    const bins = new Map();
    const group = (key, r, g, b) => {
      let bin = bins.get(key);
      if (!bin) {
        const inks = key === -1 ? unsampled : artworkOnly ? [`rgb(${r},${g},${b})`] : inksOf(r, g, b);
        bin = { inks, motes: [] };
        bins.set(key, bin);
      }
      return bin;
    };
    const faces = facesOf().map((f) => { const quad = [f.at(0, 0), f.at(1, 0), f.at(1, 1), f.at(0, 1)]; return { ...f, quad, box: bounds(quad) }; });
    for (const f of faces) {
      const { tile, quad } = f, v = tile.querySelector('video'), img = tile.querySelector('img');
      const across = (Math.hypot(quad[1][0] - quad[0][0], quad[1][1] - quad[0][1]) + Math.hypot(quad[2][0] - quad[3][0], quad[2][1] - quad[3][1])) / 2;
      const down = (Math.hypot(quad[3][0] - quad[0][0], quad[3][1] - quad[0][1]) + Math.hypot(quad[2][0] - quad[1][0], quad[2][1] - quad[1][1])) / 2;
      if (!(across > 1) || !(down > 1)) continue;
      const cols = Math.max(4, Math.round(across / 8)), rows = Math.max(4, Math.round(down / 8));
      // The nearer cards that overlap this one at all, each tested by its bounds before its outline.
      const nearer = faces.filter((g) => g.depth > f.depth && g.box[0] < f.box[2] && g.box[2] > f.box[0] && g.box[1] < f.box[3] && g.box[3] > f.box[1]);
      const hidden = (x, y) => {
        for (const g of nearer) {
          if (x >= g.box[0] && x <= g.box[2] && y >= g.box[1] && y <= g.box[3] && inside(g.quad, x, y)) return true;
        }
        return false;
      };
      const sampler = collage.tileColorSampler;
      const sharedSample = sampler ? sampler.getSample(tile) : null;
      let px = null;
      if (!sharedSample) {
        // Fallback only if shared sampler has no decoded frame/still yet.
        const live = tile.classList.contains('is-live') && v && v.readyState >= 2 && v.videoWidth;
        if (live) px = grab(v, v.videoWidth, v.videoHeight, f.aspect, cols, rows);
        else if (img?.complete && img.naturalWidth) {
          const still = stills.get(tile), pos = getComputedStyle(img).objectPosition;
          // A turn can start after calibration but before the last idle callback.
          const data = still?.src === img.currentSrc + pos + f.aspect ? still.data
            : samples && unpackSample(samples, sampleKey(img, f.aspect, pos));
          px = data ? fromStill(data, cols, rows) : grab(img, img.naturalWidth, img.naturalHeight, f.aspect, cols, rows);
        }
      }
      // The film as the ring shows it: paled toward its own grey, then dimmed toward the ground (and faded where it
      // passes under the words).
      const channel = (c, grey, shade, bg) => Math.max(0, Math.min(255, Math.round((grey + (c - grey) * f.sat) * shade + bg * (1 - shade))));
      const center = [0, 0], edge = [0, 0];
      for (let j = 0; j < rows; j++) {
        const v = (j + 0.5) / rows;
        let prior = -2, xb, yb;
        for (let i = 0; i < cols; i++) {
          const k = (j * cols + i) * 4, u = (i + 0.5) / cols;
          const point = f.at(u, v, center), x = point[0], y = point[1];
          if (nearer.length && hidden(x, y)) continue;
          // The last right edge is also the next left edge, except where
          // a nearer card interrupted the row. Read returned pairs so a
          // face without scratch support still works.
          if (prior + 1 !== i) {
            const left = f.at(i / cols, v, edge);
            xb = left[0]; yb = left[1];
          }
          const right = f.at((i + 1) / cols, v, edge);
          const sx0 = x - baseX, sy0 = y - baseY, cw = Math.hypot(right[0] - xb, right[1] - yb) + 0.6;
          xb = right[0]; yb = right[1]; prior = i;
          const depth = rnd();
          const shade = f.shade * (f.through ? f.through(x, y) : 1);
          const raw = sharedSample
            ? sampler.sampleColor(sharedSample, u, v, GOLD_RGB[0], GOLD_RGB[1], GOLD_RGB[2])
            : px ? [px[k], px[k + 1], px[k + 2]] : null;
          let bin, rgb = null;
          if (raw) {
            const grey = 0.3 * raw[0] + 0.59 * raw[1] + 0.11 * raw[2];
            rgb = [channel(raw[0], grey, shade, BG[0]), channel(raw[1], grey, shade, BG[1]), channel(raw[2], grey, shade, BG[2])];
            const r = rgb[0] | 7, g = rgb[1] | 7, b = rgb[2] | 7;
            bin = group((r << 16) | (g << 8) | b, r, g, b);
          } else bin = group(-1);
          const channels = rgb ? { r: rgb[0], g: rgb[1], b: rgb[2] } : null;
          const { motes, inks } = bin;
          const delay = 0.05 + Math.hypot(i / cols - 0.5, j / rows - 0.5) * 0.5 + rnd() * 0.3;
          // The forward workflow consumes just the original colour and
          // width. Keep both random draws and the exact colour sort order
          // so its sampled particles and the later reverse stay in sync.
          if (artworkOnly) {
            motes.push({ sx0, sy0, cw, inks, delay, ...channels });
            continue;
          }
          const top = f.at(u, j / rows, center), bottom = f.at(u, (j + 1) / rows, edge);
          const ch = Math.hypot(bottom[0] - top[0], bottom[1] - top[1]);
          const z = (1.2 + Math.pow(depth, 2) * 3) * (1 + 0.9 * f.far);
          const xr = ((sx0 - cx) / F) * z, yr = ((sy0 - cy) / F) * z;
          motes.push({
            x: xr * cosR + yr * sinR, y: -xr * sinR + yr * cosR, z, sx0, sy0, cw, ch: ch + 0.6, age: 0,
            inks, delay, rgb, ...channels,
          });
        }
      }
    }
    const sorted = [...bins.values()].sort((a, b) => a.inks[0] < b.inks[0] ? -1 : a.inks[0] > b.inks[0] ? 1 : 0);
    const motes = [];
    for (const bin of sorted) for (const mote of bin.motes) motes.push(mote);
    return motes;
  };

  // A step back to slide 1: the field gathers back into the collage's tiles. The 1→2 flight is played backwards: the
  // field rushes away from us, its vanishing point drifting back to the collage, and each tile's motes return along
  // their own paths into its grid; then the collage fades in over them and the field goes.
  let rewind = null;
  const smooth = (k) => k * k * (3 - 2 * k);
  // How far the arrival's flight had carried a mote t seconds in (its speed 1 + the arrival's glide of 3.5, easing off).
  const flown = (t) => 0.36 * (t + (3.5 / 2.2) * (1 - Math.exp(-2.2 * t)));
  const rewindSpeed = () => {
    const r = rewind, back = -(1 + 3.5 * Math.exp(-2.2 * Math.max(0, r.A - r.t)));
    return r.v0 + (back - r.v0) * smooth(clamp(r.t / 0.35)); // from the drift it had, without a jolt
  };
  const regather = (ctx) => {
    const grid = root.snapshot?.().named || [];
    const targetLens = collage.activeLens ? collage.activeLens() : (collage.inert ? 1 : 0);
    const isGlobe = targetLens > 0;
    entryCtx = ctx;
    if (frameRaf) cancelAnimationFrame(frameRaf);
    frameRaf = 0; running = true; last = window.deckNow?.() ?? performance.now();
    collageSlide.classList.add('vc-dissolve'); // hold Slide 1 still while returning motes converge
    ctx.present(collageSlide, 'dt-return dt-await');
    ctx.present(slide, 'dt-rewind');
    resize(true);
    const k0 = shift.k ?? (shift.age < 0 ? 1 : (1 + shift.age * 1.8 + (shift.age * 1.8) ** 2 / 2) * Math.exp(-shift.age * 1.8));
    const base = stage.getBoundingClientRect(), mid = middle(base);
    shift = { x: 0, y: 0, k: 0 };
    aim();
    // Each mote is placed where the camera will see its tile once the vanishing point is back at the collage.
    shift = { x: mid.x - cx, y: mid.y - cy, k: 1 };
    aim();
    const globe = isGlobe ? collage.getGlobe?.() : null;
    const emerging = isGlobe && !!globe?.beginEmerge?.(targetLens);
    const liveBundle = emerging ? globe.emergenceTargets?.(targetLens) : null;
    const useLive = !!liveBundle && liveBundle.items.length > 0 && !!globe.projectTargets?.(liveBundle);
    if (useLive) {
      const inks = [inksOf(151, 110, 67), inksOf(206, 155, 87), inksOf(248, 214, 159)];
      const earthRect = collageSlide.querySelector('.earth')?.getBoundingClientRect();
      const gcx = earthRect && earthRect.width ? earthRect.left + earthRect.width / 2 : base.left + mid.x;
      const gcy = earthRect && earthRect.height ? earthRect.top + earthRect.height / 2 : base.top + mid.y;
      motes = liveBundle.items.map((_, k) => {
        const tx = liveBundle.tx[k], ty = liveBundle.ty[k];
        const angle = Math.atan2(ty - gcy, tx - gcx);
        const p = grid.length
          ? grid[((Math.round((1 + angle / (2 * Math.PI)) * grid.length) % grid.length) + grid.length) % grid.length]
          : null;
        const bend = Math.sin(k * 7.31) * 34;
        const depth = liveBundle.tDepth[k] || 0;
        return {
          targetIdx: k,
          sx0: tx - base.left, sy0: ty - base.top, cw: liveBundle.tSize[k], ch: liveBundle.tSize[k],
          x: 0, y: 0, z: 2, z0: 2, age: 0, angle,
          grid: p ? { x: p.x - base.left, y: p.y - base.top } : null,
          inks: inks[k % 3],
          zArc: 0.25 + 0.75 * depth,
          bend,
          lift: 24 + bend * 0.45,
          delay: 0.04 + (1 - depth) * 0.24 + (k % 11) * 0.012,
        };
      });
    } else {
      motes = tileMotes(base);
      // Project each source once, even when many motes return to its slot.
      const targets = grid.map(p => p && ({ x: p.x - base.left, y: p.y - base.top,
        rgb: parseColorRgb(p.color), color: p.color || GOLD_HEX }));
      motes.forEach((m, i) => {
        m.z0 = m.z;
        const p = grid.length
          ? targets[((m.angle == null ? i : Math.round((1 + m.angle / (2 * Math.PI)) * grid.length)) % grid.length + grid.length) % grid.length]
          : null;
        if (p) {
          m.grid = p;
          m.srcRgb = p.rgb;
          m.srcHex = p.color;
        }
        if (!isGlobe) {
          const bend = Math.sin(i * 7.31) * 26;
          m.bend = bend;
          m.lift = 18 + bend * 0.4;
        }
      });
    }
    let A = -Infinity, first = Infinity;
    for (const m of motes) {
      m.onset = flown(m.delay);
      A = Math.max(A, m.delay + 0.9);
      first = Math.min(first, m.delay);
    }
    if (!motes.length) { A = 0.9; first = 0; }
    const landed = Math.max(0.4, A - first);
    shift.k = k0; // where the vanishing point is now (home, unless it is still drifting there)
    aim();
    rewind = {
      ctx, t: 0, k0, A, landed,
      targetLens,
      globe: isGlobe ? globe : null,
      liveBundle: useLive ? liveBundle : null,
      useLive,
      base,
      v0: speed + boost + glide,
      kept: [...named, ...dust].map((o) => [o, o.x, o.y, o.z]),
      shown: false,
      slideFaded: false,
    };
    pointer = null; front = null; boost = 0; glide = 0; since = 9;
    scheduleFrame();
  };
  const stepRewind = () => {
    const r = rewind;
    if (!r) return;
    if (r.useLive) {
      // Let the live rotating planet visibly coalesce inside the converging gold dots.
      if (!r.shown && r.t >= 0.06) {
        r.shown = true;
        r.ctx.present(collageSlide, '', 'dt-await');
      }
      if (!r.slideFaded && r.t >= r.landed * 0.88) {
        r.slideFaded = true;
        r.ctx.present(slide, 'dt-rewound', 'dt-rewind');
      }
      if (r.t >= r.landed + 0.55) endRewind();
      return;
    }
    if (!r.shown && r.t >= r.landed * 0.92) { // right as true-color dots pack into the 7 cards: cross-resolve with zero ghost fade
      r.shown = true;
      r.slideFaded = true;
      r.ctx.present(collageSlide, '', 'dt-await');
      r.ctx.present(slide, 'dt-rewound', 'dt-rewind');
    }
    if (r.t >= r.landed + 0.65) endRewind();
  };
  const endRewind = () => {
    if (!rewind) return;
    const r = rewind;
    rewind = null;
    // Remove .vc-dissolve BEFORE endEmerge() so globe.active() stays true and spin glides uninterrupted.
    collageSlide.classList.remove('vc-dissolve');
    try { r.globe?.endEmerge?.(); } // the globe's own failure must not leave slide 1 held below
    catch (error) { window.deckReportSceneFault?.('scatter', 'emerge', error, r.ctx); }
    r.ctx.present(collageSlide, '', 'dt-return dt-await');
    r.ctx.present(slide, 'dt-rewound', 'dt-rewind');
    for (const [o, x, y, z] of r.kept) { o.x = x; o.y = y; o.z = z; }
    motes = [];
    shift = { x: 0, y: 0, age: 9 };
    stop();
    if (window.FilamentField) parkDust();
    reverseFinish?.(r.ctx, 'completed');
  };

  // Coming back from slide 3, the field holds still while the tools fly back to their dots, then drifts on.
  root.hold = (s) => { speed = 0; holdFor = s; };

  // Where the field's dots and some of its dust are on screen right now, for
  // the next slide to pick up (slide 3 in F flies them into its chart).
  root.snapshot = () => {
    const b = stage.getBoundingClientRect();
    const on = (x, y) => x > 0 && x < w && y > 0 && y < h;
    const dots = named.filter((n) => n.vis && n.a > 0.3 && on(n.sx, n.sy))
      .map((n) => ({ x: n.sx + b.left, y: n.sy + b.top, p: n.p, r: n.rad, color: TYPES[n.type].color }));
    const specks = [];
    for (let i = 0; i < 260; i++) {
      const o = dust[Math.floor(rnd() * dust.length)];
      const q = place(o);
      if (q.a > 0.2 && on(q.x, q.y)) specks.push({ x: q.x + b.left, y: q.y + b.top, color: TYPES[o.type].color });
    }
    return { named: dots, dust: specks };
  };

  const start = (arriving, ctx = window.deckNav, measured = false) => {
    if (running || !slide.classList.contains('on') || document.getElementById('overview')?.classList.contains('on')) return;
    entryCtx = ctx;
    // A direct jump to the workflow uses its own snapshot and geometry.
    // The reverse to the gallery measures the dust canvas in regather().
    if (!measured && !(ctx?.direct && window.FilamentField)) resize();
    running = true; last = window.deckNow?.() ?? performance.now();
    if (fontHandler) document.fonts?.removeEventListener?.('loadingdone', fontHandler);
    fontHandler = () => { if (ctx?.isCurrent?.() && ctx === entryCtx) { labelSizes.clear(); scheduleFrame(); } };
    document.fonts?.addEventListener?.('loadingdone', fontHandler);
    if (arriving && !motionOff() && !ctx?.direct) { glide = 3.5; boost = 0; since = 0; settled = 0; } // arriving, we fly in past slide 1's collage
    else { glide = 0; boost = 0; since = 9; settled = 1; shift = { x: 0, y: 0, age: 9 }; motes = []; aim(); }
    if (motionOff() || ctx?.rest || ctx?.direct) { workflowOwnedEntry = false; frame(performance.now(), ctx); entryFinish?.(ctx, 'completed'); }
    else scheduleFrame();
  };
  const stop = () => { workflowOwnedEntry = false; if (rewind) { endRewind(); return; } running = false; pointer = null; if (frameRaf) cancelAnimationFrame(frameRaf); frameRaf = 0; if (fontHandler) document.fonts?.removeEventListener?.('loadingdone', fontHandler); fontHandler = null; };
  let entryFinish = null, reverseFinish = null, workflowOwnedEntry = false;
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
  const sceneEnter = (ctx) => {
    const promise = completion(ctx, (fn) => { entryFinish = fn; }, () => stop());
    if (running) stop();
    clearHighlights(); busy = clock - 1;
    skipOpeningFeature = !window.FilamentField && stage.clientWidth > 760 && !motionOff(); mutedFeature = false;
    tags.forEach((tag) => { tag.el.style.transitionDuration = ''; });
    card.style.transitionDuration = '';
    const fromFilms = ctx.from === 0 && !motionOff() && !ctx.rest && !ctx.direct;
    if (fromFilms) dissolve(ctx);
    const kind = ctx.from === 0 && !ctx.direct && !ctx.rest ? 'enter-collage'
      : ctx.from === 2 && !ctx.direct && !ctx.rest ? 'enter-gap' : 'rest';
    const useWorkflowClock = kind === 'enter-collage' && Boolean(window.FilamentField?.ownsForwardEntry) && !motionOff();
    workflowOwnedEntry = useWorkflowClock;
    const onComplete = useWorkflowClock ? (result) => {
      if (ctx.isCurrent?.()) entryFinish?.(ctx, result);
    } : null;
    start(!ctx.rest, ctx, fromFilms);
    window.FilamentField?.enter(kind, ctx, onComplete);
    return promise;
  };
  const sceneExit = (ctx) => {
    if (ctx.to === 0) root.filamentSuppressMotes = false; // give the sampled pixels back to the gallery
    window.FilamentField?.exit(ctx);
    clearHighlights(); // dismiss immediately, before the reverse picture handoff
    if (ctx.to === 0 && ctx.back && !motionOff()) {
      const promise = completion(ctx, (fn) => { reverseFinish = fn; }, () => endRewind());
      regather(ctx);
      return promise;
    }
    // The chart measures its flight endpoints before the network runs. Keep the
    // field presented during that layout so its outgoing fade starts on time.
    if (ctx.to === 2 && !ctx.direct && !ctx.rest && !motionOff()) ctx.present(slide, 'dt-leaving');
    stop();
  };
  const sceneRestore = (ctx) => {
    if (rewind) endRewind();
    window.FilamentField?.restore(ctx);
    // A return that failed part way must not leave slide 1 held for the field.
    collageSlide?.classList.remove('vc-dissolve');
    if (ctx.to !== 1) { stop(); return true; }
    if (motes.length || slide.classList.contains('sf-arrive')) {
      motes = []; glide = 0; boost = 0; since = 9; settled = 1;
      shift = { x: 0, y: 0, age: 9 };
    }
    slide.classList.remove('sf-arrive');
    aim();
    return true;
  };
  window.deckRegisterScene?.([1], { enter: sceneEnter, exit: sceneExit, restore: sceneRestore, resize: sceneResize });
  if (collageSlide) {
    const watchStills = new MutationObserver(readStills);
    watchStills.observe(collageSlide, { attributes: true, attributeFilter: ['data-settled'] });
    watchStills.observe(collage, { attributes: true, attributeFilter: ['inert'] });
    collage.addEventListener('load', readStills, true);
    document.addEventListener('visibilitychange', readStills);
    window.addEventListener('deck-motion', readStills);
    window.addEventListener('deck-overview', readStills);
  }
  const syncMotion = () => {
    if (slide.classList.contains('on')) window.FilamentField?.restore({ to:1, rest:true, direct:true });
    if (motionOff() && slide.classList.contains('on')) { skipOpeningFeature = mutedFeature = false; stop(); start(false); }
    else if (document.getElementById('overview')?.classList.contains('on')) stop();
    else if (slide.classList.contains('on')) { running = false; start(false); }
  };
  window.addEventListener('deck-overview', syncMotion);
  window.addEventListener('deck-motion', syncMotion);

  // Mouse and pen inspect; on touch a tap is the hover. The field is the slide's
  // backdrop, so it listens on the slide itself.
  const locate = (e) => {
    const r = stage.getBoundingClientRect();
    pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  slide.addEventListener('pointermove', (e) => {
    if (window.FilamentField?.ready()) return;
    if (e.pointerType === 'touch' || !slide.classList.contains('on') || rewind) return;
    locate(e); if (motionOff()) scheduleFrame();
  });
  slide.addEventListener('pointerdown', (e) => { if (window.FilamentField?.ready()) return; touched = e.pointerType === 'touch'; if (touched) { locate(e); if (motionOff()) scheduleFrame(); } });
  slide.addEventListener('pointerleave', () => { pointer = null; if (motionOff()) scheduleFrame(); });
  // Scroll to fly: down goes forward, up goes back, with momentum. If the
  // slide itself has to scroll (a short window), scrolling stays scrolling.
  slide.addEventListener('wheel', (e) => {
    if (window.FilamentField?.ready()) return; // Let the main deck's wheel navigation work.
    if (slide.scrollHeight > slide.clientHeight + 1) return;
    e.preventDefault();
    const lines = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? h : 1;
    boost = clamp(boost + e.deltaY * lines * 0.006, -8, 12);
  }, { passive: false });
  legend.addEventListener('pointerover', (e) => { keyHover = e.target.closest('.sf-key')?.dataset.type || null; if (motionOff()) scheduleFrame(); });
  legend.addEventListener('pointerleave', () => { keyHover = null; if (motionOff()) scheduleFrame(); });

  // Clicks on a dot, a key or an open card stay here; anywhere else the deck
  // turns the slide as usual.
  slide.addEventListener('click', (e) => {
    if (window.FilamentField?.ready()) return; // Hidden starfield cannot capture a deck click.
    const key = e.target.closest('.sf-key');
    if (key) {
      e.stopPropagation();
      keyLock = keyLock === key.dataset.type ? null : key.dataset.type;
      keys.forEach((k) => k.classList.toggle('is-on', k.dataset.type === keyLock));
      if (motionOff()) scheduleFrame();
      return;
    }
    let pick = hot;
    if (!pick && touched && pointer) { // a tap lands before the next frame has looked
      let best = 28 * 28;
      for (const n of named) {
        if (!n.vis || (below() ? n.sy < floor + 6 || (raised && n.sy > ceil) : n.sx < w * 0.5)) continue;
        const dd = (n.sx - pointer.x) ** 2 + (n.sy - pointer.y) ** 2;
        if (dd < best) { best = dd; pick = n; }
      }
    }
    if (!pick && !front) return;
    e.stopPropagation();
    front = pick && pick !== front ? pick : null;
    if (motionOff()) scheduleFrame();
  });
  const clearFront = () => { front = null; if (motionOff()) scheduleFrame(); };
  window.deckOverlay?.register({
    isOpen: () => !!front,
    contains: (target) => slide.querySelector('.sf-card')?.contains(target) || false,
    close: clearFront,
  });

  parkDust();
  fontHandler = null;
  if (slide.classList.contains('on')) start(!window.deckNav?.rest, window.deckNav);
})();

// The new filament scene shares the original collage handoff and gap.js snapshot.

// Mycelial slide 2 — ten authored creative journeys, not a measured funnel.
// Existing capabilities are sourced in docs/slide-2-resources.md; experiences,
// elapsed times and miniature diagrams are explicitly illustrative.
(() => {
  'use strict';
  const root=document.querySelector('[data-scatter-field]');
  if(!root)return;
  const slide=root.closest('.slide'), oldCanvas=root.querySelector('.sf-dust');
  // The workflow and the older grid use the same film sampling and reverse flight.
  if (slide.querySelector('.workflow') && window.installDeckWorkflow) {
    window.FilamentField = window.installDeckWorkflow(root);
    return;
  }
  const originalSnapshot=root.snapshot?.bind(root);
  const canvas=document.createElement('canvas');
  canvas.className='ff-canvas';canvas.setAttribute('aria-hidden','true');
  const g=canvas.getContext('2d');if(!g)return;
  const hits=document.createElement('div');hits.className='ff-hits';
  const note=document.createElement('div');note.className='ff-note';
  note.setAttribute('role','status');note.setAttribute('aria-live','off');
  note.innerHTML='<div class="ff-note-kind"><span class="ff-kind"></span><span class="ff-time"></span></div><div class="ff-note-body"><div><b class="ff-note-name"></b><span class="ff-note-detail"></span></div><div class="ff-mini" aria-hidden="true"></div></div>';
  root.append(canvas,hits,note);
  root.setAttribute('aria-label','Ten illustrative creative journeys through six checkpoints. Hover, tap or focus any checkpoint to inspect it.');
  const stages=['Requirement','Discover','Set up','Optimise','Create','Output'];
  // Each row has an explicit terminal checkpoint; later checkpoints are
  // inspectable counterfactuals, never presented as work actually performed.
  // [short title, capability, source URL, possible output, steps (title, detail, time)]
  const journeys=[
    ['Direct choreography','MiniMax H3 pose control','https://github.com/sepiablue-ai/minimax_h3_workflows/blob/main/phase2_ref2va_pose_control_448x800_api.json','A character performing the reference choreography.',[
      ['“I want my character to dance like this.”','A character image and a reference video of the movement.',''],
      ['MiniMax H3 pose control','Finds a reference-to-video pose workflow buried in a shared repository.','1h'],
      ['Missing custom nodes','The graph will not load with their installed nodes and model weights. They stop here.','1h 10m']]],
    ['Restore old footage','FlashVSR','https://github.com/OpenImagingLab/FlashVSR','Sharper, temporally consistent footage, ready to edit.',[
      ['“I want to restore this old footage.”','The only copy is soft, noisy and low resolution.',''],
      ['FlashVSR','Finds an open video super-resolution model after comparing alternatives.','25m'],
      ['The workflow runs','Downloads weights and finds settings that fit the available GPU.','20m'],
      ['Find the balance','Tests for flicker and excessive sharpening on a short excerpt.','30m'],
      ['Render the footage','Processes the clip using the chosen settings.','20m'],
      ['Restored footage','A cleaner clip, ready for the film.','1h 35m total']]],
    ['Make a seamless loop','H3 overlapping-frame workflow','https://discord.com/channels/1076117621407223829/1533677158067736777/1560959324900298893','An eight-second loop without a visible join.',[
      ['“I want this scene to loop forever.”','The beginning and end must meet naturally.',''],
      ['An H3 looping recipe','Finds a community technique using guide video and overlapping frames.','20m'],
      ['Load the graph','Works out the input timing and guide sequence.','15m'],
      ['The join still jumps','Tries different overlaps and guide strengths, but cannot remove the seam.','35m']]],
    ['Relight a subject','VACE relighting recipe','https://discord.com/channels/1076117621407223829/1342763350815277067/1486447326934466612','A subject whose edges and lighting belong in the new scene.',[
      ['“I want her to belong in this scene.”','Move a subject into a new environment with coherent light and edges.',''],
      ['The technique exists','Finds a VACE recipe that separates foreground, edges and background.','25m'],
      ['Prepare the masks','Builds the graph and prepares the conditioning inputs.','20m'],
      ['Edges still look wrong','After repeated tuning, the subject still looks pasted onto the scene.','35m']]],
    ['Create game sprites','FLUX.2 Klein sprite-sheet LoRA','https://huggingface.co/fal/flux-2-klein-4b-spritesheet-lora','Four consistent object views for a game asset.',[
      ['“I want four views of this game object.”','Generate a consistent sprite sheet from an existing design.',''],
      ['Sprite-sheet LoRA','Finds a specialised adapter that makes a 2×2 set of views.','15m'],
      ['Connect the adapter','Loads the matching base model and LoRA.','15m'],
      ['Make the views consistent','Adjusts the reference and prompt until the views align.','15m'],
      ['Render and clean','Generates the views and prepares the sheet.','7m'],
      ['Four usable sprites','The object is ready to take into the game pipeline.','52m total']]],
    ['Train a personal style','Flimmer / Klippbok','https://github.com/alvdansen/flimmer-trainer','A reusable video LoRA trained on the artist’s own work.',[
      ['“I want a model that understands my style.”','Train on a collection of the artist’s own clips.',''],
      ['Flimmer and Klippbok','Finds dedicated dataset-preparation and video LoRA training tools.','40m'],
      ['Training never starts','Captioning, validation and configuration become a project of their own.','3h']]],
    ['Replace a character','Qwen Image Edit + Wan Animate','https://discord.com/channels/1076117621407223829/1342763350815277067/1476542672851439668','A replacement character in the original action and framing.',[
      ['“I want a different character in this shot.”','Keep the original camera, action and composition.',''],
      ['Qwen + Wan Animate','Finds a shared approach using an edited reference and animation.','20m'],
      ['Prepare the reference','Builds the graph and supplies the replacement character.','20m'],
      ['Tune the mask','Tests reference strength and temporal conditioning.','30m'],
      ['Identity drifts','The character changes between frames; the shot is unusable.','40m']]],
    ['Match a film’s colours','ComfyUI VideoColorGrading','https://github.com/kijai/ComfyUI-VideoColorGrading','A sequence with a consistent colour palette.',[
      ['“I want all these shots to feel alike.”','The clips have mismatched colour and exposure.',''],
      ['Reference-driven LUTs','Finds a tool for deriving a colour LUT from a reference.','10m'],
      ['Choose the reference','Loads the graph and selects a representative frame.','10m'],
      ['Balance the grade','Adjusts the strength to preserve details across shots.','15m'],
      ['Apply the look','Grades all the selected clips.','9m'],
      ['A coherent sequence','The clips now share the intended colour treatment.','44m total']]],
    ['Remove image stripes','MOSS Destripe SFT','https://huggingface.co/nynxz/MOSS-Image/blob/main/loras/moss_sft_destripe_top64_bf16.safetensors','An image with stripe artefacts removed.',[
      ['“I want to remove these stripes.”','The image is otherwise right, but repetitive artefacts spoil it.',''],
      ['Search ends without an answer','A specialist destriping adapter exists, but the creator never finds a compatible approach.','1h']]],
    ['Direct a dolly-out','LTX-2 dolly-out LoRA','https://huggingface.co/Lightricks/LTX-2-19b-LoRA-Camera-Control-Dolly-Out','A deliberate cinematic pull-back.',[
      ['“I want the camera to pull back.”','A precise reveal, not arbitrary zooming or wobble.',''],
      ['LTX-2 camera-control LoRA','Finds an adapter specialised for the dolly-out move.','12m'],
      ['Load the LoRA','Connects the adapter to the compatible model.','12m'],
      ['Direct the movement','Tunes strength and prompt to get a natural pull-back.','15m'],
      ['Generate the shot','Renders the movement using the chosen settings.','10m'],
      ['A controlled dolly-out','The shot reveals the setting as intended.','49m total']]]
  ];
  const N=journeys.length,S=stages.length;
  const gold='#e0ab5e',ink='#f5d8a3',rust='#c28a72',green='#b4c8a0';
  const end=r=>journeys[r][4].length-1;
  const blocked=r=>end(r)<S-1;
  const tone=(r,s)=>s===end(r)&&blocked(r)?rust:s===S-1&&!blocked(r)?green:gold;
  const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
  const ease=t=>t*t*(3-2*t);
  const hash=n=>{let z=(n+0x6D2B79F5)|0;z=Math.imul(z^(z>>>15),z|1);z^=z+Math.imul(z^(z>>>7),z|61);return ((z^(z>>>14))>>>0)/4294967296;};
  const alpha=(c,a)=>'rgba('+[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)).join(',')+','+clamp(a).toFixed(3)+')';
  const now=()=>window.deckNow?.()??performance.now();
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const still=()=>reduced.matches||window.deckStill?.();
  const overview=()=>document.getElementById('overview')?.classList.contains('on');
  const owned=()=>slide.classList.contains('on')&&!overview();
  const rect=()=>root.getBoundingClientRect();
  let w=0,h=0,dpr=1,geom=[],flow={},mode='inactive',visit=null,raf=0,start=0,last=0;
  let row=0,step=0,phase='hold',age=0,seen=Array(N).fill(-1),inspection=null,pinned=false,artwork=[],sources=[];
  let shown=null,noteAnchor=null,concluded=false,conclusionAge=0;
  const conclusion=slide.querySelector('.ff-conclusion');
  function revealConclusion(on){concluded=on;conclusion?.classList.toggle('is-revealed',on);conclusion?.setAttribute('aria-hidden',String(!on));}
  const node=(r,s)=>geom[r][s];
  const valid=(r,s)=>Number.isInteger(r)&&Number.isInteger(s)&&r>=0&&r<N&&s>=0&&s<S;
  const describe=(r,s)=>{
    const j=journeys[r];
    if(s<=end(r))return j[4][s];
    return [s===S-1?'Output never realised':stages[s]+' not reached',s===S-1?'Possible output: '+j[3]:s===1?j[1]+' exists, but was not found.':'The journey stopped at '+stages[end(r)].toLowerCase()+'.',''];
  };
  function layout(){
    const b=rect();if(b.width<1||b.height<1)return false;
    w=b.width;h=b.height;dpr=Math.min(2,devicePixelRatio||1);
    const bw=Math.round(w*dpr),bh=Math.round(h*dpr);
    if(mode!=='inactive'){
      if(canvas.width!==bw)canvas.width=bw;if(canvas.height!==bh)canvas.height=bh;
    }
    const heading=slide.querySelector('.split h1')?.getBoundingClientRect();
    const footer=slide.querySelector('.ff-conclusion')?.getBoundingClientRect();
    const narrow=w<760,short=h<510;
    const measured=heading?.bottom-b.top;
    const headlineBottom=Number.isFinite(measured)&&measured>0&&measured<h*.75?measured:h*.25;
    const measuredFooter=footer?.top-b.top;
    const footerTop=Number.isFinite(measuredFooter)&&measuredFooter>headlineBottom+80&&measuredFooter<h?measuredFooter:h-(short?57:narrow?105:88);
    const bottom=footerTop-(short?19:narrow?25:34);
    const labelY=headlineBottom+(short?15:23);
    const lineTop=labelY+(short?13:17);
    const dotsTop=lineTop+(short?5:8);
    const dotsBottom=Math.max(dotsTop+9,Math.min(bottom-4,h-17));
    const x0=w*(narrow?.10:.25),x1=w*(narrow?.92:.91);
    const xs=Array.from({length:S},(_,s)=>x0+(x1-x0)*s/(S-1));
    geom=Array.from({length:N},(_,r)=>xs.map(x=>({x,y:dotsTop+(dotsBottom-dotsTop)*r/(N-1)})));
    flow={headlineBottom,footerTop,labelY,lineTop,lineBottom:dotsBottom+4,dotsTop,dotsBottom,sourceX:x0,gatesX:xs.slice(1),height:h};
    const pitch=(dotsBottom-dotsTop)/(N-1);
    Array.from(hits.children).forEach((b,i)=>{
      const p=geom[Math.floor(i/S)][i%S];
      b.style.left=p.x+'px';b.style.top=p.y+'px';
      b.style.width=Math.min(44,(x1-x0)/(S-1)-3)+'px';b.style.height=Math.max(1,Math.min(34,pitch-1))+'px';
    });
    if(shown)placeNote(shown.r,shown.s);
    draw();return true;
  }
  // Miniatures are purpose-built diagrams, not claimed renders or evidence.
  const mini=(r,s)=>{
    const wrap=x=>'<svg viewBox="0 0 100 74" xmlns="http://www.w3.org/2000/svg"><rect width="100" height="74" fill="#17130e"/>'+x+'</svg>';
    const line=(d,c='#bd9c6b')=>'<path d="'+d+'" fill="none" stroke="'+c+'" stroke-width="1.5" stroke-linecap="round"/>';
    const box=(x,y,a,b,c='#3c3021')=>'<rect x="'+x+'" y="'+y+'" width="'+a+'" height="'+b+'" rx="2" fill="'+c+'" stroke="#9b805344"/>';
    const figure=(x,y,c)=>'<g transform="translate('+x+' '+y+')" fill="none" stroke="'+c+'" stroke-width="2" stroke-linecap="round"><circle cy="-13" r="4" fill="'+c+'"/><path d="M0 -8L-2 9M0 -5L-13 2L-18 -5M0 -5L11 -12L15 -5M-2 9L-11 24M-2 9L9 24"/></g>';
    const image=(x,y,c)=>'<g transform="translate('+x+' '+y+')"><rect width="40" height="49" fill="#29261d"/><circle cx="29" cy="11" r="5" fill="#d4b785"/><path d="M0 49V30L13 13L25 35L32 24L40 37V49Z" fill="'+c+'"/></g>';
    if(s===2)return wrap(box(7,8,86,58)+line('M7 20H93')+'<g font-size="7" font-family="monospace" fill="#c4ad88"><text x="12" y="32">&gt; load weights</text><text x="12" y="43">&gt; resolve nodes</text><text x="12" y="55" fill="'+(blocked(r)&&end(r)===s?rust:green)+'">'+(blocked(r)&&end(r)===s?'! dependency':'graph ready')+'</text></g>');
    if(s===3)return wrap([20,36,52].map((y,i)=>line('M12 '+y+'H88','#735c3e')+'<circle cx="'+[36,66,49][i]+'" cy="'+y+'" r="4" fill="#d4b17b"/>').join(''));
    if(s===1)return wrap(line('M18 20L50 37L83 17M18 54L50 37L83 56','#856f50')+box(6,12,23,15)+box(6,47,23,15)+box(36,27,28,20,'#58432a')+box(74,10,20,15)+box(74,48,20,15));
    if(r===0||r===3||r===6)return wrap(box(5,8,43,58)+box(52,8,43,58)+figure(26,32,'#b7ab96')+figure(73,32,s===S-1?green:gold));
    if(r===2)return wrap(line('M24 37a26 26 0 1 1 10 21M30 54l8 5-7 5')+'<circle cx="24" cy="37" r="4" fill="'+gold+'"/>');
    if(r===4)return wrap(line('M50 5V69M6 37H94','#58452d')+[0,1,2,3].map((i)=>'<g transform="translate('+(25+i%2*50)+' '+(19+Math.floor(i/2)*36)+')"><path d="M-9 -6L0 -12L9 -6V9H-9Z" fill="'+['#b59764','#8e9d79','#ad805d','#c9ad7d'][i]+'"/><rect x="-4" y="-2" width="8" height="11" fill="#372b1c"/></g>').join(''));
    if(r===9)return wrap([0,1,2].map(i=>'<rect x="'+(10+13*i)+'" y="'+(9+10*i)+'" width="'+(80-26*i)+'" height="'+(56-20*i)+'" fill="none" stroke="#bda073"/>').join('')+'<circle cx="50" cy="37" r="3" fill="'+gold+'"/>');
    if(r===5)return wrap(box(6,6,40,28,'#816c4c')+box(54,6,40,28,'#64715c')+box(6,40,40,28,'#9b805d')+box(54,40,40,28,'#655237'));
    return wrap(image(6,12,r===7&&s===0?'#74898d':'#8d7759')+image(54,12,'#ae875c')+(r===8&&s===0?[20,27,34,41,48,55].map(y=>line('M6 '+y+'H94','#c3ab7a')).join(''):''));
  };
  function placeNote(r,s){
    if(!geom.length)return;
    const p=node(r,s),nw=note.offsetWidth||Math.min(w<760?260:310,w-20),nh=note.offsetHeight||115;
    const margin=w<760?12:Math.max(12,w*.035);
    const right=p.x+19,left=p.x-nw-19;
    const maxX=Math.max(margin,w-margin-nw);
    // Down and right is the preferred quadrant. Mirror horizontally only
    // when the card would clip; never create a permanent blank card region.
    let x=right<=maxX?right:left>=margin?left:clamp(right,margin,maxX);
    const pitch=(flow.dotsBottom-flow.dotsTop)/(N-1);
    const gap=Math.max(20,Math.min(34,pitch-1)/2+7);
    const below=p.y+gap,above=p.y-gap-nh;
    const safeTop=flow.headlineBottom+4,safeBottom=flow.footerTop-5;
    let y,placement;
    if(below+nh<=safeBottom){y=below;placement='below';}
    else if(above>=safeTop){y=above;placement='above';}
    else if(right<=maxX||left>=margin){
      // Short landscape: a sideways card still clears the selected hit.
      y=clamp(p.y-nh*.3,safeTop,Math.max(safeTop,safeBottom-nh));placement='side';
      // Clear the entire target, not just its centre.
      const sideGap=Math.min(44,(flow.gatesX[0]-flow.sourceX)-3)/2+7;
      x=right<=maxX?clamp(p.x+sideGap,margin,maxX):clamp(p.x-nw-sideGap,margin,maxX);
    }else{
      // Extremely small viewports: prefer vertical clearance and the screen
      // bounds over the headline/footnote. Keep the inspected dot visible.
      y=below+nh<=h-8?below:above>=6?above:clamp(below,6,Math.max(6,h-nh-8));
      placement=y>=p.y?'below':'above';
    }
    y=clamp(y,6,Math.max(6,h-nh-8));
    note.style.left=x+'px';note.style.top=y+'px';
    note.dataset.placement=placement;
    noteAnchor={x,y,w:nw,h:nh,r,s};
  }
  function show(r,s,announce=false){
    if(!valid(r,s))return;
    const [title,detail,time]=describe(r,s),j=journeys[r];
    if(!shown||shown.r!==r||shown.s!==s){
      note.querySelector('.ff-kind').textContent=stages[s]+(s>end(r)?' · not reached':s===end(r)&&blocked(r)?' · stopped':'');
      note.querySelector('.ff-time').textContent=time?'e.g. '+time:'';
      note.querySelector('.ff-note-name').textContent=title;
      note.querySelector('.ff-note-detail').textContent=detail+(s===1&&blocked(r)&&end(r)===1?' Existing capability: '+j[1]+'.':'');
      note.querySelector('.ff-mini').innerHTML=mini(r,s);
      note.dataset.tone=s>=end(r)&&blocked(r)?'blocked':s===S-1?'success':'normal';
      shown={r,s};placeNote(r,s);
    }
    note.setAttribute('aria-live',announce?'polite':'off');
    note.classList.add('is-on');
  }
  function hide(){note.classList.remove('is-on');shown=null;noteAnchor=null;}
  const pick=()=>inspection||{r:row,s:step};
  function inspect(r,s,lock=false,announce=false){
    if(!owned()||mode!=='rest'||!valid(r,s))return;
    if(lock&&pinned&&inspection?.r===r&&inspection?.s===s){release(true);return;}
    if(inspection?.r!==r||inspection?.s!==s)pinned=false;
    inspection={r,s};if(lock)pinned=true;
    show(r,s,announce);draw();wake();
  }
  function release(force=false){
    if(!inspection||pinned&&!force)return;
    const p=inspection;inspection=null;pinned=false;row=p.r;step=Math.min(p.s,end(row));
    phase='hold';age=0;seen[row]=Math.max(seen[row],step);show(row,step);draw();wake();
  }
  for(let r=0;r<N;r++)for(let s=0;s<S;s++){
    const b=document.createElement('button');b.type='button';b.className='ff-hit';
    b.dataset.row=String(r);b.dataset.stage=String(s);b.dataset.id=String(r*S+s);
    b.setAttribute('aria-label',journeys[r][0]+', '+stages[s]+': '+describe(r,s)[0]);
    b.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch')inspect(r,s);});
    b.addEventListener('pointerleave',()=>{if(inspection?.r===r&&inspection?.s===s)release();});
    b.addEventListener('focus',()=>inspect(r,s,false,true));
    b.addEventListener('blur',()=>{if(inspection?.r===r&&inspection?.s===s)release();});
    b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();inspect(r,s,true,true);});
    b.addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter')e.stopPropagation();});
    hits.append(b);
  }
  slide.addEventListener('keydown',e=>{if(e.key==='Escape'&&inspection){e.stopPropagation();release(true);}});
  slide.addEventListener('pointerdown',e=>{if(inspection&&!e.target.closest('.ff-hit'))release(true);});
  window.deckOverlay?.register({isOpen:()=>pinned,contains:t=>hits.contains(t),close:()=>release(true)});
  function dot(p,r,c,a,glow=false){
    if(a<=0)return;
    if(glow){const rr=r*5,gr=g.createRadialGradient(p.x,p.y,0,p.x,p.y,rr);
      gr.addColorStop(0,alpha(c,a*.32));gr.addColorStop(1,alpha(c,0));g.fillStyle=gr;g.fillRect(p.x-rr,p.y-rr,rr*2,rr*2);}
    g.beginPath();g.arc(p.x,p.y,r,0,Math.PI*2);g.fillStyle=alpha(c,a);g.fill();
  }
  function line(a,b,c,o,dashed=false){
    if(o<=0)return;
    g.strokeStyle=alpha(c,o);g.lineWidth=.8;g.setLineDash(dashed?[2,5]:[]);
    g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);g.stroke();g.setLineDash([]);
  }
  const holdDuration=s=>s===0?5:4.2;
  const ringProgress=()=>mode==='rest'&&owned()&&!inspection&&!still()&&phase==='hold'?clamp(age/holdDuration(step)):null;
  const ringRadius=()=>w<760?8.5:10;
  function draw(){
    if(!w||!h||!geom.length)return;
    root.classList.toggle('ff-active',mode!=='inactive');
    const rest=mode==='rest',entry=mode==='enter-collage'||mode==='enter-gap';
    const t=Math.max(0,(now()-start)/1000);
    const fade=entry?ease(clamp((t-.25)/1.55)):mode.startsWith('exit')?1-ease(clamp(t/.95)):rest?1:0;
    if(oldCanvas)oldCanvas.style.opacity=mode==='exit-collage'?String(1-fade):mode==='inactive'?'1':'0';
    hits.classList.toggle('is-ready',rest&&owned());
    if(mode==='inactive'){
      // The grid snapshot uses geom, so releasing pixels after the departure
      // fade cannot affect a pending chart flight or its reversal.
      if(canvas.width!==1||canvas.height!==1)canvas.width=canvas.height=1;
      return;
    }
    g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);
    const {r:active,s:selected}=pick(),small=w<760;
    g.textAlign='center';g.textBaseline='middle';
    g.font=(small&&w<360?10:11)+'px "DM Sans",Arial,sans-serif';
    stages.forEach((name,s)=>{
      const x=node(0,s).x;
      g.fillStyle=alpha('#d6ba90',fade*.9);
      g.fillText(s===0&&small?'Need':name,x,flow.labelY);
      line({x,y:flow.lineTop},{x,y:flow.lineBottom},'#a5865c',fade*.12);
    });
    geom.forEach((nodes,r)=>{
      const isActive=r===active,opacity=inspection&&!isActive?.53:1;
      g.textAlign='left';
      g.font=(small?12:14)+'px "EB Garamond",Georgia,serif';
      g.fillStyle=alpha(isActive?'#efe6d6':'#b8a98f',fade*(isActive?.95:.68));
      g.fillText(small?String(r+1).padStart(2,'0'):journeys[r][0],w*(small?.025:.09),nodes[0].y);
      for(let s=0;s<S;s++){
        const past=s<=seen[r],unreached=s>end(r),terminal=s===end(r);
        if(s<S-1)line(nodes[s],nodes[s+1],gold,fade*opacity*(s<seen[r]?.58:unreached||terminal?.10:.28),unreached||terminal);
        const p=nodes[s],c=terminal?tone(r,s):past?gold:'#9a805d';
        if(unreached){g.strokeStyle=alpha('#8b7353',fade*opacity*.38);g.lineWidth=.8;g.beginPath();g.arc(p.x,p.y,2.1,0,7);g.stroke();}
        else dot(p,terminal?2.9:2.3,c,fade*opacity*(past?.88:.60));
      }
    });
    if(entry&&mode==='enter-collage'&&t<2.15){
      const all=geom.flat();
      const motes=artwork.length?artwork:sources;
      motes.forEach((m,i)=>{
        const p=all[i%all.length],q=clamp((t-(m.delay||0)*.65)/1.40);
        if(q>=1)return;
        const k=ease(q),x=m.x+(p.x-m.x)*k+(hash(i*17)-.5)*28*Math.sin(Math.PI*k),y=m.y+(p.y-m.y)*k;
        g.globalAlpha=(1-k*.72)*.85;g.fillStyle=m.color||gold;
        const size=(m.size||2)*(1-k*.42);g.fillRect(x-size/2,y-size/2,size,size);
      });g.globalAlpha=1;
    }
    if(!rest)return;
    // A fine diagonal leader replaces the old centred arrow. It originates
    // at the exact checkpoint and ends on the nearest edge of the note.
    if(noteAnchor&&shown){
      const a=noteAnchor,p=node(a.r,a.s);
      const target={x:clamp(p.x,a.x,a.x+a.w),y:clamp(p.y,a.y,a.y+a.h)};
      line(p,target,tone(a.r,a.s),.48);
    }
    if(inspection){
      dot(node(active,selected),4.2,selected>end(active)?rust:ink,.95,true);return;
    }
    if(phase==='between')return;
    let p=node(row,step),r=4.1,c=step===end(row)?tone(row,step):ink;
    if(phase==='hold'){
      const progress=ringProgress();
      if(progress!==null){
        // Quiet track, then a clockwise sweep from twelve o'clock. Its
        // clock is the actual card dwell, not an independent animation.
        const radius=ringRadius(),top=-Math.PI/2;
        g.lineWidth=1.4;g.lineCap='round';
        g.strokeStyle=alpha(c,.18);g.beginPath();g.arc(p.x,p.y,radius,top,top+Math.PI*2);g.stroke();
        if(progress>0){
          g.strokeStyle=alpha(c,.98);g.beginPath();g.arc(p.x,p.y,radius,top,top+Math.PI*2*progress);g.stroke();
        }
        g.lineCap='butt';
      }
    }else if(phase==='charge'){
      // The finished countdown ring itself becomes the single departure pulse.
      const k=clamp(age/.68);r*=1+.65*Math.sin(Math.PI*k);
      g.strokeStyle=alpha(c,.98*(1-ease(k)));g.lineWidth=1.4;
      g.beginPath();g.arc(p.x,p.y,ringRadius()+17*ease(k),-Math.PI/2,3*Math.PI/2);g.stroke();
    }else if(phase==='travel'){
      const dest=node(row,step+1),k=ease(clamp(age/.58));
      p={x:p.x+(dest.x-p.x)*k,y:p.y+(dest.y-p.y)*k};
      line(node(row,step),p,gold,.82);
    }else if(phase==='born')r*=.35+.65*ease(clamp(age/.25));
    dot(p,r,c,.98,true);
  }
  function arrive(newRow=false){
    if(artwork.length)artwork=[];
    if(sources.length)sources=[];
    phase=newRow?'born':'hold';age=0;seen[row]=Math.max(seen[row],step);
    show(row,step);
    if(step===S-1)root.dispatchEvent(new CustomEvent('filament-create',{detail:{strand:row,capability:journeys[row][1]}}));
  }
  // A single clock owns all phases. No interval, overlapping pulse or timer
  // survives an inspection, hidden tab, navigation or overview.
  function advance(dt){
    if(inspection||still()||!owned())return;
    age+=dt;
    if(phase==='born'&&age>=.25){phase='hold';age=0;}
    else if(phase==='hold'&&age>=holdDuration(step)-1e-9){phase='charge';age=0;}
    else if(phase==='charge'&&age>=.68){hide();age=0;phase=step===end(row)?'between':'travel';}
    else if(phase==='travel'&&age>=.58){step++;arrive();}
    else if(phase==='between'&&age>=.30){row=(row+1)%N;step=0;if(row===0)seen=Array(N).fill(-1);arrive(true);}
  }
  function update(){
    raf=0;const t=now(),dt=clamp((t-last)/1000,0,.1);last=t;
    if(mode==='inactive'||document.hidden||overview())return;
    if((mode==='enter-collage'&&t-start>=2150)||(mode==='enter-gap'&&t-start>=1250)){mode='rest';arrive(true);}
    else if(mode.startsWith('exit')&&t-start>=1050){mode='inactive';hide();}
    else if(mode==='rest'){
      // This reveal follows settled grid time, independent of checkpoint inspection.
      if(!concluded&&owned()){conclusionAge+=dt;if(conclusionAge>=1-1e-9)revealConclusion(true);}
      advance(dt);
    }
    draw();
    if(mode!=='inactive'&&!still())raf=requestAnimationFrame(update);
  }
  function stop(){if(raf)cancelAnimationFrame(raf);raf=0;}
  function wake(){if(!raf&&mode!=='inactive'&&!document.hidden&&!overview()&&!still()){last=now();raf=requestAnimationFrame(update);}}
  function begin(m,ctx){
    stop();visit=ctx;mode=still()||ctx?.rest||ctx?.direct?'rest':m;
    start=last=now();row=step=age=0;phase='hold';seen=Array(N).fill(-1);inspection=null;pinned=false;hide();conclusionAge=0;revealConclusion(!!still());
    artwork=m==='enter-collage'&&Array.isArray(root.filamentArtwork)?root.filamentArtwork:[];
    root.filamentArtwork=[];
    sources=[];
    if(m==='enter-collage'&&!artwork.length&&originalSnapshot){
      const b=rect(),snap=originalSnapshot();
      sources=[...(snap.named||[]),...(snap.dust||[])].map(p=>({x:p.x-b.left,y:p.y-b.top,color:p.color,size:p.r||2}));
    }
    if(!artwork.length&&!sources.length&&m==='enter-collage')sources=Array.from({length:N*S},(_,i)=>({x:w*.5+(hash(i)-.5)*w*.7,y:h*.5+(hash(i+300)-.5)*h*.6,color:gold,size:2}));
    layout();if(mode==='rest')arrive();draw();wake();
  }
  function leave(ctx){
    stop();visit=ctx;inspection=null;pinned=false;hide();revealConclusion(false);
    mode=still()||ctx?.direct?'inactive':ctx?.to===0?'exit-collage':ctx?.to===2?'exit-gap':'inactive';
    // Only the original departure can keep drawing the grid fade between scenes.
    if(mode.startsWith('exit'))ctx.defer?.(()=>{
      if(visit!==ctx||!mode.startsWith('exit'))return;
      stop();mode='inactive';draw();
    });
    start=last=now();artwork=[];sources=[];draw();wake();
  }
  function restore(ctx){
    if(ctx?.to!==1){stop();mode='inactive';hide();revealConclusion(false);draw();return;}
    // Same-visit resize/recovery/overview must preserve the active story.
    if(mode!=='rest'&&mode!=='enter-collage'&&mode!=='enter-gap'){begin('rest',ctx);return;}
    stop();if(mode!=='rest'){mode='rest';arrive();}
    layout();draw();wake();
  }
  function snapshot(){
    if(!geom.length)layout();
    const b=rect(),named=geom.flatMap((nodes,r)=>nodes.map((p,s)=>({x:p.x+b.left,y:p.y+b.top,p:1+hash(r*S+s),r:2.6,color:tone(r,s)})));
    const dust=Array.from({length:260},(_,i)=>{
      const r=i%N,s=Math.floor(hash(i*31)*5),a=node(r,s),z=node(r,s+1),t=hash(i*137+10);
      return{x:a.x+(z.x-a.x)*t+b.left,y:a.y+b.top+(hash(i*49)-.5)*3,color:gold};
    });
    return{named,dust};
  }
  root.snapshot=snapshot; // Preserve slide 3's material-into-chart contract.
  const relayout=()=>{if(mode!=='inactive'){layout();wake();}};
  const observer=new ResizeObserver(relayout);observer.observe(root);
  const heading=slide.querySelector('.split h1');if(heading)observer.observe(heading);
  const footer=slide.querySelector('.ff-conclusion');if(footer)observer.observe(footer);
  document.fonts?.addEventListener?.('loadingdone',relayout);
  addEventListener('deck-motion',()=>{if(!owned())return;stop();if(mode!=='rest'){mode='rest';arrive();}if(still()){revealConclusion(true);if(phase!=='hold'){phase='hold';age=0;show(row,step);}}draw();wake();});
  addEventListener('deck-overview',()=>{if(overview())stop();else wake();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else wake();});
  window.FilamentField={enter:begin,exit:leave,restore,snapshot,layoutMetrics:()=>({...flow}),ready:()=>mode!=='inactive',
    // Read-only evidence for exact checkpoint and animation ownership tests.
    state:()=>({mode,row,step,phase,age,concluded,conclusionAge,ringProgress:ringProgress(),noteAnchor:noteAnchor&&{...noteAnchor},inspection:inspection&&{...inspection},pinned,shown:shown&&{...shown},seen:[...seen],ends:journeys.map((_,r)=>end(r))})};
  canvas.width=canvas.height=1;
  if(slide.classList.contains('on'))begin('rest',window.deckNav||{rest:true,direct:true});
})();
