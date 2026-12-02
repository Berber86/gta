import { useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import {
  cellVisible,
  INITIAL_STREAM_STATE,
  nextStreamState,
  sectionVisible,
  spanVisible,
  type StreamState,
} from "./cullingRules";

export type { StreamState } from "./cullingRules";

/**
 * Drop-in replacement for {@link SectionGroup} that goes one step further:
 * instead of only hiding an out-of-range section, it unmounts the subtree
 * after `hysteresis` seconds out of range and remounts it on re-entry. Hidden
 * content costs no draw calls, but it still occupies the scene graph, the
 * React reconciliation pass and the shadow-camera setup — a far-away district
 * block or a full plaza simply should not exist while you are two blocks away.
 *
 * Geometry is owned by the caller (useMemo / state), so unmounting never
 * disposes shared buffers; remounting re-links the meshes. Use this for
 * self-contained blocks; keep `SectionGroup` where remounting is expensive.
 */
export interface StreamingSectionProps {
  /** World z of the section centre (the city is a 1-D boulevard). */
  z: number;
  /** Optional world x — switches the test to a two-dimensional cell test. */
  x?: number;
  /** Half extent of a square cell centred at (x, z); only used with `x`. */
  halfExtent?: number;
  children: React.ReactNode;
  /** Sections farther than this are streamed out. */
  range?: number;
  /** Hide sections behind the camera instead of only far away. */
  behind?: boolean;
  /** World z of the batch's own content; see `SectionGroup` for why. */
  from?: number;
  to?: number;
  /** Seconds a section must stay hidden before it is unmounted. */
  hysteresis?: number;
}

const direction = new THREE.Vector3();

export function StreamingSection({
  z,
  x,
  halfExtent = 100,
  children,
  range = 320,
  behind = true,
  from,
  to,
  hysteresis = 1.25,
}: StreamingSectionProps) {
  const group = useRef<THREE.Group>(null);
  const camera = useThree((state) => state.camera);
  const [mounted, setMounted] = useState(true);
  const stream = useRef<StreamState>(INITIAL_STREAM_STATE);

  useFrame((_, delta) => {
    camera.getWorldDirection(direction);
    const visible = x !== undefined
      ? cellVisible(x, z, halfExtent, camera.position.x, camera.position.z, range)
      : from === undefined && to === undefined
        ? sectionVisible(z, camera.position.z, direction.z, range, behind)
        : spanVisible({ from: from ?? z, to: to ?? z }, camera.position.z, direction.z, range, behind);
    const node = group.current;
    if (node) node.visible = visible;
    const next = nextStreamState(stream.current, visible, delta, hysteresis);
    if (next === stream.current) return;
    stream.current = next;
    if (next.mounted !== mounted) setMounted(next.mounted);
  });

  return <group ref={group}>{mounted ? children : null}</group>;
}
