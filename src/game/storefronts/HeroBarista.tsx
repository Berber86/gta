import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { getNpcTextureAtlas } from "../cityLife/npcTextures";
import { focusPosition, useGame } from "../store";
import { useQuality } from "../performance/QualityContext";
import { createBaristaRig } from "./heroBaristaRig";

export { createBaristaRig, type BaristaRig } from "./heroBaristaRig";

export function HeroBarista({
  x,
  y,
  z,
  yaw,
}: {
  x: number;
  y: number;
  z: number;
  yaw: number;
}) {
  const quality = useQuality();
  const lightweight = quality.tier !== "high";
  const atlas = useMemo(() => getNpcTextureAtlas(), []);
  const rig = useMemo(() => createBaristaRig(atlas, lightweight), [atlas, lightweight]);
  const elapsed = useRef(0);
  const lookVec = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => () => rig.dispose(), [rig]);

  useFrame((_, delta) => {
    if (!useGame.getState().paused) elapsed.current += Math.min(delta, 0.05);
    const focus = focusPosition();
    lookVec.set(focus.x, y, focus.z);
    rig.update(elapsed.current, lookVec);
  });

  return <primitive object={rig.root} position={[x, y, z]} rotation={[0, yaw, 0]} />;
}
