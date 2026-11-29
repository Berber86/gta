import { createStreetLights } from "../graphics/streetLights.ts";
import { DISTRICTS, type DistrictId } from "./districts.ts";

export interface DistrictBanner {
  id: DistrictId;
  x: number;
  z: number;
  side: number;
  title: string;
  color: string;
}

/** Hang one banner from an existing boulevard lamp in each district. */
export function createDistrictBanners(): DistrictBanner[] {
  const lamps = createStreetLights().filter((lamp) => Math.abs(lamp.x) < 12);
  return DISTRICTS.flatMap((district) => {
    const midpoint = (district.minZ + district.maxZ) / 2;
    const lamp = lamps.filter((item) => item.z >= district.minZ && item.z < district.maxZ)
      .sort((a, b) => Math.abs(a.z - midpoint) - Math.abs(b.z - midpoint))[0];
    if (!lamp) return [];
    return [{ id: district.id, x: lamp.x, z: lamp.z, side: lamp.side, title: district.caption, color: district.signColor }];
  });
}
