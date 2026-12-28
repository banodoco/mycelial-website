// Pure controls and adjudication failures. Run with node tools/test-transition-rubric-oracle.mjs.
import { measureLeg } from './transition-measures.mjs';
import { armSentinel, createLedger } from './instrument-ledger.mjs';
import { RUBRIC_LEGS, evaluateLeg, evaluateParity, formatReport, buildHtmlGallery } from './transition-rubric-oracle.mjs';

const done = armSentinel('transition-rubric', ['controls']);
const ledger = createLedger();
const { same } = ledger;
const clean = { verdict: 'ACCEPT', holds: [], watches: [] };

function fixture(leg = 'final>connect', mobile = false) {
  const to = leg.split('>')[1];
  const duration = ({ 'final>connect': 3.25, 'equip>connect': 3.5, 'mission>final': 5.33,
    'connect>final': 4.2, 'owned>mission': 3.1, 'final>manifesto': 8.5,
    'inspire>final': 4.65, 'final>inspire': 3.12 })[leg] ?? 2.8;
  const ids = { inspire: ['arca', 'artcompute', 'tworp'], equip: ['agent', 'app'], connect: ['hivemind', 'discord', 'ados'] }[to] ?? [];
  const snapshot = () => ({
    headline_rect: [50, 300, 290, 64],
    pills: ids.map((id, i) => ({ id, rect: [10 + 125 * i, 125, 110, 44],
      marker_shift: 12, clipped: false, flicker: false, wrong_marker: false })),
  });
  const starts = to === 'inspire' ? [0, 0.54, 1.3] : [0, 0.65, 1.3];
  const items = ids.map((id, i) => ({ id, element_onset: starts[i], label_onset: starts[i],
    label_full: starts[i] + 0.6, hub_onset: starts[i] }));
  const headline = { onset: -1, full: -0.5 };
  if (to === 'mission') headline.full = 0.1;
  if (to === 'manifesto') Object.assign(headline, { onset: -8.2, full: -7.5 });
  if (to === 'owned') headline.full = 0.2;
  const beats = { final: leg === 'inspire>final' ? [-2.30, -2.15] : [0, 0.15],
    owned: [-1.9, -0.5], manifesto: [-7, -6.89] }[to];
  beats?.forEach((time, i) => items.push({ id: to + i, element_onset: time, element_full: time + (to === 'owned' ? 0.7 : 0.9) }));
  return {
    leg, viewport: mobile ? '390x844' : '1440x900', fps: 60, t_click: -duration, duration,
    azimuth_delta_deg: leg === 'inspire>final' ? 350.66 : leg === 'final>inspire' ? 9.34
      : leg.startsWith('final>') ? -145 : 145,
    motion: { reversal: false, jump: false, stall: false, second_start: false },
    headline, items, ...snapshot(), plus3: snapshot(),
    outgoing: { copy_gone: -duration / 2, scene_gone: -duration / 2, max_drop: 0.1, overlap: false, reappeared: false },
    chapter: { web_onset: 0.2, field_snap: false, under_cap: -0.2, spore_flash: false, nav_docked: 0,
      faces_through_soil: false, faces_after_climb: false, accent_onset: -4, colony_onset: -3 },
    review: { full_speed: true, framing_clear: true, readable: true },
  };
}

same('SETS', 'directed leg counts', ['connect', 'adjacent', 'minimum', 'all'].map(k => new Set(RUBRIC_LEGS[k]).size), [4, 8, 20, 42]);
same('SUBSET', 'minimum includes Connect regressions and both Manifesto directions',
  [...RUBRIC_LEGS.connect, 'final>manifesto', 'manifesto>final'].every(leg => RUBRIC_LEGS.minimum.includes(leg)), true);
for (const leg of ['final>connect', 'mission>inspire', 'inspire>equip', 'equip>connect',
  'owned>mission', 'connect>final', 'connect>owned', 'final>manifesto', 'inspire>final', 'final>inspire']) {
  same('C-' + leg, 'clean arrival', evaluateLeg(fixture(leg)), clean);
}

function hold(id, leg, mutate, reason) {
  const t = fixture(leg, true);
  mutate(t);
  const score = evaluateLeg(t);
  same(id, 'HOLD for ' + reason, [score.verdict, score.holds.some(h => reason.test(h))], ['HOLD', true],
    formatReport([{ ...t, ...score }]));
}

const bad = fixture();
Object.assign(bad.items[0], { element_onset: -1.10, label_onset: -0.08, hub_onset: -0.08 });
const regression = evaluateLeg(bad);
same('DELTA', 'Purpose to Connect split line and pill', regression.holds.includes(
  'Δ1 = −1.02 s (limit 0.30). Line 1 draws at −1.10 s, its label at −0.08 s. Fix: start both on one clock.'), true);
for (const leg of ['inspire>connect', 'mission>connect']) {
  hold('EARLY-' + leg, leg, t => Object.assign(t.items[0], { label_onset: -1.7, element_onset: -1.7, hub_onset: -1.7 }),
    /First element onset at −1.70/);
}
hold('TURN', 'final>connect', t => t.azimuth_delta_deg = 145, /azimuth/);
hold('FAST', 'equip>connect', t => t.duration = 3.71, /duration/);
hold('LONG', 'mission>inspire', t => t.duration = 3.31, /duration/);
hold('REV', 'mission>inspire', t => t.motion.reversal = true, /reversal/);
hold('FLAT', 'inspire>final', t => t.azimuth_delta_deg = -9.34, /clockwise sweep/);
hold('DOUBLE', 'inspire>final', t => t.azimuth_delta_deg = 710.66, /clockwise sweep/);
hold('EARLY', 'inspire>final', t => t.items[0].element_onset = -3.2, /First body/);
hold('RETURN', 'final>inspire', t => t.azimuth_delta_deg = -350.66, /direction/);
hold('GAP', 'final>connect', t => t.items[1].label_onset = 0.3, /Label gap/);
hold('ORDER', 'final>connect', t => t.items.reverse(), /order/);
hold('POP', 'final>connect', t => t.items[0].label_full = 0.1, /forms/);
hold('PILL', 'final>connect', t => t.pills.pop(), /Missing.*pill/);
hold('HIDDEN', 'final>connect', t => t.plus3.pills[0].op = 0, /unreadable/);
hold('CLIP', 'final>connect', t => t.pills[1].truncated = true, /unreadable/);
hold('COLLIDE', 'final>connect', t => t.plus3.pills[0].rect[0] = 90, /overlaps pill/);
hold('TOUCH', 'final>connect', t => t.plus3.pills[0].rect[3] = 43, /touch target/);
hold('TITLE', 'final>connect', t => t.pills[0].rect[1] = 256, /touches/);
hold('SCENE', 'final>connect', t => t.outgoing.scene_gone = -0.6, /scene gone/);
hold('COPY', 'final>connect', t => t.outgoing.copy_gone = -0.9, /copy gone/);
hold('DROP', 'final>connect', t => t.outgoing.max_drop = 0.251, /opacity drop/);
hold('OVERLAP', 'final>connect', t => t.outgoing.overlap = true, /headlines overlap/);
hold('WEB', 'final>connect', t => t.chapter.web_onset = -0.1, /web/);
hold('FLASH', 'mission>inspire', t => t.chapter.spore_flash = true, /Spore/);
hold('DOCK', 'owned>mission', t => t.chapter.nav_docked = 0.2, /docked/);
hold('RIPPLE', 'inspire>equip', t => t.items[1].element_onset = null, /ripple/);
hold('CAP', 'inspire>equip', t => t.chapter.under_cap = 0.1, /under the cap/);
hold('FIELD', 'connect>final', t => t.items[1].element_onset = 0, /predecessor/);
hold('SOIL', 'connect>owned', t => t.chapter.faces_through_soil = true, /soil/);
hold('DELAY', 'final>manifesto', t => t.headline.onset = -7.8, /title/);
hold('MISSING', 'final>connect', t => delete t.plus3, /Missing pill evidence/);
hold('MANUAL', 'final>connect', t => delete t.review, /visual review/);
hold('CUE', 'final>connect', t => t.review.web_onset = false, /web/);
hold('VIDEO', 'final>connect', t => t.evidence_errors = ['Missing video'], /Missing video/);
same('EMPTY', 'missing telemetry fails closed', evaluateLeg(null).verdict, 'HOLD');

const desktop = fixture(), mobile = fixture(undefined, true);
const edge = fixture();
Object.assign(edge.items[0], { label_onset: 0.3, label_full: 0.9 });
edge.pills[1].op = 0;
const boundary = evaluateLeg(edge);
same('EDGE', 'exact 0.30 s split and 0.35 s gap warn without blocking', [boundary.verdict, boundary.watches.length], ['ACCEPT', 3]);
const field = fixture('connect>final'), phone = fixture('connect>final', true);
field.items.push({ id: 'final2', element_onset: 0.3 });
same('BODY', 'unexplained missing body blocks', evaluateParity(field, phone).verdict, 'HOLD');
phone.chapter.omitted = ['final2'];
same('OMIT', 'compare common bodies for explicitly omitted framing', evaluateParity(field, phone), clean);
same('PARITY', 'matching desktop and mobile', evaluateParity(desktop, mobile), clean);
mobile.headline.onset += 0.5;
const watch = evaluateParity(desktop, mobile);
same('WATCH', 'edge drift warns', [watch.verdict, watch.watches.length], ['ACCEPT', 1]);
mobile.headline.onset += 0.001;
same('DRIFT', 'excessive drift blocks', evaluateParity(desktop, mobile).verdict, 'HOLD');
mobile.headline.onset = desktop.headline.onset;
mobile.items.reverse();
same('SWAP', 'reordered items block', evaluateParity(desktop, mobile).verdict, 'HOLD');
same('ABSENT', 'missing comparison blocks', evaluateParity(desktop).verdict, 'HOLD');

const row = { ...desktop, ...clean, parity: watch,
  files: { video: '/tmp/out/clip.mp4', slowmo: 'slow.mp4', sheet: 'sheet.jpg', json: 'x.json' } };
same('TEXT', 'report syntax with parity', formatReport([row]),
  'ACCEPT  final>connect  1440x900\nWATCH: Desktop/mobile headline onset drift 0.5 s.');
const html = buildHtmlGallery([row, { ...row, viewport: mobile.viewport, holds: ['<bad>'] }], '/tmp/out');
same('HTML', 'paired videos with relative paths and escaped review text',
  [html.match(/<video /g)?.length, html.includes('src="clip.mp4"'), html.includes('/tmp/'),
    html.includes('&lt;bad&gt;'), html.includes('href="slow.mp4"'), html.includes('href="x.json"')],
  [2, true, false, true, true, true]);
// Exercise the real frame reducer as well as already-reduced fixtures.
// The azimuth crosses -π, labels settle at 80%, and the origin is in frame
// for half a second before the click.
const ramp = (t, start) => Math.min(1, Math.max(0, (t - start) / 0.6));
const reference = fixture();
const trace = { click: 600, settle: 3850, samples: [] };
for (let frame = -36; frame <= 480; frame++) {
  const now = trace.click + frame * 1000 / 60;
  const t = (frame - 195) / 60;
  const yaw = -2 - 2.5 * Math.min(1, Math.max(0, frame / 195));
  const outgoing = 1 - ramp(t, -3.25);
  const items = reference.items.map(({ id }, i) => {
    const element = ramp(t, i * .65);
    return { id, element, labelOpacity: .8 * element, hub: element };
  });
  trace.samples.push({
    now, flight: { active: frame >= 0 && frame < 195, elapsed: frame / 60, duration: 3.25 },
    camAz: Math.atan2(Math.sin(yaw), Math.cos(yaw)),
    headlineOpacity: { origin: outgoing, dest: ramp(t, -1.1) },
    originCopy: [outgoing], originScene: [outgoing], items,
    pills: reference.pills.map((p, i) => ({ ...p, op: items[i].labelOpacity })),
    headline_rect: reference.headline_rect, connect: { web: items[0].element },
  });
}
const measured = measureLeg(trace, reference.leg, reference.viewport);
same('RAW', 'signed unwrapped flight and normalised label thresholds',
  [Math.round(measured.azimuth_delta_deg), measured.items[0].delta, measured.duration], [-143, 0, 3.25]);
same('RAW-CLEAN', 'fully reviewed recording accepts', evaluateLeg({ ...measured, review: reference.review }), clean);
trace.samples[100].camAz += .2;
trace.samples[220].originCopy[0] = .5;
const broken = measureLeg(trace, reference.leg, reference.viewport);
same('RAW-BROKEN', 'detect reversal, reappearance and a single-frame drop',
  [broken.motion.reversal, broken.outgoing.reappeared, broken.outgoing.max_drop], [true, true, .5]);
done.reach('controls');
process.exitCode = ledger.report();
