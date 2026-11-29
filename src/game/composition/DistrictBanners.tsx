import { useMemo } from "react";
import * as THREE from "three";
import { billboardTexture } from "../textures";
import { createDistrictBanners } from "./districtSigns";
import { inWorldScope, type WorldScope } from "../world";

/** District labels add a recognisable visual beat along the long boulevard. */
export function DistrictBanners({ scope = "full" }: { scope?: WorldScope }) {
  const banners = useMemo(
    () => createDistrictBanners().filter((banner) => inWorldScope(banner.z, scope, 6)),
    [scope],
  );
  const maps = useMemo(() => banners.map((banner) => billboardTexture([banner.title], banner.color, "#f6ead2")), [banners]);
  return <>
    {banners.map((banner, index) => <group key={banner.id} position={[banner.x + banner.side * 1.45, 6.35, banner.z]}>
      <mesh>
        <boxGeometry args={[2.9, 1.25, 0.12]} />
        <meshStandardMaterial color={banner.color} roughness={0.8} />
      </mesh>
      {[-1, 1].map((side) => <mesh key={side} position={[0, 0, side * 0.065]} rotation-y={side === -1 ? Math.PI : 0}>
        <planeGeometry args={[2.75, 1.1]} />
        <meshStandardMaterial map={maps[index]} roughness={0.8} side={THREE.FrontSide} />
      </mesh>)}
    </group>)}
  </>;
}
