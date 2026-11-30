import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { sectionVisible, spanVisible } from "./cullingRules";

export { detailBatchBudget, groupZ, sectionVisible, spanOf, spanVisible } from "./cullingRules";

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
  /**
   * World z of the batch's own content. A batch is often far wider than the
   * point used for its section centre, so culling it by that centre hid shops
   * and cornices that were still beside the player.
   */
  from?: number;
  to?: number;
}

const direction = new THREE.Vector3();

export function SectionGroup({ z, children, range = 320, behind = true, from, to }: SectionCullingProps) {
  const group = useRef<THREE.Group>(null);
  const camera = useThree((state) => state.camera);
  const visible = useRef(true);

  useFrame(() => {
    const node = group.current;
    if (!node) return;
    camera.getWorldDirection(direction);
    const next = from === undefined && to === undefined
      ? sectionVisible(z, camera.position.z, direction.z, range, behind)
      : spanVisible({ from: from ?? z, to: to ?? z }, camera.position.z, direction.z, range, behind);
    if (next !== visible.current) {
      visible.current = next;
      node.visible = next;
    }
  });

  return <group ref={group}>{children}</group>;
}
