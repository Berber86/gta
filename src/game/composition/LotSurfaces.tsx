import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { createLotSurfaces, parkingStalls, courtyardFences, backyardTrees, type LotSurface } from "./lotSurfaces";
import { LOT_PATTERNS, lotRepeat } from "./lotTexturePatterns";
import { inWorldScopeXZ, type WorldScope } from "../world";

function canvasTexture(kind: LotSurface["kind"], repeat: [number, number]): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to create lot texture");
  LOT_PATTERNS[kind](ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat[0], repeat[1]);
  texture.anisotropy = 4;
  return texture;
}

const paintMat = new THREE.MeshStandardMaterial({ color: "#d8d5c8", roughness: 0.9 });
const fenceStone = new THREE.MeshStandardMaterial({ color: "#a49a88", roughness: 0.93 });
const fenceRail = new THREE.MeshStandardMaterial({ color: "#2b2f33", roughness: 0.5, metalness: 0.65 });
const trunkMat = new THREE.MeshStandardMaterial({ color: "#5b4a37", roughness: 1 });
const leafMat = new THREE.MeshStandardMaterial({ color: "#6d8250", roughness: 0.9, flatShading: true });

/**
 * One mesh per courtyard surface (70 in total, one draw call each), while stalls,
 * fences and back-yard trees are instanced. Textures are shared per kind *and*
 * tile count, so two blocks of the same size reuse one canvas.
 */
export function LotSurfaces({ scope = "full" }: { scope?: WorldScope }) {
  const surfaces = useMemo(
    () => createLotSurfaces().filter((s) => inWorldScopeXZ(s.x, s.z, scope, -1, 4)),
    [scope],
  );
  // Tile by real metres, not by eyeballed repeats, so pavement and lawn keep the
  // same grain. Surfaces of equal size share one canvas texture.
  const textures = useMemo(() => {
    const cache = new Map<string, THREE.CanvasTexture>();
    const owned: THREE.CanvasTexture[] = [];
    const list = surfaces.map((surface) => {
      const repeat = lotRepeat(surface.kind, surface.width, surface.length);
      const key = `${surface.kind}:${repeat[0]}:${repeat[1]}`;
      const existing = cache.get(key);
      if (existing) return existing;
      const made = canvasTexture(surface.kind, repeat);
      cache.set(key, made);
      owned.push(made);
      return made;
    });
    return { list, owned };
  }, [surfaces]);
  useEffect(() => () => { for (const texture of textures.owned) texture.dispose(); }, [textures]);

  const stalls = useMemo(() => surfaces.flatMap(parkingStalls), [surfaces]);
  const fences = useMemo(
    () => courtyardFences().filter((f) => inWorldScopeXZ(f.x, f.z, scope, -1, 0)),
    [scope],
  );
  const pickets = useMemo(() => {
    const out: Array<{ x: number; z: number }> = [];
    for (const fence of fences) {
      const start = fence.z - fence.length / 2 + 0.35;
      const end = fence.z + fence.length / 2 - 0.35;
      for (let z = start; z <= end; z += 0.45) {
        out.push({ x: fence.x, z });
      }
    }
    return out;
  }, [fences]);
  const piers = useMemo(() => {
    const out: Array<{ x: number; z: number }> = [];
    for (const fence of fences) {
      const count = Math.max(2, Math.round(fence.length / 6) + 1);
      for (let i = 0; i < count; i++) {
        const z = fence.z - fence.length / 2 + (fence.length * i) / (count - 1);
        out.push({ x: fence.x, z });
      }
    }
    return out;
  }, [fences]);
  const trees = useMemo(
    () => backyardTrees().filter((t) => inWorldScopeXZ(t.x, t.z, scope, -2, -2)),
    [scope],
  );
  const stallMesh = useRef<THREE.InstancedMesh>(null);
  const stoneRef = useRef<THREE.InstancedMesh>(null);
  const railRef = useRef<THREE.InstancedMesh>(null);
  const picketRef = useRef<THREE.InstancedMesh>(null);
  const pierRef = useRef<THREE.InstancedMesh>(null);
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const crownRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useLayoutEffect(() => {
    if (stallMesh.current) {
      stalls.forEach((stall, i) => {
        dummy.position.set(stall.x, 0.012, stall.z);
        dummy.rotation.set(-Math.PI / 2, 0, stall.angle ?? 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        stallMesh.current!.setMatrixAt(i, dummy.matrix);
      });
      stallMesh.current.instanceMatrix.needsUpdate = true;
      stallMesh.current.computeBoundingSphere();
    }
    if (stoneRef.current && railRef.current) {
      fences.forEach((fence, i) => {
        dummy.position.set(fence.x, 0.32, fence.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, fence.length);
        dummy.updateMatrix();
        stoneRef.current!.setMatrixAt(i, dummy.matrix);
        dummy.position.set(fence.x, 1.48, fence.z);
        dummy.scale.set(1, 1, fence.length);
        dummy.updateMatrix();
        railRef.current!.setMatrixAt(i, dummy.matrix);
      });
      stoneRef.current.instanceMatrix.needsUpdate = true;
      railRef.current.instanceMatrix.needsUpdate = true;
      stoneRef.current.computeBoundingSphere();
      railRef.current.computeBoundingSphere();
    }
    if (picketRef.current) {
      pickets.forEach((p, i) => {
        dummy.position.set(p.x, 1.1, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        picketRef.current!.setMatrixAt(i, dummy.matrix);
      });
      picketRef.current.instanceMatrix.needsUpdate = true;
      picketRef.current.computeBoundingSphere();
    }
    if (pierRef.current) {
      piers.forEach((p, i) => {
        dummy.position.set(p.x, 0.85, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pierRef.current!.setMatrixAt(i, dummy.matrix);
      });
      pierRef.current.instanceMatrix.needsUpdate = true;
      pierRef.current.computeBoundingSphere();
    }
    if (trunkRef.current && crownRef.current) {
      trees.forEach((tree, i) => {
        dummy.position.set(tree.x, 1.6 * tree.scale, tree.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(tree.scale, tree.scale, tree.scale);
        dummy.updateMatrix();
        trunkRef.current!.setMatrixAt(i, dummy.matrix);
        dummy.position.set(tree.x, 4.1 * tree.scale, tree.z);
        dummy.scale.set(2.6 * tree.scale, 2.2 * tree.scale, 2.6 * tree.scale);
        dummy.updateMatrix();
        crownRef.current!.setMatrixAt(i, dummy.matrix);
      });
      trunkRef.current.instanceMatrix.needsUpdate = true;
      crownRef.current.instanceMatrix.needsUpdate = true;
      trunkRef.current.computeBoundingSphere();
      crownRef.current.computeBoundingSphere();
    }
  }, [stalls, fences, pickets, piers, trees, dummy]);

  return (
    <group>
      {surfaces.map((surface, index) => (
        <mesh
          key={surface.id}
          rotation-x={-Math.PI / 2}
          position={[surface.x, surface.kind === "paving" ? -0.012 : -0.008, surface.z]}
          receiveShadow
        >
          <planeGeometry args={[surface.width, surface.length]} />
          <meshStandardMaterial map={textures.list[index]} roughness={surface.kind === "parking" ? 0.88 : 1} />
        </mesh>
      ))}

      <instancedMesh ref={stallMesh} args={[undefined, undefined, Math.max(1, stalls.length)]} material={paintMat}>
        <planeGeometry args={[0.1, 4.6]} />
      </instancedMesh>

      <instancedMesh ref={stoneRef} args={[undefined, undefined, Math.max(1, fences.length)]} material={fenceStone} castShadow receiveShadow>
        <boxGeometry args={[0.34, 0.64, 1]} />
      </instancedMesh>
      <instancedMesh ref={railRef} args={[undefined, undefined, Math.max(1, fences.length)]} material={fenceRail} castShadow>
        <boxGeometry args={[0.07, 0.07, 1]} />
      </instancedMesh>
      <instancedMesh ref={picketRef} args={[undefined, undefined, Math.max(1, pickets.length)]} material={fenceRail}>
        <boxGeometry args={[0.035, 0.96, 0.035]} />
      </instancedMesh>
      <instancedMesh ref={pierRef} args={[undefined, undefined, Math.max(1, piers.length)]} material={fenceStone} castShadow receiveShadow>
        <boxGeometry args={[0.42, 1.7, 0.42]} />
      </instancedMesh>

      <instancedMesh ref={trunkRef} args={[undefined, undefined, Math.max(1, trees.length)]} material={trunkMat} castShadow>
        <cylinderGeometry args={[0.22, 0.32, 3.2, 7]} />
      </instancedMesh>
      <instancedMesh ref={crownRef} args={[undefined, undefined, Math.max(1, trees.length)]} material={leafMat} castShadow>
        <icosahedronGeometry args={[1, 1]} />
      </instancedMesh>
    </group>
  );
}
