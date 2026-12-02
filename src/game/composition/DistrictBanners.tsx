import { useMemo } from "react";
import * as THREE from "three";
import { billboardTexture } from "../textures";
import { createDistrictBanners } from "./districtSigns";
import { inWorldScope, type WorldScope } from "../world";
import { useQuality } from "../performance/QualityContext";
import { StreamingSection } from "../performance/StreamingSection";

/** Hang one banner inward along an existing boulevard streetlight arm, clear of sidewalk trees. */
export function DistrictBanners({ scope = "full" }: { scope?: WorldScope }) {
  const tier = useQuality().tier;
  const bannerRange = tier === "high" ? 240 : 140;
  const banners = useMemo(
    () => createDistrictBanners().filter((banner) => inWorldScope(banner.z, scope, 6)),
    [scope],
  );
  const maps = useMemo(() => banners.map((banner) => billboardTexture([banner.title], banner.color, "#f6ead2")), [banners]);
  return <>
    {banners.map((banner, index) => <StreamingSection key={banner.id} z={banner.z} range={bannerRange} from={banner.z - 6} to={banner.z + 6} hysteresis={1}><group position={[banner.x - banner.side * 1.48, 6.85, banner.z]}>
      {/* Steel bracket arms clamping the banner frame to the streetlight mast */}
      <mesh position={[banner.side * 0.14, 0.65, 0]}>
        <boxGeometry args={[3.16, 0.06, 0.06]} />
        <meshStandardMaterial color="#3c4347" roughness={0.5} metalness={0.7} />
      </mesh>
      <mesh position={[banner.side * 0.14, -0.65, 0]}>
        <boxGeometry args={[3.16, 0.06, 0.06]} />
        <meshStandardMaterial color="#3c4347" roughness={0.5} metalness={0.7} />
      </mesh>
      <mesh>
        <boxGeometry args={[2.8, 1.22, 0.1]} />
        <meshStandardMaterial color={banner.color} roughness={0.8} />
      </mesh>
      {[-1, 1].map((side) => <mesh key={side} position={[0, 0, side * 0.056]} rotation-y={side === -1 ? Math.PI : 0}>
        <planeGeometry args={[2.68, 1.1]} />
        <meshStandardMaterial map={maps[index]} roughness={0.8} side={THREE.FrontSide} />
      </mesh>)}
    </group></StreamingSection>)}
  </>;
}
