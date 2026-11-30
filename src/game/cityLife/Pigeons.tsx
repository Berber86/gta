import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { createPigeons, pigeonPose } from "./pigeons";
import { pigeonBodyGeometry, pigeonWingGeometry } from "./pigeonGeometry";
import type { WorldScope } from "../world";

const bodyMaterial = () => new THREE.MeshStandardMaterial({
  color: "#cfd6d8",
  roughness: 0.82,
  metalness: 0.02,
  vertexColors: false,
});

/**
 * Ground flock plus the flutter layer. The whole thing is three instanced meshes
 * and one clock: nothing here allocates per frame.
 */
export function Pigeons({ scope = "full" }: { scope?: WorldScope }) {
  const birds = useMemo(() => createPigeons(5107, scope), [scope]);
  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const wingLeftRef = useRef<THREE.InstancedMesh>(null);
  const wingRightRef = useRef<THREE.InstancedMesh>(null);
  const body = useMemo(pigeonBodyGeometry, []);
  const leftWing = useMemo(() => pigeonWingGeometry(1), []);
  const rightWing = useMemo(() => pigeonWingGeometry(-1), []);
  const materials = useMemo(() => ({
    body: bodyMaterial(),
    wing: new THREE.MeshStandardMaterial({ color: "#9aa5a9", roughness: 0.78, side: THREE.DoubleSide }),
  }), []);
  useEffect(() => () => {
    body.dispose();
    leftWing.dispose();
    rightWing.dispose();
    materials.body.dispose();
    materials.wing.dispose();
  }, [body, leftWing, rightWing, materials]);

  useLayoutEffect(() => {
    const mesh = bodyRef.current;
    if (!mesh || birds.length === 0) return;
    const colour = new THREE.Color();
    birds.forEach((bird, index) => {
      colour.setScalar(bird.tint);
      mesh.setColorAt(index, colour);
    });
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [birds]);

  const scratch = useMemo(() => ({
    transform: new THREE.Object3D(),
    base: new THREE.Matrix4(),
    left: new THREE.Matrix4(),
    right: new THREE.Matrix4(),
    flap: new THREE.Matrix4(),
    scale: new THREE.Matrix4(),
    position: new THREE.Vector3(),
    euler: new THREE.Euler(0, 0, 0, "YXZ"),
  }), []);

  useFrame(({ clock }) => {
    const elapsed = clock.getElapsedTime();
    const bodyMesh = bodyRef.current;
    const leftMesh = wingLeftRef.current;
    const rightMesh = wingRightRef.current;
    if (!bodyMesh) return;
    const { transform, base, left, right, flap: flapRotation, scale, position, euler } = scratch;
    let flying = 0;
    birds.forEach((bird, index) => {
      const pose = pigeonPose(bird, elapsed);
      transform.position.set(pose.x, pose.y, pose.z);
      transform.rotation.set(pose.pitch, pose.yaw, 0);
      transform.scale.setScalar(bird.scale);
      transform.updateMatrix();
      bodyMesh.setMatrixAt(index, transform.matrix);

      if (!leftMesh || !rightMesh) return;
      if (!pose.flying) return;
      // Shoulder height on the body, then a flap about the local forward axis.
      position.set(pose.x, pose.y + 0.13 * bird.scale, pose.z);
      euler.set(pose.pitch, pose.yaw, 0);
      base.makeRotationFromEuler(euler);
      base.setPosition(position);
      scale.makeScale(bird.scale, bird.scale, bird.scale);
      base.multiply(scale);
      const angle = 1.15 * (0.15 + pose.wing * 0.85);

      left.copy(base).multiply(flapRotation.makeRotationZ(angle));
      right.copy(base).multiply(flapRotation.makeRotationZ(-angle));
      leftMesh.setMatrixAt(flying, left);
      rightMesh.setMatrixAt(flying, right);
      flying += 1;
    });
    bodyMesh.instanceMatrix.needsUpdate = true;
    bodyMesh.computeBoundingSphere();
    for (const mesh of [leftMesh, rightMesh]) {
      if (!mesh) continue;
      mesh.count = flying;
      mesh.instanceMatrix.needsUpdate = true;
    }
  });

  return <group>
    <instancedMesh ref={bodyRef} args={[body, materials.body, Math.max(1, birds.length)]} castShadow receiveShadow frustumCulled={false} />
    <instancedMesh ref={wingLeftRef} args={[leftWing, materials.wing, Math.max(1, birds.length)]} frustumCulled={false} />
    <instancedMesh ref={wingRightRef} args={[rightWing, materials.wing, Math.max(1, birds.length)]} frustumCulled={false} />
  </group>;
}

