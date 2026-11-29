/** The avenues share a signal phase; the cross street receives the opposite phase. */
export type SignalPhase = "green" | "yellow" | "red";

export const SIGNAL_PERIOD = 48;
export const GREEN_SECONDS = 25;
export const YELLOW_SECONDS = 4;
export const SIGNAL_OFFSET = 7;

/** Offset neighbouring intersections, creating a slow-moving green wave. */
export function signalPhase(time: number, intersectionIndex: number): SignalPhase {
  if (!Number.isFinite(time) || !Number.isFinite(intersectionIndex)) return "red";
  const offset = Math.trunc(intersectionIndex) * SIGNAL_OFFSET;
  const phase = ((time + offset) % SIGNAL_PERIOD + SIGNAL_PERIOD) % SIGNAL_PERIOD;
  if (phase < GREEN_SECONDS) return "green";
  if (phase < GREEN_SECONDS + YELLOW_SECONDS) return "yellow";
  return "red";
}

/**
 * Decide whether to stop before a junction. A vehicle already inside the junction
 * continues through. On yellow, only vehicles with enough room stop safely.
 */
export function shouldStopForSignal(
  phase: SignalPhase,
  distanceToCentre: number,
  speed: number,
): boolean {
  if (!Number.isFinite(distanceToCentre) || !Number.isFinite(speed)) return false;
  if (phase === "green" || distanceToCentre <= 10.5 || distanceToCentre > 42) return false;
  if (phase === "red") return true;
  const stoppingDistance = speed * speed / (2 * 8) + 11;
  return distanceToCentre > stoppingDistance;
}

/** Maximum speed that permits a smooth stop before the crossing. */
export function speedForSignal(distanceToCentre: number): number {
  if (!Number.isFinite(distanceToCentre)) return 0;
  const remaining = Math.max(0, distanceToCentre - 11.5);
  return Math.sqrt(2 * 7 * remaining);
}

export const signalClock = { time: 0 };

export interface TrafficStep {
  z: number;
  speed: number;
}

/**
 * Advance a single avenue vehicle, respecting the stop line at any frame rate.
 * The pure step can be tested separately from rendering and camera state.
 */
export function advanceTraffic(
  time: number,
  z: number,
  direction: -1 | 1,
  speed: number,
  desiredSpeed: number,
  dt: number,
  intersections: readonly number[],
): TrafficStep {
  if (![time, z, speed, desiredSpeed, dt].every(Number.isFinite) || dt <= 0) {
    return { z, speed };
  }
  let targetSpeed = Math.max(0, desiredSpeed);
  let stopDistance = Infinity;
  intersections.forEach((intersection, index) => {
    const ahead = (intersection - z) * direction;
    const phase = signalPhase(time, index);
    if (shouldStopForSignal(phase, ahead, speed)) {
      targetSpeed = Math.min(targetSpeed, speedForSignal(ahead));
      stopDistance = Math.min(stopDistance, Math.max(0, ahead - 11.5));
    }
  });
  const response = targetSpeed < speed ? 3 : 0.5;
  let nextSpeed = targetSpeed + (speed - targetSpeed) * Math.exp(-response * dt);
  const movement = Math.min(nextSpeed * dt, stopDistance);
  if (stopDistance < Infinity && movement >= stopDistance) nextSpeed = 0;
  return { z: z + direction * movement, speed: nextSpeed };
}

/** Cross traffic is red during the avenue green and yellow phases. */
export function crossStreetPhase(time: number, intersectionIndex: number): SignalPhase {
  if (!Number.isFinite(time) || !Number.isFinite(intersectionIndex)) return "red";
  const offset = Math.trunc(intersectionIndex) * SIGNAL_OFFSET;
  const phase = ((time + offset) % SIGNAL_PERIOD + SIGNAL_PERIOD) % SIGNAL_PERIOD;
  if (phase < GREEN_SECONDS + YELLOW_SECONDS) return "red";
  if (phase < SIGNAL_PERIOD - YELLOW_SECONDS) return "green";
  return "yellow";
}

/** Cross-street vehicles pass three avenues controlled by the same local phase. */
export function advanceCrossTraffic(
  time: number,
  position: number,
  direction: -1 | 1,
  speed: number,
  desiredSpeed: number,
  dt: number,
  avenues: readonly number[],
  intersectionIndex: number,
): TrafficStep {
  if (![time, position, speed, desiredSpeed, dt, intersectionIndex].every(Number.isFinite) || dt <= 0) {
    return { z: position, speed };
  }
  let target = Math.max(0, desiredSpeed);
  let stopDistance = Infinity;
  const phase = crossStreetPhase(time, intersectionIndex);
  for (const avenue of avenues) {
    const ahead = (avenue - position) * direction;
    if (shouldStopForSignal(phase, ahead, speed)) {
      target = Math.min(target, speedForSignal(ahead));
      stopDistance = Math.min(stopDistance, Math.max(0, ahead - 11.5));
    }
  }
  const response = target < speed ? 3 : 0.5;
  let nextSpeed = target + (speed - target) * Math.exp(-response * dt);
  const movement = Math.min(nextSpeed * dt, stopDistance);
  if (movement >= stopDistance) nextSpeed = 0;
  return { z: position + direction * movement, speed: nextSpeed };
}
