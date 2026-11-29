import { useMemo, useLayoutEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  asphaltTexture,
  sidewalkTexture,
  facadeTexture,
  frondTexture,
  foliageTexture,
  billboardTexture,
  roadNormalTexture,
  roadRoughnessTexture,
  puddleTexture,
  shopSignTexture,
  awningTexture,
  rng,
} from "./textures";
import { CHECKPOINTS, useGame } from "./store";
import { CarModel } from "./CarModel";

const ROAD_LEN = 760;
const Z_START = 60;
const Z_END = Z_START - ROAD_LEN;
const CROSS = [-130, -260, -390, -520]; // cross-street centres
const CROSS_HALF = 8;

const dummy = new THREE.Object3D();

function inCross(z: number, margin = 0) {
  return CROSS.some((c) => Math.abs(z - c) < CROSS_HALF + margin);
}

/** Blocks between cross streets: [zFrom (higher), zTo (lower)] */
const BLOCKS: [number, number][] = (() => {
  const edges = [Z_START + 20, ...CROSS.flatMap((c) => [c + CROSS_HALF, c - CROSS_HALF]), Z_END - 20];
  const out: [number, number][] = [];
  for (let i = 0; i < edges.length; i += 2) out.push([edges[i], edges[i + 1]]);
  return out;
})();

/* ------------------------------------------------------------------ road */
function Road() {
  const asphalt = useMemo(() => {
    const t = asphaltTexture().clone();
    t.repeat.set(2, ROAD_LEN / 18);
    t.needsUpdate = true;
    return t;
  }, []);
  const asphaltN = useMemo(() => {
    const t = roadNormalTexture().clone();
    t.repeat.set(6, ROAD_LEN / 5.5);
    t.needsUpdate = true;
    return t;
  }, []);
  const roadRoughness = useMemo(() => {
    const t = roadRoughnessTexture().clone();
    t.repeat.set(2, ROAD_LEN / 18);
    t.needsUpdate = true;
    return t;
  }, []);
  const crossTex = useMemo(() => {
    const t = asphaltTexture().clone();
    t.repeat.set(120 / 18, (CROSS_HALF * 2) / 18);
    t.needsUpdate = true;
    return t;
  }, []);
  const crossRoughness = useMemo(() => {
    const t = roadRoughnessTexture().clone();
    t.repeat.set(120 / 18, (CROSS_HALF * 2) / 18);
    t.needsUpdate = true;
    return t;
  }, []);
  const walk = useMemo(() => sidewalkTexture(), []);
  const dashRef = useRef<THREE.InstancedMesh>(null);
  const zebraRef = useRef<THREE.InstancedMesh>(null);
  const dashCount = Math.ceil(ROAD_LEN / 6) * 2;
  const zebraCount = CROSS.length * 2 * 10;

  useLayoutEffect(() => {
    const m = dashRef.current;
    if (m) {
      let i = 0;
      for (let z = Z_START; z > Z_END; z -= 6) {
        for (const x of [-3.5, 3.5]) {
          dummy.position.set(x, 0.012, z);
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
        for (const side of [-1, 1]) {
          const z = c + side * (CROSS_HALF + 2.2);
          for (let k = 0; k < 10; k++) {
            dummy.position.set(-5.85 + k * 1.3, 0.013, z);
            dummy.rotation.set(-Math.PI / 2, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            zb.setMatrixAt(i++, dummy.matrix);
          }
        }
      }
      zb.instanceMatrix.needsUpdate = true;
    }
  }, []);

  const zc = Z_START - ROAD_LEN / 2;
  const roadMat = (
    <meshPhysicalMaterial
      map={asphalt}
      normalMap={asphaltN}
      normalScale={new THREE.Vector2(0.17, 0.17)}
      roughnessMap={roadRoughness}
      roughness={0.36}
      metalness={0.12}
      clearcoat={0.92}
      clearcoatRoughness={0.14}
      envMapIntensity={1.35}
    />
  );
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, zc]} receiveShadow>
        <planeGeometry args={[14, ROAD_LEN]} />
        {roadMat}
      </mesh>
      <WetPatches />
      <RoadHardware />
      {/* cross streets */}
      {CROSS.map((c) => (
        <mesh key={c} rotation-x={-Math.PI / 2} position={[0, 0.004, c]} receiveShadow>
          <planeGeometry args={[120, CROSS_HALF * 2]} />
          <meshPhysicalMaterial map={crossTex} roughnessMap={crossRoughness} roughness={0.4} metalness={0.1} clearcoat={0.82} clearcoatRoughness={0.2} envMapIntensity={1.15} />
        </mesh>
      ))}
      {/* centre double yellow (broken at crossings) */}
      {BLOCKS.map(([a, b], i) =>
        [-0.18, 0.18].map((x) => (
          <mesh key={`${i}${x}`} rotation-x={-Math.PI / 2} position={[x, 0.012, (a + b) / 2]}>
            <planeGeometry args={[0.12, a - b - 6]} />
            <meshStandardMaterial color="#d9a93a" roughness={0.7} />
          </mesh>
        ))
      )}
      {[-6.6, 6.6].map((x) => (
        <mesh key={x} rotation-x={-Math.PI / 2} position={[x, 0.012, zc]}>
          <planeGeometry args={[0.12, ROAD_LEN]} />
          <meshStandardMaterial color="#d8d8d2" roughness={0.7} />
        </mesh>
      ))}
      <instancedMesh ref={dashRef} args={[undefined, undefined, dashCount]}>
        <planeGeometry args={[0.14, 3]} />
        <meshStandardMaterial color="#e6e6e0" roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={zebraRef} args={[undefined, undefined, zebraCount]}>
        <planeGeometry args={[0.7, 3.2]} />
        <meshStandardMaterial color="#e9e9e2" roughness={0.65} />
      </instancedMesh>
      {/* sidewalk segments per block */}
      {BLOCKS.map(([a, b], i) =>
        [-9, 9].map((x) => {
          const t = walk.clone();
          t.repeat.set(2, (a - b) / 2);
          t.needsUpdate = true;
          return (
            <group key={`${i}${x}`}>
              <mesh position={[x, 0.075, (a + b) / 2]} receiveShadow castShadow>
                <boxGeometry args={[4, 0.15, a - b]} />
                <meshStandardMaterial map={t} roughness={0.9} />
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
        <planeGeometry args={[700, ROAD_LEN + 500]} />
        <meshStandardMaterial color="#5c564d" roughness={1} />
      </mesh>
    </group>
  );
}

const roadSteelMat = new THREE.MeshStandardMaterial({ color: "#505355", roughness: 0.48, metalness: 0.68 });
const drainDarkMat = new THREE.MeshStandardMaterial({ color: "#252a2c", roughness: 0.68, metalness: 0.52 });
function RoadHardware() {
  const lids = useRef<THREE.InstancedMesh>(null);
  const rings = useRef<THREE.InstancedMesh>(null);
  const lidBars = useRef<THREE.InstancedMesh>(null);
  const drains = useRef<THREE.InstancedMesh>(null);
  const drainBars = useRef<THREE.InstancedMesh>(null);
  const manholes = useMemo(() => {
    const r = rng(718);
    const out: { x: number; z: number }[] = [];
    for (let z = Z_START - 42; z > Z_END + 25; z -= 92) {
      if (!inCross(z, 11)) out.push({ x: (r() > 0.5 ? 1 : -1) * (2.1 + r() * 2.4), z });
    }
    return out;
  }, []);
  const grates = useMemo(() => {
    const out: { x: number; z: number }[] = [];
    let side = 1;
    for (let z = Z_START - 32; z > Z_END + 10; z -= 48) {
      if (inCross(z, 8)) continue;
      out.push({ x: side * 6.1, z });
      side *= -1;
    }
    return out;
  }, []);

  useLayoutEffect(() => {
    if (!lids.current || !rings.current || !lidBars.current || !drains.current || !drainBars.current) return;
    manholes.forEach((p, i) => {
      dummy.position.set(p.x, 0.022, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lids.current!.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x, 0.043, p.z);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      rings.current!.setMatrixAt(i, dummy.matrix);
      for (let k = 0; k < 5; k++) {
        dummy.position.set(p.x, 0.044, p.z - 0.16 + k * 0.08);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lidBars.current!.setMatrixAt(i * 5 + k, dummy.matrix);
      }
    });
    grates.forEach((p, i) => {
      dummy.position.set(p.x, 0.02, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      drains.current!.setMatrixAt(i, dummy.matrix);
      for (let k = 0; k < 8; k++) {
        dummy.position.set(p.x - 0.24 + k * 0.068, 0.042, p.z);
        dummy.updateMatrix();
        drainBars.current!.setMatrixAt(i * 8 + k, dummy.matrix);
      }
    });
    for (const instanced of [lids.current, rings.current, lidBars.current, drains.current, drainBars.current]) {
      instanced.instanceMatrix.needsUpdate = true;
    }
  }, [manholes, grates]);

  return (
    <>
      <instancedMesh ref={lids} args={[undefined, undefined, manholes.length]} material={drainDarkMat}>
        <cylinderGeometry args={[0.42, 0.42, 0.035, 28]} />
      </instancedMesh>
      <instancedMesh ref={rings} args={[undefined, undefined, manholes.length]} material={roadSteelMat}>
        <torusGeometry args={[0.37, 0.025, 6, 32]} />
      </instancedMesh>
      <instancedMesh ref={lidBars} args={[undefined, undefined, manholes.length * 5]} material={roadSteelMat}>
        <boxGeometry args={[0.22, 0.012, 0.012]} />
      </instancedMesh>
      <instancedMesh ref={drains} args={[undefined, undefined, grates.length]} material={drainDarkMat}>
        <boxGeometry args={[0.62, 0.025, 0.34]} />
      </instancedMesh>
      <instancedMesh ref={drainBars} args={[undefined, undefined, grates.length * 8]} material={roadSteelMat}>
        <boxGeometry args={[0.025, 0.032, 0.26]} />
      </instancedMesh>
    </>
  );
}

function WetPatches() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const map = useMemo(() => puddleTexture(), []);
  const patches = useMemo(() => {
    const r = rng(610);
    const out: { x: number; z: number; w: number; l: number; tint: string }[] = [];
    for (let z = Z_START - 8; z > Z_END + 8; z -= 14 + r() * 10) {
      if (inCross(z, 5) || r() < 0.22) continue;
      const side = r() < 0.5 ? -1 : 1;
      out.push({
        x: side * (0.7 + r() * 5.3),
        z: z - r() * 8,
        w: 0.32 + r() * 0.5,
        l: 1.6 + r() * 2.6,
        tint: r() > 0.52 ? "#b7c9d8" : "#e0c3a0",
      });
    }
    return out;
  }, []);

  useLayoutEffect(() => {
    const instanced = mesh.current;
    if (!instanced) return;
    const color = new THREE.Color();
    patches.forEach((p, i) => {
      dummy.position.set(p.x, 0.018, p.z);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(p.w, p.l, 1);
      dummy.updateMatrix();
      instanced.setMatrixAt(i, dummy.matrix);
      instanced.setColorAt(i, color.set(p.tint));
    });
    instanced.instanceMatrix.needsUpdate = true;
    if (instanced.instanceColor) instanced.instanceColor.needsUpdate = true;
    instanced.computeBoundingSphere();
  }, [patches]);

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, patches.length]} renderOrder={2}>
      <planeGeometry args={[1, 1]} />
      <meshPhysicalMaterial
        map={map}
        transparent
        opacity={0.58}
        roughness={0.08}
        metalness={0.48}
        clearcoat={1}
        clearcoatRoughness={0.04}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </instancedMesh>
  );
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
  const data = useMemo(() => {
    const r = rng(99);
    const list: B[] = [];
    for (const side of [-1, 1]) {
      for (const [a, b] of BLOCKS) {
        let z = a - 1;
        while (z > b + 6) {
          const w = Math.min(9 + r() * 14, z - b - 1);
          if (w < 6) break;
          const d = 12 + r() * 8;
          const tall = r() < 0.14;
          const floors = tall ? 7 + Math.floor(r() * 6) : 2 + Math.floor(r() * 4);
          list.push({ x: side * (11.3 + d / 2), z: z - w / 2, w, d, h: floors * 3.2, v: Math.floor(r() * 6), tank: r() < 0.3 });
          // second row, taller
          if (r() < 0.7) {
            const w2 = 14 + r() * 18,
              d2 = 14 + r() * 12;
            list.push({ x: side * (11.3 + d + 5 + d2 / 2), z: z - w / 2 + (r() - 0.5) * 6, w: w2, d: d2, h: (4 + Math.floor(r() * 12)) * 3.2, v: Math.floor(r() * 6), tank: r() < 0.3 });
          }
          z -= w + 0.6 + r() * 3;
        }
      }
    }
    for (let i = 0; i < 36; i++) {
      const side = i % 2 ? -1 : 1;
      list.push({ x: side * (70 + r() * 90), z: Z_START - 60 - r() * (ROAD_LEN - 40), w: 22 + r() * 30, d: 22 + r() * 30, h: (10 + Math.floor(r() * 30)) * 3.2, v: Math.floor(r() * 6), tank: false });
    }
    return list;
  }, []);

  const groups = useMemo(() => {
    const byV: Record<number, B[]> = {};
    data.forEach((b) => (byV[b.v] ||= []).push(b));
    return byV;
  }, [data]);

  return (
    <>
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
const storefrontTrimMat = new THREE.MeshStandardMaterial({ color: "#343437", roughness: 0.42, metalness: 0.55 });
const storefrontGlowMat = new THREE.MeshStandardMaterial({ color: "#ffdbab", emissive: "#ffb96d", emissiveIntensity: 1.6, roughness: 0.35, toneMapped: false });
const SIGN_STYLES = [
  ["SUNSET MOTEL", "#d69a4d"],
  ["24H MARKET", "#d5c579"],
  ["MARINA CAFE", "#74a895"],
  ["AUTO BODY", "#d96c54"],
  ["LIQUOR", "#a58ac1"],
  ["PALM INN", "#d89064"],
  ["TACOS", "#d8a64c"],
  ["LAUNDROMAT", "#7ca8bf"],
  ["PHARMACY", "#76a77d"],
  ["VISTA PARKING", "#c2a56d"],
];

function BuildingGroup({ variant, list }: { variant: number; list: B[] }) {
  const f = useMemo(() => facadeTexture(variant), [variant]);
  const mats = useMemo(
    () =>
      list.map((b) => {
        const rx = Math.max(1, Math.round(b.w / f.tileW));
        const rz = Math.max(1, Math.round(b.d / f.tileW));
        const ry = b.h / f.tileH;
        const make = (rep: number) => {
          const clone = (t: THREE.Texture) => {
            const c = t.clone();
            c.repeat.set(rep, ry);
            c.needsUpdate = true;
            return c;
          };
          return new THREE.MeshStandardMaterial({
            map: clone(f.map),
            emissiveMap: clone(f.emissive),
            normalMap: clone(f.normal),
            roughnessMap: clone(f.roughness),
            normalScale: new THREE.Vector2(0.9, 0.9),
            emissive: new THREE.Color("#ffb67a"),
            emissiveIntensity: 1.2,
            roughness: 1,
            metalness: 0.05,
          });
        };
        const sideZ = make(rz); // faces normal ±x (box faces 0,1) have width = depth (z)
        const sideX = make(rx);
        return [sideZ, sideZ, roofMat, roofMat, sideX, sideX];
      }),
    [f, list]
  );
  const signMaterials = useMemo(
    () =>
      SIGN_STYLES.map(([name, accent]) => {
        const map = shopSignTexture(name, accent);
        return new THREE.MeshStandardMaterial({
          map,
          emissiveMap: map,
          emissive: new THREE.Color("#ffd2a0"),
          emissiveIntensity: 0.24,
          roughness: 0.48,
          metalness: 0.22,
        });
      }),
    []
  );
  const awningMat = useMemo(() => new THREE.MeshStandardMaterial({ map: awningTexture(variant), roughness: 0.82 }), [variant]);
  return (
    <>
      {list.map((b, i) => {
        const side = Math.sign(b.x);
        const frontX = -side * b.d * 0.5;
        const faceAngle = -side * Math.PI / 2;
        const signWidth = Math.min(Math.max(b.w - 1.4, 4.2), 15);
        const signHeight = 0.9;
        const signIndex = (i + variant * 3) % signMaterials.length;
        return (
        <group key={i} position={[b.x, 0, b.z]}>
          <mesh position={[0, b.h / 2, 0]} material={mats[i]} castShadow receiveShadow>
            <boxGeometry args={[b.d, b.h, b.w]} />
          </mesh>
          <mesh position={[0, b.h + 0.35, 0]} material={parapetMat} castShadow>
            <boxGeometry args={[b.d + 0.5, 0.7, b.w + 0.5]} />
          </mesh>
          <mesh position={[b.d * 0.2, b.h + 1.3, -b.w * 0.2]} material={acMat} castShadow>
            <boxGeometry args={[2.2, 1.4, 2.2]} />
          </mesh>
          {/* Recessed shopfronts, striped canvas canopies and glowing hand-painted signs */}
          <mesh position={[frontX - side * 0.035, 3.72, 0]} rotation-y={faceAngle}>
            <planeGeometry args={[signWidth, signHeight]} />
            <primitive object={signMaterials[signIndex]} attach="material" />
          </mesh>
          <mesh position={[frontX - side * 0.34, 2.94, 0]} material={awningMat} castShadow receiveShadow>
            <boxGeometry args={[0.72, 0.16, signWidth]} />
          </mesh>
          <mesh position={[frontX - side * 0.59, 2.79, 0]} material={storefrontGlowMat}>
            <boxGeometry args={[0.035, 0.035, signWidth * 0.88]} />
          </mesh>
          {[-1, 1].map((edge) => (
            <mesh key={`pier-${edge}`} position={[frontX - side * 0.045, 1.58, edge * signWidth * 0.5]} material={storefrontTrimMat} castShadow>
              <boxGeometry args={[0.15, 3.12, 0.16]} />
            </mesh>
          ))}
          {b.tank && (
            <group position={[-b.d * 0.2, b.h, b.w * 0.2]}>
              <mesh position={[0, 2.8, 0]} material={tankMat} castShadow>
                <cylinderGeometry args={[1.5, 1.5, 3.2, 12]} />
              </mesh>
              <mesh position={[0, 4.8, 0]} material={tankMat}>
                <coneGeometry args={[1.6, 0.9, 12]} />
              </mesh>
              {[-1, 1].flatMap((sx) =>
                [-1, 1].map((sz) => (
                  <mesh key={`${sx}${sz}`} position={[sx * 1.0, 0.6, sz * 1.0]} material={acMat}>
                    <boxGeometry args={[0.15, 1.2, 0.15]} />
                  </mesh>
                ))
              )}
            </group>
          )}
        </group>
        );
      })}
    </>
  );
}

/* ----------------------------------------------------------------- palms */
function Palms() {
  const frond = useMemo(() => frondTexture(), []);
  const trunks = useRef<THREE.InstancedMesh>(null);
  const fronds = useRef<THREE.InstancedMesh>(null);
  const items = useMemo(() => {
    const r = rng(31);
    const arr: { x: number; z: number; h: number; lean: number; rot: number }[] = [];
    for (const side of [-1, 1]) {
      for (let z = Z_START - 6 + (side > 0 ? 0 : 13); z > Z_END; z -= 26) {
        if (inCross(z, 4)) continue;
        arr.push({ x: side * 8.0 + (r() - 0.5) * 0.6, z, h: 8 + r() * 5, lean: (r() - 0.5) * 0.14, rot: r() * Math.PI * 2 });
      }
    }
    return arr;
  }, []);
  const FR = 13;

  useLayoutEffect(() => {
    const t = trunks.current,
      f = fronds.current;
    if (!t || !f) return;
    const m2 = new THREE.Matrix4();
    items.forEach((p, i) => {
      dummy.position.set(p.x, p.h / 2, p.z);
      dummy.rotation.set(0, 0, p.lean);
      dummy.scale.set(1, p.h / 8, 1);
      dummy.updateMatrix();
      t.setMatrixAt(i, dummy.matrix);
      const topX = p.x - Math.sin(p.lean) * p.h;
      for (let k = 0; k < FR; k++) {
        const a = p.rot + (k / FR) * Math.PI * 2 + ((k % 2) * 0.2);
        const droop = 0.25 + ((k * 7) % 4) * 0.17;
        dummy.position.set(topX, p.h + 0.3, p.z);
        dummy.rotation.set(0, a, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        m2.makeRotationZ(-droop).multiply(new THREE.Matrix4().makeTranslation(2.3, 0, 0));
        dummy.matrix.multiply(m2);
        f.setMatrixAt(i * FR + k, dummy.matrix);
      }
    });
    t.instanceMatrix.needsUpdate = true;
    f.instanceMatrix.needsUpdate = true;
  }, [items]);

  return (
    <>
      <instancedMesh ref={trunks} args={[undefined, undefined, items.length]} castShadow receiveShadow>
        <cylinderGeometry args={[0.17, 0.32, 8, 9]} />
        <meshStandardMaterial color="#8a7458" roughness={1} />
      </instancedMesh>
      <instancedMesh ref={fronds} args={[undefined, undefined, items.length * FR]} castShadow>
        <planeGeometry args={[4.6, 2.3]} />
        <meshStandardMaterial map={frond} transparent alphaTest={0.4} side={THREE.DoubleSide} roughness={0.85} />
      </instancedMesh>
      {items.map((p, i) => (
        <mesh key={i} position={[p.x - Math.sin(p.lean) * p.h, p.h + 0.15, p.z]}>
          <sphereGeometry args={[0.5, 8, 8]} />
          <meshStandardMaterial color="#5a4a2a" roughness={1} />
        </mesh>
      ))}
    </>
  );
}

/* ----------------------------------------------------------------- trees */
function Trees() {
  const foliage = useMemo(() => foliageTexture(), []);
  const items = useMemo(() => {
    const r = rng(77);
    const arr: { x: number; z: number; s: number; seed: number }[] = [];
    for (let z = Z_START - 20; z > Z_END; z -= 44) {
      if (inCross(z, 8)) continue;
      const side = r() > 0.5 ? 1 : -1;
      arr.push({ x: side * 9.6, z, s: 0.9 + r() * 0.5, seed: r() * 100 });
    }
    return arr;
  }, []);
  const CARD_COUNT = 8;
  const CLUSTER_COUNT = 11;
  const cards = useRef<THREE.InstancedMesh>(null);
  const leaves = useRef<THREE.InstancedMesh>(null);
  const trunks = useRef<THREE.InstancedMesh>(null);
  const branches = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!cards.current || !leaves.current || !trunks.current || !branches.current) return;
    const r = rng(5);
    const leafColor = new THREE.Color();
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

      // Layered low-poly leaf masses add volume and self-shadowing; alpha cards keep the silhouette leafy.
      for (let k = 0; k < CLUSTER_COUNT; k++) {
        const a = r() * Math.PI * 2;
        const radius = r() * 2.4 * t.s;
        const cx = t.x - Math.sign(t.x) * 1.1 * t.s + Math.cos(a) * radius;
        const cy = (6.8 + r() * 3.1) * t.s;
        const cz = t.z + Math.sin(a) * radius;
        dummy.position.set(cx, cy, cz);
        dummy.rotation.set(r() * 0.7, r() * Math.PI, r() * 0.45);
        dummy.scale.set((1.8 + r() * 1.5) * t.s, (1.25 + r() * 1.0) * t.s, (1.7 + r() * 1.5) * t.s);
        dummy.updateMatrix();
        const index = i * CLUSTER_COUNT + k;
        leaves.current!.setMatrixAt(index, dummy.matrix);
        leafColor.setHSL(0.245 + r() * 0.07, 0.32 + r() * 0.23, 0.28 + r() * 0.17);
        leaves.current!.setColorAt(index, leafColor);
      }

      for (let k = 0; k < CARD_COUNT; k++) {
        const a = r() * Math.PI * 2;
        const rad = r() * 2.9 * t.s;
        const cx = t.x - Math.sign(t.x) * 1.4 * t.s + Math.cos(a) * rad;
        const cy = (7.9 + (r() - 0.5) * 2.8) * t.s;
        const cz = t.z + Math.sin(a) * rad;
        dummy.position.set(cx, cy, cz);
        dummy.rotation.set((r() - 0.5) * 1.2, r() * Math.PI, (r() - 0.5) * 1.2);
        const sc = (3.0 + r() * 2.5) * t.s;
        dummy.scale.set(sc, sc * 0.82, sc);
        dummy.updateMatrix();
        cards.current!.setMatrixAt(i * CARD_COUNT + k, dummy.matrix);
      }
    });
    cards.current.instanceMatrix.needsUpdate = true;
    leaves.current.instanceMatrix.needsUpdate = true;
    if (leaves.current.instanceColor) leaves.current.instanceColor.needsUpdate = true;
    leaves.current.computeBoundingSphere();
    trunks.current.instanceMatrix.needsUpdate = true;
    branches.current.instanceMatrix.needsUpdate = true;
  }, [items]);
  return (
    <>
      <instancedMesh ref={trunks} args={[undefined, undefined, items.length]} castShadow receiveShadow>
        <cylinderGeometry args={[0.28, 0.45, 5.2, 8]} />
        <meshStandardMaterial color="#4a3a2c" roughness={1} />
      </instancedMesh>
      <instancedMesh ref={branches} args={[undefined, undefined, items.length * 3]} castShadow>
        <cylinderGeometry args={[0.1, 0.22, 3, 6]} />
        <meshStandardMaterial color="#4a3a2c" roughness={1} />
      </instancedMesh>
      <instancedMesh ref={leaves} args={[undefined, undefined, items.length * CLUSTER_COUNT]} castShadow receiveShadow>
        <icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial color="#ffffff" roughness={0.96} />
      </instancedMesh>
      <instancedMesh ref={cards} args={[undefined, undefined, items.length * CARD_COUNT]} castShadow>
        <planeGeometry args={[1, 1]} />
        <meshStandardMaterial map={foliage} transparent alphaTest={0.5} side={THREE.DoubleSide} roughness={0.9} color="#cfd8c0" />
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
  const items = useMemo(() => {
    const arr: { x: number; z: number; side: number }[] = [];
    let i = 0;
    for (let z = Z_START - 1; z > Z_END; z -= 34, i++) {
      if (inCross(z, 3)) continue;
      const side = i % 2 === 0 ? 1 : -1;
      arr.push({ x: side * 7.4, z, side });
    }
    return arr;
  }, []);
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
        <meshStandardMaterial color="#fff2d0" emissive="#ffd890" emissiveIntensity={3} toneMapped={false} />
      </instancedMesh>
    </>
  );
}

/* --------------------------------------------------------- street props */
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
  const lights = CROSS.flatMap((c) => [
    { x: 7.6, z: c + CROSS_HALF + 1, side: 1 },
    { x: -7.6, z: c - CROSS_HALF - 1, side: -1 },
  ]);

  // parked cars on cross streets
  const parked = useMemo(() => {
    const r = rng(8);
    const cols = ["#1a1a1a", "#c9c9c9", "#7a1f1f", "#1f2f4f", "#5a5f66", "#a8742c"];
    return CROSS.flatMap((c) =>
      [-1, 1].flatMap((side) =>
        [0, 1].map((k) => ({ x: side * (13 + k * 6.5), z: c + CROSS_HALF - 2.4 - r() * 0.3, rot: Math.PI / 2 + (r() - 0.5) * 0.06, color: cols[Math.floor(r() * cols.length)] }))
      )
    );
  }, []);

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
      {lights.map((l, i) => (
        <group key={i} position={[l.x, 0, l.z]}>
          <mesh position={[0, 3, 0]} material={poleMat} castShadow>
            <cylinderGeometry args={[0.1, 0.14, 6, 8]} />
          </mesh>
          <mesh position={[-l.side * 3.2, 5.9, 0]} material={poleMat} castShadow>
            <boxGeometry args={[6.4, 0.14, 0.14]} />
          </mesh>
          <group position={[-l.side * 5.4, 5.2, 0]}>
            <mesh material={poleMat} castShadow>
              <boxGeometry args={[0.4, 1.2, 0.3]} />
            </mesh>
            {["#ff2a1a", "#ffb400", "#22e05a"].map((col, k) => (
              <mesh key={col} position={[0, 0.38 - k * 0.38, l.side > 0 ? 0.17 : -0.17]}>
                <sphereGeometry args={[0.12, 10, 10]} />
                <meshStandardMaterial color={col} emissive={col} emissiveIntensity={k === 2 ? 3 : 0.15} toneMapped={false} />
              </mesh>
            ))}
          </group>
        </group>
      ))}
      {parked.map((p, i) => (
        <group key={i} position={[p.x, 0, p.z]} rotation-y={p.rot}>
          <CarModel color={p.color} castShadow />
        </group>
      ))}
    </>
  );
}

/* ------------------------------------------------------------ billboards */
function Billboards() {
  const t1 = useMemo(() => billboardTexture(["FOR LEASE", "CALL 555-0109"]), []);
  const t2 = useMemo(() => billboardTexture(["VINEWOOD", "DINER · OPEN 24H"], "#1b2a44", "#ffd166"), []);
  const t3 = useMemo(() => billboardTexture(["PORT GARAGE", "→ 600 m"], "#2d7a3a", "#ffffff"), []);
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

/* ----------------------------------------------------------- checkpoints */
function Checkpoints() {
  const checkpoint = useGame((s) => s.checkpoint);
  const ring = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (ring.current) {
      const m = ring.current.material as THREE.MeshStandardMaterial;
      m.emissiveIntensity = 1.6 + Math.sin(clock.elapsedTime * 5) * 0.6;
      ring.current.position.y = 3.6 + Math.sin(clock.elapsedTime * 2) * 0.2;
    }
  });
  const isFinal = checkpoint === CHECKPOINTS.length - 1;
  const garageSign = useMemo(() => billboardTexture(["PORT GARAGE"], "#1a1a1a", "#ffffff"), []);
  return (
    <>
      {CHECKPOINTS.map((z, i) => {
        if (i < checkpoint) return null;
        const active = i === checkpoint;
        const color = i === CHECKPOINTS.length - 1 ? "#4cff7a" : "#ffcc33";
        return (
          <group key={i} position={[0, 0, z]}>
            {[-7, 7].map((x) => (
              <mesh key={x} position={[x, 2.5, 0]}>
                <cylinderGeometry args={[0.1, 0.1, 5, 8]} />
                <meshStandardMaterial color={color} emissive={color} emissiveIntensity={active ? 2 : 0.4} toneMapped={false} />
              </mesh>
            ))}
            <mesh position={[0, 2.5, 0]}>
              <planeGeometry args={[14, 5]} />
              <meshBasicMaterial color={color} transparent opacity={active ? 0.16 : 0.05} side={THREE.DoubleSide} depthWrite={false} />
            </mesh>
            {active && (
              <mesh ref={ring} position={[0, 3.6, 0]} rotation-x={Math.PI / 2}>
                <torusGeometry args={[1.1, 0.12, 10, 32]} />
                <meshStandardMaterial color={color} emissive={color} emissiveIntensity={2} toneMapped={false} />
              </mesh>
            )}
          </group>
        );
      })}
      {/* port garage */}
      <group position={[0, 0, CHECKPOINTS[CHECKPOINTS.length - 1] - 40]}>
        <mesh position={[0, 7, 0]} castShadow receiveShadow>
          <boxGeometry args={[60, 14, 30]} />
          <meshStandardMaterial color="#6d7580" roughness={0.8} metalness={0.2} />
        </mesh>
        <mesh position={[0, 3.5, 15.1]}>
          <planeGeometry args={[12, 7]} />
          <meshStandardMaterial color="#050607" emissive={isFinal ? "#4cff7a" : "#000"} emissiveIntensity={0.25} />
        </mesh>
        <mesh position={[0, 9, 15.2]}>
          <planeGeometry args={[18, 3]} />
          <meshStandardMaterial map={garageSign} emissive="#ffffff" emissiveMap={garageSign} emissiveIntensity={0.6} />
        </mesh>
        {[-40, 40].map((x) => (
          <group key={x} position={[x, 0, -30]}>
            <mesh position={[0, 20, 0]} castShadow>
              <boxGeometry args={[2, 40, 2]} />
              <meshStandardMaterial color="#c0392b" roughness={0.7} />
            </mesh>
            <mesh position={[x > 0 ? -12 : 12, 39, 0]} castShadow>
              <boxGeometry args={[30, 1.5, 1.5]} />
              <meshStandardMaterial color="#c0392b" roughness={0.7} />
            </mesh>
          </group>
        ))}
      </group>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.5, Z_END - 260]}>
        <planeGeometry args={[900, 500]} />
        <meshPhysicalMaterial color="#1f4a66" roughness={0.1} metalness={0.6} envMapIntensity={2} />
      </mesh>
      {/* distant hills */}
      {[
        [-260, -1150, 420, 90],
        [120, -1250, 520, 120],
        [420, -1100, 380, 80],
        [-520, -1000, 300, 70],
      ].map(([x, z, rad, h], i) => (
        <mesh key={i} position={[x, -5, z]} scale={[rad, h * 0.5, rad * 0.52]}>
          <sphereGeometry args={[1, 28, 16]} />
          <meshStandardMaterial color={i % 2 ? "#777183" : "#716c7b"} roughness={1} />
        </mesh>
      ))}
    </>
  );
}

/* ----------------------------------------------------------- power lines */
const utilityWood = new THREE.MeshStandardMaterial({ color: "#66523d", roughness: 0.94 });
const utilityMetal = new THREE.MeshStandardMaterial({ color: "#3c3b39", roughness: 0.62, metalness: 0.65 });
function PowerLines() {
  const poles = useRef<THREE.InstancedMesh>(null);
  const crossarms = useRef<THREE.InstancedMesh>(null);
  const items = useMemo(() => {
    const arr: { x: number; z: number; side: number }[] = [];
    for (let z = Z_START - 6; z > Z_END; z -= 68) {
      if (inCross(z, 4)) continue;
      for (const side of [-1, 1]) arr.push({ x: side * 10.45, z, side });
    }
    return arr;
  }, []);
  const geo = useMemo(() => {
    const pts: number[] = [];
    const seg = 12;
    // Three long utility runs on each side, with sag between actual pole spans.
    for (const side of [-1, 1]) {
      for (let z = Z_START - 6; z > Z_END; z -= 68) {
        for (let line = 0; line < 3; line++) {
          const x = side * (10.35 - line * 0.38);
          const y = 9.55 + line * 0.22;
          for (let s = 0; s < seg; s++) {
            const t0 = s / seg;
            const t1 = (s + 1) / seg;
            const za = z - t0 * 68;
            const zb = z - t1 * 68;
            const sagA = Math.sin(t0 * Math.PI) * 0.72;
            const sagB = Math.sin(t1 * Math.PI) * 0.72;
            pts.push(x, y - sagA, za, x, y - sagB, zb);
          }
        }
      }
    }
    // Service wires crossing above the signalized intersections.
    for (const c of CROSS) {
      for (let line = -1; line <= 1; line++) {
        const y = 9.9 + Math.abs(line) * 0.24;
        for (let s = 0; s < 16; s++) {
          const t0 = s / 16;
          const t1 = (s + 1) / 16;
          const xa = -10.5 + t0 * 21;
          const xb = -10.5 + t1 * 21;
          const sagA = Math.sin(t0 * Math.PI) * 0.58;
          const sagB = Math.sin(t1 * Math.PI) * 0.58;
          pts.push(xa, y - sagA, c + line * 0.12, xb, y - sagB, c + line * 0.12);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);

  useLayoutEffect(() => {
    if (!poles.current || !crossarms.current) return;
    items.forEach((p, i) => {
      dummy.position.set(p.x, 5.25, p.z);
      dummy.rotation.set(0, 0, p.side * -0.012);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.current!.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x - p.side * 0.2, 9.5, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      crossarms.current!.setMatrixAt(i, dummy.matrix);
    });
    poles.current.instanceMatrix.needsUpdate = true;
    crossarms.current.instanceMatrix.needsUpdate = true;
  }, [items]);

  return (
    <>
      <instancedMesh ref={poles} args={[undefined, undefined, items.length]} material={utilityWood} castShadow>
        <cylinderGeometry args={[0.095, 0.19, 10.5, 8]} />
      </instancedMesh>
      <instancedMesh ref={crossarms} args={[undefined, undefined, items.length]} material={utilityWood} castShadow>
        <boxGeometry args={[2.6, 0.16, 0.18]} />
      </instancedMesh>
      <lineSegments geometry={geo}>
        <lineBasicMaterial color="#272321" transparent opacity={0.82} />
      </lineSegments>
      {items.map((p, i) => (
        <group key={`insulator-${i}`} position={[p.x - p.side * 0.18, 9.72, p.z]}>
          {[-0.78, 0, 0.78].map((offset) => (
            <mesh key={offset} position={[offset, 0.16, 0]} material={utilityMetal}>
              <cylinderGeometry args={[0.045, 0.055, 0.3, 8]} />
            </mesh>
          ))}
        </group>
      ))}
    </>
  );
}

export function City() {
  return (
    <group>
      <Road />
      <Buildings />
      <Palms />
      <Trees />
      <Lamps />
      <StreetProps />
      <Billboards />
      <PowerLines />
      <Checkpoints />
    </group>
  );
}
