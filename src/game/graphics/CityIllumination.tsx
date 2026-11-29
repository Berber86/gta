import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { car } from "../store";
import { closestStreetLights, createStreetLights, streetLightStrength } from "./streetLights";

const MAX_LIGHTS = 4;
const RADIUS = 75;

/** A small reusable pool illuminates only the nearest fixtures; no city-wide point-light cost. */
export function CityIllumination({ intensity, low }: { intensity: number; low: boolean }) {
  const lights = useMemo(createStreetLights, []);
  const refs = useRef<THREE.PointLight[]>([]);
  const timer = useRef(0);
  const candidates = useRef(closestStreetLights(lights, car.x, car.z, MAX_LIGHTS, RADIUS));
  useFrame((_, delta) => {
    timer.current += delta;
    if (timer.current >= 0.3) {
      timer.current = 0;
      candidates.current = closestStreetLights(lights, car.x, car.z, low ? 2 : MAX_LIGHTS, RADIUS);
    }
    refs.current.forEach((light, index) => {
      if (!light) return;
      const candidate = candidates.current[index];
      if (!candidate || intensity <= 0 || (low && index >= 2)) {
        light.intensity = 0;
        return;
      }
      light.position.set(candidate.light.headX, candidate.light.headY, candidate.light.z);
      const strength = streetLightStrength(candidate.distanceSquared, RADIUS);
      light.intensity = 90 * intensity * strength;
    });
  });
  return <group>
    {Array.from({ length: low ? 2 : MAX_LIGHTS }, (_, index) => <pointLight
      key={index}
      ref={(light) => { if (light) refs.current[index] = light; else delete refs.current[index]; }}
      color="#ffd49a"
      intensity={0}
      distance={25}
      decay={2}
    />)}
  </group>;
}
