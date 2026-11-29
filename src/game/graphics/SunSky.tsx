import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

const VERTEX = `
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Authored gradient dome with a bounded solar glow. The constants mirror
 * `skyGlow.ts` (SKY_GLOW); keep both in sync. Output stays close to [0, 1.1]
 * in linear light so the un-tone-mapped post chain cannot clip the whole sky.
 */
const FRAGMENT = `
  uniform vec3 uTop;
  uniform vec3 uMiddle;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  uniform vec3 uSunDirection;
  uniform vec3 uSunColor;
  varying vec3 vDirection;

  const float GLOW_GAIN = 0.35;
  const float GLOW_POWER = 5.0;
  const float CORE_GAIN = 0.85;
  const float CORE_POWER = 80.0;
  const float DISC_IN = 0.999960;  // cos(0.51 deg)
  const float DISC_OUT = 0.999921; // cos(0.72 deg)
  const float DISC_GAIN = 1.0;

  void main() {
    vec3 dir = normalize(vDirection);
    float elevation = dir.y;

    float below = smoothstep(-0.22, 0.02, elevation);
    float horizonMix = smoothstep(0.0, 0.3, elevation);
    float topMix = smoothstep(0.28, 0.75, elevation);
    vec3 color = uGround * (1.0 - below)
      + uHorizon * (below * (1.0 - horizonMix))
      + uMiddle * (below * horizonMix * (1.0 - topMix))
      + uTop * (below * horizonMix * topMix);

    float cosTheta = max(dot(dir, uSunDirection), 1e-5);
    float glow = GLOW_GAIN * pow(cosTheta, GLOW_POWER) + CORE_GAIN * pow(cosTheta, CORE_POWER);
    float disc = smoothstep(DISC_OUT, DISC_IN, cosTheta) * DISC_GAIN;
    color += uSunColor * (glow + disc);

    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

export interface SunSkyProps {
  top: string;
  middle: string;
  horizon: string;
  ground: string;
  sunColor: string;
  sunDirection: { x: number; y: number; z: number };
}

/** A horizon gradient that follows the camera; clouds render in front of it. */
export function SunSky({ top, middle, horizon, ground, sunColor, sunDirection }: SunSkyProps) {
  const mesh = useRef<THREE.Mesh>(null);
  const { camera } = useThree();
  const { x: sunX, y: sunY, z: sunZ } = sunDirection;
  const uniforms = useMemo(
    () => ({
      uTop: { value: new THREE.Color(top) },
      uMiddle: { value: new THREE.Color(middle) },
      uHorizon: { value: new THREE.Color(horizon) },
      uGround: { value: new THREE.Color(ground) },
      uSunDirection: { value: new THREE.Vector3(sunX, sunY, sunZ).normalize() },
      uSunColor: { value: new THREE.Color(sunColor) },
    }),
    [top, middle, horizon, ground, sunColor, sunX, sunY, sunZ],
  );
  useFrame(() => {
    if (mesh.current) mesh.current.position.copy(camera.position);
  });
  return (
    <mesh ref={mesh} renderOrder={-100} frustumCulled={false}>
      <sphereGeometry args={[1200, 32, 16]} />
      <shaderMaterial
        uniforms={uniforms}
        vertexShader={VERTEX}
        fragmentShader={FRAGMENT}
        side={THREE.BackSide}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}
