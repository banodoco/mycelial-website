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
  const cells = [[7, 9], null, [14, 5], [11, 2], [18, 7], null, null];
  const initials = ['VF', 'CH', 'MR', 'EC', 'SS', 'S', 'DM'];
  function portrait(el, cell, fallback) {
    if (cell) {
      el.style.backgroundImage = 'url("../assets/contributor-portraits/profile-sprite.jpg")';
      el.style.backgroundSize = '2000% 1000%';
      el.style.backgroundPosition = (cell[0] / 19) * 100 + '% ' + (cell[1] / 9) * 100 + '%';
    } else el.textContent = fallback;
  }
  tiles.forEach((tile, i) => {
    const badge = document.createElement('span');
    badge.className = 'vc-portrait';
    badge.setAttribute('aria-hidden', 'true');
    // Keep the portrait atlas out of the opening film's critical request path.
    if (cells[i] && document.readyState !== 'complete') {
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
  // Sample the projected film planes and the same land points used by slide 2.
  // Read geometry once, then draw only the short flight on a temporary canvas.
  function fly(points, entering) {
    const faces = root.faces().sort((a, b) => a.far - b.far);
    const bounds = vis.getBoundingClientRect();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!points?.length || !faces.length || !ctx || !bounds.width) return false;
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
      const side = Math.max(2, Math.round(Math.sqrt((points.length * (1 - 0.76 * f.far)) / weight)));
      for (let j = 0; j < side; j++)
        for (let i = 0; i < side; i++) {
          const [x, y] = f.at((i + 0.5) / side, (j + 0.5) / side);
          films.push({ x, y, light: (1 - 0.68 * f.far) * f.through(x, y) });
        }
    });
    // Match nearby longitudes to keep a little of each print together.
    films.sort((a, b) => a.x - b.x);
    points.sort((a, b) => a.x - b.x);
    const particles = points.map((land, i) => {
      const film = films[Math.floor((i * films.length) / points.length)];
      const a = entering ? film : land,
        b = entering ? land : film;
      const bend = Math.sin(i * 7.31) * 36;
      return {
        x: a.x - bounds.left,
        y: a.y - bounds.top,
        dx: b.x - a.x,
        dy: b.y - a.y,
        bend,
        delay: ((i * 37) % 101) / 670,
        size: land.size,
        light: film.light,
      };
    });
    vis.append(canvas);
    const duration = 1280;
    const fade = (el, appear) =>
      el.animate(
        appear
          ? [{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }]
          : [{ opacity: 1 }, { opacity: 0, offset: 0.34 }, { opacity: 0 }],
        { duration, fill: 'both', easing: 'ease-in-out' },
      );
    const fades = [fade(world, entering), fade(root, !entering), fade(caption, !entering)];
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
      ctx.clearRect(0, 0, bounds.width, bounds.height);
      const alpha = ease(t / 0.18) * ease((1 - t) / 0.29);
      ctx.fillStyle = '#ffcf80';
      for (const p of particles) {
        const u = ease((t - 0.05 - p.delay) / 0.61);
        const globeShare = entering ? u : 1 - u;
        const arc = 4 * u * (1 - u);
        const x = p.x + p.dx * u + p.bend * arc;
        const y = p.y + p.dy * u - (25 + p.bend * 0.85) * arc;
        const size = 3 + (p.size - 3) * globeShare;
        ctx.globalAlpha = alpha * (p.light * (1 - globeShare) + 0.85 * globeShare);
        ctx.fillRect(x - size / 2, y - size / 2, size, size);
      }
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    return true;
  }
  function endSwitch() {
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
    globe.show(n, selected);
    if (animate && !fly(departing || root.globeParticles(), !!n)) endSwitch();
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
