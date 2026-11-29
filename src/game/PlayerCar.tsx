import { useRef, useEffect } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { CarModelHandle } from "./CarModel";
import { PlayerVehicle } from "./PlayerVehicle";
import { car, input, playerFocus, useGame } from "./store";
import { canExitPlayerCar } from "./onFoot";
import { traffic } from "./Traffic";
import { isDriveable } from "./world";
import { useNavigation } from "./navigation/store";
import { useSettings } from "./settings/store";
import { cameraDistance } from "./settings/preferences";
import { recordDriving, recordImpact } from "./telemetry/store";

const MAX_SPEED = 52; // m/s (~187 km/h)

const camTarget = new THREE.Vector3();
const desiredLook = new THREE.Vector3();
export const sharedCameraLook = new THREE.Vector3(1.75, 1.1, -8);

/**
 * The shadow rig lives in Scene (ShadowFollow); this component only drives the
 * camera and the input while in driving mode, and keeps our parked vehicle in
 * the world while exploring on foot.
 */
export function PlayerCar({ headlights = true }: { headlights?: boolean }) {
  const model = useRef<CarModelHandle>(null);
  const root = useRef<THREE.Group>(null);
  const { camera } = useThree();
  const speedTimer = useRef(0);
  const shake = useRef(0);
  const navigationTimer = useRef(0);
  const prevCanExit = useRef(true);
  const vehicleColor = useSettings((s) => s.preferences.vehicleColor);

  useEffect(() => {
    camera.position.set(car.x, 3, car.z + 8);
  }, [camera]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const st = useGame.getState();
    const onFoot = st.mode === "walking";
    const playing = st.phase === "playing" && !st.paused;
    const preferences = useSettings.getState().preferences;

    if (onFoot) {
      // Unoccupied car engages parking brake and stays parked where we left it.
      if (playing && Math.abs(car.speed) > 0.01) {
        car.speed = THREE.MathUtils.damp(car.speed, 0, 8, dt);
        if (Math.abs(car.speed) < 0.03) car.speed = 0;
        const nextX = car.x - Math.sin(car.heading) * car.speed * dt;
        const nextZ = car.z - Math.cos(car.heading) * car.speed * dt;
        if (isDriveable(nextX, nextZ)) {
          car.x = nextX;
          car.z = nextZ;
        } else {
          car.speed = 0;
        }
      }
      car.steerVis = THREE.MathUtils.damp(car.steerVis, 0, 8, dt);
      car.wheelSpin += (car.speed / 0.34) * dt;
      const g = root.current;
      if (g) {
        g.position.set(car.x, 0, car.z);
        g.rotation.y = car.heading;
        g.rotation.z = THREE.MathUtils.damp(g.rotation.z, 0, 6, dt);
        g.rotation.x = THREE.MathUtils.damp(g.rotation.x, 0, 6, dt);
      }
      model.current?.setWheels(car.wheelSpin, car.steerVis);
      model.current?.setBrake(false);
      return;
    }

    // ---- input smoothing
    const steerIn = input.left ? 1 : input.right ? -1 : input.steer;
    const throttle = input.gas ? 1 : input.throttle;
    const brake = input.stop ? 1 : input.brake;

    if (playing) {
      // ---- longitudinal
      const sp = car.speed;
      let acc = 0;
      if (throttle > 0) acc += throttle * (sp < 0 ? 20 : 13 * (1 - (sp / MAX_SPEED) * 0.75));
      if (brake > 0) acc -= brake * (sp > 0.5 ? 24 : sp > -0.5 ? 10 : 0);
      if (brake > 0 && sp <= 0.5) acc -= brake * 6; // reverse
      acc -= sp * Math.abs(sp) * 0.005 + Math.sign(sp) * 0.7;
      car.speed = THREE.MathUtils.clamp(sp + acc * dt, -10, MAX_SPEED);
      if (Math.abs(car.speed) < 0.05 && throttle === 0 && brake === 0) car.speed = 0;

      // ---- steering
      const speedAbs = Math.abs(car.speed);
      const grip = THREE.MathUtils.clamp(speedAbs * 0.09, 0, 1.5) * (1 - 0.55 * (speedAbs / MAX_SPEED));
      car.heading += steerIn * grip * preferences.steering * dt * Math.sign(car.speed || 1);
      // Heading remains where the player steers; no lane auto-centering.
      car.heading = THREE.MathUtils.euclideanModulo(car.heading + Math.PI, Math.PI * 2) - Math.PI;

      const nextX = car.x - Math.sin(car.heading) * car.speed * dt;
      const nextZ = car.z - Math.cos(car.heading) * car.speed * dt;
      if (isDriveable(nextX, nextZ)) {
        car.x = nextX;
        car.z = nextZ;
      } else {
        // Slide along the edge instead of trapping the player in a building.
        if (isDriveable(nextX, car.z)) car.x = nextX;
        if (isDriveable(car.x, nextZ)) car.z = nextZ;
        if (Math.abs(car.speed) > 3 && car.hitCooldown <= 0) {
          st.addDamage(Math.min(4, Math.abs(car.speed) * 0.12));
          recordImpact();
          shake.current = 0.25;
          car.hitCooldown = 0.5;
        }
        car.speed *= Math.exp(-5 * dt);
      }

      // ---- traffic collisions
      car.hitCooldown = Math.max(0, car.hitCooldown - dt);
      if (car.hitCooldown <= 0) {
        for (const t of traffic) {
          const dx = t.x - car.x;
          const dz = t.z - car.z;
          if (Math.abs(dx) < (t.axis === "x" ? 4.4 : 1.9) && Math.abs(dz) < (t.axis === "x" ? 1.9 : 4.4)) {
            const playerVX = -Math.sin(car.heading) * car.speed;
            const playerVZ = -Math.cos(car.heading) * car.speed;
            const rel = Math.hypot(playerVX - (t.axis === "x" ? t.dir * t.speed : 0), playerVZ - (t.axis === "z" ? t.dir * t.speed : 0));
            st.addDamage(6 + rel * 0.7);
            recordImpact();
            car.speed *= 0.35;
            const pushedX = car.x - Math.sign(dx || 1) * 0.6;
            if (isDriveable(pushedX, car.z)) car.x = pushedX;
            car.heading += -Math.sign(dx || 1) * 0.15;
            t.speed = Math.max(4, t.speed * 0.6);
            car.hitCooldown = 0.7;
            shake.current = 0.8;
            break;
          }
        }
      }

      playerFocus.x = car.x;
      playerFocus.z = car.z;
      playerFocus.heading = car.heading;

      recordDriving({ x: car.x, z: car.z }, Math.abs(car.speed) * 3.6, dt);
      navigationTimer.current += dt;
      if (navigationTimer.current >= 0.5) {
        navigationTimer.current = 0;
        useNavigation.getState().updatePosition({ x: car.x, z: car.z });
      }
      const canExit = canExitPlayerCar(car);
      speedTimer.current += dt;
      if (speedTimer.current > 0.12 || canExit !== prevCanExit.current) {
        speedTimer.current = 0;
        prevCanExit.current = canExit;
        st.updateDriving(Math.round(Math.abs(car.speed) * 3.6), car.x, car.z, car.heading, canExit);
      }
    } else if (st.phase === "menu") {
      car.speed = THREE.MathUtils.damp(car.speed, 0, 2, dt);
      car.x += -Math.sin(car.heading) * car.speed * dt;
      car.z += -Math.cos(car.heading) * car.speed * dt;
      playerFocus.x = car.x;
      playerFocus.z = car.z;
      playerFocus.heading = car.heading;
    }

    // ---- visuals
    car.steerVis = THREE.MathUtils.damp(car.steerVis, steerIn * 0.45, 10, dt);
    car.wheelSpin += (car.speed / 0.34) * dt;
    const g = root.current;
    if (g) {
      g.position.set(car.x, 0, car.z);
      g.rotation.y = car.heading;
      g.rotation.z = THREE.MathUtils.damp(g.rotation.z, -steerIn * Math.min(Math.abs(car.speed) / MAX_SPEED, 1) * 0.06, 6, dt);
      g.rotation.x = THREE.MathUtils.damp(g.rotation.x, -(throttle - brake) * 0.012 * Math.min(1, Math.abs(car.speed) / 8 + 0.3), 5, dt);
    }
    model.current?.setWheels(car.wheelSpin, car.steerVis);
    model.current?.setBrake(brake > 0 && car.speed > 0.5);

    // ---- chase camera
    const fwdX = -Math.sin(car.heading);
    const fwdZ = -Math.cos(car.heading);
    const speedF = Math.min(Math.abs(car.speed) / MAX_SPEED, 1);
    const dist = cameraDistance(preferences.camera) + speedF * 2.2;
    camTarget.set(car.x - fwdX * dist, 2.7 + speedF * 0.4, car.z - fwdZ * dist);
    shake.current = Math.max(0, shake.current - dt * 2);
    const k = 1 - Math.exp(-dt * 4.5);
    camera.position.lerp(camTarget, k);
    if (shake.current > 0) {
      camera.position.x += (Math.random() - 0.5) * shake.current * 0.3;
      camera.position.y += (Math.random() - 0.5) * shake.current * 0.2;
    }
    desiredLook.set(car.x + fwdX * 8, 1.1, car.z + fwdZ * 8);
    sharedCameraLook.lerp(desiredLook, 1 - Math.exp(-dt * 10));
    camera.lookAt(sharedCameraLook);
    const cam = camera as THREE.PerspectiveCamera;
    const targetFov = 58 + speedF * 18;
    if (Math.abs(cam.fov - targetFov) > 0.05) {
      cam.fov = THREE.MathUtils.damp(cam.fov, targetFov, 3, dt);
      cam.updateProjectionMatrix();
    }
  });

  return (
    <group ref={root}>
      <PlayerVehicle ref={model} color={vehicleColor} allowHeadlights={headlights} />
    </group>
  );
}
