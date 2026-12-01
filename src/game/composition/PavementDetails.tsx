import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createPavementsForScope, PAVEMENT_TOP, type PavementStrip } from "./lotSurfaces";
import {
  planPavementWear,
  type PavementBand,
  type PavementCover,
  type PavementWear,
  type PavementWearKind,
  type TactilePad,
} from "./pavementWear";
import {
  brickPavingTexture,
  coverTexture,
  crackTexture,
  gumTexture,
  kerbDampTexture,
  leafLitterTexture,
  repairPatchTexture,
  replacedSlabTexture,
  stainTexture,
  tactilePavingTexture,
} from "../graphics/pavementTextures";
import type { WorldScope } from "../world";
import { useQuality } from "../performance/QualityContext";

const dummy = new THREE.Object3D();
const shade = new THREE.Color();

/**
 * Each decal sits at its own height above the slab and, more importantly, never
 * writes depth. Twelve millimetres of separation between a paving slab and a
 * storefront was enough to make the vitrines shimmer; ground decals do not need
 * to be exact at all, because they only ever lie on top of one surface.
 */
const WEAR_HEIGHT: Record<PavementWearKind, number> = {
  repair: 0.0028,
  slab: 0.0042,
  stain: 0.0056,
  crack: 0.0068,
  gum: 0.0076,
  leaf: 0.0084,
};

function DecalLayer({
  items,
  kind,
  texture,
  opacity,
  roughness,
}: {
  items: readonly PavementWear[];
  kind: PavementWearKind;
  texture: THREE.Texture;
  opacity: number;
  roughness: number;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    items.forEach((item, index) => {
      dummy.position.set(item.x, PAVEMENT_TOP + WEAR_HEIGHT[item.kind], item.z);
      dummy.rotation.set(-Math.PI / 2, 0, item.yaw);
      dummy.scale.set(item.width, item.length, 1);
      dummy.updateMatrix();
      ref.current!.setMatrixAt(index, dummy.matrix);
      shade.setScalar(item.tint);
      ref.current!.setColorAt(index, shade);
    });
    ref.current.instanceMatrix.needsUpdate = true;
    ref.current.count = items.length;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [items]);
  return <instancedMesh ref={ref} args={[undefined, undefined, Math.max(1, items.length)]} renderOrder={1 + Math.round(WEAR_HEIGHT[kind] * 1000)}>
    <planeGeometry />
    <meshStandardMaterial
      map={texture}
      transparent
      opacity={opacity}
      depthWrite={false}
      roughness={roughness}
      polygonOffset
      polygonOffsetFactor={-2}
      polygonOffsetUnits={-2}
    />
  </instancedMesh>;
}

function Covers({ covers }: { covers: readonly PavementCover[] }) {
  const round = useMemo(() => covers.filter((cover) => cover.kind !== "grate"), [covers]);
  const grates = useMemo(() => covers.filter((cover) => cover.kind === "grate"), [covers]);
  const roundTex = useMemo(() => coverTexture("round"), []);
  const valveTex = useMemo(() => coverTexture("valve"), []);
  const grateTex = useMemo(() => coverTexture("grate"), []);
  const roundRef = useRef<THREE.InstancedMesh>(null);
  const valveRef = useRef<THREE.InstancedMesh>(null);
  const grateRef = useRef<THREE.InstancedMesh>(null);
  useEffect(() => () => {
    roundTex.dispose();
    valveTex.dispose();
    grateTex.dispose();
  }, [roundTex, valveTex, grateTex]);
  useLayoutEffect(() => {
    const place = (
      mesh: THREE.InstancedMesh | null,
      list: readonly PavementCover[],
    ) => {
      if (!mesh) return;
      list.forEach((cover, index) => {
        dummy.position.set(cover.x, PAVEMENT_TOP + 0.0088, cover.z);
        dummy.rotation.set(-Math.PI / 2, 0, cover.yaw);
        dummy.scale.set(cover.size, cover.size, 1);
        dummy.updateMatrix();
        mesh.setMatrixAt(index, dummy.matrix);
        shade.setScalar(cover.tint);
        mesh.setColorAt(index, shade);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.count = list.length;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    };
    place(roundRef.current, round.filter((cover) => cover.kind === "round"));
    place(valveRef.current, round.filter((cover) => cover.kind === "valve"));
    place(grateRef.current, grates);
  }, [round, grates]);
  const valves = useMemo(() => round.filter((cover) => cover.kind === "valve"), [round]);
  const lids = useMemo(() => round.filter((cover) => cover.kind === "round"), [round]);
  return <>
    {[
      { ref: roundRef, list: lids, texture: roundTex, key: "round" },
      { ref: valveRef, list: valves, texture: valveTex, key: "valve" },
      { ref: grateRef, list: grates, texture: grateTex, key: "grate" },
    ].map((entry) => (
      <instancedMesh key={entry.key} ref={entry.ref} args={[undefined, undefined, Math.max(1, entry.list.length)]} renderOrder={12}>
        <planeGeometry />
        <meshStandardMaterial
          map={entry.texture}
          transparent
          alphaTest={0.3}
          roughness={0.62}
          metalness={0.42}
          polygonOffset
          polygonOffsetFactor={-3}
          polygonOffsetUnits={-3}
        />
      </instancedMesh>
    ))}
  </>;
}

function TactilePads({ pads }: { pads: readonly TactilePad[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const texture = useMemo(() => tactilePavingTexture(), []);
  useEffect(() => () => texture.dispose(), [texture]);
  useLayoutEffect(() => {
    if (!ref.current) return;
    pads.forEach((pad, index) => {
      dummy.position.set(pad.x, PAVEMENT_TOP + 0.0062, pad.z);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      // Square plates: keep the stud grid square rather than stretched.
      dummy.scale.set(pad.width, pad.length, 1);
      dummy.updateMatrix();
      ref.current!.setMatrixAt(index, dummy.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
    ref.current.count = pads.length;
    ref.current.computeBoundingSphere();
  }, [pads]);
  const tier = useQuality().tier;
  return <instancedMesh ref={ref} args={[undefined, undefined, Math.max(1, pads.length)]} receiveShadow={tier === "high"} renderOrder={3}>
    <planeGeometry />
    <meshStandardMaterial
      map={texture}
      roughness={0.82}
      polygonOffset
      polygonOffsetFactor={-2}
      polygonOffsetUnits={-2}
    />
  </instancedMesh>;
}

/**
 * Brick aprons batched into a single merged geometry with per-strip tiled UVs,
 * eliminating per-band draw calls and cloned textures while keeping bricks square.
 */
function BrickBands({ bands, high }: { bands: readonly PavementBand[]; high: boolean }) {
  const texture = useMemo(() => brickPavingTexture(), []);
  useEffect(() => () => texture.dispose(), [texture]);
  const geometry = useMemo(() => {
    if (!bands.length) return null;
    const parts: THREE.BufferGeometry[] = [];
    for (const band of bands) {
      const plane = new THREE.PlaneGeometry(band.width, band.length);
      const uv = plane.getAttribute("uv") as THREE.BufferAttribute;
      const rx = band.width / 1.2;
      const ry = band.length / 1.2;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rx, uv.getY(i) * ry);
      plane.rotateX(-Math.PI / 2);
      plane.translate(band.x, PAVEMENT_TOP + 0.0012, band.z);
      parts.push(plane);
    }
    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    return merged;
  }, [bands]);
  useEffect(() => () => {
    geometry?.dispose();
  }, [geometry]);
  if (!geometry) return null;
  return (
    /* 1.2 mm: under the contact shadow at the shopfronts, over the slabs, and
       below every wear decal, which starts at 2.8 mm. */
    <mesh geometry={geometry} receiveShadow={high} renderOrder={0}>
      <meshStandardMaterial
        map={texture}
        roughness={0.86}
        polygonOffset
        polygonOffsetFactor={-1}
        polygonOffsetUnits={-1}
      />
    </mesh>
  );
}

function KerbDamp({ strips }: { strips: readonly PavementStrip[] }) {
  const texture = useMemo(() => kerbDampTexture(), []);
  useEffect(() => () => texture.dispose(), [texture]);
  const geometry = useMemo(() => {
    const parts: THREE.BufferGeometry[] = [];
    for (const strip of strips) {
      if (strip.length <= 5) continue;
      const width = 0.5;
      const length = strip.length - 0.6;
      const plane = new THREE.PlaneGeometry(width, length);
      const uv = plane.getAttribute("uv") as THREE.BufferAttribute;
      const ry = length / 3.4;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), uv.getY(i) * ry);
      plane.rotateX(-Math.PI / 2);
      plane.translate(strip.x - strip.side * (strip.width / 2 - 0.27), PAVEMENT_TOP + 0.0016, strip.z);
      parts.push(plane);
    }
    if (!parts.length) return null;
    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    return merged;
  }, [strips]);
  useEffect(() => () => {
    geometry?.dispose();
  }, [geometry]);
  if (!geometry) return null;
  return (
    <mesh geometry={geometry} renderOrder={0}>
      <meshStandardMaterial
        map={texture}
        transparent
        opacity={0.92}
        depthWrite={false}
        roughness={0.5}
        polygonOffset
        polygonOffsetFactor={-1}
        polygonOffsetUnits={-1}
      />
    </mesh>
  );
}

/**
 * Sidewalk surface dressing: repair patches, replaced slabs, tarred cracks,
 * stains, gum, service covers, tactile strips and the damp gutter line. The
 * pavement used to be the one surface in the city with no history on it.
 */
export function PavementDetails({ scope }: { scope: WorldScope }) {
  const tier = useQuality().tier;
  const strips = useMemo(() => createPavementsForScope(scope), [scope]);
  const plan = useMemo(() => planPavementWear(strips, scope), [strips, scope]);
  const byKind = useMemo(() => {
    const groups: Record<PavementWearKind, PavementWear[]> = { repair: [], slab: [], crack: [], stain: [], gum: [], leaf: [] };
    // Low tiers keep the structure of the wear but thin the small stuff out.
    const stride = tier === "low" ? 2 : 1;
    plan.wear.forEach((item, index) => {
      if (index % stride === 0) groups[item.kind].push(item);
    });
    return groups;
  }, [plan, tier]);
  const repairTex = useMemo(() => repairPatchTexture(), []);
  const slabTex = useMemo(() => replacedSlabTexture(), []);
  const crackTex = useMemo(() => crackTexture(), []);
  const stainTex = useMemo(() => stainTexture(), []);
  const gumTex = useMemo(() => gumTexture(), []);
  const leafTex = useMemo(() => leafLitterTexture(), []);
  useEffect(() => () => {
    repairTex.dispose();
    slabTex.dispose();
    crackTex.dispose();
    stainTex.dispose();
    gumTex.dispose();
    leafTex.dispose();
  }, [repairTex, slabTex, crackTex, stainTex, gumTex, leafTex]);
  return <group>
    <BrickBands bands={plan.bands} high={tier === "high"} />
    <KerbDamp strips={strips} />
    <DecalLayer items={byKind.repair} kind="repair" texture={repairTex} opacity={0.78} roughness={0.96} />
    <DecalLayer items={byKind.slab} kind="slab" texture={slabTex} opacity={0.34} roughness={0.9} />
    <DecalLayer items={byKind.stain} kind="stain" texture={stainTex} opacity={0.62} roughness={0.6} />
    <DecalLayer items={byKind.crack} kind="crack" texture={crackTex} opacity={0.8} roughness={0.7} />
    <DecalLayer items={byKind.gum} kind="gum" texture={gumTex} opacity={0.85} roughness={0.62} />
    <DecalLayer items={byKind.leaf} kind="leaf" texture={leafTex} opacity={1} roughness={0.92} />
    <Covers covers={plan.covers} />
    <TactilePads pads={plan.tactile} />
  </group>;
}
