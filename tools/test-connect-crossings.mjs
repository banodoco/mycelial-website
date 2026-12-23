// Exercise the chapter animators and their real material uniforms without WebGL.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installVendorResolver } from './render-report-lib.mjs';

installVendorResolver();
globalThis.location = { search: '?photos=0' };
const { makeContributors, fetchController } = await import('./test-portrait-harness.mjs');
const THREE = await import('three');
const geom = file => readFileSync(new URL('../static/geom/' + file, import.meta.url));
fetchController.mode = 'manifest-ok';
fetchController.manifest = JSON.parse(geom('manifest.json'));
fetchController.bins = Object.fromEntries(['connect', 'owned', 'final'].map(id =>
  ['static/geom/' + id + '.bin', Uint8Array.from(geom(id + '.bin')).buffer]));
await (await import('../journey/lib/baked.js')).ready;
const { arcLerp } = await import('../journey/camera-path.js');
const { ordinaryDeltaRad, navigationSeconds } = await import('../journey/navigation-timing.js');
const { applyCameraRoll } = await import('../journey/camera-roll.js');
const { blendPhase } = await import('../journey/camera-blend.js');
const { applyChapterFrame } = await import('../journey/frame-application.js');
document.addEventListener = () => {};
document.querySelectorAll = () => [];
document.getElementById = () => null;
const { createHeroMode } = await import('../journey/boot/hero-mode.js');
window.addEventListener = () => {};
const { DEPART_SECONDS } = await import('../journey/manifesto/branch.js');
const { smoother } = await import('../journey/manifesto/pose.js');
const { createEntryFlight, sampleEntryFlight } = await import('../journey/manifesto/entry-flight.js');
const { poseAt } = await import('../journey/director.js');
const { restProgress } = await import('../journey/route.js');
const { createFramePublisher } = await import('../journey/frame/publication.js');
const { createHotspotFrame } = await import('../journey/ui/hotspot-frame.js');
const { createConnect } = await import('../journey/chapters/connect/index.js');
const { connectEntryLeadS, CONNECT_LABEL_LEAD_S } = await import('../journey/chapters/connect/entry-timing.js');
const { FRONT_SOFT, FRONT_TIP } = await import('../journey/chapters/connect/tendrils.js');
const { createOwned } = await import('../journey/chapters/owned/index.js');
const { createFinal } = await import('../journey/chapters/final/index.js');

function build(generator) {
  let step = generator.next();
  while (!step.done) step = generator.next();
  return step.value;
}

const routes = ['hivemind', 'discord', 'ados'];
const ORDER_ROUTE = [1, 2, 0]; // the same three as route-uniform indices

// Exercise the real placement and opacity code with unobstructed copy. As in
// the recorder, the text opacity includes both the button and its label span.
function makeLabels(connect, camera) {
  const hotspots = routes.map(id => ({
    id, chapter: 'connect', iconTab: true, a: 0, hitR: 0, armAt: null,
    world: () => connect.visibility.nodeWorld(id),
    reveal: () => connect.visibility.nodeReveal(id),
    revealScrub: connect.visibility.revealScrub, revealBand: { lo: -1, hi: 2 },
    btn: {
      offsetWidth: 100, offsetHeight: 24,
      style: { setProperty(key, value) { this[key] = value; }, removeProperty(key) { delete this[key]; } },
      classList: { toggle() {} }, setAttribute() {}, removeAttribute() {},
    },
  }));
  const ui = createHotspotFrame({ hotspots, blocks: {}, sheetQuery: { matches: innerWidth <= 620 } });
  const excluded = new Set(), geom = { project: point => point.project(camera) };
  return (t, dt, railFlight, entryChapterId) => {
    ui.measure();
    ui.place({ chapterId: 'connect', entryChapterId, p: restProgress('connect'), dt, now: t * 1000,
      copyEase: () => 1, excluded, geom, railFlight });
    return hotspots.map(({ id, btn: { style }, pendX, pillW }) => {
      const opacity = style.opacity * style['--j-hot-label-in'];
      if (opacity > 0.015) {
        const left = pendX - 11; // .j-hot's fixed horizontal margin
        assert.ok(left >= 0 && left + pillW <= innerWidth, id + ' clipped at x=' + left);
      }
      return opacity;
    });
  };
}

function checkArrival(leg, samples, { allowPhoneEdgeLag = false, firstHubFramedLate = false, dt = 1 / 120 } = {}) {
  function crossing(name, read, fraction = 0.1) {
    const settled = read(samples.at(-1));
    assert.ok(settled > 0, leg + ' missing ' + name);
    return samples.find(s => read(s) >= fraction * settled).time;
  }
  const web = crossing('web', s => s.web);
  const onsets = [];
  let first;
  let previous;
  for (const [i, id] of routes.entries()) {
    const line = crossing(id + ' line', s => s.drawn * s.uLit[i]);
    const hub = crossing(id + ' hub', s => s.drawn * s.hubIgnite[i]);
    const label = crossing(id + ' label', s => s.labels[i]);
    const form = crossing(id + ' label', s => s.labels[i], 0.95) - label;
    const message = leg + ' ' + id;
    // A name may run ahead of its tip, but never before its light has left
    // the base.
    for (const s of samples) {
      if (s.labels[i] <= 0.015) continue;
      assert.ok(s.hubLead[i] > -s.hubAlong[i],
        message + ' label up before its light left the base at ' + s.time);
    }
    if (i === 0) {
      first = { line, hub, label };
      /* The 10% line crossing rides the pushed front — on a nav arrival the
         performed light starts at LIGHT_LO the moment ENTRY_READY flips, so
         the crossing sits a fixed lead EARLY (one lead, pace-rate-limited).
         The floor is the Ownership lead itself: 1.68 s. */
      assert.ok(line >= -1.75 && line <= 0.15, message + ' first line at ' + line);
      assert.ok(samples.every(s => s.time >= line || s.web === 0), message + ' web before first line');
      assert.ok(web >= line, message + ' web brightened early at ' + web);
    } else {
      // The names keep the replay's beat (CONNECT_BEAT_S per hub).
      const gap = label - previous;
      assert.ok(Math.abs(gap - 0.70) <= (allowPhoneEdgeLag && i === 1 ? 0.65 : 0.10), message + ' label gap ' + gap);
    }
    assert.equal(hub, line, message + ' hub and line must cross 10% together');
    /* The name blooms as its line reaches the hub: it reads the arrival
       CONNECT_LABEL_LEAD_S ahead, so its first tenth leads the tip by most of
       that and it is half formed about on contact. Where the camera has not
       yet framed the first hub, the name can only follow the framing. */
    const hit = samples.find(s => s.time >= line && s.hubLead[i] >= 0).time;
    const half = crossing(id + ' label', s => s.labels[i], 0.5);
    assert.ok(label - hit >= -CONNECT_LABEL_LEAD_S, message + ' label ran ahead ' + (label - hit));
    if (!(firstHubFramedLate && i === 0)) {
      assert.ok(label - hit <= -0.18, message + ' label late for its line ' + (label - hit));
      assert.ok(Math.abs(half - hit) <= 0.08, message + ' label half formed ' + (half - hit));
    }
    assert.ok(form >= 0.3 && form <= 0.70 + 1e-9, message + ' label formation ' + form);
    onsets.push(line, hub, label);
    previous = label;
  }
  assert.ok(previous <= 1.7, leg + ' last label at ' + previous);
  return { onsets, first };
}

// Compare measured first-frame crossings against each other origin.
function checkLeads(viewport, origins, dt) {
  const equip = origins.get('equip');
  const owned = origins.get('owned');
  for (const id of ['mission', 'inspire', 'final']) {
    for (const key of ((viewport <= 620 || id === 'final') ? ['line', 'hub'] : ['line', 'hub', 'label'])) {
      const advance = origins.get(id)[key] - equip[key];
      assert.ok(Math.abs(advance - 0.25) <= dt + 1e-9, viewport + ' ' + id + ' vs equip ' + key + ' lead ' + advance);
    }
    for (const key of ['line', 'hub']) {
      const ownedAdv = origins.get(id)[key] - owned[key];
      assert.ok(Math.abs(ownedAdv - 0.33) <= dt + 1e-9, viewport + ' ' + id + ' vs owned ' + key + ' lead ' + ownedAdv);
    }
  }
}

const referenceOnsets = new Map();

for (const [width, height] of [[390, 844], [1440, 900]]) {
  const origins = new Map();
  globalThis.innerWidth = width;
  globalThis.innerHeight = height;
  globalThis.matchMedia = query => ({ matches: width <= 620 && query.includes('620px') });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, width / height);
  scene.fog = new THREE.Fog(0, 10, 50);
  const target = new THREE.Vector3(), ticks = {};
  const ground = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const obj = new THREE.Object3D();
    obj.material = { opacity: 1, userData: { uWin: {} } };
    ground.add(obj);
  }
  const mushroom = new THREE.Group(), stem = new THREE.Group();
  new THREE.Group().add(mushroom);
  const api = { scene, camera, renderer: { domElement: new EventTarget() }, controls: { target }, groups: { ground, mushroom, stem },
    addAnimator(id, fn) { ticks[id] = fn; } };
  const { frame, publish } = createFramePublisher(api);
  api.frame = frame;
  const hero = createHeroMode();
  const view0 = hero.viewFor(hero.current());
  const rest = id => id === 'mission' ? {
    pos: new THREE.Vector3(view0.panX + 0.15, view0.camY, view0.camZ),
    target: new THREE.Vector3(view0.panX, view0.targetY, 0), fov: view0.fov,
  } : poseAt(restProgress(id), { pos: new THREE.Vector3(), target: new THREE.Vector3() }, undefined, width / height, width);
  const connect = createConnect(api);
  const owned = build(createOwned(api, { contributors: makeContributors(16) }));
  const final = build(createFinal(api));
  const dt = 1 / 120;
  const strands = connect.group.children.find(o => o.material?.uniforms?.uHead).material.uniforms;
  function pose(a, b, e, bow = 0, rise = 0, deltaAz) {
    arcLerp(a.pos, b.pos, e, camera.position, deltaAz, bow, rise);
    target.lerpVectors(a.target, b.target, e);
    applyCameraRoll(camera, target, (a.roll || 0) * (1 - e) + (b.roll || 0) * e);
    camera.fov = a.fov + (b.fov - a.fov) * e;
    camera.updateProjectionMatrix();
  }
  /* The frame's transitionPhase.linear is read off the rail ticket, so the
     ticket has to carry it: a ticket with only `phase` publishes linear 0 and
     every readiness probe below would read the same instant. */
  const navTicket = { fromP: 0, targetP: 0, linear: 0, phase: 0 };
  function flight(from, to, linear, phase = blendPhase({}, linear)) {
    const fromP = restProgress(from), targetP = restProgress(to);
    navTicket.fromP = fromP;
    navTicket.targetP = targetP;
    navTicket.linear = linear;
    navTicket.phase = phase;
    publish({ dt, routeP: targetP, transition: {
      railFlight: navTicket, blend: { routeFromP: fromP, routeTargetP: targetP, play: 1 },
    } });
    return phase;
  }

  // Use the rail's winding and duration. A shorter fixture flight can leave
  // a phone marker offscreen after its hub has already started forming.
  // Leg allowances mirror DRAMATIC_LEG in journey.js.
  const timingPose = ({ pos, target, fov }) => ({
    r: Math.hypot(pos.x, pos.z), y: pos.y, fov, position: pos, target,
  });
  const azimuth = ({ pos }) => Math.atan2(pos.x, pos.z);
  for (const [from, options] of Object.entries({
    equip: { flybyExtra: 0.65, maxSeconds: 3.50 },
    inspire: {}, mission: {},
    final: { flybyExtra: 0.54, maxSeconds: 4.10 },
    owned: { flybyExtra: 1, maxSeconds: 2.80 },
  })) {
    const a = rest(from), b = rest('connect'), leg = width + ' ' + from + ' → Connect';
    const deltaAz = ordinaryDeltaRad(from, 'connect', azimuth(a), azimuth(b));
    const dur = navigationSeconds(timingPose(a), timingPose(b), deltaAz * 180 / Math.PI, options);
    const labels = makeLabels(connect, camera), samples = [];
    connect.setArmed(true);
    connect.noteArrival(from);
    connect.beginEntry();
    connect.setBlending(true, b.pos.x, dur, 'connect');
    const lead = connectEntryLeadS(from);
    // Isolate each guard on the destination pose before flying the arc.
    pose(b, b, 1);
    function readyWith(remaining) {
      flight(from, 'connect', 1 - remaining / dur);
      return connect.entryReady();
    }
    const expectedLead = from === 'equip' ? 1.60 : (from === 'owned' ? 1.68 : 1.35);
    assert.ok(Math.abs(lead - expectedLead) < 1e-9, leg + ' lead');
    assert.equal(readyWith(lead + dt), false, leg + ' too much flight time left');
    assert.equal(readyWith(lead - dt), true, leg + ' ready on final approach');
    camera.position.y = 0;
    assert.equal(readyWith(lead - dt), false, leg + ' at ground');
    camera.position.y = -1;
    assert.equal(readyWith(lead - dt), false, leg + ' below ground');
    pose(b, b, 1);
    camera.lookAt(camera.position.clone().add(new THREE.Vector3(0, 1, -1)));
    assert.equal(readyWith(lead - dt), false, leg + ' looking up');

    assert.equal(connect.entryDuration, 3.4);
    let entry = { id: 'connect', t: 0, dur: connect.entryDuration };
    const ticket = { fromP: restProgress(from), targetP: restProgress('connect'), dur };
    for (let i = 0; i <= Math.round((dur + 4) / dt); i++) {
      const t = i * dt;
      ticket.elapsed = Math.min(t, dur);
      ticket.linear = ticket.elapsed / dur;
      ticket.phase = blendPhase({}, ticket.linear);
      pose(a, b, ticket.phase, 0, 0, deltaAz);
      flight(from, 'connect', ticket.linear, ticket.phase);
      if (i === Math.ceil(dur / dt)) connect.setBlending(false);
      entry = applyChapterFrame({ connect }, entry, restProgress('connect'), dt, false, (_, fn) => fn());
      ticks['journey-connect'](t, dt);
      const state = connect.transitionTelemetry(entry?.t);
      assert.equal(state.entryReady, connect.entryReady(), leg + ' reported readiness');
      const hubStrand = state.hubAlong.map((along, i) => {
        const route = ORDER_ROUTE[i];
        const head = strands.uLit.value.getComponent(route) * strands.uLitMax.value.getComponent(route);
        return 1 - THREE.MathUtils.smoothstep(along, head - FRONT_SOFT, head + 0.004);
      });
      // How far the head still has to run to reach the hub. The label gate
      // opens at -FRONT_TIP/2 and is closed for everything before it.
      const hubLead = state.hubAlong.map((along, i) => {
        const route = ORDER_ROUTE[i];
        return strands.uLit.value.getComponent(route) * strands.uLitMax.value.getComponent(route) - along;
      });
      samples.push({ ...state, hubStrand, hubLead, y: camera.position.y, time: t - dur,
        labels: labels(t, dt, t < dur ? ticket : null, entry?.id) });
    }
    const ready = samples.findIndex(s => s.entryReady);
    assert.ok(ready > 0 && Math.abs(samples[ready].time + lead) <= dt + 1e-9,
      leg + ' camera guards absorbed the lead');
    if (from === 'owned') {
      const above = samples.findIndex(s => s.y > 0);
      const lit = samples.findIndex(s => s.drawn > .05);
      assert.ok(above > 0 && above < ready && ready < lit, leg + ' must surface before readiness and light');
    }
    const { onsets, first } = checkArrival(leg, samples, { dt,
      // These climbs bring Hivemind's hub into frame after its light arrives.
      firstHubFramedLate: from === 'owned' || (width <= 620 && from === 'equip'),
      allowPhoneEdgeLag: width <= 620 || from === 'owned' || from === 'final' });
    origins.set(from, first);
    const reference = referenceOnsets.get(from);
    if (reference) {
      assert.ok(onsets.every((t, i) => Math.abs(t - reference[i]) <= ((from === 'equip' || from === 'owned') && i === 2 ? .65 : .20)), leg + ' viewport drift');
    } else {
      referenceOnsets.set(from, onsets);
    }
    assert.equal(entry, null, leg + ' welcome finished');
    assert.ok(strands.uLit.value.toArray().every(v => v > 0.999));
  }

  // The branch poses its own camera. It has a rail ticket but no camBlend.
  const source = rest('connect'), destination = rest('final');
  const view = p => ({ position: p.pos, target: p.target, fov: p.fov, roll: p.roll || 0 });
  const path = createEntryFlight(view(source), view(destination), width / height);
  const ticket = { fromP: restProgress('connect'), targetP: restProgress('final'), phase: 0 };
  connect.setArmed(false);
  connect.drive(ticket.targetP);
  connect.setBlending(true, destination.pos.x, DEPART_SECONDS, 'final');
  let previous = strands.uAmount.value;
  assert.equal(previous, 1);
  for (let i = 0; i <= Math.round(DEPART_SECONDS / dt); i++) {
    const t = i * dt, p = sampleEntryFlight(path, t);
    camera.position.copy(p.position);
    target.copy(p.target);
    camera.lookAt(target);
    ticket.linear = t / DEPART_SECONDS;
    ticket.phase = smoother(ticket.linear);
    publish({ dt, routeP: ticket.targetP, transition: { railFlight: ticket } });
    ticks['journey-connect'](t, dt);
    const amount = strands.uAmount.value;
    assert.ok(amount <= previous && previous - amount <= dt * 1.01, 'tendril fade reversed or jumped');
    assert.equal(connect.group.visible, amount > 0, 'visibility clipped a live strand');
    if (i === 90) assert.ok(Math.abs(amount - 0.5) < 1e-6);
    previous = amount;
  }
  assert.equal(previous, 0);
  connect.setBlending(false);
  connect.snapLanding();
  for (let i = 0; i < 10; i++) {
    ticks['journey-connect'](DEPART_SECONDS + i * dt, dt);
    assert.ok(!connect.group.visible, 'network returned after the branch opening');
  }

  connect.setArmed(false);
  connect.snap();
  ticks['journey-connect'](0, 0);
  const a = rest('final'), b = rest('inspire');
  pose(a, b, 0);
  for (const chapter of [owned, final]) {
    chapter.setArmed(true);
    chapter.snap();
  }
  publish({ dt, routeP: restProgress('final'), transition: {} });
  for (let i = 0; i < 10; i++) {
    ticks['journey-final'](0, dt);
    ticks['journey-owned'](0, dt);
  }
  let soil;
  final.group.traverse(o => { if (o.material?.uniforms?.uSoilOn) soil = o.material.uniforms.uSoilOn; });
  assert.equal(soil.value, 1);
  assert.ok(owned.group.visible, 'Purpose includes its authored cutaway');
  const roots = ground.children[4].material;
  assert.equal(roots.opacity, 0.12);
  pose(a, b, 1); // placeAt writes the destination before announcing the blend
  for (const chapter of [owned, final]) {
    chapter.setArmed(false);
    chapter.setBlending(true, b.pos.x, 3, 'inspire', false, 1, final);
  }
  for (let i = 0; i <= 360; i++) {
    pose(a, b, flight('final', 'inspire', i / 360), 2, 1.5);
    ticks['journey-final'](i * dt, dt);
    ticks['journey-owned'](i * dt, dt);
    assert.equal(roots.opacity, 0.12, 'hero roots relit during Purpose → Inspire');
    if (!final.group.visible || soil.value < 1) {
      assert.ok(!owned.group.visible, 'underground geometry exposed through retiring soil');
    }
  }
  for (const chapter of [owned, final]) {
    chapter.setBlending(false);
    chapter.snapLanding();
  }
  for (let i = 0; i < 240; i++) {
    const before = roots.opacity;
    ticks['journey-final'](3 + i * dt, dt);
    ticks['journey-owned'](3 + i * dt, dt);
    assert.ok(!owned.group.visible);
    assert.ok(roots.opacity >= before && roots.opacity - before < 0.01, 'ground popped on landing');
  }
  assert.equal(roots.opacity, 1);
  checkLeads(width, origins, dt);

  /* THE SCROLL PATH. A hard flick runs the fronts at their pace floor, so the
     names' lead is deterministic there: each is up just before its tip lands,
     never more than CONNECT_LABEL_LEAD_S ahead, and never over a route the
     light has not left the base of. */
  {
    pose(rest('connect'), rest('connect'), 1);
    publish({ dt, routeP: restProgress('connect'), transition: {} });
    connect.drive(restProgress('equip'));
    connect.setArmed(true);
    connect.snap();
    ticks['journey-connect'](0, 0);
    connect.drive(restProgress('connect'));
    const labels = makeLabels(connect, camera);
    /* `hubAlong` is published in the light's own order (hivemind, discord,
       ados) — the same order `routes` and `shown` are in — while `uLit` is
       indexed by ROUTE UNIFORM (ados 0, hivemind 1, discord 2). Keep the two
       apart by carrying each hub's route index alongside its along. */
    const { hubAlong } = connect.transitionTelemetry(null);
    const hubRoute = routes.map(id => ORDER_ROUTE[routes.indexOf(id)]);
    const frames = [];
    let shown;
    for (let i = 0; i <= Math.round(12 / dt); i++) {
      ticks['journey-connect'](i * dt, dt);
      shown = labels(i * dt, dt);
      frames.push({ t: i * dt, shown: shown.slice(),
        head: hubRoute.map(r => strands.uLit.value.getComponent(r) * strands.uLitMax.value.getComponent(r)),
        gate: routes.map(id => connect.nodeReveal(id)) });
    }
    shown.forEach((opacity, n) => {
      const settled = Math.max(...frames.map(f => f.shown[n]));
      for (const f of frames) {
        if (f.shown[n] > 0.015) {
          assert.ok(f.head[n] > 0, width + ' scroll ' + routes[n] + ' label popped in dark');
        }
      }
      const hit = frames.find(f => f.head[n] >= hubAlong[n]);
      const ink = frames.find(f => f.shown[n] > 0.015);
      const up = frames.find(f => f.shown[n] >= 0.10 * settled);
      assert.ok(hit && ink && up, width + ' scroll ' + routes[n] + ' never arrived');
      assert.ok(hit.t - ink.t <= CONNECT_LABEL_LEAD_S,
        width + ' scroll ' + routes[n] + ' label ran ahead ' + (hit.t - ink.t));
      assert.ok(up.t <= hit.t, width + ' scroll ' + routes[n] + ' label '
        + ((up.t - hit.t) * 1000).toFixed(0) + 'ms after its line landed');
    });
    assert.ok(shown.every(opacity => opacity > 0.9), width + ' scroll labels never arrived ' + shown);
    connect.setArmed(false);
    connect.snap();
  }
  console.log('PASS', width, height, 'Connect arrivals, Manifesto dissolve, Purpose → Inspire ground');
}
