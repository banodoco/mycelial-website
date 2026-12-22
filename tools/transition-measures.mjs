// Reduce one uninterrupted click without Playwright or a running page.
// Inputs use the page clock in milliseconds. Output times are settle-relative.
const finite = Number.isFinite;
const round = value => Math.round(value * 1e6) / 1e6;
const seconds = ms => round(ms / 1000);
function median(values) {
  const sorted = values.filter(finite).sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? null;
}

function camera(rows, leg) {
  const delta = [0];
  const steps = [];
  let second = false;
  for (let i = 1; i < rows.length; i++) {
    const diff = rows[i].camAz - rows[i - 1].camAz;
    const step = Math.atan2(Math.sin(diff), Math.cos(diff)) * 180 / Math.PI;
    delta.push(delta[i - 1] + step);
    steps.push(step);
    if (rows[i - 1].flight.active && rows[i].flight.active &&
        rows[i].flight.elapsed < rows[i - 1].flight.elapsed) second = true;
  }
  const total = delta.at(-1);
  // Suppress sub-pixel drift at the eased ends. A reversal has to move
  // back from a running extremum, not just change the sign of a derivative.
  const path = delta.map(v => v * Math.sign(total));
  let peak = 0, retreat = 0, pause = 0, anchor = 0;
  for (let i = 0; i < rows.length; i++) {
    peak = Math.max(peak, path[i]);
    retreat = Math.max(retreat, peak - path[i]);
    if (Math.abs(path[i] - path[anchor]) > .01 || i < rows.length * .1 || i > rows.length * .9) anchor = i;
    pause = Math.max(pause, rows[i].now - rows[anchor].now);
  }
  const endStep = Math.abs(steps.at(-1));
  const tail = steps.slice(-6, -1).map(Math.abs);
  const motion = {
    reversal: retreat > .1, stall: pause > 150, second_start: second,
    jump: endStep > Math.max(.25, 4 * Math.max(...tail)),
    retreat_deg: round(retreat), pause_ms: round(pause), settle_step_deg: round(endStep),
  };
  if (leg.includes('owned') && !leg.includes('manifesto'))
    motion.expected_delta_deg = ((total % 360 + 540) % 360) - 180;
  return { azimuth_delta_deg: round(total), motion };
}

function departure(rows, key, time) {
  let drop = 0, reappeared = false;
  const state = [];
  let gone = null;
  for (const row of rows) {
    const values = row[key];
    let visible = false;
    for (const [i, v] of values.entries()) {
      if (!finite(v)) continue;
      const prev = state[i];
      if (prev) {
        drop = Math.max(drop, prev.value - v);
        if (prev.seen && prev.value < .02 && v >= .02) reappeared = true;
      }
      visible ||= v >= .02;
      state[i] = { value: v, seen: prev?.seen || v >= .02 };
    }
    if (visible) gone = null;
    else gone ??= time(row);
  }
  return { gone, drop: round(drop), reappeared };
}

export function measureLeg({ samples, click, settle }, leg, viewport) {
  if (!finite(click) || !finite(settle) || settle <= click) throw new Error('Missing click or landing');
  const [from, to] = leg.split('>');
  const time = row => row ? seconds(row.now - settle) : null;
  const after = samples.filter(row => row.now >= click);
  const before = samples.filter(row => row.now < click);
  const landing = after.findIndex(row => row.now >= settle);
  const flight = after.slice(0, landing + 1);
  if (!before.length || landing < 1 || !flight.some(r => r.flight.active)) throw new Error('Incomplete flight trace');
  const rows = [before.at(-1), ...after];
  const late = after.filter(row => row.now >= settle + 3000);
  const evidence_errors = [];
  const gaps = samples.slice(1).map((r, i) => r.now - samples[i].now);
  const fps = gaps.length * 1000 / (samples.at(-1).now - samples[0].now);
  if (fps < 59 || Math.max(...gaps) > 50) evidence_errors.push('Sparse rAF trace. Re-record for frame-level review.');
  if (before[0].now > click - 500 || samples.at(-1).now < settle + 4000)
    evidence_errors.push('Missing pre-roll or post-settle telemetry.');
  if (!rows.every(r => finite(r.camAz))) evidence_errors.push('Missing camera azimuth.');
  if (!before.some(r => r.headlineOpacity.origin >= .1)) evidence_errors.push('Origin headline never visible.');
  const find = predicate => time(after.find(predicate));
  // Settled value rather than the highest transient. A one-shot ripple and
  // fading words have no resting brightness, so use their own peak instead.
  function crossing(get, fraction = .1, transient = false) {
    const level = transient ? Math.max(...after.map(get).filter(finite)) : median(late.map(get));
    if (!(level > 0)) return null;
    return find(r => get(r) >= level * fraction);
  }
  const title = r => r.headlineOpacity.dest;
  const headline = { onset: crossing(title, .1, to === 'manifesto'), full: crossing(title, .95, to === 'manifesto') };
  const items = after[0].items.map(({ id }, i) => {
    const read = key => r => r.items[i]?.[key];
    const element = crossing(read('element'), .1, to === 'equip');
    const label = crossing(read('labelOpacity'));
    return {
      id, element_onset: element, label_onset: label, label_full: crossing(read('labelOpacity'), .95),
      delta: finite(element) && finite(label) ? round(element - label) : null,
      ...(to === 'connect' ? { hub_onset: crossing(read('hub')) } : {}),
    };
  });
  const crowd = { final: 'bodies', owned: 'faces', manifesto: 'words' }[to];
  if (crowd) {
    const count = Math.max(...after.map(r => r[to][crowd].length));
    for (let i = 0; i < count; i++) {
      if (to === 'final' && after.at(-1).final.omitted?.includes(i)) continue;
      const read = r => r[to][crowd][i];
      const word = to === 'manifesto';
      const element_onset = crossing(read, .1, word);
      const element_full = crossing(word ? r => r.manifesto.sharp[i] : read, .95, word);
      items.push({ id: crowd + '-' + (i + 1), element_onset, element_full });
    }
  }

  const copy = departure(rows, 'originCopy', time);
  const scene = departure(rows, 'originScene', time);
  const outgoing = {
    copy_gone: copy.gone, scene_gone: scene.gone, max_drop: Math.max(copy.drop, scene.drop),
    reappeared: copy.reappeared || scene.reappeared,
    overlap: after.some(r => r.headlineOpacity.origin >= .1 && title(r) >= .1),
  };
  const chapter = {};
  if (to === 'final') chapter.omitted = after.at(-1).final.omitted.map(i => 'bodies-' + (i + 1));
  if (from === 'final') chapter.field_snap = scene.drop > .25;
  if (from === 'owned') chapter.faces_after_climb = after.some(r => r.owned.depth <= 0 && r.owned.faces.some(v => v >= .02));
  if (to === 'owned') chapter.faces_through_soil = after.some(r => r.owned.depth <= 0 && r.owned.faces.some(v => v >= .1));
  if (to === 'mission') chapter.nav_docked = find(r => r.navContent >= .999);
  if (to === 'equip') chapter.under_cap = find(r => r.equip.entryReady);
  if (to === 'connect') chapter.web_onset = crossing(r => r.connect.web);
  if (to === 'inspire') {
    // A loss of the applied hush before ignition is measurable. Actual
    // stray particles still require a human reading of the film.
    const lead = after.filter(r => time(r) < items[0]?.element_onset);
    if (lead.some((r, i) => i && lead[i - 1].inspire.quiet - r.inspire.quiet > .1))
      chapter.spore_flash = true;
  }
  if (to === 'manifesto') {
    const accents = after.find(r => r.manifesto.accents.length)?.manifesto.accents ?? [];
    const lit = accents.map(i => items[i]?.element_onset).filter(finite);
    chapter.accent_onset = lit.length ? Math.min(...lit) : null;
    chapter.colony_onset = crossing(r => r.manifesto.colony, .1, true);
  }
  function layout(row) {
    if (!row) return null;
    return {
      headline_rect: row.headline_rect,
      pills: row.pills.map(p => {
        let appeared = false;
        const flicker = after.some(r => {
          const op = r.pills.find(q => q.id === p.id)?.op ?? 0;
          appeared ||= op >= .1;
          return appeared && op < .02;
        });
        return { ...p, flicker, visible: p.op >= .1, ...(p.truncated ? { readable: false } : {}) };
      }),
    };
  }
  const onsets = items.map(i => i.element_onset).filter(finite);
  return {
    leg, viewport, fps: Math.round(fps), t_click: seconds(click - settle), duration: seconds(settle - click),
    ...camera([before.at(-1), ...flight], leg), headline, items, outgoing, chapter,
    ...layout(after[landing]), plus3: layout(late[0]), evidence_errors,
    stats: { frames: samples.length, measured_fps: round(fps), max_gap_ms: round(Math.max(...gaps)),
      flight_duration: flight.find(r => r.flight.active)?.flight.duration,
      first: onsets.length ? Math.min(...onsets) : null, median: median(onsets),
      all: onsets.length && onsets.length === items.length ? Math.max(...onsets) : null },
  };
}
