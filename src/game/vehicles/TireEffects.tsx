import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { car, input, useGame } from "../store";
import { getVehicleGlowTexture } from "./vehicleGlow";

const POOL_SIZE = 28;

interface Puff {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  scale: number;
}

/**
 * Zero-allocation instanced tire smoke & brake dust emitter trailing the player's
 * rear wheels during hard braking or high-speed cornering.
 */
export function TireEffects() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const texture = useMemo(() => getVehicleGlowTexture(), []);
  const spawnAccum = useRef(0);
  const cursor = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);

  const pool = useMemo<Puff[]>(
    () =>
      Array.from({ length: POOL_SIZE }, () => ({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 0.6,
        scale: 0.4,
      })),
    [],
  );

  useFrame(({ camera }, rawDt) => {
    const inst = mesh.current;
    if (!inst) return;
    const state = useGame.getState();
    const dt = state.paused ? 0 : Math.min(rawDt, 0.05);

    if (dt > 0 && state.phase === "playing" && state.playerMode === "driving") {
      const brakingHard = (input.stop || input.brake > 0.35) && car.speed > 7;
      const drifting = Math.abs(input.left ? 1 : input.right ? -1 : input.steer) > 0.65 && Math.abs(car.speed) > 15;
      if (brakingHard || drifting) {
        spawnAccum.current += dt * (brakingHard ? 24 : 16);
        const fwdX = -Math.sin(car.heading);
        const fwdZ = -Math.cos(car.heading);
        const rightX = Math.cos(car.heading);
        const rightZ = -Math.sin(car.heading);
        while (spawnAccum.current >= 1) {
          spawnAccum.current -= 1;
          for (const side of [-0.82, 0.82]) {
            const p = pool[cursor.current];
            cursor.current = (cursor.current + 1) % POOL_SIZE;
            p.active = true;
            p.x = car.x - fwdX * 1.48 + rightX * side + (Math.random() - 0.5) * 0.14;
            p.y = 0.14;
            p.z = car.z - fwdZ * 1.48 + rightZ * side + (Math.random() - 0.5) * 0.14;
            p.vx = -fwdX * 1.4 + (Math.random() - 0.5) * 0.9;
            p.vy = 0.55 + Math.random() * 0.45;
            p.vz = -fwdZ * 1.4 + (Math.random() - 0.5) * 0.9;
            p.age = 0;
            p.life = 0.48 + Math.random() * 0.25;
            p.scale = 0.42 + Math.random() * 0.24;
          }
        }
      } else {
        spawnAccum.current = 0;
      }
    }

    for (let i = 0; i < POOL_SIZE; i++) {
      const p = pool[i];
      if (!p.active) {
        dummy.position.set(0, -50, 0);
        dummy.scale.setScalar(0.0001);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        continue;
      }
      if (dt > 0) {
        p.age += dt;
        if (p.age >= p.life) {
          p.active = false;
          dummy.position.set(0, -50, 0);
          dummy.scale.setScalar(0.0001);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vx *= Math.exp(-3 * dt);
        p.vz *= Math.exp(-3 * dt);
      }

      const t = p.age / p.life;
      const size = p.scale * (0.7 + t * 2.1);
      dummy.position.set(p.x, p.y, p.z);
      dummy.quaternion.copy(camera.quaternion);
      dummy.scale.set(size, size * 0.8, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      const fade = (1 - t) * 0.45;
      color.setRGB(0.84 * fade + 0.15, 0.82 * fade + 0.15, 0.8 * fade + 0.15);
      inst.setColorAt(i, color);
    }

    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  });

  if (!texture) return null;

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, POOL_SIZE]} frustumCulled={false} renderOrder={4}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial
        map={texture}
        transparent
        opacity={0.42}
        depthWrite={false}
        color="#dfd8cf"
      />
    </instancedMesh>
  );
}
