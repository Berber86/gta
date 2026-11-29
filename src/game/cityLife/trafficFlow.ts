export type TrafficAxis = "x" | "z";

/** Minimal kinematic view, independent of the renderer and vehicle model. */
export interface RoadVehicle {
  x: number;
  z: number;
  axis: TrafficAxis;
  dir: -1 | 1;
  speed: number;
  baseSpeed: number;
}

export interface LeadVehicle {
  vehicle: RoadVehicle;
  distance: number;
}

export function longitudinalPosition(vehicle: RoadVehicle): number {
  return vehicle.axis === "x" ? vehicle.x : vehicle.z;
}

export function lateralPosition(vehicle: RoadVehicle): number {
  return vehicle.axis === "x" ? vehicle.z : vehicle.x;
}

/** Find the first vehicle on the same lane and travelling in the same direction. */
export function findLeadVehicle(vehicle: RoadVehicle, vehicles: readonly RoadVehicle[], radius = 45): LeadVehicle | null {
  if (!Number.isFinite(radius) || radius <= 0) return null;
  let result: LeadVehicle | null = null;
  for (const other of vehicles) {
    if (other === vehicle || other.axis !== vehicle.axis || other.dir !== vehicle.dir) continue;
    if (Math.abs(lateralPosition(vehicle) - lateralPosition(other)) > 0.1) continue;
    const distance = (longitudinalPosition(other) - longitudinalPosition(vehicle)) * vehicle.dir;
    if (distance <= 0 || distance > radius) continue;
    if (!result || distance < result.distance) result = { vehicle: other, distance };
  }
  return result;
}

/** Limit target speed early enough to avoid piling up at a red signal. */
export function followingSpeed(vehicle: RoadVehicle, lead: LeadVehicle | null): number {
  const desired = Math.max(0, vehicle.baseSpeed);
  if (!lead) return desired;
  const gap = lead.distance;
  if (gap <= 7) return 0;
  if (gap >= 25) return desired;
  const comfortable = Math.max(0, lead.vehicle.speed + (gap - 9) * 0.8);
  return Math.min(desired, comfortable);
}

/** Never move through a stopped lead vehicle, even for a large frame step. */
export function limitFollowingMovement(vehicle: RoadVehicle, proposed: number, speed: number, lead: LeadVehicle | null): { position: number; speed: number } {
  const current = longitudinalPosition(vehicle);
  if (![current, proposed, speed].every(Number.isFinite)) return { position: current, speed: 0 };
  if (!lead) return { position: proposed, speed };
  const movement = Math.max(0, (proposed - current) * vehicle.dir);
  const available = Math.max(0, lead.distance - 6);
  if (movement < available) return { position: proposed, speed };
  return { position: current + vehicle.dir * available, speed: 0 };
}

export interface DynamicLaneObstacle {
  x: number;
  z: number;
  speed: number;
  /** Half-width + safety margin across the lane, in metres. */
  lateralClearance: number;
}

/**
 * Let NPC drivers spot the player's parked/driven car and a pedestrian crossing
 * their lane, picking whichever hazard is closest ahead.
 */
export function findClosestHazard(
  vehicle: RoadVehicle,
  lead: LeadVehicle | null,
  obstacles: readonly DynamicLaneObstacle[],
  radius = 45,
): LeadVehicle | null {
  if (!Number.isFinite(radius) || radius <= 0) return lead;
  let best = lead;
  const vehLong = longitudinalPosition(vehicle);
  const vehLat = lateralPosition(vehicle);
  for (const obs of obstacles) {
    if (![obs.x, obs.z, obs.speed, obs.lateralClearance].every(Number.isFinite)) continue;
    const obsLong = vehicle.axis === "x" ? obs.x : obs.z;
    const obsLat = vehicle.axis === "x" ? obs.z : obs.x;
    if (Math.abs(obsLat - vehLat) > obs.lateralClearance) continue;
    const distance = (obsLong - vehLong) * vehicle.dir;
    if (distance <= 0 || distance > radius) continue;
    if (!best || distance < best.distance) {
      best = {
        vehicle: {
          x: obs.x,
          z: obs.z,
          axis: vehicle.axis,
          dir: vehicle.dir,
          speed: Math.max(0, obs.speed),
          baseSpeed: 0,
        },
        distance,
      };
    }
  }
  return best;
}

/** Avoid teleporting a recycled car on top of another vehicle or the player. */
export function isSpawnClear(
  vehicle: RoadVehicle,
  spawn: number,
  vehicles: readonly RoadVehicle[],
  player: { x: number; z: number },
  clearance = 10,
  extraProtected: readonly { x: number; z: number }[] = [],
): boolean {
  if (![spawn, player.x, player.z, clearance].every(Number.isFinite) || clearance <= 0) return false;
  const lateral = lateralPosition(vehicle);
  for (const other of vehicles) {
    if (other === vehicle || other.axis !== vehicle.axis) continue;
    if (Math.abs(lateralPosition(other) - lateral) < 2.5 && Math.abs(longitudinalPosition(other) - spawn) < clearance) return false;
  }
  const protectedPoints = [player, ...extraProtected];
  for (const point of protectedPoints) {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.z)) return false;
    const pLong = vehicle.axis === "x" ? point.x : point.z;
    const pLat = vehicle.axis === "x" ? point.z : point.x;
    if (Math.abs(pLat - lateral) < 3 && Math.abs(pLong - spawn) < clearance) return false;
  }
  return true;
}

/**
 * Keep traffic inside a band around the player instead of spreading it over the
 * whole 760 m road. Measured over two minutes with the old rule (wrap only at the
 * ends of the road) the central boulevard held six cars and just one was visible.
 *
 * Every vehicle reports how far it is along its own travel direction: negative is
 * behind the player, positive is ahead. A car that falls outside the band is
 * moved to the opposite end of it, always far enough that it never pops into view.
 */
export interface RecyclingInput {
  /** Vehicle longitudinal position and the player's. */
  position: number;
  playerPosition: number;
  head: number;
  tail: number;
  dir: -1 | 1;
  /** How far behind the player a car may fall before it is moved. */
  behind: number;
  /** How far ahead of the player a car may run before it is moved back. */
  ahead: number;
}

export function recyclingTarget({
  position,
  playerPosition,
  head,
  tail,
  dir,
  behind,
  ahead,
}: RecyclingInput): number | null {
  if (![position, playerPosition, head, tail, behind, ahead].every(Number.isFinite)) return null;
  if (!(head > tail) || behind <= 0 || ahead <= 0) return null;
  const relative = (position - playerPosition) * dir;
  // Too far behind: send it to the far end of the band ahead of the player.
  // Too far ahead: send it well behind, where it cannot be seen appearing.
  const target = relative < -behind
    ? playerPosition + dir * ahead * 0.85
    : relative > ahead
      ? playerPosition - dir * behind * 0.9
      : null;
  if (target === null) return null;
  // The far end of the band, not the old bound: keeping drivers that are inside
  // the band would leave the visible stretch empty again.
  if (target > head || target < tail) return null;
  // Never move a car less than 40 m: a small jump is more noticeable than a big one.
  if (Math.abs(target - position) < 40) return null;
  return target;
}
