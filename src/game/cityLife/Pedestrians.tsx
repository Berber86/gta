import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { car, useGame } from "../store";
import { BODY_PARTS, bodyPartColor, bodyPartPose, type BodyPart } from "./appearance";
import { createPedestrians, nearestPedestrians, pedestrianPosition, type Pedestrian } from "./pedestrians";
import { useQuality } from "../performance/QualityContext";

const MAX_VISIBLE = 40;
const VISIBILITY_RADIUS = 115;
const walker = new THREE.Object3D();
const part = new THREE.Object3D();
const color = new THREE.Color();
const worldMatrix = new THREE.Matrix4();

export function Pedestrians() {
  const quality = useQuality();
  const maxVisible = Math.min(MAX_VISIBLE, quality.pedestrians);
  const people = useMemo(() => createPedestrians(), []);
  const meshes = useRef<Partial<Record<BodyPart, THREE.InstancedMesh>>>({});
  const elapsed = useRef(0);
  const refresh = useRef(1);
  const visible = useRef<Pedestrian[]>([]);
  useLayoutEffect(() => {
    for (const key of BODY_PARTS) {
      const mesh = meshes.current[key];
      if (mesh) mesh.count = 0;
    }
  }, []);
  useFrame((_, delta) => {
    if (!useGame.getState().paused) elapsed.current += Math.min(delta, 0.05);
    refresh.current += delta;
    if (refresh.current >= 0.4) {
      refresh.current = 0;
      visible.current = nearestPedestrians(people, elapsed.current, car.x, car.z, VISIBILITY_RADIUS, maxVisible);
    }
    visible.current.forEach((person, index) => {
      const pos = pedestrianPosition(person, elapsed.current);
      walker.position.set(pos.x, 0.15, pos.z);
      walker.rotation.set(0, pos.direction === 1 ? 0 : Math.PI, 0);
      walker.scale.set(1, 1, 1);
      walker.updateMatrix();
      for (const key of BODY_PARTS) {
        const mesh = meshes.current[key];
        if (!mesh) continue;
        const pose = bodyPartPose(key, person, pos.gait);
        part.position.set(...pose.position);
        part.scale.set(...pose.scale);
        part.rotation.set(pose.rotationX, 0, pose.rotationZ);
        part.updateMatrix();
        mesh.setMatrixAt(index, worldMatrix.multiplyMatrices(walker.matrix, part.matrix));
        color.set(bodyPartColor(person, key));
        mesh.setColorAt(index, color);
      }
    });
    for (const key of BODY_PARTS) {
      const mesh = meshes.current[key];
      if (!mesh) continue;
      mesh.count = visible.current.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  });
  return <group>
    {BODY_PARTS.map((key) => <instancedMesh
      key={key}
      ref={(mesh) => { if (mesh) meshes.current[key] = mesh; else delete meshes.current[key]; }}
      args={[undefined, undefined, maxVisible]}
      frustumCulled={false}
    >
      {key === "torso" ? <cylinderGeometry args={[0.5, 0.4, 1, 8]} /> :
       key === "hips" ? <sphereGeometry args={[0.5, 8, 6]} /> :
       key === "leftShoe" || key === "rightShoe" ? <boxGeometry args={[1, 1, 1]} /> :
       key === "head" || key === "hair" || key.endsWith("Hand") ? <sphereGeometry args={[0.5, 10, 8]} /> :
       <cylinderGeometry args={[0.5, 0.42, 1, 7]} />}
      <meshStandardMaterial color="#ffffff" roughness={0.92} />
    </instancedMesh>)}
  </group>;
}
