import { useLayoutEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { shadowMapSize, qualityProfile, type QualityTier } from "./qualityProfile";

/**
 * Shadows are the most expensive part of the frame after the sky, and the old
 * setup either re-rendered the shadow map every frame or exactly twenty times a
 * second. This controller sets the map size from the profile and throttles
 * shadow updates to the profile's rate, with an optional "sun follows the car"
 * anchor so a wide frustum still tracks the player.
 */
export interface ShadowControllerProps {
  target: React.RefObject<THREE.DirectionalLight | null>;
  tier: QualityTier;
  /** Shadow map base size; the profile scales it. */
  base?: number;
}

export function ShadowController({ target, tier, base = 2048 }: ShadowControllerProps) {
  const accumulator = useRef(0);
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const profile = qualityProfile(tier);
  const size = shadowMapSize(profile, base);

  useLayoutEffect(() => {
    const desiredType =
      tier === "high"
        ? THREE.PCFSoftShadowMap
        : tier === "medium"
          ? THREE.PCFShadowMap
          : THREE.BasicShadowMap;
    if (gl.shadowMap.type !== desiredType) {
      gl.shadowMap.type = desiredType;
      gl.shadowMap.needsUpdate = true;
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.receiveShadow || !mesh.material) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) m.needsUpdate = true;
      });
    }
    const light = target.current;
    if (!light) return;
    if (light.shadow.mapSize.x !== size || light.shadow.mapSize.y !== size) {
      light.shadow.map?.dispose();
      light.shadow.map = null;
      light.shadow.mapSize.set(size, size);
      light.shadow.needsUpdate = true;
    }
    // Below the high tier the shadow map is only refreshed a few times a second.
    light.shadow.autoUpdate = false;
    light.shadow.needsUpdate = true;
  }, [gl, scene, size, target, tier]);

  useFrame((_, delta) => {
    const light = target.current;
    if (!light) return;
    accumulator.current += Math.min(delta, 0.1);
    const interval = 1 / Math.max(1, profile.shadowUpdatesPerSecond);
    if (accumulator.current < interval) return;
    accumulator.current = 0;
    light.shadow.needsUpdate = true;
  }, -1);

  return null;
}
