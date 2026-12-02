import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import {
  BEACH_STRUCTURES,
  CAPE_LIGHTHOUSE,
  COUNTRY_BARN,
  COUNTRYSIDE_SCENIC_CARS,
  EMERALD_LAKE,
  ESTATE_STRUCTURES,
  RESERVE_STRUCTURES,
} from "./countryside";
import { billboardTexture, rng, stoneStuccoTexture } from "../textures";
import { getVehicleVariant, getWheelAlloyGeometry } from "../vehicles/vehicleVariants";
import { createNpcRig, type NpcRig } from "../cityLife/npcRig";
import { getNpcTextureAtlas } from "../cityLife/npcTextures";
import { stridePhase } from "../cityLife/anatomy";
import type { Pedestrian } from "../cityLife/pedestrians";
import { getAtmosphere, normalizedDirection } from "../graphics/atmosphere";
import { focusPosition, useGame } from "../store";
import { useSettings } from "../settings/store";
import { useQuality } from "../performance/QualityContext";

/* ------------------------------------------- Custom Architectural Meshes */

/** Classic two-slope American Gambrel Barn Roof extruded along X (ridge along Z or X). */
function createGambrelRoofGeometry(depthX: number, widthZ: number, lowerRise = 2.05, upperRise = 3.35): THREE.BufferGeometry {
  const hw = widthZ / 2;
  const kneeW = hw * 0.62;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(kneeW, lowerRise);
  shape.lineTo(0, upperRise);
  shape.lineTo(-kneeW, lowerRise);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: depthX, bevelEnabled: false, steps: 1 });
  geo.translate(0, 0, -depthX / 2);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Pitched triangular gable roof extruded along X. */
function createPitchedRoofGeometry(lengthX: number, spanZ: number, rise: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-spanZ / 2, 0);
  shape.lineTo(spanZ / 2, 0);
  shape.lineTo(0, rise);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: lengthX, bevelEnabled: false, steps: 1 });
  geo.translate(0, 0, -lengthX / 2);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/* --------------------- Shared Scenic Parked Cars (Cape, Estates & Lake) */

type ScenicCarSpec = (typeof COUNTRYSIDE_SCENIC_CARS)[number];

export function ScenicParkedCarsLayer({ cars = COUNTRYSIDE_SCENIC_CARS as readonly ScenicCarSpec[] }: { cars?: readonly ScenicCarSpec[] }) {
  const quality = useQuality();
  const wheelTireGeo = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 14);
    g.rotateZ(Math.PI / 2);
    return g;
  }, []);
  const wheelRimL = useMemo(() => getWheelAlloyGeometry(0.34, 0.24, -1), []);
  const wheelRimR = useMemo(() => getWheelAlloyGeometry(0.34, 0.24, 1), []);

  useEffect(() => () => wheelTireGeo.dispose(), [wheelTireGeo]);

  return (
    <group>
      {cars.map((car, idx) => {
        const variant = getVehicleVariant(car.archetype);
        const { dims } = variant;
        return (
          <group key={idx} position={[car.x, 0.038, car.z]} rotation-y={car.yaw}>
            <mesh geometry={variant.body} castShadow={quality.tier !== "low"} receiveShadow>
              <meshPhysicalMaterial
                color={car.color}
                metalness={0.24}
                roughness={0.27}
                clearcoat={1}
                clearcoatRoughness={0.05}
              />
            </mesh>
            <mesh geometry={variant.glass}>
              <meshStandardMaterial color="#0b131a" metalness={0.35} roughness={0.08} transparent opacity={0.88} />
            </mesh>
            <mesh geometry={variant.trim}>
              <meshStandardMaterial color="#181a1d" roughness={0.6} />
            </mesh>
            <mesh geometry={variant.chrome}>
              <meshStandardMaterial color="#dfe4eb" metalness={0.92} roughness={0.18} />
            </mesh>
            <mesh geometry={variant.headlights}>
              <meshStandardMaterial color="#edf2f7" emissive="#cdd8e8" emissiveIntensity={0.15} />
            </mesh>
            <mesh geometry={variant.taillights}>
              <meshStandardMaterial color="#6e0e0e" emissive="#a81818" emissiveIntensity={0.22} />
            </mesh>
            <mesh geometry={variant.plate}>
              <meshStandardMaterial color="#f0efe8" roughness={0.5} />
            </mesh>
            {[dims.frontAxleZ, dims.rearAxleZ].flatMap((az) =>
              [-1, 1].map((side) => (
                <group key={`${az}-${side}`} position={[side * dims.wheelX, dims.wheelRadius, az]}>
                  <mesh geometry={wheelTireGeo}>
                    <meshStandardMaterial color="#151618" roughness={0.9} />
                  </mesh>
                  <mesh geometry={side < 0 ? wheelRimL : wheelRimR}>
                    <meshStandardMaterial color="#c8cdd6" metalness={0.88} roughness={0.24} />
                  </mesh>
                </group>
              )),
            )}
          </group>
        );
      })}
    </group>
  );
}

/* ----------- LOCATION #2 EXTRAS: Cape Sunset Café, Bollards & Foghorns */

export function CapeSunsetOverlookDetails({
  windowEmission,
  lampEmissive,
}: {
  windowEmission: number;
  lampEmissive: number;
}) {
  const stucco = useMemo(() => stoneStuccoTexture(), []);
  const cafeRoofGeo = useMemo(() => createPitchedRoofGeometry(5.8, 7.0, 1.55), []);
  const cafeSign = useMemo(
    () => billboardTexture(["CAPE OVERLOOK CAFÉ", "КОФЕ · СУВЕНИРЫ · ВИД"], "#fff4dd", "#7d3526"),
    [],
  );
  const heritagePlaque = useMemo(
    () => billboardTexture(["МАЯК МЫСА ЗАКАТА", "ОСНОВАН В 1894 ГОДУ"], "#2a3338", "#e8d29c"),
    [],
  );

  useEffect(
    () => () => {
      cafeRoofGeo.dispose();
      cafeSign.dispose();
      heritagePlaque.dispose();
    },
    [cafeRoofGeo, cafeSign, heritagePlaque],
  );

  return (
    <group>
      {/* Cliffside Espresso & Souvenir Pavilion beside Lighthouse Parking (-271.5, -511) */}
      <group position={[BEACH_STRUCTURES.capeCafe.x, 0.04, BEACH_STRUCTURES.capeCafe.z]}>
        <mesh position={[0, 0.1, 0]} receiveShadow castShadow>
          <boxGeometry args={[7.2, 0.2, 8.6]} />
          <meshStandardMaterial color="#cfc6b4" map={stucco} roughness={0.88} />
        </mesh>
        <mesh position={[0, 1.55, 0]} castShadow receiveShadow>
          <boxGeometry args={[5.2, 2.7, 6.4]} />
          <meshStandardMaterial color="#eee6d6" map={stucco} roughness={0.82} />
        </mesh>
        <mesh position={[0, 2.9, 0]} geometry={cafeRoofGeo} castShadow>
          <meshStandardMaterial color="#9e4833" roughness={0.84} />
        </mesh>
        {/* Warm espresso counter window facing Parking Bay (+X) */}
        <mesh position={[2.62, 1.48, 0]} rotation-y={Math.PI / 2}>
          <planeGeometry args={[3.6, 1.25]} />
          <meshStandardMaterial
            color="#2c4452"
            emissive="#ffc77d"
            emissiveIntensity={0.35 + windowEmission * 0.95}
            roughness={0.22}
          />
        </mesh>
        <mesh position={[3.05, 2.28, 0]} rotation-z={-0.3} castShadow>
          <boxGeometry args={[1.05, 0.08, 4.4]} />
          <meshStandardMaterial color="#b34432" roughness={0.76} />
        </mesh>
        <mesh position={[2.64, 2.52, 0]} rotation-y={Math.PI / 2}>
          <planeGeometry args={[4.2, 0.62]} />
          <meshStandardMaterial map={cafeSign} roughness={0.62} />
        </mesh>
        {/* Oceanview Bistro Tables & Umbrellas on West Terrace */}
        {[-2.1, 2.1].map((tz) => (
          <group key={tz} position={[-3.35, 0.2, tz]}>
            <mesh position={[0, 0.38, 0]} castShadow>
              <cylinderGeometry args={[0.55, 0.55, 0.07, 12]} />
              <meshStandardMaterial color="#8f6440" roughness={0.8} />
            </mesh>
            <mesh position={[0, 1.12, 0]}>
              <cylinderGeometry args={[0.035, 0.04, 1.75, 6]} />
              <meshStandardMaterial color="#ded7c8" roughness={0.7} />
            </mesh>
            <mesh position={[0, 2.0, 0]} castShadow>
              <coneGeometry args={[1.15, 0.38, 8]} />
              <meshStandardMaterial color="#c44735" roughness={0.76} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Illuminated Stone Bollards lining the Paved Lighthouse Approach Ramp */}
      {[-268, -275, -282].flatMap((bx) =>
        [-3.55, 3.55].map((rz) => {
          const t = Math.max(0, Math.min(1, (-266 - bx) / 21));
          const by = 0.04 + t * t * (3 - 2 * t) * (CAPE_LIGHTHOUSE.terraceY - 0.04);
          return (
            <group key={`${bx}-${rz}`} position={[bx, by + 0.55, -525.5 + rz]}>
              <mesh position={[0, 0.32, 0]} castShadow>
                <cylinderGeometry args={[0.11, 0.13, 0.64, 8]} />
                <meshStandardMaterial color="#42494d" metalness={0.45} roughness={0.55} />
              </mesh>
              <mesh position={[0, 0.7, 0]}>
                <sphereGeometry args={[0.14, 8, 6]} />
                <meshStandardMaterial
                  color="#fff1cf"
                  emissive="#ffba59"
                  emissiveIntensity={0.55 + lampEmissive * 1.65}
                />
              </mesh>
            </group>
          );
        }),
      )}

      {/* Bronze Maritime Sundial Pedestal & Historical Plaque on Lighthouse Terrace */}
      <group position={[CAPE_LIGHTHOUSE.x + 8.8, CAPE_LIGHTHOUSE.terraceY, CAPE_LIGHTHOUSE.z + 5.2]}>
        <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.42, 0.54, 1.04, 10]} />
          <meshStandardMaterial color="#878073" map={stucco} roughness={0.88} />
        </mesh>
        <mesh position={[0, 1.06, 0]}>
          <cylinderGeometry args={[0.46, 0.46, 0.06, 16]} />
          <meshStandardMaterial color="#cfa048" metalness={0.76} roughness={0.26} />
        </mesh>
        <mesh position={[0, 1.24, 0]} rotation={[0, 0.4, 0.55]}>
          <boxGeometry args={[0.32, 0.34, 0.03]} />
          <meshStandardMaterial color="#cfa048" metalness={0.78} roughness={0.24} />
        </mesh>
        {/* Historical Monument Plaque */}
        <mesh position={[1.45, 0.72, 0]} rotation={[0, 0.45, -0.25]} castShadow>
          <boxGeometry args={[0.1, 0.68, 1.25]} />
          <meshStandardMaterial map={heritagePlaque} roughness={0.62} />
        </mesh>
      </group>

      {/* Twin Vintage Brass Coastal Foghorn Trumpets on Western Cliff Parapet */}
      <group position={[CAPE_LIGHTHOUSE.x - 18.4, CAPE_LIGHTHOUSE.terraceY, CAPE_LIGHTHOUSE.z - 6.8]}>
        <mesh position={[0, 0.42, 0]} castShadow>
          <boxGeometry args={[1.1, 0.84, 1.4]} />
          <meshStandardMaterial color="#7d7669" map={stucco} roughness={0.9} />
        </mesh>
        {[-0.36, 0.36].map((fz) => (
          <mesh key={fz} position={[-0.55, 1.08, fz]} rotation-z={Math.PI / 2 + 0.08} castShadow>
            <coneGeometry args={[0.28, 1.35, 12, 1, true]} />
            <meshStandardMaterial color="#cca046" side={THREE.DoubleSide} metalness={0.74} roughness={0.28} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/* ----- LOCATION #3 OVERHAUL: Winery, Gambrel Barn, Horses & Balloons */

export function SunnyHillsWineryAndRanch({
  windowEmission,
  lampEmissive,
}: {
  windowEmission: number;
  lampEmissive: number;
}) {
  const trottingHorseRef = useRef<THREE.Group>(null);
  const grazingNeckRefs = useRef<Array<THREE.Group | null>>([]);
  const balloonRefs = useRef<Array<THREE.Group | null>>([]);
  const burnerRefs = useRef<Array<THREE.Mesh | null>>([]);

  const stucco = useMemo(() => stoneStuccoTexture(), []);
  const gambrelGeo = useMemo(() => createGambrelRoofGeometry(COUNTRY_BARN.depth + 0.9, COUNTRY_BARN.width + 1.0, 2.0, 3.45), []);
  const wineryRoofGeo = useMemo(() => createPitchedRoofGeometry(10.8, 8.4, 2.15), []);

  const ranchArchSign = useMemo(
    () => billboardTexture(["СОЛНЕЧНЫЕ ХОЛМЫ", "RANCH · VINEYARD · ESTATES"], "#f6eedb", "#3a5934"),
    [],
  );
  const winerySign = useMemo(
    () => billboardTexture(["ВИНОДЕЛЬНЯ «СОЛНЕЧНЫЙ СКЛОН»", "ДЕГУСТАЦИЯ · ПОГРЕБ"], "#f9f1df", "#6b2632"),
    [],
  );
  const farmstandSign = useMemo(
    () => billboardTexture(["ФЕРМЕРСКАЯ ЛАВКА", "СВЕЖИЕ ФРУКТЫ · МЁД · СЫР"], "#fff6e0", "#2f663b"),
    [],
  );

  useEffect(
    () => () => {
      gambrelGeo.dispose();
      wineryRoofGeo.dispose();
      ranchArchSign.dispose();
      winerySign.dispose();
      farmstandSign.dispose();
    },
    [gambrelGeo, wineryRoofGeo, ranchArchSign, winerySign, farmstandSign],
  );

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    // Trotting chestnut horse circling smoothly inside the paddock
    if (trottingHorseRef.current) {
      const a = t * 0.58;
      const rx = 5.6;
      const rz = 4.1;
      const hx = Math.cos(a) * rx;
      const hz = Math.sin(a) * rz;
      const dx = -Math.sin(a) * rx;
      const dz = Math.cos(a) * rz;
      trottingHorseRef.current.position.set(hx, Math.abs(Math.sin(t * 4.6)) * 0.11, hz);
      trottingHorseRef.current.rotation.y = Math.atan2(dx, dz);
    }
    // Grazing horses gently lowering and raising their necks
    grazingNeckRefs.current.forEach((n, idx) => {
      if (n) {
        n.rotation.x = 0.55 + Math.sin(t * 1.1 + idx * 2.1) * 0.35;
      }
    });
    // Hot-air balloons bobbing serenely over the Sunny Hills horizon + periodic burner glow
    balloonRefs.current.forEach((b, idx) => {
      if (!b) return;
      b.position.y = (idx === 0 ? 48 : 62) + Math.sin(t * 0.35 + idx * 1.9) * 2.8;
      b.position.z = (idx === 0 ? -155 : -215) + Math.cos(t * 0.18 + idx * 1.4) * 14;
      b.rotation.y = t * 0.08 * (idx === 0 ? 1 : -1);
    });
    burnerRefs.current.forEach((f, idx) => {
      if (!f) return;
      const pulse = Math.max(0, Math.sin(t * 1.4 + idx * 2.5));
      f.visible = pulse > 0.35;
      f.scale.setScalar(0.75 + pulse * 0.55);
    });
  });

  const cx = ESTATE_STRUCTURES.corral.x;
  const cz = ESTATE_STRUCTURES.corral.z;
  const chx = ESTATE_STRUCTURES.corral.halfX;
  const chz = ESTATE_STRUCTURES.corral.halfZ;

  return (
    <group>
      {/* 1. Monumental Timber & Stone Ranch Entrance Archway (263.5, -165) */}
      <group position={[263.5, 0, -165]}>
        {[-4.3, 4.3].map((pz) => (
          <group key={pz} position={[0, 0, pz]}>
            <mesh position={[0, 0.7, 0]} castShadow receiveShadow>
              <boxGeometry args={[1.15, 1.4, 1.15]} />
              <meshStandardMaterial color="#8f8678" map={stucco} roughness={0.9} />
            </mesh>
            <mesh position={[0, 3.25, 0]} castShadow>
              <cylinderGeometry args={[0.2, 0.24, 4.4, 8]} />
              <meshStandardMaterial color="#6b4b32" roughness={0.86} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 5.15, 0]} rotation-x={Math.PI / 2} castShadow>
          <cylinderGeometry args={[0.22, 0.22, 9.6, 8]} />
          <meshStandardMaterial color="#6b4b32" roughness={0.86} />
        </mesh>
        <mesh position={[0, 4.55, 0]} castShadow>
          <boxGeometry args={[0.26, 1.12, 7.2]} />
          <meshStandardMaterial color="#3a5934" roughness={0.78} />
        </mesh>
        <mesh position={[-0.15, 4.55, 0]} rotation-y={-Math.PI / 2}>
          <planeGeometry args={[6.8, 0.96]} />
          <meshStandardMaterial map={ranchArchSign} roughness={0.65} />
        </mesh>
        <mesh position={[0.15, 4.55, 0]} rotation-y={Math.PI / 2}>
          <planeGeometry args={[6.8, 0.96]} />
          <meshStandardMaterial map={ranchArchSign} roughness={0.65} />
        </mesh>
      </group>

      {/* 2. Authentic Gambrel Barn Roof, Cupola, Weathervane, Hay Bales & Farm Tractor */}
      <group position={[COUNTRY_BARN.x, 0, COUNTRY_BARN.z]}>
        <mesh position={[0, 6.4, 0]} geometry={gambrelGeo} castShadow>
          <meshStandardMaterial color="#463d37" roughness={0.88} />
        </mesh>
        {/* White barn corner boards & X-buck door crossbars */}
        {[-1, 1].map((d) => (
          <mesh key={d} position={[-COUNTRY_BARN.depth / 2 - 0.08, 2.2, 0]} rotation={[d * 0.76, -Math.PI / 2, 0]}>
            <planeGeometry args={[5.1, 0.18]} />
            <meshStandardMaterial color="#f2ede2" roughness={0.8} />
          </mesh>
        ))}
        {/* Rooftop Louvered Barn Cupola & Weathervane */}
        <mesh position={[0, 10.15, 0]} castShadow>
          <boxGeometry args={[1.85, 1.45, 1.85]} />
          <meshStandardMaterial color="#9b3428" roughness={0.84} />
        </mesh>
        <mesh position={[0, 11.25, 0]} rotation-y={Math.PI / 4} castShadow>
          <coneGeometry args={[1.55, 0.85, 4]} />
          <meshStandardMaterial color="#463d37" roughness={0.88} />
        </mesh>
        <mesh position={[0, 12.05, 0]}>
          <cylinderGeometry args={[0.03, 0.04, 0.95, 6]} />
          <meshStandardMaterial color="#272b2f" metalness={0.65} roughness={0.35} />
        </mesh>
        {/* Golden Round Hay Bales stacked beside the Red Barn */}
        {[
          [-3.2, -9.2, 0.65],
          [-1.5, -9.4, 0.65],
          [-2.35, -9.3, 1.82],
          [1.2, -9.1, 0.65],
        ].map(([hx, hz, hy], idx) => (
          <mesh key={idx} position={[hx, hy, hz]} rotation-z={Math.PI / 2} castShadow receiveShadow>
            <cylinderGeometry args={[0.65, 0.65, 1.35, 14]} />
            <meshStandardMaterial color="#d8b25c" roughness={0.94} />
          </mesh>
        ))}
      </group>

      {/* Sculpted Green & Yellow Country Farm Tractor (305, -134) */}
      <group position={[ESTATE_STRUCTURES.tractor.x, 0, ESTATE_STRUCTURES.tractor.z]} rotation-y={-0.35}>
        {/* Engine hood & cab body */}
        <mesh position={[0, 1.05, 0.45]} castShadow>
          <boxGeometry args={[1.25, 0.95, 2.2]} />
          <meshStandardMaterial color="#2d7a3e" metalness={0.28} roughness={0.42} />
        </mesh>
        {/* Sun canopy & vertical exhaust stack */}
        <mesh position={[0, 2.25, -0.45]} castShadow>
          <boxGeometry args={[1.55, 0.12, 1.65]} />
          <meshStandardMaterial color="#e8b838" roughness={0.5} />
        </mesh>
        {[
          [-0.65, -1.15],
          [0.65, -1.15],
          [-0.65, 0.2],
          [0.65, 0.2],
        ].map(([px, pz], idx) => (
          <mesh key={idx} position={[px, 1.65, pz]}>
            <cylinderGeometry args={[0.04, 0.04, 1.15, 6]} />
            <meshStandardMaterial color="#25282c" metalness={0.5} roughness={0.45} />
          </mesh>
        ))}
        <mesh position={[0.45, 1.85, 0.95]}>
          <cylinderGeometry args={[0.055, 0.065, 1.1, 8]} />
          <meshStandardMaterial color="#272b30" metalness={0.6} roughness={0.4} />
        </mesh>
        {/* Oversized Rear Lug Wheels + Smaller Front Wheels */}
        {[-0.92, 0.92].map((wx) => (
          <group key={wx}>
            <mesh position={[wx, 0.78, -0.68]} rotation-z={Math.PI / 2} castShadow>
              <cylinderGeometry args={[0.78, 0.78, 0.42, 16]} />
              <meshStandardMaterial color="#1d1f21" roughness={0.92} />
            </mesh>
            <mesh position={[wx * 1.02, 0.78, -0.68]} rotation-z={Math.PI / 2}>
              <cylinderGeometry args={[0.44, 0.44, 0.44, 12]} />
              <meshStandardMaterial color="#e8b838" roughness={0.45} />
            </mesh>
            <mesh position={[wx * 0.85, 0.44, 1.25]} rotation-z={Math.PI / 2} castShadow>
              <cylinderGeometry args={[0.44, 0.44, 0.26, 14]} />
              <meshStandardMaterial color="#1d1f21" roughness={0.92} />
            </mesh>
          </group>
        ))}
      </group>

      {/* 3. Tuscan Stone Winery Tasting Pavilion, Barrel Cellar & Grape Pergola (292, -168) */}
      <group position={[ESTATE_STRUCTURES.winery.x, 0, ESTATE_STRUCTURES.winery.z]}>
        <mesh position={[0, 2.15, 0]} castShadow receiveShadow>
          <boxGeometry args={[10.2, 4.3, 7.8]} />
          <meshStandardMaterial color="#e8dcc6" map={stucco} roughness={0.85} />
        </mesh>
        <mesh position={[0, 4.3, 0]} geometry={wineryRoofGeo} castShadow>
          <meshStandardMaterial color="#9e4932" roughness={0.84} />
        </mesh>
        {/* Arched dark oak tasting cellar doorway & glowing mullioned windows */}
        <mesh position={[-5.12, 1.38, 0]} rotation-y={-Math.PI / 2}>
          <planeGeometry args={[1.85, 2.65]} />
          <meshStandardMaterial color="#593922" roughness={0.78} />
        </mesh>
        {[-2.4, 2.4].map((wz) => (
          <mesh key={wz} position={[-5.12, 2.1, wz]} rotation-y={-Math.PI / 2}>
            <planeGeometry args={[1.45, 1.45]} />
            <meshStandardMaterial
              color="#344a57"
              emissive="#ffc57a"
              emissiveIntensity={0.22 + windowEmission * 0.9}
              roughness={0.25}
            />
          </mesh>
        ))}
        <mesh position={[-5.14, 3.45, 0]} rotation-y={-Math.PI / 2}>
          <planeGeometry args={[5.8, 0.78]} />
          <meshStandardMaterial map={winerySign} roughness={0.62} />
        </mesh>

        {/* Grape-Arbor Tasting Pergola Patio on West Forecourt (-7.8, 0) */}
        <group position={[-7.6, 0, 0]}>
          <mesh position={[0, 0.05, 0]} receiveShadow>
            <boxGeometry args={[4.8, 0.1, 7.4]} />
            <meshStandardMaterial color="#cfc4b0" map={stucco} roughness={0.88} />
          </mesh>
          {[
            [-2.1, -3.3],
            [-2.1, 3.3],
            [2.1, -3.3],
            [2.1, 3.3],
          ].map(([px, pz], idx) => (
            <mesh key={idx} position={[px, 1.48, pz]} castShadow>
              <boxGeometry args={[0.18, 2.96, 0.18]} />
              <meshStandardMaterial color="#6b4b32" roughness={0.86} />
            </mesh>
          ))}
          {[-2.8, -1.4, 0, 1.4, 2.8].map((rz) => (
            <mesh key={rz} position={[0, 2.95, rz]} castShadow>
              <boxGeometry args={[4.8, 0.12, 0.14]} />
              <meshStandardMaterial color="#7a573b" roughness={0.85} />
            </mesh>
          ))}
          {/* Warm string bulbs & stacked French oak wine barrels */}
          {[-2.0, 0, 2.0].map((bz) => (
            <mesh key={bz} position={[0, 2.82, bz]}>
              <sphereGeometry args={[0.09, 8, 6]} />
              <meshStandardMaterial
                color="#fff0c8"
                emissive="#ffb449"
                emissiveIntensity={0.65 + lampEmissive * 1.7}
              />
            </mesh>
          ))}
          {[-2.4, -1.4].map((bz, idx) => (
            <mesh key={idx} position={[1.7, 0.45, bz]} rotation-z={Math.PI / 2} castShadow>
              <cylinderGeometry args={[0.38, 0.34, 0.88, 12]} />
              <meshStandardMaterial color="#7d5233" roughness={0.8} />
            </mesh>
          ))}
        </group>
      </group>

      {/* 4. Roadside Country Farmstand Market (266, -152) */}
      <group position={[ESTATE_STRUCTURES.farmstand.x, 0, ESTATE_STRUCTURES.farmstand.z]}>
        <mesh position={[0, 0.08, 0]} receiveShadow>
          <boxGeometry args={[4.2, 0.16, 6.2]} />
          <meshStandardMaterial color="#b89c74" roughness={0.88} />
        </mesh>
        {[
          [-1.7, -2.7],
          [-1.7, 2.7],
          [1.7, -2.7],
          [1.7, 2.7],
        ].map(([px, pz], idx) => (
          <mesh key={idx} position={[px, 1.35, pz]} castShadow>
            <cylinderGeometry args={[0.09, 0.1, 2.7, 8]} />
            <meshStandardMaterial color="#6e4e34" roughness={0.86} />
          </mesh>
        ))}
        <mesh position={[0, 2.75, 0]} rotation-z={0.14} castShadow>
          <boxGeometry args={[4.4, 0.14, 6.4]} />
          <meshStandardMaterial color="#2f6b3d" roughness={0.78} />
        </mesh>
        <mesh position={[-1.82, 2.38, 0]} rotation-y={-Math.PI / 2}>
          <planeGeometry args={[4.8, 0.66]} />
          <meshStandardMaterial map={farmstandSign} roughness={0.64} />
        </mesh>
        {/* Tilted wooden produce tables with red apples, oranges & pumpkins */}
        {[-1.6, 0, 1.6].map((cz, idx) => (
          <group key={cz} position={[-0.45, 0.72, cz]}>
            <mesh rotation-z={0.22} castShadow>
              <boxGeometry args={[1.35, 0.18, 1.25]} />
              <meshStandardMaterial color="#8f6743" roughness={0.85} />
            </mesh>
            <mesh position={[0, 0.16, 0]} rotation-z={0.22}>
              <boxGeometry args={[1.15, 0.14, 1.05]} />
              <meshStandardMaterial
                color={idx === 0 ? "#d93d2e" : idx === 1 ? "#eb8f28" : "#d9b23b"}
                roughness={0.65}
              />
            </mesh>
          </group>
        ))}
      </group>

      {/* 5. Fenced Equestrian Horse Paddock & 3 Animated Horses (286, -142) */}
      <group position={[cx, 0, cz]}>
        {/* White-painted Ranch Post-and-Rail Corral Enclosure */}
        {[-chz, chz].map((rz) => (
          <group key={`hz-${rz}`} position={[0, 0, rz]}>
            {[0.45, 0.92].map((ry) => (
              <mesh key={ry} position={[0, ry, 0]} castShadow>
                <boxGeometry args={[chx * 2, 0.09, 0.08]} />
                <meshStandardMaterial color="#f0ebe0" roughness={0.8} />
              </mesh>
            ))}
          </group>
        ))}
        {[-chx, chx].map((rx) => (
          <group key={`hx-${rx}`} position={[rx, 0, 0]}>
            {[0.45, 0.92].map((ry) => (
              <mesh key={ry} position={[0, ry, 0]} castShadow>
                <boxGeometry args={[0.08, 0.09, chz * 2]} />
                <meshStandardMaterial color="#f0ebe0" roughness={0.8} />
              </mesh>
            ))}
          </group>
        ))}
        {[
          [-chx, -chz],
          [0, -chz],
          [chx, -chz],
          [-chx, 0],
          [chx, 0],
          [-chx, chz],
          [0, chz],
          [chx, chz],
        ].map(([px, pz], idx) => (
          <mesh key={idx} position={[px, 0.58, pz]} castShadow>
            <boxGeometry args={[0.15, 1.16, 0.15]} />
            <meshStandardMaterial color="#eae4d7" roughness={0.82} />
          </mesh>
        ))}

        {/* Water trough inside corral */}
        <mesh position={[-chx + 1.8, 0.32, -chz + 1.4]} castShadow>
          <boxGeometry args={[2.1, 0.64, 0.95]} />
          <meshStandardMaterial color="#7d848a" metalness={0.45} roughness={0.5} />
        </mesh>

        {/* Two Grazing Horses (Bay & Dapple-White) */}
        {[
          { x: -3.2, z: 1.8, yaw: 0.7, coat: "#6e4228", mane: "#241913" },
          { x: 2.8, z: -2.2, yaw: -1.1, coat: "#ebe7de", mane: "#cfc7b8" },
        ].map((h, idx) => (
          <group key={idx} position={[h.x, 0, h.z]} rotation-y={h.yaw}>
            <mesh position={[0, 1.12, 0]} rotation-x={Math.PI / 2} castShadow>
              <capsuleGeometry args={[0.36, 1.05, 5, 10]} />
              <meshStandardMaterial color={h.coat} roughness={0.75} />
            </mesh>
            {[
              [-0.2, -0.45],
              [0.2, -0.45],
              [-0.2, 0.45],
              [0.2, 0.45],
            ].map(([lx, lz], lIdx) => (
              <mesh key={lIdx} position={[lx, 0.52, lz]} castShadow>
                <cylinderGeometry args={[0.065, 0.05, 1.04, 6]} />
                <meshStandardMaterial color={h.coat} roughness={0.78} />
              </mesh>
            ))}
            <group
              ref={(el) => { grazingNeckRefs.current[idx] = el; }}
              position={[0, 1.28, 0.58]}
            >
              <mesh position={[0, 0.28, 0.18]} rotation-x={0.45} castShadow>
                <capsuleGeometry args={[0.16, 0.55, 4, 8]} />
                <meshStandardMaterial color={h.coat} roughness={0.75} />
              </mesh>
              <mesh position={[0, 0.52, 0.48]} rotation-x={1.25} castShadow>
                <capsuleGeometry args={[0.12, 0.34, 4, 8]} />
                <meshStandardMaterial color={h.coat} roughness={0.75} />
              </mesh>
            </group>
            {/* Tail */}
            <mesh position={[0, 0.92, -0.78]} rotation-x={-0.28}>
              <capsuleGeometry args={[0.06, 0.52, 4, 6]} />
              <meshStandardMaterial color={h.mane} roughness={0.85} />
            </mesh>
          </group>
        ))}

        {/* Trotting Chestnut Horse circling the Corral */}
        <group ref={trottingHorseRef}>
          <mesh position={[0, 1.14, 0]} rotation-x={Math.PI / 2} castShadow>
            <capsuleGeometry args={[0.36, 1.05, 5, 10]} />
            <meshStandardMaterial color="#9c522d" roughness={0.72} />
          </mesh>
          {[
            [-0.2, -0.45],
            [0.2, -0.45],
            [-0.2, 0.45],
            [0.2, 0.45],
          ].map(([lx, lz], lIdx) => (
            <mesh key={lIdx} position={[lx, 0.52, lz]} castShadow>
              <cylinderGeometry args={[0.065, 0.05, 1.04, 6]} />
              <meshStandardMaterial color="#9c522d" roughness={0.76} />
            </mesh>
          ))}
          <mesh position={[0, 1.56, 0.65]} rotation-x={0.42} castShadow>
            <capsuleGeometry args={[0.16, 0.55, 4, 8]} />
            <meshStandardMaterial color="#9c522d" roughness={0.72} />
          </mesh>
          <mesh position={[0, 1.82, 0.95]} rotation-x={1.25} castShadow>
            <capsuleGeometry args={[0.12, 0.34, 4, 8]} />
            <meshStandardMaterial color="#9c522d" roughness={0.72} />
          </mesh>
        </group>
      </group>

      {/* 6. Two Colorful Hot-Air Balloons drifting high over Sunny Hills Horizon */}
      {[
        { x: 392, y: 48, z: -155, main: "#e3563e", band: "#f5be41" },
        { x: 418, y: 62, z: -215, main: "#2a8ea8", band: "#f4ede0" },
      ].map((b, idx) => (
        <group
          key={idx}
          ref={(el) => { balloonRefs.current[idx] = el; }}
          position={[b.x, b.y, b.z]}
        >
          {/* Balloon envelope + equatorial accent stripe */}
          <mesh position={[0, 4.8, 0]} scale={[1, 1.24, 1]}>
            <sphereGeometry args={[5.2, 18, 14]} />
            <meshStandardMaterial color={b.main} roughness={0.68} />
          </mesh>
          <mesh position={[0, 4.8, 0]}>
            <cylinderGeometry args={[5.24, 5.1, 1.65, 18, 1, true]} />
            <meshStandardMaterial color={b.band} side={THREE.DoubleSide} roughness={0.68} />
          </mesh>
          <mesh position={[0, -0.2, 0]}>
            <cylinderGeometry args={[2.1, 1.0, 2.2, 12]} />
            <meshStandardMaterial color={b.main} roughness={0.72} />
          </mesh>
          {/* Periodic Golden Burner Flame */}
          <mesh ref={(el) => { burnerRefs.current[idx] = el; }} position={[0, -1.65, 0]}>
            <sphereGeometry args={[0.55, 8, 8]} />
            <meshBasicMaterial color="#ffbb48" />
          </mesh>
          {/* Woven wicker gondola basket */}
          <mesh position={[0, -3.1, 0]}>
            <boxGeometry args={[1.65, 1.35, 1.65]} />
            <meshStandardMaterial color="#8c6239" roughness={0.9} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* ----- LOCATION #4 OVERHAUL: Rippling Lake, Waterfall, Gazebo & Deer */

const LAKE_VERTEX = `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const LAKE_FRAGMENT = `
  uniform float uTime;
  uniform vec3 uDeepColor;
  uniform vec3 uShoreColor;
  uniform vec3 uSkyColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vec2 centered = (vUv - 0.5) * 2.0;
    float radial = length(centered);
    float depthT = clamp(1.0 - radial, 0.0, 1.0);

    vec3 base = mix(uShoreColor, uDeepColor, smoothstep(0.05, 0.72, depthT));

    // Gentle mountain-breeze concentric & cross ripples
    float r1 = sin(vWorldPos.x * 0.85 + uTime * 1.55) * cos(vWorldPos.z * 0.72 - uTime * 1.15);
    float r2 = sin((vWorldPos.x - vWorldPos.z) * 1.35 + uTime * 2.1) * 0.5;
    vec3 N = normalize(vec3((r1 + r2) * 0.065, 1.0, (r1 - r2) * 0.065));
    vec3 V = normalize(cameraPosition - vWorldPos);

    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
    vec3 col = mix(base, uSkyColor, clamp(fresnel * 0.58, 0.0, 0.62));

    // Sun sparkle on alpine lake ripples
    vec3 R = reflect(-V, N);
    float spec = pow(max(dot(R, uSunDir), 0.0), 90.0);
    col += uSunColor * spec * 0.95;

    // Subtle shoreline reed foam ring
    float shoreRing = smoothstep(0.90, 0.985, radial) * 0.35;
    col = mix(col, vec3(0.88, 0.95, 0.94), shoreRing);

    float alpha = 1.0 - smoothstep(0.96, 1.0, radial);
    gl_FragColor = vec4(col, alpha * 0.96);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Vertical water-streak sheet for the waterfall: opaque in the middle, feathered
 * at the edges and misty at the foot, with soft sinuous rivulets. The alpha map
 * scrolls downward in `useFrame` so the cascade reads as falling water instead
 * of a floating white slab.
 */
function createWaterfallSheetTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const body = ctx.createLinearGradient(0, 0, 0, 256);
  body.addColorStop(0, "rgba(255,255,255,0.98)");
  body.addColorStop(0.5, "rgba(240,251,252,0.92)");
  body.addColorStop(1, "rgba(226,244,246,0.6)");
  ctx.fillStyle = body;
  ctx.fillRect(0, 0, 128, 256);

  // Sinuous rivulets — brighter water racing darker wet rock gaps
  let seed = 9176;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 30; i++) {
    const x = 4 + rnd() * 120;
    const drift = (rnd() - 0.5) * 26;
    ctx.strokeStyle = rnd() > 0.42 ? "rgba(255,255,255,0.9)" : "rgba(150,208,216,0.62)";
    ctx.lineWidth = 1.5 + rnd() * 6.5;
    ctx.beginPath();
    ctx.moveTo(x, -12);
    ctx.quadraticCurveTo(x + drift * 0.35, 128, x + drift, 268);
    ctx.stroke();
  }

  // Feather the side edges so the sheet has no hard silhouette
  ctx.globalCompositeOperation = "destination-out";
  const side = ctx.createLinearGradient(0, 0, 128, 0);
  side.addColorStop(0, "rgba(0,0,0,1)");
  side.addColorStop(0.16, "rgba(0,0,0,0)");
  side.addColorStop(0.84, "rgba(0,0,0,0)");
  side.addColorStop(1, "rgba(0,0,0,1)");
  ctx.fillStyle = side;
  ctx.fillRect(0, 0, 128, 256);
  // Feather top & misty foot
  const cap = ctx.createLinearGradient(0, 0, 0, 256);
  cap.addColorStop(0, "rgba(0,0,0,0.5)");
  cap.addColorStop(0.14, "rgba(0,0,0,0)");
  cap.addColorStop(0.82, "rgba(0,0,0,0)");
  cap.addColorStop(1, "rgba(0,0,0,0.72)");
  ctx.fillStyle = cap;
  ctx.fillRect(0, 0, 128, 256);
  ctx.globalCompositeOperation = "source-over";

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function EmeraldLakeReserveDetails({ lampEmissive }: { lampEmissive: number }) {
  const lakeMatRef = useRef<THREE.ShaderMaterial>(null);
  const waterfallRibbonRefs = useRef<Array<THREE.Mesh | null>>([]);
  const waterfallSheet = useMemo(() => createWaterfallSheetTexture(), []);
  const plungeFoamRef = useRef<THREE.Mesh>(null);
  const troutRingRefs = useRef<Array<THREE.Mesh | null>>([]);
  const deerHeadRefs = useRef<Array<THREE.Group | null>>([]);

  const timeOfDay = useSettings((s) => s.preferences.timeOfDay);
  const stucco = useMemo(() => stoneStuccoTexture(), []);
  const boathouseRoofGeo = useMemo(() => createPitchedRoofGeometry(8.2, 6.6, 1.95), []);

  const parkPortalSign = useMemo(
    () => billboardTexture(["ХВОЙНЫЙ ЗАПОВЕДНИК", "ИЗУМРУДНОЕ ОЗЕРО · ПАРК"], "#f5eed9", "#1f4d3a"),
    [],
  );
  const boathouseSign = useMemo(
    () => billboardTexture(["ЛОДОЧНАЯ СТАНЦИЯ", "КАНУ · КАЯКИ · РЫБАЛКА"], "#f8f2e2", "#23525c"),
    [],
  );
  const trailMapTex = useMemo(
    () => billboardTexture(["КАРТА ТРОП ЗАПОВЕДНИКА", "ПРИЧАЛ · ВЫШКА · ВОДОПАД"], "#f3ebd6", "#2c4c38"),
    [],
  );

  const lakeUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uDeepColor: { value: new THREE.Color("#0e545c") },
      uShoreColor: { value: new THREE.Color("#29a39e") },
      uSkyColor: { value: new THREE.Color("#9bc4dc") },
      uSunColor: { value: new THREE.Color("#ffe7bd") },
      uSunDir: { value: new THREE.Vector3(-0.5, 0.35, -0.7).normalize() },
    }),
    [],
  );

  useEffect(() => {
    const profile = getAtmosphere(timeOfDay);
    const dir = normalizedDirection(profile.sunDirection);
    lakeUniforms.uSunDir.value.set(dir.x, Math.max(0.1, dir.y), dir.z).normalize();
    lakeUniforms.uSkyColor.value.set(profile.skyHorizon);
    lakeUniforms.uSunColor.value.set(profile.sunGlow);
    if (timeOfDay === "night") {
      lakeUniforms.uDeepColor.value.set("#082b33");
      lakeUniforms.uShoreColor.value.set("#145259");
    } else if (timeOfDay === "sunset") {
      lakeUniforms.uDeepColor.value.set("#0f4954");
      lakeUniforms.uShoreColor.value.set("#289291");
    } else {
      lakeUniforms.uDeepColor.value.set("#0e5961");
      lakeUniforms.uShoreColor.value.set("#2ab0a8");
    }
  }, [timeOfDay, lakeUniforms]);

  useEffect(
    () => () => {
      boathouseRoofGeo.dispose();
      parkPortalSign.dispose();
      boathouseSign.dispose();
      trailMapTex.dispose();
      waterfallSheet?.dispose();
    },
    [boathouseRoofGeo, parkPortalSign, boathouseSign, trailMapTex, waterfallSheet],
  );

  const lilyPads = useMemo(() => {
    const r = rng(8123);
    const pads: Array<{ x: number; z: number; s: number; flower: boolean }> = [];
    const insideLake = (x: number, z: number) => {
      const dx = (x - EMERALD_LAKE.x) / (EMERALD_LAKE.radiusX * 0.84);
      const dz = (z - EMERALD_LAKE.z) / (EMERALD_LAKE.radiusZ * 0.84);
      return dx * dx + dz * dz <= 1;
    };
    const clusters = [
      [300, -312],
      [296, -364],
      [334, -308],
      [340, -368],
    ];
    for (const [cx, cz] of clusters) {
      for (let i = 0; i < 8; i++) {
        // Rejection-sample around the cluster so no pad ever lands on the sandy shore
        let x = cx;
        let z = cz;
        for (let tries = 0; tries < 14; tries++) {
          const tx = cx + (r() - 0.5) * 6.5;
          const tz = cz + (r() - 0.5) * 6.5;
          if (insideLake(tx, tz)) {
            x = tx;
            z = tz;
            break;
          }
        }
        pads.push({
          x,
          z,
          s: 0.32 + r() * 0.24,
          flower: i % 3 === 0,
        });
      }
    }
    return pads;
  }, []);

  const dummyObj = useMemo(() => new THREE.Object3D(), []);
  const lilyRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    if (!lilyRef.current) return;
    lilyPads.forEach((p, idx) => {
      dummyObj.position.set(p.x, 0.042, p.z);
      dummyObj.rotation.set(-Math.PI / 2, 0, idx * 1.3);
      dummyObj.scale.set(p.s, p.s, 1);
      dummyObj.updateMatrix();
      lilyRef.current!.setMatrixAt(idx, dummyObj.matrix);
    });
    lilyRef.current.instanceMatrix.needsUpdate = true;
    lilyRef.current.computeBoundingSphere();
  }, [lilyPads, dummyObj]);

  useFrame(({ clock }, dt) => {
    const step = Math.min(dt, 0.05);
    if (lakeMatRef.current) {
      lakeMatRef.current.uniforms.uTime.value += step;
    }
    // Water sheet scrolls downward so the cascade reads as falling water
    if (waterfallSheet) {
      waterfallSheet.offset.y = (waterfallSheet.offset.y + step * 0.62) % 1;
    }
    const t = clock.elapsedTime;
    // Cascading waterfall ribbons pulsing shimmer
    waterfallRibbonRefs.current.forEach((w, idx) => {
      if (!w) return;
      w.scale.x = 0.92 + Math.sin(t * 7.5 + idx * 1.8) * 0.12;
    });
    if (plungeFoamRef.current) {
      const p = 1 + Math.sin(t * 4.2) * 0.14;
      plungeFoamRef.current.scale.set(p, p, 1);
    }
    // Expanding trout surface rings on the lake
    troutRingRefs.current.forEach((ring, idx) => {
      if (!ring) return;
      const u = (t * 0.42 + idx * 0.33) % 1;
      ring.scale.setScalar(0.3 + u * 2.4);
      const mat = ring.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - u) * 0.55;
    });
    // Woodland deer gently looking around & grazing
    deerHeadRefs.current.forEach((d, idx) => {
      if (!d) return;
      d.rotation.x = idx === 1 ? 0.55 + Math.sin(t * 1.2) * 0.28 : 0.12 + Math.sin(t * 0.9 + idx) * 0.12;
      d.rotation.y = Math.sin(t * 0.7 + idx * 2.2) * 0.32;
    });
  });

  return (
    <group>
      {/* 1. Real-Time GLSL Rippling Alpine Emerald Lake Surface */}
      <mesh
        position={[EMERALD_LAKE.x, 0.036, EMERALD_LAKE.z]}
        rotation-x={-Math.PI / 2}
        scale={[EMERALD_LAKE.radiusX, EMERALD_LAKE.radiusZ, 1]}
      >
        <circleGeometry args={[1, 56]} />
        <shaderMaterial
          ref={lakeMatRef}
          uniforms={lakeUniforms}
          vertexShader={LAKE_VERTEX}
          fragmentShader={LAKE_FRAGMENT}
          transparent
        />
      </mesh>

      {/* Instanced Floating Water-Lily Pads & Lotus Blossoms */}
      <instancedMesh ref={lilyRef} args={[undefined, undefined, lilyPads.length]}>
        <circleGeometry args={[1, 10, 0, Math.PI * 1.85]} />
        <meshStandardMaterial color="#3c7d42" roughness={0.75} />
      </instancedMesh>
      {lilyPads
        .filter((p) => p.flower)
        .map((p, idx) => (
          <mesh key={idx} position={[p.x, 0.07, p.z]}>
            <coneGeometry args={[0.11, 0.14, 6]} />
            <meshStandardMaterial color="#faf2f5" roughness={0.5} />
          </mesh>
        ))}

      {/* Animated Expanding Trout Surface Ripples */}
      {[
        [314, -328],
        [325, -352],
        [308, -346],
      ].map(([rx, rz], idx) => (
        <mesh
          key={idx}
          ref={(el) => { troutRingRefs.current[idx] = el; }}
          position={[rx, 0.045, rz]}
          rotation-x={-Math.PI / 2}
        >
          <ringGeometry args={[0.42, 0.52, 20]} />
          <meshBasicMaterial color="#e8f7f7" transparent opacity={0.45} depthWrite={false} />
        </mesh>
      ))}

      {/* 2. 14-Metre Cascading Granite Waterfall & Mist Plume on East Shore (349, -340) */}
      <group position={[RESERVE_STRUCTURES.waterfall.x, 0, RESERVE_STRUCTURES.waterfall.z]}>
        {/* Stacked Alpine Granite Cliff Massif */}
        {[
          [2.5, 3.2, 0, 5.8],
          [3.8, 7.6, -2.2, 4.9],
          [3.4, 7.2, 2.4, 4.7],
          [5.2, 11.2, 0, 4.4],
          [1.2, 1.8, -5.2, 3.8],
          [1.4, 1.9, 5.4, 3.9],
        ].map(([bx, by, bz, r], idx) => (
          <mesh key={idx} position={[bx, by, bz]} rotation={[0.15 * idx, 0.8 * idx, 0]} castShadow receiveShadow>
            <dodecahedronGeometry args={[r, 1]} />
            <meshStandardMaterial color="#676862" roughness={0.95} />
          </mesh>
        ))}

        {/* Stone lip the water pours over, cantilevered off the main face */}
        <mesh position={[-3.5, 8.78, -0.35]} rotation-y={0.06} castShadow receiveShadow>
          <boxGeometry args={[2.7, 0.6, 3.15]} />
          <meshStandardMaterial color="#6b6c66" roughness={0.94} />
        </mesh>
        {/* Rock nubs anchoring the side filaments to the cliff face */}
        {[
          [-3.55, 8.02, 1.78, 0.6],
          [-3.6, 7.9, -2.02, 0.55],
        ].map(([nx, ny, nz, nr], idx) => (
          <mesh key={idx} position={[nx, ny, nz]} rotation={[0.4 + idx, 0.8 * idx, 0.2]} castShadow>
            <dodecahedronGeometry args={[nr, 0]} />
            <meshStandardMaterial color="#676862" roughness={0.95} />
          </mesh>
        ))}

        {/* Cascading water sheets: alpha-streaked, anchored lip-to-plunge */}
        {[
          { x: -4.42, y: 4.42, z: -0.35, w: 2.55, h: 9.0 },
          { x: -4.12, y: 4.9, z: 1.78, w: 1.0, h: 6.4 },
          { x: -4.18, y: 5.0, z: -2.02, w: 0.85, h: 6.1 },
        ].map((wf, idx) => (
          <mesh
            key={idx}
            ref={(el) => { waterfallRibbonRefs.current[idx] = el; }}
            position={[wf.x, wf.y, wf.z]}
            rotation-y={-Math.PI / 2}
            renderOrder={2}
          >
            <planeGeometry args={[wf.w, wf.h]} />
            <meshBasicMaterial
              map={waterfallSheet ?? undefined}
              color="#d7edf0"
              transparent
              opacity={0.92}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        ))}

        {/* Churning Plunge-Pool Foam Ring & Rising Mist */}
        <mesh ref={plungeFoamRef} position={[-4.6, 0.055, 0]} rotation-x={-Math.PI / 2}>
          <ringGeometry args={[1.2, 3.6, 24]} />
          <meshBasicMaterial color="#eefafa" transparent opacity={0.74} depthWrite={false} />
        </mesh>
        <mesh position={[-4.35, 1.1, 0]}>
          <sphereGeometry args={[2.1, 10, 8]} />
          <meshBasicMaterial color="#e8f7f9" transparent opacity={0.15} depthWrite={false} />
        </mesh>
      </group>

      {/* 3. National Park Log-Arch Entrance Portal & Trail Map Kiosk (262.5, -340) */}
      <group position={[262.5, 0, -340]}>
        {[-3.6, 3.6].map((pz) => (
          <mesh key={pz} position={[0, 2.45, pz]} castShadow>
            <cylinderGeometry args={[0.24, 0.28, 4.9, 8]} />
            <meshStandardMaterial color="#5c412b" roughness={0.9} />
          </mesh>
        ))}
        <mesh position={[0, 4.75, 0]} rotation-x={Math.PI / 2} castShadow>
          <cylinderGeometry args={[0.24, 0.24, 8.2, 8]} />
          <meshStandardMaterial color="#5c412b" roughness={0.9} />
        </mesh>
        <mesh position={[0, 4.15, 0]} castShadow>
          <boxGeometry args={[0.24, 1.04, 6.2]} />
          <meshStandardMaterial color="#1f4d3a" roughness={0.8} />
        </mesh>
        <mesh position={[-0.14, 4.15, 0]} rotation-y={-Math.PI / 2}>
          <planeGeometry args={[5.8, 0.88]} />
          <meshStandardMaterial map={parkPortalSign} roughness={0.64} />
        </mesh>
        {/* Covered Wooden Trailhead Map Kiosk beside Entrance */}
        <group position={[1.8, 0, 6.2]}>
          {[-0.85, 0.85].map((kz) => (
            <mesh key={kz} position={[0, 1.15, kz]} castShadow>
              <cylinderGeometry args={[0.08, 0.09, 2.3, 6]} />
              <meshStandardMaterial color="#5c412b" roughness={0.9} />
            </mesh>
          ))}
          <mesh position={[0, 2.35, 0]} rotation-z={0.22} castShadow>
            <boxGeometry args={[1.35, 0.14, 2.25]} />
            <meshStandardMaterial color="#354f3c" roughness={0.86} />
          </mesh>
          <mesh position={[-0.08, 1.45, 0]} rotation-y={-Math.PI / 2}>
            <planeGeometry args={[1.55, 0.98]} />
            <meshStandardMaterial map={trailMapTex} roughness={0.68} />
          </mesh>
        </group>
      </group>

      {/* 4. Boathouse Gable Roof, Stone Chimney, Kayak Rack & Sign (274, -352) */}
      <group position={[RESERVE_STRUCTURES.boathouse.x, 0, RESERVE_STRUCTURES.boathouse.z]}>
        <mesh position={[0, 3.8, 0]} geometry={boathouseRoofGeo} castShadow>
          <meshStandardMaterial color="#344a3a" roughness={0.86} />
        </mesh>
        <mesh position={[-1.8, 4.85, -2.1]} castShadow>
          <boxGeometry args={[0.88, 2.2, 0.88]} />
          <meshStandardMaterial color="#78746c" map={stucco} roughness={0.92} />
        </mesh>
        <mesh position={[-3.74, 3.1, 0]} rotation-y={-Math.PI / 2}>
          <planeGeometry args={[4.4, 0.68]} />
          <meshStandardMaterial map={boathouseSign} roughness={0.64} />
        </mesh>
        {/* Outdoor Kayak & Canoe Timber Rack with 4 Colorful Kayaks */}
        <group position={[0, 0, -4.4]}>
          {[-1.2, 1.2].map((rx) => (
            <mesh key={rx} position={[rx, 0.95, 0]} castShadow>
              <boxGeometry args={[0.14, 1.9, 0.95]} />
              <meshStandardMaterial color="#5c422c" roughness={0.9} />
            </mesh>
          ))}
          {[
            [0.52, "#e35a3d"],
            [1.08, "#2aa6b0"],
            [1.64, "#f0b63a"],
          ].map(([ky, col], idx) => (
            <mesh key={idx} position={[0, Number(ky), 0]} rotation-z={Math.PI / 2} castShadow>
              <capsuleGeometry args={[0.21, 2.85, 4, 10]} />
              <meshStandardMaterial color={String(col)} roughness={0.34} />
            </mesh>
          ))}
        </group>
      </group>

      {/* 5. Scenic Octagonal Lakeside Cedar Gazebo & Stone BBQ Grill (282, -308) */}
      <group position={[RESERVE_STRUCTURES.lakeGazebo.x, 0, RESERVE_STRUCTURES.lakeGazebo.z]}>
        <mesh position={[0, 0.1, 0]} receiveShadow castShadow>
          <cylinderGeometry args={[3.4, 3.55, 0.2, 8]} />
          <meshStandardMaterial color="#8f6743" roughness={0.86} />
        </mesh>
        {Array.from({ length: 8 }, (_, idx) => {
          const ang = (idx / 8) * Math.PI * 2 + Math.PI / 8;
          return (
            <mesh key={idx} position={[Math.cos(ang) * 2.95, 1.55, Math.sin(ang) * 2.95]} castShadow>
              <cylinderGeometry args={[0.11, 0.13, 2.7, 8]} />
              <meshStandardMaterial color="#6b4b32" roughness={0.86} />
            </mesh>
          );
        })}
        <mesh position={[0, 3.45, 0]} rotation-y={Math.PI / 8} castShadow>
          <coneGeometry args={[3.95, 1.38, 8]} />
          <meshStandardMaterial color="#344d3b" roughness={0.86} />
        </mesh>
        <mesh position={[0, 2.72, 0]}>
          <sphereGeometry args={[0.22, 10, 8]} />
          <meshStandardMaterial
            color="#ffeac0"
            emissive="#ffb44c"
            emissiveIntensity={0.6 + lampEmissive * 1.8}
          />
        </mesh>
        {/* Central wooden picnic table & benches */}
        <mesh position={[0, 0.58, 0]} castShadow>
          <boxGeometry args={[1.85, 0.1, 1.15]} />
          <meshStandardMaterial color="#7d5636" roughness={0.85} />
        </mesh>
        {/* Stone BBQ Grill beside Gazebo */}
        <mesh position={[-4.2, 0.62, 1.6]} castShadow>
          <boxGeometry args={[0.92, 1.24, 0.92]} />
          <meshStandardMaterial color="#76726a" map={stucco} roughness={0.92} />
        </mesh>
      </group>

      {/* 6. Ranger Watchtower Steel X-Bracing, Switchback Stairs & Antenna (274, -286) */}
      <group position={[RESERVE_STRUCTURES.watchtower.x, 0, RESERVE_STRUCTURES.watchtower.z]}>
        {/* 2-Tier Diagonal X-Bracing on Tower Sides */}
        {[2.4, 6.6].flatMap((ty) =>
          [-2.1, 2.1].flatMap((tz) =>
            [-1, 1].map((dir) => (
              <mesh key={`${ty}-${tz}-${dir}`} position={[0, ty, tz]} rotation-z={dir * 0.76}>
                <boxGeometry args={[0.09, 5.6, 0.09]} />
                <meshStandardMaterial color="#4e3927" roughness={0.9} />
              </mesh>
            )),
          ),
        )}
        {/* Switchback Wooden Staircase Flights climbing to 9.1m Observation Deck */}
        <mesh position={[-2.65, 2.25, 0]} rotation-x={0.78} castShadow>
          <boxGeometry args={[0.92, 0.16, 6.2]} />
          <meshStandardMaterial color="#7d5b3c" roughness={0.86} />
        </mesh>
        <mesh position={[2.65, 6.75, 0]} rotation-x={-0.78} castShadow>
          <boxGeometry args={[0.92, 0.16, 6.2]} />
          <meshStandardMaterial color="#7d5b3c" roughness={0.86} />
        </mesh>
        {/* Catwalk safety railings + rooftop radio antenna */}
        {[-2.68, 2.68].map((rz) => (
          <mesh key={rz} position={[0, 9.75, rz]}>
            <boxGeometry args={[5.45, 0.09, 0.09]} />
            <meshStandardMaterial color="#5c412b" roughness={0.88} />
          </mesh>
        ))}
        <mesh position={[-2.68, 9.75, 0]}>
          <boxGeometry args={[0.09, 0.09, 5.45]} />
          <meshStandardMaterial color="#5c412b" roughness={0.88} />
        </mesh>
        <mesh position={[0.8, 14.5, 0.8]}>
          <cylinderGeometry args={[0.025, 0.04, 2.6, 6]} />
          <meshStandardMaterial color="#cfd6dc" metalness={0.7} roughness={0.3} />
        </mesh>
      </group>

      {/* 7. Three Animated Woodland Deer in Forest Clearing (296, -402) */}
      {[
        { x: 294.5, z: -400.5, yaw: 0.6, antlers: true },
        { x: 298.2, z: -403.4, yaw: -1.2, antlers: false },
        { x: 295.8, z: -405.8, yaw: 2.1, antlers: false },
      ].map((d, idx) => (
        <group key={idx} position={[d.x, 0, d.z]} rotation-y={d.yaw}>
          <mesh position={[0, 0.86, 0]} rotation-x={Math.PI / 2} castShadow>
            <capsuleGeometry args={[0.24, 0.76, 4, 8]} />
            <meshStandardMaterial color="#a67449" roughness={0.82} />
          </mesh>
          {[
            [-0.14, -0.32],
            [0.14, -0.32],
            [-0.14, 0.32],
            [0.14, 0.32],
          ].map(([lx, lz], lIdx) => (
            <mesh key={lIdx} position={[lx, 0.42, lz]} castShadow>
              <cylinderGeometry args={[0.04, 0.03, 0.84, 6]} />
              <meshStandardMaterial color="#8f613b" roughness={0.85} />
            </mesh>
          ))}
          <group
            ref={(el) => { deerHeadRefs.current[idx] = el; }}
            position={[0, 1.04, 0.42]}
          >
            <mesh position={[0, 0.24, 0.12]} rotation-x={0.32} castShadow>
              <capsuleGeometry args={[0.1, 0.38, 4, 6]} />
              <meshStandardMaterial color="#a67449" roughness={0.82} />
            </mesh>
            <mesh position={[0, 0.44, 0.3]} rotation-x={1.25} castShadow>
              <capsuleGeometry args={[0.085, 0.22, 4, 6]} />
              <meshStandardMaterial color="#a67449" roughness={0.82} />
            </mesh>
            {d.antlers &&
              [-0.14, 0.14].map((ax) => (
                <mesh key={ax} position={[ax, 0.68, 0.2]} rotation-z={ax > 0 ? -0.38 : 0.38}>
                  <cylinderGeometry args={[0.018, 0.028, 0.44, 5]} />
                  <meshStandardMaterial color="#dfd4be" roughness={0.8} />
                </mesh>
              ))}
          </group>
        </group>
      ))}
    </group>
  );
}

/* ----- Living Animated People across Cape (#2), Winery (#3) & Lake (#4) */

interface LandmarkPersonSpec {
  person: Pedestrian;
  region: "cape" | "estates" | "lake";
  walkSpan: number;
  baseX: number;
  baseY: number;
  baseZ: number;
  facing: number;
  phase: number;
}

function makeCountryPerson(
  id: number,
  seedR: () => number,
  shirt: string,
  trousers: string,
  coat: string | null,
  hairStyle: "crop" | "bob" | "ponytail" | "bald",
): Pedestrian {
  const skins = ["#d6ad8c", "#b98766", "#e1bea1", "#c49a76", "#8b604d"];
  const hairs = ["#292621", "#564638", "#ae8b60", "#332d2b", "#867060"];
  const skin = skins[Math.floor(seedR() * skins.length)];
  const hair = hairs[Math.floor(seedR() * hairs.length)];
  return {
    id,
    segment: { avenue: 0, side: 1, x: 0, minZ: -100, maxZ: 100 },
    scope: "full",
    initialDistance: 0,
    direction: 1,
    speed: 1.15,
    height: 1.69 + seedR() * 0.15,
    build: 0.94 + seedR() * 0.14,
    shirt,
    trousers,
    skin,
    hair,
    outfit: {
      shirt,
      coat,
      trousers,
      shoes: "#3a322c",
      skin,
      hair,
      bag: id % 3 === 0 ? "backpack" : "none",
      fit: 0.5,
      hairStyle,
      coatLength: coat ? 0.65 : 0,
    },
    strideSpeed: 1.15,
    kerbOffset: 8,
    weaveAmplitude: 0,
    weaveRate: 0,
    armSwing: 0.9,
    handsInPockets: false,
    greets: true,
    idlePhase: seedR() * 6.28,
    gaitOffset: seedR() * 6.28,
    walkSeconds: 30,
    pauseSeconds: 4,
    scheduleOffset: 0,
  };
}

export function CountrysideLandmarksLife({ region }: { region?: "cape" | "estates" | "lake" }) {
  const quality = useQuality();
  const rain = useSettings((s) => s.preferences.weather) === "rain";
  const atlas = useMemo(() => getNpcTextureAtlas(), []);

  const groupRef = useRef<THREE.Group>(null);
  const rigsRef = useRef<NpcRig[]>([]);
  const elapsedRef = useRef(0);

  const specs = useMemo<LandmarkPersonSpec[]>(() => {
    const r = rng(4921);
    const list: LandmarkPersonSpec[] = [
      // Location #2: Lighthouse Keeper & Cliffside Overlook Visitors
      {
        person: makeCountryPerson(951, r, "#e8e3d5", "#243b4f", "#243b4f", "bald"),
        region: "cape",
        walkSpan: 0,
        baseX: CAPE_LIGHTHOUSE.x + 5.8,
        baseY: CAPE_LIGHTHOUSE.terraceY,
        baseZ: CAPE_LIGHTHOUSE.z - 1.2,
        facing: Math.PI / 2,
        phase: 0.5,
      },
      {
        person: makeCountryPerson(952, r, "#e06348", "#3a4959", null, "ponytail"),
        region: "cape",
        walkSpan: 0,
        baseX: CAPE_LIGHTHOUSE.x - 16.2,
        baseY: CAPE_LIGHTHOUSE.terraceY,
        baseZ: CAPE_LIGHTHOUSE.z + 2.5,
        facing: -Math.PI / 2,
        phase: 2.1,
      },
      // Location #3: Winery Sommelier & Ranch Visitor watching the Horses
      {
        person: makeCountryPerson(953, r, "#f4efe4", "#332e2b", "#6b2632", "crop"),
        region: "estates",
        walkSpan: 0,
        baseX: ESTATE_STRUCTURES.winery.x - 7.5,
        baseY: 0.1,
        baseZ: ESTATE_STRUCTURES.winery.z + 1.2,
        facing: -Math.PI / 2,
        phase: 1.4,
      },
      {
        person: makeCountryPerson(954, r, "#d99d3f", "#3e5266", null, "bob"),
        region: "estates",
        walkSpan: 10,
        baseX: ESTATE_STRUCTURES.corral.x - ESTATE_STRUCTURES.corral.halfX - 1.6,
        baseY: 0.02,
        baseZ: ESTATE_STRUCTURES.corral.z,
        facing: Math.PI / 2,
        phase: 3.2,
      },
      // Location #4: Watchtower Forest Ranger, Lake Dock Angler & Lakeside Campers
      {
        person: makeCountryPerson(955, r, "#c8b38a", "#354d39", "#354d39", "crop"),
        region: "lake",
        walkSpan: 0,
        baseX: RESERVE_STRUCTURES.watchtower.x + 1.95,
        baseY: 9.24,
        baseZ: RESERVE_STRUCTURES.watchtower.z,
        facing: Math.PI / 2,
        phase: 0.9,
      },
      {
        person: makeCountryPerson(956, r, "#45786c", "#6e6352", null, "crop"),
        region: "lake",
        walkSpan: 0,
        baseX: EMERALD_LAKE.dockMaxX - 1.1,
        baseY: EMERALD_LAKE.dockY,
        baseZ: EMERALD_LAKE.z - 1.1,
        facing: Math.PI / 2,
        phase: 2.7,
      },
      {
        person: makeCountryPerson(957, r, "#d9563e", "#384552", "#4a5944", "ponytail"),
        region: "lake",
        walkSpan: 0,
        baseX: RESERVE_STRUCTURES.campsite.x - 2.1,
        baseY: 0.02,
        baseZ: RESERVE_STRUCTURES.campsite.z + 1.6,
        facing: 2.4,
        phase: 4.3,
      },
      {
        person: makeCountryPerson(958, r, "#e89c3d", "#2e485c", null, "bob"),
        region: "lake",
        walkSpan: 0,
        baseX: 338.5,
        baseY: RESERVE_STRUCTURES.waterfallDeck.deckY,
        baseZ: -330.2,
        facing: Math.PI,
        phase: 1.8,
      },
      {
        person: makeCountryPerson(959, r, "#2ca6a8", "#f0eae0", null, "ponytail"),
        region: "lake",
        walkSpan: 0,
        baseX: 304.2,
        baseY: EMERALD_LAKE.raftY,
        baseZ: -352.0,
        facing: Math.PI / 2,
        phase: 3.6,
      },
    ];
    return (quality.tier === "low" ? list.slice(0, 4) : list).filter((spec) => !region || spec.region === region);
  }, [quality.tier, region]);

  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    const created: NpcRig[] = [];
    for (const s of specs) {
      const rig = createNpcRig(atlas, { lightweight: quality.tier !== "high" });
      rig.bindPerson(s.person);
      rig.root.position.set(s.baseX, s.baseY, s.baseZ);
      rig.root.rotation.set(0, s.facing, 0);
      rig.update(s.person, 0, s.phase, true, 0, 0, false, 0);
      group.add(rig.root);
      created.push(rig);
    }
    rigsRef.current = created;
    return () => {
      for (const rig of created) {
        group.remove(rig.root);
        rig.dispose();
      }
      rigsRef.current = [];
    };
  }, [specs, atlas, quality.tier]);

  useFrame((_, dt) => {
    if (!useGame.getState().paused) {
      elapsedRef.current += Math.min(dt, 0.05);
    }
    const t = elapsedRef.current;
    const focus = focusPosition();

    const nearCape = Math.hypot(focus.x - CAPE_LIGHTHOUSE.x, focus.z - CAPE_LIGHTHOUSE.z) < 180;
    const nearEstates = Math.hypot(focus.x - 285, focus.z - -160) < 190;
    const nearLake = Math.hypot(focus.x - 295, focus.z - -345) < 190;
    if (!nearCape && !nearEstates && !nearLake) return;

    const rigs = rigsRef.current;
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const rig = rigs[i];
      if (!rig) continue;
      if (s.region === "cape" && !nearCape) continue;
      if (s.region === "estates" && !nearEstates) continue;
      if (s.region === "lake" && !nearLake) continue;

      if (s.walkSpan > 0) {
        const u = Math.sin(t * 0.24 + s.phase);
        const dir = Math.cos(t * 0.24 + s.phase) >= 0 ? 1 : -1;
        const z = s.baseZ + u * (s.walkSpan / 2);
        rig.root.position.set(s.baseX, s.baseY, z);
        rig.root.rotation.set(0, dir > 0 ? 0 : Math.PI, 0);
        const gait = stridePhase(t, 1.15, s.person.gaitOffset);
        rig.update(s.person, gait, t + s.phase, false, 0, 0, rain, 0);
      } else {
        const dx = focus.x - s.baseX;
        const dz = focus.z - s.baseZ;
        const d = Math.hypot(dx, dz);
        const rawYaw = Math.atan2(dx, dz) - s.facing;
        const lookYaw = d < 18 ? Math.atan2(Math.sin(rawYaw), Math.cos(rawYaw)) * 0.65 : 0;
        const wave = d < 14 ? Math.max(0, Math.sin(t * 2.1 + s.phase)) * 0.72 : 0;
        rig.update(s.person, 0, t + s.phase, true, wave, lookYaw, rain, 0);
      }
    }
  });

  return (
    <group>
      <group ref={groupRef} />
      {/* Fishing Rod held out over Emerald Lake by the Dock Angler */}
      <mesh
        position={[EMERALD_LAKE.dockMaxX + 0.15, EMERALD_LAKE.dockY + 1.4, EMERALD_LAKE.z - 1.1]}
        rotation={[0, 0, -0.92]}
      >
        <cylinderGeometry args={[0.012, 0.025, 2.5, 6]} />
        <meshStandardMaterial color="#2c3238" metalness={0.5} roughness={0.35} />
      </mesh>
    </group>
  );
}
