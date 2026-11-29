import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { SKY_DOME_FRAGMENT, SKY_DOME_VERTEX, skyDomeUniforms, type SkyDomeOptions } from "./skyDome";

/**
 * One dome for every preset: the old split between drei `Sky` (day) and a plain
 * gradient (night) meant the sun disc, its halo and the stars never lined up with
 * the actual light. This dome follows the camera and is drawn first.
 */
export function SkyDome(options: SkyDomeOptions) {
  const mesh = useRef<THREE.Mesh>(null);
  const { camera } = useThree();
  const sun = useMemo(() => {
    const direction = new THREE.Vector3(options.sunDirection.x, options.sunDirection.y, options.sunDirection.z);
    if (direction.lengthSq() < 1e-6) direction.set(0, 1, 0);
    return direction.normalize();
  }, [options.sunDirection.x, options.sunDirection.y, options.sunDirection.z]);

  const uniforms = useMemo(() => {
    const values = skyDomeUniforms({ ...options, sunDirection: { x: sun.x, y: sun.y, z: sun.z } });
    return {
      uTop: { value: new THREE.Color(values.top) },
      uMiddle: { value: new THREE.Color(values.middle) },
      uHorizon: { value: new THREE.Color(values.horizon) },
      uGround: { value: new THREE.Color(values.ground) },
      uSunColor: { value: new THREE.Color(options.sunGlow ?? values.horizon) },
      uSunDirection: { value: sun },
      uSunDisc: { value: values.sunDisc },
      uStars: { value: values.stars },
      uHorizonPower: { value: values.horizonPower },
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.top, options.middle, options.horizon, options.ground, options.sunGlow, sun, options.sunDisc, options.stars, options.horizonPower]);

  useFrame(() => {
    if (mesh.current) mesh.current.position.copy(camera.position);
  });

  return (
    <mesh ref={mesh} renderOrder={-100} frustumCulled={false}>
      <sphereGeometry args={[1400, 32, 20]} />
      <shaderMaterial
        uniforms={uniforms}
        vertexShader={SKY_DOME_VERTEX}
        fragmentShader={SKY_DOME_FRAGMENT}
        side={THREE.BackSide}
        depthWrite={false}
        depthTest={false}
        toneMapped={false}
      />
    </mesh>
  );
}
