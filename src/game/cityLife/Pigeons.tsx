import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { createPigeons, pigeonPose } from "./pigeons";
import { pigeonBodyGeometry, pigeonWingGeometry } from "./pigeonGeometry";
import { car, player, useGame } from "../store";
import { useQuality } from "../performance/QualityContext";
import { isCarHornAlertActive } from "./pedestrianProximity";
import type { WorldScope } from "../world";

const bodyMaterial = () => new THREE.MeshStandardMaterial({
  color: "#ffffff",
  roughness: 0.74,
  metalness: 0.04,
  vertexColors: true,
});

/**
 * Ground flock plus the flutter layer. The whole thing is three instanced meshes
 * and one clock: nothing here allocates per frame.
 */
export function Pigeons({ scope = "full" }: { scope?: WorldScope }) {
  const high = useQuality().tier === "high";
  const birds = useMemo(() => createPigeons(5107, scope), [scope]);
  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const wingLeftRef = useRef<THREE.InstancedMesh>(null);
  const wingRightRef = useRef<THREE.InstancedMesh>(null);
  const body = useMemo(pigeonBodyGeometry, []);
  const leftWing = useMemo(() => pigeonWingGeometry(1), []);
  const rightWing = useMemo(() => pigeonWingGeometry(-1), []);
  const materials = useMemo(() => ({
    body: bodyMaterial(),
    wing: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.76, metalness: 0.05, vertexColors: true, side: THREE.DoubleSide }),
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

  // Each bird remembers when it was last put up and which way it went.
  const startle = useMemo(() => ({
    until: new Float32Array(birds.length),
    dirX: new Float32Array(birds.length),
    dirZ: new Float32Array(birds.length),
  }), [birds]);

  const elapsedRef = useRef(0);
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

  useFrame((_, rawDt) => {
    const game = useGame.getState();
    if (!game.paused) elapsedRef.current += Math.min(rawDt, 0.05);
    const elapsed = elapsedRef.current;
    // A pigeon's whole job in a city is to get out of the way. A car at speed
    // or a tapped horn flushes the flock from further off than someone on foot.
    const walking = game.playerMode === "walking";
    const focus = walking ? player : car;
    const hornFlush = !walking && game.phase === "playing" && isCarHornAlertActive();
    const moving = walking ? Math.abs(player.speed) > 0.4 : Math.abs(car.speed) > 0.8 || hornFlush;
    const reach = hornFlush ? 15.5 : walking ? 2.6 : 3.2 + Math.min(4, Math.abs(car.speed) * 0.55);
    const bodyMesh = bodyRef.current;
    const leftMesh = wingLeftRef.current;
    const rightMesh = wingRightRef.current;
    if (!bodyMesh) return;
    const { transform, base, left, right, flap: flapRotation, scale, position, euler } = scratch;
    let flying = 0;
    birds.forEach((bird, index) => {
      const pose = pigeonPose(bird, elapsed);
      const away = Math.hypot(bird.x - focus.x, bird.z - focus.z);
      if (away < reach && (moving || away < 1.5)) {
        // Retreat directly away from whatever is coming at it.
        const scale = 1 / Math.max(0.2, away);
        startle.dirX[index] = (bird.x - focus.x) * scale;
        startle.dirZ[index] = (bird.z - focus.z) * scale;
        startle.until[index] = Math.max(startle.until[index], elapsed + 1.25);
      }
      const fleeLeft = startle.until[index] - elapsed;
      if (fleeLeft > 0) {
        const progress = 1 - fleeLeft / 1.25;
        const arc = Math.sin(Math.PI * Math.min(1, progress));
        pose.flying = true;
        pose.wing = Math.abs(Math.sin(elapsed * 30 + bird.phase));
        pose.y = bird.ground + arc * 0.55;
        pose.x = bird.x + startle.dirX[index] * arc * 1.7;
        pose.z = bird.z + startle.dirZ[index] * arc * 1.7;
        pose.yaw = Math.atan2(-startle.dirX[index], -startle.dirZ[index]);
        if (progress > 0.99) {
          // Land where the hop put it, inside its own stretch of paving.
          bird.x = Math.max(bird.bounds.minX, Math.min(bird.bounds.maxX, bird.x + startle.dirX[index] * 1.7));
          bird.z = Math.max(bird.bounds.minZ, Math.min(bird.bounds.maxZ, bird.z + startle.dirZ[index] * 1.7));
          bird.yaw = pose.yaw;
          startle.until[index] = 0;
        }
      }
      transform.position.set(pose.x, pose.y, pose.z);
      transform.rotation.set(pose.pitch, pose.yaw, 0);
      transform.scale.setScalar(bird.scale);
      transform.updateMatrix();
      bodyMesh.setMatrixAt(index, transform.matrix);

      if (!leftMesh || !rightMesh) return;
      if (!pose.flying) return;
      // Shoulder height on the body, then a flap about the local forward axis.
      position.set(pose.x, pose.y + 0.17 * bird.scale, pose.z);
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
    <instancedMesh ref={bodyRef} args={[body, materials.body, Math.max(1, birds.length)]} castShadow={high} receiveShadow={high} frustumCulled={false} />
    <instancedMesh ref={wingLeftRef} args={[leftWing, materials.wing, Math.max(1, birds.length)]} frustumCulled={false} />
    <instancedMesh ref={wingRightRef} args={[rightWing, materials.wing, Math.max(1, birds.length)]} frustumCulled={false} />
  </group>;
}

