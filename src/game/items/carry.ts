import { create } from "zustand";
import { groundHeightAt, isWalkable, PLAYER_RADIUS } from "../player/walkable.ts";
import type { WorldScope } from "../world.ts";

/**
 * Hand-carried beach props.
 *
 * Small items that dress the beach are also real props the player can pick up,
 * carry across the sand and set down somewhere else. Positions live in a shared
 * store so the HUD (proximity button + keyboard shortcut), the world meshes,
 * the item riding in the hero's hand and the enter-vehicle auto-drop all agree
 * on where each prop is at every moment.
 *
 * The four sandcastles each come with one beach ball and one cooler, so the
 * ids and home spots intentionally mirror the scenery sandcastles.
 */

export type CarryItemKind = "beachBall" | "cooler";

export interface CarryItemSpec {
  id: string;
  /** Short Russian label for the HUD button. */
  label: string;
  kind: CarryItemKind;
  color: string;
  /** Resting height of the item's centre above the ground. */
  restY: number;
  home: { x: number; z: number; yaw: number };
}

export const CARRYABLE_ITEMS: readonly CarryItemSpec[] = [
  // Beach balls beside the four sandcastles
  { id: "beach-ball-1", label: "пляжный мяч", kind: "beachBall", color: "#ef5241", restY: 0.22, home: { x: -281.95, z: -281.35, yaw: 0.2 } },
  { id: "beach-ball-2", label: "пляжный мяч", kind: "beachBall", color: "#299ec2", restY: 0.22, home: { x: -286.95, z: -311.35, yaw: 1.4 } },
  { id: "beach-ball-3", label: "пляжный мяч", kind: "beachBall", color: "#f2ba38", restY: 0.22, home: { x: -279.95, z: -361.35, yaw: 2.3 } },
  { id: "beach-ball-4", label: "пляжный мяч", kind: "beachBall", color: "#33b08a", restY: 0.22, home: { x: -288.95, z: -409.35, yaw: 0.8 } },
  // Beach coolers next to them
  { id: "beach-cooler-1", label: "холодильник", kind: "cooler", color: "#ef5241", restY: 0.18, home: { x: -279.85, z: -281.55, yaw: 0.4 } },
  { id: "beach-cooler-2", label: "холодильник", kind: "cooler", color: "#299ec2", restY: 0.18, home: { x: -284.85, z: -311.55, yaw: -0.3 } },
  { id: "beach-cooler-3", label: "холодильник", kind: "cooler", color: "#f2ba38", restY: 0.18, home: { x: -277.85, z: -361.55, yaw: 1.1 } },
  { id: "beach-cooler-4", label: "холодильник", kind: "cooler", color: "#33b08a", restY: 0.18, home: { x: -286.85, z: -409.55, yaw: -0.7 } },
] as const;

export interface CarryPosition {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

function buildHomePositions(): Record<string, CarryPosition> {
  const positions: Record<string, CarryPosition> = {};
  for (const spec of CARRYABLE_ITEMS) {
    positions[spec.id] = {
      x: spec.home.x,
      y: groundHeightAt(spec.home.x, spec.home.z) + spec.restY,
      z: spec.home.z,
      yaw: spec.home.yaw,
    };
  }
  return positions;
}

/** Pure: nearest un-carried item within `maxDistance` of (x, z), or null. */
export function findNearestCarryItem(
  positions: Readonly<Record<string, CarryPosition>>,
  carriedId: string | null,
  x: number,
  z: number,
  maxDistance = 2.1,
): string | null {
  let bestId: string | null = null;
  let bestDistance = maxDistance;
  for (const spec of CARRYABLE_ITEMS) {
    if (spec.id === carriedId) continue;
    const p = positions[spec.id];
    if (!p) continue;
    const distance = Math.hypot(p.x - x, p.z - z);
    if (distance <= bestDistance) {
      bestDistance = distance;
      bestId = spec.id;
    }
  }
  return bestId;
}

/**
 * Pure: where a carried item lands when released. A spot ~1.4 m ahead of the
 * player's facing direction if it is free; otherwise at the player's feet.
 */
export function computeCarryDrop(
  px: number,
  pz: number,
  heading: number,
  isSpotFree: (x: number, z: number) => boolean,
): { x: number; z: number } {
  const aheadX = px - Math.sin(heading) * 1.4;
  const aheadZ = pz - Math.cos(heading) * 1.4;
  if (isSpotFree(aheadX, aheadZ)) return { x: aheadX, z: aheadZ };
  return { x: px, z: pz };
}

export interface CarryState {
  positions: Record<string, CarryPosition>;
  carriedId: string | null;
  pickup: (id: string) => boolean;
  /** Release the carried item; returns false when nothing is carried. */
  dropCarried: (
    px: number,
    pz: number,
    heading: number,
    scope: WorldScope,
    isSpotFree?: (x: number, z: number) => boolean,
  ) => boolean;
  reset: () => void;
}

export const useCarry = create<CarryState>((set, get) => ({
  positions: buildHomePositions(),
  carriedId: null,

  pickup: (id) => {
    const state = get();
    if (state.carriedId) return false;
    if (!CARRYABLE_ITEMS.some((spec) => spec.id === id)) return false;
    if (!state.positions[id]) return false;
    set({ carriedId: id });
    return true;
  },

  dropCarried: (px, pz, heading, scope, isSpotFree) => {
    const state = get();
    const id = state.carriedId;
    if (!id) return false;
    const spec = CARRYABLE_ITEMS.find((item) => item.id === id);
    if (!spec) {
      set({ carriedId: null });
      return false;
    }
    const spotFree =
      isSpotFree ?? ((x: number, z: number) => isWalkable(x, z, PLAYER_RADIUS, null, scope));
    const landing = computeCarryDrop(px, pz, heading, spotFree);
    const y = groundHeightAt(landing.x, landing.z) + spec.restY;
    set({
      carriedId: null,
      positions: {
        ...state.positions,
        [id]: { x: landing.x, y, z: landing.z, yaw: heading },
      },
    });
    return true;
  },

  reset: () => set({ positions: buildHomePositions(), carriedId: null }),
}));
