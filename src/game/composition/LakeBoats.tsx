import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";

/* ==================================================
   Emerald Lake boat fleet — shared procedural hulls.
   Outline: pointed bow, rounded bilge, flat transom.
   Hulls are open (side walls + interior floor), so the
   cockpits are genuinely readable from the saddle.
   ================================================== */

export function createHullOutline(length: number, beam: number): THREE.Shape {
  const L = length / 2;
  const W = beam / 2;
  const shape = new THREE.Shape();
  shape.moveTo(0, L); // bow tip
  shape.bezierCurveTo(W * 0.52, L * 0.72, W * 0.98, L * 0.18, W, -L * 0.18);
  shape.bezierCurveTo(W * 0.98, -L * 0.62, W * 0.66, -L * 0.9, W * 0.42, -L);
  shape.lineTo(-W * 0.42, -L); // transom
  shape.bezierCurveTo(-W * 0.66, -L * 0.9, -W * 0.98, -L * 0.62, -W, -L * 0.18);
  shape.bezierCurveTo(-W * 0.98, L * 0.18, -W * 0.52, L * 0.72, 0, L);
  return shape;
}

/** Open hull: the outline swept into a free-standing wall (no deck, no sole).
 *  Rim lands at local y = 0, the keel line at y = -height. Nose faces -Z. */
export function createOpenHullGeometry(
  length: number,
  beam: number,
  height: number,
  wall = 0.15,
): THREE.BufferGeometry {
  const outer = createHullOutline(length, beam);
  const inner = new THREE.Path(createHullOutline(length - wall * 2, beam - wall * 2).getPoints(24).reverse());
  outer.holes.push(inner);
  const geo = new THREE.ExtrudeGeometry(outer, {
    depth: height,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 20,
  });
  geo.rotateX(Math.PI / 2); // wall height now spans y = 0..-height, length along z
  geo.rotateY(Math.PI); // nose -> -z (game forward convention)
  geo.computeVertexNormals();
  return geo;
}

/** Flat filled plate of the outline (cockpit sole / deck patches). Nose -Z. */
export function createHullPlateGeometry(length: number, beam: number): THREE.ShapeGeometry {
  const geo = new THREE.ShapeGeometry(createHullOutline(length, beam), 20);
  geo.rotateX(Math.PI / 2); // shape plane -> horizontal
  geo.rotateY(Math.PI); // nose -> -z
  return geo;
}

/** Flat rail ring following the sheer line (gunwale cap or waterline stripe). */
export function createGunwaleGeometry(
  length: number,
  beam: number,
  railWidth: number,
  height: number,
): THREE.BufferGeometry {
  const outer = createHullOutline(length + 0.07, beam + 0.07);
  const holePoints = createHullOutline(length - railWidth * 2, beam - railWidth * 2).getPoints(28);
  const hole = new THREE.Path(holePoints.reverse());
  outer.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(outer, {
    depth: height,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 20,
  });
  geo.translate(0, 0, -height / 2);
  geo.rotateX(Math.PI / 2);
  geo.rotateY(Math.PI);
  geo.computeVertexNormals();
  return geo;
}

/* ---------------- Decorative wooden rowboat (moored pair) */

export function Rowboat({
  hull = "#8d5534",
  trim = "#4c3320",
  interior = "#5e4028",
  position,
  yaw,
  phase = 0,
}: {
  hull?: string;
  trim?: string;
  interior?: string;
  position: [number, number, number];
  yaw: number;
  phase?: number;
}) {
  const LENGTH = 4.15;
  const BEAM = 1.5;
  const HULL_H = 0.52;
  const hullGeo = useMemo(() => createOpenHullGeometry(LENGTH, BEAM, HULL_H, 0.12), []);
  const floorGeo = useMemo(() => createHullPlateGeometry(LENGTH - 0.42, BEAM - 0.42), []);
  const gunwaleGeo = useMemo(() => createGunwaleGeometry(LENGTH, BEAM, 0.13, 0.055), []);
  const groupRef = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    const g = groupRef.current;
    if (!g) return;
    const t = clock.elapsedTime + phase;
    g.position.y = position[1] + Math.sin(t * 1.55) * 0.05;
    g.rotation.z = Math.sin(t * 1.15 + 0.6) * 0.045;
    g.rotation.x = Math.sin(t * 1.35 + 1.7) * 0.035;
    g.rotation.y = yaw + Math.sin(t * 0.6 + 0.4) * 0.03;
  });

  return (
    <group ref={groupRef} position={position}>
      {/* Open cedar hull */}
      <mesh geometry={hullGeo} castShadow receiveShadow>
        <meshStandardMaterial color={hull} roughness={0.72} side={THREE.DoubleSide} />
      </mesh>
      {/* Cockpit sole */}
      <mesh geometry={floorGeo} position={[0, -0.18, 0]}>
        <meshStandardMaterial color={interior} roughness={0.9} side={THREE.DoubleSide} />
      </mesh>
      {/* Gunwale cap rail */}
      <mesh geometry={gunwaleGeo} position={[0, 0.028, 0]}>
        <meshStandardMaterial color={trim} roughness={0.66} />
      </mesh>
      {/* Two thwart bench seats */}
      {[0.78, -0.58].map((tz, idx) => (
        <mesh key={idx} position={[0, -0.055, tz]} castShadow>
          <boxGeometry args={[BEAM * 0.8, 0.07, 0.3]} />
          <meshStandardMaterial color={trim} roughness={0.78} />
        </mesh>
      ))}
      {/* Center keelson rib */}
      <mesh position={[0, -0.13, 0]}>
        <boxGeometry args={[0.1, 0.05, LENGTH * 0.62]} />
        <meshStandardMaterial color={trim} roughness={0.85} />
      </mesh>
      {/* Resting oars: ash shafts with leathered collars & blades */}
      {[1, -1].map((side) => (
        <group key={side} position={[side * 0.17, 0.10, side * 0.3]} rotation={[0.1, side * 0.55, side * 1.32]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.026, 0.03, 2.3, 6]} />
            <meshStandardMaterial color="#b08a56" roughness={0.7} />
          </mesh>
          <mesh position={[0, side * 0.02, 1.3]}>
            <boxGeometry args={[0.09, 0.035, 0.55]} />
            <meshStandardMaterial color="#c9a468" roughness={0.72} />
          </mesh>
        </group>
      ))}
      {/* Coiled painter rope at the bow */}
      <mesh position={[0, 0.02, -LENGTH * 0.33]} rotation-x={Math.PI / 2}>
        <torusGeometry args={[0.14, 0.045, 6, 14]} />
        <meshStandardMaterial color="#cbb68e" roughness={0.95} />
      </mesh>
      {/* Bailing tin */}
      <mesh position={[BEAM * 0.22, -0.115, -0.12]}>
        <cylinderGeometry args={[0.09, 0.075, 0.12, 10]} />
        <meshStandardMaterial color="#8f9296" metalness={0.55} roughness={0.4} />
      </mesh>
    </group>
  );
}

/* ---------------- Playable outboard motorboat */

export const MOTORBOAT_LENGTH = 4.6;
export const MOTORBOAT_BEAM = 1.92;
export const MOTORBOAT_HEIGHT = 0.62;

export function MotorboatModel() {
  const hullGeo = useMemo(() => createOpenHullGeometry(MOTORBOAT_LENGTH, MOTORBOAT_BEAM, MOTORBOAT_HEIGHT, 0.16), []);
  const floorGeo = useMemo(() => createHullPlateGeometry(MOTORBOAT_LENGTH - 0.55, MOTORBOAT_BEAM - 0.55), []);
  const gunwaleGeo = useMemo(() => createGunwaleGeometry(MOTORBOAT_LENGTH, MOTORBOAT_BEAM, 0.17, 0.065), []);
  const waterlineGeo = useMemo(() => createGunwaleGeometry(MOTORBOAT_LENGTH, MOTORBOAT_BEAM, 0.14, 0.055), []);

  return (
    <group>
      {/* Ivory gelcoat open hull */}
      <mesh geometry={hullGeo} castShadow receiveShadow>
        <meshStandardMaterial color="#f4f0e4" roughness={0.28} metalness={0.1} side={THREE.DoubleSide} />
      </mesh>
      {/* Boot-top stripe just above the waterline */}
      <mesh geometry={waterlineGeo} position={[0, -0.26, 0]}>
        <meshStandardMaterial color="#173c56" roughness={0.34} />
      </mesh>
      {/* Midnight-navy cap rail */}
      <mesh geometry={gunwaleGeo} position={[0, 0.033, 0]}>
        <meshStandardMaterial color="#173c56" roughness={0.3} metalness={0.2} />
      </mesh>

      {/* Cockpit sole */}
      <mesh geometry={floorGeo} position={[0, -0.24, 0.05]}>
        <meshStandardMaterial color="#4d3a28" roughness={0.9} side={THREE.DoubleSide} />
      </mesh>

      {/* Raised foredeck dome over the bow */}
      <mesh position={[0, 0.015, -MOTORBOAT_LENGTH * 0.315]} scale={[MOTORBOAT_BEAM * 0.38, 0.21, MOTORBOAT_LENGTH * 0.185]} castShadow>
        <sphereGeometry args={[1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#e9e5d6" roughness={0.32} />
      </mesh>
      {/* Bow deck hatch seam */}
      <mesh position={[0, 0.235, -MOTORBOAT_LENGTH * 0.33]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.09, 0.13, 12]} />
        <meshStandardMaterial color="#c9c4b2" roughness={0.5} />
      </mesh>

      {/* Two bench seats with navy vinyl cushions */}
      {[0.82, -0.02].map((tz, idx) => (
        <group key={idx} position={[0, 0, tz]}>
          <mesh position={[0, -0.17, 0]} castShadow>
            <boxGeometry args={[MOTORBOAT_BEAM * 0.74, 0.16, 0.34]} />
            <meshStandardMaterial color="#e7e3d3" roughness={0.4} />
          </mesh>
          <mesh position={[0, -0.075, -0.015]}>
            <boxGeometry args={[MOTORBOAT_BEAM * 0.7, 0.045, 0.3]} />
            <meshStandardMaterial color="#1e4258" roughness={0.52} />
          </mesh>
        </group>
      ))}

      {/* Helm console (starboard) with wheel, throttle & gauges */}
      <group position={[0.33, -0.02, 0.36]}>
        <mesh castShadow>
          <boxGeometry args={[0.56, 0.34, 0.34]} />
          <meshStandardMaterial color="#efece0" roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.185, 0]}>
          <boxGeometry args={[0.5, 0.035, 0.3]} />
          <meshStandardMaterial color="#22282e" roughness={0.55} />
        </mesh>
        {/* gauge cluster */}
        {[-0.1, 0.02, 0.14].map((gx, idx) => (
          <mesh key={idx} position={[gx, 0.168, -0.06]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.035, 0.035, 0.012, 10]} />
            <meshStandardMaterial color="#0d141c" emissive="#33526e" emissiveIntensity={0.9} />
          </mesh>
        ))}
        <mesh position={[-0.06, 0.09, -0.19]} rotation-x={0.42}>
          <cylinderGeometry args={[0.024, 0.024, 0.2, 6]} />
          <meshStandardMaterial color="#3a4046" metalness={0.6} roughness={0.35} />
        </mesh>
        <mesh position={[-0.06, 0.185, -0.225]} rotation={[Math.PI / 2 - 0.42, 0, 0]}>
          <torusGeometry args={[0.105, 0.018, 6, 18]} />
          <meshStandardMaterial color="#1a1e22" metalness={0.55} roughness={0.32} />
        </mesh>
        <mesh position={[0.17, 0.13, 0.02]} rotation-z={-0.5}>
          <cylinderGeometry args={[0.016, 0.016, 0.14, 6]} />
          <meshStandardMaterial color="#c2c9cf" metalness={0.7} roughness={0.3} />
        </mesh>
      </group>

      {/* Wraparound windshield with two support posts */}
      <mesh position={[0, 0.155, -0.14]} rotation-x={-0.38}>
        <planeGeometry args={[MOTORBOAT_BEAM * 0.8, 0.34]} />
        <meshStandardMaterial
          color="#bfe0ea"
          transparent
          opacity={0.42}
          metalness={0.4}
          roughness={0.08}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      {[-MOTORBOAT_BEAM * 0.38, MOTORBOAT_BEAM * 0.38].map((sx, idx) => (
        <mesh key={idx} position={[sx, 0.06, -0.045]} rotation-x={-0.38}>
          <boxGeometry args={[0.045, 0.3, 0.03]} />
          <meshStandardMaterial color="#2b3138" metalness={0.5} roughness={0.4} />
        </mesh>
      ))}

      {/* Outboard motor: cowl, shaft, fin & prop */}
      <group position={[0, 0.02, MOTORBOAT_LENGTH / 2 + 0.08]}>
        <mesh position={[0, 0.09, 0.06]} castShadow>
          <boxGeometry args={[0.4, 0.3, 0.46]} />
          <meshStandardMaterial color="#2b3138" roughness={0.38} metalness={0.45} />
        </mesh>
        <mesh position={[0, 0.245, 0.06]}>
          <boxGeometry args={[0.3, 0.05, 0.34]} />
          <meshStandardMaterial color="#c8402e" roughness={0.42} />
        </mesh>
        <mesh position={[0, -0.3, 0.12]}>
          <cylinderGeometry args={[0.045, 0.05, 0.62, 8]} />
          <meshStandardMaterial color="#454c54" metalness={0.55} roughness={0.35} />
        </mesh>
        <mesh position={[0, -0.58, 0.05]} scale={[0.35, 1, 1]}>
          <coneGeometry args={[0.075, 0.22, 6]} />
          <meshStandardMaterial color="#454c54" metalness={0.55} roughness={0.35} />
        </mesh>
        <mesh position={[0, -0.6, -0.02]} rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.02, 0.02, 0.28, 6]} />
          <meshStandardMaterial color="#c7cdd3" metalness={0.7} roughness={0.3} />
        </mesh>
      </group>

      {/* Navigation lights: port red (-x), starboard green (+x), white masthead */}
      <mesh position={[-MOTORBOAT_BEAM / 2 + 0.12, 0.095, -MOTORBOAT_LENGTH * 0.18]}>
        <sphereGeometry args={[0.05, 8, 6]} />
        <meshStandardMaterial color="#ff2f2f" emissive="#ff1e1e" emissiveIntensity={2.4} />
      </mesh>
      <mesh position={[MOTORBOAT_BEAM / 2 - 0.12, 0.095, -MOTORBOAT_LENGTH * 0.18]}>
        <sphereGeometry args={[0.05, 8, 6]} />
        <meshStandardMaterial color="#2bff6a" emissive="#14e050" emissiveIntensity={2.4} />
      </mesh>
      <mesh position={[0, 0.42, 0.62]}>
        <cylinderGeometry args={[0.016, 0.02, 0.34, 6]} />
        <meshStandardMaterial color="#d5d9dd" metalness={0.6} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.6, 0.62]}>
        <sphereGeometry args={[0.05, 8, 6]} />
        <meshStandardMaterial color="#fffbe0" emissive="#fff2b8" emissiveIntensity={1.7} />
      </mesh>

      {/* Bow cleat & painter coil */}
      <mesh position={[0, 0.02, -MOTORBOAT_LENGTH * 0.42]}>
        <boxGeometry args={[0.17, 0.05, 0.065]} />
        <meshStandardMaterial color="#c7cdd3" metalness={0.7} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.02, -MOTORBOAT_LENGTH * 0.26]} rotation-x={Math.PI / 2}>
        <torusGeometry args={[0.085, 0.028, 6, 12]} />
        <meshStandardMaterial color="#cbb68e" roughness={0.95} />
      </mesh>

      {/* Stern pennant on a short staff */}
      <mesh position={[0, 0.34, MOTORBOAT_LENGTH / 2 - 0.24]}>
        <cylinderGeometry args={[0.012, 0.016, 0.52, 6]} />
        <meshStandardMaterial color="#d5d9dd" metalness={0.6} roughness={0.3} />
      </mesh>
      <mesh position={[0.1, 0.49, MOTORBOAT_LENGTH / 2 - 0.24]}>
        <planeGeometry args={[0.22, 0.13]} />
        <meshStandardMaterial color="#1f6e63" side={THREE.DoubleSide} roughness={0.6} />
      </mesh>
    </group>
  );
}
