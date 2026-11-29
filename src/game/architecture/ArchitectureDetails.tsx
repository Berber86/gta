import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { batchArchitecture, type ArchitectureBatch, type ArchitecturalMaterial, type BuildingInput } from "./design";
import { SectionGroup, groupZ } from "../performance/Culling";
import { useQuality } from "../performance/QualityContext";

const MATERIALS: Record<ArchitecturalMaterial, { color: string; roughness: number; metalness: number }> = {
  "light-stone": { color: "#b6aa98", roughness: 0.9, metalness: 0.02 },
  "warm-stone": { color: "#a78c6f", roughness: 0.88, metalness: 0.02 },
  "dark-metal": { color: "#3c4548", roughness: 0.48, metalness: 0.65 },
  glass: { color: "#536d7a", roughness: 0.23, metalness: 0.45 },
  terracotta: { color: "#9b6753", roughness: 0.93, metalness: 0.02 },
  concrete: { color: "#858781", roughness: 0.88, metalness: 0.04 },
};

function Batch({ batch }: { batch: ArchitectureBatch }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const object = new THREE.Object3D();
    batch.boxes.forEach((box, i) => {
      object.position.set(box.x, box.y, box.z);
      object.scale.set(box.width, box.height, box.depth);
      object.updateMatrix();
      mesh.current!.setMatrixAt(i, object.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [batch]);
  const material = MATERIALS[batch.material];
  return <instancedMesh ref={mesh} args={[undefined, undefined, batch.boxes.length]} castShadow receiveShadow>
    <boxGeometry />
    <meshStandardMaterial color={material.color} roughness={material.roughness} metalness={material.metalness} />
  </instancedMesh>;
}

/**
 * Each material/section is one instanced mesh, not a mesh for every ornament.
 * Wider sections mean fewer instanced meshes; a tier can coarsen the section so
 * a phone issues fewer draw calls. Sections behind the car are skipped.
 */
export function ArchitectureDetails({ buildings }: { buildings: readonly BuildingInput[] }) {
  const quality = useQuality();
  const sectionSize = quality.tier === "high" ? 100 : 220;
  const batches = useMemo(() => batchArchitecture(buildings, sectionSize), [buildings, sectionSize]);
  return <>{batches.map((batch) => (
    <SectionGroup key={batch.key} z={groupZ(batch.section, sectionSize)}>
      <Batch batch={batch} />
    </SectionGroup>
  ))}</>;
}
