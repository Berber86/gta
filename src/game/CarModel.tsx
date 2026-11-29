import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import * as THREE from "three";
import {
  getCarBody,
  getCarGlass,
  getCarTrim,
  getLicensePlateTexture,
  getVehicleDimensions,
  type VehicleBodyClass,
} from "./carGeometry";
import { contactShadowTexture } from "./textures";

export interface CarModelHandle {
  setWheels: (spin: number, steer: number) => void;
  setBrake: (on: boolean) => void;
  group: THREE.Group | null;
}

interface Props {
  color: string;
  headlights?: boolean;
  castShadow?: boolean;
  detail?: boolean;
  far?: boolean;
  bodyClass?: VehicleBodyClass;
  plateSeed?: number;
}

const sharedMats = {
  glass: new THREE.MeshPhysicalMaterial({
    color: "#1a222b",
    metalness: 0.14,
    roughness: 0.045,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    envMapIntensity: 2.2,
    transparent: true,
    opacity: 0.66,
  }),
  trim: new THREE.MeshStandardMaterial({ color: "#111419", roughness: 0.52, metalness: 0.32 }),
  chrome: new THREE.MeshStandardMaterial({ color: "#e6e9ef", roughness: 0.14, metalness: 0.96 }),
  rubber: new THREE.MeshStandardMaterial({ color: "#0e1013", roughness: 0.92 }),
  rim: new THREE.MeshStandardMaterial({ color: "#c2c7d0", roughness: 0.2, metalness: 0.95 }),
  caliper: new THREE.MeshStandardMaterial({ color: "#b91c1c", roughness: 0.35, metalness: 0.35 }),
  headGlass: new THREE.MeshPhysicalMaterial({
    color: "#e4eeff",
    emissive: "#ffffff",
    emissiveIntensity: 0.5,
    roughness: 0.05,
    metalness: 0.18,
    transmission: 0.2,
    toneMapped: false,
  }),
  amber: new THREE.MeshStandardMaterial({
    color: "#f29d24",
    emissive: "#d97706",
    emissiveIntensity: 0.85,
    roughness: 0.22,
  }),
  reverse: new THREE.MeshStandardMaterial({
    color: "#f4f7fb",
    emissive: "#cbd5e1",
    emissiveIntensity: 0.5,
    roughness: 0.18,
  }),
  carbon: new THREE.MeshStandardMaterial({ color: "#1a1e26", roughness: 0.34, metalness: 0.42 }),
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

function Wheel({
  castShadow,
  side,
  detail = true,
  scale = 1,
}: {
  castShadow: boolean;
  side: number;
  detail?: boolean;
  scale?: number;
}) {
  return (
    <group scale={scale}>
      <mesh rotation-z={Math.PI / 2} material={sharedMats.rubber} castShadow={castShadow}>
        <cylinderGeometry args={[0.345, 0.345, 0.25, 24]} />
      </mesh>
      {detail && (
        <>
          <mesh position={[side * 0.13, 0, 0]} rotation-z={Math.PI / 2} material={sharedMats.trim}>
            <cylinderGeometry args={[0.245, 0.245, 0.014, 20]} />
          </mesh>
          <mesh position={[side * 0.115, 0.04, 0.11]} material={sharedMats.caliper}>
            <boxGeometry args={[0.045, 0.105, 0.085]} />
          </mesh>
          <mesh position={[side * 0.145, 0, 0]} rotation-y={Math.PI / 2} material={sharedMats.rim}>
            <torusGeometry args={[0.225, 0.018, 6, 22]} />
          </mesh>
          {[0, 1, 2, 3, 4].map((i) => {
            const a = (i / 5) * Math.PI * 2;
            return (
              <mesh
                key={i}
                position={[side * 0.15, Math.cos(a) * 0.11, Math.sin(a) * 0.11]}
                rotation-x={a}
                material={sharedMats.rim}
              >
                <boxGeometry args={[0.026, 0.21, 0.036]} />
              </mesh>
            );
          })}
          <mesh position={[side * 0.16, 0, 0]} rotation-z={Math.PI / 2} material={sharedMats.chrome}>
            <cylinderGeometry args={[0.055, 0.055, 0.03, 14]} />
          </mesh>
        </>
      )}
    </group>
  );
}

export const CarModel = forwardRef<CarModelHandle, Props>(function CarModel(
  {
    color,
    headlights = false,
    castShadow = true,
    detail = true,
    far = false,
    bodyClass = "sedan",
    plateSeed = 1,
  },
  ref,
) {
  const group = useRef<THREE.Group>(null);
  const wheels = useRef<THREE.Group[]>([]);

  const dims = useMemo(() => getVehicleDimensions(bodyClass), [bodyClass]);
  const body = useMemo(() => getCarBody(bodyClass), [bodyClass]);
  const glass = useMemo(() => getCarGlass(bodyClass), [bodyClass]);
  const shutLines = useMemo(() => getCarTrim(bodyClass), [bodyClass]);
  const contact = useMemo(() => contactShadowTexture(), []);
  const plateTex = useMemo(() => getLicensePlateTexture(plateSeed), [plateSeed]);

  const paint = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color,
        metalness: 0.24,
        roughness: 0.29,
        clearcoat: 1,
        clearcoatRoughness: 0.045,
        envMapIntensity: 1.38,
        sheen: 0.15,
        sheenRoughness: 0.58,
        sheenColor: new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.25),
      }),
    [color],
  );
  const tailMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#6b090e",
        emissive: "#ff2020",
        emissiveIntensity: 2.2,
        roughness: 0.16,
        toneMapped: false,
      }),
    [],
  );
  const plateMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: plateTex,
        roughness: 0.36,
        metalness: 0.12,
      }),
    [plateTex],
  );

  useEffect(
    () => () => {
      paint.dispose();
      tailMat.dispose();
      plateMat.dispose();
    },
    [paint, tailMat, plateMat],
  );

  useImperativeHandle(ref, () => ({
    setWheels(spin, steer) {
      wheels.current.forEach((w, i) => {
        if (!w) return;
        w.rotation.y = i < 2 ? steer : 0;
        if (w.children[0]) w.children[0].rotation.x = spin;
      });
    },
    setBrake(on) {
      tailMat.emissiveIntensity = on ? 9.5 : 2.2;
    },
    get group() {
      return group.current;
    },
  }));

  const wheelScale = bodyClass === "suv" ? 1.10 : bodyClass === "coupe" ? 0.99 : 1.0;
  const shadowScale: [number, number, number] =
    bodyClass === "suv" ? [3.05, 5.95, 1] : bodyClass === "coupe" ? [2.9, 5.65, 1] : [2.8, 5.6, 1];
  const tailOuterX = dims.width * 0.5 - 0.27;
  const tailInnerX = dims.width * 0.5 - 0.54;

  return (
    <group ref={group}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.015, 0]} scale={shadowScale}>
        <planeGeometry />
        <meshBasicMaterial map={contact} transparent depthWrite={false} opacity={0.92} />
      </mesh>
      <mesh geometry={body} material={paint} castShadow={castShadow} receiveShadow />
      <mesh geometry={shutLines} material={sharedMats.trim} />
      <mesh geometry={glass} material={sharedMats.glass} castShadow={castShadow} />

      {/* Sculpted painted roof panel */}
      <mesh position={dims.roofPanelPos} material={paint} castShadow={castShadow}>
        <boxGeometry args={dims.roofPanelSize} />
      </mesh>

      {detail && (
        <>
          {/* Chrome window-belt trim + shark-fin antenna */}
          <mesh
            position={[0, bodyClass === "suv" ? 1.15 : bodyClass === "coupe" ? 0.95 : 1.02, -0.15]}
            material={sharedMats.chrome}
          >
            <boxGeometry args={[dims.width - 0.14, 0.025, bodyClass === "suv" ? 3.3 : 2.7]} />
          </mesh>
          <mesh position={dims.finPos} material={paint}>
            <boxGeometry args={[0.045, 0.075, 0.17]} />
          </mesh>

          {/* Lower rocker sill, front splitter (+Z) & rear diffuser (-Z) */}
          <mesh position={[0, 0.31, 0]} material={sharedMats.trim}>
            <boxGeometry args={[dims.width - 0.28, 0.12, 4.5]} />
          </mesh>
          <mesh position={[0, 0.39, dims.grillePos[2] - 0.05]} material={sharedMats.carbon}>
            <boxGeometry args={[dims.width - 0.34, 0.16, 0.11]} />
          </mesh>
          <mesh position={[0, 0.40, dims.taillightZ + 0.05]} material={sharedMats.carbon}>
            <boxGeometry args={[dims.width - 0.34, 0.20, 0.11]} />
          </mesh>

          {/* Slatted front radiator grille (+Z) + chrome louvers + central luxury badge */}
          <mesh position={dims.grillePos} material={sharedMats.trim}>
            <boxGeometry args={dims.grilleSize} />
          </mesh>
          {[-0.05, 0.05].map((dy) => (
            <mesh
              key={dy}
              position={[0, dims.grillePos[1] + dy, dims.grillePos[2] + 0.032]}
              material={sharedMats.chrome}
            >
              <boxGeometry args={[dims.grilleSize[0] * 0.94, 0.02, 0.02]} />
            </mesh>
          ))}
          <mesh
            position={[0, dims.grillePos[1] + 0.01, dims.grillePos[2] + 0.038]}
            rotation-x={Math.PI / 2}
            material={sharedMats.chrome}
          >
            <cylinderGeometry args={[0.062, 0.062, 0.02, 16]} />
          </mesh>

          {/* Body-coloured wing mirrors + chrome door handles */}
          {[-1, 1].map((side) => (
            <group
              key={`m-${side}`}
              position={[side * dims.mirrorPos[0], dims.mirrorPos[1], dims.mirrorPos[2]]}
            >
              <mesh material={paint}>
                <boxGeometry args={[0.21, 0.105, 0.18]} />
              </mesh>
              <mesh position={[-side * 0.06, -0.01, 0]} material={sharedMats.trim}>
                <boxGeometry args={[0.1, 0.05, 0.09]} />
              </mesh>
            </group>
          ))}
          {[-1, 1].map((side) => (
            <group key={`h-${side}`}>
              <mesh
                position={[side * (dims.width * 0.5 + 0.01), dims.taillightY + 0.04, 0.12]}
                material={sharedMats.chrome}
              >
                <boxGeometry args={[0.028, 0.036, 0.19]} />
              </mesh>
              {bodyClass !== "coupe" && (
                <mesh
                  position={[side * (dims.width * 0.5 + 0.01), dims.taillightY + 0.04, -0.92]}
                  material={sharedMats.chrome}
                >
                  <boxGeometry args={[0.028, 0.036, 0.19]} />
                </mesh>
              )}
            </group>
          ))}

          {/* Variant accents: SUV chrome roof rails / Coupe carbon ducktail spoiler */}
          {bodyClass === "suv" &&
            [-1, 1].map((side) => (
              <mesh
                key={`rail-${side}`}
                position={[side * (dims.width * 0.5 - 0.22), 1.82, -0.35]}
                material={sharedMats.chrome}
              >
                <boxGeometry args={[0.036, 0.035, 2.08]} />
              </mesh>
            ))}
          {bodyClass === "coupe" && (
            <mesh position={[0, 0.975, -2.38]} rotation-x={0.18} material={sharedMats.carbon}>
              <boxGeometry args={[dims.width - 0.28, 0.028, 0.14]} />
            </mesh>
          )}
        </>
      )}

      {!far && (
        <>
          {/* Projector LED headlights (+Z) with crisp DRL signature & amber corner */}
          {[-1, 1].map((side) => {
            const hx = side * dims.headlightPos[0];
            return (
              <group key={`hl-${side}`} position={[hx, dims.headlightPos[1], dims.headlightPos[2]]}>
                <mesh rotation-y={side * 0.32} material={sharedMats.headGlass}>
                  <boxGeometry args={[0.48, 0.135, 0.08]} />
                </mesh>
                <mesh position={[0, 0.02, 0.022]} rotation-y={side * 0.32}>
                  <boxGeometry args={[0.42, 0.032, 0.06]} />
                  <meshStandardMaterial
                    color="#ffffff"
                    emissive="#eaf2ff"
                    emissiveIntensity={headlights ? 9.5 : 1.6}
                    toneMapped={false}
                  />
                </mesh>
              </group>
            );
          })}

          {/* Split wrap-around jewel LED tail-lamp clusters (-Z, matching `images (1).jpg`) */}
          {[-1, 1].map((side) => (
            <group key={`tl-${side}`}>
              <mesh
                position={[side * (tailOuterX - 0.11), dims.taillightY, dims.taillightZ + 0.012]}
                material={sharedMats.trim}
              >
                <boxGeometry args={[0.56, 0.145, 0.04]} />
              </mesh>
              {/* Outer ruby LED blade */}
              <mesh
                position={[side * tailOuterX, dims.taillightY + 0.022, dims.taillightZ]}
                material={tailMat}
              >
                <boxGeometry args={[0.31, 0.072, 0.045]} />
              </mesh>
              {/* Inner trunk ruby LED blade */}
              <mesh
                position={[side * tailInnerX, dims.taillightY + 0.026, dims.taillightZ]}
                material={tailMat}
              >
                <boxGeometry args={[0.21, 0.054, 0.042]} />
              </mesh>
              {/* Amber turn indicator + crisp white reverse jewel */}
              <mesh
                position={[side * (tailOuterX + 0.02), dims.taillightY - 0.036, dims.taillightZ]}
                material={sharedMats.amber}
              >
                <boxGeometry args={[0.24, 0.026, 0.042]} />
              </mesh>
              <mesh
                position={[side * tailInnerX, dims.taillightY - 0.032, dims.taillightZ]}
                material={sharedMats.reverse}
              >
                <boxGeometry args={[0.17, 0.026, 0.042]} />
              </mesh>
            </group>
          ))}

          {/* Chrome rear trunk garnish bar + central luxury emblem + high-mount 3rd brake bar */}
          <mesh position={[0, dims.taillightY + 0.055, dims.taillightZ + 0.004]} material={sharedMats.chrome}>
            <boxGeometry args={[dims.width * 0.62, 0.022, 0.03]} />
          </mesh>
          <mesh
            position={[0, dims.taillightY + 0.095, dims.taillightZ + 0.002]}
            rotation-x={Math.PI / 2}
            material={sharedMats.chrome}
          >
            <cylinderGeometry args={[0.042, 0.042, 0.016, 14]} />
          </mesh>
          <mesh position={dims.highBrakePos} material={tailMat}>
            <boxGeometry args={[0.54, 0.026, 0.035]} />
          </mesh>

          {/* Framed Sunset State front (+Z) and rear (-Z) license plates */}
          <group position={dims.plateFrontPos}>
            <mesh material={sharedMats.trim} position={[0, 0, -0.006]}>
              <boxGeometry args={[0.52, 0.16, 0.018]} />
            </mesh>
            <mesh material={plateMat} position={[0, 0, 0.005]}>
              <planeGeometry args={[0.48, 0.135]} />
            </mesh>
          </group>
          <group position={dims.plateRearPos} rotation-y={Math.PI}>
            <mesh material={sharedMats.trim} position={[0, 0, -0.006]}>
              <boxGeometry args={[0.52, 0.16, 0.018]} />
            </mesh>
            <mesh material={plateMat} position={[0, 0, 0.005]}>
              <planeGeometry args={[0.48, 0.135]} />
            </mesh>
          </group>

          {/* Twin chrome exhaust pipes (-Z) */}
          {[-0.54, 0.54].map((x) => (
            <mesh
              key={`ex-${x}`}
              position={[x, 0.30, dims.exhaustZ]}
              rotation-x={Math.PI / 2}
              material={sharedMats.chrome}
            >
              <cylinderGeometry args={[0.05, 0.05, 0.11, 12]} />
            </mesh>
          ))}
        </>
      )}

      {headlights && (
        <>
          <Headlight x={-dims.headlightPos[0]} />
          <Headlight x={dims.headlightPos[0]} />
        </>
      )}

      {dims.wheelPositions.map((p, i) => (
        <group
          key={i}
          position={p}
          ref={(el) => {
            if (el) wheels.current[i] = el;
          }}
        >
          <Wheel castShadow={castShadow} side={Math.sign(p[0])} detail={detail} scale={wheelScale} />
        </group>
      ))}
    </group>
  );
});
