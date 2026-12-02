import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import {
  EMERALD_LAKE,
  RESERVE_STRUCTURES,
} from "./countryside";
import {
  barkTexture,
  billboardTexture,
  foliageAlphaTexture,
  rng,
  stoneStuccoTexture,
} from "../textures";
import { createLeafSprayGeometry } from "../vegetation/palmGeometry";
import { useSettings } from "../settings/store";
import { useQuality } from "../performance/QualityContext";

const dummy = new THREE.Object3D();
const tint = new THREE.Color();

/* -------------------------- Sculpted Alpine Conifer & Tent Geometries */

/**
 * 5-tiered serrated Douglas-fir / Alpine Pine foliage geometry with drooping bough tips
 * and baked interior-to-tip vertex ambient-occlusion colors.
 */
function createSculptedConiferFoliageGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const cb = new THREE.Vector3();
  const ab = new THREE.Vector3();

  const innerShade = new THREE.Color("#526e55");
  const tipLight = new THREE.Color("#d9ebd4");
  const underShade = new THREE.Color("#425c46");

  const pushTri = (
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
    cA: THREE.Color,
    cB: THREE.Color,
    cC: THREE.Color,
  ) => {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    vA.set(ax, ay, az);
    vB.set(bx, by, bz);
    vC.set(cx, cy, cz);
    cb.subVectors(vC, vB);
    ab.subVectors(vA, vB);
    cb.cross(ab).normalize();
    normals.push(cb.x, cb.y, cb.z, cb.x, cb.y, cb.z, cb.x, cb.y, cb.z);
    colors.push(cA.r, cA.g, cA.b, cB.r, cB.g, cB.b, cC.r, cC.g, cC.b);
  };

  // 5 overlapping star-serrated conifer bough whorls from y = 1.6 m up to apex y = 8.4 m
  const tiers = [
    { yBase: 1.65, yApex: 3.95, outerR: 2.35, valleyR: 1.55, droop: 0.34, twist: 0.0 },
    { yBase: 3.05, yApex: 5.25, outerR: 1.95, valleyR: 1.28, droop: 0.28, twist: 0.35 },
    { yBase: 4.35, yApex: 6.45, outerR: 1.52, valleyR: 0.98, droop: 0.24, twist: 0.72 },
    { yBase: 5.55, yApex: 7.45, outerR: 1.08, valleyR: 0.68, droop: 0.18, twist: 1.08 },
    { yBase: 6.65, yApex: 8.45, outerR: 0.64, valleyR: 0.38, droop: 0.12, twist: 1.45 },
  ];

  const lobes = 8;
  const subSegs = lobes * 2; // alternating long branch tip & recessed valley

  for (const t of tiers) {
    for (let i = 0; i < subSegs; i++) {
      const a0 = (i / subSegs) * Math.PI * 2 + t.twist;
      const a1 = ((i + 1) / subSegs) * Math.PI * 2 + t.twist;
      const isTip0 = i % 2 === 0;
      const r0 = isTip0 ? t.outerR : t.valleyR;
      const r1 = !isTip0 ? t.outerR : t.valleyR;
      const y0 = t.yBase - (isTip0 ? t.droop : 0);
      const y1 = t.yBase - (!isTip0 ? t.droop : 0);

      const x0 = Math.cos(a0) * r0;
      const z0 = Math.sin(a0) * r0;
      const x1 = Math.cos(a1) * r1;
      const z1 = Math.sin(a1) * r1;

      const c0 = isTip0 ? tipLight : innerShade;
      const c1 = !isTip0 ? tipLight : innerShade;

      // Upper sunlit bough face
      pushTri(0, t.yApex, 0, x1, y1, z1, x0, y0, z0, innerShade, c1, c0);
      // Shaded underside skirt closing toward trunk core
      pushTri(0, t.yBase + 0.25, 0, x0, y0, z0, x1, y1, z1, underShade, underShade, underShade);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeBoundingSphere();
  return geo;
}

/** Pitched triangular gable prism extruded along X (ridge along X, slopes along +-Z). */
function createGablePrism(lengthX: number, spanZ: number, riseY: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-spanZ / 2, 0);
  shape.lineTo(spanZ / 2, 0);
  shape.lineTo(0, riseY);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: lengthX, bevelEnabled: false, steps: 1 });
  geo.translate(0, 0, -lengthX / 2);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/* ----------- 1. Sculpted Alpine Conifer Forest, Ferns, Logs & Mushrooms */

export function AlpineConiferForest() {
  const quality = useQuality();
  const bark = useMemo(() => barkTexture(), []);
  const fernAlpha = useMemo(() => foliageAlphaTexture(), []);
  const coniferGeo = useMemo(() => createSculptedConiferFoliageGeometry(), []);
  const fernGeo = useMemo(() => createLeafSprayGeometry(0.95), []);

  useEffect(
    () => () => {
      coniferGeo.dispose();
      fernGeo.dispose();
    },
    [coniferGeo, fernGeo],
  );

  const { pines, ferns, nurseLogs } = useMemo(() => {
    const r = rng(9973);
    const pineList: Array<{ x: number; z: number; scale: number; yaw: number; shade: number }> = [];
    for (let i = 0; i < 215; i++) {
      const x = 160 + r() * 212;
      const z = -434 + r() * 192;
      if (Math.abs(x - 240) < 15.5) continue;
      if (x < 252 && Math.abs(z - -390) < 14) continue;
      if (x >= 232 && x <= 266 && z >= -365 && z <= -315) continue;
      // Keep lake basin, north suspension bridge, and northeast waterfall trail open
      const ldx = (x - EMERALD_LAKE.x) / (EMERALD_LAKE.radiusX + 5.2);
      const ldz = (z - EMERALD_LAKE.z) / (EMERALD_LAKE.radiusZ + 5.2);
      if (ldx * ldx + ldz * ldz < 1) continue;
      if (x >= 301 && x <= 338 && z >= -322 && z <= -292) continue;
      if (Math.hypot(x - 204, z - -336) < 13) continue;
      if (Math.hypot(x - 262.5, z - -340) < 10.5) continue;
      if (Math.hypot(x - 296, z - -403) < 9.5) continue;
      if (Math.hypot(x - RESERVE_STRUCTURES.visitorChalet.x, z - RESERVE_STRUCTURES.visitorChalet.z) < 8.5) continue;
      if (Math.hypot(x - RESERVE_STRUCTURES.lakeGazebo.x, z - RESERVE_STRUCTURES.lakeGazebo.z) < 8.5) continue;
      if (Math.hypot(x - RESERVE_STRUCTURES.watchtower.x, z - RESERVE_STRUCTURES.watchtower.z) < 8.5) continue;
      if (Math.hypot(x - RESERVE_STRUCTURES.boathouse.x, z - RESERVE_STRUCTURES.boathouse.z) < 8.5) continue;
      if (Math.hypot(x - RESERVE_STRUCTURES.campsite.x, z - RESERVE_STRUCTURES.campsite.z) < 10.5) continue;
      if (Math.hypot(x - RESERVE_STRUCTURES.camperTrailer.x, z - RESERVE_STRUCTURES.camperTrailer.z) < 6.5) continue;
      pineList.push({
        x,
        z,
        scale: 0.85 + r() * 0.78,
        yaw: r() * Math.PI * 2,
        shade: r(),
      });
    }

    const fernList: Array<{ x: number; z: number; scale: number; yaw: number }> = [];
    for (let i = 0; i < 95; i++) {
      const p = pineList[i % pineList.length];
      const ang = r() * Math.PI * 2;
      const dist = 1.4 + r() * 2.2;
      fernList.push({
        x: p.x + Math.cos(ang) * dist,
        z: p.z + Math.sin(ang) * dist,
        scale: 0.72 + r() * 0.52,
        yaw: r() * Math.PI * 2,
      });
    }

    const logs = [
      { x: 286, z: -278, yaw: 0.45, len: 5.2 },
      { x: 312, z: -396, yaw: -0.72, len: 6.1 },
      { x: 264, z: -404, yaw: 1.15, len: 4.8 },
      { x: 338, z: -392, yaw: 0.28, len: 5.6 },
      { x: 222, z: -308, yaw: -0.52, len: 5.4 },
    ];

    return { pines: pineList, ferns: fernList, nurseLogs: logs };
  }, []);

  const trunksRef = useRef<THREE.InstancedMesh>(null);
  const boughsRef = useRef<THREE.InstancedMesh>(null);
  const fernsRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    if (!trunksRef.current || !boughsRef.current || !fernsRef.current) return;
    pines.forEach((p, idx) => {
      const s = p.scale;
      dummy.position.set(p.x, 1.85 * s, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(0.28 * s, 3.7 * s, 0.28 * s);
      dummy.updateMatrix();
      trunksRef.current!.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x, 0, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      boughsRef.current!.setMatrixAt(idx, dummy.matrix);

      tint.set(p.shade > 0.66 ? "#2f6642" : p.shade > 0.33 ? "#265739" : "#387047");
      boughsRef.current!.setColorAt(idx, tint);
    });

    ferns.forEach((f, idx) => {
      dummy.position.set(f.x, 0.35 * f.scale, f.z);
      dummy.rotation.set(0, f.yaw, 0);
      dummy.scale.set(f.scale, f.scale, f.scale);
      dummy.updateMatrix();
      fernsRef.current!.setMatrixAt(idx, dummy.matrix);
    });

    for (const m of [trunksRef.current, boughsRef.current, fernsRef.current]) {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }, [pines, ferns]);

  return (
    <group>
      <instancedMesh ref={trunksRef} args={[undefined, undefined, pines.length]} castShadow={quality.tier !== "low"}>
        <cylinderGeometry args={[0.52, 1.0, 1, 7]} />
        <meshStandardMaterial map={bark} roughness={0.96} />
      </instancedMesh>
      <instancedMesh ref={boughsRef} args={[coniferGeo, undefined, pines.length]} castShadow={quality.tier !== "low"} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.88} />
      </instancedMesh>
      <instancedMesh ref={fernsRef} args={[fernGeo, undefined, ferns.length]}>
        <meshStandardMaterial
          map={fernAlpha}
          alphaTest={0.45}
          color="#4c8444"
          side={THREE.DoubleSide}
          roughness={0.86}
        />
      </instancedMesh>

      {/* Moss-Covered Fallen Forest Nurse Logs & Mushroom Clusters */}
      {nurseLogs.map((lg, idx) => (
        <group key={idx} position={[lg.x, 0.24, lg.z]} rotation-y={lg.yaw}>
          <mesh rotation-z={Math.PI / 2} castShadow receiveShadow>
            <cylinderGeometry args={[0.28, 0.34, lg.len, 8]} />
            <meshStandardMaterial map={bark} color="#6b533b" roughness={0.95} />
          </mesh>
          {/* Velvety green moss strip along top of fallen log */}
          <mesh position={[0, 0.25, 0]}>
            <boxGeometry args={[lg.len * 0.78, 0.08, 0.34]} />
            <meshStandardMaterial color="#4f823d" roughness={0.95} />
          </mesh>
          {/* Forest mushrooms beside log */}
          {[-0.65, 0.55].map((mx, mIdx) => (
            <group key={mIdx} position={[mx, -0.1, 0.42]}>
              <mesh position={[0, 0.08, 0]}>
                <cylinderGeometry args={[0.03, 0.04, 0.16, 6]} />
                <meshStandardMaterial color="#efe8d8" roughness={0.8} />
              </mesh>
              <mesh position={[0, 0.18, 0]}>
                <coneGeometry args={[0.12, 0.1, 8]} />
                <meshStandardMaterial color="#c9412e" roughness={0.65} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
    </group>
  );
}

/* ----- 2. Walkable Floating Pontoon Swim Raft & North Suspension Bridge */

export function EmeraldLakeBridgesAndSwimRaft({
  plankTex,
  lampEmissive,
}: {
  plankTex: THREE.DataTexture;
  lampEmissive: number;
}) {
  const stucco = useMemo(() => stoneStuccoTexture(), []);
  const waterfallSign = useMemo(
    () => billboardTexture(["ИЗУМРУДНЫЙ ВОДОПАД", "СМОТРОВАЯ ПАЛУБА · 14 М"], "#f6efd9", "#1e4f3d"),
    [],
  );

  // True catenary steel-and-hemp suspension cables spanning x = 304.5 .. 325.5
  const suspensionCableGeo = useMemo(() => {
    const sb = RESERVE_STRUCTURES.suspensionBridge;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      const x = sb.minX + 0.5 + u * (sb.maxX - sb.minX - 1.0);
      const sag = Math.sin(u * Math.PI);
      const y = 3.25 - sag * 1.42;
      pts.push(new THREE.Vector3(x, y, 0));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    return new THREE.TubeGeometry(curve, 20, 0.038, 6, false);
  }, []);

  useEffect(
    () => () => {
      waterfallSign.dispose();
      suspensionCableGeo.dispose();
    },
    [waterfallSign, suspensionCableGeo],
  );

  const timeOfDay = useSettings((s) => s.preferences.timeOfDay);
  const showRainbow = timeOfDay !== "night";

  const raftW = EMERALD_LAKE.raftMaxX - EMERALD_LAKE.raftMinX; // 9 m
  const raftL = EMERALD_LAKE.raftMaxZ - EMERALD_LAKE.raftMinZ; // 8.5 m
  const raftCX = (EMERALD_LAKE.raftMinX + EMERALD_LAKE.raftMaxX) / 2; // 302
  const raftCZ = (EMERALD_LAKE.raftMinZ + EMERALD_LAKE.raftMaxZ) / 2; // -350.25

  const sb = RESERVE_STRUCTURES.suspensionBridge;
  const wd = RESERVE_STRUCTURES.waterfallDeck;
  const wdW = wd.maxX - wd.minX;
  const wdL = wd.maxZ - wd.minZ;
  const wdCX = (wd.minX + wd.maxX) / 2;
  const wdCZ = (wd.minZ + wd.maxZ) / 2;

  const rampSlope = Math.atan2(wd.deckY - 0.06, -296 - wd.maxZ);

  return (
    <group>
      {/* 2A. WALKABLE FLOATING PONTOON SWIM RAFT & SPRING DIVING BOARD */}
      <group>
        {/* Sloped Pontoon Gangway connecting South Edge of Fishing Dock (-342.1) to Swim Raft (-346.2) */}
        <mesh position={[301.5, (EMERALD_LAKE.dockY + EMERALD_LAKE.raftY) / 2 - 0.06, -344.15]} rotation-x={0.03} castShadow receiveShadow>
          <boxGeometry args={[3.6, 0.14, 4.4]} />
          <meshStandardMaterial map={plankTex} roughness={0.85} />
        </mesh>

        {/* Main Floating Cedar Swim Raft Deck */}
        <group position={[raftCX, EMERALD_LAKE.raftY, raftCZ]}>
          <mesh position={[0, -0.09, 0]} castShadow receiveShadow>
            <boxGeometry args={[raftW, 0.18, raftL]} />
            <meshStandardMaterial map={plankTex} roughness={0.84} />
          </mesh>
          {/* Blue Marine Buoyancy Pontoon Barrels underneath */}
          {[
            [-3.6, -3.2],
            [3.6, -3.2],
            [-3.6, 3.2],
            [3.6, 3.2],
          ].map(([bx, bz], idx) => (
            <mesh key={idx} position={[bx, -0.24, bz]} rotation-x={Math.PI / 2}>
              <cylinderGeometry args={[0.26, 0.26, 2.1, 10]} />
              <meshStandardMaterial color="#1f76a8" roughness={0.45} />
            </mesh>
          ))}
          {/* Corner Mooring Bollards & Lifebuoy Post */}
          {[
            [-raftW / 2 + 0.35, -raftL / 2 + 0.35],
            [raftW / 2 - 0.35, -raftL / 2 + 0.35],
            [-raftW / 2 + 0.35, raftL / 2 - 0.35],
            [raftW / 2 - 0.35, raftL / 2 - 0.35],
          ].map(([cx, cz], idx) => (
            <mesh key={idx} position={[cx, 0.28, cz]} castShadow>
              <cylinderGeometry args={[0.09, 0.11, 0.56, 8]} />
              <meshStandardMaterial color="#5c422c" roughness={0.88} />
            </mesh>
          ))}
          <mesh position={[-raftW / 2 + 0.35, 0.42, 0]} rotation-y={Math.PI / 2}>
            <torusGeometry args={[0.3, 0.085, 8, 16]} />
            <meshStandardMaterial color="#df4231" roughness={0.58} />
          </mesh>

          {/* Cantilevered Spring Diving Board jutting East over Deep Emerald Water */}
          <group position={[raftW / 2 + 0.65, 0.16, 0.4]}>
            <mesh position={[-0.85, -0.04, 0]} castShadow>
              <boxGeometry args={[0.55, 0.24, 0.68]} />
              <meshStandardMaterial color="#cfd7de" metalness={0.65} roughness={0.32} />
            </mesh>
            <mesh position={[0.35, 0.09, 0]} rotation-z={0.035} castShadow>
              <boxGeometry args={[2.65, 0.07, 0.56]} />
              <meshStandardMaterial color="#f4f2eb" roughness={0.45} />
            </mesh>
            <mesh position={[1.45, 0.135, 0]}>
              <boxGeometry args={[0.42, 0.02, 0.54]} />
              <meshStandardMaterial color="#2599a8" roughness={0.65} />
            </mesh>
          </group>

          {/* Stainless Swim Ladder on South Edge */}
          {[-0.28, 0.28].map((lx) => (
            <mesh key={lx} position={[lx - 1.8, -0.05, -raftL / 2 - 0.08]}>
              <cylinderGeometry args={[0.025, 0.025, 1.05, 6]} />
              <meshStandardMaterial color="#d8e0e6" metalness={0.85} roughness={0.22} />
            </mesh>
          ))}

          {/* Two Cedar Sun-Loungers & Striped Lake Umbrella on West Side of Raft */}
          {[-1.55, 1.55].map((lz) => (
            <mesh key={lz} position={[-2.1, 0.14, lz]} castShadow>
              <boxGeometry args={[1.65, 0.12, 0.68]} />
              <meshStandardMaterial color="#b88958" roughness={0.8} />
            </mesh>
          ))}
          <mesh position={[-2.1, 1.08, 0]}>
            <cylinderGeometry args={[0.038, 0.042, 2.05, 6]} />
            <meshStandardMaterial color="#ded6c6" roughness={0.7} />
          </mesh>
          <mesh position={[-2.1, 2.08, 0]} castShadow>
            <coneGeometry args={[1.38, 0.44, 8]} />
            <meshStandardMaterial color="#2a8c82" roughness={0.76} />
          </mesh>
        </group>

        {/* Fish-Cleaning Station, Tackle Box & Coiled Rope on Main Fishing Dock */}
        <group position={[EMERALD_LAKE.dockMaxX - 4.2, EMERALD_LAKE.dockY, EMERALD_LAKE.z + 1.55]}>
          <mesh position={[0, 0.44, 0]} castShadow>
            <boxGeometry args={[1.55, 0.08, 0.68]} />
            <meshStandardMaterial color="#8f6743" roughness={0.84} />
          </mesh>
          {[-0.65, 0.65].map((px) => (
            <mesh key={px} position={[px, 0.22, 0]}>
              <boxGeometry args={[0.1, 0.44, 0.58]} />
              <meshStandardMaterial color="#6b4b32" roughness={0.88} />
            </mesh>
          ))}
          <mesh position={[1.25, 0.16, 0]} castShadow>
            <boxGeometry args={[0.48, 0.32, 0.32]} />
            <meshStandardMaterial color="#c94534" roughness={0.5} />
          </mesh>
        </group>
      </group>

      {/* 2B. WALKABLE ARCHED SUSPENSION FOOTBRIDGE ALONG NORTH SHORE COVE */}
      <group>
        {/* Twin Heavy Red-Cedar H-Frame Suspension Towers */}
        {[sb.minX + 0.5, sb.maxX - 0.5].map((tx) => (
          <group key={tx} position={[tx, 0, sb.z]}>
            {[-sb.halfWidth, sb.halfWidth].map((tz) => (
              <group key={tz} position={[0, 0, tz]}>
                <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
                  <boxGeometry args={[0.85, 0.7, 0.85]} />
                  <meshStandardMaterial color="#7b766c" map={stucco} roughness={0.92} />
                </mesh>
                <mesh position={[0, 1.95, 0]} castShadow>
                  <cylinderGeometry args={[0.15, 0.18, 3.1, 8]} />
                  <meshStandardMaterial color="#6e482d" roughness={0.86} />
                </mesh>
              </group>
            ))}
            <mesh position={[0, 3.28, 0]} rotation-x={Math.PI / 2} castShadow>
              <cylinderGeometry args={[0.14, 0.14, sb.halfWidth * 2 + 0.6, 8]} />
              <meshStandardMaterial color="#6e482d" roughness={0.86} />
            </mesh>
          </group>
        ))}

        {/* Segmented Parabolic Arched Plank Deck matching countrysideGroundHeight */}
        {Array.from({ length: 12 }, (_, idx) => {
          const u0 = idx / 12;
          const u1 = (idx + 1) / 12;
          const um = (u0 + u1) / 2;
          const x = sb.minX + um * (sb.maxX - sb.minX);
          const y0 = 0.06 + Math.sin(u0 * Math.PI) * (sb.archY - 0.06);
          const y1 = 0.06 + Math.sin(u1 * Math.PI) * (sb.archY - 0.06);
          const ym = (y0 + y1) / 2;
          const segLen = (sb.maxX - sb.minX) / 12 + 0.06;
          const pitch = Math.atan2(y1 - y0, (sb.maxX - sb.minX) / 12);
          const cableY = 3.25 - Math.sin(um * Math.PI) * 1.42;
          const hangerH = Math.max(0.2, cableY - ym);
          return (
            <group key={idx}>
              <mesh position={[x, ym - 0.07, sb.z]} rotation-z={pitch} castShadow receiveShadow>
                <boxGeometry args={[segLen, 0.14, sb.halfWidth * 2]} />
                <meshStandardMaterial map={plankTex} roughness={0.85} />
              </mesh>
              {/* Vertical suspension hanger cables on both sides */}
              {idx > 0 &&
                idx < 11 &&
                [-sb.halfWidth + 0.08, sb.halfWidth - 0.08].map((hz) => (
                  <mesh key={hz} position={[x, ym + hangerH / 2, sb.z + hz]}>
                    <cylinderGeometry args={[0.018, 0.018, hangerH, 5]} />
                    <meshStandardMaterial color="#3c434a" metalness={0.65} roughness={0.38} />
                  </mesh>
                ))}
            </group>
          );
        })}

        {/* Main Catenary Suspension Cables on North & South Sides */}
        {[-sb.halfWidth + 0.08, sb.halfWidth - 0.08].map((cz) => (
          <mesh key={cz} position={[0, 0, sb.z + cz]} geometry={suspensionCableGeo} castShadow>
            <meshStandardMaterial color="#353b40" metalness={0.65} roughness={0.36} />
          </mesh>
        ))}
      </group>

      {/* 2C. SLOPED CEDAR BOARDWALK RAMP & CANTILEVERED WATERFALL VIEWING DECK (y = 1.45 m) */}
      <group>
        {/* Sloped Boardwalk Ramp from North Suspension Bridge (-296) up to Waterfall Deck (-318) */}
        <mesh
          position={[331.2, (0.06 + wd.deckY) / 2 - 0.08, (-296 + wd.maxZ) / 2]}
          rotation-x={rampSlope}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[4.4, 0.18, -296 - wd.maxZ + 0.6]} />
          <meshStandardMaterial map={plankTex} roughness={0.85} />
        </mesh>

        {/* Cantilevered Waterfall Viewing Platform (330..343, -332..-318, y = 1.45 m) */}
        <group position={[wdCX, wd.deckY, wdCZ]}>
          <mesh position={[0, -0.11, 0]} castShadow receiveShadow>
            <boxGeometry args={[wdW, 0.22, wdL]} />
            <meshStandardMaterial map={plankTex} roughness={0.84} />
          </mesh>
          {/* Supporting Timber Pilings & Knee Braces in the Northeast Lake Shallows */}
          {[
            [-wdW / 2 + 0.8, -wdL / 2 + 0.8],
            [wdW / 2 - 0.8, -wdL / 2 + 0.8],
            [-wdW / 2 + 0.8, wdL / 2 - 0.8],
            [wdW / 2 - 0.8, wdL / 2 - 0.8],
            [0, -wdL / 2 + 0.8],
          ].map(([px, pz], idx) => (
            <mesh key={idx} position={[px, -1.05, pz]} castShadow>
              <cylinderGeometry args={[0.18, 0.21, 1.9, 8]} />
              <meshStandardMaterial color="#58402b" roughness={0.92} />
            </mesh>
          ))}

          {/* Cedar Safety Railings around West, South (Waterfall-facing!) & East Edges */}
          {[-wdW / 2 + 0.12, wdW / 2 - 0.12].map((rx) => (
            <group key={rx} position={[rx, 0, 0]}>
              <mesh position={[0, 0.96, 0]} castShadow>
                <boxGeometry args={[0.14, 0.09, wdL]} />
                <meshStandardMaterial color="#7d583a" roughness={0.84} />
              </mesh>
              <mesh position={[0, 0.52, 0]}>
                <boxGeometry args={[0.08, 0.07, wdL]} />
                <meshStandardMaterial color="#6e4d32" roughness={0.86} />
              </mesh>
            </group>
          ))}
          <group position={[0, 0, -wdL / 2 + 0.12]}>
            <mesh position={[0, 0.96, 0]} castShadow>
              <boxGeometry args={[wdW, 0.09, 0.14]} />
              <meshStandardMaterial color="#7d583a" roughness={0.84} />
            </mesh>
            <mesh position={[0, 0.52, 0]}>
              <boxGeometry args={[wdW, 0.07, 0.08]} />
              <meshStandardMaterial color="#6e4d32" roughness={0.86} />
            </mesh>
          </group>

          {/* Waterfall-Facing Viewing Bench, Interpretive Sign & Twin Brass Binoculars */}
          <mesh position={[-2.2, 0.28, -wdL / 2 + 1.45]} castShadow>
            <boxGeometry args={[2.4, 0.1, 0.58]} />
            <meshStandardMaterial color="#875f3d" roughness={0.84} />
          </mesh>
          {[1.8, 4.2].map((bx) => (
            <group key={bx} position={[bx, 0, -wdL / 2 + 0.85]}>
              <mesh position={[0, 0.68, 0]} castShadow>
                <cylinderGeometry args={[0.055, 0.13, 1.36, 8]} />
                <meshStandardMaterial color="#3c454a" metalness={0.6} roughness={0.4} />
              </mesh>
              <mesh position={[0.08, 1.42, -0.06]} rotation={[Math.PI / 2, 0, -0.35]}>
                <cylinderGeometry args={[0.1, 0.085, 0.44, 10]} />
                <meshStandardMaterial color="#cca046" metalness={0.75} roughness={0.26} />
              </mesh>
            </group>
          ))}
          <mesh position={[-4.5, 0.82, -wdL / 2 + 0.55]} rotation={[-0.35, 0, 0]} castShadow>
            <boxGeometry args={[1.85, 0.68, 0.08]} />
            <meshStandardMaterial map={waterfallSign} roughness={0.64} />
          </mesh>
          {/* Warm evening post lantern on Waterfall Deck */}
          <mesh position={[-wdW / 2 + 0.4, 1.55, -wdL / 2 + 0.4]}>
            <cylinderGeometry args={[0.055, 0.07, 1.25, 6]} />
            <meshStandardMaterial color="#4a3726" roughness={0.88} />
          </mesh>
          <mesh position={[-wdW / 2 + 0.4, 2.24, -wdL / 2 + 0.4]}>
            <sphereGeometry args={[0.17, 8, 8]} />
            <meshStandardMaterial
              color="#ffebc0"
              emissive="#ffb44c"
              emissiveIntensity={0.55 + lampEmissive * 1.75}
            />
          </mesh>
        </group>

        {/* Shimmering Sun-Mist Rainbow Arc hovering in front of the 14m Waterfall! */}
        {showRainbow && (
          <group position={[343.2, 1.25, -338.5]} rotation-y={-Math.PI / 2 + 0.28}>
            {[
              [5.85, 6.1, "#ff594d"],
              [5.6, 5.85, "#ffae3d"],
              [5.35, 5.6, "#f7e34d"],
              [5.1, 5.35, "#42d674"],
              [4.85, 5.1, "#38b6f2"],
              [4.6, 4.85, "#8b63eb"],
            ].map(([r0, r1, col], idx) => (
              <mesh key={idx}>
                <ringGeometry args={[Number(r0), Number(r1), 32, 1, 0, Math.PI]} />
                <meshBasicMaterial
                  color={String(col)}
                  transparent
                  opacity={0.18}
                  side={THREE.DoubleSide}
                  depthWrite={false}
                  blending={THREE.AdditiveBlending}
                />
              </mesh>
            ))}
          </group>
        )}
      </group>
    </group>
  );
}

/* ----- 3. Rebuilt Timber-Frame Boathouse, Visitor Chalet & Glamping Camp */

export function AlpineBuildingsAndGlamping({
  windowEmission,
  lampEmissive,
}: {
  windowEmission: number;
  lampEmissive: number;
}) {
  const stucco = useMemo(() => stoneStuccoTexture(), []);
  const chaletRoofGeo = useMemo(() => createGablePrism(6.8, 8.2, 3.15), []);
  const tentRoofGeo = useMemo(() => createGablePrism(3.8, 3.2, 2.15), []);
  const dormerGeo = useMemo(() => createGablePrism(2.2, 2.4, 1.05), []);

  const chaletSign = useMemo(
    () => billboardTexture(["ОЗЁРНОЕ ШАЛЕ", "ГОРЯЧИЙ ЧАЙ · КАРТЫ · СУВЕНИРЫ"], "#f8f0dc", "#2d4c39"),
    [],
  );

  useEffect(
    () => () => {
      chaletRoofGeo.dispose();
      tentRoofGeo.dispose();
      dormerGeo.dispose();
      chaletSign.dispose();
    },
    [chaletRoofGeo, tentRoofGeo, dormerGeo, chaletSign],
  );

  return (
    <group>
      {/* 3A. ARCHITECTURAL TIMBER-FRAME BOATHOUSE WITH WET-SLIP & LOFT DORMER (274, -352) */}
      <group position={[RESERVE_STRUCTURES.boathouse.x, 0, RESERVE_STRUCTURES.boathouse.z]}>
        {/* River-stone foundation plinth */}
        <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
          <boxGeometry args={[7.7, 0.7, 6.1]} />
          <meshStandardMaterial color="#7c786e" map={stucco} roughness={0.92} />
        </mesh>
        {/* Warm cedar plank upper walls */}
        <mesh position={[0, 2.25, 0]} castShadow receiveShadow>
          <boxGeometry args={[7.4, 3.1, 5.8]} />
          <meshStandardMaterial color="#8a6240" roughness={0.85} />
        </mesh>
        {/* Exposed Heavy Dark-Fir Timber Corner Posts & Horizontal Tie Beams */}
        {[
          [-3.72, -2.92],
          [3.72, -2.92],
          [-3.72, 2.92],
          [3.72, 2.92],
        ].map(([px, pz], idx) => (
          <mesh key={idx} position={[px, 2.25, pz]} castShadow>
            <boxGeometry args={[0.22, 3.2, 0.22]} />
            <meshStandardMaterial color="#4a3321" roughness={0.88} />
          </mesh>
        ))}
        {/* Open Watery Boat-Slip Portal on Lake-Facing (+X) Gable + Moored Skiff Inside */}
        <mesh position={[3.73, 1.35, 0]} rotation-y={Math.PI / 2}>
          <planeGeometry args={[3.2, 2.25]} />
          <meshStandardMaterial color="#10363b" roughness={0.35} />
        </mesh>
        <mesh position={[3.15, 0.38, 0]} castShadow>
          <boxGeometry args={[2.4, 0.42, 1.25]} />
          <meshStandardMaterial color="#b37a4c" roughness={0.8} />
        </mesh>
        {/* Glowing Upper Hayloft / Tackle-Loft Window & Roof Dormer */}
        <mesh position={[0, 4.45, 1.45]} rotation-y={Math.PI / 2} geometry={dormerGeo} castShadow>
          <meshStandardMaterial color="#344a3a" roughness={0.86} />
        </mesh>
        <mesh position={[-3.73, 2.35, 0]} rotation-y={-Math.PI / 2}>
          <planeGeometry args={[1.65, 1.25]} />
          <meshStandardMaterial
            color="#2f4a57"
            emissive="#ffc57a"
            emissiveIntensity={0.28 + windowEmission * 0.92}
            roughness={0.24}
          />
        </mesh>
        {/* Mounted Wooden Oars & Lifebuoy on West Facade */}
        <mesh position={[-3.76, 1.85, 2.05]} rotation-y={-Math.PI / 2}>
          <torusGeometry args={[0.32, 0.085, 8, 16]} />
          <meshStandardMaterial color="#d94230" roughness={0.6} />
        </mesh>
      </group>

      {/* 3B. ALPINE LAKESIDE VISITOR CHALET, TEA TERRACE & CARVED BEAR STATUE (269.5, -322) */}
      <group position={[RESERVE_STRUCTURES.visitorChalet.x, 0, RESERVE_STRUCTURES.visitorChalet.z]}>
        <mesh position={[0, 0.25, 0]} receiveShadow castShadow>
          <boxGeometry args={[7.4, 0.5, 8.6]} />
          <meshStandardMaterial color="#857f73" map={stucco} roughness={0.9} />
        </mesh>
        <mesh position={[0, 1.9, 0]} castShadow receiveShadow>
          <boxGeometry args={[6.1, 2.8, 7.2]} />
          <meshStandardMaterial color="#9e7147" roughness={0.84} />
        </mesh>
        {/* Steep Alpine A-Frame Gable Roof + River-Stone Hearth Chimney */}
        <mesh position={[0, 3.3, 0]} geometry={chaletRoofGeo} castShadow>
          <meshStandardMaterial color="#2f4a3a" roughness={0.85} />
        </mesh>
        <mesh position={[1.8, 4.65, -2.4]} castShadow>
          <boxGeometry args={[0.98, 3.2, 0.98]} />
          <meshStandardMaterial color="#78736a" map={stucco} roughness={0.92} />
        </mesh>
        {/* Glowing paned chalet windows, timber door & carved sign facing Trailhead (-X) */}
        <mesh position={[-3.07, 1.48, 0]} rotation-y={-Math.PI / 2}>
          <planeGeometry args={[1.25, 2.15]} />
          <meshStandardMaterial color="#543620" roughness={0.8} />
        </mesh>
        {[-2.15, 2.15].map((wz) => (
          <mesh key={wz} position={[-3.07, 1.95, wz]} rotation-y={-Math.PI / 2}>
            <planeGeometry args={[1.38, 1.22]} />
            <meshStandardMaterial
              color="#314b59"
              emissive="#ffc87d"
              emissiveIntensity={0.3 + windowEmission * 0.95}
              roughness={0.24}
            />
          </mesh>
        ))}
        <mesh position={[-3.1, 2.95, 0]} rotation-y={-Math.PI / 2}>
          <planeGeometry args={[4.8, 0.68]} />
          <meshStandardMaterial map={chaletSign} roughness={0.62} />
        </mesh>
        {/* Stacked Firewood Cord under South Eave */}
        <mesh position={[0, 0.85, -3.95]} castShadow>
          <boxGeometry args={[3.4, 0.95, 0.58]} />
          <meshStandardMaterial color="#7d5836" roughness={0.92} />
        </mesh>
        {/* Hand-Carved Wooden Forest Bear Statue welcoming hikers at Chalet Entrance */}
        <group position={[-4.25, 0, -2.85]} rotation-y={-0.4}>
          <mesh position={[0, 0.22, 0]} castShadow>
            <cylinderGeometry args={[0.42, 0.48, 0.44, 10]} />
            <meshStandardMaterial color="#6e4d32" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.92, 0]} castShadow>
            <capsuleGeometry args={[0.28, 0.62, 5, 8]} />
            <meshStandardMaterial color="#593a22" roughness={0.86} />
          </mesh>
          <mesh position={[0, 1.48, 0.06]} castShadow>
            <sphereGeometry args={[0.23, 8, 8]} />
            <meshStandardMaterial color="#593a22" roughness={0.86} />
          </mesh>
        </group>
      </group>

      {/* 3C. AUTHENTIC RIDGE-POLE GLAMPING TENTS, COOKING TRIPOD & TEARDROP CAMPER */}
      <group position={[RESERVE_STRUCTURES.campsite.x, 0, RESERVE_STRUCTURES.campsite.z]}>
        {/* Two Canvas Ridge-Pole A-Frame Tents with Warm Interior Lantern Glow */}
        {[
          { x: -4.2, z: -3.1, yaw: 0.45, color: "#d98d3d" },
          { x: 4.1, z: -2.6, yaw: -0.52, color: "#488464" },
        ].map((t, idx) => (
          <group key={idx} position={[t.x, 0, t.z]} rotation-y={t.yaw}>
            {/* Wooden tent deck platform */}
            <mesh position={[0, 0.06, 0]} receiveShadow>
              <boxGeometry args={[4.2, 0.12, 3.6]} />
              <meshStandardMaterial color="#7d593b" roughness={0.88} />
            </mesh>
            {/* Ridge-pole pitched canvas tent body */}
            <mesh position={[0, 0.12, 0]} geometry={tentRoofGeo} castShadow receiveShadow>
              <meshStandardMaterial color={t.color} roughness={0.86} />
            </mesh>
            {/* Warm lantern-lit open front tent entrance */}
            <mesh position={[1.92, 0.95, 0]} rotation-y={Math.PI / 2}>
              <circleGeometry args={[0.85, 3]} />
              <meshStandardMaterial
                color="#3d2b1c"
                emissive="#ffb44f"
                emissiveIntensity={0.45 + lampEmissive * 1.25}
              />
            </mesh>
            {/* Wooden ridge pole projecting slightly at apex */}
            <mesh position={[0, 2.28, 0]} rotation-z={Math.PI / 2}>
              <cylinderGeometry args={[0.04, 0.04, 4.25, 6]} />
              <meshStandardMaterial color="#5c4028" roughness={0.88} />
            </mesh>
          </group>
        ))}

        {/* Cast-Iron Cooking Tripod & Dutch Oven Pot over the Campfire */}
        {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((ang, idx) => (
          <mesh
            key={idx}
            position={[Math.cos(ang) * 0.52, 0.88, Math.sin(ang) * 0.52]}
            rotation={[Math.sin(ang) * 0.34, 0, -Math.cos(ang) * 0.34]}
          >
            <cylinderGeometry args={[0.022, 0.028, 1.85, 6]} />
            <meshStandardMaterial color="#25282c" metalness={0.65} roughness={0.42} />
          </mesh>
        ))}
        <mesh position={[0, 0.92, 0]} castShadow>
          <cylinderGeometry args={[0.22, 0.19, 0.28, 10]} />
          <meshStandardMaterial color="#1f2226" metalness={0.6} roughness={0.48} />
        </mesh>

        {/* Wood-Splitting Stump & String-Light Garland Posts */}
        <mesh position={[3.2, 0.28, 2.4]} castShadow>
          <cylinderGeometry args={[0.32, 0.36, 0.56, 8]} />
          <meshStandardMaterial color="#8c6744" roughness={0.9} />
        </mesh>
        {[-3.4, 3.4].map((px) => (
          <mesh key={px} position={[px, 1.55, 2.8]} castShadow>
            <cylinderGeometry args={[0.055, 0.07, 3.1, 6]} />
            <meshStandardMaterial color="#583e28" roughness={0.9} />
          </mesh>
        ))}
        {[-2.4, -1.2, 0, 1.2, 2.4].map((bx) => (
          <mesh key={bx} position={[bx, 2.88 - (Math.abs(bx) < 0.5 ? 0.16 : 0.06), 2.8]}>
            <sphereGeometry args={[0.075, 6, 6]} />
            <meshStandardMaterial
              color="#ffecc0"
              emissive="#ffb145"
              emissiveIntensity={0.65 + lampEmissive * 1.65}
            />
          </mesh>
        ))}
      </group>

      {/* Vintage Silver-and-Cedar Teardrop Camper Trailer beside Campsite (266.5, -382) */}
      <group position={[RESERVE_STRUCTURES.camperTrailer.x, 0, RESERVE_STRUCTURES.camperTrailer.z]} rotation-y={0.25}>
        {/* Rounded aluminum & cedar teardrop cabin */}
        <mesh position={[0, 1.05, -0.15]} castShadow receiveShadow>
          <boxGeometry args={[2.15, 1.45, 3.4]} />
          <meshStandardMaterial color="#d5dce2" metalness={0.72} roughness={0.26} />
        </mesh>
        <mesh position={[0, 1.05, -1.75]} rotation-z={Math.PI / 2} castShadow>
          <cylinderGeometry args={[0.72, 0.72, 2.14, 14]} />
          <meshStandardMaterial color="#d5dce2" metalness={0.72} roughness={0.26} />
        </mesh>
        {/* Warm cedar lower side stripe & glowing round camper porthole */}
        <mesh position={[0, 0.68, -0.15]}>
          <boxGeometry args={[2.19, 0.42, 3.2]} />
          <meshStandardMaterial color="#9e6b3e" roughness={0.65} />
        </mesh>
        <mesh position={[1.1, 1.25, 0.15]} rotation-y={Math.PI / 2}>
          <circleGeometry args={[0.32, 14]} />
          <meshStandardMaterial
            color="#354e5c"
            emissive="#ffc67a"
            emissiveIntensity={0.35 + windowEmission * 0.95}
          />
        </mesh>
        {/* Camper wheels & front tow hitch */}
        {[-1.12, 1.12].map((wx) => (
          <mesh key={wx} position={[wx, 0.36, -0.35]} rotation-z={Math.PI / 2} castShadow>
            <cylinderGeometry args={[0.36, 0.36, 0.22, 12]} />
            <meshStandardMaterial color="#1b1d20" roughness={0.9} />
          </mesh>
        ))}
        <mesh position={[0, 0.38, 1.95]}>
          <boxGeometry args={[0.14, 0.1, 0.95]} />
          <meshStandardMaterial color="#353a40" metalness={0.6} roughness={0.4} />
        </mesh>
      </group>
    </group>
  );
}

/* ------ 4. Soaring Eagle, Mallard Duck Family, Jumping Trout & Fireflies */

export function AlpineWildlifeAndFireflies() {
  const eagleRef = useRef<THREE.Group>(null);
  const eagleWingL = useRef<THREE.Mesh>(null);
  const eagleWingR = useRef<THREE.Mesh>(null);
  const duckFamilyRef = useRef<THREE.Group>(null);
  const troutRef = useRef<THREE.Group>(null);
  const firefliesRef = useRef<THREE.Points>(null);

  const timeOfDay = useSettings((s) => s.preferences.timeOfDay);
  const fireflyOpacity = timeOfDay === "night" ? 0.92 : timeOfDay === "sunset" ? 0.58 : 0.0;

  const fireflyGeo = useMemo(() => {
    const r = rng(3319);
    const count = 64;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = 264 + r() * 78;
      pos[i * 3 + 1] = 0.5 + r() * 2.8;
      pos[i * 3 + 2] = -402 + r() * 108;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    return g;
  }, []);

  useEffect(() => () => fireflyGeo.dispose(), [fireflyGeo]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;

    // 1. Soaring Mountain Golden Eagle circling on thermals above Emerald Lake & Waterfall
    if (eagleRef.current) {
      const ang = t * 0.24;
      const rx = 28;
      const rz = 34;
      const ex = EMERALD_LAKE.x + 8 + Math.cos(ang) * rx;
      const ez = EMERALD_LAKE.z + Math.sin(ang) * rz;
      const dx = -Math.sin(ang) * rx;
      const dz = Math.cos(ang) * rz;
      eagleRef.current.position.set(ex, 26 + Math.sin(t * 0.55) * 2.2, ez);
      eagleRef.current.rotation.set(0, Math.atan2(dx, dz), -0.26);
      const flap = Math.sin(t * 2.8) * 0.16 * Math.max(0, Math.sin(t * 0.4)) + 0.08;
      if (eagleWingL.current) eagleWingL.current.rotation.z = flap;
      if (eagleWingR.current) eagleWingR.current.rotation.z = -flap;
    }

    // 2. Mallard Duck Family gliding calmly in a gentle oval in the north-west lake cove
    if (duckFamilyRef.current) {
      const a = t * 0.18;
      const dx = -Math.sin(a) * 5.5;
      const dz = Math.cos(a) * 8.0;
      duckFamilyRef.current.position.set(300 + Math.cos(a) * 5.5, 0.04, -324 + Math.sin(a) * 8.0);
      duckFamilyRef.current.rotation.y = Math.atan2(dx, dz);
    }

    // 3. Silver Rainbow Trout periodically leaping out of the lake in a smooth parabolic arc!
    if (troutRef.current) {
      const cycle = (t * 0.55) % 3.2;
      if (cycle < 1.0) {
        const u = cycle; // 0..1
        const arcY = Math.sin(u * Math.PI) * 0.92 - 0.12;
        troutRef.current.visible = true;
        troutRef.current.position.set(314 + (u - 0.5) * 1.8, arcY, -328);
        troutRef.current.rotation.z = -Math.cos(u * Math.PI) * 0.85;
      } else {
        troutRef.current.visible = false;
      }
    }

    // 4. Gentle breathing bob on evening Forest Fireflies
    if (firefliesRef.current && fireflyOpacity > 0) {
      firefliesRef.current.position.y = Math.sin(t * 1.3) * 0.18;
    }
  });

  return (
    <group>
      {/* Soaring Mountain Golden Eagle */}
      <group ref={eagleRef}>
        <mesh scale={[0.24, 0.2, 0.88]}>
          <sphereGeometry args={[1, 7, 6]} />
          <meshStandardMaterial color="#4a3423" roughness={0.82} />
        </mesh>
        {/* White tail-fan & golden head */}
        <mesh position={[0, 0.03, 0.72]}>
          <sphereGeometry args={[0.14, 6, 6]} />
          <meshStandardMaterial color="#c99e52" roughness={0.78} />
        </mesh>
        <mesh ref={eagleWingL} position={[0.68, 0.03, 0]}>
          <boxGeometry args={[1.35, 0.04, 0.38]} />
          <meshStandardMaterial color="#3d2a1c" roughness={0.84} />
        </mesh>
        <mesh ref={eagleWingR} position={[-0.68, 0.03, 0]}>
          <boxGeometry args={[1.35, 0.04, 0.38]} />
          <meshStandardMaterial color="#3d2a1c" roughness={0.84} />
        </mesh>
      </group>

      {/* Mallard Duck Family (Drake + Hen + 3 Ducklings trailing in formation!) */}
      <group ref={duckFamilyRef}>
        {/* Lead Mallard Drake with iridescent green head */}
        <group position={[0, 0, 0]}>
          <mesh scale={[0.2, 0.15, 0.34]}>
            <sphereGeometry args={[1, 8, 6]} />
            <meshStandardMaterial color="#8c7d6b" roughness={0.75} />
          </mesh>
          <mesh position={[0, 0.18, 0.22]}>
            <sphereGeometry args={[0.11, 8, 6]} />
            <meshStandardMaterial color="#1d6e4a" metalness={0.25} roughness={0.45} />
          </mesh>
        </group>
        {/* Speckled Hen + 3 Little Ducklings following behind */}
        {[
          [0.38, -0.58, 1.0, "#7d5d42"],
          [-0.12, -1.08, 0.58, "#c9a648"],
          [0.14, -1.42, 0.55, "#c9a648"],
          [-0.04, -1.76, 0.52, "#c9a648"],
        ].map(([dx, dz, sc, col], idx) => (
          <group key={idx} position={[Number(dx), 0, Number(dz)]} scale={Number(sc)}>
            <mesh scale={[0.19, 0.14, 0.32]}>
              <sphereGeometry args={[1, 7, 6]} />
              <meshStandardMaterial color={String(col)} roughness={0.8} />
            </mesh>
            <mesh position={[0, 0.16, 0.2]}>
              <sphereGeometry args={[0.1, 6, 6]} />
              <meshStandardMaterial color={String(col)} roughness={0.8} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Leaping Silver Rainbow Trout */}
      <group ref={troutRef}>
        <mesh rotation-z={Math.PI / 2} scale={[1, 1.9, 0.55]}>
          <capsuleGeometry args={[0.09, 0.22, 4, 8]} />
          <meshStandardMaterial color="#9fc4c9" metalness={0.68} roughness={0.22} />
        </mesh>
      </group>

      {/* Evening & Night Glowing Forest Fireflies */}
      {fireflyOpacity > 0 && (
        <points ref={firefliesRef} geometry={fireflyGeo}>
          <pointsMaterial
            color="#d8ff7a"
            size={0.24}
            sizeAttenuation
            transparent
            opacity={fireflyOpacity}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </points>
      )}
    </group>
  );
}
