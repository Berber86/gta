import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { PLAZA_SITES, type PlazaSite } from "./districts";
import { inWorldScope, type WorldScope } from "../world";
import { useQuality } from "../performance/QualityContext";
import { StreamingSection } from "../performance/StreamingSection";
import { useSettings } from "../settings/store";
import { useGame } from "../store";
import { getAtmosphere, weatherLighting } from "../graphics/atmosphere";
import { Monument } from "../architecture/Monument";
import {
  barkTexture,
  foliageTexture,
  frondTexture,
  stoneStuccoTexture,
} from "../textures";
import { createShrubMassGeometry } from "../vegetation/palmGeometry";
import {
  buildClockSquareArchitecture,
  buildClockSquareVegetation,
  CLOCK_SQUARE_LIGHT_POOLS,
  createCivicPlaqueTexture,
  createClockDialTextures,
  createClockSquareCourtTextures,
  createFountainWaterTexture,
  createSharedPlazaTravertineTexture,
  createStripedParasolTexture,
  createWarmLightPoolTexture,
} from "./clockSquareGeometry";

const DIAL_FACES: ReadonlyArray<{
  pos: [number, number, number];
  rot: [number, number, number];
}> = [
  { pos: [0, 19.34, 2.35], rot: [0, 0, 0] },
  { pos: [0, 19.34, -2.35], rot: [0, Math.PI, 0] },
  { pos: [2.35, 19.34, 0], rot: [0, Math.PI / 2, 0] },
  { pos: [-2.35, 19.34, 0], rot: [0, -Math.PI / 2, 0] },
];

const BISTRO_PARASOL_POSITIONS: ReadonlyArray<[number, number, number]> = [
  [6.35, 2.38, 12.45],
  [8.55, 2.38, 8.25],
];

/**
 * Hero landmark plaza ("Часовая площадь" / Clock Square):
 * - 1024px bespoke travertine & 16-point compass-rose mosaic court (+ normal & roughness maps)
 * - Seamless sloped granite & brass boulevard threshold apron bridging the 11.5 cm sidewalk drop
 * - 29.65m Spanish-Colonial / Mediterranean Revival Campanile with arched East Portal, rusticated
 *   quoins, 4-sided illuminated Roman-numeral clock stage with animated 3D bronze hands, open 4-arch
 *   bell loggia with suspended bronze bell, and octagonal verdigris-copper dome & weathervane
 * - Western 6-column Pergola Belvedere & classical balustrade closing the mid-block gap, centered
 *   on an arched wall-fountain & semicircular turquoise reflecting basin with animated streams
 * - 4 corner chamfered sit-wall planters with towering California fan palms & bougainvillea
 * - Sunny North-East octagonal "Caffè dell'Orologio" espresso kiosk & striped-parasol bistro terrace
 * - 8 twin-arm fluted heritage lampposts, 6 contoured slatted park benches & warm evening light pools
 */
function ClockSquareLandmark({
  site,
  lampGlow,
  wet,
}: {
  site: PlazaSite;
  lampGlow: number;
  wet: boolean;
}) {
  const tier = useQuality().tier;
  const high = tier === "high";
  const allowPointLight = tier !== "low" && lampGlow > 0.08;

  const courtTex = useMemo(() => createClockSquareCourtTextures(tier !== "low"), [tier]);
  const dialTex = useMemo(() => createClockDialTextures(), []);
  const parasolTex = useMemo(() => createStripedParasolTexture(), []);
  const waterTex = useMemo(() => createFountainWaterTexture(), []);
  const lightPoolTex = useMemo(() => createWarmLightPoolTexture(), []);
  const civicPlaqueTex = useMemo(
    () => createCivicPlaqueTexture("ЧАСОВАЯ ПЛОЩАДЬ", "CLOCK SQUARE · MCMXXVIII"),
    [],
  );
  const cafePlaqueTex = useMemo(
    () => createCivicPlaqueTexture("CAFFÈ DELL'OROLOGIO", "ESPRESSO · GELATO · PASTICCERIA"),
    [],
  );

  const arch = useMemo(() => buildClockSquareArchitecture(), []);
  const veg = useMemo(() => buildClockSquareVegetation(tier), [tier]);

  const stuccoTex = useMemo(() => stoneStuccoTexture(), []);
  const palmBarkTex = useMemo(() => barkTexture(true), []);
  const palmFrondTex = useMemo(() => frondTexture(), []);
  const shrubTex = useMemo(() => foliageTexture(), []);

  const materials = useMemo(() => {
    const limestone = new THREE.MeshStandardMaterial({
      color: "#ebe0cd",
      map: stuccoTex,
      roughness: 0.84,
      metalness: 0.02,
    });
    const darkGranite = new THREE.MeshStandardMaterial({
      color: "#55524e",
      roughness: 0.62,
      metalness: 0.08,
    });
    const bronze = new THREE.MeshStandardMaterial({
      color: "#9d7b46",
      roughness: 0.36,
      metalness: 0.78,
    });
    const copperDome = new THREE.MeshStandardMaterial({
      color: "#4d7c70",
      roughness: 0.48,
      metalness: 0.46,
    });
    const wroughtIron = new THREE.MeshStandardMaterial({
      color: "#292b2e",
      roughness: 0.48,
      metalness: 0.68,
    });
    const warmWood = new THREE.MeshStandardMaterial({
      color: "#8f5c38",
      roughness: 0.74,
      metalness: 0.04,
    });
    const lanternGlass = new THREE.MeshStandardMaterial({
      color: "#fff3d6",
      emissive: new THREE.Color("#ffd089"),
      emissiveIntensity: 0.25,
      roughness: 0.28,
      metalness: 0.04,
    });
    const planterSoil = new THREE.MeshStandardMaterial({
      color: "#3d2f22",
      roughness: 0.96,
    });
    const court = new THREE.MeshStandardMaterial({
      map: courtTex.map,
      normalMap: courtTex.normalMap,
      roughnessMap: courtTex.roughnessMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 1.0,
      metalness: 0.04,
    });
    const dial = new THREE.MeshStandardMaterial({
      map: dialTex.map,
      emissiveMap: dialTex.emissiveMap,
      emissive: new THREE.Color("#ffe0a3"),
      emissiveIntensity: 0.1,
      roughness: 0.42,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const hand = new THREE.MeshStandardMaterial({
      color: "#221d18",
      roughness: 0.32,
      metalness: 0.76,
    });
    const parasol = new THREE.MeshStandardMaterial({
      map: parasolTex,
      roughness: 0.82,
      side: THREE.DoubleSide,
    });
    const water = new THREE.MeshStandardMaterial({
      map: waterTex,
      color: "#5ad4e6",
      emissive: new THREE.Color("#1f788c"),
      emissiveIntensity: 0.18,
      roughness: 0.14,
      metalness: 0.18,
      transparent: true,
      opacity: 0.88,
    });
    const waterJet = new THREE.MeshStandardMaterial({
      color: "#dff8ff",
      emissive: new THREE.Color("#8be3f5"),
      emissiveIntensity: 0.28,
      roughness: 0.18,
      transparent: true,
      opacity: 0.72,
    });
    const palmTrunk = new THREE.MeshStandardMaterial({
      color: "#b79f84",
      map: palmBarkTex,
      roughness: 0.92,
    });
    const palmCrown = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
    });
    const palmFrond = new THREE.MeshStandardMaterial({
      color: "#6a8f4e",
      map: palmFrondTex,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.76,
    });
    const shrub = new THREE.MeshStandardMaterial({
      color: "#4f7d44",
      map: shrubTex,
      roughness: 0.86,
    });
    const bougainvillea = new THREE.MeshStandardMaterial({
      color: "#d4446c",
      roughness: 0.78,
    });
    const civicPlaque = new THREE.MeshStandardMaterial({
      map: civicPlaqueTex,
      roughness: 0.38,
      metalness: 0.55,
    });
    const cafePlaque = new THREE.MeshStandardMaterial({
      map: cafePlaqueTex,
      roughness: 0.38,
      metalness: 0.45,
    });
    const lightPool = new THREE.MeshBasicMaterial({
      map: lightPoolTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    return {
      limestone,
      darkGranite,
      bronze,
      copperDome,
      wroughtIron,
      warmWood,
      lanternGlass,
      planterSoil,
      court,
      dial,
      hand,
      parasol,
      water,
      waterJet,
      palmTrunk,
      palmCrown,
      palmFrond,
      shrub,
      bougainvillea,
      civicPlaque,
      cafePlaque,
      lightPool,
    };
  }, [
    stuccoTex,
    courtTex,
    dialTex,
    parasolTex,
    waterTex,
    palmBarkTex,
    palmFrondTex,
    shrubTex,
    civicPlaqueTex,
    cafePlaqueTex,
    lightPoolTex,
  ]);

  // Dynamic time-of-day & rain response
  useEffect(() => {
    materials.lanternGlass.emissiveIntensity = 0.22 + lampGlow * 2.15;
    materials.dial.emissiveIntensity = 0.08 + lampGlow * 1.25;
    materials.water.emissiveIntensity = 0.14 + lampGlow * 0.52;
    materials.lightPool.opacity = Math.min(0.62, lampGlow * 0.56);
    materials.court.roughness = wet ? 0.52 : 1.0;
    materials.darkGranite.roughness = wet ? 0.32 : 0.62;
  }, [materials, lampGlow, wet]);

  // Clean GPU resource disposal
  useEffect(() => {
    return () => {
      Object.values(arch).forEach((g) => g.dispose());
    };
  }, [arch]);

  useEffect(() => {
    return () => {
      Object.values(veg).forEach((g) => g.dispose());
    };
  }, [veg]);

  useEffect(() => {
    return () => {
      courtTex.map.dispose();
      courtTex.normalMap.dispose();
      courtTex.roughnessMap.dispose();
      dialTex.map.dispose();
      dialTex.emissiveMap.dispose();
      parasolTex.dispose();
      waterTex.dispose();
      lightPoolTex.dispose();
      civicPlaqueTex.dispose();
      cafePlaqueTex.dispose();
      Object.values(materials).forEach((m) => m.dispose());
    };
  }, [
    courtTex,
    dialTex,
    parasolTex,
    waterTex,
    lightPoolTex,
    civicPlaqueTex,
    cafePlaqueTex,
    materials,
  ]);

  const hourHandRefs = useRef<Array<THREE.Mesh | null>>([]);
  const minuteHandRefs = useRef<Array<THREE.Mesh | null>>([]);
  const jetGroupRef = useRef<THREE.Group | null>(null);
  const clockPhase = useRef(0);

  useFrame((_, delta) => {
    const state = useGame.getState();
    if (state.paused || state.phase !== "playing") return;
    const dt = Math.min(delta, 0.05);
    clockPhase.current += dt;
    const t = clockPhase.current;

    // Classic watchmaker's 10:10 baseline advancing gently in real time
    const minuteAngle = -((10 / 60 + t / 180) * Math.PI * 2);
    const hourAngle = -(((10 + 10 / 60) / 12 + t / 2160) * Math.PI * 2);
    for (let i = 0; i < 4; i++) {
      const hh = hourHandRefs.current[i];
      const mh = minuteHandRefs.current[i];
      if (hh) hh.rotation.z = hourAngle;
      if (mh) mh.rotation.z = minuteAngle;
    }

    // Subtle fountain water shimmer & bubbler pulse
    waterTex.offset.x = (t * 0.045) % 1;
    waterTex.offset.y = (t * 0.032) % 1;
    if (jetGroupRef.current) {
      jetGroupRef.current.scale.y = 0.96 + Math.sin(t * 6.2) * 0.05;
    }
  });

  return (
    <group position={[site.x, 0, site.z]}>
      {/* 1. Bespoke 24m x 32m Travertine & Compass-Rose Court Slab */}
      <mesh
        position={[0, 0.035, 0]}
        rotation-x={-Math.PI / 2}
        material={materials.court}
        receiveShadow
      >
        <planeGeometry args={[site.width, site.length]} />
      </mesh>

      {/* 2. Merged Architectural Stone, Granite, Bronze, Copper, Iron & Wood */}
      <mesh
        geometry={arch.limestone}
        material={materials.limestone}
        castShadow={high}
        receiveShadow
      />
      <mesh
        geometry={arch.darkGranite}
        material={materials.darkGranite}
        castShadow={high}
        receiveShadow
      />
      <mesh
        geometry={arch.bronze}
        material={materials.bronze}
        castShadow={high}
      />
      <mesh
        geometry={arch.copperDome}
        material={materials.copperDome}
        castShadow={high}
      />
      <mesh
        geometry={arch.wroughtIron}
        material={materials.wroughtIron}
        castShadow={high}
      />
      <mesh
        geometry={arch.warmWood}
        material={materials.warmWood}
        castShadow={high}
        receiveShadow
      />
      <mesh geometry={arch.lanternGlass} material={materials.lanternGlass} />
      <mesh geometry={arch.planterSoil} material={materials.planterSoil} receiveShadow />

      {/* 3. Illuminated Campanile Shaft Core (window grid & stone facade relief) */}
      <group position={[0, 4.35, 0]}>
        <Monument kind="clock" width={4.36} height={12.3} depth={4.36} plinth={0} />
      </group>

      {/* 4. Four Backlit Roman-Numeral Clock Dials + Animated 3D Hands */}
      {DIAL_FACES.map((face, idx) => (
        <group key={idx} position={face.pos} rotation={face.rot}>
          <mesh material={materials.dial}>
            <circleGeometry args={[1.26, 36]} />
          </mesh>
          <mesh
            ref={(el) => {
              hourHandRefs.current[idx] = el;
            }}
            position={[0, 0, 0.045]}
            rotation-z={(2 / 12) * Math.PI * 2}
            geometry={arch.hourHand}
            material={materials.hand}
          />
          <mesh
            ref={(el) => {
              minuteHandRefs.current[idx] = el;
            }}
            position={[0, 0, 0.072]}
            rotation-z={-(10 / 60) * Math.PI * 2}
            geometry={arch.minuteHand}
            material={materials.hand}
          />
          <mesh position={[0, 0, 0.095]} rotation-x={Math.PI / 2} material={materials.bronze}>
            <cylinderGeometry args={[0.095, 0.11, 0.05, 14]} />
          </mesh>
        </group>
      ))}

      {/* 5. Western Reflecting Wall-Fountain Pool & Animated Water Streams */}
      <mesh
        position={[-9.35, 0.45, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={materials.water}
      >
        <circleGeometry args={[2.22, 28, -Math.PI * 0.56, Math.PI * 1.12]} />
      </mesh>
      <mesh position={[-10.35, 1.21, 0]} rotation-x={-Math.PI / 2} material={materials.water}>
        <circleGeometry args={[0.58, 16]} />
      </mesh>
      <group ref={jetGroupRef}>
        {/* Lion spout stream into upper catch-bowl */}
        <mesh position={[-10.38, 1.50, 0]} rotation-z={-0.18} material={materials.waterJet}>
          <cylinderGeometry args={[0.032, 0.052, 0.62, 8]} />
        </mesh>
        {/* Overflow curtain from upper bowl into main reflecting pool */}
        <mesh position={[-9.82, 0.80, 0]} rotation-z={-0.12} material={materials.waterJet}>
          <cylinderGeometry args={[0.14, 0.22, 0.72, 12, 1, true]} />
        </mesh>
        {/* Twin sparkling pool bubbler plumes */}
        {[-1.05, 1.05].map((nz) => (
          <mesh key={nz} position={[-8.55, 0.64, nz]} material={materials.waterJet}>
            <cylinderGeometry args={[0.025, 0.09, 0.46, 8]} />
          </mesh>
        ))}
      </group>

      {/* 6. Merged Framing California Palms, Planter Shrubs & Pergola Bougainvillea */}
      <mesh
        geometry={veg.palmTrunks}
        material={materials.palmTrunk}
        castShadow={high}
        receiveShadow
      />
      <mesh geometry={veg.palmCrowns} material={materials.palmCrown} />
      <mesh
        geometry={veg.palmFronds}
        material={materials.palmFrond}
        castShadow={high}
      />
      <mesh
        geometry={veg.evergreenShrubs}
        material={materials.shrub}
        castShadow={high}
        receiveShadow
      />
      <mesh
        geometry={veg.bougainvilleaBlossoms}
        material={materials.bougainvillea}
      />

      {/* 7. Striped Bistro Parasol Canopies & Heritage Bronze Civic Plaques */}
      {BISTRO_PARASOL_POSITIONS.map(([bx, by, bz], idx) => (
        <mesh
          key={idx}
          position={[bx, by, bz]}
          material={materials.parasol}
          castShadow={high}
        >
          <coneGeometry args={[1.38, 0.48, 8, 1, true]} />
        </mesh>
      ))}

      {/* Boulevard & Plaza-side bronze plaques on the twin entrance piers */}
      {[-13.7, 13.7].map((pz) => (
        <group key={pz} position={[11.35, 1.52, pz]}>
          <mesh position={[0.56, 0, 0]} rotation-y={Math.PI / 2} material={materials.civicPlaque}>
            <planeGeometry args={[0.88, 0.34]} />
          </mesh>
          <mesh position={[-0.56, 0, 0]} rotation-y={-Math.PI / 2} material={materials.civicPlaque}>
            <planeGeometry args={[0.88, 0.34]} />
          </mesh>
        </group>
      ))}
      {/* Espresso kiosk name fascia facing the central plaza promenade */}
      <mesh
        position={[7.22, 2.58, 10.64]}
        rotation-y={-Math.PI * 0.62}
        material={materials.cafePlaque}
      >
        <planeGeometry args={[1.18, 0.28]} />
      </mesh>

      {/* 8. Evening Warm Ground Light Pools & Courtyard PointLight */}
      {lampGlow > 0.04 &&
        CLOCK_SQUARE_LIGHT_POOLS.map(([lx, lz, size], idx) => (
          <mesh
            key={idx}
            position={[lx, 0.042, lz]}
            rotation-x={-Math.PI / 2}
            material={materials.lightPool}
            renderOrder={2}
          >
            <planeGeometry args={[size, size]} />
          </mesh>
        ))}
      {allowPointLight && (
        <pointLight
          position={[4.2, 4.6, 0]}
          color="#ffd08a"
          intensity={lampGlow * 1.65}
          distance={24}
          decay={2}
        />
      )}
    </group>
  );
}

// ============================================================================
// SHARED CIVIC PLAZAS ("garden" & "fountain" in full-city mode)
// ============================================================================

function SculptureGarden({ high }: { high: boolean }) {
  return (
    <group>
      {[
        { x: -4.2, z: -5.4, h: 1.5, r: 0.9, rot: 0.4 },
        { x: 3.8, z: -1.2, h: 1.9, r: 1.1, rot: 1.1 },
        { x: -1.4, z: 5.8, h: 1.3, r: 0.8, rot: 2.0 },
      ].map((p, i) => (
        <group key={i} position={[p.x, 0.035, p.z]} rotation-y={p.rot}>
          <mesh position={[0, 0.12, 0]} receiveShadow>
            <boxGeometry args={[1.72, 0.24, 1.72]} />
            <meshStandardMaterial color="#5c5852" roughness={0.7} />
          </mesh>
          <mesh position={[0, p.h / 2 + 0.16, 0]} castShadow={high} receiveShadow>
            <boxGeometry args={[1.32, p.h, 1.32]} />
            <meshStandardMaterial color="#dfd4c1" roughness={0.86} />
          </mesh>
          <mesh position={[0, p.h + p.r * 0.72 + 0.18, 0]} rotation={[0.5, 0.3, 0.2]} castShadow={high}>
            <torusKnotGeometry args={[p.r * 0.55, p.r * 0.17, 48, 10]} />
            <meshStandardMaterial color="#b48a4e" roughness={0.34} metalness={0.72} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function CivicFountain({ high, waterTex }: { high: boolean; waterTex: THREE.Texture }) {
  return (
    <group position={[0, 0.035, 0]}>
      <mesh position={[0, 0.28, 0]} castShadow={high} receiveShadow>
        <cylinderGeometry args={[6.4, 6.7, 0.56, 28]} />
        <meshStandardMaterial color="#dfd4c0" roughness={0.84} />
      </mesh>
      <mesh position={[0, 0.46, 0]} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[5.95, 28]} />
        <meshStandardMaterial
          map={waterTex}
          color="#58cee0"
          roughness={0.14}
          metalness={0.22}
          transparent
          opacity={0.88}
        />
      </mesh>
      <mesh position={[0, 1.25, 0]} castShadow={high}>
        <cylinderGeometry args={[1.15, 1.55, 1.75, 18]} />
        <meshStandardMaterial color="#d8ccb8" roughness={0.84} />
      </mesh>
      <mesh position={[0, 2.22, 0]} castShadow={high}>
        <cylinderGeometry args={[2.55, 1.15, 0.42, 22]} />
        <meshStandardMaterial color="#e6dbc7" roughness={0.82} />
      </mesh>
      <mesh position={[0, 3.15, 0]}>
        <cylinderGeometry args={[0.16, 0.42, 1.55, 12]} />
        <meshStandardMaterial color="#dff8ff" transparent opacity={0.74} roughness={0.2} />
      </mesh>
    </group>
  );
}

function StandardCivicPlaza({
  site,
  lampGlow,
}: {
  site: PlazaSite;
  lampGlow: number;
}) {
  const high = useQuality().tier === "high";
  const travertine = useMemo(() => createSharedPlazaTravertineTexture(), []);
  const waterTex = useMemo(() => createFountainWaterTexture(), []);
  const signTex = useMemo(
    () => createCivicPlaqueTexture(site.name.toUpperCase(), "SUNSET CITY CIVIC PARK"),
    [site.name],
  );
  const shrubGeo = useMemo(() => createShrubMassGeometry(3.4), []);
  const shrubTex = useMemo(() => foliageTexture(), []);

  useEffect(() => {
    return () => {
      travertine.dispose();
      waterTex.dispose();
      signTex.dispose();
      shrubGeo.dispose();
    };
  }, [travertine, waterTex, signTex, shrubGeo]);

  const streetEdgeX = site.x < 0 ? site.width / 2 - 0.6 : -site.width / 2 + 0.6;
  const rampSign = site.x < 0 ? 1 : -1;
  const hw = site.width / 2 - 2.4;
  const hl = site.length / 2 - 2.6;

  return (
    <group position={[site.x, 0, site.z]}>
      <mesh position={[0, 0.035, 0]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[site.width, site.length]} />
        <meshStandardMaterial map={travertine} roughness={0.86} />
      </mesh>
      {/* Sloped granite threshold ramp bridging plaza (0.035m) to boulevard sidewalk (0.15m) */}
      <mesh
        position={[rampSign * (site.width / 2 + 1.1), 0.088, 0]}
        rotation-z={rampSign * 0.05}
        receiveShadow
      >
        <boxGeometry args={[2.24, 0.06, site.length - 0.6]} />
        <meshStandardMaterial color="#cfc3ae" roughness={0.84} />
      </mesh>

      {/* Corner travertine planters with multi-lobed shrubs */}
      {[
        [-hw, -hl],
        [hw, -hl],
        [-hw, hl],
        [hw, hl],
      ].map(([x, z], i) => (
        <group key={i} position={[x, 0.035, z]}>
          <mesh position={[0, 0.28, 0]} castShadow={high} receiveShadow>
            <boxGeometry args={[2.5, 0.56, 2.5]} />
            <meshStandardMaterial color="#ded2be" roughness={0.86} />
          </mesh>
          <mesh position={[0, 0.58, 0]}>
            <boxGeometry args={[2.68, 0.08, 2.68]} />
            <meshStandardMaterial color="#5b5752" roughness={0.7} />
          </mesh>
          <mesh
            geometry={shrubGeo}
            position={[0, 0.96, 0]}
            scale={[1.45, 1.05, 1.45]}
            castShadow={high}
          >
            <meshStandardMaterial color="#4f7d44" map={shrubTex} roughness={0.86} />
          </mesh>
        </group>
      ))}

      {/* Slatted benches */}
      {[
        { x: -hw + 2.8, z: -hl + 0.4, ry: 0 },
        { x: hw - 2.8, z: -hl + 0.4, ry: 0 },
        { x: -hw + 2.8, z: hl - 0.4, ry: Math.PI },
        { x: hw - 2.8, z: hl - 0.4, ry: Math.PI },
      ].map((b, i) => (
        <group key={i} position={[b.x, 0.035, b.z]} rotation-y={b.ry}>
          <mesh position={[0, 0.44, 0]} castShadow={high}>
            <boxGeometry args={[2.1, 0.08, 0.54]} />
            <meshStandardMaterial color="#8f5c38" roughness={0.76} />
          </mesh>
          <mesh position={[0, 0.72, -0.22]} castShadow={high}>
            <boxGeometry args={[2.1, 0.36, 0.07]} />
            <meshStandardMaterial color="#8f5c38" roughness={0.76} />
          </mesh>
          {[-0.85, 0, 0.85].map((lx) => (
            <mesh key={lx} position={[lx, 0.22, 0]}>
              <boxGeometry args={[0.07, 0.44, 0.5]} />
              <meshStandardMaterial color="#2a2c2f" roughness={0.5} metalness={0.65} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Heritage lampposts */}
      {[
        [-hw + 0.6, 0],
        [hw - 0.6, 0],
        [0, -hl + 0.6],
        [0, hl - 0.6],
      ].map(([x, z], i) => (
        <group key={i} position={[x, 0.035, z]}>
          <mesh position={[0, 1.95, 0]} castShadow={high}>
            <cylinderGeometry args={[0.07, 0.12, 3.9, 10]} />
            <meshStandardMaterial color="#2a2c2f" roughness={0.48} metalness={0.68} />
          </mesh>
          <mesh position={[0, 4.02, 0]}>
            <sphereGeometry args={[0.24, 12, 10]} />
            <meshStandardMaterial
              color="#fff3d6"
              emissive="#ffd089"
              emissiveIntensity={0.22 + lampGlow * 1.9}
              roughness={0.28}
            />
          </mesh>
        </group>
      ))}

      {/* Civic entrance monument sign */}
      <group position={[streetEdgeX, 0.035, -hl + 2.4]} rotation-y={site.x < 0 ? Math.PI / 2 : -Math.PI / 2}>
        <mesh position={[0, 0.68, 0]} castShadow={high} receiveShadow>
          <boxGeometry args={[2.6, 1.36, 0.44]} />
          <meshStandardMaterial color="#dfd3bf" roughness={0.86} />
        </mesh>
        <mesh position={[0, 0.78, 0.23]}>
          <planeGeometry args={[2.2, 0.78]} />
          <meshStandardMaterial map={signTex} roughness={0.4} metalness={0.45} />
        </mesh>
        <mesh position={[0, 0.78, -0.23]} rotation-y={Math.PI}>
          <planeGeometry args={[2.2, 0.78]} />
          <meshStandardMaterial map={signTex} roughness={0.4} metalness={0.45} />
        </mesh>
      </group>

      {site.id === "garden" && <SculptureGarden high={high} />}
      {site.id === "fountain" && <CivicFountain high={high} waterTex={waterTex} />}
    </group>
  );
}

/** Named public squares carved out of the building strip. */
export function Plazas({ scope = "full" }: { scope?: WorldScope }) {
  const timeOfDay = useSettings((s) => s.preferences.timeOfDay);
  const weather = useSettings((s) => s.preferences.weather);
  const tier = useQuality().tier;
  const lampGlow = weatherLighting(getAtmosphere(timeOfDay), weather).streetLights;
  const wet = weather === "rain";
  const range = tier === "high" ? 340 : 220;
  const sites = useMemo(
    () => PLAZA_SITES.filter((site) => inWorldScope(site.z, scope, 12)),
    [scope],
  );

  return (
    <group>
      {sites.map((site) => (
        // The campanile and the civic squares are the heaviest single objects in the
        // city; stream them entirely rather than keeping them mounted city-wide.
        <StreamingSection
          key={site.id}
          z={site.z}
          range={range}
          from={site.z - site.length / 2 - 8}
          to={site.z + site.length / 2 + 8}
          hysteresis={2}
        >
          {site.id === "clock" ? (
            <ClockSquareLandmark site={site} lampGlow={lampGlow} wet={wet} />
          ) : (
            <StandardCivicPlaza site={site} lampGlow={lampGlow} />
          )}
        </StreamingSection>
      ))}
    </group>
  );
}
