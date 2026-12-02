import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { boat, input, useGame } from "./store";
import { isInsideEmeraldLakeBoatRegion } from "./composition/countryside";
import { findBoatExitPosition } from "./player/walkable";
import { EXIT_BOAT_MAX_SPEED } from "./player/walkSimulation";
import { useNavigation } from "./navigation/store";
import { useSettings } from "./settings/store";
import { recordDriving } from "./telemetry/store";
import { soundEngine } from "./audio/soundEngine";
import { MotorboatModel, MOTORBOAT_LENGTH } from "./composition/LakeBoats";

const MAX_SPEED = 13.5; // m/s (~26 knots)
const MAX_REVERSE = -4.5;

const camTarget = new THREE.Vector3();
const lookTarget = new THREE.Vector3();
const DOCK_CLEAT = new THREE.Vector3(296.6, 0.52, -337.88);
const GROW = new THREE.Vector3(0, 1, 0);
const _ropeDir = new THREE.Vector3();
const _ropeY = new THREE.Vector3();
const _ropeZ = new THREE.Vector3();
const _ropeMat = new THREE.Matrix4();

function makeWakeTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, "rgba(255,255,255,0.9)");
  g.addColorStop(0.5, "rgba(255,255,255,0.45)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * The playable outboard motorboat. Always rendered (it sits at its mooring even
 * when the player is elsewhere), but physics and the chase camera only run in
 * `"boating"` mode. Water-only movement: the hull slides along the lake
 * boundary, and boarding/leaving is handled by the shared vehicle toggle (F).
 */
export function PlayerBoat() {
  const root = useRef<THREE.Group>(null);
  const wakeRef = useRef<THREE.Mesh>(null);
  const wakeMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const wakeTex = useMemo(() => makeWakeTexture(), []);
  const { camera } = useThree();
  const shake = useRef(0);
  const speedTimer = useRef(0);
  const navigationTimer = useRef(0);
  const exitSpotTimer = useRef(1);
  const exitSpotOk = useRef(true);
  const ropeRef = useRef<THREE.Group>(null);
  const bobPhase = useRef(Math.random() * Math.PI * 2);
  // Sagging dock line: a gentle catenary drawn once, stretched between the
  // cleat and the bow each frame (hidden once the line is effectively cast off).
  const ropeGeometry = useMemo(() => {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.5, -0.30, 0),
      new THREE.Vector3(1, 0, 0),
    );
    return new THREE.TubeGeometry(curve, 20, 0.023, 6, false);
  }, []);
  const worldScope = useGame((s) => s.worldScope);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const st = useGame.getState();
    const isBoating = st.playerMode === "boating";
    const playing = st.phase === "playing" && !st.paused && isBoating;
    const t = clock.elapsedTime;

    const steerIn = isBoating ? (input.left ? 1 : input.right ? -1 : input.steer) : 0;
    const throttle = isBoating ? (input.gas ? 1 : input.throttle) : 0;
    const brake = isBoating ? (input.stop ? 1 : input.brake) : 0;

    if (playing) {
      // ---- longitudinal: hull accelerate / water drag
      const sp = boat.speed;
      let acc = 0;
      if (throttle > 0) acc += throttle * (sp < 0 ? 9 : 6.4 * (1 - (sp / MAX_SPEED) * 0.78));
      if (brake > 0) acc -= brake * (sp > 0.5 ? 7.5 : sp > -0.5 ? 3.4 : 0);
      acc -= sp * Math.abs(sp) * 0.055 + Math.sign(sp) * 0.28;
      boat.speed = THREE.MathUtils.clamp(sp + acc * dt, MAX_REVERSE, MAX_SPEED);
      if (Math.abs(boat.speed) < 0.08 && throttle === 0 && brake === 0) boat.speed = 0;

      // ---- steering: bite only with way on the hull, like a real outboard
      const speedAbs = Math.abs(boat.speed);
      const steerAuthority = THREE.MathUtils.clamp(speedAbs * 0.42, 0, 1.5) * (1 - 0.42 * (speedAbs / MAX_SPEED));
      boat.heading += steerIn * steerAuthority * 1.05 * dt * Math.sign(boat.speed || 1);
      boat.heading = THREE.MathUtils.euclideanModulo(boat.heading + Math.PI, Math.PI * 2) - Math.PI;

      const BOAT_RADIUS = 1.35;
      const nextX = boat.x - Math.sin(boat.heading) * boat.speed * dt;
      const nextZ = boat.z - Math.cos(boat.heading) * boat.speed * dt;
      if (isInsideEmeraldLakeBoatRegion(nextX, nextZ, BOAT_RADIUS)) {
        boat.x = nextX;
        boat.z = nextZ;
      } else {
        // Grind along the shore / structure instead of driving onto the land
        if (isInsideEmeraldLakeBoatRegion(nextX, boat.z, BOAT_RADIUS)) boat.x = nextX;
        if (isInsideEmeraldLakeBoatRegion(boat.x, nextZ, BOAT_RADIUS)) boat.z = nextZ;
        if (Math.abs(boat.speed) > 2.4 && boat.hitCooldown <= 0) {
          soundEngine.playImpact(Math.min(0.6, Math.abs(boat.speed) / 18));
          shake.current = 0.3;
          boat.hitCooldown = 0.6;
        }
        boat.speed *= Math.exp(-2.6 * dt);
      }
      boat.hitCooldown = Math.max(0, boat.hitCooldown - dt);

      recordDriving({ x: boat.x, z: boat.z }, Math.abs(boat.speed) * 3.6, dt);
      navigationTimer.current += dt;
      if (navigationTimer.current >= 0.5) {
        navigationTimer.current = 0;
        useNavigation.getState().updatePosition({ x: boat.x, z: boat.z }, st.worldScope);
      }
      // Whether the transom is close enough to dry ground to step off
      exitSpotTimer.current += dt;
      if (exitSpotTimer.current >= 0.6) {
        exitSpotTimer.current = 0;
        exitSpotOk.current = findBoatExitPosition(boat.x, boat.z, boat.heading, st.worldScope) !== null;
      }
      const canExit = Math.abs(boat.speed) <= EXIT_BOAT_MAX_SPEED && exitSpotOk.current;
      speedTimer.current += dt;
      if (speedTimer.current > 0.12 || canExit !== st.canExitBoat) {
        speedTimer.current = 0;
        st.updateBoating(Math.round(Math.abs(boat.speed) * 3.6), boat.x, boat.z, boat.heading, canExit);
      }
    } else if (st.phase === "menu") {
      boat.speed = THREE.MathUtils.damp(boat.speed, 0, 2, dt);
    } else if (!isBoating) {
      boat.speed = THREE.MathUtils.damp(boat.speed, 0, 6, dt);
    }

    // ---- visuals: bobbing hull, lean into turns, throttle pitch
    boat.steerVis = THREE.MathUtils.damp(boat.steerVis, isBoating ? steerIn * 0.45 : boat.steerVis, 8, dt);
    boat.wheelSpin += boat.speed * 2.1 * dt;
    const g = root.current;
    const bob = Math.sin(t * 1.35 + bobPhase.current) * 0.045 + Math.sin(t * 0.82 + bobPhase.current * 1.7) * 0.03;
    const speedF = Math.min(Math.abs(boat.speed) / MAX_SPEED, 1);
    if (g) {
      g.position.set(boat.x, 0.16 + bob, boat.z);
      g.rotation.y = boat.heading;
      g.rotation.z = THREE.MathUtils.damp(g.rotation.z, isBoating ? -steerIn * speedF * 0.13 : Math.sin(t * 1.1) * 0.02, 5, dt);
      g.rotation.x = THREE.MathUtils.damp(
        g.rotation.x,
        isBoating ? -throttle * 0.028 * (1 - speedF * 0.5) + Math.sin(t * 1.6) * 0.012 : Math.sin(t * 1.3) * 0.014,
        4,
        dt,
      );
    }

    // ---- mooring line: a catenary from the dock cleat to the bow cleat
    if (ropeRef.current) {
      const bowX = boat.x - Math.sin(boat.heading) * (MOTORBOAT_LENGTH / 2 - 0.4);
      const bowZ = boat.z - Math.cos(boat.heading) * (MOTORBOAT_LENGTH / 2 - 0.4);
      const bowY = 0.18 + bob;
      _ropeDir.set(bowX - DOCK_CLEAT.x, bowY - DOCK_CLEAT.y, bowZ - DOCK_CLEAT.z);
      const len = _ropeDir.length();
      if (len < 8.5) {
        const xAxis = _ropeDir.normalize();
        _ropeY.copy(GROW).addScaledVector(xAxis, -GROW.dot(xAxis)).normalize();
        _ropeZ.crossVectors(xAxis, _ropeY);
        _ropeMat.makeBasis(xAxis, _ropeY, _ropeZ);
        ropeRef.current.visible = true;
        ropeRef.current.position.copy(DOCK_CLEAT);
        ropeRef.current.quaternion.setFromRotationMatrix(_ropeMat);
        ropeRef.current.scale.set(len, 1, 1);
      } else {
        ropeRef.current.visible = false;
      }
    }

    // ---- wake: soft foam ellipse trailing behind the transom
    if (wakeRef.current && wakeMatRef.current) {
      const target = playing ? THREE.MathUtils.clamp(speedF * 0.85, 0, 0.85) : boat.speed * 0;
      wakeMatRef.current.opacity = THREE.MathUtils.lerp(wakeMatRef.current.opacity, target, 0.08);
      const len = 2.4 + speedF * 6.5;
      wakeRef.current.scale.set(2.4 + speedF * 1.4, len, 1);
      const fwdX = -Math.sin(boat.heading);
      const fwdZ = -Math.cos(boat.heading);
      wakeRef.current.position.set(boat.x - fwdX * (2.0 + len * 0.5), -0.085, boat.z - fwdZ * (2.0 + len * 0.5));
      wakeRef.current.rotation.set(-Math.PI / 2, 0, boat.heading);
      wakeRef.current.visible = wakeMatRef.current.opacity > 0.04;
    }

    if (!isBoating) return;

    soundEngine.updateFrame({
      active: st.phase === "playing" && !st.paused,
      driving: true,
      speedAbs: Math.abs(boat.speed) * 0.8,
      throttle,
      braking: brake > 0 && boat.speed > 0.5,
      steeringAbs: Math.abs(steerIn),
      raining: useSettings.getState().preferences.weather === "rain",
    });

    // ---- chase camera: lower and closer than the car rig
    const fwdX = -Math.sin(boat.heading);
    const fwdZ = -Math.cos(boat.heading);
    const dist = 5.6 + speedF * 1.5;
    camTarget.set(boat.x - fwdX * dist, 2.45 + speedF * 0.35, boat.z - fwdZ * dist);
    shake.current = Math.max(0, shake.current - dt * 1.8);
    const k = 1 - Math.exp(-dt * 4.2);
    camera.position.lerp(camTarget, k);
    if (shake.current > 0) {
      camera.position.x += (Math.random() - 0.5) * shake.current * 0.22;
      camera.position.y += (Math.random() - 0.5) * shake.current * 0.16;
    }
    lookTarget.set(boat.x + fwdX * 6.5, 0.75, boat.z + fwdZ * 6.5);
    camera.lookAt(lookTarget);
    const cam = camera as THREE.PerspectiveCamera;
    const targetFov = 57 + speedF * 10;
    if (Math.abs(cam.fov - targetFov) > 0.05) {
      cam.fov = THREE.MathUtils.damp(cam.fov, targetFov, 3, dt);
      cam.updateProjectionMatrix();
    }
  });

  if (worldScope !== "full") return null;

  return (
    <>
      <group ref={root} position={[boat.x, 0.16, boat.z]} rotation-y={boat.heading}>
        <MotorboatModel />
      </group>
      <group ref={ropeRef} visible={false}>
        <mesh geometry={ropeGeometry}>
          <meshStandardMaterial color="#c9b184" roughness={0.95} />
        </mesh>
      </group>
      {wakeTex && (
        <mesh ref={wakeRef} visible={false}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial
            ref={wakeMatRef}
            map={wakeTex}
            transparent
            opacity={0}
            depthWrite={false}
            color="#eafcff"
          />
        </mesh>
      )}
    </>
  );
}
