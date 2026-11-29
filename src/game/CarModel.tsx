import { useMemo, useRef, forwardRef, useImperativeHandle } from "react";
import * as THREE from "three";
import { contactShadowTexture } from "./textures";
import { getCarBody, getCarGlass, getCarTrim } from "./carGeometry";

export interface CarModelHandle {
  setWheels: (spin: number, steer: number) => void;
  setBrake: (on: boolean) => void;
  group: THREE.Group | null;
}

interface Props {
  color: string;
  headlights?: boolean;
  castShadow?: boolean;
  /**
   * Small ornaments (mirrors, handles, eight trim strips, six wheel details).
   * Traffic cars are seen from 10+ metres away where these are sub-pixel, and
   * they cost one draw call each: 24 mesh calls per car before instancing.
   */
  detail?: boolean;
  /**
   * Cars 60+ metres away are a few dozen pixels tall, so their lights, plate and
   * exhaust tips are invisible while still costing a draw call each. This flag
   * keeps only the silhouette: body, glass, wheels and pillars.
   */
  far?: boolean;
}

const WHEEL_POS: [number, number, number][] = [
  [-0.9, 0.345, 1.5],
  [0.9, 0.345, 1.5],
  [-0.9, 0.345, -1.5],
  [0.9, 0.345, -1.5],
];

const sharedMats = {
  // The same glass as the hero car: low metalness, so it takes its colour from the
  // sky instead of being a black mirror that goes opaque at sunset.
  glass: new THREE.MeshPhysicalMaterial({ color: "#1a2126", metalness: 0.15, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2, transparent: true, opacity: 0.62 }),
  trim: new THREE.MeshStandardMaterial({ color: "#0f1012", roughness: 0.55, metalness: 0.3 }),
  chrome: new THREE.MeshStandardMaterial({ color: "#e4e6ea", roughness: 0.15, metalness: 1 }),
  rubber: new THREE.MeshStandardMaterial({ color: "#0a0a0a", roughness: 0.95 }),
  rim: new THREE.MeshStandardMaterial({ color: "#b8bcc4", roughness: 0.25, metalness: 1 }),
  headGlass: new THREE.MeshPhysicalMaterial({ color: "#dfe9ff", emissive: "#ffffff", emissiveIntensity: 0.4, roughness: 0.05, metalness: 0.2, transmission: 0.2, toneMapped: false }),
  plate: new THREE.MeshStandardMaterial({ color: "#f2f2ee", roughness: 0.5 }),
};

function Headlight({ x }: { x: number }) {
  const light = useMemo(() => {
    const l = new THREE.SpotLight("#e4ecff", 80, 50, 0.5, 0.65, 1.2);
    l.position.set(x, 0.66, 2.35);
    l.target.position.set(x * 1.6, -0.45, 26);
    return l;
  }, [x]);
  return (
    <>
      <primitive object={light} />
      <primitive object={light.target} />
    </>
  );
}

function Wheel({ castShadow, side, detail = true }: { castShadow: boolean; side: number; detail?: boolean }) {
  return (
    <group>
      <mesh rotation-z={Math.PI / 2} material={sharedMats.rubber} castShadow={castShadow}>
        <cylinderGeometry args={[0.345, 0.345, 0.25, 28]} />
      </mesh>
      {detail && <>
      {/* Recessed dark wheel well and a metallic outer lip keep the spokes visible. */}
      <mesh position={[side * 0.13, 0, 0]} rotation-z={Math.PI / 2} material={sharedMats.trim}>
        <cylinderGeometry args={[0.245, 0.245, 0.012, 24]} />
      </mesh>
      <mesh position={[side * 0.145, 0, 0]} rotation-y={Math.PI / 2} material={sharedMats.rim}>
        <torusGeometry args={[0.225, 0.018, 6, 24]} />
      </mesh>
      {[0, 1, 2, 3, 4].map((i) => {
        const a = (i / 5) * Math.PI * 2;
        return <mesh key={i} position={[side * 0.15, Math.cos(a) * 0.11, Math.sin(a) * 0.11]} rotation-x={a} material={sharedMats.rim}>
          <boxGeometry args={[0.025, 0.21, 0.035]} />
        </mesh>;
      })}
      <mesh position={[side * 0.16, 0, 0]} rotation-z={Math.PI / 2} material={sharedMats.chrome}>
        <cylinderGeometry args={[0.055, 0.055, 0.03, 16]} />
      </mesh>
      </>}
    </group>
  );
}

export const CarModel = forwardRef<CarModelHandle, Props>(function CarModel({ color, headlights = false, castShadow = true, detail = true, far = false }, ref) {
  const group = useRef<THREE.Group>(null);
  const wheels = useRef<THREE.Group[]>([]);
  const tail = useRef<THREE.MeshStandardMaterial>(null);

  const paint = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color,
        // The same measured paint recipe as the hero car (carMaterials.ts): a
        // tinted base with a little flake, under a coat that carries the sky.
        metalness: 0.25,
        roughness: 0.32,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.2,
        sheen: 0.15,
        sheenRoughness: 0.6,
        sheenColor: new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.25),
      }),
    [color]
  );
  const body = useMemo(() => getCarBody(), []);
  const glass = useMemo(() => getCarGlass(), []);
  const shutLines = useMemo(() => getCarTrim(), []);
  const contact = useMemo(() => contactShadowTexture(), []);

  useImperativeHandle(ref, () => ({
    setWheels(spin, steer) {
      wheels.current.forEach((w, i) => {
        if (!w) return;
        w.rotation.y = i < 2 ? steer : 0;
        w.children[0].rotation.x = spin;
      });
    },
    setBrake(on) {
      if (tail.current) tail.current.emissiveIntensity = on ? 8 : 2;
    },
    get group() {
      return group.current;
    },
  }));

  return (
    <group ref={group}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.015, 0]} scale={[2.8, 5.6, 1]}>
        <planeGeometry />
        <meshBasicMaterial map={contact} transparent depthWrite={false} opacity={0.95} />
      </mesh>
      <mesh geometry={body} material={paint} castShadow={castShadow} receiveShadow />
      {/* Door, bonnet and boot cuts: an extrusion has no texture to paint them on,
          and without them the shell reads as one moulded piece. */}
      <mesh geometry={shutLines} material={sharedMats.trim} />
      <mesh geometry={glass} material={sharedMats.glass} castShadow={castShadow} />
      {/* roof panel + pillars */}
      <mesh position={[0, 1.485, -0.03]} material={paint} castShadow={castShadow}>
        <boxGeometry args={[1.42, 0.05, 1.0]} />
      </mesh>
      {[-1, 1].map((sx) => (
        <group key={sx}>
          {/* A pillar */}
          <mesh position={[sx * 0.78, 1.25, 0.86]} rotation-x={0.95} rotation-z={sx * 0.12} material={paint}>
            <boxGeometry args={[0.07, 0.72, 0.09]} />
          </mesh>
          {/* B pillar */}
          <mesh position={[sx * 0.8, 1.25, -0.28]} rotation-z={sx * 0.12} material={sharedMats.trim}>
            <boxGeometry args={[0.05, 0.5, 0.09]} />
          </mesh>
          {/* C pillar */}
          <mesh position={[sx * 0.77, 1.25, -1.1]} rotation-x={-0.75} rotation-z={sx * 0.12} material={paint}>
            <boxGeometry args={[0.08, 0.66, 0.12]} />
          </mesh>
        </group>
      ))}
      {detail && <>
      {/* glass bottom chrome trim */}
      <mesh position={[0, 1.02, -0.15]} material={sharedMats.chrome}>
        <boxGeometry args={[1.76, 0.025, 2.7]} />
      </mesh>
      {/* lower skirt + diffusers */}
      <mesh position={[0, 0.3, 0]} material={sharedMats.trim}>
        <boxGeometry args={[1.6, 0.12, 4.5]} />
      </mesh>
      <mesh position={[0, 0.4, 2.42]} material={sharedMats.trim}>
        <boxGeometry args={[1.5, 0.2, 0.1]} />
      </mesh>
      <mesh position={[0, 0.42, -2.42]} material={sharedMats.trim}>
        <boxGeometry args={[1.5, 0.24, 0.1]} />
      </mesh>
      {/* grille */}
      <mesh position={[0, 0.62, 2.49]} material={sharedMats.trim}>
        <boxGeometry args={[0.8, 0.26, 0.06]} />
      </mesh>
      {[0.58, 0.7].map((y) => (
        <mesh key={y} position={[0, y, 2.52]} material={sharedMats.chrome}>
          <boxGeometry args={[0.82, 0.02, 0.02]} />
        </mesh>
      ))}
      <mesh position={[0, 0.64, 2.53]} rotation-x={Math.PI / 2} material={sharedMats.chrome}>
        <cylinderGeometry args={[0.07, 0.07, 0.02, 16]} />
      </mesh>
      {/* mirrors */}
      {[-1.0, 1.0].map((x) => (
        <group key={x} position={[x, 1.08, 0.78]}>
          <mesh material={paint}>
            <boxGeometry args={[0.22, 0.11, 0.2]} />
          </mesh>
          <mesh position={[x > 0 ? -0.06 : 0.06, 0, 0]} material={sharedMats.trim}>
            <boxGeometry args={[0.1, 0.06, 0.1]} />
          </mesh>
        </group>
      ))}
      {/* door handles + door line */}
      {[-0.96, 0.96].map((x) => (
        <group key={x}>
          <mesh position={[x, 0.86, 0.1]} material={sharedMats.chrome}>
            <boxGeometry args={[0.03, 0.04, 0.2]} />
          </mesh>
          <mesh position={[x, 0.86, -1.0]} material={sharedMats.chrome}>
            <boxGeometry args={[0.03, 0.04, 0.2]} />
          </mesh>
        </group>
      ))}
      </>}
      {!far && <>
      {/* headlights */}
      {[-0.66, 0.66].map((x) => (
        <group key={x} position={[x, 0.7, 2.47]}>
          <mesh rotation-y={x > 0 ? 0.35 : -0.35} material={sharedMats.headGlass}>
            <boxGeometry args={[0.5, 0.14, 0.08]} />
          </mesh>
          <mesh position={[0, 0, 0.02]} rotation-y={x > 0 ? 0.35 : -0.35}>
            <boxGeometry args={[0.44, 0.03, 0.06]} />
            <meshStandardMaterial color="#fff" emissive="#eaf2ff" emissiveIntensity={headlights ? 9 : 1.2} toneMapped={false} />
          </mesh>
        </group>
      ))}
      {/* tail light bar */}
      <mesh position={[0, 0.82, -2.47]}>
        <boxGeometry args={[1.74, 0.1, 0.06]} />
        <meshStandardMaterial ref={tail} color="#400000" emissive="#ff2222" emissiveIntensity={2} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.6, -2.48]} material={sharedMats.plate}>
        <boxGeometry args={[0.5, 0.13, 0.02]} />
      </mesh>
      {/* exhausts */}
      {[-0.5, 0.5].map((x) => (
        <mesh key={x} position={[x, 0.3, -2.44]} rotation-x={Math.PI / 2} material={sharedMats.chrome}>
          <cylinderGeometry args={[0.05, 0.05, 0.1, 10]} />
        </mesh>
      ))}
      </>}
      {headlights && (
        <>
          <Headlight x={-0.66} />
          <Headlight x={0.66} />
        </>
      )}
      {WHEEL_POS.map((p, i) => (
        <group key={i} position={p} ref={(el) => el && (wheels.current[i] = el)}>
          <Wheel castShadow={castShadow} side={Math.sign(p[0])} detail={detail} />
        </group>
      ))}
    </group>
  );
});
