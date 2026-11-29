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

/** Avoid teleporting a recycled car on top of another vehicle or the player. */
export function isSpawnClear(vehicle: RoadVehicle, spawn: number, vehicles: readonly RoadVehicle[], player: { x: number; z: number }, clearance = 10): boolean {
  if (![spawn, player.x, player.z, clearance].every(Number.isFinite) || clearance <= 0) return false;
  const lateral = lateralPosition(vehicle);
  for (const other of vehicles) {
    if (other === vehicle || other.axis !== vehicle.axis) continue;
    if (Math.abs(lateralPosition(other) - lateral) < 2.5 && Math.abs(longitudinalPosition(other) - spawn) < clearance) return false;
  }
  const playerLong = vehicle.axis === "x" ? player.x : player.z;
  const playerLateral = vehicle.axis === "x" ? player.z : player.x;
  return Math.abs(playerLateral - lateral) >= 3 || Math.abs(playerLong - spawn) >= clearance;
}
