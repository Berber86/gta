import { useEffect, useMemo, useRef, forwardRef, useImperativeHandle } from "react";
import * as THREE from "three";
import { contactShadowTexture } from "./textures";
import { getVehicleVariant, getWheelAlloyGeometry, type VehicleArchetype } from "./vehicles/vehicleVariants";
import { getVehicleGlowTexture } from "./vehicles/vehicleGlow";
import { useSettings } from "./settings/store";
import { useQuality } from "./performance/QualityContext";

export interface CarModelHandle {
  setWheels: (spin: number, steer: number) => void;
  setBrake: (on: boolean) => void;
  setReverse?: (on: boolean) => void;
  setTurnSignal?: (dir: -1 | 0 | 1) => void;
  setHighBeam?: (on: boolean) => void;
  group: THREE.Group | null;
}

interface Props {
  color: string;
  archetype?: VehicleArchetype;
  headlights?: boolean;
  castShadow?: boolean;
  detail?: boolean;
  far?: boolean;
}

const sharedMats = {
  glass: new THREE.MeshPhysicalMaterial({
    color: "#090f14",
    metalness: 0.14,
    roughness: 0.04,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    envMapIntensity: 1.55,
    transparent: true,
    opacity: 0.88,
  }),
  glassLite: new THREE.MeshStandardMaterial({
    color: "#0a1016",
    metalness: 0.3,
    roughness: 0.08,
    envMapIntensity: 1.35,
    transparent: true,
    opacity: 0.88,
  }),
  trim: new THREE.MeshStandardMaterial({ color: "#121417", roughness: 0.55, metalness: 0.25 }),
  chrome: new THREE.MeshStandardMaterial({ color: "#e4e7ec", roughness: 0.15, metalness: 0.96, envMapIntensity: 1.4 }),
  rotor: new THREE.MeshStandardMaterial({ color: "#767b82", roughness: 0.34, metalness: 0.82 }),
  rubber: new THREE.MeshStandardMaterial({ color: "#111214", roughness: 0.94 }),
  rim: new THREE.MeshStandardMaterial({ color: "#c2c6ce", roughness: 0.22, metalness: 0.95, envMapIntensity: 1.3 }),
  headLamp: new THREE.MeshStandardMaterial({
    color: "#f8fbff",
    emissive: "#e8f3ff",
    emissiveIntensity: 2.15,
    roughness: 0.06,
    metalness: 0.2,
  }),
  plate: new THREE.MeshStandardMaterial({ color: "#efeee8", roughness: 0.45 }),
};

function Headlight({ x, y, z }: { x: number; y: number; z: number }) {
  const light = useMemo(() => {
    const l = new THREE.SpotLight("#e4ecff", 80, 50, 0.5, 0.65, 1.2);
    l.position.set(x, y, z);
    l.target.position.set(x * 1.6, -0.45, z + 24);
    return l;
  }, [x, y, z]);
  useEffect(() => () => light.dispose(), [light]);
  return (
    <>
      <primitive object={light} />
      <primitive object={light.target} />
    </>
  );
}

function Wheel({
  radius,
  width,
  castShadow,
  side,
  detail = true,
}: {
  radius: number;
  width: number;
  castShadow: boolean;
  side: number;
  detail?: boolean;
}) {
  const rimR = radius * 0.68;
  const alloyGeo = useMemo(
    () => (detail ? getWheelAlloyGeometry(radius, width, side) : null),
    [detail, radius, width, side],
  );
  return (
    <group>
      <mesh rotation-z={Math.PI / 2} material={sharedMats.rubber} castShadow={castShadow}>
        <cylinderGeometry args={[radius, radius, width, detail ? 20 : 14]} />
      </mesh>
      {detail && alloyGeo && (
        <>
          <mesh position={[side * (width * 0.45), 0, 0]} rotation-z={Math.PI / 2} material={sharedMats.rotor}>
            <cylinderGeometry args={[rimR * 0.72, rimR * 0.72, 0.016, 14]} />
          </mesh>
          <mesh position={[side * (width * 0.505), 0, 0]} rotation-z={Math.PI / 2} material={sharedMats.trim}>
            <cylinderGeometry args={[rimR, rimR, 0.014, 16]} />
          </mesh>
          <mesh geometry={alloyGeo} material={sharedMats.rim} />
          <mesh position={[side * (width * 0.52), 0, 0]} rotation-z={Math.PI / 2} material={sharedMats.chrome}>
            <cylinderGeometry args={[rimR * 0.16, rimR * 0.16, 0.014, 10]} />
          </mesh>
        </>
      )}
    </group>
  );
}

export const CarModel = forwardRef<CarModelHandle, Props>(function CarModel(
  { color, archetype = "sedan", headlights = false, castShadow = true, detail = true, far = false },
  ref,
) {
  const group = useRef<THREE.Group>(null);
  const wheels = useRef<THREE.Group[]>([]);
  const tailMat = useRef<THREE.MeshStandardMaterial>(null);
  const reverseMat = useRef<THREE.MeshStandardMaterial>(null);
  const blinkLMat = useRef<THREE.MeshStandardMaterial>(null);
  const blinkRMat = useRef<THREE.MeshStandardMaterial>(null);
  const tailSpriteL = useRef<THREE.Sprite>(null);
  const tailSpriteR = useRef<THREE.Sprite>(null);

  const variant = useMemo(() => getVehicleVariant(archetype), [archetype]);
  const glowTex = useMemo(() => getVehicleGlowTexture(), []);
  const contact = useMemo(() => contactShadowTexture(), []);

  const quality = useQuality();
  const lightweight = quality.tier !== "high";
  const timeOfDay = useSettings((s) => s.preferences.timeOfDay);
  const weather = useSettings((s) => s.preferences.weather);
  const lowLight = timeOfDay === "sunset" || timeOfDay === "night" || weather === "rain";

  const paint = useMemo(
    () =>
      lightweight
        ? new THREE.MeshStandardMaterial({
            color,
            metalness: 0.36,
            roughness: 0.19,
            envMapIntensity: 1.55,
          })
        : new THREE.MeshPhysicalMaterial({
            color,
            metalness: 0.25,
            roughness: 0.26,
            clearcoat: 1,
            clearcoatRoughness: 0.04,
            envMapIntensity: 1.48,
            sheen: 0.15,
            sheenRoughness: 0.58,
            sheenColor: new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.25),
          }),
    [color, lightweight],
  );
  useEffect(() => () => paint.dispose(), [paint]);

  const wheelPositions = useMemo<[number, number, number][]>(
    () => [
      [-variant.dims.wheelX, variant.dims.wheelRadius, variant.dims.frontAxleZ],
      [variant.dims.wheelX, variant.dims.wheelRadius, variant.dims.frontAxleZ],
      [-variant.dims.wheelX, variant.dims.wheelRadius, variant.dims.rearAxleZ],
      [variant.dims.wheelX, variant.dims.wheelRadius, variant.dims.rearAxleZ],
    ],
    [variant],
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
      if (tailMat.current) tailMat.current.emissiveIntensity = on ? 4.5 : lowLight ? 1.85 : 1.1;
      const scale = on ? 0.72 : 0.48;
      if (tailSpriteL.current) tailSpriteL.current.scale.set(scale, scale * 0.55, 1);
      if (tailSpriteR.current) tailSpriteR.current.scale.set(scale, scale * 0.55, 1);
    },
    setReverse(on) {
      if (reverseMat.current) reverseMat.current.emissiveIntensity = on ? 3.2 : 0;
    },
    setTurnSignal(dir) {
      if (blinkLMat.current) blinkLMat.current.emissiveIntensity = dir === 1 ? 3.4 : 0;
      if (blinkRMat.current) blinkRMat.current.emissiveIntensity = dir === -1 ? 3.4 : 0;
    },
    get group() {
      return group.current;
    },
  }));

  const d = variant.dims;
  const coronaOpacity = timeOfDay === "night" ? 0.58 : lowLight ? 0.34 : 0.14;

  return (
    <group ref={group}>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.015, 0]} scale={[d.halfWidth * 2.9, d.halfLength * 2.35, 1]}>
        <planeGeometry />
        <meshBasicMaterial map={contact} transparent depthWrite={false} opacity={0.92} />
      </mesh>

      <mesh geometry={variant.body} material={paint} castShadow={castShadow} receiveShadow />
      <mesh geometry={variant.glass} material={lightweight ? sharedMats.glassLite : sharedMats.glass} castShadow={castShadow && !lightweight} />

      {detail && (
        <>
          <mesh geometry={variant.trim} material={sharedMats.trim} />
          <mesh geometry={variant.chrome} material={sharedMats.chrome} />
        </>
      )}

      {!far && (
        <>
          <mesh geometry={variant.headlights} material={sharedMats.headLamp} />
          <mesh geometry={variant.taillights}>
            <meshStandardMaterial
              ref={tailMat}
              color="#2a0204"
              emissive="#d90814"
              emissiveIntensity={lowLight ? 1.85 : 1.1}
              toneMapped={false}
            />
          </mesh>
          <mesh geometry={variant.plate} material={sharedMats.plate} />
          {/* Reverse white lamps & amber corner turn indicators */}
          <mesh position={[0, d.taillightY - 0.08, d.taillightZ]}>
            <boxGeometry args={[0.38, 0.045, 0.025]} />
            <meshStandardMaterial
              ref={reverseMat}
              color="#d8e0e8"
              emissive="#f4f9ff"
              emissiveIntensity={0}
              roughness={0.2}
              toneMapped={false}
            />
          </mesh>
          <mesh position={[d.taillightSpan + 0.08, d.taillightY - 0.02, d.taillightZ + 0.02]}>
            <boxGeometry args={[0.08, 0.06, 0.04]} />
            <meshStandardMaterial
              ref={blinkLMat}
              color="#4f2a06"
              emissive="#ff9f1c"
              emissiveIntensity={0}
              roughness={0.22}
              toneMapped={false}
            />
          </mesh>
          <mesh position={[-(d.taillightSpan + 0.08), d.taillightY - 0.02, d.taillightZ + 0.02]}>
            <boxGeometry args={[0.08, 0.06, 0.04]} />
            <meshStandardMaterial
              ref={blinkRMat}
              color="#4f2a06"
              emissive="#ff9f1c"
              emissiveIntensity={0}
              roughness={0.22}
              toneMapped={false}
            />
          </mesh>

          {/* Subtle GTA-style headlight & brake corona sprites in low-light/sunset */}
          {glowTex && detail && lowLight && (
            <>
              {[-d.headlightSpan, d.headlightSpan].map((x) => (
                <sprite key={`hl-${x}`} position={[x, d.headlightY, d.headlightZ + 0.06]} scale={[0.72, 0.42, 1]}>
                  <spriteMaterial
                    map={glowTex}
                    color="#e9f2ff"
                    transparent
                    opacity={coronaOpacity}
                    blending={THREE.AdditiveBlending}
                    depthWrite={false}
                    toneMapped={false}
                  />
                </sprite>
              ))}
              <sprite
                ref={tailSpriteL}
                position={[-d.taillightSpan, d.taillightY, d.taillightZ - 0.06]}
                scale={[0.48, 0.28, 1]}
              >
                <spriteMaterial
                  map={glowTex}
                  color="#d41214"
                  transparent
                  opacity={coronaOpacity * 0.72}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                  toneMapped={false}
                />
              </sprite>
              <sprite
                ref={tailSpriteR}
                position={[d.taillightSpan, d.taillightY, d.taillightZ - 0.06]}
                scale={[0.48, 0.28, 1]}
              >
                <spriteMaterial
                  map={glowTex}
                  color="#d41214"
                  transparent
                  opacity={coronaOpacity * 0.72}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                  toneMapped={false}
                />
              </sprite>
            </>
          )}
        </>
      )}

      {headlights && (
        <>
          <Headlight x={-d.headlightSpan} y={d.headlightY} z={d.headlightZ} />
          <Headlight x={d.headlightSpan} y={d.headlightY} z={d.headlightZ} />
        </>
      )}

      {wheelPositions.map((p, i) => (
        <group key={i} position={p} ref={(el) => el && (wheels.current[i] = el)}>
          <Wheel
            radius={d.wheelRadius}
            width={d.wheelWidth}
            castShadow={castShadow}
            side={Math.sign(p[0])}
            detail={detail}
          />
        </group>
      ))}
    </group>
  );
});
