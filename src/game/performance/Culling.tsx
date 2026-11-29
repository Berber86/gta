import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { sectionVisible } from "./cullingRules";

export { detailBatchBudget, groupZ, sectionVisible } from "./cullingRules";

/**
 * Batching every building detail into per-section instanced meshes removed draw
 * calls but also removed the ability to skip them: a section behind the camera
 * still cost a draw call and its instances. This wrapper keeps the mesh but
 * toggles it from the camera, which is cheap and stable.
 */
export interface SectionCullingProps {
  z: number;
  children: React.ReactNode;
  /** Sections farther than this are hidden. */
  range?: number;
  /** Hide sections behind the camera instead of only far away. */
  behind?: boolean;
}

const direction = new THREE.Vector3();

export function SectionGroup({ z, children, range = 320, behind = true }: SectionCullingProps) {
  const group = useRef<THREE.Group>(null);
  const camera = useThree((state) => state.camera);
  const visible = useRef(true);

  useFrame(() => {
    const node = group.current;
    if (!node) return;
    camera.getWorldDirection(direction);
    const next = sectionVisible(z, camera.position.z, direction.z, range, behind);
    if (next !== visible.current) {
      visible.current = next;
      node.visible = next;
    }
  });

  return <group ref={group}>{children}</group>;
}
