import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { BuildingInput } from "../architecture/design";
import { batchStorefronts, type ShopMaterial, type StoreBoxBatch, type StorePanelBatch } from "./layout";
import { createStoreTextures } from "./textures";
import { stoneStuccoTexture } from "../textures";
import { surfaceLighting } from "../graphics/surfaceLighting";
import { useSettings } from "../settings/store";
import { SectionGroup, groupZ } from "../performance/Culling";
import { useQuality } from "../performance/QualityContext";

interface MaterialDefinition {
  color: string;
  roughness: number;
  metalness: number;
  transparent?: boolean;
  opacity?: number;
  depthWrite?: boolean;
}

const MATERIALS: Record<ShopMaterial, MaterialDefinition> = {
  frame: { color: "#364042", roughness: 0.45, metalness: 0.65 },
  stone: { color: "#cabfa9", roughness: 0.91, metalness: 0.02 },
  brass: { color: "#c4a26a", roughness: 0.36, metalness: 0.72 },
  door: { color: "#122127", roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.24, depthWrite: false },
  "awning-red": { color: "#ffffff", roughness: 0.93, metalness: 0 },
  "awning-green": { color: "#ffffff", roughness: 0.93, metalness: 0 },
  "awning-blue": { color: "#ffffff", roughness: 0.93, metalness: 0 },
  "awning-cream": { color: "#ffffff", roughness: 0.93, metalness: 0 },
};

function BoxBatch({
  batch,
  high,
  map,
}: {
  batch: StoreBoxBatch;
  high: boolean;
  map?: THREE.Texture;
}) {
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
  const castShadow = !material.transparent && (high || batch.material.startsWith("awning") || batch.material === "stone");
  // Transparent leaves have no depth write, and an instanced batch cannot be
  // sorted per shop, so the blending order is pinned instead of guessed: the
  // glazed door draws before the shopfront pane in front of it.
  const order = material.transparent ? 1 : 0;
  return <instancedMesh ref={mesh} args={[undefined, undefined, batch.boxes.length]} castShadow={castShadow} receiveShadow={!material.transparent} renderOrder={order}>
    <boxGeometry />
    <meshStandardMaterial
      color={material.color}
      map={map ?? null}
      metalness={material.metalness}
      roughness={material.roughness}
      transparent={material.transparent}
      opacity={material.opacity ?? 1}
      depthWrite={material.depthWrite ?? true}
    />
  </instancedMesh>;
}

function PanelBatch({ batch, texture }: { batch: StorePanelBatch; texture?: THREE.Texture }) {
  const glass = batch.kind === "glass";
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
  return <instancedMesh ref={mesh} args={[undefined, undefined, batch.panels.length]} renderOrder={glass ? 2 : 0}>
    <planeGeometry />
    <meshStandardMaterial
      map={texture ?? null}
      color={glass ? "#9fb4c2" : "#ffffff"}
      roughness={glass ? 0.045 : batch.kind === "window" ? 0.11 : 0.85}
      metalness={glass ? 0.62 : batch.kind === "window" ? 0.22 : 0}
      envMapIntensity={glass ? 2.1 : batch.kind === "window" ? 1.65 : 0.9}
      transparent={glass}
      opacity={glass ? 0.26 : 1}
      depthWrite={!glass}
      emissive={batch.kind === "window" ? "#ffdcb0" : "#000000"}
      emissiveMap={batch.kind === "window" ? texture ?? null : null}
      emissiveIntensity={batch.kind === "window" ? emission * 0.34 : 0}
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
  const stoneTex = useMemo(() => stoneStuccoTexture(), []);
  useEffect(() => () => {
    const all = [...textures.windows, ...textures.signs.flat(), ...Object.values(textures.awnings)];
    for (const texture of all) texture.dispose();
  }, [textures]);
  const materialMap = (material: ShopMaterial): THREE.Texture | undefined => {
    if (material === "stone") return stoneTex;
    if (material in textures.awnings) return textures.awnings[material as keyof typeof textures.awnings];
    return undefined;
  };
  return <>
    {batches.boxes.map((batch) => (
      <SectionGroup key={batch.key} z={groupZ(batch.section, sectionSize)}>
        <BoxBatch batch={batch} high={quality.tier === "high"} map={materialMap(batch.material)} />
      </SectionGroup>
    ))}
    {batches.panels.map((batch) => (
      <SectionGroup key={batch.key} z={groupZ(batch.section, sectionSize)} range={260}>
        <PanelBatch
          batch={batch}
          texture={
            batch.kind === "glass"
              ? undefined
              : batch.kind === "window"
                ? textures.windows[batch.style]
                : textures.signs[batch.style]?.[batch.sign ?? 0] ?? textures.signs[batch.style]?.[0]
          }
        />
      </SectionGroup>
    ))}
  </>;
}
