// First paint has no imports or GL dependency. Paint a handful of depth planes
// once. Let the compositor fly them while Three builds the scene.
(() => {
  const query = new URLSearchParams(location.search);
  if (['prelude', 'capture', 'nointro', 'introat', 'rt'].some(key => query.has(key))
      || (location.hash.startsWith('#/') && location.hash !== '#/mission') || matchMedia('(prefers-reduced-motion: reduce)').matches
      || !Element.prototype.animate) return;

  const root = document.createElement('div');
  root.setAttribute('aria-hidden', 'true');
  root.id = 'macro-entry';
  root.style.cssText = 'position:fixed;inset:var(--visible-top,0px) var(--visible-right,0px) var(--visible-bottom,0px) var(--visible-left,0px);overflow:hidden;pointer-events:none;z-index:0;mix-blend-mode:screen;mix-blend-mode:plus-lighter';
  document.currentScript.before(root);
  try {
    // A cold iOS load can report the 980px layout viewport (or a landscape
    // box) before the viewport settles. The dust is painted once, so an
    // upright phone falls back to its screen size.
    const phoneUpright = matchMedia('(pointer: coarse)').matches
      && Math.min(screen.width, screen.height) <= 600
      && (screen.orientation?.type ? screen.orientation.type.startsWith('portrait') : screen.height >= screen.width);
    const misread = phoneUpright && screen.width > 0 && screen.height > 0
      && (innerWidth > screen.width + 1 || innerHeight <= innerWidth);
    const viewW = misread ? screen.width : innerWidth;
    const viewH = misread ? screen.height : innerHeight;
    const portrait = viewH > viewW && viewW > 0 && viewW <= 900;
    const phone = portrait && viewW <= 620;
    const flightMs = portrait ? 4950 : 4750;
    const extraMs = phone ? 500 : 0;
    const fall = flightMs + extraMs;
    const width = Math.min(1800, Math.max(780, viewW * Math.min(devicePixelRatio, 1.4)));
    const height = Math.min(1440, width * viewH / viewW);
    const layers = [];
    let seed = 19377;
    const rand = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
    const bell = () => (rand() + rand() + rand() + rand() - 2) * 1.73;
    const smooth = value => {
      const t = Math.max(0, Math.min(1, value));
      return t * t * (3 - 2 * t);
    };
    const s5 = u => u * u * u * (10 - 15 * u + 6 * u * u);
    const e1 = u => .78 * s5(u) + .22 * (1 - Math.pow(1 - u, 3));
    // Exact y(x) for CSS cubic-bezier(x1, y1, x2, y2) via Newton-Raphson.
    function cubicBezierY(x, x1, y1, x2, y2) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      let t = x;
      for (let i = 0; i < 6; i++) {
        const mt = 1 - t;
        const bx = 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t - x;
        const dx = 3 * mt * mt * x1 + 6 * mt * t * (x2 - x1) + 3 * t * t * (1 - x2);
        if (Math.abs(dx) < 1e-6) break;
        t = Math.max(0, Math.min(1, t - bx / dx));
      }
      const mt = 1 - t;
      return 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t;
    }
    // ---- THE DESKTOP CONTACT SHIFT (Astra R1, kept by the Part-A revert) --
    // The ESM page's reviewed composition trucks the whole desktop shot left
    // and up; the canvas entry has to land on the SAME contact point or the
    // first handoff frame jumps the specimen. journey/boot/tune.js owns the
    // numbers and main.js hands them in through __macroEntry.configure() at
    // the top of the module graph, before this file paints. Until it does,
    // first paint uses the authored full-weight shift so the arrival cannot
    // move. This file stays a classic, import-free script: it never reads the
    // tuning twice, and it never invents a second copy of the rule.
    /* The authored defaults' own shift, kept in step with tune.js's DEFAULTS
       (heroLeftVw 2.40 / heroUpVh 1.70 at the eligible weight). */
    const PROVISIONAL_SHIFT = Object.freeze({ x: .024, y: .017 });
    let cfg = null;      // the resolved tuning (the DEFAULTS shape)
    let shiftOf = null;  // desktopShift(w, h, T)
    // The hero truck's displacement as frame fractions. The airborne prelude
    // rides it through the shared sky wrapper; the site and its ground do not.
    let skyShiftX = 0, skyShiftY = 0;
    /** The composition's OWN eligibility rule (tune.js isDeskComposed), so
     *  the prelude and the ESM page can never disagree about which viewports
     *  are shifted. This copy is only the pre-`configure()` provisional —
     *  once main.js hands `shiftOf` in, that is the only rule in play — but
     *  it has to be the same rule or the very first frame lands off the
     *  contact point. The 1.55 floor here was the same bug as tune.js's:
     *  `deskNarrow` landscapes belong to the composition too. */
    function eligibleDesktop(w, h) {
      return w > h && h > 560 && w / h >= 1.25;
    }
    function shiftAt(w, h) {
      const s = shiftOf
        ? shiftOf(w, h, cfg)
        : (eligibleDesktop(w, h) ? PROVISIONAL_SHIFT : null);
      if (!s) return { x: 0, y: 0 };
      return {
        x: Number.isFinite(s.x) ? s.x : 0,
        y: Number.isFinite(s.y) ? s.y : 0,
      };
    }
    const siteScale = portrait ? 1.20 : 1.26;
    const pan0X = portrait ? 1.8 : 2.6;
    const pan0Y = portrait ? -1.6 : -2.8;
    const dustScales = portrait ? [1.06, 1.14, 1.26] : [1.07, 1.17, 1.32];
    const panWeights = [.35, .72, 1.20];
    const dustRises = portrait ? [78, 116, 152] : [90, 120, 156];
    // Let the sky pass the spore through the fade and the first second.
    // Stretch only the crossing. Blend into and out of the slower rate over
    // 200 ms, so the sky keeps moving continuously through both boundaries.
    const fadeLead = .15;
    const dropMs = flightMs * fadeLead + 1000;
    function flightTime(ms) {
      if (!phone || ms <= dropMs) return ms;
      if (ms >= fall) return ms - extraMs;
      const ramp = 200;
      const blend = t => t ** 3 * (1 - .5 * t / ramp) / (ramp * ramp);
      const elapsed = ms - dropMs;
      const span = fall - dropMs - ramp;
      const weight = elapsed < ramp ? blend(elapsed)
        : fall - ms < ramp ? span - blend(fall - ms) : elapsed - ramp / 2;
      return ms - extraMs * weight / span;
    }
    // Sample once for native compositor animations. The camera and its
    // inverse on the spore must use the same keyframe offsets.
    const offsets = Array.from({ length: 61 }, (_, i) => i / 60);
    if (phone) {
      offsets.push(dropMs / fall);
      offsets.sort((a, b) => a - b);
    }
    const flight = offsets.map(offset => {
      const t = flightTime(offset * fall) / flightMs;
      return { offset, t, z: 1 - e1(t) };
    });
    function stage1Frames(scale0, panWeight) {
      return flight.map(({ offset, z }) => {
        const s = Math.pow(scale0, z);
        const tx = z * pan0X * panWeight;
        const ty = z * pan0Y * panWeight;
        return { offset, transform: `translate3d(${tx.toFixed(4)}vw,${ty.toFixed(4)}vh,0) scale(${s.toFixed(5)})` };
      });
    }

    function layer(parent, style, w, h) {
      const el = document.createElement(w ? 'canvas' : 'div');
      el.style.cssText = 'position:absolute;pointer-events:none;' + style;
      if (w) { el.width = Math.round(w); el.height = Math.round(h); }
      parent.appendChild(el);
      return el;
    }
    // The page starts the flight as it reveals it (launch()). Until then every
    // effect holds its first frame, so a slow font load cannot spend the
    // descent behind a hidden sky.
    let launched = false;
    function play(el, frames, duration, options) {
      // All flight effects start together on the document timeline. Only
      // renderAt takes control of their local times for the tuning transport.
      const anim = el.animate(frames, { duration, fill: 'both', ...options });
      if (!launched) anim.pause();
      layers.push(anim);
      return anim;
    }
    // Premultiplied amber gradients, prepainted in the plane texture. There
    // are no live blur filters, per-frame canvas clears or particle updates.
    function glow(c, x, y, radius, alpha, soft = false) {
      const g = c.createRadialGradient(x, y, 0, x, y, radius);
      const stops = soft
        ? [[0, '#ffb657de'], [.36, '#f89b42ae'], [.68, '#e78c354f'], [1, '#df802500']]
        : [[0, '#fffae7ff'], [.12, '#ffe2aaff'], [.22, '#ffc56899'], [.44, '#f9983c38'], [1, '#ec7b2200']];
      for (const [u, color] of stops) g.addColorStop(u, color);
      c.fillStyle = g;
      c.globalAlpha = alpha;
      c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    const sky = layer(root, 'inset:0');
    const air = layer(sky, 'inset:-28% -14%;background:radial-gradient(ellipse at 70% 53%,#a9581917,transparent 48%),radial-gradient(ellipse at 86% 34%,#ca762411,transparent 37%)'
      // Desktop's mid-left glow rests just left of the landed spore, clear of
      // the headline column.
      + (portrait ? ',radial-gradient(ellipse at 24% 54%,#a9581914,transparent 42%)'
        : ',radial-gradient(ellipse at 53% 55%,#a9581912,transparent 30%)'));
    play(air, [{ transform:'translate(2%,14%) scale(1.06)' }, { transform:'translate(-2%,-16%) scale(1)' }], fall, {easing:'cubic-bezier(.27,.29,.55,1)'});
    // A closed, lopsided breeze loop, sampled so linear playback stays curved.
    // It starts at rest sideways but not vertically, and never stops on both.
    function breeze(el, x, y, duration, property = 'transform') {
      const path = [];
      play(el, Array.from({ length: 25 }, (_, i) => {
        const a = i / 24 * 2 * Math.PI;
        const dx = (x * (1 - Math.cos(a))).toFixed(3) + '%';
        const dy = (y * (Math.sin(a) + .25 * Math.sin(2 * a))).toFixed(3) + '%';
        path.push(parseFloat(dx) / 100, parseFloat(dy) / 100);
        return { [property]: property === 'translate' ? dx + ' ' + dy : 'translate(' + dx + ',' + dy + ')' };
      }), duration, { iterations:Infinity });
      return { path, duration };
    }
    // `translate` composes with the descent's transform on the same wash.
    breeze(air, -1.6, 1.3, 11300, 'translate');
    const field = layer(sky, 'inset:0;transform-origin:0 0');
    field.className = 'entry-particles';
    // Each pocket has a centre and spread in viewport units, and a local
    // slope. Break up the long diagonal into currents at different depths.
    // The lead pockets clear the frame during the descent. A second,
    // sparser set drifts up from beneath as the ground approaches.
    const pockets = portrait ? [
      [[.39,.695,.18,.051,-.23], [.83,.58,.13,.06,-.3], [.79,1.14,.13,.09,.38]],
      [[.76,.81,.19,.046,-.2], [.17,1.12,.18,.065,.25], [.51,1.56,.26,.06,-.08]],
    ] : [
      [[.56,.30,.13,.075,.46], [.84,.57,.13,.067,.37], [.88,1.01,.1,.11,-.68]],
      [[.79,.38,.11,.08,.63], [.62,.86,.14,.08,-.33], [.91,1.35,.12,.12,-.54]],
    ];
    const zoomLayers = [];
    // Keep the recognisable grains, in their own plane's coordinates. The
    // 3D dust can then take over these same lights as the canvas recedes.
    const currents = [];
    const dustField = { grains: [], planes: new Float32Array(9) };
    // On a phone the three planes overlap in very little space. Thin both
    // the base grain and the passing currents at paint time. Keep a little
    // more of the upper currents so the sky reaches the top during the fall.
    const dustCount = (n, high = false) => phone ? Math.round(n * (high ? .6 : .4)) : n;
    const dustLight = phone ? .75 : 1;
    function dust(depth, count, rise, scale) {
      const zoomLayer = layer(field, 'inset:0');
      zoomLayers.push(zoomLayer);
      play(zoomLayer, stage1Frames(dustScales[depth], panWeights[depth]), fall);
      const current = layer(zoomLayer, 'inset:0');
      // Each depth loops at its own pace, nearer dust wider and quicker. The
      // loop leans against the plane's final shear (`sway`, below), back into
      // the overscan, so it never uncovers an edge the fall did not.
      // Shares of the frame, so a wide screen takes less to move as gently.
      const reach = portrait ? 1 : .65;
      currents.push(breeze(current, reach * [2.4, -3, 3.5][depth], reach * [1.6, -2, 2.5][depth], 9500 - 1650 * depth));
      const sway = [-2.4, 3.6, -4.1][depth];
      const extent = 120 + rise;
      const plane = layer(current, 'width:114%;height:' + extent + '%;left:-7%;top:-10%',
        width * scale, height * scale * extent / 110);
      plane.dataset.depth = depth;
      const c = plane.getContext('2d');
      c.globalCompositeOperation = 'lighter';
      const w = plane.width, h = plane.height;
      const paint = (x, at, radius, alpha, soft) => {
        const light = alpha * dustLight;
        glow(c, (x + .07) * w / 1.14, (at + .1) * h * 100 / extent, radius, light, soft);
        const u = x + 1.14 * sway / 100, v = at - rise / 100;
        if (u < -.04 || u > 1.04 || v < -.06 || v > (portrait ? .62 : .48)) return;
        // Select in texture space so resolution changes cannot promote
        // hundreds of faint grains as they converge behind the stem.
        if (radius * light / scale < (phone ? .96 : 1.32)) return;
        const diameter = 2 * radius * 1.14 * viewW / w;
        dustField.grains.push(u, v, soft ? -diameter : diameter, depth + light);
      };
      // Desktop grain, hushed under the headline column. `at` is the speck's
      // place down the oversized plane, in viewport units.
      const speck = (x, at, soft, quiet) => {
        const size = Math.pow(rand(), 3);
        const r = depth === 0 ? 1.35 + size * 4.7 : depth === 1 ? 1.55 + size * 6.6 : 3 + size * 16;
        const alpha = depth === 0 ? .09 + rand() * .58 : depth === 1 ? .12 + rand() * .63 : .04 + rand() * .18;
        // Soften the outermost edge of the overscan as it comes into view.
        const feather = smooth(Math.min(1.07 - x, x + .07, at + .1) / .12);
        paint(x, at, r, feather * quiet * alpha * (portrait ? .68 : .86), soft);
      };
      const deskQuiet = x => .09 + .91 * smooth((x - .27) * 3.5);
      const grains = dustCount(count);
      for (let i = 0; i < grains; i++) {
        const clustered = depth < 2 && i % 5 < (depth === 0 ? 4 : 3);
        let x, y;
        if (clustered) {
          const [cx,cy,sx,sy,slope] = pockets[depth][i % 3];
          const dx = bell() * sx;
          x = cx + dx;
          y = cy + slope * dx + bell() * sy;
        } else {
          x = rand() * 1.14 - .07;
          y = rand() * extent / 100 - .1;
        }
        // Let the low current take over as the first speckles drift past Explore.
        const lowCurrent = portrait && depth === 0 && clustered && i % 3 === 0;
        const quiet = portrait ? Math.max(lowCurrent ? .76 : 0, .23 + .77 * smooth(Math.abs(x - .5) * 3.9))
          : deskQuiet(x);
        speck(x, y, depth === 2 || (depth === 1 && !clustered && i % 3 === 0), quiet);
      }
      // Extend the current through the upper edge at first paint. The two
      // lower pockets begin one plane rise down and arrive at touchdown.
      if (!portrait && depth < 2) {
        const savedSeed = seed;
        // Undo the plane's final shear so both depths settle where authored.
        const shear = [-2.4, 3.6][depth] * 1.14 / 100;
        for (const [currentSeed, cx, cy, sx, sy, slope, count, lift] of [
          [1733, .67, .13, .20,  .095, -.18, depth ? 40 : 92, 0],
          [3301, .53, .31, .095, .065, -.24, depth ? 44 : 120, rise / 100],
          [4421, .43, .21, .075, .060,  .30, depth ? 24 : 66, rise / 100],
        ]) {
          seed = currentSeed + depth;
          for (let i = 0; i < count; i++) {
            const dx = bell() * sx;
            const x = cx + dx;
            const y = cy + slope * dx + bell() * sy;
            speck(x - shear, y + lift, depth === 1 && i % 3 === 0, deskQuiet(x));
          }
        }
        seed = savedSeed;
      }
      // On phones the spore crosses the centre of the field.
      // Let loose currents pass above it and to its left from
      // the first frame. Paint into the moving planes so they share their
      // drift and pullback. The plane ends its climb `rise` viewport-percent
      // higher. The lifted currents wait that far below and arrive above the
      // black horizon for however long the scene takes to load.
      if (portrait && depth < 2) {
        const savedSeed = seed;
        const cy = .55 - .06 * smooth((viewH / viewW - 1.75) / .55);
        for (const [currentSeed, cx, sx, centre, spread, slope, lift, count] of [
          // Extend the edge currents past the top of the initial crop.
          // Overlap their tails with the currents that rise into view
          // so there is no gap as the camera passes the first pockets.
          [2671, .19, .16, .28, .235, -.28, 0,          depth ? 56 : 126],
          [3673, .81, .16, .29, .240,  .28, 0,          depth ? 58 : 130],
          [8719, .18, .16, .12, .147,  .24, rise / 100, depth ? 34 : 76],
          [9721, .80, .15, .12, .152, -.27, rise / 100, depth ? 36 : 80],
          [7243, .45 + depth * .1, .134, cy,  .037, .32, 0,          depth ? 17 : 46],
          [9151, .45 + depth * .1, .17,  .53, .055, .12, rise / 100, depth ? 30 : 80],
          [5413, .15, .10, .57, .08, -.2, 0,          depth ? 22 : 64],
          [6121, .16, .10, .42, .09,  .2, rise / 100, depth ? 26 : 70],
        ]) {
          seed = currentSeed + depth;
          const high = centre < .3;
          const grains = dustCount(count, high);
          for (let i = 0; i < grains; i++) {
            const dx = bell() * sx;
            const x = cx + dx;
            const y = centre + dx * slope + bell() * spread + depth * .026;
            // Both the departing and arriving currents cross the phone
            // title. Keep their grain fine and taper the light towards
            // the text while leaving the edges of the sky in motion.
            const radius = (depth ? 2 : 1.4) + rand() ** 2 * 4.2;
            const edge = smooth(Math.min(1.07 - x, x + .07) / .12);
            const alpha = high
              ? (.24 + rand() * .46) * (.35 + .65 * smooth(Math.abs(x - .5) * 3.2))
              : (.12 + rand() * .5) * smooth((y - centre + .14) / .12);
            paint(x, y + lift, radius, alpha * edge);
          }
        }
        seed = savedSeed;
      }
      // Follow the camera through the last part of the fall, then coast
      // gently to a stop. A little lateral shear separates the currents.
      const move = t => 'translate3d(' + (sway * (2*t-1)) + '%,-' + (100 * rise * t / extent) + '%,0)';
      const coast = .69 * (flightMs + 290);
      const travel = phone ? offsets.map(offset => {
        const t = flightTime(offset * (fall + 290)) / coast;
        const u = t <= 1 ? .8 * t : .8 + .2 * cubicBezierY((t - 1) * .69 / .31, .27, .49, .59, .97);
        return { offset, transform: move(u) };
      }) : [
        { transform:move(0) },
        { transform:move(.8), offset:.69, easing:'cubic-bezier(.27,.49,.59,.97)' },
        { transform:move(1) },
      ];
      play(plane, travel, fall + 290);
      play(plane, [{opacity:.82}, {opacity:1}], 2000 + depth * 740, { iterations:Infinity, direction:'alternate' });

    }
    dust(0, portrait ? 490 : 1020, dustRises[0], .88);
    dust(1, portrait ? 214 : 450, dustRises[1], .72);
    dust(2, portrait ? 35 : 74, dustRises[2], .45);

    // The descent is over, but each plane still rides its own breeze.
    // Sample its actual compositor keyframes, including a late arrival or
    // a rewind, without reading layout or iterating over individual flecks.
    function projectDust(dx, dy, scale) {
      const ms = time();
      const { planes } = dustField;
      for (let d = 0; d < currents.length; d++) {
        const { path, duration } = currents[d];
        const tick = (ms % duration) / duration * 24;
        const i = 2 * Math.floor(tick), f = tick % 1;
        const bx = path[i] + (path[i + 2] - path[i]) * f;
        const by = path[i + 1] + (path[i + 3] - path[i + 1]) * f;
        planes[3 * d] = dx - skyShiftX + bx * scale;
        planes[3 * d + 1] = dy - skyShiftY + by * scale;
        planes[3 * d + 2] = scale;
      }
    }

    // Within this additive overlay black erases only our own atmosphere.
    // The soft edge rides with the ground, behind the roots and in front
    // of every airborne layer. It stays opaque when the texture fades.
    const horizon = layer(root, 'left:0;right:0;height:112vh;margin-top:-8vh;background:linear-gradient(transparent,#000 7%)');
    horizon.className = 'entry-horizon';
    const site = layer(root, 'width:0;height:0');
    // Provisional desktop framing before configure() runs: the authored
    // full-weight shift, so the first paint already matches the ESM page's
    // composition and the arrival cannot jump the specimen.
    const provisional = shiftAt(viewW, viewH);
    let landingX = portrait ? .5 : .69 - provisional.x;
    let landingY = portrait ? .69 : .5 - provisional.y;
    let frozenContact = null;
    let zoomText, exchangeAnimations;
    let rootsSnapshot = null;
    let fontsSettled = !document.fonts || document.fonts.status === 'loaded';
    let observer;
    let released = false, gone = false, parked = false, armed = false, dismissing = false;
    // Set while the tuning transport holds the entry's animations (see
    // sampleFlight/visibility): a parked frame is not resumed by a tab flip.
    let scrubbing = false;
    /* WHETHER AN EXIT MAY DESTROY THE ENTRY (Astra R2; audit B1/B7).
       A bare `/` runs unscrubbed, so once its flight is handed over there is
       nothing left that can ask for an earlier frame and it may DISPOSE. The
       ?tune=1 panel is a scrubber over the same flight, so its exit PARKS —
       the transport can always be dragged backward into frames a retirement
       would have zeroed (V1). This is a LIVE BOOLEAN set by the page, not a
       URL test and not a probe function: the URL already decides it, and a
       probe is a second answer that can be missing, false, or a string in
       the wrong hands (the `preludeAbandon(reason)` bug was exactly that). */
    let retainOnExit = false;
    function setRetainOnExit(on) { retainOnExit = !!on; }
    /* The entry's authored flight, published so the transport reads THESE
       numbers rather than keeping a second copy of them (see §2 of the
       elegance plan: `fall` and the 1200 ms gather are the entry's own). */
    const gatherMs = 1200;
    const settleMs = 980;
    const releaseMs = fall + gatherMs;
    /* The post-release growth span. It belongs to the PAGE (main.js derives
       it from T.growthDur) and is only ever handed in through grow(); until
       it is, applyGrow() falls back to the authored 5.775 s span. */
    let growSpan = 0;
    const spanOf = span => (Number.isFinite(span) && span > 0 ? span
      : (growSpan > 0 ? growSpan : DEFAULT_GROUND_SPAN));
    function snapshotContact(frame) {
      const w = frame?.width > 0 ? frame.width : (innerWidth || 1);
      const h = frame?.height > 0 ? frame.height : (innerHeight || 1);
      const left = Number.isFinite(frame?.left) ? frame.left : 0;
      const top = Number.isFinite(frame?.top) ? frame.top : 0;
      const px = left + landingX * w;
      const py = top + landingY * h;
      return Object.freeze({ x: landingX, y: landingY, px, py, w, h });
    }
    // The hero truck moves the airborne prelude with the specimen: `sky` is
    // the shared outer wrapper for the air wash and the dust field, so one
    // transform carries both and their own animations are untouched. The
    // dust's post-release anchor math and the zoom pivots below are written
    // in this wrapper's local coordinates.
    function applySkyShift() {
      sky.style.transform = skyShiftX || skyShiftY
        ? 'translate3d(' + (-100 * skyShiftX).toFixed(4) + '%,'
          + (-100 * skyShiftY).toFixed(4) + '%,0)'
        : '';
    }
    // A late module or font must not move ground already in the frame.
    const GROUND_IN = fall * .42;
    let approaching = false;
    function lockApproach(ms) {
      if (approaching || ms < GROUND_IN) return;
      approaching = true;
      // The compositor may have crossed the threshold while JS was busy.
      // Freeze the contact already on screen before applying any late layout.
      if (!frozenContact) frozenContact = snapshotContact(root.getBoundingClientRect());
    }
    function configure(T, shift) {
      cfg = T && typeof T === 'object' ? T : null;
      shiftOf = typeof shift === 'function' ? shift : null;
      if (gone) return;
      lockApproach(time());
      // Desktop tuning can arrive after the phone exchange has started.
      // Keep the landing measured before the text moved.
      if (!released && !approaching && !zoomText) frozenContact = null;
      position(false);
    }
    // On a second measurement the flight already translates the headline
    // and the growth pose translates Explore. Read their layout positions
    // without pausing the animations or adding the previous offset again.
    function openingOffset(element) {
      if (!zoomText) return 0;
      const transform = getComputedStyle(element).transform;
      return transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42;
    }
    // Both the reveal and the spore use the visible artwork. The live rail
    // can replace the shell while either the fonts or the browser bars settle.
    function phoneGap() {
      const button = document.querySelector('.ui .hero-cue');
      const cue = button?.querySelector('.hero-cue-word')?.getBoundingClientRect();
      const nav = (document.querySelector('.j-rail:not(.j-rail-preboot) .j-rail-slot[data-chapter="equip"] .j-sym')
        || document.querySelector('.j-rail-slot[data-chapter="equip"] .j-sym'))?.getBoundingClientRect();
      if (!cue?.height || !nav?.height) return null;
      const cueOffset = openingOffset(button);
      const top = cue.bottom - cueOffset;
      return nav.top > top ? { top, bottom: nav.top, cueOffset } : null;
    }
    const isNarrow = frame => frame.height > frame.width && frame.width <= 900;
    let lastOpening;
    function layoutReady() {
      const frame = root.getBoundingClientRect();
      const gap = isNarrow(frame) ? phoneGap() : null;
      if (!frame.width || !frame.height || (isNarrow(frame) && !gap)) {
        lastOpening = null;
        return false;
      }
      const sample = [frame.width, frame.height, frame.top, gap?.top ?? 0, gap?.bottom ?? 0];
      const pair = phone && pairLayout(frame, gap);
      if (pair) sample.push(pair.firstSpore, pair.lastSpore, pair.titleTop);
      const stable = lastOpening?.length === sample.length && sample.every((n, i) => Math.abs(n - lastOpening[i]) < .5);
      lastOpening = sample;
      return !!stable;
    }
    function position(reproject = false, copyChanged = false) {
      if (gone) return;
      const ms = time();
      lockApproach(ms);
      const frame = root.getBoundingClientRect();
      if (!(frame.width > 0 && frame.height > 0)) return;
      const narrow = isNarrow(frame);
      if (zoomText && (!narrow || frame.width > 620)) {
        finishOpeningCopy();
        motion.effect.setKeyframes(route);
      }
      const resized = !frozenContact
        || Math.abs(frame.width - frozenContact.w) > .5
        || Math.abs(frame.height - frozenContact.h) > .5;
      if (released) {
        if (reproject && resized && frozenContact) {
          frozenContact = Object.freeze({
            x: frozenContact.x,
            y: frozenContact.y,
            px: frame.left + frozenContact.x * frame.width,
            py: frame.top + frozenContact.y * frame.height,
            w: frame.width,
            h: frame.height,
          });
        }
        return;
      }
      const reflow = copyChanged && zoomText && !approaching;
      if (frozenContact && !(reproject && resized) && !reflow) return;
      let measured = !narrow;
      let pair;
      const shift = shiftAt(frame.width, frame.height);
      skyShiftX = shift.x;
      skyShiftY = shift.y;
      applySkyShift();
      landingY = narrow ? .69 : .5 - shift.y;
      if (narrow) {
        const gap = phoneGap();
        if (gap) {
          // On phones the initial lower edge of the copy becomes the spore
          // centre. On tablets keep the existing gap between Explore and rail.
          pair = phone && pairLayout(frame, gap);
          const contactY = pair ? pair.lastSpore - pair.foot : (gap.top + gap.bottom) / 2 + 4;
          landingY = (contactY - frame.top) / frame.height;
          measured = true;
        }
      }
      landingX = narrow ? .5 : .69 - shift.x;
      const originX = (landingX * 100) + '%';
      const originY = (landingY * 100) + '%';
      // The dust planes sit inside the shifted sky wrapper, so their scale
      // pivot is the landing in WRAPPER-LOCAL fractions — the landing minus
      // the wrapper's own offset. `site` and `horizon` are root-level and
      // keep the unshifted value; shifting those too would move the ground
      // twice.
      const dustOrigin = ((landingX + skyShiftX) * 100) + '% '
        + ((landingY + skyShiftY) * 100) + '%';
      for (const zl of zoomLayers) zl.style.transformOrigin = dustOrigin;
      site.style.left = originX;
      horizon.style.top = site.style.top = originY;
      if (approaching || (measured && fontsSettled && (!narrow || launched))) {
        frozenContact = snapshotContact(frame);
      }
      if (zoomText && pair && ms < fall) exchange(frame, pair);
    }
    const onResize = () => position(true);
    const onLayout = () => position(false);
    const stage = document.getElementById('stage');
    let grain;
    // Once the macro entry has claimed the stage, the CSS bloom must
    // never run again, including on an early exit or a transport rewind.
    function parkStage() {
      stage.style.animation = 'none';
      document.body.classList.add('macro-stage-parked');
      stage.style.removeProperty('opacity');
    }
    function releaseStage(opacity) {
      stage.style.animation = 'none';
      stage.style.opacity = String(opacity);
      document.body.classList.remove('macro-stage-parked');
    }
    function layout(hero) {
      // The ungraded warm-up draw must never replace the opening sky.
      // Let the first graded frames emerge on the actual growth clock.
      parkStage();
      grain = document.querySelector('.grain');
      if (grain) grain.style.opacity = '.017';
      position(false);
      if (typeof ResizeObserver === 'function') {
        observer = new ResizeObserver(entries => {
          const rootChanged = entries.some(entry => entry.target === root);
          // The visible height can settle one frame after a phone resize.
          // The hero's padding then moves the title without resizing the text.
          const copyChanged = entries.some(entry => entry.target !== root);
          position(rootChanged, copyChanged);
        });
        observer.observe(root);
        observer.observe(hero);
        if (phone) hero.querySelectorAll('h1, .sub').forEach(element => observer.observe(element));
      }
      document.fonts?.ready.then(() => { fontsSettled = true; onLayout(); });
    }
    // Scattered grains give the approaching ground a shallow, uneven edge.
    // Keep this unlit surface separate from the living filaments.
    const cameraRig = layer(site, 'width:0;height:0');
    play(cameraRig, stage1Frames(siteScale, 1), fall);
    const soil = layer(cameraRig, 'width:0;height:0');
    soil.className = 'entry-soil';
    const bedWidth = portrait ? 137 : 76;
    const bed = layer(soil, 'width:' + bedWidth + 'vw'
      + ';height:auto;transform:translate(-50%,-50%)', 1280, 320);
    const earth = bed.getContext('2d');
    earth.translate(640, 160);
    const skySeed = seed;
    seed = 26753;
    function ridge(x, z) {
      return 4 + z + Math.sin(x / 88 + z * .024) * 7
        + Math.sin(x / 35 - z * .03) * 3 + Math.sin(x / 13 + z * .11) * 1.4;
    }
    // Astra R1 pixel lock: ridge(0, 0) is 4 bed-px, so the visible contact
    // sits ~3.4 px below the nominal anchor at 1440. Measure the whole
    // profile from the soil's own surface at x = 0 instead — consistently
    // across soil, clip, threads, contact and mover. Portrait keeps its
    // authored offset: that composition was never measured against 4.
    const ridgeBase = portrait ? 0 : ridge(0, 0);
    const ridgeAt = (x, z) => ridge(x, z) - ridgeBase;
    const shade = earth.createLinearGradient(0, -12, 0, 106);
    shade.addColorStop(0, '#9c673347');
    shade.addColorStop(.24, '#6d422125');
    shade.addColorStop(1, '#46260e00');
    earth.fillStyle = shade;
    earth.beginPath();
    for (let x = -640; x <= 640; x += 2) earth.lineTo(x, ridgeAt(x, 0) + bell() * 1.4);
    earth.lineTo(640, 120);
    earth.lineTo(-640, 120);
    earth.fill();
    earth.fillStyle = '#d59a53';
    for (let i = 0; i < 5100; i++) {
      const x = rand() * 1280 - 640;
      const z = rand() ** 2 * 103;
      const y = ridgeAt(x, z) + bell() * (1.7 + z * .04);
      const size = .65 + rand() ** 4 * 2.5;
      earth.globalAlpha = (.08 + rand() ** 3 * .55) * (1 - z / 103);
      earth.fillRect(x, y, size * (1.1 + z * .045), size * .72);
    }
    // Feather the ground into darkness well before the copy.
    earth.globalAlpha = 1;
    earth.globalCompositeOperation = 'destination-in';
    const edge = earth.createLinearGradient(-640, 0, 640, 0);
    for (const [at, color] of [[0,'#0000'], [.36,'#000'], [.64,'#000'], [1,'#0000']]) edge.addColorStop(at,color);
    earth.fillStyle = edge;
    earth.fillRect(-640,-160,1280,320);
    seed = skySeed;
    const approach = {delay:GROUND_IN, easing:'cubic-bezier(.27,.37,.58,.96)'};
    function approachGround(plane, direction = 1) {
      play(plane, [{transform:'translateY(' + 58 * direction + 'vh)'}, {transform:'translateY(0)'}],
        fall * .58, approach);
    }
    const horizonFrames = Array.from({ length: 41 }, (_, i) => {
      const v = i / 40;
      const u = .42 + .58 * v;
      const z = 1 - e1(flightTime(u * fall) / flightMs);
      const panY = z * pan0Y;
      const sSite = Math.pow(siteScale, z);
      const approachY = 58 * (1 - cubicBezierY(v, .27, .37, .58, .96));
      return { transform: `translateY(${(panY + sSite * approachY).toFixed(4)}vh)` };
    });
    play(horizon, horizonFrames, fall * .58, { delay: GROUND_IN });
    // Keep the horizon and soil on the spore's native flight clock. A busy
    // main thread can miss every callback between approach and touchdown.
    // With linear x this curve is the same 700 ms smoothstep as before.
    play(horizon, [{opacity:0}, {opacity:1}], 700,
      {delay:GROUND_IN, easing:'cubic-bezier(.333333,0,.666667,1)'});
    approachGround(soil);
    const approachMs = fall * .44;
    const soilMs = approachMs + 1120;
    play(soil, [{opacity:0}, {offset:approachMs / soilMs, opacity:.78, easing:'ease-out'}, {opacity:.39}],
      soilMs, {delay:fall - approachMs});
    const ground = layer(cameraRig, 'width:0;height:0');
    const threadWidth = portrait ? 124 : 77;
    // Convert the exact earth profile into filament canvas coordinates.
    // The topmost threads skim it while the later branches descend.
    const ratio = (threadWidth / 1660) / (bedWidth / 1280);
    const surface = x => ridgeAt(x * ratio, 0) / ratio;
    // The branch clock follows distance along each fibre. A side shoot
    // starts only once the parent's tip has actually passed its junction.
    ground.className = 'entry-roots';
    const w = portrait ? 1240 : 1660;
    const threads = layer(ground, 'width:' + threadWidth + 'vw;height:auto;transform:translate(-50%,-10%)',
      w, w * 320 / 1660);
    const pen = threads.getContext('2d');
    pen.scale(w / 1660, threads.height / 320);
    pen.translate(830, 32);
    pen.lineCap = pen.lineJoin = 'round';
    pen.globalCompositeOperation = 'lighter';
    pen.beginPath();
    for (let x = -830; x <= 830; x += 2) pen.lineTo(x, surface(x));
    pen.lineTo(830,288);
    pen.lineTo(-830,288);
    pen.clip();
    // Reuse a single speck of warm light at the growing tips and junctions.
    const ember = document.createElement('canvas');
    ember.width = ember.height = 32;
    glow(ember.getContext('2d'), 16, 16, 16, 1);
    const paths = [];
    let lastArrival = 0;
    seed = 80051;
    function sprout(side, reach, slope, delay, duration, strength) {
      function growThread(x, y, heading, length, order, start, span) {
        const path = [[x,y]];
        const arrival = [0];
        const step = order === 0 ? 5 : 3.5;
        let velocity = heading;
        // A persistent direction produces soft bends, with short, finer
        // changes of direction at the ends. Stay beneath the same ridge.
        for (let d = 0; d < length && x < 820 && y < 264; d += step) {
          velocity += (heading - velocity) * .14 + bell() * (.089 + .038 * order);
          x += step * (.72 + rand() * .52);
          const roof = surface(side * x) + 1.6;
          y += step * velocity;
          if (y < roof) { y = roof; velocity = .05 + rand() * .16; }
          const [prevX, prevY] = path[path.length - 1];
          arrival.push(arrival[arrival.length - 1] + Math.hypot(x - prevX, y - prevY));
          path.push([x, y]);
        }
        if (path.length < 4) return;
        const distance = arrival[arrival.length - 1];
        // Vary the speed gently within each shoot, without stopping at forks.
        for (let i = 0; i < path.length; i++) {
          const u = arrival[i] / distance;
          arrival[i] = start + span * (u + .038 * Math.sin(u * 2 * Math.PI));
        }
        lastArrival = Math.max(lastArrival, start + span);
        const ink = pen.createLinearGradient(side * path[0][0], 0, side * x, 0);
        ink.addColorStop(0, order ? '#ffce80' : '#ffe4ad');
        ink.addColorStop(.52, '#ef9d4bbd');
        ink.addColorStop(1, '#e58d3200');
        const light = strength * [1,.61,.38][order] * (1 - path[0][0] / 830);
        paths.push({path, side, light, arrival, ink, order});
        if (order === 2) return;
        const forks = order ? 3 : 8;
        for (let i = 0; i < forks; i++) {
          const t = .06 + .78 * (i + rand()) / forks;
          const fork = Math.floor(t * (path.length - 1));
          const [fx,fy] = path[fork];
          const turn = (i % 2 ? -1 : 1) * (.13 + rand() * .49);
          const childLength = length * (.14 + rand() * .33) * (1 - t);
          growThread(fx, fy, heading * .68 + turn, childLength, order + 1,
            arrival[fork] + 35 + rand() * 85, 95 + childLength * (2.9 + rand() * 1.7));
        }
      }
      growThread(0, surface(0), slope, reach, 0, delay, duration);
    }
    sprout(-1, 675, .085, 45, 2020, .94);
    sprout( 1, 520, .16, 158, 1580, .91);
    sprout( 1, 780, .056, 305, 2300, .72);
    sprout(-1, 400, .32, 465, 1670, .8);
    sprout( 1, 290, .43, 560, 1540, .74);
    sprout(-1, 250, .55, 688, 1700, .64);
    sprout(-1, 740, .17, 830, 2460, .59);
    sprout( 1, 575, .29, 970, 2210, .58);
    play(ground, [{opacity:0}, {opacity:1}], 235, {delay:fall, fill:'backwards'});
    const clock = play(ground, [{opacity:1}, {opacity:.78}, {opacity:1}], 3680,
      {delay:fall + 1300, iterations:Infinity, easing:'ease-in-out', fill:'forwards'});

    function paintThreads(age) {
      pen.clearRect(-830, -32, 1660, 320);
      // The first tips borrow the spore's light at the contact point. Keep
      // it on the clipped root canvas so it travels and fades with the roots.
      if (age > 0) {
        const press = smooth(age / settleMs);
        const reach = (portrait ? 1.35 : 1) * (18 + 104 * press);
        pen.globalAlpha = smooth(age / 170) * (.93 - .19 * press);
        pen.drawImage(ember, -reach, surface(0) - .42 * reach, 2 * reach, .90 * reach);
      }
      for (const {path, side, light, arrival, ink, order} of paths) {
        if (age <= arrival[0]) continue;
        const intensity = light * smooth((age - arrival[0]) / 95);
        pen.strokeStyle = ink;
        pen.beginPath();
        pen.moveTo(side * path[0][0], path[0][1]);
        let i = 1;
        for (; i < path.length && arrival[i] <= age; i++) {
          const [x,y] = path[i];
          pen.lineTo(side*x, y);
          if (i % 7 === 4) {
            pen.globalAlpha = intensity * .54 * (1 - i / path.length) * smooth((age - arrival[i]) / 110);
            pen.drawImage(ember, side*x - 4, y - 4, 8, 8);
          }
        }
        // Interpolate within the last segment, even on high-refresh screens.
        if (i < path.length) {
          const t = (age - arrival[i-1]) / (arrival[i] - arrival[i-1]);
          const [ax,ay] = path[i-1], [bx,by] = path[i];
          const x = side * (ax + (bx-ax)*t), y = ay + (by-ay)*t;
          pen.lineTo(x, y);
          pen.globalAlpha = intensity * .62 * (1 - (i-1+t) / (path.length-1));
          const r = order ? 4 : 9;
          pen.drawImage(ember, x-r, y-r, 2*r, 2*r);
        }
        pen.globalAlpha = .075 * intensity;
        pen.lineWidth = order ? 3 : 6;
        pen.stroke();
        pen.globalAlpha = intensity;
        pen.lineWidth = order === 0 ? 1.7 : order === 1 ? 1.05 : .72;
        pen.stroke();
      }
    }

    // Trace the same ridge as the soil and roots, once. The clip rises with
    // the earth. Its inverse translation keeps the flight in camera space.
    // Only the growing filaments can now throw light below the surface.
    const toVw = x => (x * bedWidth / 1280).toFixed(4) + 'vw';
    // Foreshortened warm golden-amber subsurface swell on the soil plane that
    // breathes smoothly outward from the sunken spore without white blow-out.
    const soilPulse = layer(cameraRig, 'width:' + (portrait ? 132 : 96) + 'vw;height:' + (portrait ? 46 : 34)
      + 'vw;left:0;top:' + toVw(ridgeAt(0, 0)) + ';transform:translate(-50%,-50%) scale(.12)'
      + ';background:radial-gradient(ellipse 26% 28% at 50% 50%,rgba(255,214,126,.46) 0%,rgba(240,154,48,.30) 38%,rgba(204,108,22,.10) 72%,rgba(140,60,8,0) 100%),'
      + 'radial-gradient(closest-side at 50% 50%,rgba(232,144,44,.32) 0%,rgba(198,106,24,.19) 32%,rgba(148,68,12,.08) 60%,rgba(96,38,6,0) 92%)');
    soilPulse.style.setProperty('opacity', '0');
    soilPulse.className = 'entry-soil-pulse';
    const edgePoints = ['-100vw -150vh', '100vw -150vh'];
    for (let x = 640; x >= -640; x -= 8) edgePoints.push(toVw(x) + ' ' + toVw(ridgeAt(x, 0)));
    const ridgeClip = layer(cameraRig, 'width:1px;height:1px;clip-path:polygon(' + edgePoints.join(',') + ')');
    ridgeClip.className = 'entry-above-ground';
    approachGround(ridgeClip);
    // The light and spore share the ridge clip. Only the light waits for impact.
    const above = layer(ridgeClip, 'width:0;height:0;top:' + toVw(ridgeAt(0, 0)));
    const contact = layer(above, 'width:0;height:0');
    const focus = layer(contact, 'width:38vmin;height:15vmin;transform:translate(-50%,-50%);background:radial-gradient(ellipse,#ffe2a994,#ffb74752 5%,#f2832120 23%,transparent 69%)');
    play(contact, [{opacity:0}, {opacity:1}], 235, {delay:fall, fill:'backwards'});
    play(focus, [{transform:'translate(-50%,-50%) scale(.09)'}, {transform:'translate(-50%,-50%) scale(1)'}],
      1050, {delay:fall, easing:'ease-out'});
    play(focus, [{opacity:.64}, {offset:.32,opacity:1}, {offset:.74,opacity:.5}, {opacity:.64}],
      3040, {delay:fall, iterations:Infinity, easing:'ease-in-out'});

    const spark = layer(ridgeClip, 'width:0;height:0;transform-origin:0 ' + toVw(ridgeAt(0, 0)));
    approachGround(spark, -1);
    // At its final tilt the lower rim sits .44 diameters below centre.
    const mover = layer(spark, 'width:0;height:0;--diameter:clamp(9px,1.35vmin,18px);transform-origin:0 calc(var(--diameter) * .44);top:calc('
      + toVw(ridgeAt(0, 0)) + ' - var(--diameter) * .44)');
    const aura = layer(mover, 'width:clamp(128px,23vmin,300px);aspect-ratio:1;background:radial-gradient(closest-side,#ffd16d90,#ffad403d 13%,#ef852417 42%,transparent)');
    aura.className = 'entry-aura';
    const kernel = layer(mover, 'width:0;height:0');
    const spore = layer(kernel, 'width:var(--diameter);aspect-ratio:1;transform:translate(-50%,-50%);border-radius:48% 52% 47% 54%;box-shadow:0 0 7px #ffbd52,0 0 21px #ff981754;overflow:hidden', 80, 80);
    const c = spore.getContext('2d');
    const core = c.createRadialGradient(25, 20, 2, 40, 40, 40);
    ['#fffdf1','#ffdc8c','#db8733','#97501a','#ffde8a','#fff2c3'].forEach((col,i) =>
      core.addColorStop([0,.31,.57,.79,.92,1][i], col));
    c.fillStyle = core;
    c.fillRect(0,0,80,80);
    for (let i=0;i<115;i++) glow(c,rand()*80,rand()*80,rand()*8,.6);
    play(spore,[{transform:'translate(-50%,-50%) rotate(-32deg) scaleX(.79)'},
      {transform:'translate(-50%,-50%) rotate(53deg) scaleX(.98)'},
      {transform:'translate(-50%,-50%) rotate(133deg) scaleX(.76)'}], fall);
    // Two unequal breaths, with the surrounding light following the core.
    // Keep breathing through a slow scene load.
    // Lengthen the pulse with the crossing, keeping its opening peak
    // fixed so the next breath still blooms just after touchdown.
    const pulseMs = 4620 + extraMs;
    const breaths = [[0,0], [.17 * 4620 / pulseMs,1], [.47,.08], [.68,.82], [1,0]];
    const breathe = (el, delay, pose) => play(el, breaths.map(([offset, u]) => ({
      offset, easing:'ease-in-out', ...pose(u),
    })), pulseMs, {delay, iterations:Infinity});
    breathe(kernel, 0, u => ({opacity:.83 + .17*u, transform:'scale(' + (.97 + .065*u) + ')'}));
    breathe(aura, 165, u => ({
      opacity:.62 + .36*u,
      transform:'translate(-50%,-50%) scale(' + (.82 + .32*u) + ')',
    }));
    const route = Array.from({length:61}, (_,i) => {
      const t = i / 60;
      // Ease out of the wind into a downward glide. The last oscillation
      // otherwise pulls the spore up and sideways as the ridge reaches it.
      const damp = Math.sin(t * Math.PI);
      const x = damp * 3.6 * Math.sin(7.7 * t + .7) * (portrait ? 1.15 : 1) * (1 - smooth((t - .78) / .22));
      const wind = Math.sin(10 * t + .9);
      const y = damp * 2.35 * (wind + (damp - wind) * smooth((t - .72) / .18)) * (portrait ? .58 : 1);
      return { transform:'translate3d(' + x.toFixed(4) + 'vw,' + (-y).toFixed(4) + 'vh,0)' };
    });
    const motion = play(mover, route, fall);
    // Let the lower rim take the weight as the first threads spread beneath it.
    play(mover, [
      {opacity:1, scale:'1', translate:'0px'},
      {opacity:.76, scale:'1 .58', translate:'0 calc(var(--diameter) * .10)'},
    ], settleMs, {delay:fall, fill:'forwards', easing:'cubic-bezier(.25,0,.38,1)'});
    let finalTime = 0;
    // `parked` (declared with the frame-state block above) is not `gone`: a
    // parked entry keeps every layer, path, handle and backing store so any
    // earlier frame can still be evaluated (B1); only a DISPOSED one has lost
    // them for good.
    const time = () => (gone || parked) ? finalTime : Math.max(0, clock.currentTime || 0);
    position(false);
    let rootAge = 0, rootFrame, lastFrame = null;
    const schedule = callback => { rootFrame = requestAnimationFrame(callback); };
    function frameStep(now) {
      const dt = document.hidden || lastFrame == null ? 0 : Math.min(32, Math.max(0, now - lastFrame));
      lastFrame = now;
      return dt;
    }
    // Only the growing threads need painted time. Never skip their first
    // strokes if a long frame spans the landing.
    function traceRoots(now) {
      if (released || gone || parked || scrubbing || dismissing) return;
      const ms = time(), dt = frameStep(now);
      lockApproach(ms);
      if (ms >= fall) {
        const age = Math.min(lastArrival, rootAge + dt, ms - fall);
        if (age > rootAge) {
          rootAge = age;
          paintThreads(rootAge);
        }
      }
      if (rootAge < lastArrival) schedule(traceRoots);
    }
    schedule(traceRoots);
    function endTrace() {
      cancelAnimationFrame(rootFrame);
    }
    // This script runs even when a required module never arrives. Count
    // foreground time only, and keep loading behind the recovery links.
    let recoveryTimer, visibleSince, remainingMs = fall + 7000;
    // Only one-shot milestones can extend the wait. The looping spore
    // animation cannot keep a stalled module or renderer looking healthy.
    function startupProgress() {
      if (remainingMs <= 0) return;
      if (visibleSince != null) {
        remainingMs -= performance.now() - visibleSince;
        clearTimeout(recoveryTimer);
        visibleSince = null;
      }
      remainingMs = Math.max(remainingMs, 8000);
      watchStartup();
    }
    function watchStartup() {
      if (remainingMs <= 0) return;
      if (document.hidden) {
        clearTimeout(recoveryTimer);
        if (visibleSince != null) remainingMs = Math.max(1, remainingMs - (performance.now() - visibleSince));
        visibleSince = null;
      } else if (visibleSince == null) {
        visibleSince = performance.now();
        recoveryTimer = setTimeout(() => {
          remainingMs = 0;
          if (!document.querySelector('[role="status"] a[href="./static/"]')) window.__runtimeLoadFailed?.(true);
        }, remainingMs);
      }
    }
    function clearStartupWatch() {
      remainingMs = 0;
      clearTimeout(recoveryTimer);
      document.querySelector('#runtime-load-failure[data-slow]')?.remove();
    }
    /* PARK / DISPOSE — TWO OPERATIONS, NOT ONE (Astra R2; audit B1).
       The tuning transport drags `grow()` BACKWARD across the handoff, and
       after a destructive retirement there is no canvas, no path and no
       animation handle left to draw the frame it scrubs back into. So the
       two jobs are separated:

         park()     hide the entry and stop advancing it, but RETAIN every
                    canvas, path, animation handle and snapshot. Nothing is
                    cancelled and no backing store is zeroed, so `sampleFlight`
                    and `renderAt` can still evaluate any earlier frame.
         dispose()  the irreversible retirement — cancel the animations,
                    drop the paths, zero the canvases, disconnect the
                    observers, remove the DOM.

       WHETHER AN EXIT MAY DISPOSE IS `retainOnExit`, SET ONCE BY THE PAGE
       (audit B1 follow-on; V1/V7). A bare `/` runs unscrubbed, so once its
       flight is handed over nothing can ask for an earlier frame and it takes
       dispose(). The ?tune=1 panel IS a scrubber over the same flight, so
       main.js sets retainOnExit there and every exit parks instead. The entry
       never infers this from the URL: `stop()` and `dismiss()` both read the
       one boolean, so there is no second answer to disagree with. */
    function park() {
      if (gone || parked) return;
      finalTime = time();
      parked = true;
      /* A PARKED ENTRY IS NOT A PENDING ONE (Astra R2). Every park happens
         because the page reached a frame it can show — the handoff, or a
         transport's own exit — so the slow-load note would be describing a
         page that has already arrived. */
      clearStartupWatch();
      root.style.display = 'none';
      // A parked entry can still be dragged back into the PRELUDE, and the
      // airborne spore is drawn by #stage underneath: blanking it here would
      // leave a rewind painting a mushroom over nothing.
      releaseStage(1);
    }
    function dispose() {
      if (gone) return;
      clearStartupWatch();
      endTrace();
      finalTime = time();
      gone = true;
      for (const anim of layers) anim.cancel();
      layers.length = 0;
      paths.length = 0;
      root.querySelectorAll('canvas').forEach(canvas => { canvas.width = canvas.height = 0; });
      root.remove();
      // A failure or an invalid projection can retire the canvases before
      // growth finishes its blend. Continue from the opacity already shown.
      const from = Number(stage.style.opacity);
      if (from < 1) {
        let age = 0;
        lastFrame = null;
        const finishStage = now => {
          age += frameStep(now);
          releaseStage(from + (1 - from) * smooth(age / 320));
          if (age < 320) schedule(finishStage);
        };
        releaseStage(from);
        schedule(finishStage);
      }
      document.body.classList.remove('macro-opening');
      grain?.style.removeProperty('opacity');
      observer?.disconnect();
      removeEventListener('visibleviewportchange', onResize);
      removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', visibility);
    }
    /** Exit the entry. The ONE decision — may this exit destroy the entry? —
       is `retainOnExit`, set by the page: false on a bare `/`, true under the
       ?tune=1 panel, whose transport can still drag the flight backward into
       frames a disposal would have zeroed. */
    function stop() {
      if (retainOnExit) park();
      else dispose();
    }
    // The transport can jump straight past impact. Give it the same
    // authored gather on every seek, even if live playback never got there.
    function armGather(endMs, duration) {
      if (armed || gone || !duration) return;
      armed = true;
      const delay = endMs - duration;
      for (const el of [focus, mover]) {
        const anim = play(el, [{opacity:1}], duration, {delay, fill:'forwards', easing:'ease-in-out'});
        if (clock.startTime != null) anim.startTime = clock.startTime;
        if (hidden) anim.updatePlaybackRate(0);
      }
    }
    // Only the tuning transport seeks animations. Keep local time beyond
    // the end so forwards/backwards fills still apply on a rewind.
    function sampleFlight(ms) {
      if (!scrubbing) armGather(releaseMs, 600);
      scrubbing = true;
      for (const anim of layers) {
        if (anim.playState !== 'paused') anim.pause();
        anim.currentTime = ms;
      }
      lockApproach(ms);
    }
    /* THE TRANSPORT'S HOLD (Astra R2; audit B8/B9). While tune-transport.js
       owns the timeline, LIVE playback must not fight it: macro.grow() — the
       path hero-spores.js drives from the scene's own frame loop — becomes a
       no-op, because a grow() there resumes the flight animations and calls
       stop() at its own handoff, which is a second clock the transport cannot
       see. Tune ownership is decided by the URL, once, and nothing else. */
    const tuneOwned = () => query.get('tune') === '1';
    /* REACHING THE RELEASE, HOWEVER IT IS REACHED (Astra R2; audit B1).
       The entry's own flight reaches it by playing, but a drag to t = 8.5 s
       from an early t = 1.5 s skips the descent entirely, and `strike()` is a
       handover that happens without the flight having finished. In every case
       the contact and the root snapshot the release depends on must be
       captured ONCE — `frozenContact` and `rootsSnapshot` are each assigned
       only when still missing, so this is IDEMPOTENT and every later frame,
       forward or backward, re-uses the same anchors. */
    function ensureReleased() {
      if (gone) return false;
      if (!frozenContact) frozenContact = snapshotContact(root.getBoundingClientRect());
      if (!rootsSnapshot) rootsSnapshot = buildRootsSnapshot();
      if (!released) finalTime = time();
      released = true;
      return true;
    }
    let hidden = false;
    function visibility() {
      lastFrame = null;
      watchStartup();
      // A PAUSED TRANSPORT OWNS ITS OWN PLAYBACK STATE (audit B8): a hidden
      // then visible tab must not resume animations the scrubber has parked.
      if (scrubbing || hidden === document.hidden) return;
      hidden = document.hidden;
      // Keep native effects in sync across a hidden tab without seeking
      // them. updatePlaybackRate preserves their current timeline position.
      for (const a of layers) {
        if (a.playState === 'running') a.updatePlaybackRate(hidden ? 0 : 1);
      }
    }
    // Mirror the same two elements inside the same visible bounds.
    function pairLayout(frame, gap) {
      const title = document.querySelector('.ui .hero h1');
      const copy = document.querySelector('.ui .hero .sub');
      const logo = document.querySelector('#site-nav .logo');
      if (!title || !copy || !logo || !gap || !isNarrow(frame) || frame.width > 620) return;
      const header = logo.getBoundingClientRect().bottom;
      const headline = title.getBoundingClientRect();
      const last = copy.getBoundingClientRect().bottom;
      const middle = (header + gap.bottom) / 2;
      const bodyHeight = last - headline.top;
      const space = Math.min(frame.height * .118, frame.width * .216);
      const half = (bodyHeight + space) / 2;
      // Very short viewports or enlarged system fonts can leave no safe
      // room to exchange the two elements. Keep the ordinary layout there.
      const firstSpore = middle - half;
      const titleTop = headline.top - openingOffset(title);
      if (firstSpore < header + 12 || (!zoomText && firstSpore < titleTop) || bodyHeight <= 0) return;
      const foot = parseFloat(getComputedStyle(mover).top);
      return { title, copy, titleTop, bodyHeight, space, firstSpore, lastSpore: middle + half, foot, cueOffset: gap.cueOffset };
    }

    // The title and description outlive the flight canvases. Navigation
    // can take over at any time, including halfway through cap growth.
    function finishOpeningCopy() {
      exchangeAnimations?.forEach(animation => animation.cancel());
      exchangeAnimations = null;
      zoomText?.(1);
      zoomText = null;
    }
    function exchange(box, pair) {
      const cue = document.querySelector('.ui .hero-cue');
      if (!pair || !cue || dismissing) return;
      const { title, copy, titleTop, bodyHeight, space, firstSpore, foot } = pair;
      const h = box.height;
      const onGround = firstSpore - titleTop;
      const drop = box.top + landingY * h + foot - firstSpore;
      const driftAt = dropMs / flightMs;

      // Gradually let the spore outrun the camera. Integrating a linear
      // speed ramp over twice the former hold gives the same distance and
      // velocity as the original descent at the join.
      const rampEnd = 2 * driftAt;
      const rise = [], descent = [], light = [];
      for (const { offset, t, z } of flight) {
        const elapsed = t < rampEnd ? t * t / (2 * rampEnd) : t - driftAt;
        const progress = elapsed / (1 - driftAt);
        const travel = smooth(progress);
        // Initially share the closing distance equally so the pair stays
        // centred. The spore then travels farther as it passes the title.
        const shared = (drop + space) * .5 * travel;
        const blend = smooth(progress / .48);
        const riseAt = s5(Math.max(0, (t - fadeLead) / (1 - fadeLead)));
        const down = shared + (drop * travel - shared) * blend;
        const up = shared + (space * riseAt - shared) * blend;
        const dy = onGround + space - up;
        rise.push({ offset, transform: 'translate3d(0,' + dy + 'px,0)' });
        // The spore already sits inside the panning, scaling camera rig.
        // Remove that inherited movement to match the copy in screen pixels.
        const scale = siteScale ** z;
        // Keep the breeze independent of the vertical acceleration.
        const v = Math.max(0, (t - driftAt) / (1 - driftAt));
        const sway = .016 * Math.sin(4 * Math.PI * t);
        const arc = .033 * Math.sin(2 * Math.PI * smooth(v));
        const drift = sway + (arc - sway) * smooth(3 * v);
        const relative = firstSpore + down - (titleTop + dy);
        const crossing = smooth((relative + 36) / 40) * (1 - smooth((relative - bodyHeight + 4) / 40));
        light.push({ offset, opacity: 1 - .45 * crossing });
        // Match stage1Frames' viewport units even when the visible frame
        // is shorter than 100vh under the phone's browser bars.
        const x = `calc(${box.width * drift / scale}px - ${z * pan0X / scale}vw)`;
        const y = `calc(${(foot - drop + down) / scale - foot}px - ${z * pan0Y / scale}vh)`;
        descent.push({ offset, transform: `translate3d(${x},${y},0)` });
      }
      // The text rides the whole growth, including the gills and crown.
      // Measure the actual cue artwork while the hero is at its final layout.
      const cueEdge = Math.max(...[...cue.children].map(child => child.getBoundingClientRect().bottom)) - pair.cueOffset;
      const cueHeight = cue.querySelector('.hero-cue-word').getBoundingClientRect().height;
      const tall = smooth((box.height / box.width - 1.75) / .42);
      // Browser bars can settle after reveal. Reframe the same flight on
      // its original clock, including the pose handed off to cap growth.
      motion.effect.setKeyframes(descent);
      const frames = [light, rise, rise];
      if (exchangeAnimations) {
        exchangeAnimations.forEach((animation, i) => animation.effect.setKeyframes(frames[i]));
      } else {
        exchangeAnimations = [spark, title, copy].map((element, i) => play(element, frames[i], fall, { fill: 'backwards' }));
      }
      let prev = -1;
      zoomText = (progress, rest, cap) => {
        if (prev === progress) return;
        if (progress >= 1) {
          prev = progress;
          title.style.transform = copy.style.transform = cue.style.transform = '';
          cue.style.opacity = cue.style.visibility = cue.style.pointerEvents = '';
          return;
        }
        prev = progress;
        const u = Math.min(1, Math.max(0, progress / (cap?.end || 1)));
        const amount = cubicBezierY(u, .155 - .055 * tall, 0, .85 - .04 * tall, 1);
        const dy = onGround * (1 - amount);
        const tx = dy ? 'translate3d(0,' + dy + 'px,0)' : '';
        title.style.transform = copy.style.transform = cue.style.transform = tx;
        let reveal = 0;
        if (rest && cap && progress >= cap.start) {
          // Leave space for the completed crown even while it is only a rim.
          // The screen-space gap grows monotonically, so the button can't
          // flash on above the shoot and then disappear when the dome fills.
          const distance = Math.hypot(rest.camZ, .15);
          const aim = Math.atan2(rest.targetY - rest.camY, distance);
          const tip = Math.atan2(cap.height - rest.camY, distance + .15 * rest.panX / distance);
          const crown = box.top + .5 * h * (1 - Math.tan(tip - aim) / Math.tan(rest.fov * Math.PI / 360));
          const room = crown - cueEdge;
          const clearance = room - dy;
          const minGap = Math.min(room * .58, Math.max(16, 1.3 * cueHeight));
          const band = Math.max(1, Math.min(room - minGap, Math.max(25, onGround * .38)));
          reveal = smooth((clearance - minGap) / band) * smooth((progress - cap.start) / .09);
        }
        cue.style.opacity = reveal === 1 ? '' : String(reveal);
        cue.style.visibility = reveal > 0 ? '' : 'hidden';
        cue.style.pointerEvents = reveal >= .45 ? '' : 'none';
      };
      zoomText(0);
    }

    function launch() {
      // A scrubbing transport already owns every local time.
      if (launched || gone || scrubbing) return;
      launched = true;
      // The first font read predates the hero DOM. Lock the contact to
      // the settled frame that will actually fade in.
      if (!frozenContact) position(false);
      if (phone) {
        const frame = root.getBoundingClientRect();
        exchange(frame, pairLayout(frame, phoneGap()));
      }
      for (const a of layers) {
        a.play();
        a.updatePlaybackRate(hidden ? 0 : 1);
      }
    }
    // A shortcut can interrupt any point in the descent. Fade what was
    // actually visible, never an assumed full-strength bed.
    function dismiss() {
      if (dismissing || parked || retainOnExit) return;
      finishOpeningCopy();
      if (gone) return;
      dismissing = true;
      endTrace();
      const from = Number(getComputedStyle(root).opacity);
      root.style.animation = 'none';
      root.style.opacity = String(from);
      let age = 0;
      lastFrame = null;
      const fade = now => {
        age += frameStep(now);
        root.style.opacity = String(from * (1 - smooth(age / 320)));
        if (age < 320) schedule(fade);
        else stop();
      };
      schedule(fade);
    }
    addEventListener('visibleviewportchange', onResize);
    addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', visibility);
    visibility();
    const DEFAULT_GROUND_SPAN = .64 * 5.775;
    // A seek paints the full gather on the canvas even if the live root
    // clock never ran. Project those same tips into the first 3D frame.
    const handoffAge = () => scrubbing ? gatherMs : rootAge;
    function buildRootsSnapshot() {
      const clonedPaths = Object.freeze(paths.map(({ path, side, light, arrival, order }) => Object.freeze({
        path: Object.freeze(path.map(pt => Object.freeze([pt[0], pt[1]]))),
        side,
        light,
        arrival: Object.freeze(arrival.slice()),
        order,
      })));
      // Each side spans half of threadWidth (vw) in 830 drawing units.
      return Object.freeze({
        paths: clonedPaths,
        rootAge: handoffAge(),
        lastArrival,
        unit: threadWidth / (2 * 830 * 100),
      });
    }
    window.__macroEntry = {
      layout, layoutReady, launch, startupProgress, configure, setRetainOnExit,
      zoomText: (progress, rest, cap) => zoomText?.(progress, rest, cap),
      finishOpeningCopy,
      /* THE ENTRY'S AUTHORED SCHEDULE, IN ONE PLACE (§2 of the elegance
         plan). `fall` is the descent, `gatherMs` the convergence pulse that
         carries the canopy from the impact to the release, and `releaseMs`
         their sum. tune-transport.js defines its timeline from THESE numbers
         rather than keeping a second copy that can drift. */
      fall, gatherMs, releaseMs, dustField,
      // A late transport adopts the frame the visitor has actually seen.
      elapsedMs() {
        if (gone || parked) return 0;
        return Math.min(fall * 2, time());
      },
      /* The flight has reached its own end — the handoff is behind it. The
         transport asks this (see PARK / DISPOSE) to decide whether an exit
         may be recoverable. */
      get parked() { return parked; },
      get contact() { return frozenContact || snapshotContact(root.getBoundingClientRect()); },
      get landingY() { return frozenContact ? frozenContact.y : landingY; },
      takeRoots() {
        return rootsSnapshot || buildRootsSnapshot();
      },
      get released() { return released; },
      get gone() { return gone; },
      status() {
        const ms = time(), firstImpact = ms >= fall;
        const waitingForRoots = firstImpact && !scrubbing && !released && !gone && !parked
          && !dismissing && rootAge < gatherMs;
        return { firstImpact, pending:!firstImpact, falling:!firstImpact, waitingForRoots,
          impactAgeSeconds:Math.max(0, ms - fall) / 1000, firstImpactAt:firstImpact ? fall / 1000 : -1, released };
      },
      gather() {
        if (!armed) startupProgress();
        const ms = time();
        if (scrubbing) return Math.max(0, releaseMs - ms);
        // Credit only the root growth we painted. A stalled frame can
        // cross the entire gather on the native clock before the first stroke.
        const remaining = Math.max(0, fall - ms) + Math.max(0, gatherMs - rootAge);
        if (tuneOwned()) armGather(releaseMs, 600);
        else armGather(ms + remaining, Math.min(600, remaining));
        return remaining;
      },
      /* THE HANDOVER, HOWEVER EARLY IT ARRIVES (Astra R2; audit B7).
         `strike()` is the scene's own "I am taking over now": the flight's
         contact and roots are frozen, and if the descent has not landed yet
         it is about to be replaced by a live growth, so the entry leaves.

         ITS ONE ARGUMENT IS THE GESTURE, NOT A PROBE. `fast` is `true` only
         when the visitor themselves asked to leave the prelude — a chapter
         request that overtook the descent (journey/boot/handoff.js's
         beginFastHandoff, the single `releaseIntro.gesture = true` site). The
         argument it replaces was the ?tune=1 panel's own answer to "is the
         handoff behind us?", HANDED IN as a probe, with a missing probe
         reading as "past it" — a caller that has no business knowing the
         transport's position guessing one, and the arrangement that produced
         `preludeAbandon('the prelude handoff threw', …)` feeding a MESSAGE
         into a boolean. Whether an exit may destroy the entry is now
         `stop()`'s own decision, on `retainOnExit`.

         MID-AIR SPORES ARE NOT VANISHED (audit B7 root cause D). A spore that
         is still above the ground is MID-FLIGHT, not finished, and fading it
         out from under a visitor who merely started a chapter is the reported
         disappearance — so an early strike only dismisses when the visitor
         made the gesture AND this load may retire at all. Every ungestured
         route (the timed landing, the fallback cap, a `?rt=` handoff) lets the
         descent fly out on its own beat. */
      strike(fast = false) {
        if (!dismissing) endTrace();
        /* A HANDOVER IS PROGRESS, SO IT RETIRES THE WATCHDOG (Astra R2).
           `strike()` is the scene's own "I am taking over now", and it runs on
           every successful boot — after it, the prelude is no longer the thing
           first paint is waiting on, so the slow-load note has nothing left to
           say. Without this a software-GPU load whose scene took longer than
           the watch's budget could raise "taking longer to load" over a page
           that was already growing. */
        clearStartupWatch();
        ensureReleased();
        if (time() < releaseMs && fast === true && !retainOnExit) dismiss();
      },
      /** PUT THE ENTRY AT AN ARBITRARY FRAME OF ITS OWN TIMELINE (Astra R2;
       *  audit B1/B7). `positionMs` runs the WHOLE authored timeline — the
       *  descent, the impact, the convergence pulse and the release — so one
       *  evaluator serves a live frame, a rewind and a jump forward, and
       *  there is no release-relative clock to convert from.
       *
       *  `x`/`y`/`scale`/`groundSpan` are the live projection of the stalk
       *  foot and are only read AFTER the release; `released` says which half
       *  of the timeline is being asked for (default: the entry's own
       *  `released`).
       *
       *  IT HAS NO OWNERSHIP GUARD, AND THAT IS THE POINT (Astra R2; the
       *  inverted-guard defect). It is driven by the ?tune=1 transport and by
       *  nothing else, so gating it on `tuneOwned()` refused exactly the
       *  calls it exists for — `?tune=1` was the one load where it did
       *  nothing, and the reported "the panel shows a frozen prelude" was
       *  this line. The exclusion belongs on `grow()`, which the scene's own
       *  loop calls every frame and which must stand down while the panel
       *  owns the clock (see there). A disposed entry refuses cleanly (its
       *  canvases are zeroed). A PARKED entry is revivable by definition:
       *  this is what drags it back, so it un-hides rather than bailing out. */
      renderAt(positionMs, { x = 0, y = 0, scale = 1, released: rel, groundSpan } = {}) {
        if (gone) return false;
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(scale)) return false;
        if (!root.isConnected) return false;
        const ms = Math.max(0, Number(positionMs) || 0);
        /* A FRAME ALREADY ON SCREEN IS NOT A LOAD IN TROUBLE (Astra R2). This
           is the transport's own evaluator, so it only ever runs under a
           `?tune=1` session whose scene exists and whose clock is being
           driven: the page is not waiting on anything, and the watchdog must
           not raise a note over a frame the panel is deliberately holding. */
        clearStartupWatch();
        // A live/rewound frame is on screen: whatever hid it is undone here.
        root.style.display = '';
        parked = false;
        /* SAMPLED ON THE ENTRY'S OWN CLOCK, NOT A RELEASE-RELATIVE ONE
           (Astra R2; audit B7 root cause A). `positionMs` runs the whole
           authored timeline, so passing it through as the WAAPI local time
           reproduces the descent exactly; the release-relative seconds are 0
           for the entire prelude, which snapped every flight animation back
           to 0 ms the moment a pre-release frame was re-evaluated. */
        sampleFlight(ms);
        if (rel === undefined ? !released : !rel) {
          /* PRE-RELEASE: the airborne prelude, and nothing else. The pose is
             RESTORED, not zeroed (Astra R2; audit B7 root cause B) — the
             falling spore LIVES INSIDE `site`, so zeroing that element's
             opacity is exactly how a rewind into the prelude empties the sky
             of the very spore the frame is supposed to show. Removing the
             inline declarations hands these elements back to the sampled
             animations, which is the authority for this half of the
             timeline. */
          if (!parked) parkStage();
          // Undo the projection left by a previous post-release seek.
          site.style.left = (100 * landingX) + '%';
          horizon.style.top = site.style.top = (100 * landingY) + '%';
          for (const el of [site, field, contact]) el.style.removeProperty('transform');
          spark.style.removeProperty('scale');
          soilPulse.style.setProperty('opacity', '0');
          for (const el of [site, spark, root, contact, threads, bed])
            el.style.removeProperty('opacity');
          if (grain) grain.style.setProperty('opacity', '.017');
          /* THE THREADS HAVE NO WAAPI TWIN (Astra R2; audit B7). They are
             painted from `rootAge`, so a deterministic seek paints them —
             inside the pulse's own window they are already lit, and before
             it they are cleared. */
          paintThreads(ms >= fall ? ms - fall : 0);
          return true;
        }
        /* POST-RELEASE: the anchors must exist before the handoff frame can
           be placed, and a drag that skips the descent never froze them. */
        ensureReleased();
        /* THE THREADS ARE PAINTED DETERMINISTICALLY — and NOTHING ELSE IS
           ZEROED. The sampled animations own site/spark/contact opacity here
           and applyGrow() owns their post-release fades, so a hard reset
           would blink them to nothing exactly at the transition. */
        if (ms >= fall) paintThreads(ms - fall);
        applyGrow(Math.max(0, ms - releaseMs) / 1000, x, y, scale, groundSpan);
        return true;
      },
      /** Reaching the release, on demand. Exposed because the release is a
       *  real boundary in the entry's life (it is where the contact and the
       *  root snapshot stop being provisional) and callers that seek across
       *  it are allowed to say so rather than infer it. Idempotent. */
      ensureReleasedForTransport: ensureReleased,
      /** THE LIVE FLIGHT, ONE FRAME AT A TIME (Astra R2). hero-spores.js's
       *  `syncCamera()` calls this every frame of the scene's own loop with
       *  the RELEASE-RELATIVE seconds, so it is the live half of `renderAt()`:
       *  the same clock (`fall + gatherMs + seconds`), the same evaluator and
       *  the same exit, reached by a shorter path. It stays the call the bare
       *  `/` and `?rt=` rollback paths use.
       *
       *  IT IS A NO-OP ONLY WHILE SOMETHING ELSE OWNS THE ENTRY — the ?tune=1
       *  transport (`tuneOwned()`), whose own `renderAt()` calls would
       *  otherwise be fought frame for frame by a second clock it cannot
       *  see. */
      grow(x, y, scale, seconds, groundSpan) {
        /* TUNE-TRANSPORT OWNS THE ENTRY UNDER `?tune=1` (Astra R2; audit B7
           root cause C). hero-spores.js's syncCamera() calls this every frame
           from the scene's own loop; letting it run would resume the flight
           animations and hand the exit to stop(), fighting the scrubber. */
        if (tuneOwned()) return;
        if (gone || parked || !released) return;
        if (dismissing) {
          releaseStage(smooth(seconds / .32));
          return;
        }
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(scale)
            || !Number.isFinite(seconds)) return;
        // Remembered, so a later renderAt() without a groundSpan draws the
        // handoff on the SAME schedule the live flight used.
        growSpan = spanOf(groundSpan);
        const span = growSpan;
        const u = Math.max(0, seconds) / span;
        /* THE FLIGHT HAS REACHED ITS OWN END — and the question that decides
           the exit is "can the transport still ask this entry to draw an
           earlier frame?", not "what does the transport's own position read?"

           EQ IS THE CALLER'S CONTRACT (V1; 2026-12-20). hero-spores.js hands
           `grow` the transport's release-relative seconds, and that clock IS
           the frame the transport is showing — but it is a SHARED clock, so
           reading it back here can only ever answer "the frame I was just
           handed is at or past the handoff", which is trivially true at
           exactly this call site and told us nothing. A `?tune=1` session is
           REWINDABLE BY CONSTRUCTION (`renderAt` exists to drag
           this very flight backward), so under the panel the entry PARKS —
           keeping every canvas, path and animation handle a rewind needs.
           Only an unscrubbed run (a bare `/`, where nothing can ask for an
           earlier frame) retires for real, and that is decided once, by the
           URL, exactly as `stop()`'s own default already says.

           THIS WAS THE REPORTED "?tune=1 disposes the entry" BUG: this line
           hard-coded `stop(true)`, so the transport's own per-frame grow()
           retired the entry ~9.7 s after load and every later rewind had no
           canvas left to draw into. */
        if (u >= .635) { stop(); return; }
        applyGrow(seconds, x, y, scale, span);
      },
      // THE ENTRY NEVER DISPOSES UNDER `?tune=1` (Astra R2; audit B7 root
      // cause C): a transport can always drag backward, so every exit PARKS,
      // retaining all six canvases and every WAAPI handle for the rewind.
      // That decision is `retainOnExit`, ONE boolean set once by main.js —
      // see PARK / DISPOSE above. Nothing here takes a caller's answer to it
      // any more: `stop()` reads the boolean, `dismiss()` takes no arguments.
      dismiss, park, dispose, stop,
    };
    /** The handoff state `seconds` AFTER the release — THE single
     *  implementation, reached by grow() (live flight) and by renderAt()
     *  (any frame, forward or backward). `span` is the growth's own length in
     *  seconds; the page hands it in, and the authored default stands in
     *  until it does. */
    function applyGrow(seconds, x, y, scale, span = growSpan) {
        const u = Math.max(0, seconds) / spanOf(span);
        if (seconds > 0 && (visibleSince != null || remainingMs > 0)) {
          clearStartupWatch();
          visibleSince = null;
        }
        const anchorX = frozenContact ? frozenContact.x : landingX;
        const anchorY = frozenContact ? frozenContact.y : landingY;
        site.style.left = (100 * x) + '%';
        horizon.style.top = site.style.top = (100 * y) + '%';
        // Trade the canvas strokes for their projected twins before the
        // stalk widens. No foreground threads remain across the stem.
        // Drive all post-release fades from the single GROWTH.ground schedule
        // so 2D soil stays visible until 3D ground coverage arrives.
        const handoffU = .32 / spanOf(span);
        // Keep both traces registered through the crossfade. Only the
        // projected roots sink, once they own the drawing.
        if (u < handoffU) {
          paintThreads(Math.min(lastArrival, handoffAge() + seconds * 1000));
        }
        const sceneMix = smooth(u / handoffU);
        // Beat 2: unhurried, graceful golden-amber pulse breathing outward from (0, 0).
        const pRaw = Math.max(0, Math.min(1, (u - .020) / .56));
        const pEase = 1 - Math.pow(1 - pRaw, 1.75);
        const pulseScale = .12 + 1.24 * pEase;
        const pulseA = smooth((u - .015) / .085) * (1 - smooth((u - .18) / .38));
        soilPulse.style.transform = 'translate(-50%,-50%) scale(' + pulseScale.toFixed(4) + ')';
        soilPulse.style.setProperty('opacity', pulseA.toFixed(4));
        /* THE STAGE BLENDS 0 -> 1 (Astra R2; audit B7 root cause B). The
           parked CLASS is dropped here and the opacity is then driven as a
           VALUE — `releaseStage` removes the class before writing, so this one
           call both unparks and moves the blend, and the next frame can take
           it back either way: forward as the growth advances, backward as a
           rewind returns to the prelude (whose renderAt re-parks it). */
        releaseStage(sceneMix);
        threads.style.opacity = String(1 - sceneMix);
        const gatherScale = 1 + .15 * smooth(u / .10);
        contact.style.transform = 'translateY(' + (sceneMix * 3.5).toFixed(2) + 'px) scale(' + gatherScale.toFixed(4) + ')';
        contact.style.opacity = String(1 - smooth((u - .015) / .135));
        if (grain) grain.style.opacity = String(.017 + .028 * smooth(u / .487));
        site.style.transform = 'scale(' + scale + ')';
        root.style.opacity = String(1 - smooth(u / .635));
        site.style.opacity = String(1 - smooth((u - .20) / .40));
        bed.style.opacity = String(1 - smooth((u - .15) / .35));
        // The seed swells up from its point of contact. Keep its light
        // through the first fibres instead of fading it with the canvas.
        const bud = smooth((u - .025) / .075);
        spark.style.scale = (1 + .30 * bud).toFixed(4) + ' ' + (1 + .46 * bud).toFixed(4);
        spark.style.opacity = String(1 - bud);
        // depth ratio times (P - original foot). This scales both fleck
        // diameters and separation together, even during a slow frame.
        const dx = (x - scale * anchorX) * 100;
        const dy = (y - scale * anchorY) * 100;
        field.style.transform = 'translate3d(' + dx + '%,' + dy + '%,0) scale(' + scale + ')';
        projectDust(dx / 100, dy / 100, scale);
    }
    performance.mark('macro-first-frame');
  } catch (error) {
    root.remove();
    console.warn('Using the standard spore entry', error);
  }
})();
