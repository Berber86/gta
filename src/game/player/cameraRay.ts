/**
 * How far the third-person camera can swing back before it walks through
 * something. The old check probed four fractions of the boom and took the first
 * clear one, which happily landed on the far side of a shop wall; the camera then
 * stared at the player through the brickwork. Marching in small steps and
 * stopping at the first blocked probe keeps the camera on the player's side.
 */
export interface RayClearanceOptions {
  /** Distance between probes. Must stay well under the thinnest wall. */
  step?: number;
  /** How far short of the blocking probe the camera stops. */
  margin?: number;
  /** Closest the camera is allowed to sit, so it never ends up inside a head. */
  minimum?: number;
}

export function clearAlongRay(
  x: number,
  z: number,
  dirX: number,
  dirZ: number,
  maxDistance: number,
  blocked: (x: number, z: number) => boolean,
  options: RayClearanceOptions = {},
): number {
  if (!Number.isFinite(maxDistance) || maxDistance <= 0) return 0;
  const step = Math.max(0.02, options.step ?? 0.25);
  const margin = Math.max(0, options.margin ?? 0.28);
  const minimum = Math.max(0, Math.min(options.minimum ?? 0.5, maxDistance));

  const length = Math.hypot(dirX, dirZ);
  const ux = length > 1e-9 ? dirX / length : 0;
  const uz = length > 1e-9 ? dirZ / length : 1;

  for (let travelled = step; travelled < maxDistance; travelled += step) {
    if (blocked(x + ux * travelled, z + uz * travelled)) {
      return Math.max(minimum, travelled - margin);
    }
  }
  // The far end of the boom deserves a look of its own: a wall can start exactly
  // at the requested distance and the march would stop one step short of it.
  if (blocked(x + ux * maxDistance, z + uz * maxDistance)) {
    return Math.max(minimum, maxDistance - margin);
  }
  return maxDistance;
}
