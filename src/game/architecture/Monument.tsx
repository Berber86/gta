import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { buildMonumentGeometry } from "../buildingGeometry";
import { monumentFacade, type Facade, type MonumentKind } from "../textures";
import { surfaceLighting } from "../graphics/surfaceLighting";
import { useSettings } from "../settings/store";
import { useThree } from "@react-three/fiber";
import { supportedAnisotropy } from "../performance/quality";

/** Cap and plinth materials are shared: six monuments must not add twelve programs. */
const CAP_MATERIAL = new THREE.MeshStandardMaterial({ color: "#b6ab96", roughness: 0.9 });
const PLINTH_MATERIAL: Record<MonumentKind, THREE.MeshStandardMaterial> = {
  tower: new THREE.MeshStandardMaterial({ color: "#b3a189", roughness: 0.94 }),
  clock: new THREE.MeshStandardMaterial({ color: "#b3a189", roughness: 0.94 }),
  hall: new THREE.MeshStandardMaterial({ color: "#b5a892", roughness: 0.94 }),
};

/** Shared facade material per landmark kind, keyed by its texture. */
const facadeCache = new Map<MonumentKind, { material: THREE.MeshStandardMaterial; texture: Facade }>();

function useMonumentFacade(kind: MonumentKind) {
  const gl = useThree((state) => state.gl);
  const anisotropy = supportedAnisotropy(gl.capabilities.getMaxAnisotropy());
  const texture = useMemo(() => monumentFacade(kind, anisotropy), [kind, anisotropy]);
  const time = useSettings((state) => state.preferences.timeOfDay);
  const weather = useSettings((state) => state.preferences.weather);
  const emission = surfaceLighting(time, weather).windowEmission;
  const material = useMemo(() => {
    let entry = facadeCache.get(kind);
    if (!entry || entry.texture !== texture) {
      entry = {
        texture,
        material: new THREE.MeshStandardMaterial({
          map: texture.map,
          emissiveMap: texture.emissive,
          normalMap: texture.normal,
          roughnessMap: texture.roughness,
          normalScale: new THREE.Vector2(0.8, 0.8),
          emissive: new THREE.Color("#ffb67a"),
          emissiveIntensity: 0,
          roughness: 1,
          metalness: 0,
        }),
      };
      facadeCache.set(kind, entry);
    }
    return entry.material;
  }, [kind, texture]);
  useEffect(() => { material.emissiveIntensity = emission; }, [material, emission]);
  return { material, texture };
}

/**
 * A landmark is one big solid. Left with a flat colour it reads as a blank slab
 * from the boulevard, so the walls carry the same kind of window grid as the
 * shop blocks, tiled by storey, with a matte roof cap and a stone plinth band.
 */
export function Monument({
  kind,
  width,
  height,
  depth,
  plinth = 1.4,
}: {
  kind: MonumentKind;
  width: number;
  height: number;
  depth: number;
  plinth?: number;
}) {
  const { material, texture } = useMonumentFacade(kind);
  const geometry = useMemo(
    () => buildMonumentGeometry(width, height, depth, texture.tileW, texture.tileH),
    [width, height, depth, texture],
  );
  useEffect(() => () => {
    geometry.walls.dispose();
    geometry.roof.dispose();
  }, [geometry]);
  return (
    <>
      <mesh geometry={geometry.walls} material={material} position={[0, plinth, 0]} castShadow receiveShadow />
      <mesh geometry={geometry.roof} material={CAP_MATERIAL} position={[0, plinth, 0]} castShadow receiveShadow />
      {/* Rusticated plinth: the tile repeats up the shaft, so the base band is real
          geometry. Nested tiers of a tower pass plinth = 0. */}
      {plinth > 0 && <mesh position={[0, plinth / 2, 0]} material={PLINTH_MATERIAL[kind]} castShadow receiveShadow>
        <boxGeometry args={[width + 0.24, plinth, depth + 0.24]} />
      </mesh>}
    </>
  );
}
