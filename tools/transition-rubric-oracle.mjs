// docs/transition-feel-rubric.md is the authority for these thresholds.
// Pure over the recorder's JSON. No runtime, browser or filesystem dependencies.
import { isAbsolute, relative } from 'node:path';

const rail = ['mission', 'inspire', 'equip', 'connect', 'final'];
const chapters = [...rail, 'owned', 'manifesto'];
const both = (a, b) => [a + '>' + b, b + '>' + a];
const adjacent = rail.slice(1).flatMap((b, i) => both(rail[i], b));
const laps = both('mission', 'final');
const orbit = 'inspire>final';
const returnFromOrbit = 'final>inspire';
const labels = {
  inspire: ['arca', 'artcompute', 'tworp'],
  equip: ['agent', 'app'],
  connect: ['hivemind', 'discord', 'ados'],
};

export const RUBRIC_LEGS = {
  connect: ['final>connect', 'inspire>connect', 'mission>connect', 'equip>connect'],
  adjacent,
  minimum: [...adjacent, ...laps, 'mission>connect', 'inspire>connect', 'final>equip',
    orbit, returnFromOrbit, ...both('connect', 'owned'), 'owned>mission', ...both('final', 'manifesto')],
  all: chapters.flatMap(a => chapters.filter(b => a !== b).map(b => a + '>' + b)),
};

const finite = Number.isFinite;
const frame = 1 / 60;
const epsilon = 1e-8; // e.g. 0.8 - 0.5 must not trip the >0.30 HOLD.
const signed = t => (t < 0 ? '−' : '+') + Math.abs(t).toFixed(2) + ' s';
const rounded = x => Number(x.toFixed(3));
const result = (holds, watches) => ({ verdict: holds.length ? 'HOLD' : 'ACCEPT', holds, watches });

function scorecard() {
  const holds = [], watches = [];
  function requireValue(value, name) {
    if (finite(value)) return true;
    holds.push('Missing evidence for ' + name + '.');
    return false;
  }
  function flag(value, expected, message, name) {
    if (typeof value !== 'boolean') holds.push('Missing evidence for ' + name + '.');
    else if (value !== expected) holds.push(message);
  }
  // [passLow, passHigh, holdBelow, holdAbove]. Omitted outer bounds make
  // a range strict. Approximate timings without HOLD edges are WATCH only.
  function band(value, [lo, hi, min = lo, max = hi], message) {
    if (value < min - epsilon || value > max + epsilon) holds.push(message);
    else if (value < lo - epsilon || value > hi + epsilon) watches.push(message);
  }
  function near(value, target, name) {
    band(value, [target - frame, target + frame, -Infinity, Infinity],
      name + ' ' + rounded(value) + ' s (target ~' + target + ' s).');
  }
  return { holds, watches, requireValue, flag, band, near, finish: () => result(holds, watches) };
}

const targets = {
  'connect>final': 4.2, 'final>connect': 3.25, 'final>equip': 4,
  [orbit]: 4.65, [returnFromOrbit]: 3.12,
  'owned>mission': 3.1, 'owned>connect': 2.8,
  'mission>final': 5.33, 'final>mission': 5.33,
};

function durationBand(leg, from) {
  if (from === 'manifesto') return [2.6, 6];
  if (leg === 'equip>connect') return [1.8, 3.5, 1.6, 3.7];
  const target = targets[leg];
  if (!target) return [1.8, 3.1, 1.6, 3.3];
  const tolerance = laps.includes(leg) ? 0.4 : 0.3;
  return [target - frame, target + frame, target - tolerance, target + tolerance];
}

function flight(s, t, from, to) {
  const motion = t.motion ?? {};
  for (const key of ['reversal', 'stall', 'jump', 'second_start']) {
    const name = 'camera ' + key.replace('_', ' ');
    s.flag(motion[key], false, 'Detected ' + name + '.', name);
  }
  const az = t.azimuth_delta_deg;
  if (s.requireValue(az, 'azimuth delta')) {
    const expected = motion.expected_delta_deg;
    const branch = [from, to].includes('manifesto');
    const shortest = [from, to].includes('owned') || t.leg === returnFromOrbit;
    const sense = Math.sign(rail.indexOf(to) - rail.indexOf(from));
    // Reconstruct the directed sweep before applying the 320° exception.
    // Use independent endpoint data where available. A lap has its own path.
    const directed = (((finite(expected) ? expected : az) * sense % 360) + 360) % 360;
    let direction = sense;
    let limit = 320;
    if (branch || laps.includes(t.leg)) {
      direction = finite(expected) ? Math.sign(expected) : 0;
      limit = Infinity;
    } else if (t.leg === orbit && !t.interrupted) {
      s.band(az, [340, 359], 'Purpose orbit outside its clockwise sweep (' + rounded(az) + '°).');
      limit = 359;
    } else if (shortest || directed > 320) {
      direction = finite(expected) ? Math.sign(expected)
        : t.leg === returnFromOrbit || !shortest ? -sense : 0;
      limit = 180;
    }
    if ((direction && az * direction <= 0) || Math.abs(az) > limit + epsilon) {
      s.holds.push('Wrong azimuth direction or sweep (' + rounded(az) + '°) for ' + t.leg + '.');
    }
  }
  const out = t.outgoing ?? {};
  if (s.requireValue(t.duration, 'flight duration') && t.duration > 0) {
    if (to !== 'manifesto' && !t.interrupted) {
      const bounds = durationBand(t.leg, from);
      const target = targets[t.leg] ? '~' + targets[t.leg] : bounds[0] + '–' + bounds[1];
      s.band(t.duration, bounds, 'Flight duration ' + t.duration + ' s (target ' + target + ' s).');
    }
    if (s.requireValue(t.t_click, 'click time')) {
      for (const [key, limit] of [['copy_gone', 0.7], ['scene_gone', 0.75]]) {
        if (!s.requireValue(out[key], 'outgoing.' + key)) continue;
        const fraction = (out[key] - t.t_click) / t.duration;
        s.band(fraction, [-Infinity, 0.6, -Infinity, limit],
          'Outgoing ' + key.replace('_', ' ') + ' at ' + rounded(100 * fraction) + '% of flight.');
      }
    }
  } else if (finite(t.duration)) s.holds.push('Nonpositive flight duration.');
  if (s.requireValue(out.max_drop, 'outgoing.max_drop')) {
    s.band(out.max_drop, [0, 0.1, 0, 0.25], 'Outgoing one-frame opacity drop ' + rounded(out.max_drop) + '.');
  }
  s.flag(out.overlap, false, 'Outgoing and incoming headlines overlap.', 'headline overlap');
  s.flag(out.reappeared, false, 'Outgoing elements reappeared.', 'outgoing reappearance');
  if (from === 'final') chapterFlag(s, t, 'field_snap', 'Purpose field snapped away.');
  if (from === 'owned') chapterFlag(s, t, 'faces_after_climb', 'Faces persisted after the climb.');
}

function chapterFlag(s, t, key, message) {
  const seen = t.review?.[key] === true || (t.chapter?.[key] ?? t.review?.[key]);
  s.flag(seen, false, message, key);
}

// A reviewer can confirm an otherwise unmeasurable cue. Measured failures
// always stand, even if a reviewer marked that cue clear.
function cue(s, t, key, fail, message) {
  const value = t.chapter?.[key];
  if (t.review?.[key] === false) return s.holds.push(message);
  if (!finite(value) && t.review?.[key] === true) return;
  if (s.requireValue(value, key) && fail(value)) s.holds.push(message);
}

function headline(s, t, to) {
  const { onset, full } = t.headline ?? {};
  const appeared = s.requireValue(onset, 'headline onset');
  const filled = s.requireValue(full, 'headline full');
  if (appeared && filled && full < onset) s.holds.push('Headline full before onset.');
  if (to === 'manifesto') {
    if (appeared && finite(t.t_click)) {
      s.band(onset - t.t_click, [0, 0.5], 'Manifesto title must appear within 0.5 s of the click.');
    }
    return;
  }
  if (appeared) {
    const bounds = t.leg === 'mission>final' ? [-1.7, -1, -2, Infinity] : [-1.3, -0.4, -1.6, 0.3];
    s.band(onset, bounds, 'headline onset at ' + signed(onset) + '.');
  }
  if (filled) {
    const bounds = to === 'mission' ? [-Infinity, 1.1, -Infinity, 1.5] : [-0.7, 0.3, -Infinity, 0.8];
    s.band(full, bounds, 'headline full at ' + signed(full) + '.');
    if (to === 'mission') {
      cue(s, t, 'nav_docked', dock => dock > full, 'Intro nav docked after the words were full.');
      if (appeared) {
        if (full - onset < 0.15 - epsilon) s.holds.push('Intro headline snapped in.');
        else s.near(full - onset, 1.1, 'Intro headline formation');
      }
    }
  }
}

function firstElement(s, t, first) {
  if (!finite(first)) return;
  if (t.leg === orbit && !t.interrupted && t.duration > 0) {
    const fraction = 1 + first / t.duration;
    s.band(fraction, [.48, .55, .45, .60], 'First body at ' + rounded(100 * fraction) + '% of the orbit.');
    return;
  }
  s.band(first, [-0.5, 0.5, -1, 1], 'First element onset at ' + signed(first) + ' relative to settle.');
  if (finite(t.headline?.onset)) {
    const gap = first - t.headline.onset;
    s.band(gap, [0.2, 1.2, 0, 2], 'First element onset ' + signed(gap) + ' relative to headline.');
  }
}

function stagger(s, t, to, items) {
  const order = labels[to];
  if (items.length !== order.length || order.some((id, i) => items[i]?.id !== id)) {
    s.holds.push('Missing item or wrong order. Expected ' + order.join(' → ') + '.');
  }
  const elements = items.map(item => item?.element_onset).filter(finite);
  if (elements.length) firstElement(s, t, Math.min(...elements));
  const gaps = [];
  const noun = { inspire: 'Stream', equip: 'Ripple', connect: 'Line' }[to];
  for (const [i, id] of order.entries()) {
    const item = items.find(row => row?.id === id);
    if (!item) continue;
    const { element_onset: element, label_onset: label, label_full: full } = item;
    const hasElement = s.requireValue(element, id + ' ' + noun.toLowerCase() + ' onset');
    const hasLabel = s.requireValue(label, id + ' label onset');
    if (hasElement && hasLabel) {
      const delta = element - label;
      const verb = to === 'connect' ? 'draws' : 'starts';
      s.band(Math.abs(delta), [0, 0.15, 0, 0.3],
        `Δ${i + 1} = ${signed(delta)} (limit 0.30). ${noun} ${i + 1} ${verb} at ${signed(element)}, its label at ${signed(label)}. Fix: start both on one clock.`);
    }
    if (to === 'connect' && s.requireValue(item.hub_onset, id + ' hub onset')) {
      if (hasLabel && hasElement) {
        const spread = Math.max(element, label, item.hub_onset) - Math.min(element, label, item.hub_onset);
        if (spread > Math.abs(element - label) + epsilon) {
          s.band(spread, [0, 0.15, 0, 0.3], id + ' hub out of sync by ' + rounded(spread) + ' s.');
        }
      }
    }
    if (s.requireValue(full, id + ' label full') && hasLabel) {
      s.band(full - label, [0.4, 0.9, 0.15, 1.3], id + ' label forms in ' + rounded(full - label) + ' s.');
    }
    if (!hasLabel) continue;
    const prev = items.find(row => row?.id === order[i - 1]);
    if (i && finite(prev?.label_onset)) {
      const gap = label - prev.label_onset;
      gaps.push(gap);
      s.band(gap, [0.5, 0.9, 0.35, 1.2], `Label gap ${i} → ${i + 1} is ${rounded(gap)} s.`);
      if (hasElement && finite(prev.element_onset) && element <= prev.element_onset) {
        s.holds.push(id + ' element arrived out of order or on the same frame.');
      }
    }
    if (i === order.length - 1) {
      s.band(label, [-Infinity, 2, -Infinity, 2.8], 'Last label onset at ' + signed(label) + '.');
    }
  }
  if (gaps.length > 1 && Math.min(...gaps) > 0) {
    const ratio = Math.max(...gaps) / Math.min(...gaps);
    s.band(ratio, [1, 1.5, 1, 2], 'Label gap ratio ' + rounded(ratio) + '.');
    if (to === 'inspire' && gaps[1] <= gaps[0] + epsilon) s.watches.push('Inspire third label lacks extra air.');
  }
  if (to === 'inspire') chapterFlag(s, t, 'spore_flash', 'Spore flash before beat 1.');
  if (to === 'equip') cue(s, t, 'under_cap', time => elements.some(e => e < time), 'Ripple before camera went under the cap.');
  if (to === 'connect') cue(s, t, 'web_onset', time => time < items[0]?.element_onset, 'Dark web brightened before line 1.');
}

// Crowds have their own beats. Individual faces may share a frame.
function crowd(s, t, to, items) {
  const name = { owned: 'face', final: 'body', manifesto: 'word' }[to];
  if (items.length < 2) s.holds.push('Missing evidence for ' + name + ' stagger.');
  const onsets = [], ends = [];
  for (const [i, item] of items.entries()) {
    const id = item?.id ?? name + ' ' + (i + 1);
    if (!s.requireValue(item?.element_onset, id + ' onset')) continue;
    const onset = item.element_onset;
    if (to !== 'final' && s.requireValue(item.element_full, id + ' full')) {
      const rise = item.element_full - onset;
      if (rise <= 0) s.holds.push(id + ' has no formation time.');
      else s.near(rise, to === 'owned' ? 0.7 : 0.9, id + ' formation');
      ends.push(item.element_full);
    }
    const gap = onset - onsets.at(-1);
    if (onsets.length && to !== 'owned') {
      if (gap <= 0) s.holds.push(id + ' arrived with or before its predecessor.');
      else if (to === 'final') s.band(gap, [0.13, 0.18, 0, Infinity], id + ' gap ' + rounded(gap) + ' s.');
      else s.near(gap, 0.11, id + ' gap');
    }
    onsets.push(onset);
  }
  if (!onsets.length) return;
  const first = Math.min(...onsets);
  if (to === 'final') firstElement(s, t, first);
  if (to === 'owned') {
    chapterFlag(s, t, 'faces_through_soil', 'Ownership faces showed through the soil.');
    const spread = Math.max(...onsets) - first;
    if (spread < frame - epsilon) s.holds.push('Ownership faces arrived as one block.');
    else s.near(spread, 1.4, 'Ownership face stagger');
    if (ends.length && finite(t.headline?.full)) {
      s.near(Math.max(...ends) - t.headline.full, 0, 'Last face full relative to copy');
    }
  }
  if (to === 'manifesto') {
    if (first >= 0) s.holds.push('Manifesto words waited for the camera.');
    const { accent_onset, colony_onset } = t.chapter ?? {};
    if (t.review?.accents_followed === false) {
      s.holds.push('Background colony did not follow coloured accents.');
    } else if (finite(accent_onset) && finite(colony_onset)) {
      if (colony_onset < accent_onset) s.holds.push('Background colony started before coloured accents.');
    } else if (t.review?.accents_followed !== true) s.holds.push('Missing evidence for colony timing against accents.');
  }
}

// All rectangles are [left, top, width, height] in viewport CSS pixels.
// At settle an upcoming label may still be transparent. Check its projected
// resting box now, and require the actual label at +3 s.
const validBox = r => Array.isArray(r) && r.length === 4 && r.every(finite) && r[2] > 0 && r[3] > 0;
const gapX = (a, b) => Math.max(a[0] - b[0] - b[2], b[0] - a[0] - a[2]);
const gapY = (a, b) => Math.max(a[1] - b[1] - b[3], b[1] - a[1] - a[3]);

function layout(s, t, to, snapshot, when) {
  const expected = labels[to] ?? [];
  const [width, height] = String(t.viewport).split('x').map(Number);
  const title = snapshot?.headline_rect;
  const outside = ([x, y, w, h]) => x < 0 || y < 0 || x + w > width || y + h > height;
  if (!validBox(title)) s.holds.push('Missing headline rectangle at ' + when + '.');
  else if (outside(title)) s.holds.push('Headline clipped at ' + when + '.');
  if (snapshot?.framing_clear === false) s.holds.push('Subject or headline obscured at ' + when + '.');
  const pills = snapshot?.pills;
  if (!Array.isArray(pills)) {
    s.holds.push('Missing pill evidence at ' + when + '.');
    return;
  }
  if (pills.length !== expected.length || expected.some(id => !pills.some(p => p?.id === id))) {
    s.holds.push(`Missing or unexpected pill at ${when}. Expected ${expected.length} [${expected.join(', ')}].`);
  }
  for (const [index, pill] of pills.entries()) {
    const r = pill?.rect;
    const name = (pill?.id ?? 'pill') + ' at ' + when;
    if (!validBox(r)) {
      s.holds.push('Missing pill rectangle for ' + name + '.');
      continue;
    }
    if (outside(r) || pill.clipped) s.holds.push(name + ' is clipped.');
    if (pill.flicker) s.holds.push(name + ' flickers.');
    if (pill.readable === false || pill.truncated
        || (when === '+3 s' && (pill.visible === false || (finite(pill.op) && pill.op < 0.1)))) {
      s.holds.push(name + ' is unreadable.');
    }
    if (pill.wrong_marker) s.holds.push(name + ' belongs to the wrong marker.');
    if (s.requireValue(pill.marker_shift, name + ' marker shift') && pill.marker_shift > 26) {
      s.watches.push(name + ' marker shift ' + rounded(pill.marker_shift) + ' px.');
    }
    const touch = pill.touch_rect ?? r;
    if (width === 390 && (!validBox(touch) || touch[2] < 44 || touch[3] < 44)) {
      s.holds.push(name + ' mobile touch target smaller than 44 × 44 px.');
    }
    if (validBox(title) && gapX(r, title) <= 0) {
      const gap = title[1] - r[1] - r[3];
      if (gapY(r, title) <= 0) s.holds.push(name + ' touches or overlaps headline.');
      else if (r[1] + r[3] / 2 < height / 2 && gap < 8) s.watches.push(name + ' lacks 8 px above headline.');
    }
    for (const other of pills.slice(0, index)) {
      if (!validBox(other?.rect)) continue;
      const x = gapX(r, other.rect), y = gapY(r, other.rect);
      if (x < 0 && y < 0) s.holds.push(name + ' overlaps pill ' + other.id + '.');
      else if (Math.hypot(Math.max(0, x), Math.max(0, y)) < 4) s.watches.push(name + ' within 4 px of ' + other.id + '.');
    }
  }
}

function review(s, t, to) {
  const r = t.review ?? {};
  const checks = [['full_speed', 'full-speed viewing']];
  if (!t.interrupted) {
    checks.push(['framing_clear', 'framing']);
    if (labels[to]) {
      checks.push(['readable', 'pill readability']);
      const pills = [t.pills, t.plus3?.pills].filter(Array.isArray).flat();
      for (const [key, field] of [['markers_attached', 'wrong_marker'], ['no_flicker', 'flicker'], ['no_clipping', 'clipped']]) {
        if (pills.some(p => typeof p?.[field] !== 'boolean') || r[key] === false) checks.push([key, key.replace('_', ' ')]);
      }
    }
  }
  const missing = [];
  for (const [key, name] of checks) {
    if (r[key] === false) s.holds.push('Visual review failed for ' + name + '. ' + (r.observation || 'Mark the exact moment and issue.'));
    else if (r[key] !== true) missing.push(key);
  }
  if (missing.length) s.holds.push('Missing visual review for ' + missing.join(', ') + '.');
}

export function evaluateLeg(telemetry) {
  const t = telemetry ?? {};
  const s = scorecard();
  if (Array.isArray(t.evidence_errors)) s.holds.push(...t.evidence_errors.map(String));
  if (!RUBRIC_LEGS.all.includes(t.leg)) return result([...s.holds, 'Missing or invalid leg.'], []);
  const [from, to] = t.leg.split('>');
  if (!['1440x900', '390x844'].includes(t.viewport)) s.holds.push('Missing or invalid viewport.');
  if (t.fps !== 60) s.holds.push('Recording must be at 60 fps.');
  flight(s, t, from, to);
  if (!t.interrupted) {
    headline(s, t, to);
    const items = Array.isArray(t.items) ? t.items : [];
    if (!Array.isArray(t.items)) s.holds.push('Missing items evidence.');
    if (labels[to]) stagger(s, t, to, items);
    else if (to !== 'mission') crowd(s, t, to, items);
    layout(s, t, to, t, 'settle');
    layout(s, t, to, t.plus3, '+3 s');
  }
  review(s, t, to);
  return s.finish();
}

export function evaluateParity(desktop, mobile) {
  const s = scorecard();
  if (desktop?.viewport !== '1440x900' || mobile?.viewport !== '390x844'
      || desktop.leg !== mobile.leg || !RUBRIC_LEGS.all.includes(desktop.leg)) {
    return result(['Parity requires the same leg at 1440x900 and 390x844.'], []);
  }
  const to = desktop.leg.split('>')[1];
  function compare(a, b, name) {
    if (!finite(a) || !finite(b) || (to === 'manifesto' && (!finite(desktop.t_click) || !finite(mobile.t_click)))) {
      s.holds.push('Missing parity evidence for ' + name + '.');
      return;
    }
    const drift = Math.abs(to === 'manifesto' ? (a - desktop.t_click) - (b - mobile.t_click) : a - b);
    s.band(drift, [0, 0.25, 0, 0.5], 'Desktop/mobile ' + name + ' drift ' + rounded(drift) + ' s.');
  }
  compare(desktop.headline?.onset, mobile.headline?.onset, 'headline onset');
  // Only an explicit framing omission can excuse a missing Purpose body.
  // Pills never receive this exemption.
  function commonItems(t, other) {
    const omitted = other.chapter?.omitted;
    if (to !== 'final' || !Array.isArray(t.items) || !Array.isArray(omitted)) return t.items;
    return t.items.filter(item => !omitted.includes(item?.id));
  }
  const a = commonItems(desktop, mobile), b = commonItems(mobile, desktop);
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length
      || a.length < (labels[to]?.length ?? (to === 'mission' ? 0 : 2))) {
    s.holds.push('Missing parity evidence or different item count.');
    return s.finish();
  }
  const keys = ['element_onset'];
  if (labels[to]) keys.push('label_onset');
  if (to === 'connect') keys.push('hub_onset');
  for (const [i, row] of a.entries()) {
    if (!row?.id || row.id !== b[i]?.id) {
      s.holds.push('Different or missing item order at position ' + (i + 1) + '.');
      continue;
    }
    for (const key of keys) compare(row[key], b[i][key], row.id + ' ' + key);
  }
  for (const key of keys) {
    const order = rows => [...rows].sort((x, y) => x?.[key] - y?.[key]).map(row => row?.id).join('|');
    if (order(a) !== order(b)) s.holds.push('Different desktop/mobile order for ' + key + '.');
  }
  return s.finish();
}

function combined(row) {
  const merge = key => [...new Set([...(row[key] ?? []), ...(row.parity?.[key] ?? [])])];
  return result(merge('holds'), merge('watches'));
}

function lines({ holds, watches }) {
  return [...holds.map((h, i) => (i + 1) + '. ' + h), ...watches.map(w => 'WATCH: ' + w)];
}

export function formatReport(results) {
  return results.map(row => {
    const score = combined(row);
    return [score.verdict + '  ' + row.leg + '  ' + row.viewport, ...lines(score)].join('\n');
  }).join('\n\n');
}

function escape(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export function buildHtmlGallery(results, outDir = '.') {
  const groups = new Map();
  for (const row of results) {
    if (!groups.has(row.leg)) groups.set(row.leg, []);
    groups.get(row.leg).push(row);
  }
  function asset(file) {
    const local = isAbsolute(file) ? relative(outDir, file) : file;
    return escape(local.split('/').map(encodeURIComponent).join('/'));
  }
  function badge(score) {
    const verdict = score.verdict === 'ACCEPT' ? 'ACCEPT' : 'HOLD';
    return `<strong class="${verdict}">${verdict}</strong>`;
  }
  function notes(score) {
    return lines(score).map(line => `<p>${escape(line)}</p>`).join('');
  }
  function panel(row) {
    const { video, sheet, json, slowmo } = row.files ?? {};
    const links = [[video, 'Full speed'], [slowmo, '0.25×'], [sheet, 'Contact sheet'], [json, 'Telemetry JSON'], [row.files?.trace, 'Frames']]
      .filter(([file]) => file).map(([file, label]) => `<a href="${asset(file)}">${label}</a>`).join(' · ');
    return `<article><h3>${escape(row.viewport)} ${badge(combined(row))}</h3>
      ${video ? `<video controls playsinline preload="metadata" src="${asset(video)}"></video>` : '<p>Missing video</p>'}
      <nav>${links}</nav>
      ${sheet ? `<a href="${asset(sheet)}"><img loading="lazy" src="${asset(sheet)}" alt="Contact sheet"></a>` : '<p>Missing contact sheet</p>'}
      <details><summary>Timing and review</summary>${notes(row) || '<p>All checks passed.</p>'}</details></article>`;
  }
  const sections = [...groups].map(([leg, rows], i) => {
    const parity = rows.find(row => row.parity)?.parity;
    rows.sort((a, b) => String(a.viewport).localeCompare(String(b.viewport)));
    return `<section id="leg-${i}"><h2>${escape(leg.replace('>', ' → '))}</h2>
      <div class="grid">${rows.map(panel).join('')}</div>
      <aside>Desktop / mobile parity ${parity ? badge(parity) + notes(parity) : '· Missing comparison'}</aside></section>`;
  });
  const held = results.filter(row => combined(row).verdict === 'HOLD').length;
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Transition review</title>
<style>
:root{color-scheme:dark;background:#101516;color:#eef3eb;font:16px/1.5 system-ui,sans-serif}
body{max-width:1280px;margin:auto;padding:3vw}h1,h2{letter-spacing:-.03em}p{margin:.5em 0;overflow-wrap:anywhere}
a{color:#a7e6db}section{margin-top:3rem;border-top:1px solid #495a5b}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,400px),1fr));gap:1rem}
article,aside{background:#1b2526;padding:1rem;border-radius:.75rem}h3{margin:0 0 .75rem}
strong{display:inline-block;font:700 .8rem/1.8 monospace;padding:0 .55em;border-radius:.3em;margin-left:.4em}
.HOLD{background:#522e25;color:#ffc1a8}.ACCEPT{background:#134a36;color:#a8f4c5}
video,img{width:100%;display:block;border-radius:.4em}video{height:min(50vh,420px);background:#070909}
nav,aside,details{margin-top:.8rem}nav{margin-bottom:.8rem}summary{cursor:pointer}details p,aside p{color:#d0dbd9}
</style><body><h1>Transition review</h1>
<p>${groups.size} legs · ${results.length} recordings · ${held} on hold</p>
<p>Watch at full speed first. Note what drew your eye and when. Replay at 0.25×, compare with the sheet, then check timing and parity.</p>
<nav>${[...groups.keys()].map((leg, i) => `<a href="#leg-${i}">${escape(leg)}</a>`).join(' · ')}</nav>
${sections.join('\n')}</body></html>`;
}
