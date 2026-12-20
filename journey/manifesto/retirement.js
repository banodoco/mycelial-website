// A broad spatial wave gives neighboring mushrooms related exit windows.
// Each owner's skin, light, spores and ground links use the same presence.
// The ascent and ordinary Purpose presentation retain their authored gates.
export const COLONY_RETIREMENT_GLSL = `
  uniform float uColonyRetiring, uColonyRetirementStart;
  float colonyPresence(float amount, vec2 foot) {
    float rank = 0.5 + 0.5 * sin(foot.x * 0.071 + foot.y * 0.043);
    float low = 0.03 + 0.60 * rank;
    return mix(amount, uColonyRetirementStart * smoothstep(low, low + 0.33, amount / max(0.000001, uColonyRetirementStart)), uColonyRetiring);
  }
`;

/* The same presence read on the SEAT clock. Its own retirement uniforms, so an
   owner that arrives per seat (the colony's existing Purpose bodies, and the
   horizon plumes Final draws off those same seats) leaves on the seat's own
   retirement gate rather than the whole field's. */
export const COLONY_SEAT_RETIREMENT_GLSL = COLONY_RETIREMENT_GLSL
  .replaceAll('uColonyRetiring', 'uColonySeatRetiring')
  .replaceAll('uColonyRetirementStart', 'uColonySeatRetirementStart')
  .replaceAll('colonyPresence', 'colonySeatPresence');

/* THE PER-SEAT SPIRAL ARRIVAL — ONE HOME. Every owner built on a seat's foot
   reads the same window: the colony bodies (manifesto/colony.js) and the
   horizon spore plumes (chapters/final/sky.js). A plume therefore can never
   stand over a mushroom that has not arrived, nor outlive one that has gone —
   the invariant sky.js's far-plume block states. Indented as colony.js's
   header indents it, so tools/test-manifesto-motion.mjs reads the real body. */
export const COLONY_SEAT_ARRIVAL_GLSL = `
    float colonySeatArrival(float amount, vec2 foot) {
      float r = length(foot);
      float rNorm = clamp((r - 9.0) / 27.0, 0.0, 1.0);
      float spiral = 0.5 + 0.5 * sin(atan(foot.y, foot.x + 1e-6) * 1.5 - r * 0.14 + 0.9);
      float jitter = fract(sin(dot(foot, vec2(12.9898, 78.233))) * 43758.5453);
      float delay = clamp(0.48 * rNorm + 0.22 * spiral + 0.16 * jitter - 0.08, 0.0, 0.74);
      float span = min(1.0 - delay, 0.22 + 0.06 * jitter);
      return smoothstep(delay, delay + max(0.08, span), amount);
    }
`;
