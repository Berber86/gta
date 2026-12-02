import { useEffect, useState, type ReactNode } from "react";
import { useGame } from "../store";
import { visibleAtDistance } from "../performance/sections";
import type { WorldScope } from "../world";

export interface RegionStreamProps {
  /** World scope gate — countryside locations only exist in `"full"` mode. */
  scope: WorldScope;
  /** Centre of the region (where its content is densest). */
  x: number;
  z: number;
  /** Distance from the focus point at which the region is (re)mounted. */
  radius: number;
  /** Extra distance beyond `radius` a mounted region survives — prevents flicker at the boundary. */
  hysteresis?: number;
  children: ReactNode;
}

/**
 * Distance-based streaming for the countryside sub-locations. Everything
 * inside `children` is unmounted — removed from the scene graph, the
 * renderer's draw list, the shadow pass and matrix updates, and its
 * JSX-created GPU resources released — until the player drives or walks
 * back within `radius`. Far locations therefore cost nothing per frame.
 *
 * The position source is the same throttled map position the HUD shows
 * (updated ~8–10 Hz), so a region mounted at `radius` is well outside
 * walking pace and several seconds away at top speed.
 */
export function RegionStream({ scope, x, z, radius, hysteresis = 60, children }: RegionStreamProps) {
  const mapX = useGame((s) => s.mapX);
  const mapZ = useGame((s) => s.mapZ);
  const [active, setActive] = useState(() =>
    visibleAtDistance(true, (mapX - x) ** 2 + (mapZ - z) ** 2, radius, radius + hysteresis),
  );

  useEffect(() => {
    setActive((current) =>
      visibleAtDistance(current, (mapX - x) ** 2 + (mapZ - z) ** 2, radius, radius + hysteresis),
    );
  }, [mapX, mapZ, x, z, radius, hysteresis]);

  if (scope !== "full") return null;
  return active ? <>{children}</> : null;
}
