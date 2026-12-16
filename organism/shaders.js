export const DRAW_GLSL = `
      uniform float uProg;
      uniform vec2 uWin;
      uniform float uClampY;
      attribute float aDraw;
      varying float vDraw;
      float drawAt(vec3 p) {
        float dp = clamp((uProg - uWin.x) / (uWin.y - uWin.x), 0.0, 1.0);
        float head = smoothstep(0.0, 0.012, dp - aDraw);
        float tip = smoothstep(0.03, 0.0, abs(dp - aDraw)) * smoothstep(0.0, 0.01, dp) * (1.0 - step(0.999, dp));
        // intro-only lid: strokes stop below uClampY while drawing (the artist
        // doesn't ink what the cap will bury); parked (uProg=2) it lifts, and
        // by then the shells occlude the joint, so nothing visibly changes
        vec4 wp = modelMatrix * vec4(p, 1.0);
        float lid = 1.0 - smoothstep(uClampY - 0.2, uClampY, wp.y) * (1.0 - smoothstep(1.05, 1.6, uProg));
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

        // Soft pockets of light stretch along the breeze. Neighbours lead
        // or lag together, with a much smaller phase offset per spore.
        float across = h - 0.62 * local.x;
        float eddy = 0.55 * sin(3.1 * across + 1.4 * local.z + 0.8 * r)
                   + 0.30 * sin(4.7 * local.z - 1.9 * h + local.x)
                   + 0.15 * sin(7.3 * across - 3.2 * local.z);
        float front = pow(min(gap / 5.0, 1.0), 0.68);
        float phase = pseed / 6.2831853;
        float arrival = clamp(0.74 * front + 0.105 * eddy + 0.045 * phase, 0.0, 0.78);

        // A warm leading edge, then a slower return to normal intensity.
        // Even the last cluster settles inside the original growth window.
        float age = progress - arrival;
        float rise = mix(0.06, 0.115, phase);
        float light = smoothstep(0.0, rise, age);
        float crest = 1.0 - smoothstep(rise, 0.22, age);
        return light * (1.0 + (0.8 + 0.25 * eddy) * crest);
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
