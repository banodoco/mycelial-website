// Shift only the navigation light clock. Scroll, placement and the camera's
// above-ground readiness test stay independent of the conducted schedule.
export const CONNECT_ENTRY_DURATION_S = 3.4;
export const CONNECT_LIGHT_LEAD_S = 1.55;
const smoother = (u) => u * u * u * (u * (u * 6 - 15) + 10);

export function connectEntryLightProgress(f) {
  // The first placement tick must stay dark; the shift is spent only once
  // the real, camera-ready entry clock begins moving.
  if (f <= 0) return 0;
  if (f >= 1) return 1;
  // frame-application hands us smootherstep(elapsed/duration). Undo it to
  // shift actual seconds, then return to the same eased progress domain.
  let lo = 0, hi = 1;
  for (let i = 0; i < 24; i++) {
    const m = (lo + hi) / 2;
    if (smoother(m) < f) lo = m; else hi = m;
  }
  return smoother(Math.min(1, (lo + hi) / 2 + CONNECT_LIGHT_LEAD_S / CONNECT_ENTRY_DURATION_S));
}
