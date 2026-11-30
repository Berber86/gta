import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { batchArchitecture, type ArchitectureBatch, type ArchitecturalMaterial, type BuildingInput } from "./design";
import { SectionGroup, groupZ } from "../performance/Culling";
import { useQuality } from "../performance/QualityContext";

const MATERIALS: Record<ArchitecturalMaterial, { color: string; roughness: number; metalness: number; envMapIntensity: number }> = {
  "light-stone": { color: "#b6aa98", roughness: 0.9, metalness: 0.02, envMapIntensity: 1.0 },
  "warm-stone": { color: "#a78c6f", roughness: 0.88, metalness: 0.02, envMapIntensity: 1.0 },
  "dark-metal": { color: "#333b40", roughness: 0.38, metalness: 0.72, envMapIntensity: 1.25 },
  glass: { color: "#2c4656", roughness: 0.22, metalness: 0.44, envMapIntensity: 1.25 },
  terracotta: { color: "#9b6753", roughness: 0.93, metalness: 0.02, envMapIntensity: 0.95 },
  concrete: { color: "#858781", roughness: 0.88, metalness: 0.04, envMapIntensity: 1.0 },
};

function Batch({ batch, high }: { batch: ArchitectureBatch; high: boolean }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const object = new THREE.Object3D();
    const tint = new THREE.Color();
    batch.boxes.forEach((box, i) => {
      object.position.set(box.x, box.y, box.z);
      object.scale.set(box.width, box.height, box.depth);
      object.updateMatrix();
      mesh.current!.setMatrixAt(i, object.matrix);
      const colour = box.tint ?? [1, 1, 1];
      mesh.current!.setColorAt(i, tint.setRGB(colour[0], colour[1], colour[2]));
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [batch]);
  const material = MATERIALS[batch.material];
  const castShadow = high || (batch.material !== "glass" && batch.material !== "dark-metal");
  return <instancedMesh ref={mesh} args={[undefined, undefined, batch.boxes.length]} castShadow={castShadow} receiveShadow>
    <boxGeometry />
    <meshStandardMaterial color={material.color} roughness={material.roughness} metalness={material.metalness} envMapIntensity={material.envMapIntensity} />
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
    <SectionGroup key={batch.key} z={groupZ(batch.section, sectionSize)} from={batch.from} to={batch.to}>
      <Batch batch={batch} high={quality.tier === "high"} />
    </SectionGroup>
  ))}</>;
}
