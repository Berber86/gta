import { useMemo, useLayoutEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { MeshReflectorMaterial } from "@react-three/drei";
import * as THREE from "three";
import {
  asphaltMaps,
  sidewalkTexture,
  facadeTexture,
  frondTexture,
  foliageTexture,
  billboardTexture,
  paintTexture,
  manholeTexture,
  woodTexture,
  dirtTexture,
  waterNormalTexture,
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
function Road({ reflective }: { reflective: boolean }) {
  // debug subsets: ?ro=asphalt,cross,markings,walks,ground,manholes
  const ro = new URLSearchParams(window.location.search).get("ro");
  const ron = (name: string) => !ro || ro.split(",").includes(name);
  const mk = new URLSearchParams(window.location.search).get("mk");
  const mkon = (name: string) => !mk || mk.split(",").includes(name);
  const asphalt = useMemo(() => {
    const t = asphaltMaps().map.clone();
    t.repeat.set(2, ROAD_LEN / 7);
    t.needsUpdate = true;
    return t;
  }, []);
  const asphaltN = useMemo(() => {
    const t = asphaltMaps().normal.clone();
    t.repeat.set(2, ROAD_LEN / 7);
    t.needsUpdate = true;
    return t;
  }, []);
  const asphaltR = useMemo(() => {
    const t = asphaltMaps().roughness.clone();
    t.repeat.set(2, ROAD_LEN / 7);
    t.needsUpdate = true;
    return t;
  }, []);
  const crossTex = useMemo(() => {
    const t = asphaltMaps().map.clone();
    t.repeat.set(120 / 7, 2.3);
    t.needsUpdate = true;
    return t;
  }, []);
  const crossR = useMemo(() => {
    const t = asphaltMaps().roughness.clone();
    t.repeat.set(120 / 7, 2.3);
    t.needsUpdate = true;
    return t;
  }, []);
  const walk = useMemo(() => sidewalkTexture(), []);
  const dirt = useMemo(() => {
    const t = dirtTexture().clone();
    t.repeat.set(90, 90);
    t.needsUpdate = true;
    return t;
  }, []);
  const dashPaint = useMemo(() => paintTexture("#e8e8e0", 1), []);
  const zebraPaint = useMemo(() => paintTexture("#e6e6de", 2), []);
  const yellowPaint = useMemo(() => paintTexture("#d9a93a", 3), []);
  const edgePaint = useMemo(() => paintTexture("#d8d8d2", 4), []);
  const manhole = useMemo(() => manholeTexture(), []);

  const dashRef = useRef<THREE.InstancedMesh>(null);
  const zebraRef = useRef<THREE.InstancedMesh>(null);
  const manholeRef = useRef<THREE.InstancedMesh>(null);
  const dashCount = Math.floor(ROAD_LEN / 6) * 2;
  const zebraCount = CROSS.length * 2 * 10;
  const manholePos = useMemo(() => {
    const arr: [number, number][] = [];
    let i = 0;
    for (let z = Z_START - 42; z > Z_END; z -= 93, i++) {
      if (inCross(z, 6)) continue;
      arr.push([i % 2 ? -2.4 : 2.4, z]);
    }
    return arr;
  }, []);

  useLayoutEffect(() => {
    const m = dashRef.current;
    if (m) {
      let i = 0;
      for (let z = Z_START; z > Z_END; z -= 6) {
        for (const x of [-3.5, 3.5]) {
          dummy.position.set(x, 0.022, z);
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
            dummy.position.set(-5.85 + k * 1.3, 0.022, z);
            dummy.rotation.set(-Math.PI / 2, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            zb.setMatrixAt(i++, dummy.matrix);
          }
        }
      }
      zb.instanceMatrix.needsUpdate = true;
    }
    const mh = manholeRef.current;
    if (mh) {
      manholePos.forEach(([x, z], i) => {
        dummy.position.set(x, 0.024, z);
        dummy.rotation.set(-Math.PI / 2, 0, i % 2 ? 0.5 : 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        mh.setMatrixAt(i, dummy.matrix);
      });
      mh.instanceMatrix.needsUpdate = true;
    }
  }, [manholePos]);

  const zc = Z_START - ROAD_LEN / 2;
  return (
    <group>
      {ron("asphalt") && (<>
      {/* main road — wet asphalt with planar reflections when quality allows */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.01, zc]} receiveShadow>
        <planeGeometry args={[14.2, ROAD_LEN]} />
        {reflective ? (
          <MeshReflectorMaterial
            map={asphalt}
            normalMap={asphaltN}
            normalScale={new THREE.Vector2(0.55, 0.55)}
            roughnessMap={asphaltR}
            roughness={0.88}
            metalness={0.25}
            envMapIntensity={0.9}
            mirror={0.42}
            resolution={256}
            blur={[240, 70]}
            mixBlur={9}
            mixStrength={1.5}
            depthScale={0.65}
            minDepthThreshold={0.3}
            maxDepthThreshold={1.2}
            depthToBlurRatioBias={0.25}
          />
        ) : (
          <meshStandardMaterial map={asphalt} normalMap={asphaltN} roughnessMap={asphaltR} normalScale={new THREE.Vector2(0.45, 0.45)} roughness={0.8} metalness={0.12} envMapIntensity={1} />
        )}
      </mesh>
      </>)}
      {ron("cross") && (<>
      {/* cross streets */}
      {CROSS.map((c) => (
        <mesh key={c} rotation-x={-Math.PI / 2} position={[0, 0.004, c]} receiveShadow>
          <planeGeometry args={[120, CROSS_HALF * 2]} />
          <meshStandardMaterial map={crossTex} roughnessMap={crossR} roughness={0.82} metalness={0.12} envMapIntensity={1} />
        </mesh>
      ))}
      </>)}
      {ron("markings") && mkon("yellow") && (<>
      {/* centre double yellow (broken at crossings) */}
      {BLOCKS.map(([a, b], i) =>
        [-0.18, 0.18].map((x) => (
          <mesh key={`${i}${x}`} rotation-x={-Math.PI / 2} position={[x, 0.02, (a + b) / 2]}>
            <planeGeometry args={[0.14, a - b - 6]} />
            <meshStandardMaterial map={yellowPaint} transparent alphaTest={0.32} roughness={0.62} polygonOffset polygonOffsetFactor={-2} />
          </mesh>
        ))
      )}
      </>)}
      {ron("markings") && mkon("edge") && (<>
      {/* worn edge lines */}
      {[-6.6, 6.6].map((x) => (
        <mesh key={x} rotation-x={-Math.PI / 2} position={[x, 0.02, zc]}>
          <planeGeometry args={[0.15, ROAD_LEN]} />
          <meshStandardMaterial map={edgePaint} transparent alphaTest={0.32} roughness={0.62} polygonOffset polygonOffsetFactor={-2} />
        </mesh>
      ))}
      </>)}
      {ron("markings") && mkon("dash") && (<>
      <instancedMesh ref={dashRef} args={[undefined, undefined, dashCount]}>
        <planeGeometry args={[0.15, 3]} />
        <meshStandardMaterial map={dashPaint} transparent alphaTest={0.32} roughness={0.62} side={THREE.DoubleSide} />
      </instancedMesh>
      <instancedMesh ref={zebraRef} args={[undefined, undefined, zebraCount]}>
        <planeGeometry args={[0.72, 3.2]} />
        <meshStandardMaterial map={zebraPaint} transparent alphaTest={0.32} roughness={0.58} side={THREE.DoubleSide} />
      </instancedMesh>
      </>)}
      {ron("markings") && mkon("manhole") && (<>
      <instancedMesh ref={manholeRef} args={[undefined, undefined, Math.max(1, manholePos.length)]}>
        <cylinderGeometry args={[0.42, 0.42, 0.022, 24]} />
        <meshStandardMaterial map={manhole} roughness={0.55} metalness={0.55} />
      </instancedMesh>
      </>)}
      {ron("walks") && (<>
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
                <meshStandardMaterial map={t} roughness={0.88} />
              </mesh>
              {/* curb stone */}
              <mesh position={[x - Math.sign(x) * 2.02, 0.07, (a + b) / 2]}>
                <boxGeometry args={[0.12, 0.16, a - b]} />
                <meshStandardMaterial color="#c4beb2" roughness={0.75} />
              </mesh>
            </group>
          );
        })
      )}
      </>)}
      {ron("ground") && (<>
      {/* dirt ground */}
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.02, zc]} receiveShadow>
        <planeGeometry args={[700, ROAD_LEN + 500]} />
        <meshStandardMaterial map={dirt} color="#9a8f7e" roughness={1} />
      </mesh>
      </>)}
    </group>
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
            metalnessMap: clone(f.metalness),
            normalScale: new THREE.Vector2(0.9, 0.9),
            emissive: new THREE.Color("#ffb67a"),
            emissiveIntensity: 1.15,
            roughness: 1,
            metalness: 1,
            envMapIntensity: 1.35,
          });
        };
        const sideZ = make(rz); // faces normal ±x (box faces 0,1) have width = depth (z)
        const sideX = make(rx);
        return [sideZ, sideZ, roofMat, roofMat, sideX, sideX];
      }),
    [f, list]
  );
  return (
    <>
      {list.map((b, i) => (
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
      ))}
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
        arr.push({ x: side * 8.0 + (r() - 0.5) * 0.6, z, h: 9 + r() * 6, lean: (r() - 0.5) * 0.14, rot: r() * Math.PI * 2 });
      }
    }
    return arr;
  }, []);
  const FR = 16;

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
        const droop = 0.2 + ((k * 7) % 5) * 0.16;
        dummy.position.set(topX, p.h + 0.3, p.z);
        dummy.rotation.set(0, a, 0);
        dummy.scale.set(0.85 + ((k * 3) % 4) * 0.12, 1, 1);
        dummy.updateMatrix();
        m2.makeRotationZ(-droop).multiply(new THREE.Matrix4().makeTranslation(2.6, 0, 0));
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
        <planeGeometry args={[5.2, 2.6]} />
        <meshStandardMaterial map={frond} transparent alphaTest={0.4} side={THREE.DoubleSide} roughness={0.85} />
      </instancedMesh>
      {items.map((p, i) => (
        <mesh key={i} position={[p.x - Math.sin(p.lean) * p.h, p.h + 0.15, p.z]}>
          <sphereGeometry args={[0.55, 8, 8]} />
          <meshStandardMaterial color="#5a4a2a" roughness={1} />
        </mesh>
      ))}
    </>
  );
}

/* ----------------------------------------------------------------- trees */
function Trees() {
  const foliage = useMemo(() => foliageTexture(0), []);
  const foliage2 = useMemo(() => foliageTexture(1), []);
  const items = useMemo(() => {
    const r = rng(77);
    const arr: { x: number; z: number; s: number; seed: number }[] = [];
    for (let z = Z_START - 14; z > Z_END; z -= 27) {
      if (inCross(z, 8)) continue;
      const side = r() > 0.5 ? 1 : -1;
      arr.push({ x: side * (9.2 + r() * 0.8), z: z + (r() - 0.5) * 6, s: 1.05 + r() * 0.55, seed: r() * 100 });
    }
    return arr;
  }, []);
  const CARDS = 15;
  const cards = useRef<THREE.InstancedMesh>(null);
  const cards2 = useRef<THREE.InstancedMesh>(null);
  const trunks = useRef<THREE.InstancedMesh>(null);
  const branches = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!cards.current || !cards2.current || !trunks.current || !branches.current) return;
    // zero-out every slot first — unfilled instances would otherwise sit at the origin
    for (let i = 0; i < items.length * CARDS; i++) {
      dummy.position.set(0, -500, 0);
      dummy.scale.set(0.0001, 0.0001, 0.0001);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      cards.current.setMatrixAt(i, dummy.matrix);
      cards2.current.setMatrixAt(i, dummy.matrix);
    }
    const r = rng(5);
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
        const rad = r() * 2.6 * t.s;
        // canopy leans strongly over the road — like mature street trees
        const cx = t.x - Math.sign(t.x) * 2.3 * t.s + Math.cos(a) * rad;
        const cy = (7.8 + (r() - 0.5) * 3.0) * t.s;
        const cz = t.z + Math.sin(a) * rad;
        dummy.position.set(cx, cy, cz);
        dummy.rotation.set((r() - 0.5) * 1.1, r() * Math.PI, (r() - 0.5) * 1.1);
        const sc = (5.6 + r() * 3.2) * t.s;
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        (k % 3 === 2 ? cards2 : cards).current!.setMatrixAt(i * CARDS + k, dummy.matrix);
      }
    });
    cards.current.instanceMatrix.needsUpdate = true;
    cards2.current.instanceMatrix.needsUpdate = true;
    trunks.current.instanceMatrix.needsUpdate = true;
    branches.current.instanceMatrix.needsUpdate = true;
  }, [items]);
  return (
    <>
      <instancedMesh ref={trunks} args={[undefined, undefined, items.length]} castShadow>
        <cylinderGeometry args={[0.3, 0.5, 5.2, 8]} />
        <meshStandardMaterial color="#4a3a2c" roughness={1} />
      </instancedMesh>
      <instancedMesh ref={branches} args={[undefined, undefined, items.length * 3]} castShadow>
        <cylinderGeometry args={[0.1, 0.22, 3, 6]} />
        <meshStandardMaterial color="#4a3a2c" roughness={1} />
      </instancedMesh>
      <instancedMesh ref={cards} args={[undefined, undefined, items.length * CARDS]} castShadow>
        <planeGeometry args={[1, 1]} />
        <meshStandardMaterial map={foliage} transparent alphaTest={0.35} side={THREE.DoubleSide} roughness={0.9} color="#ffffff" />
      </instancedMesh>
      <instancedMesh ref={cards2} args={[undefined, undefined, items.length * CARDS]} castShadow>
        <planeGeometry args={[1, 1]} />
        <meshStandardMaterial map={foliage2} transparent alphaTest={0.35} side={THREE.DoubleSide} roughness={0.9} color="#e8eede" />
      </instancedMesh>
    </>
  );
}

/* ------------------------------------------------- poles, fences, walls */
function PowerPoles() {
  const wood = useMemo(() => woodTexture(), []);
  const poles = useMemo(() => {
    const arr: number[] = [];
    for (let z = Z_START - 8; z > Z_END; z -= 34) arr.push(z);
    return arr;
  }, []);
  const poleX = -8.75;
  const wireGeo = useMemo(() => {
    const pts: number[] = [];
    const wireX = [poleX - 1.15, poleX, poleX + 1.15];
    const wireY = [8.85, 9.15, 8.85];
    for (let zi = 0; zi < poles.length - 1; zi++) {
      const z0 = poles[zi],
        z1 = poles[zi + 1];
      const seg = 8;
      for (let wi = 0; wi < 3; wi++) {
        for (let s = 0; s < seg; s++) {
          const za = z0 - ((z1 - z0) * s) / seg;
          const zb = z0 - ((z1 - z0) * (s + 1)) / seg;
          const sagA = Math.sin((s / seg) * Math.PI) * 0.75;
          const sagB = Math.sin(((s + 1) / seg) * Math.PI) * 0.75;
          pts.push(wireX[wi], wireY[wi] - sagA, za, wireX[wi], wireY[wi] - sagB, zb);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [poles]);

  return (
    <group>
      {poles.map((z, i) => (
        <group key={i} position={[poleX, 0, z]}>
          <mesh position={[0, 4.9, 0]} castShadow>
            <cylinderGeometry args={[0.13, 0.19, 9.8, 10]} />
            <meshStandardMaterial map={wood} color="#b99d78" roughness={0.95} />
          </mesh>
          <mesh position={[0, 9.35, 0]} castShadow>
            <boxGeometry args={[2.6, 0.14, 0.16]} />
            <meshStandardMaterial map={wood} color="#a98f6c" roughness={0.95} />
          </mesh>
          <mesh position={[0, 8.85, 0]} castShadow>
            <boxGeometry args={[1.6, 0.11, 0.13]} />
            <meshStandardMaterial map={wood} color="#a98f6c" roughness={0.95} />
          </mesh>
          {/* insulators */}
          {[-1.15, 0, 1.15].map((x) => (
            <mesh key={x} position={[x, 9.52, 0]}>
              <cylinderGeometry args={[0.055, 0.08, 0.22, 8]} />
              <meshStandardMaterial color="#5c6b52" roughness={0.35} metalness={0.15} />
            </mesh>
          ))}
        </group>
      ))}
      <lineSegments geometry={wireGeo}>
        <lineBasicMaterial color="#16120e" />
      </lineSegments>
    </group>
  );
}

/** Low walls, hedges and metal fences lining the sidewalks (like the reference street) */
function StreetFences() {
  const foliage = useMemo(() => foliageTexture(1), []);
  const segs = useMemo(() => {
    const r = rng(23);
    type Seg = { x: number; z0: number; z1: number; kind: "wall" | "hedge" | "fence" };
    const out: Seg[] = [];
    for (const side of [-1, 1]) {
      for (const [a, b] of BLOCKS) {
        let z = a - 0.5;
        while (z > b + 2) {
          const len = Math.min(7 + r() * 9, z - b - 1);
          const kind: Seg["kind"] = r() < 0.38 ? "wall" : r() < 0.72 ? "hedge" : "fence";
          out.push({ x: side * 11.05, z0: z, z1: z - len, kind });
          z -= len + 1.2 + r() * 2.5;
        }
      }
    }
    return out;
  }, []);

  // fence slats & posts as instanced meshes
  const fenceSegs = segs.filter((s) => s.kind === "fence");
  const slats = useMemo(() => {
    const arr: [number, number, number][] = [];
    for (const s of fenceSegs) {
      for (let z = s.z0 - 0.25; z > s.z1; z -= 0.34) arr.push([s.x, z, Math.sign(s.x)]);
    }
    return arr;
  }, [fenceSegs]);
  const posts = useMemo(() => {
    const arr: [number, number][] = [];
    for (const s of fenceSegs) {
      for (let z = s.z0; z > s.z1; z -= 2.4) arr.push([s.x, z]);
    }
    return arr;
  }, [fenceSegs]);
  const slatRef = useRef<THREE.InstancedMesh>(null);
  const postRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (slatRef.current) {
      slats.forEach(([x, z], i) => {
        dummy.position.set(x, 0.92, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        slatRef.current!.setMatrixAt(i, dummy.matrix);
      });
      slatRef.current.instanceMatrix.needsUpdate = true;
    }
    if (postRef.current) {
      posts.forEach(([x, z], i) => {
        dummy.position.set(x, 0.95, z);
        dummy.updateMatrix();
        postRef.current!.setMatrixAt(i, dummy.matrix);
      });
      postRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [slats, posts]);

  const hedgeSegs = segs.filter((s) => s.kind === "hedge");
  const hedgeCards = useMemo(() => {
    const r = rng(41);
    const arr: { x: number; y: number; z: number; rx: number; ry: number; rz: number; sc: number }[] = [];
    for (const s of hedgeSegs) {
      for (let z = s.z0 - 0.6; z > s.z1 + 0.3; z -= 1.05) {
        arr.push({
          x: s.x - Math.sign(s.x) * 0.32,
          y: 0.55 + r() * 0.75,
          z: z + (r() - 0.5) * 0.5,
          rx: (r() - 0.5) * 0.9,
          ry: r() * Math.PI,
          rz: (r() - 0.5) * 0.9,
          sc: 1.05 + r() * 0.65,
        });
      }
    }
    return arr;
  }, [hedgeSegs]);
  const hedgeRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!hedgeRef.current) return;
    hedgeCards.forEach((h, i) => {
      dummy.position.set(h.x, h.y, h.z);
      dummy.rotation.set(h.rx, h.ry, h.rz);
      dummy.scale.set(h.sc, h.sc, h.sc);
      dummy.updateMatrix();
      hedgeRef.current!.setMatrixAt(i, dummy.matrix);
    });
    hedgeRef.current.instanceMatrix.needsUpdate = true;
  }, [hedgeCards]);

  return (
    <group>
      {/* stucco walls */}
      {segs
        .filter((s) => s.kind === "wall")
        .map((s, i) => {
          const len = s.z0 - s.z1;
          return (
            <group key={i}>
              <mesh position={[s.x, 0.88, (s.z0 + s.z1) / 2]} castShadow receiveShadow>
                <boxGeometry args={[0.26, 1.62, len]} />
                <meshStandardMaterial color="#e7e0d2" roughness={0.92} />
              </mesh>
              {/* cap */}
              <mesh position={[s.x, 1.73, (s.z0 + s.z1) / 2]} castShadow>
                <boxGeometry args={[0.36, 0.1, len]} />
                <meshStandardMaterial color="#cfc5b2" roughness={0.85} />
              </mesh>
            </group>
          );
        })}
      {/* hedges: solid core + leafy cards */}
      {hedgeSegs.map((s, i) => {
        const len = s.z0 - s.z1;
        return (
          <mesh key={i} position={[s.x, 0.68, (s.z0 + s.z1) / 2]} castShadow receiveShadow>
            <boxGeometry args={[0.95, 1.36, len]} />
            <meshStandardMaterial color="#2e4a24" roughness={1} />
          </mesh>
        );
      })}
      <instancedMesh ref={hedgeRef} args={[undefined, undefined, Math.max(1, hedgeCards.length)]} castShadow>
        <planeGeometry args={[1, 1]} />
        <meshStandardMaterial map={foliage} transparent alphaTest={0.35} side={THREE.DoubleSide} roughness={0.9} color="#dfe8d2" />
      </instancedMesh>
      {/* metal fences */}
      {fenceSegs.map((s, i) => {
        const len = s.z0 - s.z1;
        return (
          <group key={i}>
            {[0.62, 1.32].map((y) => (
              <mesh key={y} position={[s.x, y, (s.z0 + s.z1) / 2]}>
                <boxGeometry args={[0.05, 0.05, len]} />
                <meshStandardMaterial color="#3c4046" roughness={0.5} metalness={0.7} />
              </mesh>
            ))}
          </group>
        );
      })}
      <instancedMesh ref={slatRef} args={[undefined, undefined, Math.max(1, slats.length)]} castShadow>
        <boxGeometry args={[0.035, 1.28, 0.075]} />
        <meshStandardMaterial color="#474c52" roughness={0.48} metalness={0.72} />
      </instancedMesh>
      <instancedMesh ref={postRef} args={[undefined, undefined, Math.max(1, posts.length)]} castShadow>
        <boxGeometry args={[0.08, 1.72, 0.08]} />
        <meshStandardMaterial color="#33373c" roughness={0.5} metalness={0.7} />
      </instancedMesh>
    </group>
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
    { t: t2, x: 11.4, y: 8.5, z: -545, ry: -Math.PI / 2 },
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

/* ----------------------------------------------------------------- water */
function Water() {
  const n1 = useMemo(() => waterNormalTexture(), []);
  const n2 = useMemo(() => waterNormalTexture().clone(), []);
  useFrame((_, dt) => {
    n1.offset.x += dt * 0.012;
    n1.offset.y += dt * 0.008;
    n2.offset.x -= dt * 0.009;
    n2.offset.y += dt * 0.011;
  });
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, -0.5, Z_END - 260]}>
      <planeGeometry args={[900, 500]} />
      <meshPhysicalMaterial
        color="#2a5a78"
        roughness={0.12}
        metalness={0.55}
        normalMap={n1}
        normalScale={new THREE.Vector2(0.55, 0.55)}
        clearcoat={1}
        clearcoatRoughness={0.1}
        envMapIntensity={1.9}
      />
    </mesh>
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
      <Water />
      {/* distant hills — pale blue so the haze swallows them */}
      {[
        [-260, -1150, 420, 90],
        [120, -1250, 520, 120],
        [420, -1100, 380, 80],
        [-520, -1000, 300, 70],
      ].map(([x, z, rad, h], i) => (
        <mesh key={i} position={[x, -5, z]}>
          <coneGeometry args={[rad, h, 7]} />
          <meshStandardMaterial color="#8a8296" roughness={1} />
        </mesh>
      ))}
    </>
  );
}

export function City({ lowQuality = false, only }: { lowQuality?: boolean; only?: string }) {
  // debug subset: ?only=road,buildings,trees,... (comma list)
  const on = (name: string) => !only || only.split(",").includes(name);
  return (
    <group>
      {on("road") && <Road reflective={!lowQuality} />}
      {on("buildings") && <Buildings />}
      {on("palms") && <Palms />}
      {on("trees") && <Trees />}
      {on("poles") && <PowerPoles />}
      {on("fences") && <StreetFences />}
      {on("lamps") && <Lamps />}
      {on("props") && <StreetProps />}
      {on("billboards") && <Billboards />}
      {on("checkpoints") && <Checkpoints />}
    </group>
  );
}
