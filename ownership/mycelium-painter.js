/* Shared by the standalone page's worker and its main-thread fallback.
   Generate in the original depth-first order. Each chunk holds exact canvas
   coordinates and is released as soon as the permanent ink has consumed it. */
const GROW_MS = 8000;
const MAX_DEPTH = 4;
const TOP_STOP = 0.3;
const MAX_NODES = 24;
const CHUNK = 1024;
const STRIDE = 6;
const clamp01 = v => Math.max(0, Math.min(1, v));

function* generate(w, h, out) {
  const climb = Math.min(h * (1 - TOP_STOP), 780);
  let chunk;
  function* grow(x, y, depth, width) {
    let vx = (Math.random() - 0.5) * 1.2;
    const stopY = h - climb * (0.8 + Math.random() * 0.35);
    while (y > stopY) {
      const stepY = 1 + Math.random() * 2;
      vx = Math.max(-1.5, Math.min(1.5, vx + (Math.random() - 0.5) * 0.6));
      const nx = x + vx, ny = y - stepY;
      const i = (out.count % CHUNK) * STRIDE;
      if (!i) {
        chunk = new Float64Array(CHUNK * STRIDE);
        out.chunks.push(chunk);
      }
      chunk[i] = x; chunk[i + 1] = y;
      chunk[i + 2] = nx; chunk[i + 3] = ny;
      chunk[i + 4] = width;
      chunk[i + 5] = 0.14 - 0.12 * clamp01((h - y) / climb);
      if (++out.count % CHUNK === 0) yield;
      x = nx; y = ny;
      if (depth < MAX_DEPTH && Math.random() < 0.018) {
        out.forks.push({
          x, y,
          r: 1.5 + Math.random() * 1.0,
          phase: Math.random() * Math.PI * 2,
          speed: 0.6 + Math.random() * 0.9,
        });
        yield* grow(x, y, depth + 1, width * 0.7);
      }
    }
  }
  const roots = Math.max(8, Math.round(w / 44)) + Math.floor(Math.random() * 5);
  for (let i = 0; i < roots; i++) {
    yield* grow(Math.random() * w, h, 0, 0.6 + Math.random() * 0.6);
  }
  out.pulse = out.forks.sort(() => Math.random() - 0.5).slice(0, MAX_NODES);
  out.forks = null;
}

function drawSegment(ctx, chunk, i) {
  ctx.strokeStyle = `rgba(217, 164, 65, ${chunk[i + 5]})`;
  ctx.lineWidth = chunk[i + 4];
  ctx.beginPath();
  ctx.moveTo(chunk[i], chunk[i + 1]);
  ctx.lineTo(chunk[i + 2], chunk[i + 3]);
  ctx.stroke();
}

export function createMyceliumPainter(netCanvas, nodeCanvas, ready) {
  const net = netCanvas.getContext('2d');
  const nodes = nodeCanvas.getContext('2d');
  if (!net || !nodes) throw Error('2D canvas unavailable');
  let w, h, reduced, hidden, network, builder, start, drawn;
  let raf = 0, timer = 0, epoch = 0;

  function stop() {
    epoch++;
    if (raf) cancelAnimationFrame(raf);
    if (timer) clearTimeout(timer);
    raf = timer = 0;
  }
  // Nested timers get clamped to at least 4 ms. That delay after each
  // slice is substantial on a large still. A yielded task can resume as
  // soon as input/paint have had their turn. Discard stale continuations.
  function yieldWork() {
    if (!globalThis.scheduler?.yield) {
      timer = setTimeout(resume, 0);
      return;
    }
    const ticket = epoch;
    globalThis.scheduler.yield().then(() => { if (epoch === ticket) resume(); });
  }
  // Also bound the cost of catching up after a long hidden spell. The
  // target follows elapsed time even when several frames were missed.
  function advance(now) {
    raf = timer = 0;
    const deadline = performance.now() + 5;
    while (builder) {
      if (builder.next().done) {
        builder = null;
        start = performance.now();
        if (!reduced) { raf = requestAnimationFrame(advance); return; }
      } else if (performance.now() >= deadline) {
        yieldWork();
        return;
      }
    }
    const progress = reduced ? 1 : clamp01((now - start) / GROW_MS);
    const target = Math.floor(progress * network.count);
    while (drawn < target) {
      const k = Math.floor(drawn / CHUNK);
      drawSegment(net, network.chunks[k], (drawn % CHUNK) * STRIDE);
      if (++drawn % CHUNK === 0) network.chunks[k] = null;
      if (drawn % 256 === 0 && drawn < target && performance.now() >= deadline) {
        yieldWork();
        return;
      }
    }
    if (progress < 1) { raf = requestAnimationFrame(advance); return; }
    network.chunks.length = 0;
    ready();
    if (!reduced) raf = requestAnimationFrame(pulse);
  }
  function resume() { advance(performance.now()); }

  function pulse(now) {
    nodes.clearRect(0, 0, w, h);
    for (const n of network.pulse) {
      const a = 0.5 + 0.5 * Math.sin((now / 1000) * n.speed + n.phase);
      nodes.fillStyle = `rgba(240, 200, 119, ${0.2 + 0.3 * a})`;
      nodes.beginPath();
      nodes.arc(n.x, n.y, n.r * (0.55 + 0.45 * a), 0, Math.PI * 2);
      nodes.fill();
    }
    raf = requestAnimationFrame(pulse);
  }

  function resize(options) {
    stop();
    const { dpr } = options;
    ({ w, h, reduced, hidden } = options);
    for (const canvas of [netCanvas, nodeCanvas]) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    net.setTransform(dpr, 0, 0, dpr, 0, 0);
    net.lineCap = 'round';
    nodes.setTransform(dpr, 0, 0, dpr, 0, 0);
    nodes.shadowColor = 'rgba(240, 200, 119, 0.9)';
    nodes.shadowBlur = 6;
    network = { chunks: [], count: 0, forks: [] };
    drawn = 0;
    builder = generate(w, h, network);
    if (!hidden) resume();
  }

  function visibility(next) {
    if (hidden === next) return;
    hidden = next;
    if (hidden) stop();
    else if (builder || drawn < network.count) resume();
    else if (!reduced) raf = requestAnimationFrame(pulse);
  }
  return { resize, visibility };
}
