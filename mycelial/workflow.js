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
    caseTime = 0,
    example = 0;
  let started = 0,
    artwork = [],
    targets = [];
  // Each leg spans a quarter turn. Blocked attempts stop at the obstacle.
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
    track = $('#progress'),
    spark = $('#traveler');
  let stageIndex = -1,
    previousFill = -1,
    pointed = -1,
    focused = -1,
    pinned = -1,
    end = 2;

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
      stageIndex = k;
      nodes.forEach((g, i) => g.classList.toggle('done', i <= k));
      route.dataset.result = k < end ? 'pending' : stories[example].success ? 'success' : 'blocked';
      explain();
    }
    const travel = k === end ? 0 : hop(1 - (stops[k + 1] - caseTime) / 1120);
    const frac = (k + travel) / end;
    if (frac === previousFill) return;
    previousFill = frac;
    track.style.strokeDashoffset = 1 - frac;
    const angle = Math.PI * ((k + travel) * 0.5 - 0.75);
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
    // Keep progress and the static guide on the very same arc.
    const path = story.success ? 'M184 184 A164 164 0 1 1 184 416' : 'M184 184 A164 164 0 0 1 416 416';
    $('#track').setAttribute('d', path);
    track.setAttribute('d', path);
    $('#remaining').setAttribute(
      'd',
      story.success ? 'M184 416 A164 164 0 0 1 184 184' : 'M416 416 A164 164 0 0 1 184 184',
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
  function change(by) {
    cycle = !still();
    showCase(example + by);
    if (!still()) {
      const effect = summary.animate(
        [
          { opacity: 0, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 420, easing: 'ease-out' },
      );
      // Keep the summary in step with the CSS labels while the overview is open.
      window.deckTrackAnimations?.([effect]);
      // Only a second click during an unfinished switch needs to restart
      // its CSS animation. A normal cycle can just start a new one.
      if (box.classList.contains('wf-switch')) {
        box.classList.remove('wf-switch');
        void box.offsetWidth;
      }
      box.classList.add('wf-switch');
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
  function geometry(count, b) {
    const r = (b.width * 164) / 600;
    return Array.from({ length: count }, (_, i) => {
      const a = (2 * Math.PI * i) / count;
      return {
        x: b.left + b.width / 2 + r * Math.cos(a),
        y: b.top + b.height / 2 + r * Math.sin(a),
        r: 2.5,
        p: 1 + Math.cos(a),
        color: gold,
      };
    });
  }
  function snapshot() {
    const b = route.getBoundingClientRect();
    return { named: geometry(60, b), dust: geometry(260, b) };
  }
  root.snapshot = snapshot;
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  function park() {
    if (canvas.width !== 1) canvas.width = canvas.height = 1;
    artwork = [];
    targets = [];
  }
  function settle() {
    mode = 'rest';
    box.classList.add('wf-ready');
    box.inert = false;
    park();
  }
  function drawFlight(t) {
    const k = hop((t - 390) / 1250);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const [i, m] of artwork.entries()) {
      const index = m.angle == null ? i * 37 : Math.round((1 + m.angle / (2 * Math.PI)) * targets.length);
      const p = targets[index % targets.length];
      const u = hop((t - 120 - (m.delay || 0) * 500) / 1280);
      if (u === 1) continue;
      const arc = Math.sin(u * Math.PI) * (m.angle == null ? 1 : 0.18);
      const x = m.x + (p.x - m.x) * u + Math.sin(i * 3) * arc * 28;
      const y = m.y + (p.y - m.y) * u - arc * (16 + (i % 49));
      const size = m.size * (1 - u * 0.68);
      ctx.globalAlpha = Math.min(1, t / 210) * (1 - u * u) * 0.94;
      ctx.fillStyle = m.color;
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
    box.style.setProperty('--wf-ink', k);
  }
  function visible() {
    return visit?.isCurrent?.() && !document.hidden && !document.querySelector('#overview.on') && !still();
  }
  // Reading a checkpoint pauses the clock. Resume from a fresh timestamp
  // on pointer leave or focus out without ticking through that whole hold.
  function needsFrame() {
    return mode === 'enter' || (cycle && pointed === -1 && focused === -1);
  }
  function tick() {
    frame = 0;
    if (!visible()) return;
    const t = now(),
      dt = Math.max(0, t - last);
    last = t;
    if (mode === 'enter') {
      if (t - started < 1840) drawFlight(t - started);
      else settle();
    } else if (cycle && pointed === -1 && focused === -1) {
      caseTime += dt;
      if (caseTime >= stops[end] + hold) change(1);
      else updateStory();
    }
    if (!frame && needsFrame()) frame = requestAnimationFrame(tick);
  }
  function wake() {
    if (!frame && visible() && needsFrame()) {
      last = now();
      frame = requestAnimationFrame(tick);
    }
  }
  function enter(kind, context) {
    stop();
    visit = context;
    started = now();
    root.querySelector('.sf-dust').style.opacity = '0';
    box.classList.remove('wf-ready', 'wf-switch');
    box.style.removeProperty('--wf-ink');
    cycle = !still();
    showCase(0);
    artwork = root.filamentArtwork || [];
    root.filamentArtwork = [];
    if (ctx && kind === 'enter-collage' && artwork.length && !still()) {
      mode = 'enter';
      box.inert = true;
      const b = root.getBoundingClientRect();
      targets = geometry(260, route.getBoundingClientRect()).map((p) => ({ x: p.x - b.left, y: p.y - b.top }));
      const scale = Math.min(1.5, devicePixelRatio);
      canvas.width = Math.round(b.width * scale);
      canvas.height = Math.round(b.height * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      drawFlight(0);
    } else settle();
    wake();
  }
  function exit() {
    stop();
    park();
    visit = null;
    cycle = false;
    mode = 'inactive';
    box.inert = true;
    box.classList.remove('wf-ready', 'wf-switch');
    box.style.removeProperty('--wf-ink');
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
    if (mode === 'enter') settle();
    wake();
  }
  addEventListener('deck-motion', () => {
    if (!visit) return;
    stop();
    settle();
    box.classList.remove('wf-switch');
    cycle = !still();
    showCase(example);
    wake();
  });
  addEventListener('deck-overview', () => {
    stop();
    wake();
  });
  document.addEventListener('visibilitychange', () => {
    stop();
    wake();
  });
  return {
    enter,
    exit,
    restore,
    snapshot,
    ready: () => mode !== 'inactive',
    state: () => ({ mode, example, stageIndex, caseTime, cycle, pointed, focused }),
  };
};
