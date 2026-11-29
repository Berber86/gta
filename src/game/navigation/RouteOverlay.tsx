import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useNavigation } from "./store";
import { findDestination } from "./destinations";

/** A subtle road-level guide, plus a floating marker at the destination. */
export function RouteOverlay() {
  const route = useNavigation((state) => state.route);
  const destinationId = useNavigation((state) => state.destinationId);
  const destination = findDestination(destinationId);
  const marker = useRef<THREE.Group>(null);
  const segments = useMemo(() => {
    if (!route) return [];
    return route.points.slice(1).map((end, index) => {
      const start = route.points[index];
      const dx = end.x - start.x;
      const dz = end.z - start.z;
      return {
        x: (start.x + end.x) / 2,
        z: (start.z + end.z) / 2,
        length: Math.hypot(dx, dz),
        angle: Math.atan2(dx, dz),
      };
    }).filter((segment) => segment.length > 0.1);
  }, [route]);
  useFrame(({ clock }) => {
    if (marker.current) marker.current.position.y = 3.1 + Math.sin(clock.elapsedTime * 2) * 0.2;
  });
  return <group>
    {segments.map((segment, index) => <mesh
      key={index}
      position={[segment.x, 0.035, segment.z]}
      rotation={[-Math.PI / 2, 0, -segment.angle]}
    >
      <planeGeometry args={[0.45, segment.length]} />
      <meshBasicMaterial color="#58d4dc" transparent opacity={0.68} depthWrite={false} />
    </mesh>)}
    {destination && <group position={[destination.x, 0, destination.z]}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.04, 0]}>
        <ringGeometry args={[2.3, 2.5, 32]} />
        <meshBasicMaterial color="#6fe7e2" transparent opacity={0.7} depthWrite={false} />
      </mesh>
      <group ref={marker} position={[0, 3.1, 0]}>
        <mesh rotation-z={Math.PI}>
          <coneGeometry args={[0.55, 1.15, 6]} />
          <meshStandardMaterial color="#83e8e0" emissive="#31bdb9" emissiveIntensity={1} />
        </mesh>
      </group>
    </group>}
  </group>;
}
