// Pure geometry/progress regression tests for the optional slide 9 expansion.
// Execute with: node --test tests/community-expansion.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
// The website is ESM; exercise this classic browser script in its actual window shape.
const source = readFileSync(join(__dirname, '../mycelial/community-expansion.js'), 'utf8');
const sandbox = { window: {} };
vm.runInNewContext(source, sandbox, { filename: 'community-expansion.js' });
const scope = sandbox.window.MycelialCommunityExpansion;

test('nesting scales from the fitted existing flywheel geometry', () => {
  for (const tall of [false, true]) {
    const z = scope.geometry([340, 260, 100, 75], tall);
    assert.equal(z.cx, 340);
    assert.equal(z.cy, 260);
    assert.ok(z.rx < z.openRx && z.openRx < z.reachRx);
    assert.ok(z.ry < z.openRy && z.openRy < z.reachRy);
    for (const xy of Object.values(scope.labelPositions([340, 260, 100, 75], tall))) {
      assert.equal(xy.length, 2);
      assert.ok(xy.every(Number.isFinite));
    }
  }
});

test('expansion is absent before its arrival, full on direct or settled slide 9', () => {
  const p = { morph: 0, motesAt: 2.4 };
  assert.equal(scope.visibility({ ...p, time: 0 }), 0);
  assert.equal(scope.visibility({ ...p, time: 30 }), 1);
  assert.equal(scope.visibility({ ...p, time: 2.6 }), 1); // Flowers handoff finishes by 2.6 seconds
  assert.equal(scope.visibility({ ...p, time: 30, morph: 1 }), 0);
});

test('9-to-10 contracts; 10-to-9 expands; reverse 9-to-8 begins without popping', () => {
  const v = (morph, tall = false) => scope.visibility({ morph, tall, time: 30 });
  for (const tall of [false, true]) {
    assert.equal(v(0, tall), 1);
    assert.equal(v(1, tall), 0);
    for (let i = 0; i < 100; i++) assert.ok(v(i / 100, tall) + 1e-9 >= v((i + 1) / 100, tall));
  }
  assert.equal(scope.visibility({ time: 2.6, morph: 0, reversingTo8: true }), 1);
  assert.equal(scope.visibility({ time: 0, morph: 0, reversingTo8: true }), 0);
  assert.ok(scope.visibility({ time: 1.3, morph: 0, reversingTo8: true }) < 1);
});

test('canvas paint is bounded, stateless and restores drawing state', () => {
  let saves = 0, restores = 0, lines = 0;
  const g = {
    save() { saves++; }, restore() { restores++; },
    beginPath() {}, moveTo() {}, lineTo() {}, ellipse() {}, arc() {},
    stroke() { lines++; }, fill() {}, setLineDash() {}, bezierCurveTo() {}
  };
  scope.paint(g, [320, 280, 110, 95], { visibility: 0 });
  assert.equal(lines, 0);
  for (const amount of [0.01, 0.5, 1]) {
    scope.paint(g, [320, 280, 110, 95],
      { visibility: amount, time: 7.2, tall: false, scale: 0.9 });
    assert.equal(saves, restores);
  }
  assert.ok(lines > 4);
});

test('the live deck includes the renderer before flywheel and retains the 8-11 transitions', () => {
  const html = readFileSync(join(__dirname, '../mycelial/index.html'), 'utf8');
  const flywheel = readFileSync(join(__dirname, '../mycelial/flywheel.js'), 'utf8');
  assert.ok(html.indexOf('src="community-expansion.js"') > 0);
  assert.ok(html.indexOf('src="community-expansion.js"') < html.indexOf('src="flywheel.js"'));
  assert.match(html, /<em class="fw-community-stripe">a community we’ve spent years cultivating<\/em>/);
  assert.match(flywheel, /Scope\.paint\(g, cur\.ring/);
  assert.match(flywheel, /Scope\.paintCommunityRing\(g, cur\.ring/);
  assert.match(flywheel, /reversingTo8: !!unhanding/);
  assert.match(flywheel, /deckRegisterScene\(\[8, 9, 10\]/);
  assert.match(flywheel, /window\.AstridFlowers\.prepareReturn\(ctx\)/);
});

test('five named actor-orbs replace the earlier dense role diagram', () => {
  assert.equal(scope.ROLES.length, 5);
  assert.equal(new Set(scope.ROLES).size, 5);
  const ring = [200, 300, 118, 118];
  for (const tall of [false, true]) {
    const positions = scope.rolePositions(ring, tall);
    assert.equal(positions.length, 5);
    assert.ok(positions.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)));
    assert.ok(positions.every(p => ((p.x-200)/118)**2 + ((p.y-300)/118)**2 <= 1.001));
  }
  const fw = readFileSync(join(__dirname, '../mycelial/flywheel.js'), 'utf8');
  assert.match(fw, /Scope\.paintRoles\(g, cur\.ring/);
  assert.match(fw, /\['artists', 'g0', 'g1', 'g2', 'inspire', 'equip'\]\.includes\(key\)\) opacity = 0/);
});


test('all five role-orb centres lie EXACTLY on the inner ellipse', () => {
  for (const tall of [false, true]) {
    const ring = [340, 260, 108, 82];
    const positions = scope.rolePositions(ring, tall);
    assert.equal(positions.length, 5);
    for (const p of positions) {
      const equation = ((p.x-ring[0])/ring[2])**2 + ((p.y-ring[1])/ring[3])**2;
      assert.ok(Math.abs(equation - 1) < 1e-10, 'role must be on the ring, not inset');
    }
  }
});

test('two outer labels and full outer oval fit viewport limits', () => {
  const labels = scope.labelPositions([720,370,130,110], false, .8, {
    width: 1440, height: 900, top: 78, bottom: 680,
  });
  assert.deepEqual(Object.keys(labels).sort(), ['open','world']);
  const z = scope.geometry([720,370,130,110], false, {
    width:1440,height:900,top:78,bottom:680
  });
  assert.ok(z.rx < z.openRx && z.openRx < z.reachRx);
  assert.ok(z.ry < z.openRy && z.openRy < z.reachRy);
  assert.ok(z.reachRx > 520, 'wider creative world should fill most desktop width');
  assert.ok(z.reachRx < 680, 'outer ellipse must stay inside desktop bounds');
  assert.ok(z.reachRy < 300, 'outer ellipse must avoid copy and count');
});

test('a single nine-second orbit hits each orb once going counter-clockwise, including across delayed frames', () => {
  const period = scope.ORBIT_PERIOD, segment = period / 5;
  const TAU = Math.PI * 2;
  // Shortest angular distance between two headings, so a beat may be a whole
  // turn (or more) past its orb and still count as sitting on it.
  const wrap = (a) => { const r = ((a % TAU) + TAU) % TAU; return Math.min(r, TAU - r); };
  assert.equal(period, 9);

  // Counter-clockwise: the light leaves Artists (-90°) and its angle only falls.
  assert.equal(scope.orbitAngle(0, 0), -Math.PI / 2);
  assert.ok(scope.orbitAngle(1, 0) < scope.orbitAngle(0, 0));
  assert.ok(wrap(scope.orbitAngle(period, 0) - (-Math.PI / 2 - TAU)) < 1e-12);
  assert.equal(scope.orbitAngle(0.5, 0.5), -Math.PI / 2); // nothing before the start
  assert.equal(scope.orbitAngle(-1, 0), -Math.PI / 2);

  // Beat n sits exactly on its orb, in the CCW order 0 -> 4 -> 3 -> 2 -> 1 -> 0.
  const hitOrder = [0, 4, 3, 2, 1, 0];
  for (let beat = 0; beat < hitOrder.length; beat++) {
    const t = beat * segment, orb = hitOrder[beat];
    assert.ok(wrap(scope.orbitAngle(t, 0) - scope.ROLE_ANGLES[orb]) < 1e-9, `beat ${beat} must sit on orb ${orb}`);
    assert.ok(scope.ROLE_ANGLES.every((_, i) => i !== orb || wrap(scope.orbitAngle(t, 0) - scope.ROLE_ANGLES[i]) < 1e-9));
    assert.deepEqual(Array.from(scope.orbitHits(t - 1e-6, t + 1e-6, 0)), [orb], `beat ${beat} must fire orb ${orb}`);
  }

  // Crossed sectors across delayed frames, all still in CCW order.
  assert.deepEqual(Array.from(scope.orbitHits(-.1, 0, 0)), [0]);
  assert.deepEqual(Array.from(scope.orbitHits(.1, segment + .01, 0)), [4]);
  assert.deepEqual(Array.from(scope.orbitHits(.1, segment * 3 + .01, 0)), [4, 3, 2]);
  assert.deepEqual(Array.from(scope.orbitHits(8.9, 9.01, 0)), [0]);
  assert.deepEqual(Array.from(scope.orbitHits(9.2, 9.3, 0)), []);
  // A later start only shifts the phase; the orb reached on a beat is unchanged.
  assert.deepEqual(Array.from(scope.orbitHits(3, 4.9, 2.4)), [4]);
  assert.deepEqual(Array.from(scope.orbitHits(2.5, 2.5 + segment + .01, 2.4)), [4]);
  assert.deepEqual(Array.from(scope.orbitHits(4.9, 3, 2.4)), []);
});


test('slide 9 legend starts its ring as soon as the picture is still and gates a reversed CCW orbit dot on Stage B', () => {
  const fw = readFileSync(join(__dirname, '../mycelial/flywheel.js'), 'utf8');

  // Stage A has no delay, so a direct #9 draws the ring from the settle; Stage B
  // and the count tail keep their durations.
  assert.match(fw, /RING_DELAY = 0, RING_DUR = 2400, UNDERLINE_DUR = 1500, COUNT_TAIL_MS = 5000, ORBIT_DELAY = 250/);

  // Orbit readiness is real state: snapped ready after Stage B, unarmed before it.
  assert.match(fw, /orbitReady: true,\s*\n\s*orbitStart: null,/);
  assert.match(fw, /s9\.orbitReady = false;\s*\n\s*s9\.orbitStart = null;\s*\n\s*flashes\.role\.fill\(0\);/);
  assert.match(fw, /s9\.orbitReady = true;\s*\n\s*s9\.orbitStart = T\.motes;/);

  // stepSlide9Legend starts Stage A before the settle (the morph finishing while
  // the copy is still hidden is enough on the 8 -> 9 handoff), eases it with a
  // Hermite smoothstep rather than the cubic ease that stalls the first ~500 ms,
  // keeps the underline sweeping from ringEnd over UNDERLINE_DUR, and only flips
  // orbitReady a short ORBIT_DELAY breath after Stage B has fully finished (so the
  // dot fades in gently rather than snapping on the same frame the underline ends).
  const stepFrom = fw.indexOf('const stepSlide9Legend');
  assert.ok(stepFrom > 0);
  const step = fw.slice(stepFrom, stepFrom + 4000);
  assert.match(step, /const ringReady = s9\.settledAt !== null \|\| \(!unhanding && !morph && m < 0\.05 && ta >= T\.grp \+ 0\.35\);/);
  assert.match(step, /if \(s9\.ringStart === null && ringReady\) \{\s*\n\s*s9\.ringStart = clock \+ RING_DELAY;/);
  assert.match(step, /if \(s9\.settledAt !== null && s9\.countStart === null\) \{/);
  assert.match(step, /s9\.ringDraw = smooth\(clamp\(\(clock - s9\.ringStart\) \/ RING_DUR\)\);/);
  assert.doesNotMatch(step, /s9\.ringDraw = easeIO\(/);

  assert.match(step, /if \(s9\.ringEnd !== null && clock >= s9\.ringEnd\) \{\s*\n\s*setCommunityUnderline\(ease\(clamp\(\(clock - s9\.ringEnd\) \/ UNDERLINE_DUR\)\)\);\s*\n\s*if \(s9\.underlineEnd !== null && clock >= s9\.underlineEnd \+ ORBIT_DELAY\) \{\s*\n\s*s9\.orbitReady = true;/);

  // advance() arms the dot only after Stage B (plus ORBIT_DELAY), then drives hits
  // from its own start phase (never from T.motes, which would pop the dot in early).
  // It must not fire a frame-0 role flash: the dot eases in from opacity 0 instead.
  const advFrom = fw.indexOf('const advance = ');
  const adv = fw.slice(advFrom, advFrom + 4000);
  assert.ok(advFrom > 0);
  assert.match(adv, /s9\.orbitStart === null && s9\.orbitReady && ta >= T\.motes/);
  assert.match(adv, /for \(const index of Scope\.orbitHits\(before, ta, s9\.orbitStart\)\)/);
  assert.doesNotMatch(adv, /Scope\.orbitHits\(before, ta, T\.motes\)/);
  assert.doesNotMatch(adv, /s9\.orbitStart = ta;\s*\n\s*flashes\.role\[0\] = 1;/);

  // draw() gates the dot on orbitStart and sweeps its trailing arc counter-clockwise.
  const drawFrom = fw.indexOf('const draw = ');
  const draw = fw.slice(drawFrom, drawFrom + 16000);
  assert.ok(drawFrom > 0);
  assert.match(draw, /s9\.orbitStart !== null && ta >= s9\.orbitStart/);
  assert.match(draw, /const orbitAlpha = smooth\(clamp\(orbitAge \/ 0\.9\)\)/);
  assert.match(draw, /Math\.max\(0, orbitAge\) \/ Scope\.ORBIT_PERIOD/);
  assert.match(draw, /arc\(angle \+ trailSpan, angle, 0\)/);

  // QA state exposes both fields.
  assert.match(fw, /orbitReady: s9\.orbitReady,\s*\n\s*orbitStart: s9\.orbitStart,/);
});


test('wide desktop, phone and landscape rings never cross vertically', () => {
  // Regression: .72 * capped reachRy could make the middle ring smaller than the inner one.
  const cases = [
    { ring:[960,425,237,237], view:{width:1920,height:900,top:80,bottom:655} },
    { ring:[960,500,237,237], view:{width:1920,height:1080,top:88,bottom:785} },
    { ring:[1280,600,273,273], view:{width:2560,height:1440,top:100,bottom:1030} },
    { ring:[720,360,185,185], view:{width:1440,height:900,top:80,bottom:685} },
    { ring:[195,330,105,105], view:{width:390,height:844,top:76,bottom:570} },
    { ring:[422,130,152,49], view:{width:844,height:390,top:55,bottom:230,short:true} },
  ];
  for (const {ring,view} of cases) {
    const tall = view.width < view.height;
    const z = scope.geometry(ring,tall,view);
    const innerGap = Math.max(view.short ? 9 : tall ? 12 : 17, ring[3] * .12);
    const outerGap = Math.max(view.short ? 9 : tall ? 11 : 14, ring[3] * .10);
    assert.ok(z.openRy-z.ry >= innerGap - 1e-9,
      'middle ring crosses community ring at ' + view.width + 'x' + view.height);
    assert.ok(z.reachRy-z.openRy >= outerGap - 1e-9,
      'outer ring crosses ecosystem ring at ' + view.width + 'x' + view.height);
    assert.ok(z.rx < z.openRx && z.openRx < z.reachRx);
  }
});

test('inner community ring draws CCW from Toolmakers with fixed dash alignment and restores state', () => {
  const toolmakersAngle = scope.ROLE_ANGLES[3];
  assert.equal(scope.ROLES[3], 'Toolmakers');
  assert.ok(Math.abs(toolmakersAngle - (-Math.PI / 2 + 3 * Math.PI * 2 / 5)) < 1e-12);

  let saves = 0, restores = 0, strokes = 0;
  const dashes = [], offsets = [], ellipses = [];
  const g = {
    save() { saves++; }, restore() { restores++; },
    beginPath() {},
    ellipse(cx, cy, rx, ry, rot, start, end, ccw) {
      ellipses.push({ cx, cy, rx, ry, rot, start, end, ccw });
    },
    stroke() { strokes++; },
    setLineDash(pattern) { dashes.push(pattern.slice()); },
    set lineDashOffset(v) { this._offset = v; offsets.push(v); },
    get lineDashOffset() { return this._offset ?? 0; },
  };

  // progress = 0 draws nothing
  scope.paintCommunityRing(g, [720, 360, 185, 185], { progress: 0, opacity: 1 });
  assert.equal(strokes, 0);
  assert.equal(ellipses.length, 0);

  // progress = 0.5 draws a 180° counter-clockwise arc anchored at Toolmakers
  scope.paintCommunityRing(g, [720, 360, 185, 185], { progress: 0.5, scale: 0.9, lw: 1, opacity: 1 });
  assert.equal(saves, restores);
  assert.equal(strokes, 2); // backing glow + striped primary
  assert.equal(ellipses.length, 2);
  const halfDash = dashes.find((d) => d.length === 2);
  const halfOffset = offsets.find((o) => o !== 0);
  for (const e of ellipses) {
    assert.equal(e.ccw, true);
    assert.ok(Math.abs(e.start - toolmakersAngle) < 1e-12);
    assert.ok(Math.abs(e.end - (toolmakersAngle - Math.PI)) < 1e-12);
  }
  assert.deepEqual(Array.from(dashes.at(-1)), []);
  assert.equal(g.lineDashOffset, 0);

  // progress = 1 closes the full 360° ellipse CCW with identical dash pattern & offset (no swimming)
  ellipses.length = 0;
  const dashIdxBefore = dashes.length;
  const offIdxBefore = offsets.length;
  scope.paintCommunityRing(g, [720, 360, 185, 185], { progress: 1, scale: 0.9, lw: 1, opacity: 1 });
  assert.equal(saves, restores);
  assert.equal(ellipses.length, 2);
  for (const e of ellipses) {
    assert.equal(e.ccw, true);
    assert.ok(Math.abs(e.start - toolmakersAngle) < 1e-12);
    assert.ok(Math.abs(e.end - (toolmakersAngle - Math.PI * 2)) < 1e-12);
  }
  const fullDash = dashes.slice(dashIdxBefore).find((d) => d.length === 2);
  const fullOffset = offsets.slice(offIdxBefore).find((o) => o !== 0);
  assert.deepEqual(Array.from(fullDash), Array.from(halfDash));
  assert.equal(fullOffset, halfOffset);
  assert.ok(fullDash[0] > fullDash[1] && fullDash[1] > 0);
  assert.deepEqual(Array.from(dashes.at(-1)), []);
  assert.equal(g.lineDashOffset, 0);

  // Positional (g, ring, alpha, progress) form also works cleanly
  ellipses.length = 0;
  scope.paintCommunityRing(g, [720, 360, 185, 185], 0.85, 0.25);
  assert.equal(saves, restores);
  assert.equal(ellipses.length, 2);
  assert.equal(ellipses[0].ccw, true);
  assert.ok(Math.abs(ellipses[0].end - (toolmakersAngle - Math.PI * 0.5)) < 1e-12);
  assert.deepEqual(Array.from(dashes.at(-1)), []);
  assert.equal(g.lineDashOffset, 0);
});
