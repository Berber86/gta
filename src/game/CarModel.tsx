import { useEffect, useMemo, useRef, forwardRef, useImperativeHandle } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { contactShadowTexture } from "./textures";
import { getVehicleVariant, type VehicleArchetype } from "./vehicles/vehicleVariants";
import { getVehicleGlowTexture } from "./vehicles/vehicleGlow";
import { useSettings } from "./settings/store";
import { useQuality } from "./performance/QualityContext";

export interface CarModelHandle {
  setWheels: (spin: number, steer: number) => void;
  setBrake: (on: boolean) => void;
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
    color: "#0e151a",
    metalness: 0.18,
    roughness: 0.04,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    envMapIntensity: 2.25,
    transparent: true,
    opacity: 0.82,
  }),
  glassLite: new THREE.MeshStandardMaterial({
    color: "#0e151a",
    metalness: 0.36,
    roughness: 0.08,
    envMapIntensity: 1.7,
    transparent: true,
    opacity: 0.84,
  }),
  trim: new THREE.MeshStandardMaterial({ color: "#121417", roughness: 0.55, metalness: 0.25 }),
  chrome: new THREE.MeshStandardMaterial({ color: "#e4e7ec", roughness: 0.15, metalness: 0.96, envMapIntensity: 1.4 }),
  rubber: new THREE.MeshStandardMaterial({ color: "#111214", roughness: 0.94 }),
  rim: new THREE.MeshStandardMaterial({ color: "#c2c6ce", roughness: 0.22, metalness: 0.95, envMapIntensity: 1.3 }),
  headLamp: new THREE.MeshStandardMaterial({
    color: "#f4f7fb",
    emissive: "#e8f2ff",
    emissiveIntensity: 1.55,
    roughness: 0.08,
    metalness: 0.2,
  }),
  plate: new THREE.MeshStandardMaterial({ color: "#efeee8", roughness: 0.45 }),
};

const wheelAlloyCache = new Map<string, THREE.BufferGeometry>();

function wheelAlloyGeometry(radius: number, width: number, side: number): THREE.BufferGeometry {
  const key = `${radius.toFixed(3)}:${width.toFixed(3)}:${side}`;
  const existing = wheelAlloyCache.get(key);
  if (existing) return existing;

  const rimR = radius * 0.68;
  const parts: THREE.BufferGeometry[] = [];

  const torus = new THREE.TorusGeometry(rimR * 0.94, 0.018, 6, 16);
  torus.rotateY(Math.PI / 2);
  torus.translate(side * (width * 0.56), 0, 0);
  parts.push(torus.toNonIndexed());

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spoke = new THREE.BoxGeometry(0.024, rimR * 0.92, 0.032);
    spoke.rotateX(a);
    spoke.translate(side * (width * 0.57), Math.cos(a) * rimR * 0.46, Math.sin(a) * rimR * 0.46);
    parts.push(spoke.toNonIndexed());
  }

  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  torus.dispose();
  merged.computeBoundingSphere();
  wheelAlloyCache.set(key, merged);
  return merged;
}

function Headlight({ x, y, z }: { x: number; y: number; z: number }) {
  const light = useMemo(() => {
    const l = new THREE.SpotLight("#e4ecff", 80, 50, 0.5, 0.65, 1.2);
    l.position.set(x, y, z);
    l.target.position.set(x * 1.6, -0.45, z + 24);
    return l;
  }, [x, y, z]);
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
    () => (detail ? wheelAlloyGeometry(radius, width, side) : null),
    [detail, radius, width, side],
  );
  return (
    <group>
      <mesh rotation-z={Math.PI / 2} material={sharedMats.rubber} castShadow={castShadow}>
        <cylinderGeometry args={[radius, radius, width, detail ? 20 : 14]} />
      </mesh>
      {detail && alloyGeo && (
        <>
          <mesh position={[side * (width * 0.52), 0, 0]} rotation-z={Math.PI / 2} material={sharedMats.trim}>
            <cylinderGeometry args={[rimR, rimR, 0.012, 16]} />
          </mesh>
          <mesh geometry={alloyGeo} material={sharedMats.rim} />
          <mesh position={[side * (width * 0.59), 0, 0]} rotation-z={Math.PI / 2} material={sharedMats.chrome}>
            <cylinderGeometry args={[rimR * 0.23, rimR * 0.23, 0.025, 10]} />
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
            metalness: 0.34,
            roughness: 0.24,
            envMapIntensity: 1.2,
          })
        : new THREE.MeshPhysicalMaterial({
            color,
            metalness: 0.25,
            roughness: 0.3,
            clearcoat: 1,
            clearcoatRoughness: 0.045,
            envMapIntensity: 1.35,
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
      if (tailMat.current) tailMat.current.emissiveIntensity = on ? 8.5 : lowLight ? 3.2 : 1.6;
      const scale = on ? 0.95 : 0.62;
      if (tailSpriteL.current) tailSpriteL.current.scale.set(scale, scale * 0.55, 1);
      if (tailSpriteR.current) tailSpriteR.current.scale.set(scale, scale * 0.55, 1);
    },
    get group() {
      return group.current;
    },
  }));

  const d = variant.dims;
  const coronaOpacity = timeOfDay === "night" ? 0.56 : lowLight ? 0.28 : 0.12;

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
              color="#420404"
              emissive="#ff2424"
              emissiveIntensity={lowLight ? 3.2 : 1.6}
              toneMapped={false}
            />
          </mesh>
          <mesh geometry={variant.plate} material={sharedMats.plate} />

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
                scale={[0.62, 0.35, 1]}
              >
                <spriteMaterial
                  map={glowTex}
                  color="#ff2e22"
                  transparent
                  opacity={coronaOpacity * 0.95}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                  toneMapped={false}
                />
              </sprite>
              <sprite
                ref={tailSpriteR}
                position={[d.taillightSpan, d.taillightY, d.taillightZ - 0.06]}
                scale={[0.62, 0.35, 1]}
              >
                <spriteMaterial
                  map={glowTex}
                  color="#ff2e22"
                  transparent
                  opacity={coronaOpacity * 0.95}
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
