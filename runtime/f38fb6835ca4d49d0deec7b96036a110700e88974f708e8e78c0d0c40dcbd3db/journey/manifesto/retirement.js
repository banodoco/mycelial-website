export const COLONY_RETIREMENT_GLSL=`
  uniform float uColonyRetiring, uColonyRetirementStart;
  float colonyPresence(float amount, vec2 foot) {
    float rank = 0.5 + 0.5 * sin(foot.x * 0.071 + foot.y * 0.043);
    float low = 0.03 + 0.60 * rank;
    return mix(amount, uColonyRetirementStart * smoothstep(low, low + 0.33, amount / max(0.000001, uColonyRetirementStart)), uColonyRetiring);
  }
`;export const COLONY_SEAT_RETIREMENT_GLSL=COLONY_RETIREMENT_GLSL.replaceAll("uColonyRetiring","uColonySeatRetiring").replaceAll("uColonyRetirementStart","uColonySeatRetirementStart").replaceAll("colonyPresence","colonySeatPresence");export const COLONY_SEAT_ARRIVAL_GLSL=`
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
