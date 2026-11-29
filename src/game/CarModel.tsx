import { useMemo, useRef, forwardRef, useImperativeHandle } from "react";
import * as THREE from "three";
import { contactShadowTexture, licensePlateTexture } from "./textures";
import { getCarBody, getCarGlass } from "./carGeometry";

export interface CarModelHandle {
  setWheels: (spin: number, steer: number) => void;
  setBrake: (on: boolean) => void;
  group: THREE.Group | null;
}

interface Props {
  color: string;
  headlights?: boolean;
  castShadow?: boolean;
}

const WHEEL_POS: [number, number, number][] = [
  [-0.9, 0.345, 1.5],
  [0.9, 0.345, 1.5],
  [-0.9, 0.345, -1.5],
  [0.9, 0.345, -1.5],
];

const sharedMats = {
  glass: new THREE.MeshPhysicalMaterial({ color: "#111a22", metalness: 0.48, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 2.1 }),
  trim: new THREE.MeshStandardMaterial({ color: "#101316", roughness: 0.48, metalness: 0.42 }),
  chrome: new THREE.MeshStandardMaterial({ color: "#e4e6ea", roughness: 0.19, metalness: 0.92 }),
  rubber: new THREE.MeshStandardMaterial({ color: "#090a0b", roughness: 0.94 }),
  rim: new THREE.MeshStandardMaterial({ color: "#c6ccd2", roughness: 0.2, metalness: 1 }),
  headGlass: new THREE.MeshPhysicalMaterial({ color: "#dfe9ff", emissive: "#ffffff", emissiveIntensity: 0.35, roughness: 0.06, metalness: 0.16, transmission: 0.12, toneMapped: false }),
  tailLens: new THREE.MeshPhysicalMaterial({ color: "#8e111a", roughness: 0.22, metalness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08 }),
  caliper: new THREE.MeshStandardMaterial({ color: "#9e4338", roughness: 0.42, metalness: 0.45 }),
  panelGap: new THREE.MeshStandardMaterial({ color: "#303236", roughness: 0.75, metalness: 0.08 }),
  windowLine: new THREE.MeshStandardMaterial({ color: "#9cafba", transparent: true, opacity: 0.24, roughness: 0.28, metalness: 0.18 }),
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

function Wheel({ castShadow, side }: { castShadow: boolean; side: number }) {
  return (
    <group>
      <mesh rotation-z={Math.PI / 2} material={sharedMats.rubber} castShadow={castShadow}>
        <cylinderGeometry args={[0.345, 0.345, 0.25, 32]} />
      </mesh>
      {/* polished rim, five sculpted spokes and exposed brake hardware */}
      <mesh rotation-z={Math.PI / 2} material={sharedMats.rim}>
        <cylinderGeometry args={[0.24, 0.24, 0.255, 24]} />
      </mesh>
      {[0, 1, 2, 3, 4].map((i) => (
        <mesh key={i} rotation-x={(i / 5) * Math.PI * 2} material={sharedMats.chrome}>
          <boxGeometry args={[0.27, 0.42, 0.055]} />
        </mesh>
      ))}
      <mesh position={[side * 0.137, 0, 0]} rotation-y={side * Math.PI / 2} material={sharedMats.chrome}>
        <torusGeometry args={[0.275, 0.012, 6, 28]} />
      </mesh>
      <mesh rotation-z={Math.PI / 2} material={sharedMats.trim}>
        <cylinderGeometry args={[0.17, 0.17, 0.26, 20]} />
      </mesh>
      <mesh position={[side * 0.145, 0, 0]} rotation-z={Math.PI / 2} material={sharedMats.rim}>
        <cylinderGeometry args={[0.083, 0.083, 0.04, 20]} />
      </mesh>
      <mesh position={[side * 0.12, 0.13, 0.08]} material={sharedMats.caliper}>
        <boxGeometry args={[0.1, 0.2, 0.16]} />
      </mesh>
      {/* ventilated brake disc */}
      <mesh rotation-z={Math.PI / 2} material={sharedMats.chrome}>
        <cylinderGeometry args={[0.2, 0.2, 0.2, 20]} />
      </mesh>
    </group>
  );
}

export const CarModel = forwardRef<CarModelHandle, Props>(function CarModel({ color, headlights = false, castShadow = true }, ref) {
  const group = useRef<THREE.Group>(null);
  const wheels = useRef<THREE.Group[]>([]);
  const tailLeft = useRef<THREE.MeshStandardMaterial>(null);
  const tailRight = useRef<THREE.MeshStandardMaterial>(null);

  const paint = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color,
        metalness: 0.3,
        roughness: 0.24,
        clearcoat: 1,
        clearcoatRoughness: 0.055,
        envMapIntensity: 1.55,
        sheen: 0.16,
        sheenColor: new THREE.Color(color),
      }),
    [color]
  );
  const body = useMemo(() => getCarBody(), []);
  const glass = useMemo(() => getCarGlass(), []);
  const contact = useMemo(() => contactShadowTexture(), []);
  const plateMat = useMemo(() => new THREE.MeshStandardMaterial({ map: licensePlateTexture(), roughness: 0.58, metalness: 0.18 }), []);

  useImperativeHandle(ref, () => ({
    setWheels(spin, steer) {
      wheels.current.forEach((w, i) => {
        if (!w) return;
        w.rotation.y = i < 2 ? steer : 0;
        w.children[0].rotation.x = spin;
      });
    },
    setBrake(on) {
      if (tailLeft.current) tailLeft.current.emissiveIntensity = on ? 7.5 : 1.8;
      if (tailRight.current) tailRight.current.emissiveIntensity = on ? 7.5 : 1.8;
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
      {/* fine window brightwork follows the beltline instead of a single oversized chrome slab */}
      {[-1, 1].map((sx) => (
        <mesh key={`window-trim-${sx}`} position={[sx * 0.91, 1.045, -0.08]} material={sharedMats.chrome}>
          <boxGeometry args={[0.025, 0.025, 2.25]} />
        </mesh>
      ))}
      {/* rear-window defroster filaments catch the sunset in the chase view */}
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const t = i / 5;
        return (
          <mesh key={`defrost-${i}`} position={[0, 1.08 + t * 0.28, -1.4 + t * 0.74]} material={sharedMats.windowLine}>
            <boxGeometry args={[1.3 - t * 0.14, 0.009, 0.012]} />
          </mesh>
        );
      })}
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
      {/* flush handles, door shut lines and the lower character crease */}
      {[-1, 1].map((side) => (
        <group key={`door-${side}`}>
          <mesh position={[side * 0.96, 0.86, 0.1]} material={sharedMats.chrome}>
            <boxGeometry args={[0.03, 0.04, 0.2]} />
          </mesh>
          <mesh position={[side * 0.96, 0.86, -1.0]} material={sharedMats.chrome}>
            <boxGeometry args={[0.03, 0.04, 0.2]} />
          </mesh>
          <mesh position={[side * 0.955, 0.71, 0.63]} material={sharedMats.panelGap}>
            <boxGeometry args={[0.014, 0.64, 0.018]} />
          </mesh>
          <mesh position={[side * 0.955, 0.71, -0.86]} material={sharedMats.panelGap}>
            <boxGeometry args={[0.014, 0.64, 0.018]} />
          </mesh>
          <mesh position={[side * 0.96, 0.47, -0.1]} material={sharedMats.panelGap}>
            <boxGeometry args={[0.014, 0.012, 1.05]} />
          </mesh>
          <mesh position={[side * 0.91, 0.34, -0.1]} material={sharedMats.chrome}>
            <boxGeometry args={[0.035, 0.035, 3.4]} />
          </mesh>
        </group>
      ))}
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
      {/* Separate wraparound LED tail lamps, a slim chrome trunk strip and a legible plate */}
      {[-1, 1].map((side) => (
        <group key={`tail-lamp-${side}`} position={[side * 0.68, 0.82, -2.455]}>
          <mesh material={sharedMats.tailLens}>
            <boxGeometry args={[0.68, 0.23, 0.075]} />
          </mesh>
          <mesh position={[0, 0.025, -0.043]}>
            <boxGeometry args={[0.54, 0.046, 0.018]} />
            <meshStandardMaterial ref={side < 0 ? tailLeft : tailRight} color="#d20d1d" emissive="#ff1428" emissiveIntensity={1.8} toneMapped={false} />
          </mesh>
          <mesh position={[0, -0.055, -0.044]}>
            <boxGeometry args={[0.42, 0.024, 0.016]} />
            <meshStandardMaterial color="#ffd9c3" emissive="#ffb18b" emissiveIntensity={0.45} toneMapped={false} />
          </mesh>
          <mesh position={[side * 0.25, 0, -0.025]} material={sharedMats.tailLens}>
            <boxGeometry args={[0.13, 0.19, 0.07]} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 0.97, -2.43]} material={sharedMats.chrome}>
        <boxGeometry args={[1.3, 0.035, 0.035]} />
      </mesh>
      <mesh position={[0, 0.59, -2.47]} material={sharedMats.trim}>
        <boxGeometry args={[0.68, 0.21, 0.055]} />
      </mesh>
      <mesh position={[0, 0.59, -2.505]} rotation-y={Math.PI}>
        <planeGeometry args={[0.56, 0.145]} />
        <primitive object={plateMat} attach="material" />
      </mesh>
      {[-0.27, 0.27].map((x) => (
        <mesh key={`plate-light-${x}`} position={[x, 0.725, -2.47]}>
          <boxGeometry args={[0.09, 0.022, 0.035]} />
          <meshStandardMaterial color="#fff2dc" emissive="#ffe1b1" emissiveIntensity={1.4} toneMapped={false} />
        </mesh>
      ))}
      <mesh position={[0, 0.38, -2.42]} material={sharedMats.trim}>
        <boxGeometry args={[1.84, 0.16, 0.12]} />
      </mesh>
      {/* twin polished exhaust tips */}
      {[-0.58, 0.58].map((x) => (
        <mesh key={x} position={[x, 0.3, -2.46]} rotation-x={Math.PI / 2} material={sharedMats.chrome}>
          <cylinderGeometry args={[0.055, 0.055, 0.12, 12]} />
        </mesh>
      ))}
      {headlights && (
        <>
          <Headlight x={-0.66} />
          <Headlight x={0.66} />
        </>
      )}
      {WHEEL_POS.map((p, i) => (
        <group key={i} position={p} ref={(el) => el && (wheels.current[i] = el)}>
          <Wheel castShadow={castShadow} side={Math.sign(p[0])} />
        </group>
      ))}
    </group>
  );
});
