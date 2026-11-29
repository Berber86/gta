import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { focusPosition } from "../store";
import { closestStreetLights, createStreetLights, streetLightStrength } from "./streetLights";
import { qualityProfile, type QualityTier } from "../performance/qualityProfile";
import { inWorldScopeXZ, type WorldScope } from "../world";

const MAX_LIGHTS = 4;
const RADIUS = 75;

/**
 * A small reusable pool illuminates only the nearest fixtures; no city-wide
 * point-light cost. The pool size comes from the quality profile, because every
 * additional dynamic light is paid for by every material in the scene.
 */
export function CityIllumination({
  intensity,
  tier,
  scope = "full",
}: {
  intensity: number;
  tier: QualityTier;
  scope?: WorldScope;
}) {
  const lights = useMemo(
    () => createStreetLights().filter((l) => inWorldScopeXZ(l.x, l.z, scope, -2, -2)),
    [scope],
  );
  const pool = Math.min(MAX_LIGHTS, qualityProfile(tier).pointLights.streetLamps);
  const refs = useRef<THREE.PointLight[]>([]);
  const timer = useRef(0);
  const initialFocus = focusPosition();
  const candidates = useRef(closestStreetLights(lights, initialFocus.x, initialFocus.z, Math.max(1, pool), RADIUS));
  useFrame((_, delta) => {
    timer.current += delta;
    if (timer.current >= 0.3) {
      timer.current = 0;
      const focus = focusPosition();
      candidates.current = closestStreetLights(lights, focus.x, focus.z, Math.max(1, pool), RADIUS);
    }
    refs.current.forEach((light, index) => {
      if (!light) return;
      const candidate = candidates.current[index];
      if (!candidate || intensity <= 0 || index >= pool) {
        light.intensity = 0;
        return;
      }
      light.position.set(candidate.light.headX, candidate.light.headY, candidate.light.z);
      const strength = streetLightStrength(candidate.distanceSquared, RADIUS);
      light.intensity = 90 * intensity * strength;
    });
  });
  return <group>
    {Array.from({ length: Math.max(1, pool) }, (_, index) => <pointLight
      key={index}
      ref={(light) => { if (light) refs.current[index] = light; else delete refs.current[index]; }}
      color="#ffd49a"
      intensity={0}
      distance={25}
      decay={2}
    />)}
  </group>;
}
