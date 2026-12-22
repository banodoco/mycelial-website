// The original film carousel owns Creative. The other views share one on-demand globe.
(() => {
  const root = document.querySelector('[data-collage]');
  if (!root) return;
  const slide = root.closest('.slide'),
    vis = root.closest('.vis'),
    world = vis.querySelector('.world');
  const trigger = slide.querySelector('.lens-trigger'),
    menu = slide.querySelector('#lens-menu'),
    items = [...menu.children];
  const summary = slide.querySelector('.vc-copy .body');
  const next = slide.querySelector('.lens-next');
  const summaries = items.map((item) => item.dataset.summary || summary.textContent);
  const nextLabel = (n) =>
    n < items.length - 1 ? 'Explore ' + items[n + 1].textContent + ' potential' : 'See the problem';
  const advanceSlide = () => {
    const btn = document.getElementById('nextBtn');
    if (btn && !btn.disabled) btn.click();
    else dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
  };
  const tiles = [...root.querySelectorAll('.vc-tile')];
  const cells = [
    [7, 9],
    { url: '../assets/contributor-portraits/filmmakers/calvin-herbst.jpg' },
    [14, 5],
    [11, 2],
    [18, 7],
    { url: '../assets/contributor-portraits/filmmakers/schmede.jpg' },
    { url: '../assets/contributor-portraits/filmmakers/davidmaruscsak00.jpg' },
  ];
  const initials = ['VF', 'CH', 'MR', 'EC', 'SS', 'SC', 'DM'];
  // The monogram is the visible state of a cell with no image at all, or one that fails to decode.
  function monogram(el, fallback) {
    el.style.backgroundImage = '';
    el.style.backgroundSize = '';
    el.style.backgroundPosition = '';
    el.classList.add('is-monogram');
    el.textContent = typeof fallback === 'string' && fallback.trim() ? fallback.trim() : '?';
  }
  function portrait(el, cell, fallback) {
    el.classList.remove('is-monogram');
    el.style.backgroundRepeat = 'no-repeat';
    el.style.backgroundSize = 'cover';
    el.style.backgroundPosition = 'center';
    if (Array.isArray(cell) && cell.length === 2) {
      // A [column, row] cell indexes the shared portrait sprite.
      el.textContent = '';
      el.style.backgroundImage = 'url("../assets/contributor-portraits/profile-sprite.jpg")';
      el.style.backgroundSize = '2000% 1000%';
      el.style.backgroundPosition = (cell[0] / 19) * 100 + '% ' + (cell[1] / 9) * 100 + '%';
      return;
    }
    if (cell && typeof cell.url === 'string' && cell.url) {
      // A { url } cell is a real portrait; a decode failure drops to the monogram.
      el.textContent = '';
      el.style.backgroundImage = 'url("' + cell.url + '")';
      const probe = new Image();
      probe.onerror = () => monogram(el, fallback);
      probe.src = cell.url;
      return;
    }
    monogram(el, fallback);
  }
  tiles.forEach((tile, i) => {
    const badge = document.createElement('span');
    badge.className = 'vc-portrait';
    badge.setAttribute('aria-hidden', 'true');
    // Keep the portrait atlas out of the opening film's critical request path.
    if (Array.isArray(cells[i]) && document.readyState !== 'complete') {
      addEventListener('load', () => portrait(badge, cells[i], initials[i]), { once: true });
    } else portrait(badge, cells[i], initials[i]);
    tile.querySelector('.vc-name')?.prepend(badge);
  });
  let lens = 0,
    request = 0,
    globe,
    loading,
    closeTimer,
    hovered = false;
  const active = () =>
    slide.classList.contains('on') && !document.hidden && !document.querySelector('#overview.on');
  // A globe that never arrives must not leave the lens controls looking dead. One polite line under the copy says
  // so, with a retry; it clears on the next successful load or lens switch, and being positioned it moves nothing.
  const status = document.createElement('p');
  status.className = 'vc-globe-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-atomic', 'true');
  status.hidden = true;
  status.style.cssText = 'position:absolute;top:calc(100% + .35rem);left:0;margin:0;max-width:44ch;padding:.25rem .55rem;' +
    'border-radius:6px;background:rgba(8,7,6,.7);color:#e9dfc9;font:400 .85rem/1.35 system-ui,sans-serif;pointer-events:none';
  const statusText = document.createElement('span');
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.textContent = 'Retry';
  retry.style.cssText = 'pointer-events:auto;margin-left:.5rem;padding:.05rem .45rem;border:1px solid currentColor;' +
    'border-radius:4px;background:none;color:inherit;font:inherit;cursor:pointer';
  let failedLens = 0;
  const clearStatus = () => {
    if (status.contains(document.activeElement)) trigger.focus({ preventScroll: true });
    status.hidden = true;
    statusText.textContent = '';
  };
  const showFailure = (n) => {
    failedLens = n;
    status.hidden = false;
    statusText.textContent = 'The interactive globe couldn’t load.';
  };
  retry.onclick = (e) => {
    // The notice lives inside the deck: a retry tap must never read as a tap on the slide and advance it.
    e.stopPropagation();
    loading = null; // A failed import cached nothing, so the retry really re-imports.
    clearStatus();
    choose(failedLens || lens + 1);
  };
  status.append(statusText, ' ', retry);
  slide.querySelector('.vc-copy')?.append(status);
  const load = () => {
    if (!loading)
      loading = import('./globe.js')
        .then(() => {
          globe = window.createDeckGlobe(world, root, tiles, portrait, cells, initials);
          return globe;
        })
        .catch((error) => {
          loading = null;
          console.error('Globe unavailable', error);
          return null;
        });
    return loading;
  };
  function close(focus = false) {
    clearTimeout(closeTimer);
    menu.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    hovered = false;
    if (focus) trigger.focus({ preventScroll: true });
  }
  function open(focus = false, reverse = false) {
    clearTimeout(closeTimer);
    const r = trigger.getBoundingClientRect(),
      b = slide.getBoundingClientRect();
    menu.style.top = r.bottom - b.top + 4 + 'px';
    menu.style.left = Math.max(8, Math.min(r.left - b.left - 8, b.width - 175)) + 'px';
    menu.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    if (focus)
      items
        .filter((b) => !b.hidden)
        .at(reverse ? -1 : 0)
        .focus({ preventScroll: true });
    load();
  }
  function leave(e) {
    if (e.pointerType === 'mouse' && !menu.contains(document.activeElement))
      closeTimer = setTimeout(() => close(), 190);
  }
  trigger.onpointerenter = (e) => {
    if (e.pointerType === 'mouse' && menu.hidden) {
      hovered = true;
      open();
    } else clearTimeout(closeTimer);
  };
  trigger.onpointerleave = menu.onpointerleave = leave;
  menu.onpointerenter = () => clearTimeout(closeTimer);
  trigger.onclick = (e) => {
    if (!e.detail) {
      open(true);
      return;
    }
    if (menu.hidden || hovered) {
      hovered = false;
      open();
    } else close();
  };
  trigger.onkeydown = menu.onkeydown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(true);
      return;
    }
    if (e.key === 'Tab') {
      close(true);
      return;
    }
    const dir = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const options = items.filter((i) => !i.hidden),
      index = options.indexOf(document.activeElement);
    if (index < 0) open(true, dir < 0);
    else options[(index + dir + options.length) % options.length].focus({ preventScroll: true });
  };
  function outside(e) {
    if (!menu.hidden && !menu.contains(e.target) && !trigger.contains(e.target)) close();
  }
  window.deckOverlay.register({
    isOpen: () => !menu.hidden,
    contains: (target) => menu.contains(target) || trigger.contains(target),
    close: (reason) => close(reason === 'escape'),
  });
  document.addEventListener('focusin', outside);
  const caption = vis.querySelector('.vc-label');
  let finishFlight = null;
  function cancelFlights() {
    finishFlight?.();
  }
  // Sample each tile's visible square crop (live frame if playing, else cached still) into RGB.
  const SAMPLE_SIZE = 16;
  const tileSamples = new Map();
  let sampleCanvas = null,
    sampleCtx = null;
  const parseObjPos = (str) => {
    const parts = String(str || '50% 50%').trim().split(/\s+/);
    const x = parseFloat(parts[0]);
    const y = parseFloat(parts[1] ?? parts[0]);
    return [
      Number.isFinite(x) ? Math.max(0, Math.min(1, x / 100)) : 0.5,
      Number.isFinite(y) ? Math.max(0, Math.min(1, y / 100)) : 0.5,
    ];
  };
  function drawSquareCrop(media, sw, sh, posStr) {
    if (!sampleCanvas) {
      sampleCanvas = document.createElement('canvas');
      sampleCanvas.width = sampleCanvas.height = SAMPLE_SIZE;
      sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (!sampleCtx || !sw || !sh) return null;
    const [px, py] = parseObjPos(posStr);
    const side = Math.min(sw, sh);
    const sx = (sw - side) * px;
    const sy = (sh - side) * py;
    sampleCtx.clearRect(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    sampleCtx.drawImage(media, sx, sy, side, side, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    return sampleCtx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;
  }
  function getTileSample(tile) {
    const video = tile.querySelector('video');
    const img = tile.querySelector('img');
    const posStr = tile.dataset.square || '50% 50%';
    if (tile.classList.contains('is-live') && video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
      try {
        const data = drawSquareCrop(video, video.videoWidth, video.videoHeight, posStr);
        if (data) return { data, size: SAMPLE_SIZE };
      } catch {}
    }
    const src = img?.currentSrc || img?.src || '';
    const cached = tileSamples.get(tile);
    if (cached && cached.src === src) return cached;
    if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
      try {
        const data = drawSquareCrop(img, img.naturalWidth, img.naturalHeight, posStr);
        if (data) {
          const entry = { src, data, size: SAMPLE_SIZE };
          tileSamples.set(tile, entry);
          return entry;
        }
      } catch {}
    }
    return cached || null;
  }
  function sampleColor(sample, u, v, fallbackR, fallbackG, fallbackB) {
    if (!sample) return [fallbackR, fallbackG, fallbackB];
    const s = sample.size;
    const x = Math.max(0, Math.min(s - 1, Math.floor(u * s)));
    const y = Math.max(0, Math.min(s - 1, Math.floor(v * s)));
    const o = (y * s + x) * 4;
    const d = sample.data;
    if (d[o + 3] < 20) return [fallbackR, fallbackG, fallbackB];
    return [d[o], d[o + 1], d[o + 2]];
  }
  root.activeLens = () => lens;
  root.getGlobe = () => globe || null;
  root.tileColorSampler = { getSample: getTileSample, sampleColor, size: SAMPLE_SIZE };
  // Sample projected film planes, hero filmmaker anchors, and stratified globe points.
  // Read geometry once, then draw the curved 3D color-morphing flight on a temporary canvas.
  function fly(points, entering, targetLens, liveBundle) {
    const faces = root.faces().sort((a, b) => a.far - b.far);
    const bounds = vis.getBoundingClientRect();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const useLive = !!liveBundle && liveBundle.items.length > 0 && globe?.projectTargets?.(liveBundle);
    const targetCount = useLive ? liveBundle.items.length : points?.length || 0;
    if (!targetCount || !faces.length || !ctx || !bounds.width) return false;
    const goldR = 255,
      goldG = targetLens === 2 ? 217 : 207,
      goldB = targetLens === 2 ? 150 : 128;
    const tint = targetLens === 2 ? '#ffd996' : '#ffcf80';
    canvas.className = 'vc-flight';
    canvas.setAttribute('aria-hidden', 'true');
    const dpr = Math.min(devicePixelRatio, 1.5);
    canvas.width = Math.round(bounds.width * dpr);
    canvas.height = Math.round(bounds.height * dpr);
    ctx.scale(dpr, dpr);
    const films = [];
    // More samples for the large foreground prints, fewer for the back row.
    const weight = faces.reduce((sum, f) => sum + 1 - 0.76 * f.far, 0);
    const faceSamples = new Map();
    faces.forEach((f) => {
      const side = Math.max(2, Math.round(Math.sqrt((targetCount * (1 - 0.76 * f.far)) / weight)));
      const sample = getTileSample(f.tile);
      faceSamples.set(f.tile, sample);
      const [x0, y0] = f.at(0, 0);
      const [x1, y1] = f.at(1, 0);
      const [x2, y2] = f.at(0, 1);
      const cellW = Math.max(3, Math.min(28, (Math.hypot(x1 - x0, y1 - y0) / side) * 0.96));
      const cellH = Math.max(3, Math.min(28, (Math.hypot(x2 - x0, y2 - y0) / side) * 0.96));
      for (let j = 0; j < side; j++)
        for (let i = 0; i < side; i++) {
          const u = (i + 0.5) / side,
            v = (j + 0.5) / side;
          const [x, y] = f.at(u, v);
          const [r, g, b] = sampleColor(sample, u, v, goldR, goldG, goldB);
          films.push({ x, y, r, g, b, cellW, cellH, light: (1 - 0.68 * f.far) * f.through(x, y) });
        }
    });
    // Match nearby longitudes to keep a little of each print together.
    films.sort((a, b) => a.x - b.x);
    // Hero identity-preserving anchor flights linking each collage film card to its globe/halo pin.
    const pinPts = globe?.pinAnchors?.(targetLens) || [];
    const heroes = [];
    faces.forEach((f) => {
      const idx = tiles.indexOf(f.tile);
      const pin = pinPts[idx];
      if (idx < 0 || !pin) return;
      const [fx, fy] = f.at(0.5, 0.5);
      const [hr, hg, hb] = sampleColor(faceSamples.get(f.tile), 0.5, 0.5, goldR, goldG, goldB);
      heroes.push({
        idx,
        fx: fx - bounds.left,
        fy: fy - bounds.top,
        px: pin.x - bounds.left,
        py: pin.y - bounds.top,
        r: hr,
        g: hg,
        b: hb,
        bend: Math.sin(idx * 2.1 + 0.4) * 58,
        visible: pin.visible !== false,
      });
    });
    let particles;
    if (useLive) {
      // Map every card sample 1:1 onto visible front-hemisphere targets so back-hemisphere
      // dots (collapsed to ox=0, oy=0 in projectTargets) never carve holes out of the cards.
      const visOrder = [];
      for (let k = 0; k < targetCount; k++) {
        if (liveBundle.tVis[k] > 0.15) visOrder.push(k);
      }
      if (!visOrder.length) {
        for (let k = 0; k < targetCount; k++) visOrder.push(k);
      }
      visOrder.sort((a, b) => liveBundle.tx[a] - liveBundle.tx[b]);
      const delayDiv = entering ? 720 : 840;
      particles = films.map((film, i) => {
        const targetIdx = visOrder[Math.floor((i * visOrder.length) / films.length)];
        const bend = Math.sin(i * 7.31) * 42;
        const zArc = 0.25 + 0.75 * (liveBundle.tDepth[targetIdx] || 0.4);
        return {
          targetIdx,
          fx: film.x - bounds.left,
          fy: film.y - bounds.top,
          r: film.r,
          g: film.g,
          b: film.b,
          cellW: film.cellW,
          cellH: film.cellH,
          bend,
          zArc,
          delay: ((i * 37) % 101) / delayDiv,
          size: liveBundle.tSize[targetIdx],
          light: film.light,
        };
      });
    } else {
      points.sort((a, b) => a.x - b.x);
      const sourceList = entering ? points : films;
      particles = sourceList.map((_, i) => {
        const land = entering ? points[i] : points[Math.floor((i * points.length) / films.length)];
        const film = entering ? films[Math.floor((i * films.length) / points.length)] : films[i];
        const a = entering ? film : land,
          b = entering ? land : film;
        const bend = Math.sin(i * 7.31) * 42;
        const zArc = 0.25 + 0.75 * (land.depth || 0.4);
        return {
          targetIdx: -1,
          fx: film.x - bounds.left,
          fy: film.y - bounds.top,
          x: a.x - bounds.left,
          y: a.y - bounds.top,
          dx: b.x - a.x,
          dy: b.y - a.y,
          r: film.r,
          g: film.g,
          b: film.b,
          cellW: film.cellW,
          cellH: film.cellH,
          bend,
          zArc,
          delay: ((i * 37) % 101) / (entering ? 720 : 840),
          size: land.size,
          light: film.light,
        };
      });
    }
    vis.append(canvas);
    const duration = entering ? 1780 : 1750;
    // Overlap artwork dissolve and globe coalescence so there is never a dark void.
    // On return, dissolve the world while gold dots lift off, then resolve the real cards
    // only once the color-morphed dots pack into the 7 card silhouettes.
    const worldFade = world.animate(
      entering
        ? [{ opacity: 0 }, { opacity: 1, offset: 0.22 }, { opacity: 1 }]
        : [{ opacity: 1 }, { opacity: 1, offset: 0.52 }, { opacity: 0, offset: 0.8 }, { opacity: 0 }],
      { duration, fill: 'both', easing: 'ease-in-out' },
    );
    const rootFade = root.animate(
      entering
        ? [{ opacity: 1 }, { opacity: 0.65, offset: 0.2 }, { opacity: 0, offset: 0.48 }, { opacity: 0 }]
        : [{ opacity: 0 }, { opacity: 0, offset: 0.64 }, { opacity: 1, offset: 0.94 }, { opacity: 1 }],
      { duration, fill: 'both', easing: 'ease-in-out' },
    );
    const capFade = caption.animate(
      entering
        ? [{ opacity: 1 }, { opacity: 0, offset: 0.34 }, { opacity: 0 }]
        : [{ opacity: 0 }, { opacity: 0, offset: 0.68 }, { opacity: 1, offset: 0.96 }, { opacity: 1 }],
      { duration, fill: 'both', easing: 'ease-in-out' },
    );
    const fades = [worldFade, rootFade, capFade];
    let frame;
    finishFlight = () => {
      finishFlight = null;
      cancelAnimationFrame(frame);
      canvas.remove();
      fades.forEach((a) => a.cancel());
      endSwitch();
    };
    const ease = (v) => {
      const t = Math.max(0, Math.min(1, v));
      return t * t * (3 - 2 * t);
    };
    const start = performance.now();
    function draw(now) {
      const t = (now - start) / duration;
      if (t >= 1) {
        cancelFlights();
        return;
      }
      // Drive progressive globe coalescence/dissolution in lockstep with particle flight.
      globe?.setEmerge?.(entering ? t : Math.max(0, 1 - t / 0.55));
      if (useLive) globe.projectTargets(liveBundle);
      ctx.clearRect(0, 0, bounds.width, bounds.height);
      const alpha = entering
        ? ease(t / 0.14) * ease((1 - t) / 0.22)
        : ease(t / 0.08) * ease((1 - t) / 0.22);
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const u = entering
          ? ease((t - 0.04 - p.delay) / 0.68)
          : ease((t - 0.08 - p.delay) / 0.6);
        const globeShare = entering ? u : 1 - u;
        const arc = 4 * u * (1 - u);
        let sx, sy, dx, dy, targetSize, visMul = 1;
        if (useLive) {
          const ti = p.targetIdx;
          const liveX = liveBundle.tx[ti] - bounds.left;
          const liveY = liveBundle.ty[ti] - bounds.top;
          sx = entering ? p.fx : liveX;
          sy = entering ? p.fy : liveY;
          dx = (entering ? liveX : p.fx) - sx;
          dy = (entering ? liveY : p.fy) - sy;
          targetSize = liveBundle.tSize[ti];
          const tVis = liveBundle.tVis[ti];
          visMul = entering ? Math.max(tVis, ease((1 - u) / 0.35)) : Math.max(tVis, ease(u / 0.22));
          if (visMul <= 0.02) continue;
        } else {
          sx = p.x;
          sy = p.y;
          dx = p.dx;
          dy = p.dy;
          targetSize = p.size;
        }
        // Bidirectional color morph: true artwork RGB <-> luminous planet gold.
        const cm = globeShare <= 0 ? 0 : globeShare >= 1 ? 1 : ease((globeShare - 0.04) / 0.92);
        if (cm >= 0.996) {
          ctx.fillStyle = tint;
        } else {
          const r = (p.r + (goldR - p.r) * cm) | 0;
          const g = (p.g + (goldG - p.g) * cm) | 0;
          const b = (p.b + (goldB - p.b) * cm) | 0;
          ctx.fillStyle = 'rgb(' + r + ',' + g + ',' + b + ')';
        }
        // Curved 3D perspective lift: particles swell slightly at midpoint arc and pack
        // into perspective-matched film mosaic squares at the card faces.
        const depthScale = 1 + 0.38 * p.zArc * arc;
        const cardWeight = Math.pow(1 - globeShare, 3.2);
        const cardW = 3 + (p.cellW - 3) * cardWeight;
        const cardH = 3 + (p.cellH - 3) * cardWeight;
        const w = (cardW * (1 - globeShare) + targetSize * globeShare) * depthScale;
        const h = (cardH * (1 - globeShare) + targetSize * globeShare) * depthScale;
        const x = sx + dx * u + p.bend * arc;
        const y = sy + dy * u - (28 + p.bend * 0.8) * arc;
        ctx.globalAlpha = alpha * visMul * (p.light * (1 - globeShare) + 0.86 * globeShare);
        ctx.fillRect(x - w / 2, y - h / 2, w, h);
      }
      // Luminous identity threads guiding the 7 filmmakers between ring and live rotating globe/halo.
      for (let i = 0; i < heroes.length; i++) {
        const h = heroes[i];
        const hVis = useLive ? (entering ? liveBundle.pinVis[h.idx] : h.visible) : h.visible;
        if (!hVis) continue;
        const u = entering
          ? ease((t - 0.06 - i * 0.026) / 0.68)
          : ease((t - 0.08 - i * 0.022) / 0.62);
        if (u <= 0 || u >= 1) continue;
        const pinX = useLive ? liveBundle.pinX[h.idx] - bounds.left : h.px;
        const pinY = useLive ? liveBundle.pinY[h.idx] - bounds.top : h.py;
        const ax = entering ? h.fx : pinX;
        const ay = entering ? h.fy : pinY;
        const bx = entering ? pinX : h.fx;
        const by = entering ? pinY : h.fy;
        const dx = bx - ax;
        const dy = by - ay;
        const arc = 4 * u * (1 - u);
        const hx = ax + dx * u + h.bend * arc;
        const hy = ay + dy * u - 38 * arc;
        const ha = alpha * arc * 0.92;
        const trailU = Math.max(0, u - 0.12);
        const tArc = 4 * trailU * (1 - trailU);
        const tx = ax + dx * trailU + h.bend * tArc;
        const ty = ay + dy * trailU - 38 * tArc;
        const globeShare = entering ? u : 1 - u;
        const hr = (h.r + (255 - h.r) * globeShare) | 0;
        const hg = (h.g + (243 - h.g) * globeShare) | 0;
        const hb = (h.b + (207 - h.b) * globeShare) | 0;
        ctx.strokeStyle = '#ffe5b0';
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = ha * 0.55;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(hx, hy);
        ctx.stroke();
        ctx.fillStyle = 'rgb(' + hr + ',' + hg + ',' + hb + ')';
        ctx.globalAlpha = ha;
        ctx.beginPath();
        ctx.arc(hx, hy, 2.4 + 2.2 * arc, 0, 2 * Math.PI);
        ctx.fill();
      }
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    return true;
  }
  function endSwitch() {
    globe.endEmerge?.();
    world.hidden = world.inert = !lens;
    vis.classList.remove('is-crossing');
    globe.sync();
  }
  async function choose(n) {
    const token = ++request;
    if (n && !(await load())) {
      if (token === request && active()) showFailure(n);
      return;
    }
    if (token !== request || !active() || n === lens) return;
    clearStatus();
    cancelFlights();
    const old = lens;
    const crossesGallery = !old || !n;
    const animate = crossesGallery && !window.deckStill();
    if (old) globe.freezePose?.();
    const departing = animate && old ? root.globeParticles() : null;
    const selected = old ? globe.selected() : root.frontFilm();
    lens = n;
    trigger.textContent = items[n].textContent;
    summary.textContent = summaries[n];
    next.textContent = nextLabel(n);
    if (!window.deckStill()) {
      summary.animate(
        [
          { opacity: 0, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 420, easing: 'ease-out' },
      );
    }
    items.forEach((b, i) => (b.hidden = i === n));
    vis.classList.toggle('is-crossing', animate);
    vis.classList.toggle('is-world', !!n);
    caption.inert = !!n;
    world.hidden = !n && !animate;
    world.inert = animate || !n;
    if (crossesGallery) root.setGlobe(!!n, selected);
    globe.show(n, selected, animate ? (n ? { emerging: true } : { leaving: true }) : undefined);
    const liveBundle = animate ? globe.emergenceTargets?.(n || old) : null;
    if (animate && !fly(departing || root.globeParticles(), !!n, n || old, liveBundle)) endSwitch();
  }
  next.onclick = () => {
    close();
    if (lens < items.length - 1) choose(lens + 1);
    else advanceSlide();
  };
  items[0].hidden = true;
  items.forEach(
    (item, i) =>
      (item.onclick = () => {
        close(true);
        choose(i);
      }),
  );
  const sync = () => {
    if (!active()) {
      ++request;
      close();
      cancelFlights();
      clearStatus();
    }
    globe?.sync();
  };
  new MutationObserver(sync).observe(slide, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('visibilitychange', sync);
  addEventListener('deck-overview', sync);
  addEventListener('deck-motion', () => {
    cancelFlights();
    sync();
  });
  addEventListener('resize', () => {
    close();
    cancelFlights();
  });
})();
