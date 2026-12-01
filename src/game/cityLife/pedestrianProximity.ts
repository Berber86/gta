export interface ActivePedestrianSlot {
  x: number;
  z: number;
  radius: number;
}

const MAX_ACTIVE_SLOTS = 64;
const slots: ActivePedestrianSlot[] = Array.from({ length: MAX_ACTIVE_SLOTS }, () => ({
  x: 0,
  z: 0,
  radius: 0.30,
}));
let activeCount = 0;
let hornAlertUntilMs = 0;

export function clearActivePedestrians(): void {
  activeCount = 0;
}

export function recordActivePedestrian(x: number, z: number, radius = 0.30): void {
  if (activeCount >= MAX_ACTIVE_SLOTS) return;
  const s = slots[activeCount++];
  s.x = x;
  s.z = z;
  s.radius = radius;
}

/**
 * Gently separates an on-foot walker from nearby sidewalk pedestrians so the
 * hero navigates around people instead of passing straight through them.
 */
export function resolveCrowdSeparation(
  x: number,
  z: number,
  playerRadius: number,
): { x: number; z: number } {
  let outX = x;
  let outZ = z;
  for (let i = 0; i < activeCount; i++) {
    const p = slots[i];
    const minDist = playerRadius + p.radius;
    const dx = outX - p.x;
    const dz = outZ - p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 >= minDist * minDist) continue;
    if (d2 > 1e-6) {
      const d = Math.sqrt(d2);
      const push = (minDist - d) * 0.85;
      outX += (dx / d) * push;
      outZ += (dz / d) * push;
    } else {
      outX += minDist * 0.5;
    }
  }
  return { x: outX, z: outZ };
}

export function triggerCarHornAlert(durationMs = 1100): void {
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  hornAlertUntilMs = Math.max(hornAlertUntilMs, now + durationMs);
}

export function isCarHornAlertActive(): boolean {
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  return now < hornAlertUntilMs;
}
