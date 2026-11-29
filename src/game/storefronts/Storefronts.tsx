import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { BuildingInput } from "../architecture/design";
import { batchStorefronts, type ShopMaterial, type StoreBoxBatch, type StorePanelBatch } from "./layout";
import { createStoreTextures } from "./textures";
import { surfaceLighting } from "../graphics/surfaceLighting";
import { useSettings } from "../settings/store";
import { SectionGroup, groupZ } from "../performance/Culling";
import { useQuality } from "../performance/QualityContext";

interface MaterialDefinition {
  color: string;
  roughness: number;
  metalness: number;
}

const MATERIALS: Record<ShopMaterial, MaterialDefinition> = {
  frame: { color: "#3e494a", roughness: 0.48, metalness: 0.6 },
  stone: { color: "#b4a99a", roughness: 0.91, metalness: 0.02 },
  brass: { color: "#c4a26a", roughness: 0.4, metalness: 0.7 },
  door: { color: "#485e60", roughness: 0.28, metalness: 0.32 },
  "awning-red": { color: "#8b5149", roughness: 0.93, metalness: 0 },
  "awning-green": { color: "#4a6555", roughness: 0.93, metalness: 0 },
  "awning-blue": { color: "#4b6471", roughness: 0.93, metalness: 0 },
  "awning-cream": { color: "#c4b49a", roughness: 0.93, metalness: 0 },
};

function BoxBatch({ batch, high }: { batch: StoreBoxBatch; high: boolean }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const transform = new THREE.Object3D();
    batch.boxes.forEach((item, index) => {
      transform.position.set(item.x, item.y, item.z);
      transform.scale.set(item.width, item.height, item.depth);
      transform.updateMatrix();
      mesh.current!.setMatrixAt(index, transform.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [batch]);
  const material = MATERIALS[batch.material];
  const castShadow = high || batch.material.startsWith("awning") || batch.material === "stone";
  return <instancedMesh ref={mesh} args={[undefined, undefined, batch.boxes.length]} castShadow={castShadow} receiveShadow>
    <boxGeometry />
    <meshStandardMaterial color={material.color} metalness={material.metalness} roughness={material.roughness} />
  </instancedMesh>;
}

function PanelBatch({ batch, texture }: { batch: StorePanelBatch; texture: THREE.Texture }) {
  const time = useSettings((state) => state.preferences.timeOfDay);
  const weather = useSettings((state) => state.preferences.weather);
  const emission = surfaceLighting(time, weather).shopEmission;
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const transform = new THREE.Object3D();
    batch.panels.forEach((panel, index) => {
      transform.position.set(panel.x, panel.y, panel.z);
      transform.rotation.set(0, panel.direction * Math.PI / 2, 0);
      transform.scale.set(panel.width, panel.height, 1);
      transform.updateMatrix();
      mesh.current!.setMatrixAt(index, transform.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [batch]);
  return <instancedMesh ref={mesh} args={[undefined, undefined, batch.panels.length]}>
    <planeGeometry />
    <meshStandardMaterial
      map={texture}
      roughness={batch.kind === "window" ? 0.18 : 0.85}
      metalness={batch.kind === "window" ? 0.16 : 0}
      envMapIntensity={batch.kind === "window" ? 1.45 : 0.9}
      emissive={batch.kind === "window" ? "#ffe3bf" : "#000000"}
      emissiveMap={batch.kind === "window" ? texture : null}
      emissiveIntensity={emission}
    />
  </instancedMesh>;
}

/** Designed facades replace the original dark monolithic storefront blocks. */
export function Storefronts({ buildings }: { buildings: readonly BuildingInput[] }) {
  const quality = useQuality();
  // Wider sections mean fewer instanced meshes on the tiers that need it.
  const sectionSize = quality.tier === "high" ? 100 : 220;
  const batches = useMemo(() => batchStorefronts(buildings, sectionSize), [buildings, sectionSize]);
  const textures = useMemo(createStoreTextures, []);
  useEffect(() => () => {
    for (const texture of [...textures.windows, ...textures.signs]) texture.dispose();
  }, [textures]);
  return <>
    {batches.boxes.map((batch) => (
      <SectionGroup key={batch.key} z={groupZ(batch.section, sectionSize)}>
        <BoxBatch batch={batch} high={quality.tier === "high"} />
      </SectionGroup>
    ))}
    {batches.panels.map((batch) => (
      <SectionGroup key={batch.key} z={groupZ(batch.section, sectionSize)} range={260}>
        <PanelBatch
          batch={batch}
          texture={batch.kind === "window" ? textures.windows[batch.style] : textures.signs[batch.style]}
        />
      </SectionGroup>
    ))}
  </>;
}
