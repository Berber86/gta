import { useRef, useEffect } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { CarModelHandle } from "./CarModel";
import { PlayerVehicle } from "./PlayerVehicle";
import { TireEffects } from "./vehicles/TireEffects";
import { car, input, useGame } from "./store";
import { traffic } from "./Traffic";
import { isDriveable } from "./world";
import { EXIT_CAR_MAX_SPEED } from "./player/walkSimulation";
import { useNavigation } from "./navigation/store";
import { useSettings } from "./settings/store";
import { cameraDistance } from "./settings/preferences";
import { recordDriving, recordImpact } from "./telemetry/store";
import { soundEngine } from "./audio/soundEngine";
import { isCarHornAlertActive } from "./cityLife/pedestrianProximity";

const MAX_SPEED = 52; // m/s (~187 km/h)

const camTarget = new THREE.Vector3();
const lookTarget = new THREE.Vector3();

/**
 * The shadow rig lives in Scene (ShadowFollow); this component only drives the
 * camera and the input. It used to move the sun as well, which fought the rig and
 * made the shadow edges crawl.
 */
export function PlayerCar({ headlights = true }: { headlights?: boolean }) {
  const model = useRef<CarModelHandle>(null);
  const root = useRef<THREE.Group>(null);
  const { camera } = useThree();
  const speedTimer = useRef(0);
  const shake = useRef(0);
  const navigationTimer = useRef(0);
  const vehicleColor = useSettings((s) => s.preferences.vehicleColor);

  useEffect(() => {
    camera.position.set(car.x, 3, car.z + 8);
  }, [camera]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const st = useGame.getState();
    const isDrivingMode = st.playerMode === "driving";
    const playing = st.phase === "playing" && !st.paused && isDrivingMode;
    const preferences = useSettings.getState().preferences;

    // ---- input smoothing
    const steerIn = isDrivingMode ? (input.left ? 1 : input.right ? -1 : input.steer) : 0;
    const throttle = isDrivingMode ? (input.gas ? 1 : input.throttle) : 0;
    const brake = isDrivingMode ? (input.stop ? 1 : input.brake) : 0;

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
      if (isDriveable(nextX, nextZ, st.worldScope)) {
        car.x = nextX;
        car.z = nextZ;
      } else {
        // Slide along the edge instead of trapping the player in a building.
        if (isDriveable(nextX, car.z, st.worldScope)) car.x = nextX;
        if (isDriveable(car.x, nextZ, st.worldScope)) car.z = nextZ;
        if (Math.abs(car.speed) > 3 && car.hitCooldown <= 0) {
          st.addDamage(Math.min(4, Math.abs(car.speed) * 0.12));
          recordImpact();
          soundEngine.playImpact(Math.min(0.85, Math.abs(car.speed) / 22));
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
            soundEngine.playImpact(Math.min(1, 0.35 + rel / 28));
            car.speed *= 0.35;
            const pushedX = car.x - Math.sign(dx || 1) * 0.6;
            if (isDriveable(pushedX, car.z, st.worldScope)) car.x = pushedX;
            car.heading += -Math.sign(dx || 1) * 0.15;
            t.speed = Math.max(4, t.speed * 0.6);
            car.hitCooldown = 0.7;
            shake.current = 0.8;
            break;
          }
        }
      }

      recordDriving({ x: car.x, z: car.z }, Math.abs(car.speed) * 3.6, dt);
      navigationTimer.current += dt;
      if (navigationTimer.current >= 0.5) {
        navigationTimer.current = 0;
        useNavigation.getState().updatePosition({ x: car.x, z: car.z }, st.worldScope);
      }
      const canExit = Math.abs(car.speed) <= EXIT_CAR_MAX_SPEED;
      speedTimer.current += dt;
      if (speedTimer.current > 0.12 || canExit !== st.canExitCar) {
        speedTimer.current = 0;
        st.updateDriving(Math.round(Math.abs(car.speed) * 3.6), car.x, car.z, car.heading, canExit);
      }
    } else if (st.phase === "menu") {
      car.speed = THREE.MathUtils.damp(car.speed, 0, 2, dt);
      car.x += -Math.sin(car.heading) * car.speed * dt;
      car.z += -Math.cos(car.heading) * car.speed * dt;
    } else if (!isDrivingMode) {
      car.speed = THREE.MathUtils.damp(car.speed, 0, 8, dt);
    }

    // ---- visuals
    car.steerVis = THREE.MathUtils.damp(car.steerVis, isDrivingMode ? steerIn * 0.45 : car.steerVis, 10, dt);
    car.wheelSpin += (car.speed / 0.34) * dt;
    const g = root.current;
    if (g) {
      g.position.set(car.x, 0, car.z);
      g.rotation.y = car.heading;
      g.rotation.z = THREE.MathUtils.damp(g.rotation.z, isDrivingMode ? -steerIn * Math.min(Math.abs(car.speed) / MAX_SPEED, 1) * 0.06 : 0, 6, dt);
      g.rotation.x = THREE.MathUtils.damp(g.rotation.x, isDrivingMode ? -(throttle - brake) * 0.012 * Math.min(1, Math.abs(car.speed) / 8 + 0.3) : 0, 5, dt);
    }
    model.current?.setWheels(car.wheelSpin, car.steerVis);
    model.current?.setBrake(isDrivingMode && brake > 0 && car.speed > 0.5);
    model.current?.setReverse?.(isDrivingMode && (car.speed < -0.5 || (brake > 0 && car.speed <= 0.5)));
    const isBoating = st.playerMode === "boating";
    const blinkOn = isDrivingMode && Math.abs(steerIn) > 0.32 && Math.sin(performance.now() * 0.011) > 0;
    model.current?.setTurnSignal?.(blinkOn ? (steerIn > 0 ? 1 : -1) : 0);
    model.current?.setHighBeam?.(isDrivingMode && isCarHornAlertActive());
    if (!isBoating) {
      soundEngine.updateFrame({
        active: st.phase === "playing" && !st.paused,
        driving: isDrivingMode,
        speedAbs: Math.abs(car.speed),
        throttle,
        braking: brake > 0 && car.speed > 0.5,
        steeringAbs: Math.abs(steerIn),
        raining: preferences.weather === "rain",
      });
    }

    if (!isDrivingMode) return;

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
    lookTarget.set(car.x + fwdX * 8, 1.1, car.z + fwdZ * 8);
    camera.lookAt(lookTarget);
    const cam = camera as THREE.PerspectiveCamera;
    const targetFov = 58 + speedF * 18;
    if (Math.abs(cam.fov - targetFov) > 0.05) {
      cam.fov = THREE.MathUtils.damp(cam.fov, targetFov, 3, dt);
      cam.updateProjectionMatrix();
    }

    // The shadow rig (ShadowFollow in Scene) is the only thing moving the sun; a
    // second mover here made the shadow edges crawl against each other.
  });

  return (
    <>
      <group ref={root}>
        <PlayerVehicle ref={model} color={vehicleColor} allowHeadlights={headlights} />
      </group>
      <TireEffects />
    </>
  );
}
