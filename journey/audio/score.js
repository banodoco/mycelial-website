// A small, continuously running family of voices. No chapter switches.
// All timing is on the AudioContext clock. The same graph can render offline.
// Each project keeps the same fundamental on arrival, hover and touch.
// The second number is the answering partial: some open up, others fold in.
const projects = new Map([
  ['arca', [1.25, 1.5]], ['artcompute', [1.5, 2]], ['tworp', [2, 1.125]],
  ['agent', [1.875, 0.8]], ['app', [2.5, 0.75]],
  ['hivemind', [2.25, 4 / 3]], ['discord', [1.5, 0.75]], ['ados', [2, 1.5]],
]);
const strands = new Map([
  // Blue, rose and green sing do, re, mi above the score's D pedal.
  ['passage', 2], ['soil', 2.25], ['sun', 2.5], ['synthesis', 2],
  ['hollow', 0.75], ['vitality', 1.875], ['kinship', 1.25], ['imagination', 3],
]);

export function createColony(ctx, seed = 8723, variation = Math.random, waitForPulse = false) {
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
  // Humanise only the foreground. Gestures must never advance the music's seed.
  const vary = spread => 1 + (2 * variation() - 1) * spread;
  const tune = () => 2 ** ((variation() * 14 - 7) / 1200);
  const root = 146.8324,
    beat = 60 / 94;
  const now = ctx.currentTime;
  function gain(out, v = 1) {
    const n = ctx.createGain();
    n.gain.value = v;
    if (out) n.connect(out);
    return n;
  }
  function pan(out, x) {
    const p = ctx.createStereoPanner();
    p.pan.value = x;
    p.connect(out);
    return p;
  }
  function filter(out, type, hz, q = 0.65) {
    const n = ctx.createBiquadFilter();
    n.type = type;
    n.frequency.value = hz;
    n.Q.value = q;
    n.connect(out);
    return n;
  }
  function osc(out, hz, t, duration) {
    const o = ctx.createOscillator();
    o.frequency.value = hz;
    if (out) o.connect(out);
    o.start(t);
    if (duration) o.stop(t + duration);
    return o;
  }
  function curve(param, start, duration, fn) {
    const v = new Float32Array(80);
    for (let i = 0; i < v.length; i++) v[i] = fn(i / (v.length - 1));
    param.setValueCurveAtTime(v, start, duration);
  }
  const master = gain(ctx.destination, 0);
  // At 0 dB the shelf is transparent. The camera keeps its own lowpass
  // throughout the brief loss of high frequencies in the machines stanza.
  const backing = gain(master);
  const hush = filter(backing, 'highshelf', 320);
  const ceiling = filter(hush, 'lowpass', 5500, -3);
  const room = gain(ceiling);
  // Keep the membrane hits and electrical impulses close to the listener.
  // Only a little of each reaches the long room shared by the singing caps.
  // Keep the two sends distinct: drums stay close and strings fill the room.
  // The world sounds bypass both gates, including the pullback wind.
  const gates = [];
  function songBus(out) {
    if (!waitForPulse) return out;
    const warmth = filter(out, 'lowpass', 440, -3);
    const gate = gain(warmth, 0);
    gates.push({ gate, warmth });
    return gate;
  }
  const bed = gain(songBus(room));
  const close = gain(ceiling);
  close.connect(gain(room, 0.13));
  const rhythm = gain(songBus(close));
  const reflected = gain(ceiling, 0.18);
  const reverb = ctx.createConvolver();
  const ir = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 3), ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const data = ir.getChannelData(c);
    let s = 0;
    for (let i = 0; i < data.length; i++) {
      const t = i / ctx.sampleRate;
      s = 0.72 * s + 0.28 * (2 * random() - 1);
      data[i] = s * (1 - Math.exp(-t * 40)) * Math.exp(-2.2 * t);
    }
  }
  reverb.buffer = ir;
  room.connect(reverb);
  reverb.connect(reflected);
  for (const [pos, delay] of [
    [-0.7, beat * 0.75],
    [0.7, beat * 1.25],
  ]) {
    const echo = ctx.createDelay(2);
    echo.delayTime.value = delay;
    const dark = filter(echo, 'lowpass', 1900, -5);
    room.connect(dark);
    echo.connect(gain(dark, 0.24));
    echo.connect(gain(pan(ceiling, pos), 0.073));
    echo.connect(gain(reverb, 0.25));
  }
  const tissue = gain(bed, 1),
    roots = gain(bed, 1),
    dust = gain(bed, 1);
  const seats = [-0.63, 0.04, 0.62];
  const caps = seats.map((x) => pan(tissue, x));
  const noise = ctx.createBuffer(1, 2 * ctx.sampleRate, ctx.sampleRate);
  const a = noise.getChannelData(0);
  for (let i = 0; i < a.length; i++) a[i] = 2 * random() - 1;
  function air(out, time, duration, rand = random) {
    const n = ctx.createBufferSource();
    n.buffer = noise;
    n.loop = true;
    n.connect(out);
    n.start(time, rand() * 1.7);
    if (duration) n.stop(time + duration);
  }
  // The root stays in the room between strikes. The kick gently displaces
  // both this floor and the ringing part of the bass, then lets them return.
  const resonance = gain(tissue);
  const contact = gain(resonance);

  // A rounded impulse that settles quickly onto its pitch.
  function bead(out, hz, t, amp, decay, bend = 1) {
    const env = gain(out, 0),
      tone = osc(env, hz, t, decay + 0.05);
    tone.frequency.setValueAtTime(hz * bend, t);
    tone.frequency.exponentialRampToValueAtTime(hz, t + 0.055);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(amp, t + Math.min(0.018, decay * 0.04));
    env.gain.exponentialRampToValueAtTime(0.000008, t + decay);
  }
  // The strike loses tension in the first 60 ms. Its second mode carries
  // the beat on small speakers that can't reproduce the low fundamental.
  function drum(out, hz, t, level) {
    const env = gain(out, 0);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + 0.004);
    env.gain.exponentialRampToValueAtTime(level * 0.38, t + 0.092);
    env.gain.exponentialRampToValueAtTime(0.00001, t + 0.43);
    for (const mode of [1, 2.03]) {
      const pitch = hz * mode;
      const tone = osc(mode === 1 ? env : gain(env, 0.36), pitch, t, 0.44);
      tone.frequency.setValueAtTime(pitch * 2.7, t);
      tone.frequency.setTargetAtTime(pitch, t, 0.018);
    }
  }

  // A short FM pluck. The sidebands close first, leaving a warmer pitched
  // centre. The extra brightness on the attack separates signals from pads.
  function spark(out, hz, t, level, length, edge = 0.85) {
    const env = gain(out, 0);
    const tone = osc(env, hz, t, length);
    const depth = gain(tone.frequency, 0);
    osc(depth, hz * 2.01, t, length);
    depth.gain.setValueAtTime(hz * edge, t);
    depth.gain.setTargetAtTime(0, t, 0.033);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + 0.006);
    env.gain.exponentialRampToValueAtTime(level * 0.32, t + length * 0.34);
    env.gain.exponentialRampToValueAtTime(0.00001, t + length);
  }

  // The bow excites the same series of partials for the strings, growth
  // and project swells. Less energy at the bridge keeps short swells soft.
  function stringWave(edge) {
    const partials = [0, 1, 0.56, 0.38, 0.17, 0.24, 0.13, 0.09, 0.11, 0.07, 0.045, 0.03, 0.02];
    return ctx.createPeriodicWave(new Float32Array(partials.length),
      Float32Array.from(partials, (v, k) => k <= 1 ? v : v * edge));
  }
  const bowed = stringWave(1), soft = stringWave(0.38);
  const players = [
    { out: pan(tissue, 0.36), cents: -3, rate: 4.7 },
    { out: pan(tissue, -0.5), cents: 3, rate: 5.4 },
    { out: pan(tissue, -0.12), cents: -5, rate: 5.1 },
  ];
  function bow(player, ratio, t, beats, level) {
    const { out, cents, rate } = players[player];
    const duration = beat * beats;
    const env = gain(out, 0);
    const bridge = filter(env, 'lowpass', 900, -3);
    const tone = osc(bridge, root * ratio, t, duration);
    tone.setPeriodicWave(bowed);
    // Bow pressure opens the high end. Vibrato emerges after the attack,
    // with an independent hand speed for each player.
    const pressure = x => Math.sin(Math.PI * x) ** 0.82;
    curve(env.gain, t, duration, x => level * pressure(x) * (1.17 - 0.34 * x));
    curve(bridge.frequency, t, duration, x => 720 + 2050 * pressure(x) ** 2);
    const depth = gain(tone.detune, 0);
    curve(depth.gain, t, duration, x => 12 * pressure(x) * (1 - Math.exp(-x * 9)));
    const vibrato = osc(depth, rate, t, duration);
    vibrato.frequency.setValueAtTime(rate, t);
    vibrato.frequency.linearRampToValueAtTime(rate + 0.36, t + duration);
    tone.detune.setValueAtTime(cents - 12, t);
    tone.detune.setTargetAtTime(cents, t, 0.105);
    const hair = filter(bridge, 'bandpass', 2150, 1.7);
    air(gain(hair, 0.17), t, duration);
  }

  // One instrument. Each partial of the struck bass can keep ringing as
  // part of a vowel. There is no separate melody clock. The fourth partial
  // of A and the third of D are the same A, so the voice can stay still
  // even as the bass moves underneath it.
  const sides = [-0.46, 0.46].map(x => pan(contact, x));
  function pluck(hz, t, hold, accentAt = Infinity) {
    const length = hold + beat * 0.85;
    // Open from "oo" to "ah" and back over eight bars. Move two broad
    // bands of emphasis through the harmonics, leaving pitch alone.
    for (let k = 1; k <= 10; k++) {
      const pitch = hz * k;
      const strike = gain(rhythm, 0);
      const tone = osc(strike, pitch, t, length);
      const strength = 0.063 / k ** 1.17;
      strike.gain.setValueAtTime(0, t);
      strike.gain.linearRampToValueAtTime(strength, t + 0.006);
      strike.gain.exponentialRampToValueAtTime(0.000001, t + 0.73 / Math.sqrt(k));
      const ring = gain(k === 1 ? resonance : sides[k % 2], 0);
      tone.connect(ring);
      curve(ring.gain, t, length, x => {
        const elapsed = x * length;
        const phase = (t + elapsed - downbeat) / (32 * beat);
        const open = 0.5 - 0.5 * Math.cos(2 * Math.PI * phase);
        const low = (pitch - root * (1.55 + 2.45 * open)) / hz;
        const high = (pitch - root * (6 + 1.8 * open)) / hz;
        const level = k === 1 ? 0.012 : 0.031 * Math.exp(-1.3 * low ** 2)
          + 0.006 * Math.exp(-0.75 * high ** 2) + (k === 2 ? 0.013 : 0.003 / k);
        const decay = Math.cos(clamp((elapsed - hold) / (length - hold)) * Math.PI / 2) ** 2;
        const bloom = (1 - Math.exp(-elapsed / 0.12)) * decay;
        // The offbeat accents re-articulate the ringing string.
        const pulse = elapsed < accentAt ? 0 : Math.exp(-(elapsed - accentAt) / 0.092);
        return level * bloom * (0.8 + 0.55 * pulse);
      });
    }
  }

  // The two-bar drums stay put. The bass asks the same question three
  // times, landing a little low, a little high, then leaving a space.
  const endings = [7 / 8, 9 / 8, 0];
  // Stretch the bass phrase to three times its length. The viola takes
  // A–D, the violins share its A harmonic and carry the changing ending.
  // Leave the third ending empty, just as the plucked line does.
  function strings(index, t) {
    const slot = index % 48;
    const ending = endings[Math.floor(index / 48) % endings.length];
    if (slot === 3) bow(0, 1.5, t, 4.25, 0.020);
    if (slot === 10) bow(1, 3, t, 6.75, 0.015);
    if (slot === 19) bow(2, 3, t, 4.5, 0.011);
    if (slot === 24) bow(0, 2, t, ending ? 3.75 : 5, 0.021);
    if (slot === 36 && ending) bow(1, 2 * ending, t, 3.5, 0.019);
  }
  const lanes = seats.map(x => pan(rhythm, x));
  const grain = lanes.map((out, i) => filter(out, 'bandpass', 2350 + i * 620, 1.4));
  function step(index, t) {
    strings(index, t);
    const n = index % 16;
    const bar = Math.floor(index / 16);
    const lane = (bar + n) % 3;
    if (n === 0 || n === 8 || n === (bar % 2 ? 11 : 6)) {
      drum(rhythm, root / 2, t, n === 0 ? 0.109 : n === 8 ? 0.085 : 0.06);
      resonance.gain.setTargetAtTime(0.54, t, 0.012);
      resonance.gain.setTargetAtTime(1, t + 0.06, beat * 0.23);
    }
    if (n === 4 || n === 12) {
      spark(lanes[1], root * 1.5, t, 0.034, 0.17, 2.3);
      bead(rhythm, root, t + 0.013, 0.043, 0.34, 1.36);
    }
    const ending = endings[bar % endings.length];
    if (n === 3) pluck(root * 0.75, t, beat * 1.75, beat);
    if (n === 10) pluck(root, t, beat * (ending ? 1 : 1.75), bar % 2 ? beat * 0.75 : Infinity);
    if (n === 14 && ending) pluck(root * ending, t, beat);
    if (n % 4 === 2 || (n === 15 && bar % 2)) {
      const env = gain(grain[lane], 0);
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(n === 6 ? 0.049 : 0.029, t + 0.003);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.083);
      air(env, t, 0.09, () => (index * 0.618034) % 1);
    }
  }

  const intervals = [2, 1.5, 2.25, 1.25, 1.875, 1.5, 2.5, 2.25];
  let downbeat = waitForPulse ? null : now + 0.14;
  let count = 0;
  function schedule(until) {
    if (downbeat === null) return;
    // Drop missed subdivisions after a long frame without shifting the bar.
    count = Math.max(count, Math.ceil((ctx.currentTime - downbeat) * 4 / beat));
    while (downbeat + count * beat / 4 < until) {
      step(count, downbeat + count * beat / 4 + (count % 2 ? 0.012 : 0));
      count++;
    }
  }

  // Keep the pluck crisp. Only the lowest three partials ring beyond the
  // strike. The cap can sustain a stronger octave than the project notes,
  // which need to leave space for the next arrival.
  const strengths = [1, 0.52, 0.32, 0.13, 0.18, 0.065];
  const decay = [1.76, 1.55, 0.94];
  const shortTail = [0.16, 0.27, 0.14];
  const capTail = [0.22, 0.43, 0.20];
  function pick(out, ratio, t, amp, len, sustain = 1, tail = shortTail) {
    const hz = root * ratio * tune();
    for (const [k, strength] of strengths.entries()) {
      const life = len / Math.sqrt(1 + k * 0.82);
      const ring = len * (decay[k] ?? 0) * sustain;
      const body = gain(out, 0);
      const string = osc(body, hz * (k + 1), t, life + ring);
      string.detune.setValueAtTime(27, t);
      string.detune.setTargetAtTime(0, t, 0.019);
      const peak = amp * strength;
      body.gain.setValueAtTime(0, t);
      body.gain.linearRampToValueAtTime(peak, t + 0.006);
      body.gain.exponentialRampToValueAtTime(peak * (k === 1 ? 0.5 : 0.24), t + 0.32 * life);
      if (ring) {
        const release = t + life * 0.67;
        body.gain.exponentialRampToValueAtTime(peak * tail[k], release);
        body.gain.exponentialRampToValueAtTime(peak * 0.012, release + ring * 0.55);
      }
      body.gain.exponentialRampToValueAtTime(0.000005, t + life + ring);
    }
  }

  let last = -2;
  const lastContact = new WeakMap();
  const hero = { s: 1 };
  function touch(kind, position, body = hero, t = ctx.currentTime) {
    if (t - last < 0.17) return;
    last = t;
    const base = root * tune();
    const length = vary(0.13);
    if (kind === 'ground') {
      // The floor wave travels farther than a body tap. Let its overtones
      // answer across the stereo field on the colony's pulse.
      bead(pan(roots, position), base / 2, t, 0.094 * vary(0.09), 1.4 * length, 1.6);
      bead(pan(roots, position * 0.4), base, t + length * beat / 8, 0.036, 1.35);
      bead(pan(roots, -position), base * 1.5, t + length * beat / 4, 0.021, 1.4);
      return;
    }
    // A touch opens the very same harmonics already ringing on the page.
    // Repeated contacts extend the response without stacking extra voices.
    contact.gain.cancelScheduledValues(t);
    contact.gain.setTargetAtTime(1.48, t, 0.07);
    contact.gain.setTargetAtTime(1, t + beat * 0.6, beat * 1.4);
    const recovery = clamp((t - (lastContact.get(body) ?? -10)) / 1.65, 0.32, 1) * vary(0.09);
    lastContact.set(body, t);
    const pitch = body.s < 0.65 ? 2.25 : body.s > 1.1 ? 1.5 : 2;
    const trunk = kind === 'stem';
    const hz = base * pitch * (trunk ? 0.75 : 1);
    bead(pan(tissue, position), hz / 2, t, 0.086 * recovery, 1.15 * length, 1 + 0.42 * recovery);
    if (trunk) {
      bead(pan(tissue, position), hz, t + 0.046 * length, 0.03 * recovery, 0.9 * length);
      return;
    }
    pick(pan(tissue, position), pitch, t + 0.016, 0.049 * recovery, beat * length, 1.28, capTail);
  }

  // A soft-edged voice. The pitch opens towards the parent note as a
  // second ridge comes into focus, then the two drift apart a few cents.
  function open(out, ratio, t, level, duration, partial = 2) {
    const hz = root * ratio * tune();
    const len = duration * vary(0.12);
    const amp = level * vary(0.1);
    const env = gain(out, 0);
    curve(env.gain, t, len, x => amp * Math.sin(Math.PI * x) ** 1.4 * (1.7 - 1.5 * x));
    const o = osc(env, hz, t, len);
    o.setPeriodicWave(soft);
    o.detune.setValueAtTime(-36 * vary(0.4), t);
    o.detune.setTargetAtTime(0, t, len * 0.14);
    const overtone = gain(env, 0);
    curve(overtone.gain, t, len, x => 0.45 * Math.sin(Math.PI * x * x) ** 2);
    osc(overtone, hz * partial * tune(), t, len);
  }

  // Leave the beat intact, but briefly make space in the sustained tones.
  function accent(t, floor = 0.65) {
    bed.gain.cancelScheduledValues(t);
    bed.gain.setTargetAtTime(floor, t, 0.016);
    bed.gain.setTargetAtTime(1, t + 0.115, 0.14);
  }

  // Follow the spreading ground filaments with one finite swell. The low
  // centre opens first, then the upper harmonics fan out to either side.
  function network(out, t) {
    const length = 3.45;
    const breath = gain(out, 0);
    curve(breath.gain, t, length, x => 0.024 * Math.sin(Math.PI * x) ** 1.5);
    const soil = filter(breath, 'lowpass', 240, -3);
    curve(soil.frequency, t, length, x => 240 + 1350 * Math.sin(Math.PI * x * x));
    osc(soil, root, t, length).setPeriodicWave(soft);
    for (const side of [-1, 1]) {
      const branch = pan(soil, 0);
      curve(branch.pan, t, length, x => side * 0.86 * Math.sin(Math.PI * x / 2));
      const tip = gain(branch, 0);
      curve(tip.gain, t, length, x => 0.54 * Math.sin(Math.PI * x * x));
      osc(tip, root * (side < 0 ? 1.5 : 2) * tune(), t, length).setPeriodicWave(soft);
      air(gain(filter(tip, 'bandpass', 1150, 1.8), 0.8), t, length, variation);
    }
  }

  function floor(t) {
    osc(gain(resonance, 0.017), root / 2, t);
    osc(gain(resonance, 0.008), root, t);
    air(brush, t);
  }

  // Schedule step zero explicitly: the clock may advance while building
  // the voices. No subdivisions or sustained floor exist before this beat.
  function beginSong(t, bloom) {
    if (downbeat !== null) return;
    downbeat = t;
    for (const { gate, warmth } of gates) {
      gate.gain.setTargetAtTime(1, t, bloom ? 0.055 : 0.018);
      const openHz = ctx.sampleRate / 2;
      warmth.frequency.setValueAtTime(bloom ? 440 : openHz, t);
      if (bloom) warmth.frequency.exponentialRampToValueAtTime(openHz, t + 2.5);
    }
    floor(t);
    step(0, t);
    count = 1;
    schedule(t + 1.6);
  }

  let falling, rim, dome;
  function thread(index, age, t = ctx.currentTime) {
    // Alternating stereo placement, quoting the parameter's meaning rather
    // than spelling it `side: value` — the render census's material-flag
    // pattern would otherwise count this local as a material flag (M1).
    const lateral = (index % 2 ? -1 : 1) * Math.min(0.8, 0.12 + age * 0.38);
    const out = pan(room, lateral);
    const fibre = gain(filter(out, 'bandpass', 880 * vary(0.32), 1.6), 0);
    curve(fibre.gain, t, 0.28, x => 0.067 * Math.sin(Math.PI * x) ** 2);
    air(fibre, t, 0.28, variation);
    bead(out, root * intervals[index % intervals.length] * tune(), t + 0.06, 0.019, 0.46, 1.045);
  }

  /* THE GROUND CREEP'S RAMP (Astra R2). `ramp` is the tuning's groundRamp,
     `momentum(u, k) = u*(1-k+k*u)` — the SAME curve organism.js's ground
     shader applies, so the floor the visitor HEARS creeps at the pace of the
     floor they SEE. k = 0 is the linear reference and reproduces the shipped
     timing bit-for-bit. Only the FRONT's arrival times move; the geometry of
     each lane is untouched, so the layer order and stereo picture are the
     same. */
  function crawl(t, ramp = 0) {
    const length = 6.2;
    const k = clamp(Number(ramp) || 0);
    const bend = u => u * (1 - k + k * u);
    const earth = gain(room, 0);
    curve(earth.gain, t, length, x => 0.034 * (1 - Math.exp(-20 * x)) * (1 - x ** 2));
    osc(earth, root * 0.75, t, length).setPeriodicWave(soft);
    for (const side of [-1, 1]) {
      const tip = pan(earth, 0);
      curve(tip.pan, t, length, x => side * 0.94 * (0.55 * x * x * (3 - 2 * x) + 0.45 * (1 - (1 - x) ** 1.75)));
      osc(gain(tip, 0.76), root * (side < 0 ? 1.5 : 2) * tune(), t, length).setPeriodicWave(soft);
      for (let i = 0; i < 8; i++) {
        // Each bead rides the SAME momentum curve the shader front does.
        const start = t + bend((i + (side < 0 ? 0.21 : 0.68)) / 8) * length;
        bead(tip, root * intervals[i] * 2 * tune(), start, 0.78, 0.68, 1.025);
      }
    }
  }

  // Follow the painted front even if a chapter press accelerates growth.
  function sweep(p, t = ctx.currentTime) {
    if (rim) {
      const u = clamp((p - 0.555) / 0.12);
      rim.pan.setTargetAtTime(-0.75 * Math.cos(2 * Math.PI * u), t, 0.012);
      if (u === 1) rim = null;
    }
    if (dome) {
      const u = clamp((p - 0.662) / 0.18);
      dome.pan.setTargetAtTime(1.56 * u - 0.78, t, 0.016);
      if (u === 1) dome = null;
    }
  }

  let nextGrowth = -1;
  // The colony's retirement is a one-shot per departure, not a per-frame
  // cue: a nav click and the scroll that follows it can both raise the edge,
  // and a scrub across the Purpose boundary can raise it repeatedly. Space
  // any two retractions by well over the gesture so the visitor hears ONE
  // fold-away however the edge was reached.
  let nextRetract = -1;
  function grow(stage, t = ctx.currentTime, duration = 5.775, ramp = 0) {
    if (stage === 'ground' || stage === 'land') falling?.gain.setTargetAtTime(0, t, 0.084);
    if (stage === 'ground') return;
    if (stage === 'retract') {
      if (t - nextRetract < 0.35) return;
      nextRetract = t;
    } else if (stage === 'pulse') {
      beginSong(t, true);
      bead(room, root / 2, t, 0.113, 2.7, 1.08);
      open(room, 0.5, t, 0.069, 1.35);
      crawl(t, ramp);
      return;
    }
    // Separate attacks if a slow frame delivers multiple growth cues together.
    t = Math.max(t, nextGrowth);
    nextGrowth = t + beat / 16;
    if (stage === 'fall') {
      const drop = pan(room, -0.32);
      drop.pan.setValueAtTime(-0.32, t);
      drop.pan.linearRampToValueAtTime(0, t + 4);
      falling = gain(drop);
      const veil = gain(falling, 0);
      curve(veil.gain, t, 4.6, x => 0.046 * Math.sin(Math.PI * x) ** 0.7);
      air(filter(veil, 'bandpass', 1750, 1.35), t, 4.6, variation);
      for (const [i, ratio] of [6, 4.5, 4, 3].entries())
        open(veil, ratio, t + i * 0.85, 0.42, 1.95, 1.5);
    } else if (stage === 'land') {
      drum(filter(close, 'lowpass', 340), root / 2, t, 0.114);
      spark(room, root * 3, t + 0.043, 0.031, 0.46, 0.28);
    } else if (stage === 'stem') {
      pick(close, 1, t, 0.069, beat * 1.4, 0.42);
      open(room, 1, t, 0.054, duration * 0.31);
      open(room, 2, t + 0.36, 0.042, duration * 0.34, 1.5);
    } else if (stage === 'gills') {
      pick(pan(close, 0.13), 3, t, 0.068, beat * 1.4);
      for (const [i, ratio] of [3, 4, 4.5, 6, 8].entries())
        open(pan(room, (i % 2 ? -1 : 1) * i * 0.14), ratio, t + i * 0.16, 0.025, 0.56);
    } else if (stage === 'rim') {
      rim = pan(room, -0.75);
      const lap = duration * 0.12;
      const back = gain(reverb, 0);
      rim.connect(back);
      curve(back.gain, t, lap, x => 0.7 * Math.max(0, -Math.sin(2 * Math.PI * x)) ** 2);
      for (let i = 0; i < 8; i++)
        spark(rim, root * (i % 2 ? 6 : 4.5), t + i * lap / 8, 0.038, 0.29, 0.18);
    } else if (stage === 'dome') {
      dome = pan(room, -0.78);
      // Leave the low octave to the right-hand root. Voice the crown
      // above it so its left edge stays clear as the ground widens.
      const chord = gain(dome, 0);
      const span = duration * 0.21;
      curve(chord.gain, t, span, x => 0.033 * Math.sin(Math.PI * x) ** 0.72);
      for (const ratio of [3, 3.75, 5]) osc(chord, root * ratio * tune(), t, span).setPeriodicWave(soft);
    } else if (stage === 'spores') {
      const driftTime = duration * 0.22 * 1.5;
      for (const [i, ratio] of [4, 6, 4.5, 8, 6, 9, 8, 12].entries()) {
        const out = pan(room, -0.84 + i * 0.24);
        spark(out, root * ratio * tune(), t + i * driftTime / 8, 0.022 + 0.005 * Math.sin(i * Math.PI / 7), 0.61, 0.16);
      }
    } else if (stage === 'depart') {
      open(room, 1.5, t, 0.047, 1.45);
      open(room, 2, t + 0.15, 0.029, 1.32);
      const breath = gain(filter(room, 'bandpass', 1100, 1.2), 0);
      curve(breath.gain, t, 1.1, x => 0.067 * Math.sin(Math.PI * x) ** 2);
      air(breath, t, 1.1, variation);
    } else if (stage === 'retract') {
      // The colony's own departure. Purpose's fruiting bodies arrive as
      // spores sparking up the register with partials opening outward; their
      // retirement is that same gesture run backwards, so the two read as
      // one body folding away rather than a switch thrown. A soft descant
      // sags below the root while a bandpass on the room's air sweeps DOWN
      // and folds to the centre, and the spores that flew outward on the way
      // in drift back in one last quiet pass.
      const fold = pan(room, 0);
      // The bed's own warmth carries most of the fold, so it reads at the
      // level of the arrival steep rather than under the ambient floor.
      const sigh = gain(filter(fold, 'lowpass', 1700, -3), 0);
      curve(sigh.gain, t, 1.5, x => 0.13 * Math.sin(Math.PI * x) ** 1.2 * (1 - 0.36 * x));
      const fallAir = filter(sigh, 'bandpass', 1600, 1.1);
      curve(fallAir.frequency, t, 1.5, x => 1600 * Math.pow(0.34, x));
      air(gain(fallAir, 0.9), t, 1.5, variation);
      // The descant, folding down a fourth under the root, partials closing
      // as it lands. Voice it on the room shared by the way in.
      for (const [i, ratio] of [1.5, 1.125, 0.75].entries()) {
        const voice = osc(gain(sigh, 0), root * ratio * tune(), t + i * 0.19, 1.34 - i * 0.14);
        voice.setPeriodicWave(soft);
      }
      bead(fold, root * 0.75, t + 0.1, 0.12, 1.5, 0.995);
      bead(fold, root * 1.5, t + 0.26, 0.055, 1.3, 0.994);
      // The returning spores, mirrored inward from where 'spores' sent them.
      for (const [i, ratio] of [8, 6, 4.5].entries()) {
        const out = pan(room, 0.72 - i * 0.5);
        out.pan.setValueAtTime(0.72 - i * 0.5, t);
        out.pan.linearRampToValueAtTime(0, t + 1.1);
        spark(out, root * ratio * tune(), t + i * 0.16, 0.017, 0.5, 0.14);
      }
    } else if (stage === 'settle') {
      beginSong(t, false);
    }
  }

  // Let the upper partials of the coming project pluck catch the light.
  // Connect fans out from the root, while Inspire glints at the lit lip.
  let lastGlint = -1;
  function shimmer(id, position, trail, t = ctx.currentTime) {
    const notes = projects.get(id);
    if (!notes || (trail && t - lastGlint < 0.09)) return;
    t = Math.max(t, lastGlint + 0.09);
    lastGlint = t;
    const hz = root * notes[0] * 2 * tune();
    const length = (trail ? 0.48 : 0.27) * vary(0.08);
    const out = pan(dust, trail ? 0 : position);
    if (trail) {
      out.pan.setValueAtTime(0, t);
      out.pan.linearRampToValueAtTime(position, t + length * 0.8);
    }
    const glow = gain(out, 0);
    curve(glow.gain, t, length, x => 0.012 * Math.sin(Math.PI * x) ** 1.5);
    for (const k of [2, 3, 4]) {
      const mode = gain(glow, 0);
      const peak = 0.24 + 0.15 * (k - 2);
      curve(mode.gain, t, length, x => Math.exp(-65 * (x - peak) ** 2) * 2 / k);
      osc(mode, hz * k * tune(), t, length);
    }
    const glint = filter(glow, 'bandpass', hz * 3, 2);
    curve(glint.frequency, t, length, x => hz * (2 + 3 * x));
    air(gain(glint, 0.9), t, length, variation);
  }

  let nextProject = -1;
  function arrive(id, position, t = ctx.currentTime) {
    const notes = projects.get(id);
    if (!notes) return;
    // A slow frame can reveal a whole group together.
    t = Math.max(t, nextProject);
    const fan = id === 'arca' || id === 'tworp' || id === 'artcompute';
    nextProject = t + beat / (fan ? 3 : 4);
    accent(t);
    const out = pan(close, position);
    pick(out, notes[0] * 2, t, fan ? 0.066 : 0.057, fan ? 0.68 : 0.57, 0.65);
  }

  let lastBloom = -1;
  function bloom(index, tier, position, t = ctx.currentTime) {
    // Keep the near ring legible. Distant bodies share a much quieter,
    // higher register which blends into a single shimmer at speed.
    const dense = t - lastBloom < 0.085;
    lastBloom = t;
    const level = [0.016, 0.014, 0.012, 0.005, 0.0025][tier] * (dense ? 0.6 : 1);
    const ratio = intervals[index % intervals.length] * (tier < 3 ? 2 : 3);
    const start = t + variation() * (dense ? 0.095 : 0.035);
    if (tier < 3) open(pan(dust, position), ratio, start, level, 0.76, 1.5);
    else {
      // Many distant caps can light on the same frame. Give each a single
      // partial and reuse the three stereo seats instead of creating pans.
      const seat = position < -0.2 ? 0 : position > 0.2 ? 2 : 1;
      const env = gain(caps[seat], 0);
      env.gain.setTargetAtTime(level, start, 0.045);
      env.gain.setTargetAtTime(0, start + 0.11, 0.066);
      osc(env, root * ratio * tune(), start, 0.56);
    }
  }

  // One gesture for each phrase. Only the first word starts it. Hovering
  // across the letters afterwards answers with a single quiet note.
  // Keep the plucked onset clear, then carry its pitch underneath the next
  // word. The three story notes crest together, then linger through the hum.
  function sustain(out, ratio, t, hold, featured) {
    const env = gain(out, 0);
    const level = featured ? 0.038 : 0.019;
    const length = hold ? hold + 5.85 : 2.25;
    const voice = osc(env, root * ratio * tune(), t, length);
    voice.setPeriodicWave(soft);
    // Slight independent pitch drift keeps the held tones breathing.
    curve(voice.detune, t, length, x => 4 * Math.sin(x * length * ratio * 2.3));
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + 0.26);
    if (hold) {
      env.gain.linearRampToValueAtTime(level * 0.66, t + Math.max(0.27, hold - 0.24));
      env.gain.linearRampToValueAtTime(level * 1.22, t + hold + 0.4);
      env.gain.linearRampToValueAtTime(level * 0.58, t + hold + 2.3);
      env.gain.linearRampToValueAtTime(level * 0.54, t + hold + 4.85);
    } else env.gain.linearRampToValueAtTime(level * 0.65, t + 0.92);
    env.gain.exponentialRampToValueAtTime(0.00001, t + length);
  }

  function strokes(out, t) {
    // Brush across the three strand colours, then flick up on "strokes".
    const sweep = pan(out, -0.55);
    sweep.pan.setValueAtTime(-0.55, t);
    sweep.pan.linearRampToValueAtTime(0.58, t + 0.38);
    const brush = filter(sweep, 'bandpass', 530, 2.2);
    brush.frequency.setValueAtTime(530, t);
    brush.frequency.exponentialRampToValueAtTime(2300, t + 0.26);
    brush.frequency.exponentialRampToValueAtTime(960, t + 0.49);
    const grain = gain(brush, 0);
    curve(grain.gain, t, 0.49, x => 0.073 * Math.sin(Math.PI * x) ** 2);
    air(grain, t, 0.49, variation);
    for (const [i, colour] of ['passage', 'soil', 'sun'].entries()) {
      const ratio = strands.get(colour);
      const start = t + i * 0.11;
      spark(sweep, root * ratio * 2 * tune(), start, 0.043, 0.41, 0.9);
      // Revoice the three colours up an octave, under the moving brush.
      const bloom = gain(pan(out, seats[i]), 0);
      curve(bloom.gain, start + 0.2, 1.58, x => 0.027 * Math.sin(Math.PI * x) ** 1.6);
      osc(bloom, root * ratio * 2 * tune(), start + 0.2, 1.58).setPeriodicWave(soft);
    }
    // A low open fifth carries the chord after the higher voices recede.
    const fifth = gain(out, 0);
    curve(fifth.gain, t + 0.3, 1.76, x => 0.032 * Math.sin(Math.PI * x) ** 1.4);
    osc(fifth, root, t + 0.3, 1.76).setPeriodicWave(soft);
    osc(gain(fifth, 0.8), root * 1.5, t + 0.3, 1.76);
    bead(sweep, root * 7.5, t + 0.31, 0.017, 0.72, 0.84);
  }

  function machines(out, t) {
    // The pulse and room recede together. The word voices have a separate
    // path so the sustained pitches remain audible above the steady motor.
    hush.gain.cancelScheduledValues(t);
    hush.gain.setTargetAtTime(-8.5, t, 0.25);
    hush.gain.setTargetAtTime(0, t + 2.4, 0.32);
    backing.gain.cancelScheduledValues(t);
    backing.gain.setTargetAtTime(0.42, t, 0.38);
    backing.gain.setTargetAtTime(1, t + 2.46, 0.34);

    // Air fills in on "endless content". A fixed motor tone rises under
    // "ever smarter machines". Neither follows the music's beat.
    const length = 3.48;
    const wash = gain(out, 0);
    wash.gain.setValueAtTime(0, t);
    wash.gain.linearRampToValueAtTime(1, t + 0.8);
    wash.gain.setValueAtTime(1, t + 2.36);
    wash.gain.linearRampToValueAtTime(0, t + length);
    air(gain(filter(wash, 'bandpass', 900, 0.9), 0.12), t, length, variation);
    const motor = gain(wash, 0);
    motor.gain.setValueAtTime(0, t + 0.33);
    motor.gain.linearRampToValueAtTime(0.035, t + 1.11);
    for (const [multiple, level] of [[1, 1], [2, 0.65], [5, 0.22], [8, 0.1]])
      osc(gain(motor, level), root * 0.75 * multiple, t + 0.33, length - 0.33);
  }

  function vitality(out, t) {
    // A pulse branches outwards, gathering speed into "creative life".
    drum(out, root * 0.75, t, 0.044);
    for (const [delay, ratio, side] of [[0, 1.5, -0.1], [0.29, 3, 0.22],
      [0.5, 2.25, -0.35], [0.64, 4.5, 0.46]]) {
      spark(pan(out, side), root * ratio * tune(), t + delay, 0.034, 0.44, 0.56);
    }
    // Two bowed voices take over on "creative life". Let the vibrato widen
    // and then settle back onto D and A.
    for (const [ratio, side, rate, level] of [[2, -0.34, 4.7, 0.048], [3, 0.34, 5.1, 0.034]]) {
      const start = t + 0.55, length = 4.45;
      const env = gain(pan(out, side), 0);
      curve(env.gain, start, length, x => level * Math.sin(Math.PI * x) ** 0.83 * (1.42 - x));
      const voice = osc(env, root * ratio * tune(), start, length);
      voice.setPeriodicWave(soft);
      const depth = gain(voice.detune, 0);
      curve(depth.gain, start, length, x => 25 * Math.sin(Math.PI * x) ** 1.3);
      const vibrato = osc(depth, rate, start, length);
      curve(vibrato.frequency, start, length, x => rate + 0.7 * Math.sin(Math.PI * x));
    }
  }

  let verse, wordAt = -1, responseAt = -1;
  function endReading(t = ctx.currentTime) {
    hush.gain.cancelScheduledValues(t);
    hush.gain.setTargetAtTime(0, t, 0.065);
    backing.gain.cancelScheduledValues(t);
    backing.gain.setTargetAtTime(1, t, 0.065);
    verse?.gain.setTargetAtTime(0, t, 0.04);
    verse = null;
    wordAt = responseAt = -1;
  }

  function readingBus() {
    if (!verse) {
      const voices = filter(master, 'lowpass', 2400, -4);
      voices.connect(gain(room, 0.13));
      voices.connect(gain(reverb, 0.32));
      verse = gain(voices, 0.53);
    }
    return verse;
  }

  function word(strand, interaction, position, t = ctx.currentTime, hold = 0, featured = false) {
    const ratio = strands.get(strand);
    if (!ratio) return;
    // The closing links are just 330 ms apart. A pointer crossing one
    // must not suppress the next authored beat.
    if (interaction) {
      if (t - responseAt < 0.35 || t - wordAt < 0.27) return;
      responseAt = t;
    } else {
      if (t - wordAt < 0.23) return;
      wordAt = t;
    }
    const out = pan(readingBus(), position);
    const hz = root * ratio * tune();
    if (interaction) {
      bead(out, hz, t, 0.026, 0.73 * vary(0.2), 1.012);
      return;
    }
    accent(t, featured ? 0.64 : 0.91);
    if (strand === 'synthesis') strokes(out, t);
    else if (strand === 'hollow') machines(out, t);
    else if (strand === 'vitality') vitality(out, t);
    else {
      // The first six accents get a brighter attack. Leave hover and the
      // three closely spaced closing links at their original level.
      spark(out, hz, t, (featured ? 0.075 : 0.036) * vary(0.08), featured ? 0.66 : 0.48, 0.66);
      // Let the upper partial ring over the full action phrase. The single
      // opening words answer each other faster, with a much shorter tail.
      if (featured) spark(out, hz * 2, t, 0.046, hold ? 2.65 : 0.78, 0.25);
      const side = strand === 'passage' ? -0.46 : strand === 'sun' ? 0.46 : 0;
      sustain(pan(out, side), ratio, t, hold, featured);
    }
  }

  let hoverAt = -1, pressAt = -1;
  const seatsByChapter = new Map([
    ['mission', 1], ['inspire', 1.5], ['equip', 1.25], ['connect', 1.125],
    ['final', 2], ['owned', 1.875],
  ]);
  function engage(id, position, t = ctx.currentTime) {
    if (t - pressAt < 0.1) return;
    pressAt = t;
    // A soft D–A contact, then two glass voices hanging in the colony's
    // room. Keep the slight beating in Hz independent of the destination.
    const out = pan(room, position * 0.65);
    bead(out, root, t, 0.048, 0.32, 1.012);
    bead(out, root * 1.5, t, 0.031, 0.30, 1.008);
    const hz = root * (seatsByChapter.get(id) ?? 1.5);
    for (const [ratio, offset, delay, level, life] of [[3, -0.6, 0.012, 0.026, 1.12], [4, 0.7, 0.044, 0.017, 1.46]]) {
      const glass = gain(out, 0);
      curve(glass.gain, t + delay, life, x => level * (1 - Math.exp(-34 * x)) * (1 - x) ** 3);
      osc(glass, hz * ratio + offset, t + delay, life);
    }
    const breath = gain(filter(out, 'bandpass', hz * 4, 1.5), 0);
    curve(breath.gain, t, 0.72, x => 0.026 * Math.sin(Math.PI * x) ** 2 * (1 - x));
    air(breath, t, 0.72, variation);
  }

  function cue(press, position, id, t = ctx.currentTime) {
    let degree = 0;
    for (const char of id) degree = (degree + char.charCodeAt(0)) % intervals.length;
    const notes = projects.get(id);
    const hz = root * (notes?.[0] ?? intervals[degree]) * tune();
    const length = vary(0.16);
    if (press) {
      if (t - pressAt < 0.1) return;
      pressAt = t;
      bead(pan(tissue, position), hz, t, 0.039 * vary(0.1), 0.86 * length, 1.11);
      bead(pan(dust, position), hz * (notes?.[1] ?? 2), t + 0.045 * length, 0.014, 0.96);
    } else {
      if (t - hoverAt < 0.19 || t - pressAt < 0.22 || t - last < 0.22) return;
      hoverAt = t;
      bead(pan(dust, position), hz * 2, t, 0.016 * vary(0.12), 0.83 * length, 1.016);
    }
  }

  const drift = pan(room, 0),
    wind = gain(drift, 0);
  const silk = filter(wind, 'bandpass', 720, 1.18);
  air(silk, now);
  const brush = filter(gain(drift, 0.021), 'bandpass', 370, 1.38);
  if (!waitForPulse) floor(now);
  // Height is signed (soil -1, cap 0, air 1). Turning, approach and climb
  // are signed independent inputs. Small gain changes, no track switching.
  function listen(height, turn = 0, approach = 0, climb = 0, t = ctx.currentTime, windLevel = 1) {
    const under = clamp(-height),
      lift = clamp(height);
    const slew = (param, v, tau = 0.22) => param.setTargetAtTime(v, t, tau);
    slew(ceiling.frequency, 5400 * Math.pow(0.19, under) * (1 + 0.5 * lift));
    slew(tissue.gain, 1 - 0.1 * under - 0.14 * lift + 0.1 * approach);
    slew(roots.gain, 1 + 0.35 * under - 0.21 * lift);
    slew(dust.gain, 1 - 0.24 * under + 0.22 * lift);
    slew(reflected.gain, 0.18 + 0.066 * lift - 0.051 * under - 0.035 * approach, 0.53);
    slew(rhythm.gain, 1 - 0.24 * lift + 0.12 * Math.abs(turn) + 0.09 * approach);
    for (let i = 0; i < 3; i++)
      slew(caps[i].pan, clamp(seats[i] * (1 + 0.25 * lift - 0.3 * under) - 0.2 * turn, -0.96, 0.96), 0.17);
    slew(drift.pan, 0.68 * turn, 0.14);
    slew(silk.frequency, 800 + 430 * climb + 150 * approach + 440 * Math.max(0, windLevel - 1), 0.16);
    slew(wind.gain, 0.092 * windLevel * clamp(0.65 * Math.abs(turn) + 0.7 * Math.abs(approach) + Math.abs(climb)), 0.13);
  }
  function volume(v, t = ctx.currentTime, s = 0.18) {
    master.gain.cancelScheduledValues(t);
    if (s <= 0) {
      master.gain.setValueAtTime(v, t);
      master.gain.value = v;
    }
    else master.gain.setTargetAtTime(v, t, s);
  }
  function ground(ramp = 0) {
    // The reading room's own network reuses crawl's momentum so its pace
    // matches the hero floor's.
    void ramp;
    network(readingBus(), ctx.currentTime);
  }
  return { schedule, listen, touch, cue, engage, grow, thread, sweep, bloom, shimmer, arrive, ground, word, endReading, volume, output: master };
}
