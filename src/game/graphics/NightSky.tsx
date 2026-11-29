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

const FRAGMENT = `
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  varying vec3 vDirection;
  void main() {
    float elevation = normalize(vDirection).y;
    float sky = smoothstep(-0.06, 0.55, elevation);
    float ground = smoothstep(-0.25, 0.0, elevation);
    vec3 color = mix(uGround, mix(uHorizon, uTop, sky), ground);
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

/** A horizon gradient that follows the camera; stars are rendered in front of it. */
export function NightSky({ top, horizon, ground }: { top: string; horizon: string; ground: string }) {
  const mesh = useRef<THREE.Mesh>(null);
  const { camera } = useThree();
  const uniforms = useMemo(() => ({
    uTop: { value: new THREE.Color(top) },
    uHorizon: { value: new THREE.Color(horizon) },
    uGround: { value: new THREE.Color(ground) },
  }), [top, horizon, ground]);
  useFrame(() => {
    if (mesh.current) mesh.current.position.copy(camera.position);
  });
  return <mesh ref={mesh} renderOrder={-100} frustumCulled={false}>
    <sphereGeometry args={[1200, 32, 16]} />
    <shaderMaterial
      uniforms={uniforms}
      vertexShader={VERTEX}
      fragmentShader={FRAGMENT}
      side={THREE.BackSide}
      depthWrite={false}
      toneMapped={false}
    />
  </mesh>;
}
