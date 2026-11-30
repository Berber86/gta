import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useSettings } from "../settings/store";
import { batchRoadWear, createRoadWear, type WearBatch, type WearKind } from "./wearLayout";
import { createWearTexture } from "./wearTextures";
import { inWorldScopeXZ, type WorldScope } from "../world";

const KINDS: readonly WearKind[] = ["patch", "crack", "tire", "stain", "seam"];

function WearSection({ batch, texture, wet }: { batch: WearBatch; texture: THREE.Texture; wet: boolean }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const object = new THREE.Object3D();
    const shade = new THREE.Color();
    batch.items.forEach((item, index) => {
      object.position.set(item.x, 0.008, item.z);
      object.rotation.set(-Math.PI / 2, 0, item.axis === "cross" ? Math.PI / 2 : 0);
      object.scale.set(item.width, item.length, 1);
      object.updateMatrix();
      mesh.current!.setMatrixAt(index, object.matrix);
      // Paler/darker instances break up repetition within the same texture.
      shade.setScalar(item.tint * (0.8 + item.opacity * 0.2));
      mesh.current!.setColorAt(index, shade);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [batch]);
  return <instancedMesh ref={mesh} args={[undefined, undefined, batch.items.length]}>
    <planeGeometry />
    <meshStandardMaterial
      map={texture}
      transparent
      opacity={wet ? 0.62 : 0.88}
      roughness={wet ? 0.56 : 0.94}
      metalness={wet ? 0.08 : 0}
      depthWrite={false}
      polygonOffset
      polygonOffsetFactor={-1}
    />
  </instancedMesh>;
}

export function RoadWear({ scope = "full" }: { scope?: WorldScope }) {
  const wet = useSettings((state) => state.preferences.weather === "rain");
  const batches = useMemo(
    () => batchRoadWear(createRoadWear().filter((item) => inWorldScopeXZ(item.x, item.z, scope, -3, -3))),
    [scope],
  );
  const textures = useMemo(() => Object.fromEntries(KINDS.map((kind) => [kind, createWearTexture(kind)])) as Record<WearKind, THREE.CanvasTexture>, []);
  useEffect(() => () => { for (const texture of Object.values(textures)) texture.dispose(); }, [textures]);
  return <group>
    {batches.map((batch) => <WearSection key={batch.key} batch={batch} texture={textures[batch.kind]} wet={wet} />)}
  </group>;
}
