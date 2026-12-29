import { trapEase } from '../../lib/ease.js';

// Navigation starts this clock on the final approach and lets the slower
// ADOS front finish after landing. The climb out of Equip gets an extra
// quarter second on top, subject to the same altitude and gaze checks.
export const CONNECT_ENTRY_DURATION_S = 3.4;
export const CONNECT_ENTRY_LEAD_S = 1.35;
export const CONNECT_EQUIP_ENTRY_LEAD_S = CONNECT_ENTRY_LEAD_S + 0.25;
export const CONNECT_OWNED_ENTRY_LEAD_S = CONNECT_ENTRY_LEAD_S + 0.33;
export const CONNECT_BEAT_S = 0.70;
// Only scrubbing has a 72% readiness threshold in hotspot-frame.js.
// Compensate for it there. Navigation uses the front at its actual position.
export const CONNECT_SCRUB_LABEL_LEAD_S = 0.25;

export function connectEntryLeadS(fromChapterId) {
  if (fromChapterId === 'equip') return CONNECT_EQUIP_ENTRY_LEAD_S;
  if (fromChapterId === 'owned') return CONNECT_OWNED_ENTRY_LEAD_S;
  return CONNECT_ENTRY_LEAD_S;
}

// Align the 10% crossing with the moving front. The 10–95% portion of
// the trapezoid stays linear and takes ~0.57 s on every route.
export function connectMarkerGain(age, onsetS) {
  const ramp = 0.04;
  const atTenPercent = ramp / 2 + 0.10 * (1 - ramp);
  return trapEase((age - onsetS) / CONNECT_BEAT_S + atTenPercent, ramp);
}
