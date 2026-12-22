// Real input and one page-local sample per painted frame. Keep Playwright
// round trips out of the measurement loop. Times use performance.now() in ms.
const ids = {
  mission: [], inspire: ['arca', 'artcompute', 'tworp'], equip: ['agent', 'app'],
  connect: ['hivemind', 'discord', 'ados'], final: [], owned: [], manifesto: [],
};
const openManifesto = '.j-rail-manifesto-item';

async function navigationTarget(page, from, to) {
  // The gathered rail has only its parent and siblings. From the main row
  // the children aren't exposed until Purpose. Use the same shortcuts as a
  // visitor so a direct leg never includes an intermediate flight.
  const child = id => id === 'owned' || id === 'manifesto';
  if (child(from) && to === 'mission') return page.locator('.logo[href="#/mission"]');
  if (child(from) !== child(to) && from !== 'final' && to !== 'final') {
    await page.locator('.j-rail-menu').click();
    const link = page.locator(`#j-menu a[href="#/${to}"]`);
    await link.scrollIntoViewIfNeeded();
    return link;
  }
  return page.locator(to === 'manifesto' ? openManifesto : `.j-rail-item[data-chapter="${to}"]`);
}

// Executed in the page. A button can still be fading in while its label is
// transparent, and the Manifesto branch fades the parent copy layer too.
function startSampling({ from, to, originIds, destIds }) {
  const journey = window.journey;
  const rail = document.querySelector('.j-rail:not(.j-rail-preboot)');
  const nav = rail.querySelector('.j-rail-list');
  // mycelial.css clips #j-manifesto-title for screen readers. The fixed
  // signature is the title a visitor sees during the ascent.
  const headline = id => document.querySelector(
    id === 'mission' ? '.ui .hero h1' : id === 'manifesto' ? '.ui .logo .wordmark'
      : `.j-block[data-chapter="${id}"] .j-h`);
  const origin = headline(from), dest = headline(to);
  const hotspot = id => {
    const h = journey.ui.hotspots.find(h => h.id === id);
    return { id, h, label: h?.labelEl };
  };
  const outgoing = originIds.map(hotspot), incoming = destIds.map(hotspot);
  const rect = ({ left, top, width, height }) => [left, top, width, height];
  function opacity(el) {
    if (!el || !el.isConnected) return 0;
    let value = 1;
    for (let node = el; node && value; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === 'none' || style.visibility !== 'visible') return 0;
      value *= Number(style.opacity);
    }
    return value;
  }

  function pill({ id, h, label }) {
    const b = h.btn.getBoundingClientRect();
    const op = opacity(h.btn);
    // At settle some labels still await their beat. The collision solver
    // already reserves their boxes, but hasn't yet written their transforms.
    // Preserve the actual DOM box and flag any reserved layout explicitly.
    const reserved = !op && !h.placeable && h.layoutPlaceable;
    const style = reserved && getComputedStyle(h.btn);
    const left = reserved ? h.pendX + parseFloat(style.marginLeft) : b.left;
    const top = reserved ? h.sy - h.dodgeY + parseFloat(style.marginTop) : b.top;
    // On touch, ::before extends the hit target beyond the painted chip.
    const pad = getComputedStyle(h.btn, '::before');
    const extended = pad.content !== 'none' && pad.pointerEvents !== 'none';
    const w = Math.max(b.width, extended ? parseFloat(pad.width) || 0 : 0);
    const height = Math.max(b.height, extended ? parseFloat(pad.height) || 0 : 0);
    const x = left + b.width / 2, y = top + b.height / 2;
    const offset = node => Math.hypot(node.sx - x, node.sy - y);
    const shift = h.layoutPlaceable ? offset(h) : null;
    return {
      id, rect: [left, top, b.width, b.height], op, visible: op > 0,
      ...(reserved ? { reserved, dom_rect: rect(b) } : {}),
      touch_rect: [x - w / 2, y - height / 2, w, height],
      clipped: left < 0 || top < 0 || left + b.width > innerWidth || top + b.height > innerHeight,
      truncated: !label?.textContent.trim() || label.scrollWidth > label.clientWidth + 1,
      marker_shift: shift,
      wrong_marker: shift !== null && incoming.some(({ h: other }) =>
        other?.layoutPlaceable && other !== h && offset(other) < shift),
    };
  }

  function elements(id, t) {
    switch (id) {
      case 'inspire': return t.inspire.lit.map((v, i) => v * t.inspire.eff[i]);
      case 'equip': return t.equip.ripple;
      case 'connect': return t.connect.uLit.map(v => v * t.connect.drawn);
      case 'final': return t.final.bodies;
      case 'owned': return t.owned.faces;
      default: return [];
    }
  }
  const hub = (t, i) => t.connect.hubIgnite[i] * t.connect.drawn;
  const hiddenWords = from === 'manifesto'
    ? journey.transitionTelemetry().manifesto.words.map(() => 0) : [];

  function sample() {
    const now = performance.now();
    const t = journey.transitionTelemetry();
    const headlineOpacity = {
      origin: from === 'manifesto' ? t.manifesto.title : opacity(origin),
      dest: to === 'manifesto' ? t.manifesto.title : opacity(dest),
    };
    const originCopy = [headlineOpacity.origin, ...outgoing.map(({ h }) => opacity(h?.btn))];
    if (from === 'manifesto') originCopy.push(...(t.manifesto.words.length ? t.manifesto.words : hiddenWords));
    const originScene = [...elements(from, t)];
    if (from === 'connect') originScene.push(...originIds.map((_, i) => hub(t, i)), t.connect.web);
    if (from === 'owned') originScene.push(t.owned.roots);
    if (from === 'manifesto') originScene.push(t.manifesto.colony);
    const entering = elements(to, t);
    const items = incoming.map(({ id, label }, i) => ({
      id, element: entering[i], labelOpacity: opacity(label),
      ...(to === 'connect' ? { hub: hub(t, i) } : {}),
    }));
    return {
      ...t, now, camY: journey.hero.camera.position.y, headlineOpacity, items,
      originCopy, originScene, pills: incoming.filter(({ h }) => h?.btn.isConnected).map(pill),
      headline_rect: dest && rect(dest.getBoundingClientRect()),
      navRect: rect(nav.getBoundingClientRect()),
      navContent: parseFloat(rail.style.getPropertyValue('--nav-content-u')),
    };
  }

  const samples = window.__recSamples = [];
  const state = window.__rec = { click: null, settle: null, done: false };
  window.addEventListener('click', () => { state.click = performance.now(); },
    { capture: true, once: true });
  let started = false;
  function tick() {
    try {
      const frame = sample();
      samples.push(frame);
      if (state.click !== null) {
        if (frame.flight.active) started = true;
        // A ticket disappears on the frame elapsed reaches dur. The first
        // inactive frame is that frame, even when the clock drops frames.
        else if (started && state.settle === null) state.settle = frame.now;
        if (state.settle !== null && frame.now >= state.settle + 4200 &&
            (to !== 'manifesto' || frame.now >= state.click + 10200)) {
          state.done = true;
          return;
        }
        if (!started && frame.now > state.click + 3000) throw new Error('Click did not start a flight');
      }
      requestAnimationFrame(tick);
    } catch (e) {
      state.error = String(e.stack || e);
      state.done = true;
    }
  }
  requestAnimationFrame(tick);
}

export async function captureLeg(page, url, leg, onReady = () => {}) {
  const [from, to, extra] = leg.split('>');
  if (!Object.hasOwn(ids, from) || !Object.hasOwn(ids, to) || from === to || extra !== undefined)
    throw new Error(`Invalid transition: ${leg}`);
  const target = new URL(url);
  target.hash = '';
  target.searchParams.set('nointro', '1');
  const pose = from === 'manifesto' ? 'final' : from;
  target.searchParams.set('pose', pose);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(target.href, { timeout: 90000 });
  await page.waitForFunction(pose => window.journey?.atRest && window.journey.chapter === pose,
    pose, { timeout: 90000 });
  await page.evaluate(async id => {
    if (!window.journey.transitionTelemetry) throw new Error('Runtime missing journey.transitionTelemetry()');
    window.journey.promoteWarm(id);
    await document.fonts.ready;
  }, from === 'manifesto' ? from : to);
  // ?pose uses the journey's snap placement. Give the live frame loop and
  // destination GPU warm queue time to finish before starting the pre-roll.
  await page.waitForTimeout(3000);
  if (from === 'manifesto') {
    await page.locator(openManifesto).click();
    await page.waitForFunction(() => document.querySelector('.j-manifesto.is-open') &&
      window.journey.atRest, null, { timeout: 120000 });
  }
  const control = await navigationTarget(page, from, to);
  await onReady();
  await page.evaluate(startSampling, { from, to, originIds: ids[from], destIds: ids[to] });
  await page.waitForFunction(() => window.__rec.done ||
    performance.now() - window.__recSamples[0]?.now >= 650);
  if (!await page.evaluate(() => window.__rec.error)) await control.click();
  await page.waitForFunction(() => window.__rec.done, null, { timeout: 120000 });
  // One JSON string avoids Playwright's per-value wire format for thousands
  // of frames of crowd data. Take end after transport for video alignment.
  const raw = await page.evaluate(() => {
    if (window.__rec.error) throw new Error(window.__rec.error);
    const { click, settle } = window.__rec;
    return JSON.stringify({ samples: window.__recSamples, click, settle, timeOrigin: performance.timeOrigin });
  });
  return { ...JSON.parse(raw), end: await page.evaluate(() => performance.now()) };
}
