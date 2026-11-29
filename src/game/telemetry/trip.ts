import type { Point } from "../navigation/types";

export interface TripStats {
  distanceMetres: number;
  seconds: number;
  topSpeedKmh: number;
  impacts: number;
}

export function emptyTrip(): TripStats {
  return { distanceMetres: 0, seconds: 0, topSpeedKmh: 0, impacts: 0 };
}

/** Session-only measurements; no timers or rewards are imposed on free roam. */
export class TripRecorder {
  private stats: TripStats = emptyTrip();
  private previous: Point | null = null;

  reset(position?: Point): void {
    this.stats = emptyTrip();
    this.previous = position ? { ...position } : null;
  }

  update(position: Point, speedKmh: number, dt: number): void {
    if (![position.x, position.z, speedKmh, dt].every(Number.isFinite)) return;
    if (dt <= 0) return;
    if (this.previous) {
      const delta = Math.hypot(position.x - this.previous.x, position.z - this.previous.z);
      // Ignore teleportation or a reset; measured driving cannot cover this in one frame.
      if (delta <= Math.max(5, dt * 75)) this.stats.distanceMetres += delta;
    }
    this.previous = { ...position };
    this.stats.seconds += Math.min(dt, 0.1);
    this.stats.topSpeedKmh = Math.max(this.stats.topSpeedKmh, Math.max(0, speedKmh));
  }

  impact(): void {
    this.stats.impacts += 1;
  }

  snapshot(): TripStats {
    return { ...this.stats };
  }
}

export function formatTripTime(seconds: number): string {
  if (!Number.isFinite(seconds)) return "00:00";
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const remainder = total % 60;
  const two = (value: number) => String(value).padStart(2, "0");
  return hours ? `${hours}:${two(minutes)}:${two(remainder)}` : `${two(minutes)}:${two(remainder)}`;
}
