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
  const nextLens = () => (lens + 1) % items.length;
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
    close: (reason, event) => {
      if (reason === 'navigation' && ['ArrowDown', 'ArrowUp'].includes(event.key)) return;
      close(reason === 'escape');
    },
  });
  document.addEventListener('focusin', outside);
  const caption = vis.querySelector('.vc-label');
  let finishFlight = null;
  function cancelFlights() {
    finishFlight?.();
  }
  // Sample projected film planes, hero filmmaker anchors, and stratified globe points.
  // Read geometry once, then draw the curved 3D flight on a temporary canvas.
  function fly(points, entering, targetLens, liveBundle) {
    const faces = root.faces().sort((a, b) => a.far - b.far);
    const bounds = vis.getBoundingClientRect();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const useLive = entering && !!liveBundle && liveBundle.items.length > 0 && globe?.projectTargets?.(liveBundle);
    const targetCount = useLive ? liveBundle.items.length : points?.length || 0;
    if (!targetCount || !faces.length || !ctx || !bounds.width) return false;
    canvas.className = 'vc-flight';
    canvas.setAttribute('aria-hidden', 'true');
    const dpr = Math.min(devicePixelRatio, 1.5);
    canvas.width = Math.round(bounds.width * dpr);
    canvas.height = Math.round(bounds.height * dpr);
    ctx.scale(dpr, dpr);
    const films = [];
    // More samples for the large foreground prints, fewer for the back row.
    const weight = faces.reduce((sum, f) => sum + 1 - 0.76 * f.far, 0);
    faces.forEach((f) => {
      const side = Math.max(2, Math.round(Math.sqrt((targetCount * (1 - 0.76 * f.far)) / weight)));
      for (let j = 0; j < side; j++)
        for (let i = 0; i < side; i++) {
          const [x, y] = f.at((i + 0.5) / side, (j + 0.5) / side);
          films.push({ x, y, light: (1 - 0.68 * f.far) * f.through(x, y) });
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
      heroes.push({
        idx,
        ax: (entering ? fx : pin.x) - bounds.left,
        ay: (entering ? fy : pin.y) - bounds.top,
        bx: (entering ? pin.x : fx) - bounds.left,
        by: (entering ? pin.y : fy) - bounds.top,
        bend: Math.sin(idx * 2.1 + 0.4) * 58,
        visible: pin.visible !== false,
      });
    });
    let particles;
    if (useLive) {
      const order = Array.from({ length: targetCount }, (_, k) => k);
      order.sort((a, b) => liveBundle.tx[a] - liveBundle.tx[b]);
      particles = order.map((targetIdx, i) => {
        const film = films[Math.floor((i * films.length) / targetCount)];
        const bend = Math.sin(i * 7.31) * 42;
        const zArc = 0.25 + 0.75 * (liveBundle.tDepth[targetIdx] || 0.4);
        return {
          targetIdx,
          x: film.x - bounds.left,
          y: film.y - bounds.top,
          bend,
          zArc,
          delay: ((i * 37) % 101) / 720,
          size: liveBundle.tSize[targetIdx],
          light: film.light,
        };
      });
    } else {
      points.sort((a, b) => a.x - b.x);
      particles = points.map((land, i) => {
        const film = films[Math.floor((i * films.length) / points.length)];
        const a = entering ? film : land,
          b = entering ? land : film;
        const bend = Math.sin(i * 7.31) * 42;
        const zArc = 0.25 + 0.75 * (land.depth || 0.4);
        return {
          targetIdx: -1,
          x: a.x - bounds.left,
          y: a.y - bounds.top,
          dx: b.x - a.x,
          dy: b.y - a.y,
          bend,
          zArc,
          delay: ((i * 37) % 101) / 720,
          size: land.size,
          light: film.light,
        };
      });
    }
    vis.append(canvas);
    const duration = entering ? 1780 : 1650;
    // Overlap artwork dissolve and globe coalescence so there is never a dark void.
    const worldFade = world.animate(
      entering
        ? [{ opacity: 0 }, { opacity: 1, offset: 0.22 }, { opacity: 1 }]
        : [{ opacity: 1 }, { opacity: 1, offset: 0.72 }, { opacity: 0, offset: 0.98 }, { opacity: 0 }],
      { duration, fill: 'both', easing: 'ease-in-out' },
    );
    const rootFade = root.animate(
      entering
        ? [{ opacity: 1 }, { opacity: 0.65, offset: 0.2 }, { opacity: 0, offset: 0.48 }, { opacity: 0 }]
        : [{ opacity: 0 }, { opacity: 0, offset: 0.34 }, { opacity: 1, offset: 0.88 }, { opacity: 1 }],
      { duration, fill: 'both', easing: 'ease-in-out' },
    );
    const capFade = caption.animate(
      entering
        ? [{ opacity: 1 }, { opacity: 0, offset: 0.34 }, { opacity: 0 }]
        : [{ opacity: 0 }, { opacity: 0, offset: 0.48 }, { opacity: 1, offset: 0.92 }, { opacity: 1 }],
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
    const tint = targetLens === 2 ? '#ffd996' : '#ffcf80';
    const start = performance.now();
    function draw(now) {
      const t = (now - start) / duration;
      if (t >= 1) {
        cancelFlights();
        return;
      }
      // Drive progressive globe coalescence/dissolution in lockstep with particle flight.
      globe?.setEmerge?.(entering ? t : 1 - t);
      if (useLive) globe.projectTargets(liveBundle);
      ctx.clearRect(0, 0, bounds.width, bounds.height);
      const alpha = entering
        ? ease(t / 0.14) * ease((1 - t) / 0.22)
        : ease(t / 0.12) * ease((1 - t) / 0.26);
      ctx.fillStyle = tint;
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const u = ease((t - 0.04 - p.delay) / 0.68);
        const globeShare = entering ? u : 1 - u;
        const arc = 4 * u * (1 - u);
        let dx, dy, targetSize, visMul = 1;
        if (useLive) {
          const ti = p.targetIdx;
          dx = liveBundle.tx[ti] - bounds.left - p.x;
          dy = liveBundle.ty[ti] - bounds.top - p.y;
          targetSize = liveBundle.tSize[ti];
          visMul = liveBundle.tVis[ti];
          if (visMul <= 0.02) continue;
        } else {
          dx = p.dx;
          dy = p.dy;
          targetSize = p.size;
        }
        // Curved 3D perspective lift: particles swell slightly at midpoint arc.
        const depthScale = 1 + 0.38 * p.zArc * arc;
        const x = p.x + dx * u + p.bend * arc;
        const y = p.y + dy * u - (28 + p.bend * 0.8) * arc;
        const size = (3 + (targetSize - 3) * globeShare) * depthScale;
        ctx.globalAlpha = alpha * visMul * (p.light * (1 - globeShare) + 0.86 * globeShare);
        ctx.fillRect(x - size / 2, y - size / 2, size, size);
      }
      // Luminous identity threads guiding the 7 filmmakers between ring and live rotating globe/halo.
      for (let i = 0; i < heroes.length; i++) {
        const h = heroes[i];
        const hVis = useLive ? liveBundle.pinVis[h.idx] : h.visible;
        if (!hVis) continue;
        const u = ease((t - 0.06 - i * 0.026) / 0.68);
        if (u <= 0 || u >= 1) continue;
        const bx = useLive ? liveBundle.pinX[h.idx] - bounds.left : h.bx;
        const by = useLive ? liveBundle.pinY[h.idx] - bounds.top : h.by;
        const dx = bx - h.ax;
        const dy = by - h.ay;
        const arc = 4 * u * (1 - u);
        const hx = h.ax + dx * u + h.bend * arc;
        const hy = h.ay + dy * u - 38 * arc;
        const ha = alpha * arc * 0.92;
        const trailU = Math.max(0, u - 0.12);
        const tArc = 4 * trailU * (1 - trailU);
        const tx = h.ax + dx * trailU + h.bend * tArc;
        const ty = h.ay + dy * trailU - 38 * tArc;
        ctx.strokeStyle = '#ffe5b0';
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = ha * 0.55;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(hx, hy);
        ctx.stroke();
        ctx.fillStyle = '#fff3cf';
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
    if ((n && !(await load())) || token !== request || !active() || n === lens) return;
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
    next.textContent = 'Explore ' + items[nextLens()].textContent + ' potential';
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
    const liveBundle = animate && n ? globe.emergenceTargets?.(n) : null;
    if (animate && !fly(departing || root.globeParticles(), !!n, n || old, liveBundle)) endSwitch();
  }
  next.onclick = () => {
    close();
    choose(nextLens());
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
