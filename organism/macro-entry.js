// First paint has no imports or GL dependency. Paint a handful of depth planes
// once, then let the compositor carry the fall while Three builds the scene.
(() => {
  // Shared deterministic 3D near-foot root dataset (world ground coords).
  // Uses its own local LCG PRNG so organism/random.js's shared hero stream
  // stays bit-identical, and runs before the early return so ?nointro /
  // ?capture / reduced-motion still populate the exact same 3D roots.
  function groundY(x, z) {
    return 0.02 * Math.sin(x * 1.3 + 2) + 0.03 * Math.sin(z * 0.9 + 5)
      + 0.02 * Math.sin((x + z) * 0.7) + 0.05 * Math.sin(x * 0.4 + z * 0.5 + 1);
  }
  function buildNearFootRoots() {
    let s = 80051;
    const r = () => (s = Math.imul(1664525, s) + 1013904223 >>> 0) / 4294967296;
    const b = () => (r() + r() + r() + r() - 2) * 1.73;
    const maxR = 2.25;
    const curves = [];
    let endMs = 0;
    function growBranch(x0, z0, heading, reach, order, startMs, spanMs, strength) {
      const points = [[x0, groundY(x0, z0) + 0.008, z0]];
      const arrival = [0];
      const step = order === 0 ? 0.14 : order === 1 ? 0.11 : 0.085;
      let x = x0, z = z0, ang = heading;
      for (let d = 0; d < reach; d += step) {
        ang += (heading - ang) * 0.16 + b() * (0.14 + 0.06 * order);
        const len = step * (0.76 + r() * 0.48);
        const nx = x + Math.cos(ang) * len;
        const nz = z + Math.sin(ang) * len;
        if (Math.hypot(nx, nz) > maxR) break;
        const ny = groundY(nx, nz) + 0.008;
        const prev = points[points.length - 1];
        arrival.push(arrival[arrival.length - 1] + Math.hypot(nx - prev[0], ny - prev[1], nz - prev[2]));
        points.push([nx, ny, nz]);
        x = nx; z = nz;
      }
      if (points.length < 4) return;
      const totalDist = arrival[arrival.length - 1];
      for (let i = 0; i < points.length; i++) {
        const u = arrival[i] / totalDist;
        arrival[i] = startMs + spanMs * (u + 0.035 * Math.sin(u * 2 * Math.PI));
      }
      endMs = Math.max(endMs, startMs + spanMs);
      const startR = Math.hypot(x0, z0);
      const light = strength * [1, 0.66, 0.44][order] * Math.max(0.22, 1 - startR / (maxR * 1.15));
      curves.push({ points, arrival, light, order });
      if (order === 2) return;
      const forks = order === 0 ? 7 : 3;
      for (let i = 0; i < forks; i++) {
        const t = 0.08 + 0.74 * (i + r()) / forks;
        const forkIdx = Math.max(1, Math.min(points.length - 2, Math.floor(t * (points.length - 1))));
        const [fx, , fz] = points[forkIdx];
        const turn = (i % 2 ? -1 : 1) * (0.28 + r() * 0.58);
        const childReach = reach * (0.22 + r() * 0.30) * (1 - 0.55 * t);
        const childStart = arrival[forkIdx] + 35 + r() * 85;
        const childSpan = 120 + childReach * (620 + r() * 340);
        growBranch(fx, fz, ang * 0.25 + heading * 0.75 + turn, childReach, order + 1, childStart, childSpan, strength);
      }
    }
    const primaries = [
      [-2.78, 2.08,   45, 1980, 0.96],
      [ 0.34, 1.92,  130, 1650, 0.94],
      [-0.22, 2.18,  240, 2240, 0.84],
      [ 2.52, 1.68,  360, 1720, 0.88],
      [ 1.38, 1.54,  470, 1580, 0.82],
      [-1.42, 1.48,  590, 1680, 0.76],
      [ 1.96, 1.98,  720, 2260, 0.72],
      [-2.14, 2.12,  850, 2380, 0.74],
      [ 0.88, 1.80,  960, 2120, 0.70],
      [-0.84, 1.86, 1080, 2280, 0.68],
    ];
    for (const [angle, reach, delay, duration, strength] of primaries) {
      growBranch(0, 0, angle + (r() - 0.5) * 0.14, reach, 0, delay, duration, strength);
    }
    return { paths: curves, lastArrival: endMs };
  }
  window.__buildNearFootRoots = buildNearFootRoots;

  const query = new URLSearchParams(location.search);
  if (['prelude', 'capture', 'nointro', 'introat', 'rt'].some(key => query.has(key))
      || location.hash.startsWith('#/') || matchMedia('(prefers-reduced-motion: reduce)').matches
      || !Element.prototype.animate) return;
  const root = document.createElement('div');
  root.setAttribute('aria-hidden', 'true');
  root.id = 'macro-entry';
  root.style.cssText = 'position:fixed;inset:var(--visible-top,0px) var(--visible-right,0px) var(--visible-bottom,0px) var(--visible-left,0px);overflow:hidden;pointer-events:none;z-index:0;mix-blend-mode:screen;mix-blend-mode:plus-lighter';
  document.currentScript.before(root);
  try {
    const portrait = innerHeight > innerWidth && innerWidth <= 900;
    const fall = portrait ? 4950 : 4750;
    const width = Math.min(1800, Math.max(780, innerWidth * Math.min(devicePixelRatio, 1.4)));
    const height = Math.min(1440, width * innerHeight / innerWidth);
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
    const siteScale = portrait ? 1.20 : 1.26;
    const pan0X = portrait ? 1.8 : 2.6;
    const pan0Y = portrait ? -1.6 : -2.8;
    const dustScales = portrait ? [1.06, 1.14, 1.26] : [1.07, 1.17, 1.32];
    const panWeights = [.35, .72, 1.20];
    const dustRises = portrait ? [78, 116, 152] : [90, 120, 156];
    function stage1Frames(scale0, panWeight) {
      return Array.from({ length: 61 }, (_, i) => {
        const z = 1 - e1(i / 60);
        const s = Math.pow(scale0, z);
        const tx = z * pan0X * panWeight;
        const ty = z * pan0Y * panWeight;
        return { transform: `translate3d(${tx.toFixed(4)}vw,${ty.toFixed(4)}vh,0) scale(${s.toFixed(5)})` };
      });
    }

    function layer(parent, style, w, h) {
      const el = document.createElement(w ? 'canvas' : 'div');
      el.style.cssText = 'position:absolute;pointer-events:none;' + style;
      if (w) { el.width = Math.round(w); el.height = Math.round(h); }
      parent.appendChild(el);
      return el;
    }
    function play(el, frames, duration, options) {
      const anim = el.animate(frames, { duration, fill: 'both', ...options });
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
    const air = layer(sky, 'inset:-28% -14%;background:radial-gradient(ellipse at 70% 53%,#a9581917,transparent 48%),radial-gradient(ellipse at 86% 34%,#ca762411,transparent 37%)');
    play(air, [{ transform:'translate(2%,14%) scale(1.06)' }, { transform:'translate(-2%,-16%) scale(1)' }], fall, {easing:'cubic-bezier(.27,.29,.55,1)'});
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
    function dust(depth, count, rise, scale) {
      const zoomLayer = layer(field, 'inset:0');
      zoomLayers.push(zoomLayer);
      play(zoomLayer, stage1Frames(dustScales[depth], panWeights[depth]), fall);
      const current = layer(zoomLayer, 'inset:0');
      const drift = play(current, [{ transform:'translate(0,0)' }, { transform:'translate(1.7%,-3%)' }],
        9500 - 1650 * depth, { iterations:Infinity, direction:'alternate', easing:'ease-in-out' });
      const extent = 120 + rise;
      const plane = layer(current, 'width:114%;height:' + extent + '%;left:-7%;top:-10%',
        width * scale, height * scale * extent / 110);
      plane.dataset.depth = depth;
      const c = plane.getContext('2d');
      c.globalCompositeOperation = 'lighter';
      const w = plane.width, h = plane.height;
      for (let i = 0; i < count; i++) {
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
          : .09 + .91 * smooth((x - .27) * 3.5);
        const size = Math.pow(rand(), 3);
        const r = depth === 0 ? 1.35 + size * 4.7 : depth === 1 ? 1.55 + size * 6.6 : 3 + size * 16;
        const alpha = depth === 0 ? .09 + rand() * .58 : depth === 1 ? .12 + rand() * .63 : .04 + rand() * .18;
        // Soften the outermost edge of the overscan as it comes into view.
        const feather = smooth(Math.min(1.07 - x, x + .07, y + .1) / .12);
        glow(c, (x + .07) * w / 1.14, (y + .1) * h * 100 / extent, r, feather * quiet * alpha * (portrait ? .68 : .86),
          depth === 2 || (depth === 1 && !clustered && i % 3 === 0));
      }
      // On phones the spore starts below the copy, inside the quiet centre
      // of the field. Let a loose current pass above it from the first frame.
      // Paint into the moving planes so it shares their drift and pullback.
      if (portrait && depth < 2) {
        const savedSeed = seed;
        seed = 7243 + depth;
        const cy = .55 - .06 * smooth((innerHeight / innerWidth - 1.75) / .55);
        for (let i = 0; i < (depth ? 17 : 46); i++) {
          const dx = bell() * .134;
          const x = .45 + dx + depth * .1;
          const y = cy + dx * .32 + bell() * .037 + depth * .026;
          const radius = (depth ? 2 : 1.4) + rand() ** 2 * 4.2;
          const alpha = (.12 + rand() * .5) * smooth((y - cy + .14) / .12);
          glow(c, (x + .07) * w / 1.14, (y + .1) * h * 100 / extent, radius, alpha);
        }
        seed = savedSeed;
      }
      // Follow the camera through the last part of the fall, then coast
      // gently to a stop. A little lateral shear separates the currents.
      const sway = [-2.4, 3.6, -4.1][depth];
      const move = t => 'translate3d(' + (sway * (2*t-1)) + '%,-' + (100 * rise * t / extent) + '%,0)';
      play(plane, [
        { transform:move(0) },
        { transform:move(.8), offset:.69, easing:'cubic-bezier(.27,.49,.59,.97)' },
        { transform:move(1) },
      ], fall + 290);
      play(plane, [{opacity:.82}, {opacity:1}], 2000 + depth * 740, { iterations:Infinity, direction:'alternate' });
      return drift;
    }
    // A looping animation keeps reporting time after the flight ends.
    // The browser starts all planes at the same frame, even on a cold load.
    const clock = dust(0, portrait ? 490 : 1020, dustRises[0], .88);
    dust(1, portrait ? 214 : 450, dustRises[1], .72);
    dust(2, portrait ? 35 : 74, dustRises[2], .45);

    // Within this additive overlay black erases only our own atmosphere.
    // The soft edge rides with the ground, behind the roots and in front
    // of every airborne layer. It stays opaque when the texture fades.
    const horizon = layer(root, 'left:0;right:0;height:112vh;margin-top:-8vh;background:linear-gradient(transparent,#000 7%)');
    horizon.className = 'entry-horizon';
    const site = layer(root, 'width:0;height:0');
    // On phones the stationary copy and the navigation frame the entire
    // shot. Measure their visible artwork, excluding generous tap padding.
    let landingX = portrait ? .5 : .69;
    let landingY = portrait ? .69 : .5;
    let frozenContact = null;
    let fontsSettled = !document.fonts || document.fonts.status === 'loaded';
    let observer, projectThreads = null;
    let released = false, gone = false, armed = false, dismissing = false;
    function snapshotContact(frame) {
      const w = frame?.width > 0 ? frame.width : (innerWidth || 1);
      const h = frame?.height > 0 ? frame.height : (innerHeight || 1);
      const left = Number.isFinite(frame?.left) ? frame.left : 0;
      const top = Number.isFinite(frame?.top) ? frame.top : 0;
      const px = left + landingX * w;
      const py = top + landingY * h;
      return Object.freeze({ x: landingX, y: landingY, px, py, w, h });
    }
    function position(reproject = false) {
      if (gone) return;
      const frame = root.getBoundingClientRect();
      if (!(frame.width > 0 && frame.height > 0)) return;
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
      if (frozenContact && !(reproject && resized)) return;
      const narrow = frame.height > frame.width && frame.width <= 900;
      let measured = !narrow;
      landingY = narrow ? .69 : .5;
      if (narrow) {
        const cue = document.querySelector('.ui .hero-cue-word')?.getBoundingClientRect();
        const nav = (document.querySelector('.j-rail:not(.j-rail-preboot) .j-rail-slot[data-chapter="equip"] .j-sym')
          || document.querySelector('.j-rail-slot[data-chapter="equip"] .j-sym'))?.getBoundingClientRect();
        if (cue?.height && nav?.height && nav.top > cue.bottom) {
          // Centre the lit spore in the visible gap. Its centre sits above
          // the point of contact and the navigation SVG has inset artwork.
          landingY = ((cue.bottom + nav.top) / 2 + 4 - frame.top) / frame.height;
          measured = true;
        }
      }
      landingX = narrow ? .5 : .69;
      const originX = (landingX * 100) + '%';
      const originY = (landingY * 100) + '%';
      const origin = originX + ' ' + originY;
      for (const zl of zoomLayers) zl.style.transformOrigin = origin;
      site.style.left = originX;
      horizon.style.top = site.style.top = originY;
      if (projectThreads) projectThreads(frame.width, frame.height, landingX, landingY);
      if (measured && fontsSettled) {
        frozenContact = snapshotContact(frame);
      }
    }
    const onResize = () => position(true);
    const onLayout = () => position(false);
    const stage = document.getElementById('stage');
    let grain;
    function layout(hero) {
      // The ungraded warm-up draw must never replace the opening sky.
      // Let the first graded frames emerge on the actual growth clock.
      stage.style.setProperty('opacity', '0', 'important');
      grain = document.querySelector('.grain');
      if (grain) grain.style.opacity = '.017';
      position(false);
      if (typeof ResizeObserver === 'function') {
        observer = new ResizeObserver(entries => {
          const rootChanged = entries.some(entry => entry.target === root);
          position(rootChanged);
        });
        observer.observe(root);
        observer.observe(hero);
      }
      document.fonts?.ready.then(() => { fontsSettled = true; onLayout(); });
    }
    position(false);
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
    const shade = earth.createLinearGradient(0, -12, 0, 106);
    shade.addColorStop(0, '#9c673347');
    shade.addColorStop(.24, '#6d422125');
    shade.addColorStop(1, '#46260e00');
    earth.fillStyle = shade;
    earth.beginPath();
    for (let x = -640; x <= 640; x += 2) earth.lineTo(x, ridge(x, 0) + bell() * 1.4);
    earth.lineTo(640, 120);
    earth.lineTo(-640, 120);
    earth.fill();
    earth.fillStyle = '#d59a53';
    for (let i = 0; i < 5100; i++) {
      const x = rand() * 1280 - 640;
      const z = rand() ** 2 * 103;
      const y = ridge(x, z) + bell() * (1.7 + z * .04);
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
    const approach = {delay:fall * .42, easing:'cubic-bezier(.27,.37,.58,.96)'};
    function approachGround(plane, direction = 1) {
      play(plane, [{transform:'translateY(' + 58 * direction + 'vh)'}, {transform:'translateY(0)'}],
        fall * .58, approach);
    }
    const horizonFrames = Array.from({ length: 41 }, (_, i) => {
      const v = i / 40;
      const u = .42 + .58 * v;
      const z = 1 - e1(u);
      const panY = z * pan0Y;
      const sSite = Math.pow(siteScale, z);
      const approachY = 58 * (1 - cubicBezierY(v, .27, .37, .58, .96));
      return { transform: `translateY(${(panY + sSite * approachY).toFixed(4)}vh)` };
    });
    play(horizon, horizonFrames, fall * .58, { delay: fall * .42 });
    approachGround(soil);
    play(soil, [{opacity:0}, {opacity:.78}], fall * .44, {delay:fall * .56});
    play(soil, [{opacity:.78}, {opacity:.39}], 1120, {delay:fall,fill:'forwards',easing:'ease-out'});
    const ground = layer(cameraRig, 'width:0;height:0');
    ground.className = 'entry-roots';
    const threads = layer(ground, 'left:0;top:0;width:0;height:0', 1, 1);
    const pen = threads.getContext('2d');
    // Reuse a single speck of warm light at the growing tips and junctions.
    const ember = document.createElement('canvas');
    ember.width = ember.height = 32;
    glow(ember.getContext('2d'), 16, 16, 16, 1);
    const nearFoot = buildNearFootRoots();
    const lastArrival = nearFoot.lastArrival;
    let projectedPaths = [];
    let threadsCssW = 1, threadsCssH = 1;
    let clipRidge = [];
    let clipBox = { left: 0, top: 0, right: 0, bottom: 0 };
    // Exact heat() palette shared with organism/random.js.
    const HEAT_STOPS = [
      [0.00, 0x42, 0x1c, 0x05],
      [0.35, 0xb9, 0x6b, 0x1c],
      [0.65, 0xf5, 0xa6, 0x3c],
      [0.88, 0xff, 0xdf, 0xae],
      [1.00, 0xff, 0xf3, 0xe0],
    ];
    function heatRgba(t, alpha) {
      const u = Math.max(0, Math.min(1, t));
      let i = 0;
      while (i < HEAT_STOPS.length - 2 && u > HEAT_STOPS[i + 1][0]) i++;
      const a = HEAT_STOPS[i], b = HEAT_STOPS[i + 1];
      const f = (u - a[0]) / (b[0] - a[0]);
      const r = Math.round(a[1] + (b[1] - a[1]) * f);
      const g = Math.round(a[2] + (b[2] - a[2]) * f);
      const bl = Math.round(a[3] + (b[3] - a[3]) * f);
      return `rgba(${r},${g},${bl},${alpha.toFixed(3)})`;
    }
    // Exact openingView(mode, 0) perspective projection (matches main.js + organism.js).
    function openingProjector(frameW, frameH, contactY) {
      const narrow = frameH > frameW && frameW <= 900;
      const fov = narrow ? (frameW <= 620 ? 64 : 50) : 38;
      const startZ = narrow ? 5.60 : 4.60;
      const startY = narrow ? 1.72 : 0.95;
      const tangent = Math.tan(fov * Math.PI / 360);
      const distance = Math.hypot(startZ, 0.15);
      const horizontal = 0.38 * tangent * frameW / frameH;
      const startX = narrow ? 0 : -horizontal * Math.hypot(distance, startY - 0.031)
        / (startZ / distance + horizontal * 0.15 / Math.hypot(distance, startY - 0.031));
      const pitch = Math.atan2(0.031 - startY, distance + startX * 0.15 / distance)
        + Math.atan((2 * contactY - 1) * tangent);
      const targetY = startY + Math.tan(pitch) * distance;
      const ex = 0.15 + startX, ey = startY, ez = startZ;
      const fx0 = startX - ex, fy0 = targetY - ey, fz0 = -ez;
      const flen = Math.hypot(fx0, fy0, fz0);
      const fx = fx0 / flen, fy = fy0 / flen, fz = fz0 / flen;
      const rlen = Math.hypot(-fz, fx);
      const rx = -fz / rlen, rz = fx / rlen;
      const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
      const f = 1 / tangent, aspect = frameW / frameH;
      return (x, y, z) => {
        const dx = x - ex, dy = y - ey, dz = z - ez;
        const cx = dx * rx + dz * rz;
        const cy = dx * ux + dy * uy + dz * uz;
        const cz = dx * fx + dy * fy + dz * fz;
        const ndcX = (cx * f / aspect) / cz;
        const ndcY = (cy * f) / cz;
        return [
          (1 + ndcX) * 0.5 * frameW,
          (1 - ndcY) * 0.5 * frameH,
        ];
      };
    }
    let paintThreads = () => {};
    let rootAge = 0;
    projectThreads = function projectSharedThreads(frameW, frameH, anchorX, anchorY) {
      if (!(frameW > 0 && frameH > 0) || gone) return;
      const boxLeft = -0.70 * frameW;
      const boxTop = -0.13 * frameH;
      const boxW = 1.40 * frameW;
      const boxH = 0.34 * frameH;
      threadsCssW = boxW;
      threadsCssH = boxH;
      threads.style.left = boxLeft.toFixed(2) + 'px';
      threads.style.top = boxTop.toFixed(2) + 'px';
      threads.style.width = boxW.toFixed(2) + 'px';
      threads.style.height = boxH.toFixed(2) + 'px';
      const dpr = Math.min(devicePixelRatio || 1, 1.5);
      const cw = Math.max(1, Math.min(1800, Math.round(boxW * dpr)));
      const ch = Math.max(1, Math.round(cw * boxH / boxW));
      if (threads.width !== cw || threads.height !== ch) {
        threads.width = cw;
        threads.height = ch;
      }
      const sx = cw / boxW;
      const sy = ch / boxH;
      pen.setTransform(sx, 0, 0, sy, -boxLeft * sx, -boxTop * sy);
      pen.lineCap = pen.lineJoin = 'round';
      pen.globalCompositeOperation = 'lighter';
      const vwUnit = bedWidth * (innerWidth || frameW) / 128000;
      // Shift the clip boundary down by half a canvas pixel so anti-aliasing
      // on the clip edge never leaks faint alpha onto rows centered above the crest.
      const aaOffset = 0.5 * (boxH / ch);
      const clipLeft = boxLeft - 2;
      const clipRight = boxLeft + boxW + 2;
      clipBox = { left: clipLeft, top: boxTop - 2, right: clipRight, bottom: boxTop + boxH + 2 };
      clipRidge = [];
      for (let xPx = clipLeft; xPx < clipRight; xPx += 2) {
        clipRidge.push([xPx, ridge(xPx / vwUnit, 0) * vwUnit + aaOffset]);
      }
      clipRidge.push([clipRight, ridge(clipRight / vwUnit, 0) * vwUnit + aaOffset]);
      const project = openingProjector(frameW, frameH, anchorY);
      const footPx = anchorX * frameW;
      const footPy = anchorY * frameH;
      projectedPaths = nearFoot.paths.map(({ points, arrival, light, order }) => {
        const pts = points.map(([x, y, z]) => {
          const [px, py] = project(x, y, z);
          return [px - footPx, py - footPy];
        });
        const p0 = pts[0], p1 = pts[pts.length - 1];
        const ink = pen.createLinearGradient(p0[0], p0[1], p1[0], p1[1]);
        ink.addColorStop(0, heatRgba(Math.min(1, light * 0.96), 1));
        ink.addColorStop(0.55, heatRgba(light * 0.62, 0.78));
        ink.addColorStop(1, heatRgba(light * 0.30, 0));
        return { pts, arrival, light, order, ink };
      });
      if (rootAge > 0) paintThreads(rootAge);
    };
    play(ground, [{opacity:0}, {opacity:1}], 235, {delay:fall, fill:'backwards'});
    play(ground, [{opacity:1}, {opacity:.78}, {opacity:1}], 3680,
      {delay:fall + 1300, iterations:Infinity, easing:'ease-in-out', fill:'forwards'});

    paintThreads = function paintProjectedThreads(age) {
      const boxLeft = -0.5 * threadsCssW;
      const boxTop = -0.13 / 0.34 * threadsCssH;
      pen.clearRect(boxLeft - 2, boxTop - 2, threadsCssW + 4, threadsCssH + 4);
      const pxScale = Math.max(0.75, Math.min(1.25, threadsCssW / 1400));
      pen.save();
      pen.beginPath();
      if (clipRidge.length) {
        pen.moveTo(clipRidge[0][0], clipRidge[0][1]);
        for (let i = 1; i < clipRidge.length; i++) pen.lineTo(clipRidge[i][0], clipRidge[i][1]);
        pen.lineTo(clipBox.right, clipBox.bottom);
        pen.lineTo(clipBox.left, clipBox.bottom);
        pen.closePath();
        pen.clip();
      }
      for (const { pts, light, arrival, ink, order } of projectedPaths) {
        if (age <= arrival[0]) continue;
        const intensity = light * smooth((age - arrival[0]) / 95);
        pen.strokeStyle = ink;
        pen.beginPath();
        pen.moveTo(pts[0][0], pts[0][1]);
        let i = 1;
        for (; i < pts.length && arrival[i] <= age; i++) {
          const [x, y] = pts[i];
          pen.lineTo(x, y);
          if (i % 5 === 3) {
            pen.globalAlpha = intensity * 0.50 * (1 - i / pts.length) * smooth((age - arrival[i]) / 110);
            const r = 3.5 * pxScale;
            pen.drawImage(ember, x - r, y - r, 2 * r, 2 * r);
          }
        }
        if (i < pts.length) {
          const t = (age - arrival[i - 1]) / (arrival[i] - arrival[i - 1]);
          const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
          const x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
          pen.lineTo(x, y);
          pen.globalAlpha = intensity * 0.62 * (1 - (i - 1 + t) / (pts.length - 1));
          const r = (order ? 3.8 : 7.5) * pxScale;
          pen.drawImage(ember, x - r, y - r, 2 * r, 2 * r);
        }
        pen.globalAlpha = 0.08 * intensity;
        pen.lineWidth = (order ? 2.8 : 5.2) * pxScale;
        pen.stroke();
        pen.globalAlpha = intensity;
        pen.lineWidth = (order === 0 ? 1.55 : order === 1 ? 1.0 : 0.70) * pxScale;
        pen.stroke();
      }
      pen.restore();
    };
    {
      const initFrame = root.getBoundingClientRect();
      if (initFrame.width > 0 && initFrame.height > 0) {
        projectThreads(initFrame.width, initFrame.height, landingX, landingY);
      }
    }
    // Trace the same ridge as the soil and roots, once. The clip rises with
    // the earth. Its inverse translation keeps the flight in camera space.
    // Only the growing filaments can now throw light below the surface.
    const toVw = x => (x * bedWidth / 1280).toFixed(4) + 'vw';
    const edgePoints = ['-100vw -150vh', '100vw -150vh'];
    for (let x = 640; x >= -640; x -= 8) edgePoints.push(toVw(x) + ' ' + toVw(ridge(x, 0)));
    const above = layer(cameraRig, 'width:1px;height:1px;clip-path:polygon(' + edgePoints.join(',') + ')');
    above.className = 'entry-above-ground';
    approachGround(above);
    const contact = layer(above, 'width:0;height:0;top:' + toVw(ridge(0, 0)));
    const focus = layer(contact, 'width:38vmin;height:15vmin;transform:translate(-50%,-50%);background:radial-gradient(ellipse,#ffe2a994,#ffb74752 5%,#f2832120 23%,transparent 69%)');
    play(contact, [{opacity:0}, {opacity:1}], 235, {delay:fall, fill:'backwards'});
    play(focus, [{transform:'translate(-50%,-50%) scale(.09)'}, {transform:'translate(-50%,-50%) scale(1)'}],
      1050, {delay:fall, easing:'ease-out'});
    play(focus, [{opacity:.64}, {offset:.32,opacity:1}, {offset:.74,opacity:.5}, {opacity:.64}],
      3040, {delay:fall, iterations:Infinity, easing:'ease-in-out'});

    const spark = layer(above, 'width:0;height:0');
    approachGround(spark, -1);
    // At its final tilt the lower rim sits .44 diameters below centre.
    const mover = layer(spark, 'width:0;height:0;--diameter:clamp(9px,1.35vmin,18px);top:calc('
      + toVw(ridge(0, 0)) + ' - var(--diameter) * .44)');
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
    // Keep breathing through a slow scene load without a separate frame loop.
    const breaths = [[0,0], [.17,1], [.47,.08], [.68,.82], [1,0]];
    const breathe = (el, delay, pose) => play(el, breaths.map(([offset, u]) => ({
      offset, easing:'ease-in-out', ...pose(u),
    })), 4620, {delay, iterations:Infinity});
    breathe(kernel, 0, u => ({opacity:.83 + .17*u, transform:'scale(' + (.97 + .065*u) + ')'}));
    breathe(aura, 165, u => ({
      opacity:.62 + .36*u,
      transform:'translate(-50%,-50%) scale(' + (.82 + .32*u) + ')',
    }));
    const route = Array.from({length:61}, (_,i) => {
      const t = i / 60;
      // Pure organic wind-bob damped to 0 at endpoints; cameraRig carries Stage 1 drift.
      const damp = Math.sin(t * Math.PI);
      const x = damp * 3.6 * Math.sin(7.7 * t + .7) * (portrait ? 1.15 : 1);
      const y = damp * 2.35 * Math.sin(10 * t + .9) * (portrait ? .58 : 1);
      return { transform:'translate3d(' + x.toFixed(4) + 'vw,' + (-y).toFixed(4) + 'vh,0)' };
    });
    play(mover, route, fall);
    play(mover, [{opacity:1}, {opacity:.76}], 780, {delay:fall, fill:'forwards', easing:'ease-in-out'});
    let finalTime = 0;
    const time = () => gone ? finalTime : Math.max(0, clock.currentTime || 0);
    // No work during the flight. Bound a single dropped frame so that a
    // slow shader build can't reveal an entire fan of roots in one paint.
    let lastSample = 0, rootFrame;
    function traceRoots() {
      if (released || gone) return;
      const age = Math.max(0, time() - fall);
      if (age > lastSample) {
        rootAge += Math.min(64, age - lastSample);
        lastSample = age;
        paintThreads(rootAge);
      }
      if (rootAge < lastArrival) rootFrame = requestAnimationFrame(traceRoots);
    }
    const rootTimer = setTimeout(traceRoots, fall - 40);
    function endTrace() {
      clearTimeout(rootTimer);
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
    function stop() {
      if (gone) return;
      clearStartupWatch();
      endTrace();
      finalTime = time();
      gone = true;
      for (const anim of layers) anim.cancel();
      layers.length = 0;
      projectedPaths.length = 0;
      root.querySelectorAll('canvas').forEach(canvas => { canvas.width = canvas.height = 0; });
      root.remove();
      stage.style.removeProperty('opacity');
      grain?.style.removeProperty('opacity');
      observer?.disconnect();
      removeEventListener('visibleviewportchange', onResize);
      removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', visibility);
    }
    function visibility() {
      watchStartup();
      for (const a of layers) {
        if (document.hidden && a.playState === 'running') a.pause();
        else if (!document.hidden && a.playState === 'paused') a.play();
      }
    }
    function dismiss() {
      if (gone || dismissing) return;
      dismissing = true;
      const anim = root.animate([{opacity:0}],{duration:240,fill:'forwards'});
      anim.onfinish = stop;
      anim.oncancel = stop;
    }
    addEventListener('visibleviewportchange', onResize);
    addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', visibility);
    visibility();
    const DEFAULT_GROUND_SPAN = .64 * 5.775;
    window.__macroEntry = {
      layout, startupProgress,
      get contact() { return frozenContact || snapshotContact(root.getBoundingClientRect()); },
      get landingY() { return frozenContact ? frozenContact.y : landingY; },
      get released() { return released; },
      get gone() { return gone; },
      status() {
        const age = Math.max(0, time() - fall);
        return { firstImpact:time() >= fall, pending:time() < fall, falling:time() < fall,
          impactAgeSeconds:age / 1000, rootAgeMs:rootAge, firstImpactAt:time() >= fall ? fall / 1000 : -1, released };
      },
      gather() {
        startupProgress();
        // Count time spent waiting for the renderer as part of the breath.
        // On a slow load the roots are already lit. Start the stalk now.
        const remaining = Math.max(0, 1200 - this.status().impactAgeSeconds * 1000);
        const duration = Math.min(600, remaining);
        const delay = remaining - duration;
        if (duration && !armed && !gone) {
          armed = true;
          for (const el of [focus,mover]) {
            play(el,[{opacity:1}],duration,{delay,fill:'forwards',easing:'ease-in-out'});
          }
        }
        return remaining;
      },
      strike() {
        endTrace();
        if (!frozenContact) frozenContact = snapshotContact(root.getBoundingClientRect());
        released = true;
        if (time() < fall) dismiss();
      },
      // Follow the true perspective projection of the stalk during pullback.
      grow(x, y, scale, seconds, groundSpan) {
        if (gone || dismissing || !released) return;
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(scale)
            || !Number.isFinite(seconds)) return;
        const span = Number.isFinite(groundSpan) && groundSpan > 0 ? groundSpan : DEFAULT_GROUND_SPAN;
        const u = Math.max(0, seconds) / span;
        if (u >= .635) { stop(); return; }
        if (seconds > 0 && (visibleSince != null || remainingMs > 0)) {
          clearStartupWatch();
          visibleSince = null;
        }
        const anchorX = frozenContact ? frozenContact.x : landingX;
        const anchorY = frozenContact ? frozenContact.y : landingY;
        site.style.left = (100 * x) + '%';
        horizon.style.top = site.style.top = (100 * y) + '%';
        // Trade the 2D canvas strokes for their shared 3D twins in groundGroup
        // before the stalk widens. Drive all post-release fades from the single
        // GROWTH.ground schedule so 2D soil stays visible until 3D coverage arrives.
        const handoffU = .32 / DEFAULT_GROUND_SPAN;
        if (u < handoffU && rootAge < lastArrival) paintThreads(rootAge + seconds * 1000);
        const sceneMix = smooth(u / handoffU);
        stage.style.setProperty('opacity', String(sceneMix), 'important');
        threads.style.opacity = String(1 - sceneMix);
        contact.style.opacity = String(1 - sceneMix);
        if (grain) grain.style.opacity = String(.017 + .028 * smooth(u / .487));
        site.style.transform = 'scale(' + scale + ')';
        root.style.opacity = String(1 - smooth(u / .635));
        site.style.opacity = String(1 - smooth((u - .12) / .38));
        bed.style.opacity = String(1 - smooth((u - .15) / .35));
        spark.style.opacity = String(1 - sceneMix);
        // Project each airborne point P as the new foot plus the camera's
        // depth ratio times (P - original foot). This scales both fleck
        // diameters and separation together, even during a slow frame.
        const dx = (x - scale * anchorX) * 100;
        const dy = (y - scale * anchorY) * 100;
        field.style.transform = 'translate3d(' + dx + '%,' + dy + '%,0) scale(' + scale + ')';
      },
      dismiss, stop,
    };
    performance.mark('macro-first-frame');
  } catch (error) {
    root.remove();
    console.warn('Using the standard spore entry', error);
  }
})();
