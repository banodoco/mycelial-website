export const DRAW_GLSL = `
      uniform float uProg;
      uniform vec2 uWin;
      uniform float uClampY;
      attribute float aDraw;
      varying float vDraw;
      float drawAt(vec3 p) {
        float dp = clamp((uProg - uWin.x) / (uWin.y - uWin.x), 0.0, 1.0);
        float head = smoothstep(0.0, 0.012, dp - aDraw);
        float tip = (1.0 - smoothstep(0.0, 0.03, abs(dp - aDraw))) * smoothstep(0.0, 0.01, dp) * (1.0 - step(0.999, dp));
        // The lid follows the core. A skipped intro parks without drawing.
        vec4 wp = modelMatrix * vec4(p, 1.0);
        float lid = 1.0 - smoothstep(uClampY - 0.2, uClampY, wp.y) * (1.0 - step(1.0, uProg));
        return (head + tip * 1.7) * lid;
      }
`;

// Only the main mushroom's drifting shed uses this draw function. The
// opening current and the spores that land before growth have their own clock.
export const SPORE_WAVE_GLSL = `
      uniform float uProg;
      uniform vec2 uWin;
      uniform mat4 uCapInverse;
      uniform vec3 uCapShape; // radius, rim height, dome height
      uniform float uQuiet;   // 0: the landing's wave, 1: one soft fade
      attribute float aSporeFade;
      varying float vDraw;
      float drawAt(vec3 p) {
        if (uProg <= uWin.x) return 0.0;
        if (uProg >= uWin.y) return 1.0;
        float progress = (uProg - uWin.x) / (uWin.y - uWin.x);

        // Distance from the cap's broad surface, including the underside.
        // Approximate the dome and gill plane in the moving cap frame.
        vec3 local = (uCapInverse * (modelMatrix * vec4(p, 1.0))).xyz;
        float r = length(local.xz);
        float h = local.y - uCapShape.y;
        float u = min(1.0, r / uCapShape.x);
        float dome = uCapShape.z * (1.0 - u * u);
        float gap = length(vec2(max(0.0, r - uCapShape.x), h - clamp(h, 0.0, dome)));

        // Align spore ignition with the dome's left-to-right fly-across arriving
        // at the right rim, then carry that momentum out along the breeze plume.
        float sRight = dot(local.xz, vec2(0.9781, 0.2083));
        float sweep = clamp((sRight + 0.4) / 6.4, 0.0, 1.0);
        float front = pow(min(gap / 5.0, 1.0), 0.70);
        float across = h - 0.62 * local.x;
        float eddy = 0.55 * sin(3.1 * across + 1.4 * local.z + 0.8 * r)
                   + 0.30 * sin(4.7 * local.z - 1.9 * h + local.x)
                   + 0.15 * sin(7.3 * across - 3.2 * local.z);
        float phase = pseed / 6.2831853;
        float arrival = clamp(0.46 * sweep + 0.34 * front + 0.08 * eddy + 0.04 * phase, 0.0, 0.76);
        // A warm leading edge, then a slower return to normal intensity.
        // Even the last cluster settles inside the original growth window.
        float age = progress - arrival;
        float rise = mix(0.06, 0.115, phase);
        float light = smoothstep(0.0, rise, age);
        float crest = 1.0 - smoothstep(rise, 0.22, age);
        // A visitor leaving early meets Inspire's own spore sequence next.
        // Then the whole shed fades in softly, with no bright leading edge.
        light = max(light, uQuiet * smoothstep(0.0, 1.0, progress));
        return light * (1.0 + (0.8 + 0.25 * eddy) * crest * (1.0 - uQuiet));
      }
`;

export const PULSE_GLSL = `
      uniform vec3 uPulseC;
      uniform float uPulseT;
      uniform vec3 uPulseP; // x: wave speed, y: range falloff, z: amplitude
      uniform vec3 uWelcomeC0, uWelcomeC1;
      uniform vec3 uWelcomeP0, uWelcomeP1;
      uniform vec2 uWelcomeT;
      float welcomeAt(vec3 wp, vec3 center, vec3 profile, float age) {
        if (age < 0.0 || age > 4.0) return 0.0;
        float d = distance(wp, center);
        float w = profile.x * (0.15 + 0.21 * age);
        float rb = (d - profile.x * age) / w;
        return profile.z * exp(-rb * rb) * exp(-1.15 * age)
          * exp(-d * profile.y) * smoothstep(0.0, 0.22, age);
      }
      float pulseAt(vec3 wp) {
        float d = distance(wp, uPulseC);
        float w = uPulseP.x * (0.15 + 0.21 * uPulseT);
        // rb*rb, never pow(rb, 2.0): the base goes negative on every vertex
        // once the ring has passed (and permanently at the parked rest), and
        // pow() with a negative base is undefined GLSL — Metal folds it to
        // rb*rb so the Mac never sees it, but D3D11/Mali may return NaN,
        // which the TAA sanitise would then flush to black every frame.
        float rb = (d - uPulseP.x * uPulseT) / w;
        float ring = exp(-(rb * rb));
        float tap = uPulseP.z * ring * exp(-1.15 * uPulseT) * exp(-d * uPulseP.y);
        float welcome = max(welcomeAt(wp, uWelcomeC0, uWelcomeP0, uWelcomeT.x),
                            welcomeAt(wp, uWelcomeC1, uWelcomeP1, uWelcomeT.y));
        return 1.0 + max(tap, welcome);
      }
`;

// Only the opening specimen receives this deformation. uShoot holds the
// growing height, basal spread, visibility, and blend into the final cap joint.
export const SHOOT_GLSL = `
  uniform vec4 uShoot;
  attribute vec4 aStemAxis; // local centre (xz), shoulder height and radial scale

  vec3 shootPoint(vec3 p, out mat2 section, out float light) {
    section = mat2(aStemAxis.w);
    light = 1.0;
    float young = 1.0 - uShoot.w;
    if (young <= 0.0) {
      p.xz = aStemAxis.xy + (p.xz - aStemAxis.xy) * aStemAxis.w;
      p.y = aStemAxis.z;
      return p;
    }

    vec2 radial = p.xz - aStemAxis.xy;
    vec2 dir = normalize(radial);
    float phase = dir.x * dir.y * 2.0;
    float lobe = phase * dir.x + (dir.x*dir.x - dir.y*dir.y) * dir.y;
    // The leading bundles reach the turn a little before their neighbours.
    float height = uShoot.x;
    float lag = 0.037 * (0.55 * lobe + 0.45 * dir.x) * smoothstep(0.0, 0.38, height);
    float age = height - p.y + lag;
    // Fold the last part of the tube over a rounded growing point. The
    // tangent is vertical at the shoulder and horizontal at the apex.
    float roll = min(0.27, max(0.045, height * 0.73));
    float t = clamp(0.5 + 0.5 * age / roll, 0.0, 1.0);
    float y = age >= roll ? p.y : height + lag - roll*t*t;
    float crown = t * (2.0 - t);
    float maturity = smoothstep(0.0, 1.05, age);
    float girth = mix(0.63, 1.0, maturity) * uShoot.y;
    float soft = 1.0 - maturity;
    // New fibres wind around the tip as they rise. The foot stays still
    // once the tissue above it matures.
    float turn = soft * (0.85 + 0.16 * lobe) * smoothstep(0.0, 0.54, y);
    float radius = girth * crown * (1.0 + soft * (0.10*lobe + 0.046*phase));
    float c = cos(turn), s = sin(turn);
    section = mat2(aStemAxis.w) * uShoot.w + mat2(c,s,-s,c) * (radius * young);
    vec2 bend = vec2(0.115 * sin(2.12*y + 0.54), 0.071 * cos(2.5*y));
    vec2 centre = aStemAxis.xy * mix(uShoot.y, 1.0, uShoot.w)
      + bend * smoothstep(0.0, 0.48, y) * soft * young;
    // Fade as the strands converge. Avoid a hot dot where all 48 meet.
    float sproutLight = uShoot.z * smoothstep(0.025, 0.40, t) * (1.0 + 0.68 * soft * (1.0 - t));
    light = mix(sproutLight, 1.0, uShoot.w);
    vec2 xz = centre + section * radial;
    return vec3(xz.x, mix(y, aStemAxis.z, uShoot.w), xz.y);
  }
`;
