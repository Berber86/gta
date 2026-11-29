import { useEffect, useMemo, useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { buildBuildingGeometry } from "./buildingGeometry";
import { ArchitectureDetails } from "./architecture/ArchitectureDetails";
import { Storefronts } from "./storefronts/Storefronts";
import { RoadWear } from "./roadSurface/RoadWear";
import { Manholes } from "./roadSurface/Manholes";
import { groupBySection } from "./performance/sections";
import { createBuildingLots, createCityBlocks, CROSS_STREET_NAMES } from "./composition/districts";
import { Plazas } from "./composition/Plazas";
import { DistrictBanners } from "./composition/DistrictBanners";
import { createAsphaltMaps, disposeAsphaltMaps } from "./roadSurface/asphaltTextures";
import { buildingSeed, usesOriginalRoof } from "./architecture/design";
import { useFrame, useThree } from "@react-three/fiber";
import { createPalmFrondGeometry, palmTrunkPose } from "./vegetation/palmGeometry";
import { supportedAnisotropy } from "./performance/quality";
import { signalClock, signalPhase } from "./trafficSignals";
import { createStreetLights } from "./graphics/streetLights";
import { useSettings } from "./settings/store";
import { getAtmosphere, weatherLighting } from "./graphics/atmosphere";
import { surfaceLighting } from "./graphics/surfaceLighting";
import { sidewalkTexture, lotTexture, facadeTexture, frondTexture, foliageTexture, barkTexture, billboardTexture, rng } from "./textures";
import { ROAD_START, ROAD_END, CROSS_STREETS, CROSS_HALF, CITY_HALF_WIDTH, LANDMARKS } from "./world";

const ROAD_LEN = 760;
const Z_START = ROAD_START;
const Z_END = ROAD_END;
const CROSS = [...CROSS_STREETS];

const dummy = new THREE.Object3D();

function inCross(z: number, margin = 0) {
  return CROSS.some((c) => Math.abs(z - c) < CROSS_HALF + margin);
}

/** Blocks between cross streets: [zFrom (higher), zTo (lower)] */
const BLOCKS = createCityBlocks();

/* ------------------------------------------------------------------ road */
function Road() {
  const weather = useSettings((state) => state.preferences.weather);
  const time = useSettings((state) => state.preferences.timeOfDay);
  const surface = surfaceLighting(time, weather);
  const gl = useThree((state) => state.gl);
  const anisotropy = supportedAnisotropy(gl.capabilities.getMaxAnisotropy());
  // All maps have the same world-space repeat so aggregate, normals and
  // roughness align. Cross streets use a subtly different asphalt mix.
  const arterial = useMemo(() => createAsphaltMaps("arterial", 2, ROAD_LEN / 7, anisotropy), [anisotropy]);
  const cross = useMemo(() => createAsphaltMaps("cross", CITY_HALF_WIDTH * 2 / 7, CROSS_HALF * 2 / 7, anisotropy), [anisotropy]);
  useEffect(() => () => { disposeAsphaltMaps(arterial); disposeAsphaltMaps(cross); }, [arterial, cross]);
  const walkTiles = useMemo(() => BLOCKS.map(([a, b]) => {
    const t = sidewalkTexture().clone();
    t.repeat.set(2, (a - b) / 2);
    t.needsUpdate = true;
    return t;
  }), []);
  const dashRef = useRef<THREE.InstancedMesh>(null);
  const zebraRef = useRef<THREE.InstancedMesh>(null);
  const crossZebraRef = useRef<THREE.InstancedMesh>(null);
  const dashCount = Math.ceil(ROAD_LEN / 6) * 6;
  const zebraCount = CROSS.length * 3 * 2 * 10;

  useLayoutEffect(() => {
    const m = dashRef.current;
    if (m) {
      let i = 0;
      for (let z = Z_START; z > Z_END; z -= 6) {
        for (const avenue of [-78, 0, 78]) for (const x of [-3.5, 3.5]) {
          dummy.position.set(avenue + x, 0.012, z);
          dummy.rotation.set(-Math.PI / 2, 0, 0);
          dummy.scale.set(1, inCross(z, 4) ? 0.0001 : 1, 1);
          dummy.updateMatrix();
          m.setMatrixAt(i++, dummy.matrix);
        }
      }
      m.instanceMatrix.needsUpdate = true;
    }
    const zb = zebraRef.current;
    if (zb) {
      let i = 0;
      for (const c of CROSS) {
        for (const avenue of [-78, 0, 78]) for (const side of [-1, 1]) {
          const z = c + side * (CROSS_HALF + 2.2);
          for (let k = 0; k < 10; k++) {
            dummy.position.set(avenue - 5.85 + k * 1.3, 0.013, z);
            dummy.rotation.set(-Math.PI / 2, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            zb.setMatrixAt(i++, dummy.matrix);
          }
        }
      }
      zb.instanceMatrix.needsUpdate = true;
    }
    const horizontal = crossZebraRef.current;
    if (horizontal) {
      let i = 0;
      for (const c of CROSS) for (const avenue of [-78, 0, 78]) for (const side of [-1, 1]) {
        for (let k = 0; k < 10; k++) {
          dummy.position.set(avenue + side * 10.2, 0.014, c - 5.85 + k * 1.3);
          dummy.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          horizontal.setMatrixAt(i++, dummy.matrix);
        }
      }
      horizontal.instanceMatrix.needsUpdate = true;
    }
  }, []);

  const zc = Z_START - ROAD_LEN / 2;
  const roadMat = (
    <meshStandardMaterial map={arterial.color} normalMap={arterial.normal} normalScale={new THREE.Vector2(0.35, 0.35)} roughnessMap={arterial.roughness} color={surface.asphaltTint} roughness={surface.asphaltRoughness} metalness={surface.asphaltMetalness} envMapIntensity={surface.asphaltEnvironment} />
  );
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, zc]} receiveShadow>
        <planeGeometry args={[14, ROAD_LEN]} />
        {roadMat}
      </mesh>
      {/* cross streets */}
      {CROSS.map((c) => (
        <mesh key={c} rotation-x={-Math.PI / 2} position={[0, 0.004, c]} receiveShadow>
          <planeGeometry args={[CITY_HALF_WIDTH * 2, CROSS_HALF * 2]} />
          <meshStandardMaterial map={cross.color} normalMap={cross.normal} normalScale={new THREE.Vector2(0.35, 0.35)} roughnessMap={cross.roughness} color={surface.asphaltTint} roughness={surface.asphaltRoughness} metalness={surface.asphaltMetalness} envMapIntensity={surface.asphaltEnvironment} />
        </mesh>
      ))}
      {/* Two parallel avenues connect all the cross streets. */}
      {[-78, 78].map((x) => <group key={x}>
        <mesh rotation-x={-Math.PI / 2} position={[x, 0.001, zc]} receiveShadow>
          <planeGeometry args={[14, ROAD_LEN]} />
          {roadMat}
        </mesh>
        {BLOCKS.map(([a, b], i) => <group key={i}>
          {[-0.18, 0.18].map((offset) => <mesh key={offset} rotation-x={-Math.PI / 2} position={[x + offset, 0.012, (a + b) / 2]}>
            <planeGeometry args={[0.16, Math.max(0.1, a - b - 1)]} />
            <meshStandardMaterial color="#d9a93a" roughness={0.8} />
          </mesh>)}
          {[-9, 9].map((offset) => <group key={offset}>
            <mesh position={[x + offset, 0.075, (a + b) / 2]} receiveShadow>
              <boxGeometry args={[4, 0.15, a - b]} />
              <meshStandardMaterial map={walkTiles[i]} roughness={0.9} />
            </mesh>
            <mesh position={[x + offset - Math.sign(offset) * 2.02, 0.07, (a + b) / 2]}>
              <boxGeometry args={[0.1, 0.15, a - b]} />
              <meshStandardMaterial color="#b9b4aa" roughness={0.8} />
            </mesh>
          </group>)}
        </group>)}
      </group>)}
      {CROSS.flatMap((z) => [[-118, -86], [-70, -8], [8, 70], [86, 118]].map(([a, b]) =>
        [-0.18, 0.18].map((offset) => <mesh key={`${z}-${a}-${offset}`} rotation-x={-Math.PI / 2} position={[(a + b) / 2, 0.013, z + offset]}>
          <planeGeometry args={[b - a, 0.16]} /><meshStandardMaterial color="#d9a93a" roughness={0.8} />
        </mesh>)))}
      {/* centre double yellow (broken at crossings) */}
      {BLOCKS.map(([a, b], i) =>
        [-0.18, 0.18].map((x) => (
          <mesh key={`${i}${x}`} rotation-x={-Math.PI / 2} position={[x, 0.012, (a + b) / 2]}>
            <planeGeometry args={[0.16, a - b - 6]} />
            <meshStandardMaterial color="#d9a93a" roughness={0.7} />
          </mesh>
        ))
      )}
      {BLOCKS.map(([a, b], i) => [-6.6, 6.6].map((x) => (
        <mesh key={`${i}-${x}`} rotation-x={-Math.PI / 2} position={[x, 0.012, (a + b) / 2]}>
          <planeGeometry args={[0.18, a - b]} />
          <meshStandardMaterial color="#e8e8e2" roughness={0.7} />
        </mesh>
      )))}
      {/* Stop lines sit before each crosswalk, not across the intersection. */}
      {CROSS.flatMap((c) => [-1, 1].map((side) => (
        <mesh key={`${c}-${side}`} rotation-x={-Math.PI / 2} position={[side * 3.45, 0.015, c + side * (CROSS_HALF + 5)]}>
          <planeGeometry args={[6.6, 0.4]} />
          <meshStandardMaterial color="#e2e2da" roughness={0.9} />
        </mesh>
      )))}
      <instancedMesh ref={dashRef} args={[undefined, undefined, dashCount]}>
        <planeGeometry args={[0.22, 3]} />
        <meshStandardMaterial color="#e6e6e0" roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={zebraRef} args={[undefined, undefined, zebraCount]}>
        <planeGeometry args={[0.85, 3.2]} />
        <meshStandardMaterial color="#e9e9e2" roughness={0.65} />
      </instancedMesh>
      <instancedMesh ref={crossZebraRef} args={[undefined, undefined, zebraCount]}>
        <planeGeometry args={[0.85, 3.2]} />
        <meshStandardMaterial color="#e4e4dc" roughness={0.78} />
      </instancedMesh>
      {/* sidewalk segments per block */}
      {BLOCKS.map(([a, b], i) =>
        [-9, 9].map((x) => {
          return (
            <group key={`${i}${x}`}>
              <mesh position={[x, 0.075, (a + b) / 2]} receiveShadow castShadow>
                <boxGeometry args={[4, 0.15, a - b]} />
                <meshStandardMaterial map={walkTiles[i]} roughness={0.9} />
              </mesh>
              {/* curb stone */}
              <mesh position={[x - Math.sign(x) * 2.02, 0.07, (a + b) / 2]}>
                <boxGeometry args={[0.1, 0.15, a - b]} />
                <meshStandardMaterial color="#b9b4aa" roughness={0.8} />
              </mesh>
            </group>
          );
        })
      )}
      {/* ground */}
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.02, zc]} receiveShadow>
        <planeGeometry args={[CITY_HALF_WIDTH * 2, ROAD_LEN]} />
        <meshStandardMaterial color="#5c564d" roughness={1} />
      </mesh>
    </group>
  );
}

/* Ground between streets gets a separate surface instead of featureless brown. */
function GroundLots() {
  const lots = useMemo(() => BLOCKS.flatMap(([a, b]) => {
    const top = Math.min(a, ROAD_START);
    const bottom = Math.max(b, ROAD_END);
    if (top <= bottom) return [];
    return [-1, 1].flatMap((side) => [
      { x: side * 39.2, width: 54.5, z: (top + bottom) / 2, length: top - bottom },
      { x: side * 104.5, width: 30, z: (top + bottom) / 2, length: top - bottom },
    ]);
  }), []);
  const maps = useMemo(() => lots.map((lot) => {
    const texture = lotTexture().clone();
    texture.repeat.set(lot.width / 8, lot.length / 8);
    texture.needsUpdate = true;
    return texture;
  }), [lots]);
  return <group>{lots.map((lot, i) => <mesh key={i} rotation-x={-Math.PI / 2} position={[lot.x, -0.01, lot.z]} receiveShadow>
    <planeGeometry args={[lot.width, lot.length]} />
    <meshStandardMaterial map={maps[i]} roughness={1} />
  </mesh>)}</group>;
}

/* Street-scale geometry makes the roadway read as a maintained, lived-in surface
   rather than one repeating texture. Instancing keeps the added draw calls low. */
function StreetDetail() {
  const drains = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    for (let i = 0; i < 40; i++) {
      const z = 45 - i * 18.5;
      dummy.position.set(i % 2 ? -6.72 : 6.72, 0.02, z);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.setScalar(inCross(z, 4) ? 0.001 : 1);
      dummy.updateMatrix();
      drains.current!.setMatrixAt(i, dummy.matrix);
    }
    for (const mesh of [drains.current]) if (mesh) mesh.instanceMatrix.needsUpdate = true;
  }, []);
  return <group>
    <instancedMesh ref={drains} args={[undefined, undefined, 40]}>
      <planeGeometry args={[0.45, 1.05]} />
      <meshStandardMaterial color="#303432" metalness={0.55} roughness={0.8} />
    </instancedMesh>
  </group>;
}

/* ------------------------------------------------------------- buildings */
interface B {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  v: number;
  tank: boolean;
}

function Buildings() {
  const data = useMemo(() => createBuildingLots(), []);

  const groups = useMemo(() => {
    const byV: Record<number, B[]> = {};
    data.forEach((b) => (byV[b.v] ||= []).push(b));
    return byV;
  }, [data]);

  return (
    <>
      <RooftopDetails list={data.filter(usesOriginalRoof)} />
      <RoofClutter list={data} />
      <ArchitectureDetails buildings={data} />
      <Storefronts buildings={data} />
      {Object.entries(groups).map(([v, list]) => (
        <BuildingGroup key={v} variant={+v} list={list} />
      ))}
    </>
  );
}

const roofMat = new THREE.MeshStandardMaterial({ color: "#4e4a45", roughness: 0.95 });
const parapetMat = new THREE.MeshStandardMaterial({ color: "#6a645c", roughness: 0.9 });
const acMat = new THREE.MeshStandardMaterial({ color: "#a0a39f", roughness: 0.5, metalness: 0.5 });
const tankMat = new THREE.MeshStandardMaterial({ color: "#6b4b35", roughness: 0.9 });
const antennaMat = new THREE.MeshStandardMaterial({ color: "#34383a", metalness: 0.55, roughness: 0.62 });
const dishMat = new THREE.MeshStandardMaterial({ color: "#b9bcbd", metalness: 0.35, roughness: 0.55, side: THREE.DoubleSide });

/** Batched rooftop details: real perimeter parapets leave the roof visible. */
function RooftopDetails({ list }: { list: B[] }) {
  const walls = useRef<THREE.InstancedMesh>(null);
  const units = useRef<THREE.InstancedMesh>(null);
  const tanks = useRef<THREE.InstancedMesh>(null);
  const caps = useRef<THREE.InstancedMesh>(null);
  const legs = useRef<THREE.InstancedMesh>(null);
  const tankBuildings = useMemo(() => list.filter((b) => b.tank), [list]);
  useLayoutEffect(() => {
    if (!walls.current || !units.current || !tanks.current || !caps.current || !legs.current) return;
    list.forEach((b, i) => {
      const edges = [
        { x: b.x, z: b.z - b.w / 2, sx: b.d, sz: 0.24 },
        { x: b.x, z: b.z + b.w / 2, sx: b.d, sz: 0.24 },
        { x: b.x - b.d / 2, z: b.z, sx: 0.24, sz: b.w },
        { x: b.x + b.d / 2, z: b.z, sx: 0.24, sz: b.w },
      ];
      edges.forEach((edge, k) => {
        dummy.position.set(edge.x, b.h + 0.35, edge.z);
        dummy.rotation.set(0, 0, 0); dummy.scale.set(edge.sx, 0.7, edge.sz); dummy.updateMatrix();
        walls.current!.setMatrixAt(i * 4 + k, dummy.matrix);
      });
      dummy.position.set(b.x + b.d * 0.2, b.h + 0.7, b.z - b.w * 0.2);
      dummy.scale.set(2.2, 1.4, 2.2); dummy.updateMatrix(); units.current!.setMatrixAt(i, dummy.matrix);
    });
    tankBuildings.forEach((b, i) => {
      const x = b.x - b.d * 0.2, z = b.z + b.w * 0.2;
      dummy.rotation.set(0, 0, 0); dummy.position.set(x, b.h + 2.8, z);
      dummy.scale.set(1.5, 3.2, 1.5); dummy.updateMatrix(); tanks.current!.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x, b.h + 4.8, z); dummy.scale.set(1.6, 0.9, 1.6); dummy.updateMatrix(); caps.current!.setMatrixAt(i, dummy.matrix);
      let j = 0;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        dummy.position.set(x + sx, b.h + 0.6, z + sz); dummy.scale.set(0.15, 1.2, 0.15);
        dummy.updateMatrix(); legs.current!.setMatrixAt(i * 4 + j++, dummy.matrix);
      }
    });
    for (const mesh of [walls.current, units.current, tanks.current, caps.current, legs.current]) mesh.instanceMatrix.needsUpdate = true;
  }, [list, tankBuildings]);
  return <>
    <instancedMesh ref={walls} args={[undefined, undefined, list.length * 4]} material={parapetMat} castShadow><boxGeometry /></instancedMesh>
    <instancedMesh ref={units} args={[undefined, undefined, list.length]} material={acMat} castShadow><boxGeometry /></instancedMesh>
    <instancedMesh ref={tanks} args={[undefined, undefined, tankBuildings.length]} material={tankMat} castShadow><cylinderGeometry args={[1, 1, 1, 12]} /></instancedMesh>
    <instancedMesh ref={caps} args={[undefined, undefined, tankBuildings.length]} material={tankMat} castShadow><coneGeometry args={[1, 1, 12]} /></instancedMesh>
    <instancedMesh ref={legs} args={[undefined, undefined, tankBuildings.length * 4]} material={acMat}><boxGeometry /></instancedMesh>
  </>;
}

interface RoofItem {
  x: number;
  y: number;
  z: number;
  height: number;
  yaw: number;
  dish: boolean;
  pipes: number;
}

/** Antennas, dishes and vent pipes break up roof silhouettes against the sky. */
function RoofClutter({ list }: { list: B[] }) {
  const items = useMemo<RoofItem[]>(() => list.map((b) => {
    const seed = buildingSeed(b);
    const r1 = ((seed >>> 8) % 997) / 997;
    const r2 = ((seed >>> 15) % 991) / 991;
    const r3 = ((seed >>> 22) % 983) / 983;
    return {
      x: b.x + (r1 - 0.5) * b.d * 0.55,
      y: b.h,
      z: b.z + (r2 - 0.5) * b.w * 0.55,
      height: 1.7 + r3 * 2.4,
      yaw: r1 * Math.PI * 2,
      dish: r2 > 0.58,
      pipes: 1 + Math.floor(r3 * 2.6),
    };
  }), [list]);
  const masts = items.filter((item) => item.height > 2.1);
  const dishes = items.filter((item) => item.dish);
  const pipes = items.flatMap((item) => Array.from({ length: item.pipes }, (_, k) => ({
    x: item.x + ((k * 37 % 11) / 11 - 0.5) * 3.4,
    z: item.z + ((k * 53 % 13) / 13 - 0.5) * 3.4,
    y: item.y,
  })));
  const mastsRef = useRef<THREE.InstancedMesh>(null);
  const barsRef = useRef<THREE.InstancedMesh>(null);
  const dishesRef = useRef<THREE.InstancedMesh>(null);
  const pipesRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mastsRef.current || !barsRef.current || !dishesRef.current || !pipesRef.current) return;
    masts.forEach((item, i) => {
      dummy.position.set(item.x, item.y + item.height / 2, item.z);
      dummy.rotation.set(0, item.yaw, 0);
      dummy.scale.set(1, item.height / 2.5, 1);
      dummy.updateMatrix();
      mastsRef.current!.setMatrixAt(i, dummy.matrix);
      for (const [k, dy] of [0.72, 0.92].entries()) {
        dummy.position.set(item.x, item.y + item.height * dy, item.z);
        dummy.rotation.set(0, item.yaw + k * 0.7, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        barsRef.current!.setMatrixAt(i * 2 + k, dummy.matrix);
      }
    });
    dishes.forEach((item, i) => {
      dummy.position.set(item.x + 1.1, item.y + 0.55, item.z - 1.1);
      dummy.rotation.set(-1.12, item.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      dishesRef.current!.setMatrixAt(i, dummy.matrix);
    });
    pipes.forEach((item, i) => {
      dummy.position.set(item.x, item.y + 0.4, item.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      pipesRef.current!.setMatrixAt(i, dummy.matrix);
    });
    for (const mesh of [mastsRef.current, barsRef.current, dishesRef.current, pipesRef.current]) mesh.instanceMatrix.needsUpdate = true;
  }, [masts, dishes, pipes]);
  return <>
    <instancedMesh ref={mastsRef} args={[undefined, undefined, masts.length]} material={antennaMat} castShadow><boxGeometry args={[0.09, 2.5, 0.09]} /></instancedMesh>
    <instancedMesh ref={barsRef} args={[undefined, undefined, masts.length * 2]} material={antennaMat}><boxGeometry args={[0.85, 0.05, 0.05]} /></instancedMesh>
    <instancedMesh ref={dishesRef} args={[undefined, undefined, dishes.length]} material={dishMat} castShadow><cylinderGeometry args={[0.45, 0.45, 0.07, 10]} /></instancedMesh>
    <instancedMesh ref={pipesRef} args={[undefined, undefined, pipes.length]} material={acMat} castShadow><cylinderGeometry args={[0.14, 0.16, 0.8, 8]} /></instancedMesh>
  </>;
}

const balconySlab = new THREE.MeshStandardMaterial({ color: "#b4aa9b", roughness: 0.9 });
const balconyRail = new THREE.MeshStandardMaterial({ color: "#45494a", metalness: 0.6, roughness: 0.55 });
function BuildingDetails({ list, variant }: { list: B[]; variant: number }) {
  const items = useMemo(() => {
    if (variant % 3 === 1) return [];
    return list.flatMap((b) => {
      if (Math.abs(b.x) >= 26 || b.h < 9.6 || b.w < 10) return [];
      const side = Math.sign(b.x);
      const x = b.x - side * (b.d / 2 + 0.5);
      const out: { x: number; y: number; z: number; side: number }[] = [];
      for (let y = 6.4; y < Math.min(b.h - 1.5, 19); y += 6.4) {
        for (let z = -b.w / 2 + 3; z < b.w / 2 - 2; z += 6) out.push({ x, y, z: b.z + z, side });
      }
      return out;
    });
  }, [list, variant]);
  const slabs = useRef<THREE.InstancedMesh>(null);
  const rails = useRef<THREE.InstancedMesh>(null);
  const supports = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!slabs.current || !rails.current || !supports.current) return;
    items.forEach((item, i) => {
      dummy.position.set(item.x, item.y, item.z);
      dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      slabs.current!.setMatrixAt(i, dummy.matrix);
      dummy.position.set(item.x - item.side * 0.48, item.y + 0.85, item.z);
      dummy.updateMatrix(); rails.current!.setMatrixAt(i, dummy.matrix);
      for (const [k, dz] of [-1, 1].entries()) {
        dummy.position.set(item.x - item.side * 0.48, item.y + 0.43, item.z + dz * 1.15);
        dummy.updateMatrix(); supports.current!.setMatrixAt(i * 2 + k, dummy.matrix);
      }
    });
    slabs.current.instanceMatrix.needsUpdate = true;
    rails.current.instanceMatrix.needsUpdate = true;
    supports.current.instanceMatrix.needsUpdate = true;
  }, [items]);
  if (!items.length) return null;
  return <>
    <instancedMesh ref={slabs} args={[undefined, undefined, items.length]} material={balconySlab} castShadow receiveShadow><boxGeometry args={[1.1, 0.16, 2.5]} /></instancedMesh>
    <instancedMesh ref={rails} args={[undefined, undefined, items.length]} material={balconyRail} castShadow><boxGeometry args={[0.07, 0.08, 2.4]} /></instancedMesh>
    <instancedMesh ref={supports} args={[undefined, undefined, items.length * 2]} material={balconyRail}><boxGeometry args={[0.07, 0.84, 0.07]} /></instancedMesh>
  </>;
}

function BuildingGroup({ variant, list }: { variant: number; list: B[] }) {
  const f = useMemo(() => facadeTexture(variant), [variant]);
  const time = useSettings((state) => state.preferences.timeOfDay);
  const weather = useSettings((state) => state.preferences.weather);
  const facadeMaterial = useMemo(() => new THREE.MeshStandardMaterial({
    map: f.map, emissiveMap: f.emissive, normalMap: f.normal, roughnessMap: f.roughness,
    normalScale: new THREE.Vector2(1, 1), emissive: new THREE.Color("#ffb67a"),
    emissiveIntensity: 0, roughness: 1, metalness: 0,
  }), [f]);
  const emission = surfaceLighting(time, weather).windowEmission;
  useLayoutEffect(() => { facadeMaterial.emissiveIntensity = emission; }, [facadeMaterial, emission]);
  useEffect(() => () => facadeMaterial.dispose(), [facadeMaterial]);
  // Batch in short sections so the renderer can still cull off-screen city blocks.
  const batches = useMemo(() => {
    const sections = new Map<number, B[]>();
    for (const b of list) {
      const section = Math.floor((Z_START - b.z) / 100);
      const group = sections.get(section) ?? [];
      group.push(b); sections.set(section, group);
    }
    return [...sections.entries()].map(([key, buildings]) => ({
      key, ...buildBuildingGeometry(buildings, f.tileW, f.tileH),
    }));
  }, [f, list]);
  return (
    <>
      <BuildingDetails list={list} variant={variant} />
      {batches.map((batch) => <group key={batch.key}>
        <mesh geometry={batch.walls} material={facadeMaterial} castShadow receiveShadow />
        <mesh geometry={batch.roofs} material={roofMat} receiveShadow />
      </group>)}
    </>
  );
}

/* ----------------------------------------------------------------- palms */
interface PalmItem { x: number; z: number; h: number; lean: number; rot: number }
function Palms() {
  const items = useMemo(() => {
    const r = rng(31);
    const arr: PalmItem[] = [];
    for (const avenue of [-78, 0, 78]) for (const side of [-1, 1]) {
      const spacing = avenue === 0 ? 26 : 52;
      for (let z = Z_START - 6 + (side > 0 ? 0 : spacing / 2); z > Z_END; z -= spacing) {
        if (inCross(z, 4)) continue;
        arr.push({ x: avenue + side * 8.0 + (r() - 0.5) * 0.6, z, h: 8 + r() * 5, lean: (r() - 0.5) * 0.14, rot: r() * Math.PI * 2 });
      }
    }
    return arr;
  }, []);
  const sections = useMemo(() => groupBySection(items), [items]);
  return <>{sections.map((section) => <PalmBatch key={section.section} items={section.items} />)}</>;
}

function PalmBatch({ items }: { items: PalmItem[] }) {
  const frond = useMemo(() => frondTexture(), []);
  const bark = useMemo(() => barkTexture(true), []);
  const frondGeometry = useMemo(() => createPalmFrondGeometry(), []);
  useEffect(() => () => frondGeometry.dispose(), [frondGeometry]);
  const trunks = useRef<THREE.InstancedMesh>(null);
  const fronds = useRef<THREE.InstancedMesh>(null);
  const crowns = useRef<THREE.InstancedMesh>(null);
  const FR = 13;
  useLayoutEffect(() => {
    const t = trunks.current,
      f = fronds.current;
    const c = crowns.current;
    if (!t || !f || !c) return;
    items.forEach((p, i) => {
      const pose = palmTrunkPose(p.x, p.z, p.h, p.lean);
      dummy.position.set(pose.centerX, pose.centerY, p.z);
      dummy.rotation.set(0, 0, p.lean);
      dummy.scale.set(1, p.h / 8, 1);
      dummy.updateMatrix();
      t.setMatrixAt(i, dummy.matrix);
      dummy.position.set(pose.topX, pose.topY + 0.15, p.z);
      dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      c.setMatrixAt(i, dummy.matrix);
      for (let k = 0; k < FR; k++) {
        const a = p.rot + (k / FR) * Math.PI * 2 + ((k % 2) * 0.2);
        const tilt = -0.10 + (k % 3) * 0.12;
        dummy.position.set(pose.topX, pose.topY + 0.2, p.z);
        dummy.rotation.set(0, a, tilt);
        const length = 0.88 + (k % 4) * 0.07;
        dummy.scale.set(length, 1, 0.9 + (k % 3) * 0.08);
        dummy.updateMatrix();
        f.setMatrixAt(i * FR + k, dummy.matrix);
      }
    });
    for (const mesh of [t, f, c]) { mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); }
  }, [items]);

  return (
    <>
      <instancedMesh ref={trunks} args={[undefined, undefined, items.length]} castShadow receiveShadow>
        <cylinderGeometry args={[0.17, 0.32, 8, 9]} />
        <meshStandardMaterial map={bark} roughness={1} />
      </instancedMesh>
      <instancedMesh ref={fronds} args={[frondGeometry, undefined, items.length * FR]} castShadow>
        <meshStandardMaterial map={frond} alphaTest={0.4} side={THREE.DoubleSide} roughness={0.85} />
      </instancedMesh>
      <instancedMesh ref={crowns} args={[undefined, undefined, items.length]}>
        <sphereGeometry args={[0.5, 8, 8]} />
        <meshStandardMaterial color="#5a4a2a" roughness={1} />
      </instancedMesh>
    </>
  );
}

/* ----------------------------------------------------------------- trees */
interface TreeItem { x: number; z: number; side: number; s: number; seed: number }
function Trees() {
  const items = useMemo(() => {
    const r = rng(77);
    const arr: TreeItem[] = [];
    for (const avenue of [-78, 0, 78]) for (let z = Z_START - 20; z > Z_END; z -= avenue === 0 ? 44 : 88) {
      if (inCross(z, 8)) continue;
      const side = r() > 0.5 ? 1 : -1;
      arr.push({ x: avenue + side * 9.6, side, z, s: 0.9 + r() * 0.5, seed: r() * 100 });
    }
    return arr;
  }, []);
  const sections = useMemo(() => groupBySection(items), [items]);
  return <>{sections.map((section) => <TreeBatch key={section.section} items={section.items} section={section.section} />)}</>;
}

function TreeBatch({ items, section }: { items: TreeItem[]; section: number }) {
  const foliage = useMemo(() => foliageTexture(), []);
  const bark = useMemo(() => barkTexture(), []);
  const CARDS = 22;
  const cards = useRef<THREE.InstancedMesh>(null);
  const trunks = useRef<THREE.InstancedMesh>(null);
  const branches = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!cards.current || !trunks.current || !branches.current) return;
    const r = rng(5 + section * 137);
    items.forEach((t, i) => {
      dummy.position.set(t.x, 2.6 * t.s, t.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(t.s, t.s, t.s);
      dummy.updateMatrix();
      trunks.current!.setMatrixAt(i, dummy.matrix);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + t.seed;
        dummy.position.set(t.x + Math.cos(a) * 0.9 * t.s, 5.6 * t.s, t.z + Math.sin(a) * 0.9 * t.s);
        dummy.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6);
        dummy.scale.set(t.s, t.s, t.s);
        dummy.updateMatrix();
        branches.current!.setMatrixAt(i * 3 + k, dummy.matrix);
      }
      for (let k = 0; k < CARDS; k++) {
        const a = r() * Math.PI * 2;
        const rad = Math.sqrt(r()) * 2.7 * t.s;
        // lean canopy toward the road
        const cx = t.x - t.side * 1.3 * t.s + Math.cos(a) * rad;
        const cy = (7.6 + (r() - 0.5) * 2.6) * t.s;
        const cz = t.z + Math.sin(a) * rad;
        dummy.position.set(cx, cy, cz);
        dummy.rotation.set((r() - 0.5) * 1.2, r() * Math.PI, (r() - 0.5) * 1.2);
        const sc = (3.2 + r() * 2.2) * t.s;
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        cards.current!.setMatrixAt(i * CARDS + k, dummy.matrix);
        const tint = new THREE.Color().setHSL(0.26 + r() * 0.035, 0.15 + r() * 0.12, 0.66 + r() * 0.18);
        cards.current!.setColorAt(i * CARDS + k, tint);
      }
    });
    for (const mesh of [cards.current, trunks.current, branches.current]) { mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); }
    if (cards.current.instanceColor) cards.current.instanceColor.needsUpdate = true;
  }, [items, section]);
  return (
    <>
      <instancedMesh ref={trunks} args={[undefined, undefined, items.length]} castShadow>
        <cylinderGeometry args={[0.28, 0.45, 5.2, 8]} />
        <meshStandardMaterial map={bark} roughness={1} />
      </instancedMesh>
      <instancedMesh ref={branches} args={[undefined, undefined, items.length * 3]} castShadow>
        <cylinderGeometry args={[0.1, 0.22, 3, 6]} />
        <meshStandardMaterial map={bark} roughness={1} />
      </instancedMesh>
      <instancedMesh ref={cards} args={[undefined, undefined, items.length * CARDS]} castShadow>
        <planeGeometry args={[1, 1]} />
        <meshStandardMaterial map={foliage} alphaTest={0.42} side={THREE.DoubleSide} roughness={0.9} color="#cfd8c0" />
      </instancedMesh>
    </>
  );
}

/* ----------------------------------------------------------------- lamps */
const poleMat = new THREE.MeshStandardMaterial({ color: "#3b3f45", roughness: 0.5, metalness: 0.7 });
function Lamps() {
  const poles = useRef<THREE.InstancedMesh>(null);
  const arms = useRef<THREE.InstancedMesh>(null);
  const heads = useRef<THREE.InstancedMesh>(null);
  const items = useMemo(createStreetLights, []);
  const timeOfDay = useSettings((state) => state.preferences.timeOfDay);
  const weather = useSettings((state) => state.preferences.weather);
  const lampIntensity = weatherLighting(getAtmosphere(timeOfDay), weather).streetLights;
  useLayoutEffect(() => {
    if (!poles.current || !arms.current || !heads.current) return;
    items.forEach((l, i) => {
      dummy.position.set(l.x, 4.5, l.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.current!.setMatrixAt(i, dummy.matrix);
      dummy.position.set(l.x - l.side * 1.6, 8.85, l.z);
      dummy.rotation.set(0, 0, l.side * 0.12);
      dummy.updateMatrix();
      arms.current!.setMatrixAt(i, dummy.matrix);
      dummy.position.set(l.x - l.side * 3.1, 8.6, l.z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      heads.current!.setMatrixAt(i, dummy.matrix);
    });
    poles.current.instanceMatrix.needsUpdate = true;
    arms.current.instanceMatrix.needsUpdate = true;
    heads.current.instanceMatrix.needsUpdate = true;
  }, [items]);
  return (
    <>
      <instancedMesh ref={poles} args={[undefined, undefined, items.length]} material={poleMat} castShadow>
        <cylinderGeometry args={[0.08, 0.15, 9, 8]} />
      </instancedMesh>
      <instancedMesh ref={arms} args={[undefined, undefined, items.length]} material={poleMat}>
        <boxGeometry args={[3.4, 0.12, 0.12]} />
      </instancedMesh>
      <instancedMesh ref={heads} args={[undefined, undefined, items.length]}>
        <boxGeometry args={[1.0, 0.2, 0.45]} />
        <meshStandardMaterial color="#fff2d0" emissive="#ffd890" emissiveIntensity={0.2 + lampIntensity * 2.5} />
      </instancedMesh>
    </>
  );
}

/* --------------------------------------------------------- street props */
interface SignalFixture { x: number; z: number; side: number; intersection: number }

/** Signals share four draws instead of hundreds of separate meshes/materials. */
function TrafficSignals({ lights }: { lights: SignalFixture[] }) {
  const poles = useRef<THREE.InstancedMesh>(null);
  const arms = useRef<THREE.InstancedMesh>(null);
  const housings = useRef<THREE.InstancedMesh>(null);
  const bulbs = useRef<THREE.InstancedMesh>(null);
  const phases = useRef<string[]>([]);
  const tint = useMemo(() => new THREE.Color(), []);
  const colors = useMemo(() => [new THREE.Color("#e22d22"), new THREE.Color("#f0a923"), new THREE.Color("#37db70")], []);
  useLayoutEffect(() => {
    if (!poles.current || !arms.current || !housings.current || !bulbs.current) return;
    const obj = new THREE.Object3D();
    lights.forEach((light, index) => {
      obj.rotation.set(0, 0, 0); obj.scale.set(1, 1, 1);
      obj.position.set(light.x, 3, light.z); obj.updateMatrix(); poles.current!.setMatrixAt(index, obj.matrix);
      obj.position.set(light.x - light.side * 3.2, 5.9, light.z); obj.updateMatrix(); arms.current!.setMatrixAt(index, obj.matrix);
      obj.position.set(light.x - light.side * 5.4, 5.2, light.z); obj.updateMatrix(); housings.current!.setMatrixAt(index, obj.matrix);
      for (let k = 0; k < 3; k++) {
        obj.position.set(light.x - light.side * 5.4, 5.58 - k * 0.38, light.z + light.side * 0.17);
        obj.updateMatrix(); bulbs.current!.setMatrixAt(index * 3 + k, obj.matrix);
        bulbs.current!.setColorAt(index * 3 + k, colors[k]);
      }
    });
    for (const mesh of [poles.current, arms.current, housings.current, bulbs.current]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    if (bulbs.current.instanceColor) bulbs.current.instanceColor.needsUpdate = true;
    phases.current = [];
  }, [lights, colors]);
  useFrame(() => {
    if (!bulbs.current) return;
    let changed = false;
    lights.forEach((light, index) => {
      const phase = signalPhase(signalClock.time, light.intersection);
      if (phases.current[index] === phase) return;
      phases.current[index] = phase;
      const active = phase === "red" ? 0 : phase === "yellow" ? 1 : 2;
      for (let k = 0; k < 3; k++) {
        tint.copy(colors[k]).multiplyScalar(k === active ? 2 : 0.12);
        bulbs.current!.setColorAt(index * 3 + k, tint);
      }
      changed = true;
    });
    if (changed && bulbs.current.instanceColor) bulbs.current.instanceColor.needsUpdate = true;
  });
  return <>
    <instancedMesh ref={poles} args={[undefined, undefined, lights.length]} material={poleMat} castShadow><cylinderGeometry args={[0.1, 0.14, 6, 8]} /></instancedMesh>
    <instancedMesh ref={arms} args={[undefined, undefined, lights.length]} material={poleMat} castShadow><boxGeometry args={[6.4, 0.14, 0.14]} /></instancedMesh>
    <instancedMesh ref={housings} args={[undefined, undefined, lights.length]} material={poleMat} castShadow><boxGeometry args={[0.4, 1.2, 0.3]} /></instancedMesh>
    <instancedMesh ref={bulbs} args={[undefined, undefined, lights.length * 3]}><sphereGeometry args={[0.12, 10, 10]} /><meshBasicMaterial toneMapped={false} /></instancedMesh>
  </>;
}

function StreetProps() {
  const hydrants = useRef<THREE.InstancedMesh>(null);
  const bins = useRef<THREE.InstancedMesh>(null);
  const items = useMemo(() => {
    const r = rng(12);
    const hy: [number, number][] = [];
    const bn: [number, number][] = [];
    for (let z = Z_START - 30; z > Z_END; z -= 57) {
      if (inCross(z, 6)) continue;
      hy.push([(r() > 0.5 ? 1 : -1) * 7.6, z]);
    }
    for (let z = Z_START - 45; z > Z_END; z -= 71) {
      if (inCross(z, 6)) continue;
      bn.push([(r() > 0.5 ? 1 : -1) * 9.2, z]);
    }
    return { hy, bn };
  }, []);
  useLayoutEffect(() => {
    if (!hydrants.current || !bins.current) return;
    items.hy.forEach(([x, z], i) => {
      dummy.position.set(x, 0.5, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      hydrants.current!.setMatrixAt(i, dummy.matrix);
    });
    items.bn.forEach(([x, z], i) => {
      dummy.position.set(x, 0.6, z);
      dummy.updateMatrix();
      bins.current!.setMatrixAt(i, dummy.matrix);
    });
    hydrants.current.instanceMatrix.needsUpdate = true;
    bins.current.instanceMatrix.needsUpdate = true;
  }, [items]);

  // traffic lights at intersections
  const lights = useMemo(() => CROSS.flatMap((c, intersection) => [-78, 0, 78].flatMap((avenue) => [
    { x: avenue + 7.6, z: c + CROSS_HALF + 1, side: 1, intersection },
    { x: avenue - 7.6, z: c - CROSS_HALF - 1, side: -1, intersection },
  ])), []);

  return (
    <>
      <instancedMesh ref={hydrants} args={[undefined, undefined, items.hy.length]} castShadow>
        <cylinderGeometry args={[0.16, 0.2, 0.9, 10]} />
        <meshStandardMaterial color="#c8352b" roughness={0.55} metalness={0.3} />
      </instancedMesh>
      <instancedMesh ref={bins} args={[undefined, undefined, items.bn.length]} castShadow>
        <cylinderGeometry args={[0.35, 0.32, 1.1, 10]} />
        <meshStandardMaterial color="#2e4a35" roughness={0.7} metalness={0.4} />
      </instancedMesh>
      <TrafficSignals lights={lights} />
    </>
  );
}

/* --------------------------------------------------- sidewalk furniture */
const shelterFrame = new THREE.MeshStandardMaterial({ color: "#454c4c", roughness: 0.55, metalness: 0.65 });
const shelterGlass = new THREE.MeshPhysicalMaterial({ color: "#adc4c4", roughness: 0.18, metalness: 0.15, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });
const benchWood = new THREE.MeshStandardMaterial({ color: "#765c43", roughness: 0.88 });
const planterStone = new THREE.MeshStandardMaterial({ color: "#928b7e", roughness: 0.95 });
const shrubMaterial = new THREE.MeshStandardMaterial({ color: "#405c36", roughness: 1 });

function SidewalkFurniture() {
  const ad = useMemo(() => billboardTexture(["SUNSET", "CITY TRANSIT"], "#345a60", "#f5e8c8"), []);
  // The shelters sit fully on the pavement, clear of intersection crosswalks.
  const stops = [
    { side: 1, z: -38 }, { side: -1, z: -105 },
    { side: 1, z: -202 }, { side: -1, z: -310 },
    { side: 1, z: -450 }, { side: -1, z: -560 },
  ];
  const planters = useMemo(() => {
    const r = rng(883);
    const result: { x: number; z: number; size: number }[] = [];
    for (let z = 18; z > Z_END + 20; z -= 31) {
      if (inCross(z, 8) || stops.some((stop) => Math.abs(stop.z - z) < 7)) continue;
      const side = r() > 0.5 ? 1 : -1;
      result.push({ x: side * 10.25, z: z + r() * 3, size: 0.8 + r() * 0.3 });
    }
    return result;
  }, []);
  const pots = useRef<THREE.InstancedMesh>(null);
  const shrubs = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    planters.forEach((p, i) => {
      dummy.position.set(p.x, 0.42, p.z);
      dummy.rotation.set(0, i * 1.7, 0);
      dummy.scale.setScalar(p.size);
      dummy.updateMatrix();
      pots.current!.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x, 1.13, p.z);
      dummy.scale.set(p.size, p.size * 0.85, p.size);
      dummy.updateMatrix();
      shrubs.current!.setMatrixAt(i, dummy.matrix);
    });
    if (pots.current && shrubs.current) {
      pots.current.instanceMatrix.needsUpdate = true;
      shrubs.current.instanceMatrix.needsUpdate = true;
    }
  }, [planters]);
  return <group>
    <instancedMesh ref={pots} args={[undefined, undefined, planters.length]} material={planterStone} castShadow receiveShadow>
      <boxGeometry args={[1, 0.55, 1]} />
    </instancedMesh>
    <instancedMesh ref={shrubs} args={[undefined, undefined, planters.length]} material={shrubMaterial} castShadow>
      <icosahedronGeometry args={[0.75, 1]} />
    </instancedMesh>
    {stops.map(({ side, z }) => (
      <group key={z} position={[side * 9.6, 0.15, z]}>
        {/* Transparent rear and end panels keep the streetscape visible through the shelter. */}
        <mesh position={[side * 0.67, 1.45, 0]} material={shelterGlass}>
          <boxGeometry args={[0.04, 2.4, 3.5]} />
        </mesh>
        {[-1.75, 1.75].map((end) => <group key={end} position={[0, 0, end]}>
          {[-0.65, 0.65].map((x) => <mesh key={x} position={[x, 1.4, 0]} material={shelterFrame} castShadow>
            <boxGeometry args={[0.07, 2.8, 0.07]} />
          </mesh>)}
          <mesh position={[0, 1.45, 0]} material={shelterGlass}>
            <boxGeometry args={[1.3, 2.3, 0.04]} />
          </mesh>
        </group>)}
        <mesh position={[0, 2.85, 0]} material={shelterFrame} castShadow>
          <boxGeometry args={[1.55, 0.14, 3.8]} />
        </mesh>
        <mesh position={[side * 0.3, 0.65, 0]} material={benchWood} castShadow>
          <boxGeometry args={[0.52, 0.12, 2.3]} />
        </mesh>
        {[-0.85, 0.85].map((z) => <mesh key={z} position={[side * 0.3, 0.35, z]} material={shelterFrame}>
          <boxGeometry args={[0.08, 0.6, 0.08]} />
        </mesh>)}
        <mesh position={[0, 1.55, 1.79]}>
          <planeGeometry args={[1.05, 1.55]} />
          <meshStandardMaterial map={ad} roughness={0.75} />
        </mesh>
      </group>
    ))}
  </group>;
}

/* Direction signs and backplates add readable street-level landmarks. */
function StreetSigns() {
  const boulevard = useMemo(() => billboardTexture(["SUNSET BLVD"], "#315b4a", "#f5f2e6"), []);
  const cross = useMemo(() => CROSS_STREET_NAMES.map((name) => billboardTexture([name], "#315b4a", "#f5f2e6")), []);
  return <group>
    {CROSS.flatMap((z, intersection) => [-78, 0, 78].map((avenue) => <group key={`${z}-${avenue}`} position={[avenue - 7.5, 0, z + CROSS_HALF + 1]}>
      <mesh position={[0, 2.1, 0]} material={poleMat} castShadow><cylinderGeometry args={[0.055, 0.08, 4.2, 7]} /></mesh>
      <mesh position={[0, 4.05, 0]}><boxGeometry args={[2.8, 0.5, 0.09]} /><meshStandardMaterial color="#315b4a" roughness={0.7} /></mesh>
      <mesh position={[0, 4.05, 0.05]}><planeGeometry args={[2.72, 0.46]} /><meshStandardMaterial map={boulevard} /></mesh>
      <mesh position={[0, 3.55, 0]} rotation-y={Math.PI / 2}><boxGeometry args={[2.4, 0.46, 0.09]} /><meshStandardMaterial color="#315b4a" roughness={0.7} /></mesh>
      <mesh position={[0.05, 3.55, 0]} rotation-y={Math.PI / 2}><planeGeometry args={[2.32, 0.42]} /><meshStandardMaterial map={cross[intersection]} /></mesh>
    </group>))}
  </group>;
}

function ServiceSign() {
  const sign = useMemo(() => billboardTexture(["AUTO SERVICE", "REPAIR · OPEN"], "#244645", "#f5e5bf"), []);
  return <group position={[85.6, 0, -139]}>
    <mesh position={[0, 2.3, 0]} material={poleMat} castShadow>
      <cylinderGeometry args={[0.09, 0.13, 4.6, 8]} />
    </mesh>
    <mesh position={[0, 4.4, 0]}>
      <boxGeometry args={[3.8, 1.55, 0.15]} />
      <meshStandardMaterial color="#203738" roughness={0.7} />
    </mesh>
    <mesh position={[0, 4.4, 0.08]}>
      <planeGeometry args={[3.65, 1.4]} />
      <meshStandardMaterial map={sign} roughness={0.7} />
    </mesh>
  </group>;
}

/* ------------------------------------------------------------ billboards */
function Billboards() {
  const t1 = useMemo(() => billboardTexture(["FOR LEASE", "CALL 555-0109"]), []);
  const t2 = useMemo(() => billboardTexture(["VINEWOOD", "DINER · OPEN 24H"], "#1b2a44", "#ffd166"), []);
  const t3 = useMemo(() => billboardTexture(["SOLAR TOWER", "EAST DISTRICT"], "#2d604b", "#ffffff"), []);
  const boards = [
    { t: t1, x: 11.4, y: 9, z: -70, ry: -Math.PI / 2 },
    { t: t2, x: -11.4, y: 8, z: -210, ry: Math.PI / 2 },
    { t: t1, x: 11.4, y: 11, z: -330, ry: -Math.PI / 2 },
    { t: t3, x: -11.4, y: 8, z: -440, ry: Math.PI / 2 },
  ];
  return (
    <>
      {boards.map((b, i) => (
        <group key={i} position={[b.x, b.y, b.z]} rotation-y={b.ry}>
          <mesh castShadow>
            <boxGeometry args={[8.4, 4.4, 0.3]} />
            <meshStandardMaterial color="#2a2a2a" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0, 0.17]}>
            <planeGeometry args={[8, 4]} />
            <meshStandardMaterial map={b.t} roughness={0.6} />
          </mesh>
        </group>
      ))}
    </>
  );
}

/* ------------------------------------------------------ city landmarks */
function Landmarks() {
  const towerSign = useMemo(() => billboardTexture(["SOLAR TOWER", "SUNSET CITY"], "#243a48", "#f6e4bd"), []);
  const arcadeSign = useMemo(() => billboardTexture(["ARCADIA", "CULTURAL CENTRE"], "#664d40", "#f6e4bd"), []);
  return <>
    {/* A stepped art-deco tower, crowned by a sunburst visible above the skyline. */}
    <group position={[LANDMARKS[0].x, 0, LANDMARKS[0].z]}>
      <mesh position={[0, 0.1, 0]} receiveShadow><boxGeometry args={[30, 0.2, 38]} /><meshStandardMaterial color="#a69d8a" roughness={0.9} /></mesh>
      {[[24, 8, 28], [19, 25, 22], [14, 42, 16], [8, 54, 10]].map(([w, h, d], i) => <mesh key={i} position={[0, h / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, h, d]} /><meshStandardMaterial color={i % 2 ? "#c5b49a" : "#d7c8b1"} roughness={0.78} />
      </mesh>)}
      {[-1, 1].flatMap((side) => [-6, -3, 0, 3, 6].map((z) => <mesh key={`${side}-${z}`} position={[side * 9.53, 16, z]}>
        <boxGeometry args={[0.08, 17, 1.6]} /><meshStandardMaterial color="#42616e" metalness={0.45} roughness={0.28} />
      </mesh>))}
      <mesh position={[0, 59, 0]} castShadow><cylinderGeometry args={[0.6, 3.3, 10, 12]} /><meshStandardMaterial color="#b48d53" metalness={0.55} roughness={0.35} /></mesh>
      <mesh position={[0, 65, 0]}><sphereGeometry args={[2.1, 16, 12]} /><meshStandardMaterial color="#e5b766" metalness={0.65} roughness={0.25} /></mesh>
      <mesh position={[-12.1, 5.3, 0]} rotation-y={-Math.PI / 2}><planeGeometry args={[10, 2.6]} /><meshStandardMaterial map={towerSign} /></mesh>
    </group>
    {/* A monumental arch frames a recessed, blue-glass civic hall. */}
    <group position={[LANDMARKS[1].x, 0, LANDMARKS[1].z]}>
      <mesh position={[0, 0.1, 0]} receiveShadow><boxGeometry args={[32, 0.2, 40]} /><meshStandardMaterial color="#aba493" roughness={0.95} /></mesh>
      <mesh position={[1, 9, 0]} castShadow receiveShadow><boxGeometry args={[18, 18, 24]} /><meshStandardMaterial color="#4f6d78" metalness={0.45} roughness={0.25} /></mesh>
      {[-1, 1].map((side) => <mesh key={side} position={[9.5, 9, side * 11]} castShadow><boxGeometry args={[3, 18, 3]} /><meshStandardMaterial color="#d7c9ad" roughness={0.75} /></mesh>)}
      <mesh position={[9.5, 18, 0]} rotation-y={Math.PI / 2} castShadow>
        <torusGeometry args={[11, 1.55, 12, 40, Math.PI]} /><meshStandardMaterial color="#e1d2b5" roughness={0.72} />
      </mesh>
      {[-7, -3.5, 0, 3.5, 7].map((z) => <mesh key={z} position={[9.1, 9, z]}><boxGeometry args={[0.15, 17, 0.16]} /><meshStandardMaterial color="#d9d4c8" metalness={0.5} roughness={0.45} /></mesh>)}
      <mesh position={[11.1, 5, 0]} rotation-y={Math.PI / 2}><planeGeometry args={[10, 2.4]} /><meshStandardMaterial map={arcadeSign} side={THREE.DoubleSide} /></mesh>
    </group>
  </>;
}

/* ----------------------------------------------------------- power lines */
function PowerLines() {
  const geo = useMemo(() => {
    const pts: number[] = [];
    for (let z = Z_START; z > Z_END; z -= 34) {
      for (const y of [8.9, 9.4]) {
        const seg = 8;
        for (let s = 0; s < seg; s++) {
          const za = z - (s / seg) * 34,
            zb = z - ((s + 1) / seg) * 34;
          const sagA = Math.sin((s / seg) * Math.PI) * 0.7,
            sagB = Math.sin(((s + 1) / seg) * Math.PI) * 0.7;
          pts.push(-7.4, y - sagA, za, -7.4, y - sagB, zb);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);
  return (
    <lineSegments geometry={geo}>
      <lineBasicMaterial color="#141414" />
    </lineSegments>
  );
}

export function City() {
  return (
    <group>
      <Road />
      <GroundLots />
      <StreetDetail />
      <RoadWear />
      <Manholes />
      <Buildings />
      <Plazas />
      <Palms />
      <Trees />
      <Lamps />
      <DistrictBanners />
      <StreetProps />
      <StreetSigns />
      <ServiceSign />
      <SidewalkFurniture />
      <Billboards />
      <PowerLines />
      <Landmarks />
    </group>
  );
}
