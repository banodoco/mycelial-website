// Slide two. The deck owns navigation and the clock. This participant supplies
// both the on-screen checkpoints and the geometry used by its neighbours.
window.installDeckWorkflow = function (root) {
  const slide = root.closest('.slide');
  const $ = (q) => slide.querySelector(q),
    all = (q) => [...slide.querySelectorAll(q)];
  const route = $('.workflow'),
    box = $('.workflow-box');
  const still = () => window.deckStill();
  const canvas = document.createElement('canvas');
  canvas.className = 'ff-canvas';
  root.append(canvas);
  const ctx = canvas.getContext('2d');
  const now = () => window.deckNow();
  let visit = null,
    frame = 0,
    last = 0,
    mode = 'inactive',
    cycle = false,
    copyDone = false,
    caseTime = 0,
    example = 0;
  let started = 0,
    artwork = [],
    seOrigin = null,
    onForwardDone = null,
    switchSweep = null,
    node0Ignited = false,
    frameFaults = 0;
  // Successful attempts travel one step further, to the finished work.
  const stops = [0, 3000, 6200, 9000];
  const hold = 3300;
  const stories = [
    {
      study: 'pose',
      success: false,
      goal: 'How can I make my character dance like this?',
      summary:
        'A pose workflow can transfer a dancer’s movements to a drawing. A missing plug-in keeps the artist from opening it.',
      labels: ['Dance clip', 'Pose workflow', 'Missing plug-in', 'Unfinished shot'],
      details: [
        'The clip shows how the dancer moves.',
        'Pose control maps motion onto a drawing.',
        'The file won’t open without the plug-in.',
        'The drawing stays still.',
      ],
      href: 'https://github.com/sepiablue-ai/minimax_h3_workflows/blob/main/phase2_ref2va_pose_control_448x800_api.json',
      source: 'View the workflow',
    },
    {
      study: 'restore',
      success: true,
      goal: 'Can I bring this old film back into focus?',
      summary:
        'An editor tests FlashVSR on a few seconds of grainy footage. Once the flicker is gone, she restores the whole reel.',
      labels: ['Old footage', 'FlashVSR', 'Test render', 'Restored film'],
      details: [
        'Fine detail is hard to see.',
        'FlashVSR sharpens low-resolution video.',
        'A short preview shows no flicker.',
        'The full reel is ready to edit.',
      ],
      href: 'https://github.com/OpenImagingLab/FlashVSR',
      source: 'View the model',
    },
    {
      study: 'loop',
      success: false,
      goal: 'How can I turn this shot into a seamless loop?',
      summary:
        'An animator follows a recipe for blending the first and last frames. The timing is off, and the cut still shows.',
      labels: ['Short clip', 'Loop recipe', 'Timing mismatch', 'Unfinished loop'],
      details: [
        'The last frame needs to meet the first.',
        'Overlapping frames can hide the cut.',
        'The motion jumps at the join.',
        'The cut shows on every repeat.',
      ],
      href: 'https://discord.com/channels/1076117621407223829/1533677158067736777/1560959324900298893',
      source: 'View the discussion',
    },
    {
      study: 'sprites',
      success: true,
      goal: 'Can I draw this object from four angles?',
      summary:
        'A game artist finds a sprite tool that turns one sketch into four matching views. All four fit the game’s grid.',
      labels: ['Object sketch', 'Sprite tool', 'Align views', 'Four sprites'],
      details: [
        'One sketch shows the object head-on.',
        'A FLUX adapter draws all four angles.',
        'Each view fits the same grid.',
        'The object can turn in the game.',
      ],
      href: 'https://huggingface.co/fal/flux-2-klein-4b-spritesheet-lora',
      source: 'View the model',
    },
    {
      study: 'drawing',
      success: false,
      goal: 'How can I train a model on my own drawings?',
      summary:
        'An illustrator pairs each drawing with a caption. The trainer expects matching filenames, so it skips the collection.',
      labels: ['Illustrations', 'Training tool', 'File mismatch', 'Untrained model'],
      details: [
        'Each sketch has a written description.',
        'Flimmer trains a model on captioned images.',
        'The caption and image names don’t match.',
        'The trainer skips every drawing.',
      ],
      href: 'https://github.com/alvdansen/flimmer-trainer',
      source: 'View the trainer',
    },
    {
      study: 'light',
      success: false,
      goal: 'How do I make her look like she belongs here?',
      summary:
        'A filmmaker relights a portrait for a new scene. A bright outline around the subject still gives the edit away.',
      labels: ['Portrait', 'Relighting', 'Bright outline', 'Unfinished scene'],
      details: [
        'The light comes from the wrong side.',
        'VACE changes how light falls on the face.',
        'A halo traces the subject’s outline.',
        'The portrait looks pasted in.',
      ],
      href: 'https://discord.com/channels/1076117621407223829/1342763350815277067/1486447326934466612',
      source: 'View the discussion',
    },
    {
      study: 'grade',
      success: true,
      goal: 'Can I give every shot the same look?',
      summary:
        'A colourist picks one frame as a reference. A colour grading tool carries its warm tones across the whole sequence.',
      labels: ['Reference frame', 'Colour tool', 'Match tones', 'Graded sequence'],
      details: [
        'One frame sets the warmth of the scene.',
        'A lookup table applies the new colours.',
        'The shadows match across shots.',
        'The colours match across cuts.',
      ],
      href: 'https://github.com/kijai/ComfyUI-VideoColorGrading',
      source: 'View the tool',
    },
    {
      study: 'swap',
      success: false,
      goal: 'Can I change the actor but keep the motion?',
      summary:
        'An editor combines a new portrait with the original performance. The face changes from frame to frame.',
      labels: ['Performance', 'Face reference', 'Identity drifts', 'Unusable take'],
      details: [
        'The actor’s timing needs to stay intact.',
        'Wan Animate puts a new face in motion.',
        'The features shift as the actor turns.',
        'The actor looks different mid-shot.',
      ],
      href: 'https://discord.com/channels/1076117621407223829/1342763350815277067/1476542672851439668',
      source: 'View the discussion',
    },
    {
      study: 'dolly',
      success: true,
      goal: 'How can I pull back to reveal the scene?',
      summary:
        'A filmmaker tests a camera control model on a still. After a few adjustments, the shot pulls back to reveal the valley.',
      labels: ['Still image', 'Camera control', 'Adjust motion', 'Dolly shot'],
      details: [
        'The close-up hides the landscape.',
        'LTX-2 simulates a camera pulling back.',
        'A slower move reveals more of the valley.',
        'The close-up opens into a wide shot.',
      ],
      href: 'https://huggingface.co/Lightricks/LTX-2-19b-LoRA-Camera-Control-Dolly-Out',
      source: 'View the model',
    },
    {
      study: 'stripes',
      success: false,
      goal: 'Can I get rid of these stripes?',
      summary:
        'A tool exists for removing stripes from images. The photographer searches through model libraries but never finds it.',
      labels: ['Striped image', 'Model search', 'No match', 'Stripes remain'],
      details: [
        'Fine bands run across the photo.',
        'MOSS Destripe targets bands like these.',
        'The search misses the right model.',
        'The bands are still visible.',
      ],
      href: 'https://huggingface.co/nynxz/MOSS-Image/blob/main/loras/moss_sft_destripe_top64_bf16.safetensors',
      source: 'View the model',
    },
    {
      study: 'mask',
      success: false,
      goal: 'How do I keep a moving face in the mask?',
      summary:
        'An editor follows a masking tutorial. When the actor turns quickly, the mask slips and exposes the face.',
      labels: ['Moving subject', 'Track mask', 'Lost tracking', 'Slipped mask'],
      details: [
        'A face needs to stay hidden.',
        'A tracker moves the mask with the face.',
        'A quick turn throws the tracker off.',
        'The face is visible again.',
      ],
      href: 'https://discord.com/channels/1076117621407223829/1342763350815277067/1479746204072935526',
      source: 'View the discussion',
    },
    {
      study: 'repair',
      success: true,
      goal: 'Can I save a shot with a few blurred frames?',
      summary:
        'An animator follows a guide to isolate the damaged frames, clean them up and put them back in time with the shot.',
      labels: ['Blurred frames', 'Hold map', 'Clean frames', 'Repaired shot'],
      details: [
        'Only a few frames are out of focus.',
        'A hold map marks which frames to fix.',
        'The sharp frames stay untouched.',
        'The shot keeps its original timing.',
      ],
      href: 'https://youtu.be/IlVPJI9ceKM?t=191',
      source: 'View the guide',
    },
  ];
  const stations = all('.step'),
    studies = all('.study > g'),
    summary = $('.wf-copy'),
    steps = all('.step button'),
    nodes = all('#nodes>g'),
    pulses = nodes.map((g) => g.querySelector('.pulse')),
    track = $('#progress'),
    spark = $('#traveler'),
    ringShell = $('#ring-shell'),
    sweepArc = $('#wf-sweep-arc'),
    routeSvg = route.querySelector('svg');
  let stageIndex = -1,
    previousFill = -1,
    pointed = -1,
    focused = -1,
    pinned = -1,
    end = 2;
  const NODE0_X = 415.96551;
  const NODE0_Y = 415.96551;
  const SWEEP_CW = 'rotate(45 300 300)';
  const SWEEP_CCW = 'translate(600 0) scale(-1 1) rotate(135 300 300)';
  const CONVERGE_DELAY = 240;
  const CONVERGE_MOTE_DUR = 740;
  const CONVERGE_CORE_AT = 600;
  const CONVERGE_END = 1090;
  const IGNITE_AT = 980;
  const SWEEP_AT = IGNITE_AT;
  const SWEEP_DUR = 1440;
  const LANDING_DUR = SWEEP_AT + SWEEP_DUR;
  const SWITCH_SWEEP_DUR = 720;
  const PULSE_DUR = 740;
  const PULSE_EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';
  const pulseAnims = pulses.map(() => null);
  function easeSweep(t) {
    const u = Math.pow(Math.max(0, Math.min(1, t)), 0.82);
    return u * u * (3 - 2 * u);
  }
  function clearPulse(index) {
    const anim = pulseAnims[index];
    if (anim) {
      pulseAnims[index] = null;
      try { anim.cancel(); } catch {}
    }
    if (pulses[index]) delete pulses[index].dataset.pulsing;
  }
  function clearPulses() {
    for (let i = 0; i < pulseAnims.length; i++) clearPulse(i);
  }
  function pulseNode(index, strength = 1) {
    if (still()) return;
    const el = pulses[index];
    if (!el || typeof el.animate !== 'function') return;
    clearPulse(index);
    el.dataset.pulsing = '1';
    const s = Math.max(0.4, Math.min(1, strength));
    const maxScale = 2.5 + 1.0 * s;
    const midScale = 1.45 + 0.27 * s;
    const anim = el.animate(
      [
        { transform: 'scale(1)', opacity: Number((0.78 * s).toFixed(3)), offset: 0 },
        { transform: 'scale(' + midScale.toFixed(2) + ')', opacity: Number((0.5 * s).toFixed(3)), offset: 0.24 },
        { transform: 'scale(' + maxScale.toFixed(2) + ')', opacity: 0, offset: 1 },
      ],
      {
        duration: Math.round(PULSE_DUR * (0.78 + 0.22 * s)),
        easing: PULSE_EASE,
        fill: 'none',
      },
    );
    pulseAnims[index] = anim;
    anim.onfinish = anim.oncancel = () => {
      if (pulseAnims[index] === anim) {
        pulseAnims[index] = null;
        delete el.dataset.pulsing;
      }
    };
  }
  function lightStation(index, withPulse = false) {
    if (nodes[index].classList.contains('wf-lit')) return;
    nodes[index].classList.add('wf-lit');
    stations[index].classList.add('wf-lit');
    if (withPulse) pulseNode(index, 0.68);
  }
  function hop(t) {
    const u = Math.max(0, Math.min(1, t));
    return u * u * (3 - 2 * u);
  }
  function explain() {
    const active = [pointed, focused, pinned, stageIndex].find((i) => i >= 0);
    stations.forEach((g, i) => {
      g.classList.toggle('active', i === active);
      nodes[i].classList.toggle('current', i === active);
      steps[i].setAttribute('aria-current', i === active ? 'step' : 'false');
    });
  }
  function updateStory() {
    let k = 0;
    while (k < end && caseTime >= stops[k + 1]) k++;
    if (stageIndex !== k) {
      const prevStage = stageIndex;
      stageIndex = k;
      nodes.forEach((g, i) => g.classList.toggle('done', i <= k));
      route.dataset.result = k < end ? 'pending' : stories[example].success ? 'success' : 'blocked';
      explain();
      if (prevStage >= 0 && mode === 'rest' && !switchSweep) pulseNode(k);
    }
    const travel = k === end ? 0 : hop(1 - (stops[k + 1] - caseTime) / 1120);
    const frac = (k + travel) / end;
    if (frac === previousFill) return;
    previousFill = frac;
    track.style.strokeDashoffset = 1 - frac;
    const angle = Math.PI * (0.25 + (k + travel) * 0.5);
    spark.setAttribute(
      'transform',
      'translate(' + (300 + 164 * Math.cos(angle)) + ' ' + (300 + 164 * Math.sin(angle)) + ')',
    );
    spark.setAttribute('opacity', travel > 0 ? 1 : 0);
  }
  steps.forEach((b, i) => {
    const g = stations[i];
    const detail = document.createElement('span');
    detail.className = 'wf-detail';
    detail.id = 'wf-detail-' + i;
    g.append(detail);
    b.setAttribute('aria-describedby', detail.id);
    g.onpointerenter = (e) => {
      if (e.pointerType === 'mouse') {
        pointed = i;
        explain();
      }
    };
    g.onpointerleave = () => {
      if (pointed === i) {
        pointed = -1;
        explain();
        wake();
      }
    };
    g.addEventListener('focusin', (e) => {
      if (e.target.matches(':focus-visible')) {
        focused = i;
        explain();
      }
    });
    g.addEventListener('focusout', () => {
      focused = -1;
      explain();
      wake();
    });
    b.onclick = () => {
      pinned = i > end ? i : -1;
      caseTime = stops[Math.min(end, i)];
      updateStory();
      explain();
    };
  });
  function showCase(n) {
    const next = (n + stories.length) % stories.length;
    const same = next === example && stageIndex >= 0;
    example = next;
    const story = stories[example];
    end = story.success ? 3 : 2;
    caseTime = still() ? stops[end] : 0;
    stageIndex = -1;
    pointed = focused = pinned = -1;
    // Re-entry and motion changes restart the clock, but the same example
    // already has its text, diagram and accessible descriptions in place.
    if (same) return updateStory();
    // Keep progress and the static guide on the very same clockwise arc from SE.
    const path = story.success
      ? 'M415.96551 415.96551 A164 164 0 1 1 415.96551 184.03449'
      : 'M415.96551 415.96551 A164 164 0 0 1 184.03449 184.03449';
    $('#track').setAttribute('d', path);
    track.setAttribute('d', path);
    $('#remaining').setAttribute(
      'd',
      story.success
        ? 'M415.96551 184.03449 A164 164 0 0 1 415.96551 415.96551'
        : 'M184.03449 184.03449 A164 164 0 0 1 415.96551 415.96551',
    );
    $('#goal').textContent = story.goal;
    summary.textContent = story.summary;
    studies.forEach((g) => g.classList.toggle('show', g.classList.contains(story.study + '-study')));

    stations.forEach((g, i) => {
      const label = story.labels[i];
      steps[i].querySelector('span').textContent = label;
      g.querySelector('.wf-detail').textContent = story.details[i];
      steps[i].setAttribute('aria-label', label);
    });
    $('#example').href = story.href;
    $('#example').textContent = story.source + ' ↗';
    updateStory();
  }
  function clearSweepMask() {
    if (ringShell) ringShell.removeAttribute('mask');
    if (sweepArc) {
      sweepArc.setAttribute('transform', SWEEP_CW);
      sweepArc.setAttribute('stroke-dashoffset', '0');
    }
    delete box.dataset.wfPhase;
    box.classList.add('wf-inside-lit');
    nodes.forEach((g) => g.classList.add('wf-lit'));
    stations.forEach((g) => g.classList.add('wf-lit'));
  }
  function startSwitchSweep(dir) {
    if (!ringShell || !sweepArc || still()) {
      switchSweep = null;
      clearSweepMask();
      return;
    }
    switchSweep = { start: now(), dur: SWITCH_SWEEP_DUR, dir: dir < 0 ? -1 : 1 };
    box.classList.add('wf-reset');
    box.dataset.wfPhase = 'switch';
    box.classList.remove('wf-inside-lit');
    nodes.forEach((g, i) => g.classList.toggle('wf-lit', i === 0));
    stations.forEach((g) => g.classList.remove('wf-lit'));
    void box.offsetWidth;
    box.classList.remove('wf-reset');
    stations[0].classList.add('wf-lit');
    sweepArc.setAttribute('transform', switchSweep.dir > 0 ? SWEEP_CW : SWEEP_CCW);
    sweepArc.setAttribute('stroke-dashoffset', '1');
    ringShell.setAttribute('mask', 'url(#wf-sweep-mask)');
    spark.setAttribute('transform', 'translate(415.9655 415.9655)');
    spark.setAttribute('opacity', '1');
    pulseNode(0);
  }
  function drawSwitchSweep(tNow) {
    if (!switchSweep) return;
    const raw = (tNow - switchSweep.start) / switchSweep.dur;
    const t = Math.max(0, Math.min(1, raw));
    const s = easeSweep(t);
    sweepArc.setAttribute('stroke-dashoffset', (1 - s).toFixed(4));
    const angle = 0.25 * Math.PI + switchSweep.dir * s * Math.PI * 2;
    spark.setAttribute(
      'transform',
      'translate(' + (300 + 164 * Math.cos(angle)).toFixed(2) + ' ' + (300 + 164 * Math.sin(angle)).toFixed(2) + ')',
    );
    spark.setAttribute('opacity', (t < 0.84 ? 1 : (1 - t) / 0.16).toFixed(3));
    if (s >= 0.22) box.classList.add('wf-inside-lit');
    const order = switchSweep.dir > 0 ? [1, 2, 3] : [3, 2, 1];
    if (s >= 0.25) lightStation(order[0], true);
    if (s >= 0.5) lightStation(order[1], true);
    if (s >= 0.75) lightStation(order[2], true);
    if (t >= 1) {
      switchSweep = null;
      clearSweepMask();
      previousFill = -1;
      updateStory();
    }
  }
  let summaryAnim = null;
  function cancelSummaryAnim() {
    if (!summaryAnim) return;
    try { summaryAnim.cancel(); } catch {}
    summaryAnim = null;
  }
  function change(by) {
    if (mode !== 'rest' || box.inert) return;
    switchSweep = null;
    cancelSummaryAnim();
    clearPulses();
    cycle = !still();
    showCase(example + by);
    if (!still()) {
      const anim = summary.animate(
        [
          { opacity: 0, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 480, easing: 'cubic-bezier(0.22, 0.72, 0.24, 1)' },
      );
      summaryAnim = anim;
      anim.onfinish = anim.oncancel = () => { if (summaryAnim === anim) summaryAnim = null; };
      // Keep the summary in step with the CSS labels while the overview is open.
      window.deckTrackAnimations?.([anim]);
      // A rapid repeat needs the switch class to leave computed style.
      // Share the sweep's layout read when the ring is available.
      const repeating = box.classList.contains('wf-switch');
      if (repeating) box.classList.remove('wf-switch');
      startSwitchSweep(by);
      if (repeating && !switchSweep) void box.offsetWidth;
      box.classList.add('wf-switch');
    } else {
      clearSweepMask();
    }
    wake();
  }
  const inside = $('.inside');
  inside.addEventListener('animationend', (event) => {
    if (event.target === inside && event.animationName === 'wf-enter') box.classList.remove('wf-switch');
  });
  $('.wf-prev').onclick = () => change(-1);
  $('.wf-next').onclick = () => change(1);
  const gold = '#e0ab5e';
  function geometry(count, b, spread) {
    const r = (b.width * 164) / 600;
    const cx = b.left + b.width / 2;
    const cy = b.top + b.height / 2;
    return Array.from({ length: count }, (_, i) => {
      // Keep `named` sequentially ordered by angle for Slide 2->1 return while
      // spreading `p` (top-20 priority) and `dust` uniformly around all 360°.
      const idx = spread ? (i * 161) % count : i;
      const a = (2 * Math.PI * idx) / count;
      const tier = idx % 3 === 0 ? 2 : idx % 3 === 1 ? 1 : 0;
      return {
        x: cx + r * Math.cos(a),
        y: cy + r * Math.sin(a),
        r: 2.5,
        p: tier + ((idx * 7) % count) / (count * 10),
        color: gold,
      };
    });
  }
  function snapshot() {
    const b = route.getBoundingClientRect();
    return { named: geometry(60, b, false), dust: geometry(260, b, true) };
  }
  root.snapshot = snapshot;
  function computeSeOrigin() {
    const rb = root.getBoundingClientRect();
    if (routeSvg && routeSvg.getScreenCTM) {
      const ctm = routeSvg.getScreenCTM();
      if (ctm && Number.isFinite(ctm.a) && ctm.a > 0) {
        const x = NODE0_X * ctm.a + NODE0_Y * ctm.c + ctm.e - rb.left;
        const y = NODE0_X * ctm.b + NODE0_Y * ctm.d + ctm.f - rb.top;
        if (Number.isFinite(x) && Number.isFinite(y)) return { x, y, scale: ctm.a };
      }
    }
    const b = route.getBoundingClientRect();
    const scale = b.width / 600 || 1;
    return {
      x: b.left + NODE0_X * scale - rb.left,
      y: b.top + NODE0_Y * scale - rb.top,
      scale,
    };
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  function park() {
    if (canvas.width !== 1) canvas.width = canvas.height = 1;
    artwork = [];
    seOrigin = null;
  }
  function fireForwardDone(result = 'completed') {
    const fn = onForwardDone;
    onForwardDone = null;
    if (fn) fn(result);
  }
  function unlockIfReady() {
    if (mode !== 'rest' || !copyDone || !visit?.isCurrent?.()) return;
    box.inert = false;
    cycle = !still() && frameFaults < 2;
    wake();
  }
  function settle(quiet = false) {
    mode = 'rest';
    switchSweep = null;
    clearSweepMask();
    box.classList.add('wf-ready');
    box.style.setProperty('--wf-ink', '1');
    previousFill = -1;
    updateStory();
    if (!quiet && !node0Ignited && !still()) {
      node0Ignited = true;
      pulseNode(0);
    }
    park();
    fireForwardDone();
    unlockIfReady();
  }
  function drawLanding(elapsed) {
    const target = seOrigin || computeSeOrigin();
    const scale = target.scale || 1;
    const pointR = 5.4 * scale;
    const strokeW = 1.75 * scale;
    const auraR = 25 * scale;
    // Phase 0 (0-980ms): motes curl clockwise tangentially and physically plug into Node 0 (SE).
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (elapsed < CONVERGE_END && artwork.length) {
      if (elapsed < IGNITE_AT) {
        for (const [i, m] of artwork.entries()) {
          const d = (m.delay || 0) * CONVERGE_DELAY;
          const raw = (elapsed - d) / CONVERGE_MOTE_DUR;
          if (raw <= 0 || raw >= 1) continue;
          const u = 1 - Math.pow(1 - raw, 3);
          const dx = target.x - m.x;
          const dy = target.y - m.y;
          const dist = Math.hypot(dx, dy) || 1;
          // Clockwise spiral tangent around target in screen coords (y-down): (dy, -dx)
          const curlScale = Math.min(86, dist * 0.24) * (0.65 + (i % 5) * 0.14);
          const perp = Math.sin(u * Math.PI) * (1 - u * 0.45) * curlScale;
          const x = m.x + dx * u + (dy / dist) * perp;
          const y = m.y + dy * u + (-dx / dist) * perp;
          const size = Math.max(1.2, m.size * (1 - u * 0.52));
          const alpha = Math.min(1, raw / 0.16) * (1 - u * u * 0.42) * 0.94;
          if (alpha <= 0.01) continue;
          ctx.globalAlpha = alpha;
          if (m.r != null && m.g != null && m.b != null) {
            const cm = u * u;
            const cr = (m.r + (255 - m.r) * cm + 0.5) | 0;
            const cg = (m.g + (228 - m.g) * cm + 0.5) | 0;
            const cb = (m.b + (178 - m.b) * cm + 0.5) | 0;
            ctx.fillStyle = 'rgb(' + cr + ',' + cg + ',' + cb + ')';
          } else {
            ctx.fillStyle = m.color;
          }
          ctx.fillRect(x - size / 2, y - size / 2, size, size);
        }
        // Condense into an exact Node 0 core (r=5.4, #ffe4b2, #382a1e rim + #warm aura) right into IGNITE_AT.
        if (elapsed >= CONVERGE_CORE_AT) {
          const p = Math.min(1, (elapsed - CONVERGE_CORE_AT) / (IGNITE_AT - CONVERGE_CORE_AT));
          const c = p * p * (3 - 2 * p);
          const aRad = Math.max(2, auraR * (0.45 + 0.55 * c));
          const auraGrad = ctx.createRadialGradient(target.x, target.y, 0, target.x, target.y, aRad);
          auraGrad.addColorStop(0, 'rgba(248, 193, 121, ' + (0.33 * c).toFixed(3) + ')');
          auraGrad.addColorStop(1, 'rgba(239, 153, 77, 0)');
          ctx.globalAlpha = 1;
          ctx.fillStyle = auraGrad;
          ctx.beginPath();
          ctx.arc(target.x, target.y, aRad, 0, Math.PI * 2);
          ctx.fill();

          const haloRad = Math.max(2, pointR * (2.6 - 0.55 * c));
          const haloGrad = ctx.createRadialGradient(target.x, target.y, pointR * 0.35, target.x, target.y, haloRad);
          haloGrad.addColorStop(0, 'rgba(255, 228, 178, ' + (0.48 * c).toFixed(3) + ')');
          haloGrad.addColorStop(1, 'rgba(255, 228, 178, 0)');
          ctx.fillStyle = haloGrad;
          ctx.beginPath();
          ctx.arc(target.x, target.y, haloRad, 0, Math.PI * 2);
          ctx.fill();

          const coreR = pointR * (0.28 + 0.72 * Math.min(1, Math.pow(p, 0.78)));
          const coreAlpha = Math.min(1, p / 0.55);
          ctx.globalAlpha = coreAlpha;
          ctx.fillStyle = '#ffe4b2';
          ctx.beginPath();
          ctx.arc(target.x, target.y, coreR, 0, Math.PI * 2);
          ctx.fill();
          const rimAlpha = Math.max(0, (p - 0.45) / 0.55) * coreAlpha;
          if (rimAlpha > 0.01) {
            ctx.globalAlpha = rimAlpha;
            ctx.strokeStyle = '#382a1e';
            ctx.lineWidth = strokeW;
            ctx.stroke();
          }
        }
      } else {
        // Post-impact afterglow (980-1090ms) melts directly into the SVG Node 0 pulse ring.
        const afterT = Math.min(1, (elapsed - IGNITE_AT) / (CONVERGE_END - IGNITE_AT));
        const fade = (1 - afterT) * (1 - afterT);
        const flashR = Math.max(2, pointR * (1.8 + 2.4 * afterT));
        const flashGrad = ctx.createRadialGradient(target.x, target.y, pointR * 0.5, target.x, target.y, flashR);
        flashGrad.addColorStop(0, 'rgba(255, 228, 178, ' + (0.34 * fade).toFixed(3) + ')');
        flashGrad.addColorStop(1, 'rgba(240, 184, 102, 0)');
        ctx.globalAlpha = 1;
        ctx.fillStyle = flashGrad;
        ctx.beginPath();
        ctx.arc(target.x, target.y, flashR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // Phase 1+2 (980-2420ms): Node 0 plugs in seamlessly at full opacity, blooms pulse, pops SE label,
    // and launches the 1440ms clockwise SVG mask sweep around ring-shell on the exact same beat.
    if (elapsed >= IGNITE_AT) {
      box.dataset.wfPhase = 'sweep';
      box.style.setProperty('--wf-ink', '1');
      nodes[0].classList.add('wf-lit');
      stations[0].classList.add('wf-lit');
      if (!node0Ignited) {
        node0Ignited = true;
        pulseNode(0, 1);
      }
      if (ringShell && !ringShell.hasAttribute('mask')) {
        sweepArc.setAttribute('transform', SWEEP_CW);
        ringShell.setAttribute('mask', 'url(#wf-sweep-mask)');
      }
      const t = Math.max(0, Math.min(1, (elapsed - SWEEP_AT) / SWEEP_DUR));
      const s = easeSweep(t);
      sweepArc.setAttribute('stroke-dashoffset', (1 - s).toFixed(4));
      const angle = 0.25 * Math.PI + s * Math.PI * 2;
      spark.setAttribute(
        'transform',
        'translate(' + (300 + 164 * Math.cos(angle)).toFixed(2) + ' ' + (300 + 164 * Math.sin(angle)).toFixed(2) + ')',
      );
      spark.setAttribute('opacity', (t < 0.84 ? 1 : (1 - t) / 0.16).toFixed(3));
      if (s >= 0.22) box.classList.add('wf-inside-lit');
      if (s >= 0.25) lightStation(1, true);
      if (s >= 0.5) lightStation(2, true);
      if (s >= 0.75) lightStation(3, true);
    }
  }
  function visible() {
    return visit?.isCurrent?.() && !document.hidden && !document.querySelector('#overview.on') && !still();
  }
  // A frame that throws lands the slide at rest, so the ring is never left masked nor a forward entry pending.
  // The tour carries on once; a second fault in the same visit leaves the example still.
  function recoverFrame(error) {
    stop();
    window.deckReportSceneFault?.('workflow', 'frame', error, visit);
    if (++frameFaults > 1) cycle = false;
    cancelSummaryAnim();
    clearPulses();
    try { settle(true); }
    catch (failure) {
      window.deckReportSceneFault?.('workflow', 'recovery', failure, visit);
      cycle = false;
      park();
      fireForwardDone('failed');
    }
    wake();
  }
  // Reading a checkpoint pauses the clock. Resume from a fresh timestamp
  // on pointer leave or focus out without ticking through that whole hold.
  function needsFrame() {
    return mode === 'enter' || switchSweep || (cycle && pointed === -1 && focused === -1);
  }
  function tick() {
    frame = 0;
    if (!visible()) return;
    try {
      const t = now(),
        dt = Math.max(0, t - last);
      last = t;
      if (mode === 'enter') {
        const elapsed = t - started;
        if (elapsed < LANDING_DUR) drawLanding(elapsed);
        else settle();
      } else if (switchSweep) {
        drawSwitchSweep(t);
      } else if (cycle && pointed === -1 && focused === -1) {
        caseTime += dt;
        if (caseTime >= stops[end] + hold) change(1);
        else updateStory();
      }
    } catch (error) { recoverFrame(error); return; }
    if (!frame && needsFrame()) frame = requestAnimationFrame(tick);
  }
  function wake() {
    if (!frame && visible() && needsFrame()) {
      last = now();
      frame = requestAnimationFrame(tick);
    }
  }
  function enter(kind, context, onComplete) {
    stop();
    switchSweep = null;
    cancelSummaryAnim();
    clearPulses();
    node0Ignited = false;
    frameFaults = 0;
    visit = context;
    started = now();
    onForwardDone = typeof onComplete === 'function' ? onComplete : null;
    root.querySelector('.sf-dust').style.opacity = '0';
    box.classList.remove('wf-ready', 'wf-switch', 'wf-inside-lit');
    nodes.forEach((g) => g.classList.remove('wf-lit'));
    stations.forEach((g) => g.classList.remove('wf-lit'));
    delete box.dataset.wfPhase;
    box.style.removeProperty('--wf-ink');
    box.inert = true;
    cycle = false;
    const immediateCopy = still() || Boolean(context?.rest) || Boolean(context?.direct) || slide.hasAttribute('data-settled');
    copyDone = immediateCopy;
    if (!copyDone) {
      const expectedVisit = context;
      // Scene entry runs synchronously before networkScene.enter() claims this
      // visit's copy in dot-transitions.js. Subscribe on the next microtask so
      // deckCopy.completion(slide) binds to the current visit's live state.
      queueMicrotask(() => {
        if (visit !== expectedVisit || !visit?.isCurrent?.()) return;
        if (window.deckCopy?.pending?.(slide, expectedVisit)) {
          window.deckCopy.completion(slide).then((result) => {
            if (result !== 'completed' || visit !== expectedVisit || !visit?.isCurrent?.()) return;
            copyDone = true;
            unlockIfReady();
          });
        } else if (slide.hasAttribute('data-settled') || !window.deckCopy || expectedVisit.terminal) {
          copyDone = true;
          unlockIfReady();
        }
      });
    }
    showCase(0);
    artwork = root.filamentArtwork || [];
    root.filamentArtwork = [];
    if (ctx && kind === 'enter-collage' && artwork.length && !still()) {
      mode = 'enter';
      box.classList.add('wf-reset');
      box.dataset.wfPhase = 'converge';
      void box.offsetWidth;
      box.classList.remove('wf-reset');
      if (ringShell && sweepArc) {
        sweepArc.setAttribute('transform', SWEEP_CW);
        sweepArc.setAttribute('stroke-dashoffset', '1');
        ringShell.setAttribute('mask', 'url(#wf-sweep-mask)');
      }
      const b = root.getBoundingClientRect();
      const scale = Math.min(1.5, devicePixelRatio);
      canvas.width = Math.round(b.width * scale);
      canvas.height = Math.round(b.height * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      seOrigin = computeSeOrigin();
      drawLanding(0);
    } else settle(kind === 'enter-gap');
    wake();
  }
  function clearBoxVisualState() {
    if (ringShell) ringShell.removeAttribute('mask');
    delete box.dataset.wfPhase;
    box.classList.remove('wf-ready', 'wf-switch', 'wf-inside-lit', 'wf-reset');
    nodes.forEach((g) => g.classList.remove('wf-lit'));
    stations.forEach((g) => g.classList.remove('wf-lit'));
    box.style.removeProperty('--wf-ink');
  }
  function exit(ctx) {
    stop();
    park();
    switchSweep = null;
    cancelSummaryAnim();
    clearPulses();
    node0Ignited = false;
    onForwardDone = null;
    visit = null;
    copyDone = false;
    mode = 'inactive';
    box.inert = true;
    if (ctx && ctx.to === 2 && !ctx.direct && !ctx.rest && !still() && typeof ctx.transitionDefer === 'function') {
      ctx.transitionDefer(() => {
        if (mode === 'inactive') clearBoxVisualState();
      });
    } else {
      clearBoxVisualState();
    }
    root.querySelector('.sf-dust').style.opacity = '';
  }
  function restore(context) {
    if (context.to !== 1) {
      exit();
      return;
    }
    if (!visit) {
      enter('rest', context);
      return;
    }
    clearPulses();
    copyDone = true;
    if (mode === 'enter' || switchSweep) settle(true);
    else unlockIfReady();
    wake();
  }
  addEventListener('deck-transaction', (event) => {
    if (!visit || event.detail?.reason === 'abort' || !event.detail?.success) return;
    if (event.detail?.generation === visit.generation && visit.isCurrent?.() && slide.hasAttribute('data-settled') && !window.deckCopy?.pending?.(slide, visit)) {
      copyDone = true;
      unlockIfReady();
    }
  });
  addEventListener('deck-motion', () => {
    if (!visit) return;
    stop();
    cancelSummaryAnim();
    clearPulses();
    copyDone = true;
    settle(true);
    box.classList.remove('wf-switch');
    cycle = !still();
    showCase(example);
    wake();
  });
  addEventListener('deck-overview', () => {
    stop();
    clearPulses();
    wake();
  });
  document.addEventListener('visibilitychange', () => {
    stop();
    if (document.hidden) clearPulses();
    wake();
  });
  return {
    ownsForwardEntry: true,
    enter,
    exit,
    restore,
    snapshot,
    ready: () => mode !== 'inactive',
    state: () => ({ mode, example, stageIndex, caseTime, cycle, copyDone, sweeping: Boolean(switchSweep), pointed, focused }),
  };
};
