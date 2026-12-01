import { useEffect, useMemo, useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { buildBuildingGeometry, buildingTint } from "./buildingGeometry";
import { ArchitectureDetails } from "./architecture/ArchitectureDetails";
import { Storefronts } from "./storefronts/Storefronts";
import { walkInOpenings, type WallOpening } from "./storefronts/layout";
import { RoadWear } from "./roadSurface/RoadWear";
import { Manholes } from "./roadSurface/Manholes";
import { groupBySection } from "./performance/sections";
import { createBuildingLots, createCityBlocks, CROSS_STREET_NAMES } from "./composition/districts";
import { BUS_STOPS, streetPlanters, streetTrees, type StreetTree } from "./composition/streetTrees";
import { Plazas } from "./composition/Plazas";
import { Monument } from "./architecture/Monument";
import { LotSurfaces } from "./composition/LotSurfaces";
import { ParkedCars } from "./composition/ParkedCars";
import { PavementDetails } from "./composition/PavementDetails";
import { createPavementsForScope, PAVEMENT_FAR, PAVEMENT_NEAR, PAVEMENT_TOP } from "./composition/lotSurfaces";
import { createPalms, type PalmItem } from "./composition/palms";
import { createBuildingDropWirePoints, createCatenaryWirePoints, createCurbZones, createUtilityPoles } from "./composition/utilityLines";
import { DistrictBanners } from "./composition/DistrictBanners";
import { createAsphaltMaps, disposeAsphaltMaps } from "./roadSurface/asphaltTextures";
import { paintWearTexture } from "./graphics/streetTextures";
import { getVehicleGlowTexture } from "./vehicles/vehicleGlow";
import { buildingSeed, styleForBuilding, usesOriginalRoof } from "./architecture/design";
import { layoutFacadeWindows, usesFacadeDetail } from "./architecture/facadeWindows";
import { buildFacadePanel, buildWindowGlass, buildWindowTrim } from "./architecture/facadeGeometry";
import { planFacadeDressing, type DressingItem } from "./architecture/facadeDressing";
import { facadePattern } from "./architecture/facadePatterns";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { useFrame, useThree } from "@react-three/fiber";
import { createPalmCrownGeometry, createPalmFrondGeometry, createPalmTrunkGeometry, createPalmWellGeometry, frondDetail, palmFrondPoses, palmTrunkPose } from "./vegetation/palmGeometry";
import { supportedAnisotropy } from "./performance/quality";
import { useQuality } from "./performance/QualityContext";
import {
  getCharacterContactShadowGeometry,
  getCharacterContactShadowTexture,
} from "./characters/contactShadow";
import { createCanopyMaterial, createLeafSprayMaterial, updateCanopySun } from "./vegetation/canopyMaterial";
import { createCanopyMassGeometry, createLeafSprayGeometry, createShrubMassGeometry } from "./vegetation/palmGeometry";
import { signalClock, signalPhase } from "./trafficSignals";
import { createStreetLights } from "./graphics/streetLights";
import { useSettings } from "./settings/store";
import { getAtmosphere, weatherLighting } from "./graphics/atmosphere";
import { surfaceLighting } from "./graphics/surfaceLighting";
import { sidewalkTexture, stoneStuccoTexture, facadeTexture, facadePalette, wallTexture, frondTexture, foliageTexture, foliageAlphaTexture, barkTexture, billboardTexture, rng } from "./textures";
import {
  ROAD_START,
  CROSS_HALF,
  LANDMARKS,
  crossStreetsForScope,
  halfWidthForScope,
  inWorldScope,
  inWorldScopeXZ,
  roadEndForScope,
  roadStartForScope,
  sideStreetsForScope,
  type WorldScope,
} from "./world";
import { qualityProfile, type QualityTier } from "./performance/qualityProfile";
import { SectionGroup, groupZ } from "./performance/Culling";
import { roadSectionZ } from "./performance/cullingRules";

const Z_START = ROAD_START;

const dummy = new THREE.Object3D();
const paintTint = new THREE.Color();

function inCrossFor(z: number, crossList: readonly number[], margin = 0) {
  return crossList.some((c) => Math.abs(z - c) < CROSS_HALF + margin);
}

/** Blocks between cross streets: [zFrom (higher), zTo (lower)] */
const BLOCKS = createCityBlocks();

/* -------------------------------------------------------------- pavement */
const cornerYaw = (sx: number, sz: number) => {
  if (sx < 0 && sz < 0) return 0;
  if (sx > 0 && sz < 0) return -Math.PI / 2;
  if (sx > 0 && sz > 0) return Math.PI;
  return Math.PI / 2;
};

/**
 * Pavement follows the blocks instead of the avenues as a whole: each strip ends
 * at the kerb of a cross street, so no paving slab lies across the roadway any
 * more. The four corners of an intersection get a quarter-round kerb, connected
 * cleanly to cross-street sidewalk strips.
 */
function Pavements({ scope }: { scope: WorldScope }) {
  const halfW = halfWidthForScope(scope);
  const sideStreets = useMemo(() => sideStreetsForScope(scope), [scope]);
  const cross = useMemo(() => crossStreetsForScope(scope), [scope]);
  const strips = useMemo(() => createPavementsForScope(scope), [scope]);

  const crossWalkways = useMemo(() => {
    const spans: Array<[number, number]> = scope === "district"
      ? [[-halfW, -PAVEMENT_FAR], [PAVEMENT_FAR, halfW]]
      : [[-halfW, -78 - PAVEMENT_FAR], [-78 + PAVEMENT_FAR, -PAVEMENT_FAR], [PAVEMENT_FAR, 78 - PAVEMENT_FAR], [78 + PAVEMENT_FAR, halfW]];
    const out: Array<{ key: string; x: number; z: number; width: number; sz: number }> = [];
    for (const crossZ of cross) {
      for (const sz of [-1, 1]) {
        const z = crossZ + sz * (CROSS_HALF + 0.72);
        for (const [x0, x1] of spans) {
          // Leave a flush driveway cutout into the district Auto Service bay on Solar Ave South-East.
          if (scope === "district" && crossZ === -130 && sz === -1 && x0 >= 0) {
            if (35 - x0 > 1) out.push({ key: `${crossZ}-${sz}-${x0}-a`, x: (x0 + 35) / 2, z, width: 35 - x0, sz });
            if (x1 - 45 > 1) out.push({ key: `${crossZ}-${sz}-${x0}-b`, x: (45 + x1) / 2, z, width: x1 - 45, sz });
            continue;
          }
          if (x1 - x0 > 1) {
            out.push({ key: `${crossZ}-${sz}-${x0}`, x: (x0 + x1) / 2, z, width: x1 - x0, sz });
          }
        }
      }
    }
    return out;
  }, [scope, halfW, cross]);

  const tiles = useMemo(() => {
    const cache = new Map<string, THREE.Texture>();
    return strips.map((strip) => {
      const key = `${strip.width.toFixed(1)}x${strip.length.toFixed(2)}`;
      const existing = cache.get(key);
      if (existing) return existing;
      const texture = sidewalkTexture().clone();
      texture.repeat.set(strip.width / 2, strip.length / 2);
      texture.needsUpdate = true;
      cache.set(key, texture);
      return texture;
    });
  }, [strips]);

  const crossTiles = useMemo(() => {
    const cache = new Map<string, THREE.Texture>();
    return crossWalkways.map((item) => {
      const key = item.width.toFixed(1);
      const existing = cache.get(key);
      if (existing) return existing;
      const texture = sidewalkTexture().clone();
      texture.repeat.set(item.width / 2, 0.75);
      texture.needsUpdate = true;
      cache.set(key, texture);
      return texture;
    });
  }, [crossWalkways]);

  const corners = useMemo(() => {
    const result: Array<{ x: number; z: number; yaw: number }> = [];
    for (const avenue of sideStreets) {
      for (const crossZ of cross) {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          result.push({
            x: avenue + sx * (PAVEMENT_NEAR + 2.4),
            z: crossZ + sz * (CROSS_HALF + 2.4),
            yaw: cornerYaw(sx, sz),
          });
        }
      }
    }
    return result;
  }, [sideStreets, cross]);

  const curbMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#b7b0a5", map: stoneStuccoTexture(), roughness: 0.88 }),
    [],
  );
  const contactShadowMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: "#181614", transparent: true, opacity: 0.18, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),
    [],
  );
  const stripMats = useMemo(() => {
    const cache = new Map<THREE.Texture, THREE.MeshStandardMaterial>();
    return tiles.map((tex) => {
      let mat = cache.get(tex);
      if (!mat) {
        mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88 });
        cache.set(tex, mat);
      }
      return mat;
    });
  }, [tiles]);
  const crossMats = useMemo(() => {
    const cache = new Map<THREE.Texture, THREE.MeshStandardMaterial>();
    return crossTiles.map((tex) => {
      let mat = cache.get(tex);
      if (!mat) {
        mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88 });
        cache.set(tex, mat);
      }
      return mat;
    });
  }, [crossTiles]);

  useEffect(() => () => {
    curbMat.dispose();
    contactShadowMat.dispose();
    for (const mat of new Set([...stripMats, ...crossMats])) mat.dispose();
    for (const texture of new Set([...tiles, ...crossTiles])) texture.dispose();
  }, [curbMat, contactShadowMat, stripMats, crossMats, tiles, crossTiles]);

  return (
    <group>
      {strips.map((strip, index) => (
        <SectionGroup key={strip.id} z={strip.z} range={175}>
          <mesh position={[strip.x, 0.075, strip.z]} receiveShadow material={stripMats[index]}>
            <boxGeometry args={[strip.width, 0.15, strip.length]} />
          </mesh>
          <mesh position={[strip.x - strip.side * (strip.width / 2 - 0.05), 0.075, strip.z]} receiveShadow material={curbMat}>
            <boxGeometry args={[0.1, 0.15, strip.length]} />
          </mesh>
          {/* Grounding contact shadow strip where storefront facades meet the sidewalk */}
          <mesh position={[strip.x + strip.side * (strip.width / 2 - 0.12), 0.1519, strip.z]} rotation-x={-Math.PI / 2} material={contactShadowMat}>
            <planeGeometry args={[0.24, strip.length]} />
          </mesh>
        </SectionGroup>
      ))}
      {crossWalkways.map((item, index) => (
        <SectionGroup key={item.key} z={item.z} range={175}>
          <mesh position={[item.x, 0.075, item.z]} receiveShadow material={crossMats[index]}>
            <boxGeometry args={[item.width, 0.15, 1.44]} />
          </mesh>
          <mesh position={[item.x, 0.075, item.z - item.sz * 0.67]} receiveShadow material={curbMat}>
            <boxGeometry args={[item.width, 0.15, 0.1]} />
          </mesh>
        </SectionGroup>
      ))}
      {corners.map((corner) => (
        <SectionGroup key={`${corner.x}-${corner.z}`} z={corner.z} range={175}>
          <mesh position={[corner.x, 0.075, corner.z]} rotation-y={corner.yaw} receiveShadow material={curbMat}>
            <cylinderGeometry args={[2.4, 2.4, 0.15, 14, 1, false, 0, Math.PI / 2]} />
          </mesh>
        </SectionGroup>
      ))}
      {/* Paved urban apron under flanking north/south edge buildings in single-district mode */}
      {scope === "district" && [-1, 1].flatMap((sx) => [
        <mesh key={`north-pad-${sx}`} position={[sx * 39, 0.024, 54.5]} rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[55.4, 23]} />
          <meshStandardMaterial color="#8d877d" roughness={0.94} />
        </mesh>,
        <mesh key={`south-pad-${sx}`} position={[sx * 39, 0.024, -149.5]} rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[55.4, 23]} />
          <meshStandardMaterial color="#8d877d" roughness={0.94} />
        </mesh>,
      ])}
    </group>
  );
}

/* ------------------------------------------------------------------ road */
function Road({ scope }: { scope: WorldScope }) {
  const zStart = roadStartForScope(scope);
  const zEnd = roadEndForScope(scope);
  const halfW = halfWidthForScope(scope);
  const roadLen = zStart - zEnd;
  const sideStreets = useMemo(() => sideStreetsForScope(scope), [scope]);
  const crossStreets = useMemo(() => crossStreetsForScope(scope), [scope]);
  const blocks = useMemo(
    () => BLOCKS.filter(([a]) => a > zEnd).map(([a, b]) => [Math.min(a, zStart), Math.max(b, zEnd)] as [number, number]).filter(([a, b]) => a - b > 0.5),
    [zStart, zEnd],
  );
  const weather = useSettings((state) => state.preferences.weather);
  const time = useSettings((state) => state.preferences.timeOfDay);
  const surface = surfaceLighting(time, weather);
  const gl = useThree((state) => state.gl);
  const anisotropy = supportedAnisotropy(gl.capabilities.getMaxAnisotropy());
  const arterial = useMemo(() => createAsphaltMaps("arterial", 2, roadLen / 7, anisotropy), [anisotropy, roadLen]);
  const cross = useMemo(() => createAsphaltMaps("cross", 1, 1, anisotropy), [anisotropy]);
  const crossArmSpans = useMemo(() => {
    const sorted = [...sideStreets].sort((a, b) => a - b);
    const spans: Array<{ x: number; w: number; geo: THREE.PlaneGeometry }> = [];
    const addSpan = (x0: number, x1: number) => {
      const w = x1 - x0;
      if (w <= 0.2) return;
      const geo = new THREE.PlaneGeometry(w, CROSS_HALF * 2);
      const uv = geo.getAttribute("uv") as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, uv.getX(i) * (w / 7), uv.getY(i) * ((CROSS_HALF * 2) / 7));
      }
      uv.needsUpdate = true;
      spans.push({ x: (x0 + x1) * 0.5, w, geo });
    };
    let cursor = -halfW;
    for (const avenue of sorted) {
      addSpan(cursor, avenue - 7);
      cursor = Math.max(cursor, avenue + 7);
    }
    addSpan(cursor, halfW);
    return spans;
  }, [sideStreets, halfW]);
  useEffect(() => () => {
    for (const arm of crossArmSpans) arm.geo.dispose();
  }, [crossArmSpans]);
  const groundTex = useMemo(() => {
    const t = sidewalkTexture().clone();
    t.needsUpdate = true;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(Math.max(4, halfW / 2.2), Math.max(4, roadLen / 4.4));
    return t;
  }, [halfW, roadLen]);
  // Paint gets an erosion mask so lane markings are chipped and ragged instead
  // of printed rectangles; tyres have been over all of them.
  const paintWear = useMemo(() => paintWearTexture(), []);
  // The long lane lines stretch the mask over tens of metres; tiling it keeps
  // the chips the size of chips rather than of car doors.
  const paintWearAlong = useMemo(() => {
    const texture = paintWear.clone();
    texture.repeat.set(1, 12);
    texture.needsUpdate = true;
    return texture;
  }, [paintWear]);
  const paintWearAcross = useMemo(() => {
    const texture = paintWear.clone();
    texture.repeat.set(12, 1);
    texture.needsUpdate = true;
    return texture;
  }, [paintWear]);
  useEffect(
    () => () => {
      disposeAsphaltMaps(arterial);
      disposeAsphaltMaps(cross);
      groundTex.dispose();
      paintWear.dispose();
      paintWearAlong.dispose();
      paintWearAcross.dispose();
    },
    [arterial, cross, groundTex, paintWear, paintWearAlong, paintWearAcross],
  );
  const dashRef = useRef<THREE.InstancedMesh>(null);
  const zebraRef = useRef<THREE.InstancedMesh>(null);
  const crossZebraRef = useRef<THREE.InstancedMesh>(null);
  const tireSheenRef = useRef<THREE.InstancedMesh>(null);
  const studsRef = useRef<THREE.InstancedMesh>(null);
  const dashCount = Math.ceil(roadLen / 6) * sideStreets.length * 2;
  const zebraCount = crossStreets.length * sideStreets.length * 2 * 10;
  const medianStuds = useMemo(() => {
    const list: Array<{ x: number; z: number }> = [];
    for (const [a, b] of blocks) {
      for (let z = a - 3.5; z > b + 3.5; z -= 3.5) {
        for (const avenue of sideStreets) list.push({ x: avenue, z });
      }
    }
    return list;
  }, [blocks, sideStreets]);
  const tireTracks = useMemo(() => {
    const offsets = [-5.95, -4.55, -2.45, -1.05, 1.05, 2.45, 4.55, 5.95];
    return blocks.flatMap(([a, b]) =>
      offsets.map((x) => ({ x, z: (a + b) / 2, len: Math.max(1, a - b - 1) })),
    );
  }, [blocks]);

  const crossCenterSpans = useMemo((): Array<[number, number]> => (
    scope === "district"
      ? [[-halfW + 1, -8], [8, halfW - 1]]
      : [[-118, -86], [-70, -8], [8, 70], [86, 118]]
  ), [scope, halfW]);

  useLayoutEffect(() => {
    const m = dashRef.current;
    if (m) {
      let i = 0;
      for (let z = zStart; z > zEnd && i < dashCount; z -= 6) {
        for (const avenue of sideStreets) for (const x of [-3.5, 3.5]) {
          if (i >= dashCount) break;
          dummy.position.set(avenue + x, 0.012, z);
          dummy.rotation.set(-Math.PI / 2, 0, 0);
          dummy.scale.set(1, inCrossFor(z, crossStreets, 4) ? 0.0001 : 1, 1);
          dummy.updateMatrix();
          // No two dashes in a row are quite the same colour: new paint, faded
          // paint, the one the crew did not come back for.
          paintTint.setRGB(1, 1, 1).multiplyScalar(0.82 + ((i * 37) % 17) / 100);
          m.setColorAt(i, paintTint);
          m.setMatrixAt(i++, dummy.matrix);
        }
      }
      m.count = i;
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor && (m.instanceColor.needsUpdate = true);
    }
    const zb = zebraRef.current;
    if (zb) {
      let i = 0;
      for (const c of crossStreets) {
        for (const avenue of sideStreets) for (const side of [-1, 1]) {
          const z = c + side * (CROSS_HALF + 2.2);
          for (let k = 0; k < 10; k++) {
            dummy.position.set(avenue - 5.85 + k * 1.3, 0.013, z);
            dummy.rotation.set(-Math.PI / 2, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            paintTint.setRGB(1, 1, 1).multiplyScalar(0.8 + ((i * 29) % 19) / 100);
            zb.setColorAt(i, paintTint);
            zb.setMatrixAt(i++, dummy.matrix);
          }
        }
      }
      zb.count = i;
      zb.instanceMatrix.needsUpdate = true;
      zb.instanceColor && (zb.instanceColor.needsUpdate = true);
    }
    const horizontal = crossZebraRef.current;
    if (horizontal) {
      let i = 0;
      for (const c of crossStreets) for (const avenue of sideStreets) for (const side of [-1, 1]) {
        for (let k = 0; k < 10; k++) {
          dummy.position.set(avenue + side * 10.2, 0.014, c - 5.85 + k * 1.3);
          dummy.rotation.set(-Math.PI / 2, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          paintTint.setRGB(1, 1, 1).multiplyScalar(0.8 + ((i * 23) % 21) / 100);
          horizontal.setColorAt(i, paintTint);
          horizontal.setMatrixAt(i++, dummy.matrix);
        }
      }
      horizontal.count = i;
      horizontal.instanceMatrix.needsUpdate = true;
      horizontal.instanceColor && (horizontal.instanceColor.needsUpdate = true);
    }
    const sheen = tireSheenRef.current;
    if (sheen) {
      tireTracks.forEach((track, idx) => {
        dummy.position.set(track.x, 0.006, track.z);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(0.62, track.len, 1);
        dummy.updateMatrix();
        sheen.setMatrixAt(idx, dummy.matrix);
      });
      sheen.instanceMatrix.needsUpdate = true;
      sheen.computeBoundingSphere();
    }
    const studs = studsRef.current;
    if (studs) {
      medianStuds.forEach((stud, idx) => {
        dummy.position.set(stud.x, 0.015, stud.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 0.35, 1);
        dummy.updateMatrix();
        studs.setMatrixAt(idx, dummy.matrix);
      });
      studs.instanceMatrix.needsUpdate = true;
      studs.computeBoundingSphere();
    }
  }, [tireTracks, medianStuds, zStart, zEnd, sideStreets, crossStreets, dashCount]);

  const zc = zStart - roadLen / 2;
  const roadMat = (
    <meshStandardMaterial map={arterial.color} normalMap={arterial.normal} normalScale={new THREE.Vector2(0.34, 0.34)} roughnessMap={arterial.roughness} color={surface.asphaltTint} roughness={surface.asphaltRoughness} metalness={surface.asphaltMetalness} envMapIntensity={surface.asphaltEnvironment} />
  );
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, zc]} receiveShadow>
        <planeGeometry args={[14, roadLen]} />
        {roadMat}
      </mesh>
      {/* cross street arms join flush at avenue curbs without overlapping across the avenue */}
      {crossStreets.flatMap((c) => crossArmSpans.map((arm, idx) => (
        <mesh key={`${c}-arm-${idx}`} rotation-x={-Math.PI / 2} position={[arm.x, 0.001, c]} geometry={arm.geo} receiveShadow>
          <meshStandardMaterial map={cross.color} normalMap={cross.normal} normalScale={new THREE.Vector2(0.34, 0.34)} roughnessMap={cross.roughness} color={surface.asphaltTint} roughness={surface.asphaltRoughness} metalness={surface.asphaltMetalness} envMapIntensity={surface.asphaltEnvironment} />
        </mesh>
      )))}
      {/* Side avenues only render in full-city mode. */}
      {sideStreets.filter((x) => x !== 0).map((x) => <group key={x}>
        <mesh rotation-x={-Math.PI / 2} position={[x, 0.001, zc]} receiveShadow>
          <planeGeometry args={[14, roadLen]} />
          {roadMat}
        </mesh>
        {blocks.map(([a, b], i) => <group key={i}>
          {[-0.18, 0.18].map((offset) => <mesh key={offset} rotation-x={-Math.PI / 2} position={[x + offset, 0.012, (a + b) / 2]}>
            <planeGeometry args={[0.12, Math.max(0.1, a - b - 1)]} />
            <meshStandardMaterial color="#d9a93a" map={paintWearAlong} roughness={0.8} />
          </mesh>)}
        </group>)}
      </group>)}
      {/* Cross-street double yellow lines and crisp white curb edge lines */}
      {crossStreets.flatMap((z) => crossCenterSpans.map(([a, b]) => (
        <group key={`${z}-${a}`}>
          {[-0.18, 0.18].map((offset) => (
            <mesh key={`y-${offset}`} rotation-x={-Math.PI / 2} position={[(a + b) / 2, 0.013, z + offset]}>
              <planeGeometry args={[b - a, 0.12]} />
              <meshStandardMaterial color="#d9a93a" map={paintWearAcross} roughness={0.78} />
            </mesh>
          ))}
          {[-7.2, 7.2].map((edge) => (
            <mesh key={`w-${edge}`} rotation-x={-Math.PI / 2} position={[(a + b) / 2, 0.013, z + edge]}>
              <planeGeometry args={[b - a, 0.12]} />
              <meshStandardMaterial color="#d8d8d2" map={paintWearAcross} roughness={0.75} />
            </mesh>
          ))}
        </group>
      )))}
      {/* Cross-street stop bars before avenue crosswalks */}
      {crossStreets.flatMap((c) => sideStreets.flatMap((avenue) => [-1, 1].map((side) => (
        <mesh key={`cstop-${c}-${avenue}-${side}`} rotation-x={-Math.PI / 2} position={[avenue + side * 12.6, 0.015, c - side * 3.8]}>
          <planeGeometry args={[0.28, 6.2]} />
          <meshStandardMaterial color="#d3d3ca" map={paintWear} roughness={0.88} />
        </mesh>
      ))))}
      {/* centre double yellow (broken at crossings) */}
      {blocks.map(([a, b], i) =>
        [-0.18, 0.18].map((x) => (
          <mesh key={`${i}${x}`} rotation-x={-Math.PI / 2} position={[x, 0.012, (a + b) / 2]}>
            <planeGeometry args={[0.12, Math.max(0.1, a - b - 6)]} />
            <meshStandardMaterial color="#d9a93a" map={paintWearAlong} roughness={0.7} />
          </mesh>
        ))
      )}
      {blocks.map(([a, b], i) => [-6.6, 6.6].map((x) => (
        <mesh key={`${i}-${x}`} rotation-x={-Math.PI / 2} position={[x, 0.012, (a + b) / 2]}>
          <planeGeometry args={[0.12, a - b]} />
          <meshStandardMaterial color="#d8d8d2" map={paintWearAlong} roughness={0.7} />
        </mesh>
      )))}
      {/* Stop lines sit before each crosswalk, not across the intersection. */}
      {crossStreets.flatMap((c) => [-1, 1].map((side) => (
        <mesh key={`${c}-${side}`} rotation-x={-Math.PI / 2} position={[side * 3.45, 0.015, c + side * (CROSS_HALF + 5)]}>
          <planeGeometry args={[6.6, 0.3]} />
          <meshStandardMaterial color="#d3d3ca" map={paintWear} roughness={0.9} />
        </mesh>
      )))}
      <instancedMesh ref={dashRef} args={[undefined, undefined, Math.max(1, dashCount)]}>
        <planeGeometry args={[0.14, 3]} />
        <meshStandardMaterial color="#e6e6e0" map={paintWear} roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={zebraRef} args={[undefined, undefined, Math.max(1, zebraCount)]}>
        <planeGeometry args={[0.7, 3.2]} />
        <meshStandardMaterial color="#e9e9e2" map={paintWear} roughness={0.65} />
      </instancedMesh>
      <instancedMesh ref={crossZebraRef} args={[undefined, undefined, Math.max(1, zebraCount)]}>
        <planeGeometry args={[3.2, 0.7]} />
        <meshStandardMaterial color="#e4e4dc" map={paintWear} roughness={0.78} />
      </instancedMesh>
      <instancedMesh ref={tireSheenRef} args={[undefined, undefined, Math.max(1, tireTracks.length)]}>
        <planeGeometry />
        <meshStandardMaterial
          color="#1a1c1f"
          transparent
          opacity={weather === "rain" ? 0.28 : 0.14}
          roughness={weather === "rain" ? 0.16 : 0.62}
          metalness={0}
          envMapIntensity={weather === "rain" ? 1.35 : 0.50}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </instancedMesh>
      {/* Reflective yellow Botts' dots along the double-yellow median (ceramic dielectric prevents mobile metallic green shift) */}
      <instancedMesh ref={studsRef} args={[undefined, undefined, Math.max(1, medianStuds.length)]}>
        <cylinderGeometry args={[0.055, 0.075, 0.04, 8]} />
        <meshStandardMaterial color="#f2b838" emissive="#543707" roughness={0.22} metalness={0} envMapIntensity={1.25} />
      </instancedMesh>
      {/* Asphalt-curb gutter grime & shadow strips along blocks */}
      {blocks.flatMap(([a, b], i) => [-6.8, 6.8].map((gx) => (
        <mesh key={`gutter-${i}-${gx}`} rotation-x={-Math.PI / 2} position={[gx, 0.009, (a + b) / 2]}>
          <planeGeometry args={[0.56, Math.max(0.2, a - b - 1)]} />
          <meshStandardMaterial color="#111316" transparent opacity={0.42} roughness={0.95} depthWrite={false} />
        </mesh>
      )))}
      {/* ground (textured urban concrete base so exposed margins never read as flat untextured brown) */}
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.02, zc]} receiveShadow>
        <planeGeometry args={[halfW * 2, roadLen]} />
        <meshStandardMaterial color="#878074" map={groundTex} roughness={0.96} />
      </mesh>
    </group>
  );
}

/* Street-scale geometry makes the roadway read as a maintained surface. */
function StreetDetail({ scope }: { scope: WorldScope }) {
  const drains = useRef<THREE.InstancedMesh>(null);
  const cross = useMemo(() => crossStreetsForScope(scope), [scope]);
  const items = useMemo(() => {
    const zStart = roadStartForScope(scope);
    const zEnd = roadEndForScope(scope);
    const list: Array<{ x: number; z: number; hide: boolean }> = [];
    for (let i = 0; i < 40; i++) {
      const z = zStart - 6 - i * 18.5;
      if (z < zEnd + 2) break;
      list.push({ x: i % 2 ? -6.72 : 6.72, z, hide: inCrossFor(z, cross, 4) });
    }
    return list;
  }, [scope, cross]);
  useLayoutEffect(() => {
    if (!drains.current) return;
    items.forEach((item, i) => {
      dummy.position.set(item.x, 0.02, item.z);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.setScalar(item.hide ? 0.001 : 1);
      dummy.updateMatrix();
      drains.current!.setMatrixAt(i, dummy.matrix);
    });
    drains.current.instanceMatrix.needsUpdate = true;
  }, [items]);
  return <group>
    <instancedMesh ref={drains} args={[undefined, undefined, Math.max(1, items.length)]}>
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

function Buildings({ scope }: { scope: WorldScope }) {
  const zStart = roadStartForScope(scope);
  const zEnd = roadEndForScope(scope);
  const halfW = halfWidthForScope(scope);
  const data = useMemo(
    () =>
      createBuildingLots().filter((b) => {
        if (scope === "full") return true;
        if (Math.abs(b.x) >= halfW) return false;
        if (b.z + b.w / 2 > zStart + 18) return false;
        if (b.z - b.w / 2 < zEnd - 16) return false;
        // Clear the corner lot on Solar Ave East for the dedicated district Auto Service bay.
        if (Math.abs(b.x - 38.4) < 2 && Math.abs(b.z + 148.4) < 2) return false;
        return true;
      }),
    [scope, zStart, zEnd, halfW],
  );

  // Shops you can walk into get their doorway cut through the masonry too, so
  // stepping in is passing a real opening rather than a shopfront painted on.
  const openings = useMemo(() => walkInOpenings(data), [data]);

  const groups = useMemo(() => {
    const byV: Record<number, B[]> = {};
    data.forEach((b) => (byV[b.v] ||= []).push(b));
    return byV;
  }, [data]);

  const seamPiers = useMemo(() => {
    const out: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number }> = [];
    const rows = new Map<string, B[]>();
    for (const b of data) {
      const ave = Math.round(b.x / 68) * 68;
      const dx = b.x - ave;
      const side = Math.sign(dx);
      if (side === 0) continue;
      if (Math.abs(Math.abs(dx) - b.d / 2 - 11.3) >= 0.85) continue;
      const key = `${ave}:${side}`;
      const list = rows.get(key) ?? [];
      list.push(b);
      rows.set(key, list);
    }
    for (const [key, row] of rows.entries()) {
      const [aveStr, sideStr] = key.split(":");
      const ave = Number(aveStr);
      const side = Number(sideStr);
      row.sort((a, b) => a.z - b.z);
      for (let i = 0; i < row.length - 1; i++) {
        const a = row[i];
        const b = row[i + 1];
        const gap = (b.z - b.w / 2) - (a.z + a.w / 2);
        if (gap <= 0.05 || gap >= 1.85) continue;
        const h = Math.min(a.h, b.h);
        const faceA = Math.abs(a.x - ave) - a.d / 2;
        const faceB = Math.abs(b.x - ave) - b.d / 2;
        const back = Math.max(faceA, faceB) + 0.38;
        out.push({
          x: ave + side * back,
          y: h / 2,
          z: (a.z + a.w / 2 + b.z - b.w / 2) / 2,
          sx: 0.72,
          sy: h,
          sz: gap + 0.14,
        });
      }
    }
    return out;
  }, [data]);

  return (
    <>
      <RooftopDetails list={data.filter(usesOriginalRoof)} />
      <ArchitectureDetails buildings={data} />
      <StreetSeamPiers piers={seamPiers} />
      <Storefronts buildings={data} />
      {Object.entries(groups).map(([v, list]) => (
        <BuildingGroup key={v} variant={+v} list={list} openings={openings} />
      ))}
    </>
  );
}

const seamPierMat = new THREE.MeshStandardMaterial({ color: "#5e544a", roughness: 0.94, metalness: 0.02 });

function StreetSeamPiers({ piers }: { piers: ReadonlyArray<{ x: number; y: number; z: number; sx: number; sy: number; sz: number }> }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    piers.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(p.sx, p.sy, p.sz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [piers]);
  if (!piers.length) return null;
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, piers.length]} material={seamPierMat}>
      <boxGeometry />
    </instancedMesh>
  );
}

const roofMat = new THREE.MeshStandardMaterial({ color: "#4e4a45", roughness: 0.95 });
const parapetMat = new THREE.MeshStandardMaterial({ color: "#6a645c", roughness: 0.9 });
const acMat = new THREE.MeshStandardMaterial({ color: "#a0a39f", roughness: 0.5, metalness: 0.5 });
const tankMat = new THREE.MeshStandardMaterial({ color: "#6b4b35", roughness: 0.9 });

interface RoofItem { x: number; y: number; z: number; sx: number; sy: number; sz: number }

/**
 * Batched rooftop details: real perimeter parapets leave the roof visible.
 *
 * Every roof used to carry the same four walls, the same condenser in the same
 * corner and the same tank, so a street of brick blocks had one skyline repeated.
 * The clutter is now seeded per building: parapet height, a missing edge where a
 * roof was extended, none or two condensers, and a tank of its own size.
 */
function RooftopDetails({ list }: { list: B[] }) {
  const items = useMemo(() => {
    const walls: RoofItem[] = [];
    const units: RoofItem[] = [];
    const tanks: RoofItem[] = [];
    const caps: RoofItem[] = [];
    const legs: RoofItem[] = [];
    for (const b of list) {
      const random = rng((buildingSeed(b) >>> 3) + 1);
      const height = 0.45 + random() * 0.65;
      const edges: RoofItem[] = [
        { x: b.x, y: 0, z: b.z - b.w / 2, sx: b.d, sy: height, sz: 0.24 },
        { x: b.x, y: 0, z: b.z + b.w / 2, sx: b.d, sy: height, sz: 0.24 },
        { x: b.x - b.d / 2, y: 0, z: b.z, sx: 0.24, sy: height, sz: b.w },
        { x: b.x + b.d / 2, y: 0, z: b.z, sx: 0.24, sy: height, sz: b.w },
      ];
      edges.forEach((edge, index) => {
        if (index === 1 && random() < 0.22) return;
        walls.push({ ...edge, y: b.h + height / 2 });
      });
      const roll = random();
      const unitCount = roll < 0.16 ? 0 : roll < 0.62 ? 1 : 2;
      for (let i = 0; i < unitCount; i++) {
        units.push({
          x: b.x + (random() - 0.5) * Math.max(0.6, b.d * 0.5 - 2),
          y: b.h + 0.55,
          z: b.z + (random() - 0.5) * Math.max(0.6, b.w * 0.5 - 2),
          sx: 1.7 + random() * 0.8,
          sy: 0.9 + random() * 0.7,
          sz: 1.5 + random() * 0.9,
        });
      }
      if (!b.tank) continue;
      const radius = 0.85 + random() * 0.3;
      const tankHeight = 2.3 + random() * 1.3;
      const x = b.x + (random() - 0.5) * Math.max(0, b.d * 0.45);
      const z = b.z + (random() - 0.5) * Math.max(0, b.w * 0.45);
      tanks.push({ x, y: b.h + 1.2 + tankHeight / 2, z, sx: radius, sy: tankHeight, sz: radius });
      caps.push({ x, y: b.h + 1.2 + tankHeight, z, sx: radius * 1.08, sy: 0.75 + random() * 0.35, sz: radius * 1.08 });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        legs.push({ x: x + sx * radius * 0.72, y: b.h + 0.6, z: z + sz * radius * 0.72, sx: 0.15, sy: 1.2, sz: 0.15 });
      }
    }
    return { walls, units, tanks, caps, legs };
  }, [list]);
  const walls = useRef<THREE.InstancedMesh>(null);
  const units = useRef<THREE.InstancedMesh>(null);
  const tanks = useRef<THREE.InstancedMesh>(null);
  const caps = useRef<THREE.InstancedMesh>(null);
  const legs = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const rows: Array<[THREE.InstancedMesh | null, RoofItem[]]> = [
      [walls.current, items.walls],
      [units.current, items.units],
      [tanks.current, items.tanks],
      [caps.current, items.caps],
      [legs.current, items.legs],
    ];
    for (const [mesh, list] of rows) {
      if (!mesh) continue;
      for (let i = 0; i < mesh.count; i++) {
        const item = list[i];
        if (!item) {
          dummy.position.set(0, -1000, 0); dummy.scale.set(0.0001, 0.0001, 0.0001);
        } else {
          dummy.position.set(item.x, item.y, item.z);
          dummy.scale.set(item.sx, item.sy, item.sz);
        }
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [items]);
  const high = useQuality().tier === "high";
  const capacity = (count: number) => Math.max(1, count);
  return <>
    <instancedMesh ref={walls} args={[undefined, undefined, capacity(items.walls.length)]} material={parapetMat} castShadow={high}><boxGeometry /></instancedMesh>
    <instancedMesh ref={units} args={[undefined, undefined, capacity(items.units.length)]} material={acMat} castShadow={high}><boxGeometry /></instancedMesh>
    <instancedMesh ref={tanks} args={[undefined, undefined, capacity(items.tanks.length)]} material={tankMat} castShadow={high}><cylinderGeometry args={[1, 1, 1, 12]} /></instancedMesh>
    <instancedMesh ref={caps} args={[undefined, undefined, capacity(items.caps.length)]} material={tankMat} castShadow={high}><coneGeometry args={[1, 1, 12]} /></instancedMesh>
    <instancedMesh ref={legs} args={[undefined, undefined, capacity(items.legs.length)]} material={acMat}><boxGeometry /></instancedMesh>
  </>;
}

const balconySlab = new THREE.MeshStandardMaterial({ color: "#b4aa9b", roughness: 0.9 });
const balconyRail = new THREE.MeshStandardMaterial({ color: "#45494a", metalness: 0.6, roughness: 0.55 });
/**
 * Fire-escape balconies, scattered per building.
 *
 * They used to sit on a perfect 6.4 m by 6 m grid on every eligible block, which
 * is the most obviously procedural line in the whole street. Each building now
 * decides for itself how many floors are served, which bays are used and whether
 * it carries a stack at all, so the same style of block stops being identical.
 */
function BuildingDetails({ list, variant, high }: { list: B[]; variant: number; high: boolean }) {
  const items = useMemo(() => {
    if (variant % 3 === 1) return [];
    return list.flatMap((b) => {
      if (Math.abs(b.x) >= 26 || b.h < 9.6 || b.w < 10) return [];
      const random = rng(buildingSeed(b) % 65536 + 7);
      if (random() < 0.22) return [];
      const side = Math.sign(b.x);
      const x = b.x - side * (b.d / 2 + 0.5);
      const out: { x: number; y: number; z: number; side: number }[] = [];
      const bays = Math.max(1, Math.floor((b.w - 4) / 6) + 1);
      const stop = Math.min(b.h - 1.5, 19 + random() * 3);
      for (let y = 6.4; y < stop; y += 6.4) {
        if (random() < 0.24) continue;
        const skipBay = random() < 0.5 ? Math.floor(random() * bays) : -1;
        for (let i = 0; i < bays; i++) {
          if (i === skipBay) continue;
          out.push({ x, y: y + (random() - 0.5) * 0.12, z: b.z - b.w / 2 + 3 + i * 6 + (random() - 0.5) * 0.5, side });
        }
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
    <instancedMesh ref={slabs} args={[undefined, undefined, items.length]} material={balconySlab} castShadow={high} receiveShadow={high}><boxGeometry args={[1.1, 0.16, 2.5]} /></instancedMesh>
    <instancedMesh ref={rails} args={[undefined, undefined, items.length]} material={balconyRail} castShadow={high}><boxGeometry args={[0.07, 0.08, 2.4]} /></instancedMesh>
    <instancedMesh ref={supports} args={[undefined, undefined, items.length * 2]} material={balconyRail}><boxGeometry args={[0.07, 0.84, 0.07]} /></instancedMesh>
  </>;
}

/**
 * The storeys the player can walk up to, built as real openings.
 *
 * Each street-wall building gets a wall panel with its windows cut out, a reveal
 * tube behind every opening, a projecting sill and a pane of glass -- so the sun
 * throws a shadow under the casing and the jambs turn as the player passes. The
 * blocks deeper in the plot keep their painted windows, which is both cheaper and
 * invisible from the pavement.
 */
const trimMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.02, envMapIntensity: 1.0 });
/** Dressed-stone tones the surrounds are drawn from; the style mixes them its way. */
const STONE_TONES = ["#e8dfcd", "#dccfb8", "#d0c1a6", "#c4ad91", "#b6a390", "#d9d2c6", "#aca79e", "#cd9a7f", "#9fa8a2", "#b9b0a0"];
const glassMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.72, envMapIntensity: 1.85 });

interface FacadeBatch {
  key: number;
  z: number;
  panels: THREE.BufferGeometry | null;
  trim: THREE.BufferGeometry | null;
  dark: THREE.BufferGeometry | null;
  lit: THREE.BufferGeometry | null;
}

function mergeOrNull(list: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  const usable = list.filter((g) => g.getAttribute("position").count > 0);
  if (!usable.length) {
    list.forEach((g) => g.dispose());
    return null;
  }
  const merged = mergeGeometries(usable);
  list.forEach((g) => g.dispose());
  if (!merged) return null;
  merged.computeBoundingSphere();
  return merged;
}

function FacadeOpenings({ list, variant, tileW, tileH, material, litMaterial, openings }: {
  list: B[];
  variant: number;
  tileW: number;
  tileH: number;
  material: THREE.Material;
  litMaterial: THREE.Material;
  openings: Map<B, WallOpening>;
}) {
  const batches = useMemo<FacadeBatch[]>(() => {
    const bySection = new Map<number, B[]>();
    for (const building of list) {
      if (!usesFacadeDetail(building)) continue;
      const section = Math.floor((Z_START - building.z) / 100);
      const group = bySection.get(section) ?? [];
      group.push(building);
      bySection.set(section, group);
    }
    const surround = new THREE.Color(facadePattern(variant).surround);
    const joinery = new THREE.Color(facadePalette(variant).frame);
    const out: FacadeBatch[] = [];
    for (const [key, group] of bySection.entries()) {
      const panels: THREE.BufferGeometry[] = [];
      const trims: THREE.BufferGeometry[] = [];
      const dark: THREE.BufferGeometry[] = [];
      const lit: THREE.BufferGeometry[] = [];
      for (const building of group) {
        const windows = layoutFacadeWindows(building, styleForBuilding(building));
        if (!windows) continue;
        // Each building gets its own dressed-stone tone, blended towards the
        // style surround so the block still belongs to its street.
        const seed = buildingSeed(building);
        const stone = new THREE.Color(STONE_TONES[seed % STONE_TONES.length])
          .lerp(surround, 0.4)
          .multiplyScalar(0.94 + ((seed >>> 11) % 13) / 100);
        const tint = buildingTint(building);
        panels.push(buildFacadePanel(windows, tileW, tileH, new THREE.Color(tint[0], tint[1], tint[2]), openings.get(building)));
        trims.push(buildWindowTrim(windows, stone, joinery));
        dark.push(buildWindowGlass(windows, buildingSeed(building), false));
        lit.push(buildWindowGlass(windows, buildingSeed(building), true));
      }
      out.push({
        key,
        z: roadSectionZ(key, 100, Z_START),
        panels: mergeOrNull(panels),
        trim: mergeOrNull(trims),
        dark: mergeOrNull(dark),
        lit: mergeOrNull(lit),
      });
    }
    return out;
  }, [list, variant, tileW, tileH, openings]);

  useEffect(() => () => {
    for (const batch of batches) {
      batch.panels?.dispose();
      batch.trim?.dispose();
      batch.dark?.dispose();
      batch.lit?.dispose();
    }
  }, [batches]);

  const high = useQuality().tier === "high";
  return <>
    {batches.map((batch) => (
      <SectionGroup key={batch.key} z={batch.z} range={high ? 360 : 220} from={batch.z - 50} to={batch.z + 50}>
        {batch.panels ? <mesh geometry={batch.panels} material={material} castShadow={high} receiveShadow={high} /> : null}
        {batch.trim ? <mesh geometry={batch.trim} material={trimMaterial} castShadow={high} receiveShadow={high} /> : null}
        {batch.dark ? <mesh geometry={batch.dark} material={glassMaterial} /> : null}
        {batch.lit ? <mesh geometry={batch.lit} material={litMaterial} /> : null}
      </SectionGroup>
    ))}
  </>;
}

const railMat = new THREE.MeshStandardMaterial({ color: "#3a3f42", metalness: 0.55, roughness: 0.5 });
const planterMat = new THREE.MeshStandardMaterial({ color: "#8a6247", roughness: 0.92 });
const plantingMat = new THREE.MeshStandardMaterial({ color: "#4e6b3d", roughness: 0.95 });
const shutterMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.82, metalness: 0.02 });

/** One instanced box batch, sized for its item count. */
function BoxInstances({ items, material, castShadow }: { items: DressingItem[]; material: THREE.Material; castShadow: boolean }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const colour = new THREE.Color();
    for (let i = 0; i < mesh.current.count; i++) {
      const item = items[i];
      if (!item) {
        dummy.position.set(0, -1000, 0);
        dummy.scale.set(0.0001, 0.0001, 0.0001);
      } else {
        dummy.position.set(item.x, item.y, item.z);
        dummy.scale.set(item.width, item.height, item.depth);
        const tint = item.tint ?? [1, 1, 1];
        mesh.current.setColorAt(i, colour.setRGB(tint[0], tint[1], tint[2]));
      }
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      mesh.current.setMatrixAt(i, dummy.matrix);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [items]);
  return <instancedMesh ref={mesh} args={[undefined, undefined, Math.max(1, items.length)]} material={material} castShadow={castShadow}>
    <boxGeometry />
  </instancedMesh>;
}

/**
 * Juliet rails and sill planters, one batch each. They are what makes two
 * windows of the same size belong to different tenants.
 */
function FacadeDressing({ list, high }: { list: B[]; high: boolean }) {
  const dressing = useMemo(() => planFacadeDressing(list), [list]);
  if (!dressing.rails.length && !dressing.planters.length && !dressing.shutters.length && !dressing.balconies.length) return null;
  return <>
    <BoxInstances items={dressing.rails} material={railMat} castShadow={high} />
    <BoxInstances items={dressing.posts} material={railMat} castShadow={false} />
    <BoxInstances items={dressing.planters} material={planterMat} castShadow={high} />
    <BoxInstances items={dressing.planting} material={plantingMat} castShadow={false} />
    <BoxInstances items={dressing.shutters} material={shutterMat} castShadow={high} />
    <BoxInstances items={dressing.balconies} material={balconySlab} castShadow={high} />
    <BoxInstances items={dressing.balconyRails} material={railMat} castShadow={false} />
  </>;
}

function BuildingGroup({
  variant,
  list,
  openings,
}: {
  variant: number;
  list: B[];
  openings: Map<B, WallOpening>;
}) {
  const quality = useQuality();
  const gl = useThree((state) => state.gl);
  const anisotropy = supportedAnisotropy(gl.capabilities.getMaxAnisotropy());
  const f = useMemo(() => facadeTexture(variant, anisotropy), [variant, anisotropy]);
  // The punched storeys carry their own masonry, without the painted windows the
  // rest of the block still needs.
  const wall = useMemo(() => wallTexture(variant, anisotropy), [variant, anisotropy]);
  const time = useSettings((state) => state.preferences.timeOfDay);
  const weather = useSettings((state) => state.preferences.weather);
  const facadeMaterial = useMemo(() => new THREE.MeshStandardMaterial({
    map: f.map, emissiveMap: f.emissive, normalMap: f.normal, roughnessMap: f.roughness, vertexColors: true,
    normalScale: new THREE.Vector2(0.85, 0.85), emissive: new THREE.Color("#ffb67a"),
    emissiveIntensity: 0, roughness: 1, metalness: 0.08, envMapIntensity: 1.15,
  }), [f]);
  const wallMaterial = useMemo(() => new THREE.MeshStandardMaterial({
    map: wall.map, normalMap: wall.normal, normalScale: new THREE.Vector2(0.9, 0.9), vertexColors: true,
    roughness: 0.94, metalness: 0.04, envMapIntensity: 1.05,
  }), [wall]);
  // By day a lit window is just glass; the warm colour lives in the emissive so
  // the same mesh only starts to glow when the sun goes down.
  const litGlassMaterial = useMemo(() => new THREE.MeshStandardMaterial({
    vertexColors: true, color: new THREE.Color("#39424b"), emissive: new THREE.Color("#ffb373"),
    emissiveIntensity: 0, roughness: 0.12, metalness: 0.62, envMapIntensity: 1.65,
  }), []);
  const emission = surfaceLighting(time, weather).windowEmission;
  useLayoutEffect(() => {
    facadeMaterial.emissiveIntensity = emission;
    litGlassMaterial.emissiveIntensity = emission * 1.15;
  }, [facadeMaterial, litGlassMaterial, emission]);
  useEffect(() => () => facadeMaterial.dispose(), [facadeMaterial]);
  useEffect(() => () => wallMaterial.dispose(), [wallMaterial]);
  useEffect(() => () => litGlassMaterial.dispose(), [litGlassMaterial]);
  const batches = useMemo(() => {
    const sections = new Map<number, B[]>();
    for (const b of list) {
      const section = Math.floor((Z_START - b.z) / 100);
      const group = sections.get(section) ?? [];
      group.push(b); sections.set(section, group);
    }
    return [...sections.entries()].map(([key, buildings]) => ({
      key,
      z: roadSectionZ(key, 100, Z_START),
      ...buildBuildingGeometry(
        buildings.map((b) => (openings.has(b) ? { ...b, opening: openings.get(b) } : b)),
        f.tileW,
        f.tileH,
      ),
    }));
  }, [f, list, openings]);
  return (
    <>
      <BuildingDetails list={list} variant={variant} high={quality.tier === "high"} />
      {batches.map((batch) => <SectionGroup key={batch.key} z={batch.z} range={quality.tier === "high" ? 360 : 230} from={batch.z - 50} to={batch.z + 50}>
        <mesh geometry={batch.walls} material={facadeMaterial} castShadow receiveShadow={quality.tier === "high"} />
        <mesh geometry={batch.roofs} material={roofMat} receiveShadow={quality.tier === "high"} />
      </SectionGroup>)}
      <FacadeOpenings
        list={list}
        variant={variant}
        tileW={wall.tileW}
        tileH={wall.tileH}
        material={wallMaterial}
        litMaterial={litGlassMaterial}
        openings={openings}
      />
      <FacadeDressing list={list} high={quality.tier === "high"} />
    </>
  );
}

/* ----------------------------------------------------------------- palms */

const PALM_FRONDS = 19;
const PALM_SECTION = 110;

function Palms({ tier, scope }: { tier: QualityTier; scope: WorldScope }) {
  const quality = qualityProfile(tier);
  const items = useMemo(() => createPalms(scope), [scope]);
  const sections = useMemo(() => groupBySection(items, PALM_SECTION), [items]);
  return <>{sections.map((section) => (
    <SectionGroup key={section.section} z={groupZ(section.section, PALM_SECTION)} range={quality.tier === "high" ? 300 : 210} from={groupZ(section.section, PALM_SECTION) - PALM_SECTION / 2} to={groupZ(section.section, PALM_SECTION) + PALM_SECTION / 2}>
      <PalmBatch items={section.items} tier={tier} />
    </SectionGroup>
  ))}</>;
}

function PalmBatch({ items, tier }: { items: PalmItem[]; tier: QualityTier }) {
  const fronds = Math.min(PALM_FRONDS, qualityProfile(tier).palmFronds);
  const frond = useMemo(() => frondTexture(), []);
  const frondDepth = useMemo(
    () => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: frond, alphaTest: 0.5 }),
    [frond],
  );
  const bark = useMemo(() => barkTexture(true), []);
  const timeOfDay = useSettings((state) => state.preferences.timeOfDay);
  const rain = useSettings((state) => state.preferences.weather) === "rain";
  const isWarmSun = !rain && (timeOfDay === "sunset" || timeOfDay === "morning");
  const isNight = timeOfDay === "night";
  const detail = useMemo(() => frondDetail(tier), [tier]);
  const frondGeometry = useMemo(() => createPalmFrondGeometry(detail.segments, {
    columns: detail.columns,
    length: detail.length,
    width: detail.width,
  }), [detail]);
  const trunkGeometry = useMemo(() => createPalmTrunkGeometry(detail.trunk.radial, detail.trunk.rings), [detail]);
  const wellGeometry = useMemo(() => createPalmWellGeometry(), []);
  const crownGeometry = useMemo(() => createPalmCrownGeometry(), []);
  useEffect(() => () => {
    frondDepth.dispose();
    frondGeometry.dispose();
    trunkGeometry.dispose();
    wellGeometry.dispose();
    crownGeometry.dispose();
  }, [detail, frondDepth, frondGeometry, trunkGeometry, wellGeometry, crownGeometry]);
  const trunks = useRef<THREE.InstancedMesh>(null);
  const wells = useRef<THREE.InstancedMesh>(null);
  const frondMesh = useRef<THREE.InstancedMesh>(null);
  const crowns = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const t = trunks.current, w = wells.current, f = frondMesh.current, c = crowns.current;
    if (!t || !w || !f || !c) return;
    items.forEach((p, i) => {
      const pose = palmTrunkPose(p.x, p.z, p.h, p.lean, PAVEMENT_TOP - 0.025);
      dummy.position.set(pose.centerX, pose.centerY, p.z);
      dummy.rotation.set(0, 0, p.lean);
      dummy.scale.set(1, p.h, 1);
      dummy.updateMatrix();
      t.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, PAVEMENT_TOP, p.z);
      dummy.rotation.set(0, p.rot, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      w.setMatrixAt(i, dummy.matrix);

      dummy.position.set(pose.topX, pose.topY, p.z);
      dummy.rotation.set(0, p.rot, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      c.setMatrixAt(i, dummy.matrix);

      const poses = palmFrondPoses(fronds, p.rot, p.seed);
      poses.forEach((frondPose, k) => {
        dummy.position.set(pose.topX, pose.topY + 0.12, p.z);
        dummy.rotation.set(0, frondPose.angle, frondPose.pitch);
        dummy.scale.set(frondPose.scale * (0.9 + p.h / 90), 1, frondPose.scale);
        dummy.updateMatrix();
        f.setMatrixAt(i * fronds + k, dummy.matrix);
      });
    });
    for (const mesh of [t, w, c]) { mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); }
    f.instanceMatrix.needsUpdate = true;
    f.computeBoundingSphere();
    f.count = items.length * fronds;
  }, [items, fronds]);

  return (
    <>
      <instancedMesh ref={trunks} args={[trunkGeometry, undefined, Math.max(1, items.length)]} castShadow={tier !== "low"} receiveShadow={tier === "high"}>
        <meshStandardMaterial map={bark} roughness={1} />
      </instancedMesh>
      <instancedMesh ref={wells} args={[wellGeometry, undefined, Math.max(1, items.length)]} receiveShadow={tier === "high"}>
        <meshStandardMaterial vertexColors roughness={0.96} />
      </instancedMesh>
      <instancedMesh ref={crowns} args={[crownGeometry, undefined, Math.max(1, items.length)]} castShadow={tier === "high"}>
        <meshStandardMaterial vertexColors roughness={0.95} />
      </instancedMesh>
      <instancedMesh ref={frondMesh} args={[frondGeometry, undefined, Math.max(1, items.length * PALM_FRONDS)]} castShadow={tier === "high"} customDepthMaterial={frondDepth}>
        <meshStandardMaterial
          map={frond}
          alphaTest={0.5}
          side={THREE.DoubleSide}
          roughness={rain ? 0.42 : 0.72}
          emissive={isNight ? "#0d1a0d" : rain ? "#1d2e18" : isWarmSun ? "#758c30" : "#3a5c22"}
          emissiveMap={frond}
          emissiveIntensity={isNight ? 0.05 : rain ? 0.08 : isWarmSun ? 0.34 : 0.14}
        />
      </instancedMesh>
    </>
  );
}

/* ----------------------------------------------------------------- trees */
function Trees({ tier, scope }: { tier: QualityTier; scope: WorldScope }) {
  const items = useMemo(() => streetTrees(77).filter((item) => inWorldScopeXZ(item.x, item.z, scope, -2, -2)), [scope]);
  const sections = useMemo(() => groupBySection(items, PALM_SECTION), [items]);
  return <>{sections.map((section) => (
    <SectionGroup key={section.section} z={groupZ(section.section, PALM_SECTION)} range={qualityProfile(tier).tier === "high" ? 260 : 190} from={groupZ(section.section, PALM_SECTION) - PALM_SECTION / 2} to={groupZ(section.section, PALM_SECTION) + PALM_SECTION / 2}>
      <TreeBatch items={section.items} section={section.section} tier={tier} />
    </SectionGroup>
  ))}</>;
}

const TREE_CROWN = 6;
const TREE_SPRAYS = 26;

function TreeBatch({ items, section, tier }: { items: StreetTree[]; section: number; tier: QualityTier }) {
  const foliage = useMemo(() => foliageTexture(), []);
  const foliageAlpha = useMemo(() => foliageAlphaTexture(), []);
  const bark = useMemo(() => barkTexture(), []);
  const canopy = useMemo(() => createCanopyMaterial(foliage), [foliage]);
  const sprayMat = useMemo(() => createLeafSprayMaterial(foliageAlpha), [foliageAlpha]);
  const canopyDepth = useMemo(() => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), []);
  const sprayDepth = useMemo(
    () =>
      new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        map: foliageAlpha,
        alphaTest: 0.42,
      }),
    [foliageAlpha],
  );
  const time = useSettings((state) => state.preferences.timeOfDay);
  const weather = useSettings((state) => state.preferences.weather);
  useEffect(() => {
    const profile = weatherLighting(getAtmosphere(time), weather);
    const sun = new THREE.Vector3(profile.sunDirection.x, profile.sunDirection.y, profile.sunDirection.z);
    const sunScale = Math.max(0.24, Math.min(1.12, profile.sunIntensity / 3.5));
    const sunCol = new THREE.Color(profile.sunColor).multiplyScalar(sunScale);
    const skyCol = new THREE.Color(profile.skyMiddle);
    updateCanopySun(canopy, sun, sunCol, skyCol);
    updateCanopySun(sprayMat, sun, sunCol, skyCol);
  }, [canopy, sprayMat, time, weather]);
  useEffect(() => () => {
    canopy.dispose();
    sprayMat.dispose();
    canopyDepth.dispose();
    sprayDepth.dispose();
  }, [canopy, sprayMat, canopyDepth, sprayDepth]);
  const quality = qualityProfile(tier);
  const CROWNS = quality.tier === "low" ? 4 : quality.tier === "medium" ? 5 : TREE_CROWN;
  const SPRAYS = quality.tier === "low" ? 14 : quality.tier === "medium" ? 20 : TREE_SPRAYS;
  const canopyMass = useMemo(() => createCanopyMassGeometry({
    radius: 1,
    lumpiness: quality.tier === "low" ? 0.28 : 0.34,
    widthSegments: quality.tier === "low" ? 10 : 14,
    heightSegments: quality.tier === "low" ? 7 : 10,
    seed: 3.7,
  }), [quality.tier]);
  const sprayGeo = useMemo(() => createLeafSprayGeometry(1), []);
  const wellGeo = useMemo(() => createPalmWellGeometry(), []);
  useEffect(() => () => {
    canopyMass.dispose();
    sprayGeo.dispose();
    wellGeo.dispose();
  }, [canopyMass, sprayGeo, wellGeo]);
  const blobs = useRef<THREE.InstancedMesh>(null);
  const sprays = useRef<THREE.InstancedMesh>(null);
  const trunks = useRef<THREE.InstancedMesh>(null);
  const branches = useRef<THREE.InstancedMesh>(null);
  const twigs = useRef<THREE.InstancedMesh>(null);
  const wells = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!blobs.current || !sprays.current || !trunks.current || !branches.current || !twigs.current || !wells.current) return;
    const r = rng(5 + section * 137);
    items.forEach((t, i) => {
      const base = PAVEMENT_TOP;
      dummy.position.set(t.x, base + 2.75 * t.s, t.z);
      dummy.rotation.set(0, t.seed, 0);
      dummy.scale.set(t.s, t.s, t.s);
      dummy.updateMatrix();
      trunks.current!.setMatrixAt(i, dummy.matrix);

      dummy.position.set(t.x, base, t.z);
      dummy.rotation.set(0, t.seed, 0);
      dummy.scale.set(t.s * 1.15, t.s, t.s * 1.15);
      dummy.updateMatrix();
      wells.current!.setMatrixAt(i, dummy.matrix);

      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + t.seed;
        dummy.position.set(t.x + Math.cos(a) * 0.95 * t.s, base + 4.95 * t.s, t.z + Math.sin(a) * 0.95 * t.s);
        dummy.rotation.set(Math.sin(a) * 0.72, 0, -Math.cos(a) * 0.72);
        dummy.scale.set(t.s, t.s, t.s);
        dummy.updateMatrix();
        branches.current!.setMatrixAt(i * 3 + k, dummy.matrix);

        // Two extending gnarled secondary limbs per primary bough reaching into the airy crown
        for (let b = 0; b < 2; b++) {
          const sa = a + (b === 0 ? -0.45 : 0.45);
          dummy.position.set(t.x + Math.cos(sa) * 1.75 * t.s, base + 5.85 * t.s, t.z + Math.sin(sa) * 1.75 * t.s);
          dummy.rotation.set(Math.sin(sa) * 0.92, 0, -Math.cos(sa) * 0.92);
          dummy.scale.set(t.s, t.s, t.s);
          dummy.updateMatrix();
          twigs.current!.setMatrixAt(i * 6 + k * 2 + b, dummy.matrix);
        }
      }
      const leanX = -t.side * 0.72 * t.s;
      const ringCount = Math.max(1, CROWNS - 2);
      const treeHue = (r() - 0.5) * 0.1;
      for (let k = 0; k < CROWNS; k++) {
        let px = t.x + leanX;
        let py = base + 7.45 * t.s;
        let pz = t.z;
        let size = 1.72 * t.s;
        let squashY = 0.74;
        let shade = 0.78 + r() * 0.1;

        if (k === CROWNS - 1) {
          px = t.x + leanX * 0.62 + (r() - 0.5) * 0.4 * t.s;
          py = base + 5.75 * t.s;
          pz = t.z + (r() - 0.5) * 0.4 * t.s;
          size = 1.42 * t.s * (0.94 + r() * 0.12);
          squashY = 0.68;
          shade = 0.62 + r() * 0.1;
        } else if (k > 0) {
          const ringIdx = k - 1;
          const a = (ringIdx / ringCount) * Math.PI * 2 + t.seed + (r() - 0.5) * 0.25;
          const spread = (1.35 + (r() - 0.5) * 0.4) * t.s;
          px = t.x + leanX + Math.cos(a) * spread;
          py = base + (6.1 + (ringIdx % 2) * 0.55 + (r() - 0.5) * 0.3) * t.s;
          pz = t.z + Math.sin(a) * spread;
          size = (1.34 + r() * 0.32) * t.s;
          squashY = 0.76 + (r() - 0.5) * 0.08;
          shade = 0.70 + r() * 0.14;
        }

        dummy.position.set(px, py, pz);
        dummy.rotation.set((r() - 0.5) * 0.45, r() * Math.PI * 2, (r() - 0.5) * 0.45);
        dummy.scale.set(size, size * squashY, size);
        dummy.updateMatrix();
        blobs.current!.setMatrixAt(i * CROWNS + k, dummy.matrix);
        blobs.current!.setColorAt(
          i * CROWNS + k,
          new THREE.Color(shade * (0.74 + treeHue), shade * 0.88, shade * (0.60 - treeHue * 0.5)),
        );
      }

      // Outer airy leaf-spray clusters creating natural ragged leafy crown silhouettes against the sky
      for (let s = 0; s < SPRAYS; s++) {
        const layer = s / SPRAYS;
        const golden = s * 2.39996 + t.seed * 3.1;
        const elev = -0.34 + layer * 1.18 + (r() - 0.5) * 0.22;
        const radHoriz = (1.65 + (1 - Math.abs(elev - 0.25)) * 1.45 + (r() - 0.5) * 0.55) * t.s;
        const sx = t.x + leanX * (0.65 + layer * 0.35) + Math.cos(golden) * radHoriz;
        const sy = base + (5.5 + elev * 2.45) * t.s;
        const sz = t.z + Math.sin(golden) * radHoriz;
        const scale = (1.35 + r() * 0.65) * t.s;
        const luma = 0.80 + layer * 0.26 + (r() - 0.5) * 0.14;

        dummy.position.set(sx, sy, sz);
        dummy.rotation.set((r() - 0.5) * 0.7, r() * Math.PI * 2, (r() - 0.5) * 0.7);
        dummy.scale.set(scale, scale * (0.82 + r() * 0.24), scale);
        dummy.updateMatrix();
        sprays.current!.setMatrixAt(i * SPRAYS + s, dummy.matrix);
        sprays.current!.setColorAt(
          i * SPRAYS + s,
          new THREE.Color(luma * (0.84 + treeHue), luma * 0.96, luma * (0.66 - treeHue * 0.4)),
        );
      }
    });
    blobs.current.count = items.length * CROWNS;
    sprays.current.count = items.length * SPRAYS;
    for (const mesh of [blobs.current, sprays.current, trunks.current, branches.current, twigs.current, wells.current]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    if (blobs.current.instanceColor) blobs.current.instanceColor.needsUpdate = true;
    if (sprays.current.instanceColor) sprays.current.instanceColor.needsUpdate = true;
  }, [items, section, CROWNS, SPRAYS]);
  const castCanopyShadow = quality.tier === "high";
  return (
    <>
      <instancedMesh ref={wells} args={[wellGeo, undefined, Math.max(1, items.length)]} receiveShadow={quality.tier === "high"}>
        <meshStandardMaterial vertexColors roughness={0.95} />
      </instancedMesh>
      <instancedMesh ref={trunks} args={[undefined, undefined, Math.max(1, items.length)]} castShadow={quality.tier === "high"} receiveShadow={quality.tier === "high"}>
        <cylinderGeometry args={[0.24, 0.44, 5.5, 8]} />
        <meshStandardMaterial map={bark} roughness={1} />
      </instancedMesh>
      <instancedMesh
        ref={blobs}
        args={[canopyMass, undefined, Math.max(1, items.length * TREE_CROWN)]}
        material={canopy}
        castShadow={castCanopyShadow}
        customDepthMaterial={canopyDepth}
      />
      <instancedMesh
        ref={sprays}
        args={[sprayGeo, undefined, Math.max(1, items.length * TREE_SPRAYS)]}
        material={sprayMat}
        castShadow={castCanopyShadow}
        customDepthMaterial={sprayDepth}
      />
      <instancedMesh ref={branches} args={[undefined, undefined, Math.max(1, items.length * 3)]} castShadow={quality.tier === "high"}>
        <cylinderGeometry args={[0.10, 0.22, 2.85, 6]} />
        <meshStandardMaterial map={bark} roughness={1} />
      </instancedMesh>
      <instancedMesh ref={twigs} args={[undefined, undefined, Math.max(1, items.length * 6)]} castShadow={quality.tier === "high"}>
        <cylinderGeometry args={[0.04, 0.095, 2.25, 5]} />
        <meshStandardMaterial map={bark} roughness={1} />
      </instancedMesh>
    </>
  );
}

/* ----------------------------------------------------------------- lamps */
const poleMat = new THREE.MeshStandardMaterial({ color: "#3b3f45", roughness: 0.5, metalness: 0.7 });
function Lamps({ scope }: { scope: WorldScope }) {
  const high = useQuality().tier === "high";
  const poles = useRef<THREE.InstancedMesh>(null);
  const arms = useRef<THREE.InstancedMesh>(null);
  const heads = useRef<THREE.InstancedMesh>(null);
  const items = useMemo(() => createStreetLights().filter((l) => inWorldScopeXZ(l.x, l.z, scope, -2, -2)), [scope]);
  const poolRef = useRef<THREE.InstancedMesh>(null);
  const haloRef = useRef<THREE.InstancedMesh>(null);
  // One soft radial sprite, reused by every lamp: the pool of light the sodium
  // head actually throws on the asphalt after dark, plus an overhead bulb halo.
  const pool = useMemo(() => getVehicleGlowTexture(), []);
  const timeOfDay = useSettings((state) => state.preferences.timeOfDay);
  const weather = useSettings((state) => state.preferences.weather);
  const lampIntensity = weatherLighting(getAtmosphere(timeOfDay), weather).streetLights;
  useLayoutEffect(() => {
    if (!poles.current || !arms.current || !heads.current) return;
    items.forEach((l, i) => {
      dummy.position.set(l.x, PAVEMENT_TOP + 4.5, l.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.current!.setMatrixAt(i, dummy.matrix);
      dummy.position.set(l.x - l.side * 1.6, PAVEMENT_TOP + 8.85, l.z);
      dummy.rotation.set(0, 0, l.side * 0.12);
      dummy.updateMatrix();
      arms.current!.setMatrixAt(i, dummy.matrix);
      dummy.position.set(l.x - l.side * 3.1, PAVEMENT_TOP + 8.6, l.z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      heads.current!.setMatrixAt(i, dummy.matrix);
    });
    poles.current.instanceMatrix.needsUpdate = true;
    arms.current.instanceMatrix.needsUpdate = true;
    heads.current.instanceMatrix.needsUpdate = true;
    if (poolRef.current) {
      items.forEach((l, i) => {
        dummy.position.set(l.x - l.side * 3.1, 0.018, l.z);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(9.4, 11.5, 1);
        dummy.updateMatrix();
        poolRef.current!.setMatrixAt(i, dummy.matrix);
      });
      poolRef.current.instanceMatrix.needsUpdate = true;
      poolRef.current.computeBoundingSphere();
    }
    if (haloRef.current) {
      items.forEach((l, i) => {
        dummy.position.set(l.x - l.side * 3.1, PAVEMENT_TOP + 8.38, l.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(2.4, 1.8, 1);
        dummy.updateMatrix();
        haloRef.current!.setMatrixAt(i * 2, dummy.matrix);
        dummy.rotation.set(0, Math.PI / 2, 0);
        dummy.updateMatrix();
        haloRef.current!.setMatrixAt(i * 2 + 1, dummy.matrix);
      });
      haloRef.current.instanceMatrix.needsUpdate = true;
      haloRef.current.computeBoundingSphere();
    }
  }, [items]);
  return (
    <>
      <instancedMesh ref={poles} args={[undefined, undefined, Math.max(1, items.length)]} material={poleMat} castShadow={high}>
        <cylinderGeometry args={[0.08, 0.15, 9, 8]} />
      </instancedMesh>
      <instancedMesh ref={arms} args={[undefined, undefined, Math.max(1, items.length)]} material={poleMat}>
        <boxGeometry args={[3.4, 0.12, 0.12]} />
      </instancedMesh>
      <instancedMesh ref={heads} args={[undefined, undefined, Math.max(1, items.length)]}>
        <boxGeometry args={[1.0, 0.2, 0.45]} />
        <meshStandardMaterial color="#fff2d0" emissive="#ffd890" emissiveIntensity={0.2 + lampIntensity * 2.5} />
      </instancedMesh>
      {pool && (
        <>
          <instancedMesh ref={poolRef} args={[undefined, undefined, Math.max(1, items.length)]} renderOrder={1}>
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial
              map={pool}
              color="#ffcf92"
              transparent
              opacity={lampIntensity * 0.58}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </instancedMesh>
          {lampIntensity > 0.05 && (
            <instancedMesh ref={haloRef} args={[undefined, undefined, Math.max(1, items.length * 2)]} renderOrder={2}>
              <planeGeometry args={[1, 1]} />
              <meshBasicMaterial
                map={pool}
                color="#ffe1a8"
                transparent
                opacity={lampIntensity * 0.34}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
                toneMapped={false}
              />
            </instancedMesh>
          )}
        </>
      )}
    </>
  );
}

/* --------------------------------------------------------- street props */
interface SignalFixture { x: number; z: number; side: number; intersection: number }

function TrafficSignals({ lights }: { lights: SignalFixture[] }) {
  const high = useQuality().tier === "high";
  const poles = useRef<THREE.InstancedMesh>(null);
  const arms = useRef<THREE.InstancedMesh>(null);
  const housings = useRef<THREE.InstancedMesh>(null);
  const visors = useRef<THREE.InstancedMesh>(null);
  const pedBoxes = useRef<THREE.InstancedMesh>(null);
  const bulbs = useRef<THREE.InstancedMesh>(null);
  const phases = useRef<string[]>([]);
  const tint = useMemo(() => new THREE.Color(), []);
  const colors = useMemo(() => [new THREE.Color("#e22d22"), new THREE.Color("#f0a923"), new THREE.Color("#37db70")], []);
  useLayoutEffect(() => {
    if (!poles.current || !arms.current || !housings.current || !visors.current || !pedBoxes.current || !bulbs.current) return;
    const obj = new THREE.Object3D();
    lights.forEach((light, index) => {
      obj.rotation.set(0, 0, 0); obj.scale.set(1, 1, 1);
      obj.position.set(light.x, PAVEMENT_TOP + 3, light.z); obj.updateMatrix(); poles.current!.setMatrixAt(index, obj.matrix);
      obj.position.set(light.x - light.side * 3.2, PAVEMENT_TOP + 5.9, light.z); obj.updateMatrix(); arms.current!.setMatrixAt(index, obj.matrix);
      obj.position.set(light.x - light.side * 5.4, PAVEMENT_TOP + 5.2, light.z); obj.updateMatrix(); housings.current!.setMatrixAt(index, obj.matrix);
      obj.position.set(light.x - light.side * 0.24, PAVEMENT_TOP + 2.45, light.z); obj.updateMatrix(); pedBoxes.current!.setMatrixAt(index, obj.matrix);
      for (let k = 0; k < 3; k++) {
        obj.position.set(light.x - light.side * 5.4, PAVEMENT_TOP + 5.58 - k * 0.38, light.z + light.side * 0.17);
        obj.updateMatrix(); bulbs.current!.setMatrixAt(index * 3 + k, obj.matrix);
        bulbs.current!.setColorAt(index * 3 + k, colors[k]);
        // Black cylindrical sun-visor hood above each lens
        obj.position.set(light.x - light.side * 5.4, PAVEMENT_TOP + 5.69 - k * 0.38, light.z + light.side * 0.22);
        obj.updateMatrix(); visors.current!.setMatrixAt(index * 3 + k, obj.matrix);
      }
    });
    for (const mesh of [poles.current, arms.current, housings.current, visors.current, pedBoxes.current, bulbs.current]) {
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
        tint.copy(colors[k]).multiplyScalar(k === active ? 2.5 : 0.12);
        bulbs.current!.setColorAt(index * 3 + k, tint);
      }
      changed = true;
    });
    if (changed && bulbs.current.instanceColor) bulbs.current.instanceColor.needsUpdate = true;
  });
  return <>
    <instancedMesh ref={poles} args={[undefined, undefined, Math.max(1, lights.length)]} material={poleMat} castShadow={high}><cylinderGeometry args={[0.1, 0.14, 6, 8]} /></instancedMesh>
    <instancedMesh ref={arms} args={[undefined, undefined, Math.max(1, lights.length)]} material={poleMat} castShadow={high}><boxGeometry args={[6.4, 0.14, 0.14]} /></instancedMesh>
    <instancedMesh ref={housings} args={[undefined, undefined, Math.max(1, lights.length)]} material={poleMat} castShadow={high}><boxGeometry args={[0.44, 1.26, 0.32]} /></instancedMesh>
    <instancedMesh ref={visors} args={[undefined, undefined, Math.max(1, lights.length * 3)]}><boxGeometry args={[0.32, 0.06, 0.22]} /><meshStandardMaterial color="#1f2326" roughness={0.55} metalness={0.4} /></instancedMesh>
    <instancedMesh ref={pedBoxes} args={[undefined, undefined, Math.max(1, lights.length)]} castShadow={high}><boxGeometry args={[0.24, 0.42, 0.24]} /><meshStandardMaterial color="#2a2f33" roughness={0.62} metalness={0.45} /></instancedMesh>
    <instancedMesh ref={bulbs} args={[undefined, undefined, Math.max(1, lights.length * 3)]}><sphereGeometry args={[0.115, 10, 10]} /><meshBasicMaterial toneMapped={false} /></instancedMesh>
  </>;
}

function StreetProps({ scope }: { scope: WorldScope }) {
  const high = useQuality().tier === "high";
  const hydrants = useRef<THREE.InstancedMesh>(null);
  const hydrantBases = useRef<THREE.InstancedMesh>(null);
  const hydrantCaps = useRef<THREE.InstancedMesh>(null);
  const hydrantBonnets = useRef<THREE.InstancedMesh>(null);
  const hydrantNozzles = useRef<THREE.InstancedMesh>(null);
  const bins = useRef<THREE.InstancedMesh>(null);
  const binLids = useRef<THREE.InstancedMesh>(null);
  const cabinets = useRef<THREE.InstancedMesh>(null);
  const cabinetPads = useRef<THREE.InstancedMesh>(null);
  const zStart = roadStartForScope(scope);
  const zEnd = roadEndForScope(scope);
  const sideStreets = useMemo(() => sideStreetsForScope(scope), [scope]);
  const cross = useMemo(() => crossStreetsForScope(scope), [scope]);
  const items = useMemo(() => {
    const r = rng(12);
    const hy: Array<{ x: number; z: number; yellow: boolean }> = [];
    const bn: [number, number][] = [];
    for (let z = zStart - 22; z > zEnd + 3; z -= 44) {
      if (inCrossFor(z, cross, 6)) continue;
      hy.push({ x: (r() > 0.5 ? 1 : -1) * 7.6, z, yellow: hy.length % 2 === 0 });
    }
    for (let z = zStart - 34; z > zEnd + 3; z -= 54) {
      if (inCrossFor(z, cross, 6)) continue;
      bn.push([(r() > 0.5 ? 1 : -1) * 9.2, z]);
    }
    const cb: [number, number][] = scope === "district"
      ? [[-10.75, -22], [10.75, -80]]
      : [[-10.75, -22], [10.75, -80], [-10.75, -255], [10.75, -420]];
    return { hy, bn, cb };
  }, [zStart, zEnd, cross, scope]);
  useLayoutEffect(() => {
    if (
      !hydrants.current ||
      !hydrantBases.current ||
      !hydrantCaps.current ||
      !hydrantBonnets.current ||
      !hydrantNozzles.current ||
      !bins.current ||
      !binLids.current ||
      !cabinets.current ||
      !cabinetPads.current
    ) return;
    const redHydrant = new THREE.Color("#cc3226");
    // Painted municipal yellow enamel with non-zero blue + dielectric material below prevents mobile green collapse.
    const yellowHydrant = new THREE.Color("#e4a82e");
    items.hy.forEach(({ x, z, yellow }, i) => {
      const tint = yellow ? yellowHydrant : redHydrant;
      dummy.position.set(x, PAVEMENT_TOP + 0.36, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      hydrants.current!.setMatrixAt(i, dummy.matrix);
      hydrants.current!.setColorAt(i, tint);

      dummy.position.set(x, PAVEMENT_TOP + 0.04, z);
      dummy.updateMatrix();
      hydrantBases.current!.setMatrixAt(i, dummy.matrix);
      hydrantBases.current!.setColorAt(i, tint);

      dummy.position.set(x, PAVEMENT_TOP + 0.76, z);
      dummy.updateMatrix();
      hydrantCaps.current!.setMatrixAt(i, dummy.matrix);
      hydrantCaps.current!.setColorAt(i, tint);

      dummy.position.set(x, PAVEMENT_TOP + 0.91, z);
      dummy.updateMatrix();
      hydrantBonnets.current!.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, PAVEMENT_TOP + 0.56, z);
      dummy.rotation.set(Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      hydrantNozzles.current!.setMatrixAt(i, dummy.matrix);
    });
    items.bn.forEach(([x, z], i) => {
      dummy.position.set(x, PAVEMENT_TOP + 0.48, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bins.current!.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, PAVEMENT_TOP + 1.03, z);
      dummy.updateMatrix();
      binLids.current!.setMatrixAt(i, dummy.matrix);
    });
    items.cb.forEach(([x, z], i) => {
      dummy.position.set(x, PAVEMENT_TOP + 0.72, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cabinets.current!.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x, PAVEMENT_TOP + 0.05, z);
      dummy.updateMatrix();
      cabinetPads.current!.setMatrixAt(i, dummy.matrix);
    });
    hydrants.current.instanceMatrix.needsUpdate = true;
    if (hydrants.current.instanceColor) hydrants.current.instanceColor.needsUpdate = true;
    hydrantBases.current.instanceMatrix.needsUpdate = true;
    if (hydrantBases.current.instanceColor) hydrantBases.current.instanceColor.needsUpdate = true;
    hydrantCaps.current.instanceMatrix.needsUpdate = true;
    if (hydrantCaps.current.instanceColor) hydrantCaps.current.instanceColor.needsUpdate = true;
    hydrantBonnets.current.instanceMatrix.needsUpdate = true;
    hydrantNozzles.current.instanceMatrix.needsUpdate = true;
    bins.current.instanceMatrix.needsUpdate = true;
    binLids.current.instanceMatrix.needsUpdate = true;
    cabinets.current.instanceMatrix.needsUpdate = true;
    cabinetPads.current.instanceMatrix.needsUpdate = true;
  }, [items]);

  const lights = useMemo(() => cross.flatMap((c, intersection) => sideStreets.flatMap((avenue) => [
    { x: avenue + 7.6, z: c + CROSS_HALF + 1, side: 1, intersection },
    { x: avenue - 7.6, z: c - CROSS_HALF - 1, side: -1, intersection },
  ])), [cross, sideStreets]);

  return (
    <>
      <instancedMesh ref={hydrants} args={[undefined, undefined, Math.max(1, items.hy.length)]} castShadow={high}>
        <cylinderGeometry args={[0.145, 0.195, 0.72, 10]} />
        <meshStandardMaterial color="#ffffff" roughness={0.48} metalness={0} />
      </instancedMesh>
      <instancedMesh ref={hydrantBases} args={[undefined, undefined, Math.max(1, items.hy.length)]}>
        <cylinderGeometry args={[0.23, 0.25, 0.08, 10]} />
        <meshStandardMaterial color="#ffffff" roughness={0.54} metalness={0} />
      </instancedMesh>
      <instancedMesh ref={hydrantCaps} args={[undefined, undefined, Math.max(1, items.hy.length)]}>
        <sphereGeometry args={[0.155, 10, 8]} />
        <meshStandardMaterial color="#ffffff" roughness={0.44} metalness={0} />
      </instancedMesh>
      <instancedMesh ref={hydrantBonnets} args={[undefined, undefined, Math.max(1, items.hy.length)]}>
        <cylinderGeometry args={[0.048, 0.06, 0.08, 6]} />
        <meshStandardMaterial color="#d2c3a2" roughness={0.38} metalness={0.72} />
      </instancedMesh>
      <instancedMesh ref={hydrantNozzles} args={[undefined, undefined, Math.max(1, items.hy.length)]}>
        <cylinderGeometry args={[0.06, 0.06, 0.36, 8]} />
        <meshStandardMaterial color="#c8b48a" roughness={0.35} metalness={0.75} />
      </instancedMesh>
      <instancedMesh ref={bins} args={[undefined, undefined, Math.max(1, items.bn.length)]} castShadow={high}>
        <cylinderGeometry args={[0.34, 0.31, 0.96, 10]} />
        <meshStandardMaterial color="#2e4a35" roughness={0.7} metalness={0.36} />
      </instancedMesh>
      <instancedMesh ref={binLids} args={[undefined, undefined, Math.max(1, items.bn.length)]} castShadow={high}>
        <cylinderGeometry args={[0.24, 0.37, 0.16, 10]} />
        <meshStandardMaterial color="#1f2d24" roughness={0.58} metalness={0.42} />
      </instancedMesh>
      <instancedMesh ref={cabinets} args={[undefined, undefined, Math.max(1, items.cb.length)]} castShadow={high} receiveShadow={high}>
        <boxGeometry args={[0.56, 1.32, 0.88]} />
        <meshStandardMaterial color="#586359" roughness={0.62} metalness={0.38} />
      </instancedMesh>
      <instancedMesh ref={cabinetPads} args={[undefined, undefined, Math.max(1, items.cb.length)]} receiveShadow={high}>
        <boxGeometry args={[0.68, 0.1, 1.02]} />
        <meshStandardMaterial color="#9c9487" roughness={0.92} metalness={0} />
      </instancedMesh>
      <TrafficSignals lights={lights} />
    </>
  );
}

/* --------------------------------------------------- sidewalk furniture */
const shelterFrame = new THREE.MeshStandardMaterial({ color: "#3d4447", roughness: 0.48, metalness: 0.72 });
const shelterGlass = new THREE.MeshStandardMaterial({ color: "#527079", roughness: 0.14, metalness: 0.25, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
const benchWood = new THREE.MeshStandardMaterial({ color: "#765c43", roughness: 0.88 });
const planterStone = new THREE.MeshStandardMaterial({ color: "#b6afa2", map: stoneStuccoTexture(), roughness: 0.94 });
const ironFenceMat = new THREE.MeshStandardMaterial({ color: "#2b3033", roughness: 0.52, metalness: 0.72 });
const patioTableMat = new THREE.MeshStandardMaterial({ color: "#dfd6c4", roughness: 0.65 });
const patioCupMat = new THREE.MeshStandardMaterial({ color: "#f3eee3", roughness: 0.35 });
const patioFinialMat = new THREE.MeshStandardMaterial({ color: "#5d432e", roughness: 0.68 });
const stuccoWallMat = new THREE.MeshStandardMaterial({ color: "#f1e7d3", map: stoneStuccoTexture(), roughness: 0.92 });
const stuccoCapMat = new THREE.MeshStandardMaterial({ color: "#cfc3ad", map: stoneStuccoTexture(), roughness: 0.88 });
const deepHedgeMat = new THREE.MeshStandardMaterial({ color: "#76915a", map: foliageTexture(), roughness: 0.96 });

function SidewalkFurniture({ scope }: { scope: WorldScope }) {
  const high = useQuality().tier === "high";
  const ad = useMemo(() => billboardTexture(["SUNSET", "CITY TRANSIT"], "#345a60", "#f5e8c8"), []);
  const foliageTex = useMemo(() => foliageTexture(), []);
  const foliageAlpha = useMemo(() => foliageAlphaTexture(), []);
  const shrubGeo = useMemo(() => createShrubMassGeometry(2.4), []);
  const shrubSprayGeo = useMemo(() => createLeafSprayGeometry(0.68), []);
  const shrubMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#98b474", map: foliageTex, roughness: 0.92 }),
    [foliageTex],
  );
  const shrubSprayMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#b0c986",
        map: foliageAlpha,
        alphaTest: 0.40,
        side: THREE.DoubleSide,
        roughness: 0.88,
      }),
    [foliageAlpha],
  );
  useEffect(() => () => {
    shrubGeo.dispose();
    shrubSprayGeo.dispose();
    shrubMat.dispose();
    shrubSprayMat.dispose();
  }, [shrubGeo, shrubSprayGeo, shrubMat, shrubSprayMat]);
  const stops = useMemo(() => BUS_STOPS.filter((s) => inWorldScope(s.z, scope, -2)), [scope]);
  const planters = useMemo(() => streetPlanters(883).filter((p) => inWorldScopeXZ(p.x, p.z, scope, -2, -2)), [scope]);
  const pots = useRef<THREE.InstancedMesh>(null);
  const shrubs = useRef<THREE.InstancedMesh>(null);
  const shrubSprays = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    planters.forEach((p, i) => {
      dummy.position.set(p.x, 0.42, p.z);
      dummy.rotation.set(0, i * 1.7, 0);
      dummy.scale.setScalar(p.size);
      dummy.updateMatrix();
      pots.current!.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x, 1.00, p.z);
      dummy.rotation.set((i % 3) * 0.14, i * 1.37, 0);
      dummy.scale.set(p.size * 0.72, p.size * 0.66, p.size * 0.72);
      dummy.updateMatrix();
      shrubs.current!.setMatrixAt(i, dummy.matrix);
      for (let k = 0; k < 3; k++) {
        const a = i * 1.7 + (k / 3) * Math.PI * 2;
        dummy.position.set(p.x + Math.cos(a) * 0.28 * p.size, 1.06 + (k === 1 ? 0.18 : 0), p.z + Math.sin(a) * 0.28 * p.size);
        dummy.rotation.set(0.22 * (k - 1), a, 0.16);
        dummy.scale.setScalar(p.size * (1.16 + k * 0.12));
        dummy.updateMatrix();
        shrubSprays.current!.setMatrixAt(i * 3 + k, dummy.matrix);
      }
    });
    if (pots.current && shrubs.current && shrubSprays.current) {
      pots.current.instanceMatrix.needsUpdate = true;
      shrubs.current.instanceMatrix.needsUpdate = true;
      shrubSprays.current.instanceMatrix.needsUpdate = true;
      pots.current.computeBoundingSphere();
      shrubs.current.computeBoundingSphere();
      shrubSprays.current.computeBoundingSphere();
    }
  }, [planters]);
  return <group>
    <instancedMesh ref={pots} args={[undefined, undefined, Math.max(1, planters.length)]} material={planterStone} castShadow={high} receiveShadow={high}>
      <boxGeometry args={[1, 0.55, 1]} />
    </instancedMesh>
    <instancedMesh ref={shrubs} args={[shrubGeo, shrubMat, Math.max(1, planters.length)]} castShadow={high} />
    <instancedMesh ref={shrubSprays} args={[shrubSprayGeo, shrubSprayMat, Math.max(1, planters.length * 3)]} />
    {stops.map(({ side, z }) => (
      <group key={z} position={[side * 8.85, 0.15, z]}>
        <mesh position={[side * 0.60, 1.45, 0]} material={shelterGlass}>
          <boxGeometry args={[0.04, 2.4, 3.5]} />
        </mesh>
        {[-1.75, 1.75].map((end) => <group key={end} position={[0, 0, end]}>
          {[-0.58, 0.58].map((x) => <mesh key={x} position={[x, 1.4, 0]} material={shelterFrame} castShadow={high}>
            <boxGeometry args={[0.07, 2.8, 0.07]} />
          </mesh>)}
          <mesh position={[0, 1.45, 0]} material={shelterGlass}>
            <boxGeometry args={[1.16, 2.3, 0.04]} />
          </mesh>
        </group>)}
        <mesh position={[0, 2.85, 0]} material={shelterFrame} castShadow={high}>
          <boxGeometry args={[1.42, 0.14, 3.8]} />
        </mesh>
        <mesh position={[-side * 0.71, 2.85, 0]} material={billboardSteel}>
          <boxGeometry args={[0.04, 0.18, 3.84]} />
        </mesh>
        <mesh position={[side * 0.28, 0.65, 0]} material={benchWood} castShadow={high}>
          <boxGeometry args={[0.50, 0.1, 2.3]} />
        </mesh>
        <mesh position={[side * 0.48, 0.96, 0]} material={benchWood} castShadow={high}>
          <boxGeometry args={[0.08, 0.32, 2.3]} />
        </mesh>
        {[-0.85, 0.85].map((zOff) => <mesh key={zOff} position={[side * 0.28, 0.35, zOff]} material={shelterFrame}>
          <boxGeometry args={[0.08, 0.6, 0.08]} />
        </mesh>)}
        <mesh position={[0, 1.55, 1.76]} material={shelterFrame}>
          <boxGeometry args={[1.12, 1.62, 0.04]} />
        </mesh>
        <mesh position={[0, 1.55, 1.79]}>
          <planeGeometry args={[1.05, 1.55]} />
          <meshStandardMaterial map={ad} roughness={0.75} />
        </mesh>
        <mesh position={[0, 1.55, 1.73]} rotation-y={Math.PI}>
          <planeGeometry args={[1.05, 1.55]} />
          <meshStandardMaterial map={ad} roughness={0.75} />
        </mesh>
      </group>
    ))}
    {scope === "district" && <DistrictAlleyAndPatioDetails high={high} />}
  </group>;
}

/** Wrought-iron gates, cream stucco perimeter garden walls with overflowing hedges, and Clock Square bistro patio. */
function DistrictAlleyAndPatioDetails({ high }: { high: boolean }) {
  const foliageTex = useMemo(() => foliageTexture(), []);
  const hedgeShrubGeo = useMemo(() => createShrubMassGeometry(4.7), []);
  const hedgeShrubMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#76925c", map: foliageTex, roughness: 0.95 }),
    [foliageTex],
  );
  useEffect(() => () => {
    hedgeShrubGeo.dispose();
    hedgeShrubMat.dispose();
  }, [hedgeShrubGeo, hedgeShrubMat]);
  const gateAlleys = useMemo(() => [
    { x: -28.3, z: 26.0, width: 5.2 },
    { x: 27.1, z: 26.0, width: 6.4 },
    { x: -50.0, z: 26.0, width: 5.4 },
    { x: 49.6, z: 26.0, width: 5.8 },
    { x: 27.1, z: -120.8, width: 6.4 },
    { x: 50.0, z: -120.8, width: 5.6 },
  ], []);
  const stuccoWalls = useMemo(() => [
    // North Gate north-east garden estate border closing the open gap at x in [26.3, 52.6]
    { x: 39.45, z: 44.1, lenX: 26.3, lenZ: 0.44, height: 1.55, hedge: true },
    // Solar Ave north-west L-shaped corner stucco wall + hedge border behind sidewalk
    { x: -20.1, z: -120.8, lenX: 16.2, lenZ: 0.44, height: 1.4, hedge: true },
    { x: -12.0, z: -117.8, lenX: 0.44, lenZ: 6.0, height: 1.4, hedge: true },
    // Solar Ave south lot-seam perimeter walls
    { x: -49.4, z: -139.0, lenX: 6.0, lenZ: 0.42, height: 1.5, hedge: true },
    { x: -29.15, z: -139.0, lenX: 3.7, lenZ: 0.42, height: 1.5, hedge: false },
    { x: 27.5, z: -139.0, lenX: 6.4, lenZ: 0.42, height: 1.5, hedge: true },
  ], []);
  const bistroTables = useMemo(() => [-49.5, -45.5, -41.5], []);
  const umbrellaMat = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext("2d")!;
    // Alternating terracotta and warm cream sunshade panels matching 8 radial cone segments
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 === 0 ? "#b85842" : "#eadbc2";
      ctx.fillRect((i * 256) / 8, 0, 256 / 8 + 1, 128);
      ctx.fillStyle = "rgba(40, 22, 16, 0.22)";
      ctx.fillRect((i * 256) / 8, 0, 2, 128);
    }
    ctx.fillStyle = "rgba(38, 22, 16, 0.18)";
    ctx.fillRect(0, 114, 256, 4);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, side: THREE.DoubleSide });
  }, []);
  const patioShadowGeo = useMemo(() => getCharacterContactShadowGeometry(), []);
  const patioShadowMat = useMemo(() => {
    const tex = getCharacterContactShadowTexture();
    return new THREE.MeshBasicMaterial({
      color: 0x16120e,
      map: tex,
      transparent: true,
      opacity: tex ? 0.36 : 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
  }, []);
  useEffect(() => () => {
    umbrellaMat.map?.dispose();
    umbrellaMat.dispose();
    patioShadowMat.dispose();
  }, [umbrellaMat, patioShadowMat]);
  return (
    <group>
      {/* Bistro patio terrace tucked cleanly in the sunny pocket north of Clock Square */}
      <SectionGroup z={-46} range={200} from={-56} to={-36}>
      <mesh position={[-14.3, 0.035, -46]} rotation-x={-Math.PI / 2} receiveShadow={high}>
        <planeGeometry args={[5.8, 15.2]} />
        <meshStandardMaterial color="#b3a38c" roughness={0.9} />
      </mesh>
      </SectionGroup>
      {/* Sunlit cream stucco plinths + wrought-iron rails + overflowing dark-green hedges beside Clock Square */}
      {[
        { z: -46, len: 14.4 },
        { z: -88.8, len: 4.4 },
      ].map((seg) => (
        <SectionGroup key={seg.z} z={seg.z} range={200} from={seg.z - seg.len / 2} to={seg.z + seg.len / 2}>
        <group position={[-17.1, 0, seg.z]}>
          <mesh position={[0, 0.36, 0]} material={stuccoWallMat} castShadow={high} receiveShadow={high}>
            <boxGeometry args={[0.42, 0.72, seg.len]} />
          </mesh>
          <mesh position={[0, 0.74, 0]} material={stuccoCapMat} castShadow={high}>
            <boxGeometry args={[0.5, 0.08, seg.len + 0.08]} />
          </mesh>
          <mesh position={[0, 1.38, 0]} material={ironFenceMat} castShadow={high}>
            <boxGeometry args={[0.05, 0.06, seg.len]} />
          </mesh>
          <mesh position={[0, 0.94, 0]} material={deepHedgeMat} castShadow={high}>
            <boxGeometry args={[0.68, 0.65, seg.len - 0.3]} />
          </mesh>
          {Array.from({ length: Math.max(2, Math.floor(seg.len / 2.2)) }, (_, k) => (
            <mesh
              key={k}
              geometry={hedgeShrubGeo}
              position={[0.18, 1.15, -seg.len / 2 + 1.1 + k * 2.2]}
              rotation-y={k * 1.4}
              scale={0.78}
              material={hedgeShrubMat}
              castShadow={high}
            />
          ))}
        </group>
        </SectionGroup>
      ))}
      {/* Sunlit LA-style cream stucco garden walls & overflowing hedge foliage */}
      {stuccoWalls.map((wall, idx) => {
        const horiz = wall.lenX >= wall.lenZ;
        const span = horiz ? wall.lenX : wall.lenZ;
        const hedgeCount = wall.hedge ? Math.max(2, Math.floor(span / 2.6)) : 0;
        return (
          <SectionGroup key={idx} z={wall.z} range={200} from={wall.z - wall.lenZ / 2} to={wall.z + wall.lenZ / 2}>
          <group position={[wall.x, 0, wall.z]}>
            <mesh position={[0, wall.height / 2, 0]} material={stuccoWallMat} castShadow={high} receiveShadow={high}>
              <boxGeometry args={[wall.lenX, wall.height, wall.lenZ]} />
            </mesh>
            <mesh position={[0, wall.height + 0.05, 0]} material={stuccoCapMat} castShadow={high}>
              <boxGeometry args={[wall.lenX + 0.1, 0.1, wall.lenZ + 0.1]} />
            </mesh>
            {Array.from({ length: hedgeCount }, (_, k) => {
              const offset = -span / 2 + 1.3 + k * 2.6;
              return (
                <mesh
                  key={k}
                  geometry={hedgeShrubGeo}
                  position={[
                    horiz ? offset : (k % 2 === 0 ? 0.18 : -0.18),
                    wall.height + 0.28,
                    horiz ? (k % 2 === 0 ? 0.18 : -0.18) : offset,
                  ]}
                  rotation-y={k * 1.9 + idx}
                  scale={[1.05, 0.80, 1.05]}
                  material={hedgeShrubMat}
                  castShadow={high}
                />
              );
            })}
          </group>
          </SectionGroup>
        );
      })}
      {bistroTables.map((z) => (
        <SectionGroup key={z} z={z} range={200} from={z - 2} to={z + 2}>
        <group position={[-14.1, 0.035, z]}>
          <mesh position={[0, 0.005, 0]} scale={[1.12, 1, 1.12]} geometry={patioShadowGeo} material={patioShadowMat} renderOrder={1} />
          <mesh position={[0, 0.72, 0]} material={patioTableMat} castShadow={high}>
            <cylinderGeometry args={[0.52, 0.52, 0.06, 16]} />
          </mesh>
          <mesh position={[0, 0.36, 0]} material={ironFenceMat}>
            <cylinderGeometry args={[0.04, 0.06, 0.72, 8]} />
          </mesh>
          <mesh position={[0, 1.25, 0]} material={ironFenceMat}>
            <cylinderGeometry args={[0.03, 0.03, 2.35, 8]} />
          </mesh>
          <mesh position={[0, 2.35, 0]} material={umbrellaMat} castShadow={high}>
            <coneGeometry args={[1.25, 0.48, 8]} />
          </mesh>
          <mesh position={[0, 2.61, 0]} material={patioFinialMat}>
            <sphereGeometry args={[0.055, 8, 6]} />
          </mesh>
          {[-0.22, 0.22].map((dzCup, ci) => (
            <group key={dzCup} position={[ci === 0 ? 0.12 : -0.1, 0.755, dzCup]}>
              <mesh material={patioCupMat}>
                <cylinderGeometry args={[0.075, 0.055, 0.014, 10]} />
              </mesh>
              <mesh position={[0, 0.032, 0]} material={patioCupMat}>
                <cylinderGeometry args={[0.036, 0.028, 0.052, 10]} />
              </mesh>
            </group>
          ))}
          {[-0.78, 0.78].map((dz) => (
            <group key={dz} position={[0, 0, dz]}>
              <mesh position={[0, 0.005, 0]} scale={[0.46, 1, 0.46]} geometry={patioShadowGeo} material={patioShadowMat} renderOrder={1} />
              <mesh position={[0, 0.44, 0]} material={ironFenceMat} castShadow={high}>
                <cylinderGeometry args={[0.22, 0.22, 0.05, 10]} />
              </mesh>
              <mesh position={[0, 0.22, 0]} material={ironFenceMat}>
                <cylinderGeometry args={[0.035, 0.04, 0.44, 6]} />
              </mesh>
            </group>
          ))}
        </group>
        </SectionGroup>
      ))}
      {/* Wrought-iron alley gates across mid-block alley mouths */}
      {gateAlleys.map((g, idx) => (
        <SectionGroup key={idx} z={g.z} range={200} from={g.z - 2} to={g.z + 2}>
        <group position={[g.x, 0, g.z]}>
          {[-g.width / 2, g.width / 2].map((dx) => (
            <mesh key={dx} position={[dx, 0.85, 0]} material={stuccoWallMat} castShadow={high}>
              <boxGeometry args={[0.38, 1.7, 0.38]} />
            </mesh>
          ))}
          <mesh position={[0, 1.38, 0]} material={ironFenceMat} castShadow={high}>
            <boxGeometry args={[g.width, 0.06, 0.06]} />
          </mesh>
          <mesh position={[0, 0.32, 0]} material={ironFenceMat}>
            <boxGeometry args={[g.width, 0.06, 0.06]} />
          </mesh>
          {[-2.2, -1.6, -1.0, -0.4, 0.4, 1.0, 1.6, 2.2].filter((px) => Math.abs(px) < g.width / 2 - 0.25).map((px) => (
            <mesh key={px} position={[px, 0.85, 0]} material={ironFenceMat}>
              <boxGeometry args={[0.04, 1.3, 0.04]} />
            </mesh>
          ))}
        </group>
        </SectionGroup>
      ))}
    </group>
  );
}

/* Direction signs and backplates add readable street-level landmarks. */
function StreetSigns({ scope }: { scope: WorldScope }) {
  const high = useQuality().tier === "high";
  const boulevard = useMemo(() => billboardTexture(["SUNSET BLVD"], "#315b4a", "#f5f2e6"), []);
  const cross = useMemo(() => CROSS_STREET_NAMES.map((name) => billboardTexture([name], "#315b4a", "#f5f2e6")), []);
  const sideStreets = useMemo(() => sideStreetsForScope(scope), [scope]);
  const crossList = useMemo(() => crossStreetsForScope(scope), [scope]);
  return <group>
    {crossList.map((z, intersection) => (
      <SectionGroup key={z} z={z} range={180} from={z - 10} to={z + 10}>
        {sideStreets.map((avenue) => <group key={`${z}-${avenue}`} position={[avenue - 7.5, PAVEMENT_TOP, z + CROSS_HALF + 1]}>
          <mesh position={[0, 2.1, 0]} material={poleMat} castShadow={high}><cylinderGeometry args={[0.055, 0.08, 4.2, 7]} /></mesh>
          <mesh position={[0, 4.05, 0]}><boxGeometry args={[2.8, 0.5, 0.09]} /><meshStandardMaterial color="#315b4a" roughness={0.7} /></mesh>
          <mesh position={[0, 4.05, 0.05]}><planeGeometry args={[2.72, 0.46]} /><meshStandardMaterial map={boulevard} /></mesh>
          <mesh position={[0, 3.55, 0]} rotation-y={Math.PI / 2}><boxGeometry args={[2.4, 0.46, 0.09]} /><meshStandardMaterial color="#315b4a" roughness={0.7} /></mesh>
          <mesh position={[0.05, 3.55, 0]} rotation-y={Math.PI / 2}><planeGeometry args={[2.32, 0.42]} /><meshStandardMaterial map={cross[intersection]} /></mesh>
        </group>)}
      </SectionGroup>
    ))}
  </group>;
}

const serviceTeal = new THREE.MeshStandardMaterial({ color: "#204443", roughness: 0.55, metalness: 0.25 });
const serviceCream = new THREE.MeshStandardMaterial({ color: "#efe4cc", roughness: 0.72 });
const serviceAccent = new THREE.MeshStandardMaterial({ color: "#d6822c", roughness: 0.48, metalness: 0.2 });
const serviceShutter = new THREE.MeshStandardMaterial({ color: "#767d80", roughness: 0.65, metalness: 0.48 });

function DistrictAutoServiceBay() {
  const high = useQuality().tier === "high";
  const sign = useMemo(() => billboardTexture(["AUTO SERVICE", "FREE REPAIR · OPEN"], "#204443", "#f6e5bf"), []);
  const timeOfDay = useSettings((s) => s.preferences.timeOfDay);
  const weather = useSettings((s) => s.preferences.weather);
  const lampIntensity = weatherLighting(getAtmosphere(timeOfDay), weather).streetLights;
  useEffect(() => () => sign.dispose(), [sign]);
  return (
    <SectionGroup z={-142.5} range={220} from={-150} to={-135}>
    <group position={[40, 0, -142.5]}>
      {/* Paved concrete forecourt + yellow service bay stripes */}
      <mesh position={[0, 0.03, 0.5]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[17.5, 11.5]} />
        <meshStandardMaterial color="#969188" roughness={0.86} />
      </mesh>
      {[-4.8, 4.8].map((x) => (
        <mesh key={x} position={[x, 0.036, 1.5]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[0.18, 6.2]} />
          <meshStandardMaterial color="#dfa933" roughness={0.78} />
        </mesh>
      ))}
      {/* Glowing diagnostic repair zone ring in front of the service island */}
      <mesh position={[0, 0.042, 4.65]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[1.95, 2.25, 28]} />
        <meshStandardMaterial color="#5be6cc" emissive="#42d6ba" emissiveIntensity={0.85} roughness={0.35} transparent opacity={0.82} />
      </mesh>
      {/* Raised fuel/diagnostic island at z = -140.4 (local z = +2.1) */}
      <mesh position={[0, 0.09, 2.1]} material={serviceCream} receiveShadow castShadow={high}>
        <boxGeometry args={[8.6, 0.18, 1.35]} />
      </mesh>
      {/* Protective yellow bollards */}
      {[-3.9, 3.9].map((x) => (
        <mesh key={x} position={[x, 0.55, 2.1]} material={serviceAccent} castShadow={high}>
          <cylinderGeometry args={[0.11, 0.12, 0.9, 10]} />
        </mesh>
      ))}
      {/* Two vintage-modern service dispensers */}
      {[-1.9, 1.9].map((x) => (
        <group key={x} position={[x, 0.18, 2.1]}>
          <mesh position={[0, 0.85, 0]} material={serviceTeal} castShadow={high}>
            <boxGeometry args={[0.85, 1.7, 0.54]} />
          </mesh>
          <mesh position={[0, 1.28, 0.28]}>
            <planeGeometry args={[0.56, 0.34]} />
            <meshStandardMaterial color="#e8f5ee" emissive="#c6f5de" emissiveIntensity={0.45} roughness={0.3} />
          </mesh>
          <mesh position={[0, 1.76, 0]} material={serviceCream}>
            <boxGeometry args={[0.92, 0.14, 0.6]} />
          </mesh>
        </group>
      ))}
      {/* Canopy columns & illuminated fascia */}
      {[-4.2, 4.2].map((x) => (
        <mesh key={x} position={[x, 2.15, 2.1]} material={serviceCream} castShadow={high}>
          <boxGeometry args={[0.28, 4.1, 0.28]} />
        </mesh>
      ))}
      <mesh position={[0, 4.45, 2.1]} material={serviceTeal} castShadow={high}>
        <boxGeometry args={[11.6, 0.65, 5.2]} />
      </mesh>
      <mesh position={[0, 4.78, 2.1]} material={serviceAccent}>
        <boxGeometry args={[11.75, 0.12, 5.35]} />
      </mesh>
      <mesh position={[0, 4.45, 4.72]}>
        <planeGeometry args={[7.4, 0.58]} />
        <meshStandardMaterial map={sign} emissive="#fff0cc" emissiveMap={sign} emissiveIntensity={0.25 + lampIntensity * 0.65} roughness={0.62} />
      </mesh>
      {/* Under-canopy warm ceiling lamps */}
      {[-2.8, 0, 2.8].map((x) => (
        <mesh key={x} position={[x, 4.11, 2.1]}>
          <boxGeometry args={[1.4, 0.04, 0.5]} />
          <meshStandardMaterial color="#fff7df" emissive="#ffe5a3" emissiveIntensity={1.15} />
        </mesh>
      ))}
      {/* Rear garage bay with shutter door */}
      <mesh position={[0, 2.4, -3.1]} material={serviceCream} castShadow={high} receiveShadow={high}>
        <boxGeometry args={[14.4, 4.8, 4.2]} />
      </mesh>
      <mesh position={[-2.4, 1.65, -0.98]} material={serviceShutter}>
        <planeGeometry args={[4.4, 3.3]} />
      </mesh>
      <mesh position={[3.4, 1.85, -0.98]}>
        <planeGeometry args={[3.6, 2.1]} />
        <meshStandardMaterial color="#3c555f" roughness={0.25} metalness={0.35} />
      </mesh>
      {/* Mechanic tool cabinet & stacked spare tires */}
      <mesh position={[-6.1, 0.6, -0.4]} castShadow={high}>
        <boxGeometry args={[1.1, 1.2, 0.6]} />
        <meshStandardMaterial color="#c4332a" roughness={0.45} metalness={0.35} />
      </mesh>
      {[0.18, 0.52, 0.86].map((y) => (
        <mesh key={y} position={[6.1, y, -0.4]} rotation-x={Math.PI / 2} castShadow={high}>
          <torusGeometry args={[0.28, 0.12, 8, 16]} />
          <meshStandardMaterial color="#232528" roughness={0.85} />
        </mesh>
      ))}
    </group>
    </SectionGroup>
  );
}

function ServiceSign({ scope }: { scope: WorldScope }) {
  const sign = useMemo(() => billboardTexture(["AUTO SERVICE", "REPAIR · OPEN"], "#244645", "#f5e5bf"), []);
  useEffect(() => () => sign.dispose(), [sign]);
  if (scope === "district") return <DistrictAutoServiceBay />;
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
    {/* Repair stop pad on East Ave service turnout */}
    <mesh position={[-7.6, 0.04, 9]} rotation-x={-Math.PI / 2}>
      <ringGeometry args={[2.1, 2.45, 28]} />
      <meshStandardMaterial color="#5be6cc" emissive="#42d6ba" emissiveIntensity={0.85} roughness={0.35} transparent opacity={0.82} />
    </mesh>
  </group>;
}

/* ------------------------------------------------------------ billboards */
const billboardSteel = new THREE.MeshStandardMaterial({ color: "#32373b", roughness: 0.45, metalness: 0.7 });

function Billboards({ scope }: { scope: WorldScope }) {
  const high = useQuality().tier === "high";
  const timeOfDay = useSettings((s) => s.preferences.timeOfDay);
  const weather = useSettings((s) => s.preferences.weather);
  const lampIntensity = weatherLighting(getAtmosphere(timeOfDay), weather).streetLights;
  const t1 = useMemo(() => billboardTexture(["FOR LEASE", "CALL 555-0109"]), []);
  const t2 = useMemo(() => billboardTexture(["VINEWOOD", "DINER · OPEN 24H"], "#1b2a44", "#ffd166"), []);
  const t3 = useMemo(() => billboardTexture(["SOLAR TOWER", "EAST DISTRICT"], "#2d604b", "#ffffff"), []);
  const t4 = useMemo(() => billboardTexture(["BEACH CLUB", "SUNSET PIER"], "#6a2038", "#ffe29a"), []);
  const t5 = useMemo(() => billboardTexture(["MAZE BANK", "DOWNTOWN TOWER"], "#1d3142", "#f6f2e9"), []);
  const boards = [
    { t: t1, x: 11.4, y: 9, z: -70, ry: -Math.PI / 2 },
    { t: t4, x: -11.4, y: 10.5, z: -140, ry: Math.PI / 2 },
    { t: t2, x: -11.4, y: 8, z: -210, ry: Math.PI / 2 },
    { t: t1, x: 11.4, y: 11, z: -330, ry: -Math.PI / 2 },
    { t: t5, x: 11.4, y: 10.5, z: -395, ry: -Math.PI / 2 },
    { t: t3, x: -11.4, y: 8, z: -440, ry: Math.PI / 2 },
  ].filter((b) => inWorldScope(b.z, scope, -6));
  return (
    <>
      {boards.map((b, i) => (
        <SectionGroup key={i} z={b.z} range={180}>
        <group position={[b.x, b.y, b.z]} rotation-y={b.ry}>
          <mesh castShadow={high}>
            <boxGeometry args={[8.4, 4.4, 0.3]} />
            <meshStandardMaterial color="#2a2f33" roughness={0.72} metalness={0.32} />
          </mesh>
          <mesh position={[0, 0, 0.17]}>
            <planeGeometry args={[8, 4]} />
            <meshStandardMaterial
              map={b.t}
              emissive="#ffe8be"
              emissiveMap={b.t}
              emissiveIntensity={lampIntensity * 0.68}
              roughness={0.64}
              metalness={0.04}
            />
          </mesh>
          {/* Inner bevel molding strips framing the vinyl face */}
          <mesh position={[0, 2.08, 0.2]} material={billboardSteel}><boxGeometry args={[8.24, 0.14, 0.08]} /></mesh>
          <mesh position={[0, -2.08, 0.2]} material={billboardSteel}><boxGeometry args={[8.24, 0.14, 0.08]} /></mesh>
          <mesh position={[-4.06, 0, 0.2]} material={billboardSteel}><boxGeometry args={[0.14, 4.28, 0.08]} /></mesh>
          <mesh position={[4.06, 0, 0.2]} material={billboardSteel}><boxGeometry args={[0.14, 4.28, 0.08]} /></mesh>
          {/* Rear mounting struts + bottom catwalk + top gooseneck lights */}
          {[-2.8, 0, 2.8].map((lx) => (
            <group key={lx}>
              <mesh position={[lx, 0, -0.35]} material={billboardSteel}>
                <boxGeometry args={[0.16, 3.8, 0.7]} />
              </mesh>
              <mesh position={[lx, 2.42, 0.45]} rotation-x={0.45} material={billboardSteel}>
                <boxGeometry args={[0.07, 0.07, 0.88]} />
              </mesh>
              <mesh position={[lx, 2.26, 0.85]} material={billboardSteel}>
                <cylinderGeometry args={[0.11, 0.14, 0.16, 8]} />
              </mesh>
              {lampIntensity > 0.05 && (
                <mesh position={[lx, 2.18, 0.82]} rotation-x={Math.PI / 2}>
                  <circleGeometry args={[0.1, 8]} />
                  <meshBasicMaterial color="#ffe5a6" toneMapped={false} />
                </mesh>
              )}
            </group>
          ))}
          <mesh position={[0, -2.32, 0.45]} material={billboardSteel}>
            <boxGeometry args={[8.4, 0.08, 0.65]} />
          </mesh>
        </group>
        </SectionGroup>
      ))}
    </>
  );
}

/* ------------------------------------------------------ city landmarks */
function Landmarks() {
  const high = useQuality().tier === "high";
  const towerSign = useMemo(() => billboardTexture(["SOLAR TOWER", "SUNSET CITY"], "#243a48", "#f6e4bd"), []);
  const arcadeSign = useMemo(() => billboardTexture(["ARCADIA", "CULTURAL CENTRE"], "#664d40", "#f6e4bd"), []);
  return <>
    <group position={[LANDMARKS[0].x, 0, LANDMARKS[0].z]}>
      <mesh position={[0, 0.1, 0]} receiveShadow={high}><boxGeometry args={[30, 0.2, 38]} /><meshStandardMaterial color="#a69d8a" roughness={0.9} /></mesh>
      <group position={[0, 0, 0]}>
        {[[24, 8, 28], [19, 25, 22], [14, 42, 16], [8, 54, 10]].map(([w, h, d], i) =>
          <Monument key={i} kind="tower" width={w} height={h} depth={d} plinth={i === 0 ? 1.2 : 0} />)}
      </group>
      {[-1, 1].flatMap((side) => [-6, -3, 0, 3, 6].map((z) => <mesh key={`${side}-${z}`} position={[side * 9.53, 16, z]}>
        <boxGeometry args={[0.08, 17, 1.6]} /><meshStandardMaterial color="#42616e" metalness={0.45} roughness={0.28} />
      </mesh>))}
      <mesh position={[0, 59, 0]} castShadow><cylinderGeometry args={[0.6, 3.3, 10, 12]} /><meshStandardMaterial color="#b48d53" metalness={0.55} roughness={0.35} /></mesh>
      <mesh position={[0, 65, 0]}><sphereGeometry args={[2.1, 16, 12]} /><meshStandardMaterial color="#e5b766" metalness={0.65} roughness={0.25} /></mesh>
      <mesh position={[-12.1, 5.3, 0]} rotation-y={-Math.PI / 2}><planeGeometry args={[10, 2.6]} /><meshStandardMaterial map={towerSign} /></mesh>
    </group>
    <group position={[LANDMARKS[1].x, 0, LANDMARKS[1].z]}>
      <mesh position={[0, 0.1, 0]} receiveShadow={high}><boxGeometry args={[32, 0.2, 40]} /><meshStandardMaterial color="#aba493" roughness={0.95} /></mesh>
      <Monument kind="hall" width={18} height={18} depth={24} plinth={0.9} />
      {[-1, 1].map((side) => <mesh key={side} position={[9.5, 9, side * 11]} castShadow><boxGeometry args={[3, 18, 3]} /><meshStandardMaterial color="#d7c9ad" roughness={0.75} /></mesh>)}
      <mesh position={[9.5, 18, 0]} rotation-y={Math.PI / 2} castShadow>
        <torusGeometry args={[11, 1.55, 12, 40, Math.PI]} /><meshStandardMaterial color="#e1d2b5" roughness={0.72} />
      </mesh>
      {[-7, -3.5, 0, 3.5, 7].map((z) => <mesh key={z} position={[9.1, 9, z]}><boxGeometry args={[0.15, 17, 0.16]} /><meshStandardMaterial color="#d9d4c8" metalness={0.5} roughness={0.45} /></mesh>)}
      <mesh position={[11.1, 5, 0]} rotation-y={Math.PI / 2}><planeGeometry args={[10, 2.4]} /><meshStandardMaterial map={arcadeSign} side={THREE.DoubleSide} /></mesh>
    </group>
  </>;
}

/* ---------------------------------------------------- painted curb zones */
function paintedCurbTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to create curb texture");
  ctx.fillStyle = "#e8e6e0";
  ctx.fillRect(0, 0, 128, 256);
  // Subtle concrete aggregate + weathered paint variations
  for (let i = 0; i < 650; i++) {
    const x = (i * 53) % 128;
    const y = (i * 97) % 256;
    ctx.fillStyle = i % 3 === 0 ? "rgba(255,255,255,0.12)" : "rgba(48,44,40,0.16)";
    ctx.fillRect(x, y, 2, 3);
  }
  // Vertical expansion joint seams across curb segments
  ctx.fillStyle = "rgba(38,34,30,0.42)";
  for (const sy of [64, 192]) {
    ctx.fillRect(0, sy, 128, 3);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 3);
  tex.anisotropy = 4;
  return tex;
}

function CurbZones({ scope }: { scope: WorldScope }) {
  const zones = useMemo(() => createCurbZones().filter((z) => inWorldScopeXZ(z.x, z.z, scope, -2, -2)), [scope]);
  const redZones = useMemo(() => zones.filter((z) => z.kind === "red"), [zones]);
  const yellowZones = useMemo(() => zones.filter((z) => z.kind === "yellow"), [zones]);
  const curbMap = useMemo(() => paintedCurbTexture(), []);
  useEffect(() => () => curbMap.dispose(), [curbMap]);
  const redRef = useRef<THREE.InstancedMesh>(null);
  const yellowRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const place = (mesh: THREE.InstancedMesh | null, list: typeof redZones) => {
      if (!mesh) return;
      list.forEach((zone, i) => {
        const nearestAv = Math.round(zone.x / 78) * 78;
        const sideSign = zone.x - nearestAv >= 0 ? 1 : -1;
        // Seated flush on the concrete sidewalk curb edge (7.001..7.121) at y=[0, 0.151]
        dummy.position.set(zone.x + sideSign * 0.011, 0.0755, zone.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(0.12, 0.151, zone.length);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    };
    place(redRef.current, redZones);
    place(yellowRef.current, yellowZones);
  }, [redZones, yellowZones]);

  const high = useQuality().tier === "high";
  return (
    <>
      <instancedMesh ref={redRef} args={[undefined, undefined, Math.max(1, redZones.length)]} receiveShadow={high}>
        <boxGeometry />
        <meshStandardMaterial color="#b93529" map={curbMap} roughness={0.86} />
      </instancedMesh>
      <instancedMesh ref={yellowRef} args={[undefined, undefined, Math.max(1, yellowZones.length)]} receiveShadow={high}>
        <boxGeometry />
        <meshStandardMaterial color="#d49b28" map={curbMap} roughness={0.86} />
      </instancedMesh>
    </>
  );
}

/* ----------------------------------------------------------- power lines */
const insulatorMat = new THREE.MeshStandardMaterial({ color: "#ced9dc", roughness: 0.25, metalness: 0.15 });
const transformerMat = new THREE.MeshStandardMaterial({ color: "#687075", roughness: 0.65, metalness: 0.45 });

function UtilityNetwork({ scope }: { scope: WorldScope }) {
  const high = useQuality().tier === "high";
  const poles = useMemo(() => createUtilityPoles().filter((p) => inWorldScopeXZ(p.x, p.z, scope, -2, -2)), [scope]);
  const transformers = useMemo(() => poles.filter((p) => p.hasTransformer), [poles]);
  const timberTex = useMemo(() => barkTexture(false), []);
  const timberMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#765d49", map: timberTex, roughness: 0.94 }),
    [timberTex],
  );
  useEffect(() => () => timberMat.dispose(), [timberMat]);
  const poleRef = useRef<THREE.InstancedMesh>(null);
  const collarRef = useRef<THREE.InstancedMesh>(null);
  const armRef = useRef<THREE.InstancedMesh>(null);
  const braceRef = useRef<THREE.InstancedMesh>(null);
  const insRef = useRef<THREE.InstancedMesh>(null);
  const txRef = useRef<THREE.InstancedMesh>(null);

  const wireGeo = useMemo(() => {
    const lots = createBuildingLots();
    const pts = [
      ...createCatenaryWirePoints(poles),
      ...createBuildingDropWirePoints(poles, lots),
    ];
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [poles]);
  useEffect(() => () => wireGeo.dispose(), [wireGeo]);

  useLayoutEffect(() => {
    if (!poleRef.current || !collarRef.current || !armRef.current || !braceRef.current || !insRef.current || !txRef.current) return;
    poles.forEach((p, i) => {
      dummy.position.set(p.x, PAVEMENT_TOP + p.height * 0.5, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, p.height, 1);
      dummy.updateMatrix();
      poleRef.current!.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, PAVEMENT_TOP + 0.05, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      collarRef.current!.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, PAVEMENT_TOP + p.height - 0.42, p.z);
      dummy.scale.set(1.85, 0.11, 0.11);
      dummy.updateMatrix();
      armRef.current!.setMatrixAt(i, dummy.matrix);

      for (const [k, sx] of [-1, 1].entries()) {
        dummy.position.set(p.x + sx * 0.34, PAVEMENT_TOP + p.height - 0.72, p.z);
        dummy.rotation.set(0, 0, sx * -0.72);
        dummy.scale.set(0.04, 0.78, 0.04);
        dummy.updateMatrix();
        braceRef.current!.setMatrixAt(i * 2 + k, dummy.matrix);
      }

      const offsets = [-0.78, 0, 0.78];
      offsets.forEach((dx, k) => {
        dummy.position.set(p.x + dx, PAVEMENT_TOP + p.height - 0.31, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        insRef.current!.setMatrixAt(i * 3 + k, dummy.matrix);
      });
    });
    transformers.forEach((p, i) => {
      dummy.position.set(p.x + p.side * 0.34, PAVEMENT_TOP + p.height - 2.05, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      txRef.current!.setMatrixAt(i, dummy.matrix);
    });
    for (const m of [poleRef.current, collarRef.current, armRef.current, braceRef.current, insRef.current, txRef.current]) {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }
  }, [poles, transformers]);

  return (
    <>
      <instancedMesh ref={poleRef} args={[undefined, undefined, Math.max(1, poles.length)]} material={timberMat} castShadow={high} receiveShadow={high}>
        <cylinderGeometry args={[0.11, 0.17, 1, 8]} />
      </instancedMesh>
      <instancedMesh ref={collarRef} args={[undefined, undefined, Math.max(1, poles.length)]} material={poleMat} receiveShadow={high}>
        <cylinderGeometry args={[0.185, 0.21, 0.1, 8]} />
      </instancedMesh>
      <instancedMesh ref={armRef} args={[undefined, undefined, Math.max(1, poles.length)]} material={timberMat} castShadow={high}>
        <boxGeometry />
      </instancedMesh>
      <instancedMesh ref={braceRef} args={[undefined, undefined, Math.max(1, poles.length * 2)]} material={poleMat}>
        <boxGeometry />
      </instancedMesh>
      <instancedMesh ref={insRef} args={[undefined, undefined, Math.max(1, poles.length * 3)]} material={insulatorMat}>
        <cylinderGeometry args={[0.045, 0.055, 0.16, 6]} />
      </instancedMesh>
      <instancedMesh ref={txRef} args={[undefined, undefined, Math.max(1, transformers.length)]} material={transformerMat} castShadow={high}>
        <cylinderGeometry args={[0.24, 0.24, 0.85, 10]} />
      </instancedMesh>
      <lineSegments geometry={wireGeo}>
        <lineBasicMaterial color="#2a2d30" transparent opacity={0.68} />
      </lineSegments>
    </>
  );
}

export function City({ tier, scope = "full" }: { tier: QualityTier; scope?: WorldScope }) {
  return (
    <group>
      <Road scope={scope} />
      <Pavements scope={scope} />
      <PavementDetails scope={scope} />
      <CurbZones scope={scope} />
      <LotSurfaces scope={scope} />
      <ParkedCars scope={scope} />
      <StreetDetail scope={scope} />
      <RoadWear scope={scope} />
      <Manholes scope={scope} />
      <Buildings scope={scope} />
      <Plazas scope={scope} />
      <Palms tier={tier} scope={scope} />
      <Trees tier={tier} scope={scope} />
      <Lamps scope={scope} />
      <DistrictBanners scope={scope} />
      <StreetProps scope={scope} />
      <StreetSigns scope={scope} />
      <ServiceSign scope={scope} />
      <SidewalkFurniture scope={scope} />
      <Billboards scope={scope} />
      <UtilityNetwork scope={scope} />
      {scope === "full" && <Landmarks />}
    </group>
  );
}
