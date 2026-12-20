// First paint has no imports or GL dependency. Paint a handful of depth planes
// once, then let the compositor carry the fall while Three builds the scene.
(() => {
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
    let rootsSnapshot = null;
    let fontsSettled = !document.fonts || document.fonts.status === 'loaded';
    let observer;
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
    const threadWidth = portrait ? 124 : 77;
    // Convert the exact earth profile into filament canvas coordinates.
    // The topmost threads skim it while the later branches descend.
    const ratio = (threadWidth / 1660) / (bedWidth / 1280);
    const surface = x => ridge(x * ratio, 0) / ratio;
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
    play(ground, [{opacity:1}, {opacity:.78}, {opacity:1}], 3680,
      {delay:fall + 1300, iterations:Infinity, easing:'ease-in-out', fill:'forwards'});

    function paintThreads(age, sink = 0) {
      pen.clearRect(-830, -32, 1660, 320);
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
      if (sink > .001) {
        pen.save();
        pen.globalCompositeOperation = 'source-atop';
        pen.globalAlpha = Math.min(1, sink) * .64;
        pen.fillStyle = '#c46212';
        pen.fillRect(-830, -32, 1660, 320);
        pen.restore();
      }
    }

    // Trace the same ridge as the soil and roots, once. The clip rises with
    // the earth. Its inverse translation keeps the flight in camera space.
    // Only the growing filaments can now throw light below the surface.
    const toVw = x => (x * bedWidth / 1280).toFixed(4) + 'vw';
    // Foreshortened warm golden-amber subsurface swell on the soil plane that
    // breathes smoothly outward from the sunken spore without white blow-out.
    const soilPulse = layer(cameraRig, 'width:' + (portrait ? 132 : 96) + 'vw;height:' + (portrait ? 46 : 34)
      + 'vw;left:0;top:' + toVw(ridge(0, 0)) + ';transform:translate(-50%,-50%) scale(.12)'
      + ';background:radial-gradient(ellipse 26% 28% at 50% 50%,rgba(255,214,126,.46) 0%,rgba(240,154,48,.30) 38%,rgba(204,108,22,.10) 72%,rgba(140,60,8,0) 100%),'
      + 'radial-gradient(closest-side at 50% 50%,rgba(232,144,44,.32) 0%,rgba(198,106,24,.19) 32%,rgba(148,68,12,.08) 60%,rgba(96,38,6,0) 92%)');
    soilPulse.style.setProperty('opacity', '0');
    soilPulse.className = 'entry-soil-pulse';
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
    let rootAge = 0, lastSample = 0, rootFrame;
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
      paths.length = 0;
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
        rootAge,
        lastArrival,
        unit: threadWidth / (2 * 830 * 100),
        origin: surface(0),
      });
    }
    window.__macroEntry = {
      layout, startupProgress,
      get contact() { return frozenContact || snapshotContact(root.getBoundingClientRect()); },
      get landingY() { return frozenContact ? frozenContact.y : landingY; },
      takeRoots() {
        return rootsSnapshot || buildRootsSnapshot();
      },
      get released() { return released; },
      get gone() { return gone; },
      status() {
        const age = Math.max(0, time() - fall);
        return { firstImpact:time() >= fall, pending:time() < fall, falling:time() < fall,
          impactAgeSeconds:age / 1000, firstImpactAt:time() >= fall ? fall / 1000 : -1, released };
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
        if (!rootsSnapshot) rootsSnapshot = buildRootsSnapshot();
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
        // Trade the canvas strokes for their projected twins before the
        // stalk widens. No foreground threads remain across the stem.
        // Drive all post-release fades from the single GROWTH.ground schedule
        // so 2D soil stays visible until 3D ground coverage arrives.
        const handoffU = .32 / DEFAULT_GROUND_SPAN;
        const sink = smooth(u / .16);
        if (u < handoffU) {
          paintThreads(Math.min(lastArrival, rootAge + seconds * 1000), sink);
          threads.style.transform = 'translate(-50%,calc(-10% + ' + (sink * 14).toFixed(2)
            + 'px)) scale(' + (1 - .032 * sink).toFixed(4) + ',' + (1 - .10 * sink).toFixed(4) + ')';
        }
        const sceneMix = smooth(u / handoffU);
        // Beat 2: unhurried, graceful golden-amber pulse breathing outward from (0, 0).
        const pRaw = Math.max(0, Math.min(1, (u - .020) / .56));
        const pEase = 1 - Math.pow(1 - pRaw, 1.75);
        const pulseScale = .12 + 1.24 * pEase;
        const pulseA = smooth((u - .015) / .085) * (1 - smooth((u - .18) / .38));
        soilPulse.style.transform = 'translate(-50%,-50%) scale(' + pulseScale.toFixed(4) + ')';
        soilPulse.style.setProperty('opacity', pulseA.toFixed(4));
        stage.style.setProperty('opacity', String(sceneMix), 'important');
        threads.style.opacity = String(1 - sceneMix);
        const gatherScale = 1 + .08 * smooth((u - .02) / .08);
        contact.style.transform = 'translateY(' + (sceneMix * 3.5).toFixed(2) + 'px) scale(' + gatherScale.toFixed(4) + ')';
        contact.style.opacity = String(1 - smooth((u - .02) / (handoffU * 1.25)));
        if (grain) grain.style.opacity = String(.017 + .028 * smooth(u / .487));
        site.style.transform = 'scale(' + scale + ')';
        root.style.opacity = String(1 - smooth(u / .635));
        site.style.opacity = String(1 - smooth((u - .20) / .40));
        bed.style.opacity = String(1 - smooth((u - .15) / .35));
        spark.style.opacity = String(1 - sceneMix);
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
