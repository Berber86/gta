import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useGame } from "../store";
import { useQuality } from "../performance/QualityContext";

/* =========================================================
   GOLDEN BEACH / SUNSET PIER — Signature Surfing Showpiece
   Procedural boards, articulated riders with a full
   paddle-out → lineup → take-off → carve → kick-out loop,
   breaking swell crests, foam wake & zone flags.
   ========================================================= */

/* ---------- Soft white foam sprite (radial gradient canvas) */
function makeFoamTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, "rgba(255,255,255,0.95)");
  g.addColorStop(0.45, "rgba(255,255,255,0.55)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Quartered red-yellow lifeguard/surf-zone flag cloth. */
function makeQuarteredFlagTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 96;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#e3a72e";
  ctx.fillRect(0, 0, 96, 64);
  ctx.fillStyle = "#d43a2b";
  ctx.fillRect(0, 0, 48, 32);
  ctx.fillRect(48, 32, 48, 32);
  // Slight cloth shading
  const shade = ctx.createLinearGradient(0, 0, 0, 64);
  shade.addColorStop(0, "rgba(255,255,255,0.25)");
  shade.addColorStop(0.5, "rgba(0,0,0,0)");
  shade.addColorStop(1, "rgba(0,0,0,0.28)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 96, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ---------- Procedural surfboard: pointed nose, rounded pin tail */
function createSurfboardGeometry(length: number, width: number): THREE.BufferGeometry {
  const L = length / 2;
  const W = width / 2;
  const shape = new THREE.Shape();
  shape.moveTo(0, L);
  shape.bezierCurveTo(W * 0.58, L * 0.8, W, L * 0.34, W, -L * 0.12);
  shape.bezierCurveTo(W, -L * 0.6, W * 0.58, -L * 0.88, 0, -L);
  shape.bezierCurveTo(-W * 0.58, -L * 0.88, -W, -L * 0.6, -W, -L * 0.12);
  shape.bezierCurveTo(-W, L * 0.34, -W * 0.58, L * 0.8, 0, L);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.024,
    bevelSize: 0.022,
    bevelSegments: 2,
    steps: 1,
    curveSegments: 16,
  });
  geo.translate(0, 0, -0.025);
  // Lay flat: shape +Y (nose) -> local +Z, thickness becomes vertical
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Curling swell crest: steep face, overhanging lip, vertex-baked seafoam gradient. */
function createSwellRollerGeometry(length: number, height: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-2.1, -0.6);
  shape.quadraticCurveTo(-2.35, height * 0.32, -0.85, height * 0.74);
  shape.quadraticCurveTo(-0.15, height * 1.0, 0.78, height * 0.88); // overhanging lip toward shore
  shape.quadraticCurveTo(0.42, height * 0.42, 1.15, 0.06); // falling forward face
  shape.quadraticCurveTo(0.35, -0.4, -2.1, -0.6);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false, steps: 1, curveSegments: 12 });
  geo.translate(0, 0, -length / 2);

  const pos = geo.getAttribute("position");
  const colors = new Float32Array(pos.count * 3);
  const deep = new THREE.Color("#0d5f74");
  const mid = new THREE.Color("#1d929c");
  const lace = new THREE.Color("#bfeef0");
  const foam = new THREE.Color("#fbfeff");
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp((pos.getY(i) + 0.6) / (height * 1.05 + 0.6), 0, 1);
    if (t < 0.42) tmp.lerpColors(deep, mid, t / 0.42);
    else if (t < 0.78) tmp.lerpColors(mid, lace, (t - 0.42) / 0.36);
    else tmp.lerpColors(lace, foam, (t - 0.78) / 0.22);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/** A capsule limb stretched between two points (static articulated poses). */
function Limb({
  from,
  to,
  radius,
  color,
  roughness = 0.62,
}: {
  from: [number, number, number];
  to: [number, number, number];
  radius: number;
  color: string;
  roughness?: number;
}) {
  const { position, quaternion, length } = useMemo(() => {
    const a = new THREE.Vector3(from[0], from[1], from[2]);
    const b = new THREE.Vector3(to[0], to[1], to[2]);
    const dir = b.clone().sub(a);
    const len = Math.max(dir.length(), 0.001);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return { position: mid, quaternion: quat, length: len };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from[0], from[1], from[2], to[0], to[1], to[2]]);
  return (
    <mesh position={position} quaternion={quaternion} castShadow>
      <capsuleGeometry args={[radius, length, 4, 10]} />
      <meshStandardMaterial color={color} roughness={roughness} />
    </mesh>
  );
}

interface SurferSpec {
  x0: number;
  zLineup: number;
  dir: 1 | -1;
  rideLength: number;
  boardLength: number;
  boardWidth: number;
  boardColor: string;
  stripeColor: string;
  padColor: string;
  wetsuit: string;
  accent: string;
  skin: string;
  hair: string;
  phase: number;
  cycleScale: number;
}

const SURFERS: SurferSpec[] = [
  // Longboard cruise up the north lip — the showpiece line toward the surf shop
  {
    x0: -350, zLineup: -284, dir: 1, rideLength: 15,
    boardLength: 2.72, boardWidth: 0.57, boardColor: "#f2eee0", stripeColor: "#1f6e63", padColor: "#12303a",
    wetsuit: "#17394a", accent: "#f2b134", skin: "#d6a882", hair: "#2b241f",
    phase: 0, cycleScale: 1.0,
  },
  // Rail-surfing shortboard in the middle of the beach break
  {
    x0: -346, zLineup: -320, dir: -1, rideLength: 13,
    boardLength: 1.98, boardWidth: 0.49, boardColor: "#e8543f", stripeColor: "#f7f2e4", padColor: "#1b1e22",
    wetsuit: "#1d2733", accent: "#2dd0c4", skin: "#b98766", hair: "#17130f",
    phase: 7.3, cycleScale: 0.92,
  },
  // Funboard trimming through the south sets
  {
    x0: -353, zLineup: -372, dir: 1, rideLength: 17,
    boardLength: 2.34, boardWidth: 0.53, boardColor: "#28b8c2", stripeColor: "#f5d24b", padColor: "#10333a",
    wetsuit: "#274436", accent: "#ff7a3c", skin: "#e1bea1", hair: "#564638",
    phase: 13.9, cycleScale: 1.08,
  },
  // Longboard glide in front of the southern buoy line
  {
    x0: -348, zLineup: -428, dir: -1, rideLength: 14,
    boardLength: 2.6, boardWidth: 0.55, boardColor: "#f0b93a", stripeColor: "#274b73", padColor: "#241a12",
    wetsuit: "#3a2c4e", accent: "#e8543f", skin: "#c49a76", hair: "#332d2b",
    phase: 20.6, cycleScale: 0.97,
  },
];

// Surf-loop chapter boundaries (seconds within a full cycle)
const T_PADDLE_END = 5.4;
const T_LINEUP_END = 9.6;
const T_POP_END = 10.7;
const T_RIDE_END = 18.6;
const T_KICK_END = 21.6;
const CYCLE = 26;

function smoothstep(a: number, b: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function SurferUnit({ spec }: { spec: SurferSpec }) {
  const boardGeo = useMemo(
    () => createSurfboardGeometry(spec.boardLength, spec.boardWidth),
    [spec.boardLength, spec.boardWidth],
  );
  const foamTex = useMemo(() => makeFoamTexture(), []);
  useEffect(
    () => () => {
      boardGeo.dispose();
      foamTex.dispose();
    },
    [boardGeo, foamTex],
  );

  const rootRef = useRef<THREE.Group>(null);
  const boardPitchRef = useRef<THREE.Group>(null);
  const ridePoseRef = useRef<THREE.Group>(null);
  const pronePoseRef = useRef<THREE.Group>(null);
  const sitPoseRef = useRef<THREE.Group>(null);
  const leanRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const armLeadRef = useRef<THREE.Group>(null);
  const armTrailRef = useRef<THREE.Group>(null);
  const paddleArmLRef = useRef<THREE.Group>(null);
  const paddleArmRRef = useRef<THREE.Group>(null);
  const seatSwayRef = useRef<THREE.Group>(null);
  const wakeRef = useRef<THREE.Mesh>(null);
  const wakeMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const clockRef = useRef(0);

  // Anchors: the loop is a closed space circuit (kick-out drifts back offshore
  // on the paddle stroke), so the surfer never pops between cycles.
  const { bx, bz, cx, cz, baseYaw } = useMemo(() => {
    const bX = spec.x0;
    const bZ = spec.zLineup;
    const cX = spec.x0 + 15;
    const cZ = spec.zLineup + spec.dir * spec.rideLength;
    return {
      bx: bX,
      bz: bZ,
      cx: cX,
      cz: cZ,
      baseYaw: Math.atan2(cX - bX, cZ - bZ),
    };
  }, [spec.x0, spec.zLineup, spec.dir, spec.rideLength]);

  useFrame((state, delta) => {
    if (!useGame.getState().paused) {
      clockRef.current += Math.min(delta, 0.05) * spec.cycleScale;
    }
    const t = clockRef.current + spec.phase;
    const u = ((t % CYCLE) + CYCLE) % CYCLE;
    const root = rootRef.current;
    if (!root) return;

    const focus = state.camera.position;
    const dist = Math.hypot(focus.x - bx, focus.z - bz);
    root.visible = dist < 240;
    if (!root.visible) return;

    const bob = Math.sin(t * 1.9 + spec.phase) * 0.055;
    const waterY = -0.09 + bob;

    // Decide the chapter of the loop
    let px = bx;
    let pz = bz;
    let yaw = baseYaw;
    let pitch = 0;
    let roll = 0;
    let chapter: "paddle" | "lineup" | "pop" | "ride" | "kick" | "float";
    let ride01 = 0;
    if (u < T_PADDLE_END) {
      chapter = "paddle";
      const k = smoothstep(0, 1, u / T_PADDLE_END);
      px = THREE.MathUtils.lerp(cx, bx, k);
      pz = THREE.MathUtils.lerp(cz, bz, k);
      yaw = Math.atan2(bx - cx, bz - cz);
      pitch = Math.sin(u * 2.3) * 0.035;
      roll = Math.sin(u * 1.7 + 1.2) * 0.05;
    } else if (u < T_LINEUP_END) {
      chapter = "lineup";
      px = bx + Math.sin(t * 0.7 + spec.phase) * 0.6;
      pz = bz + Math.cos(t * 0.55 + spec.phase) * 0.9;
      yaw = baseYaw + Math.sin(t * 0.42 + spec.phase * 2) * 0.55;
      pitch = Math.sin(t * 1.6) * 0.05;
      roll = Math.sin(t * 1.25 + 0.7) * 0.09;
    } else if (u < T_POP_END) {
      chapter = "pop";
      const k = smoothstep(0, 1, (u - T_LINEUP_END) / (T_POP_END - T_LINEUP_END));
      px = bx + 1.2 * k;
      pz = bz + spec.dir * 0.6 * k;
      yaw = baseYaw;
      pitch = THREE.MathUtils.lerp(0.22, -0.14, k); // nose drops down the face
      roll = Math.sin(k * Math.PI) * -0.12;
      ride01 = 0;
    } else if (u < T_RIDE_END) {
      chapter = "ride";
      const s = (u - T_POP_END) / (T_RIDE_END - T_POP_END);
      ride01 = s;
      const eased = Math.pow(s, 0.86);
      px = THREE.MathUtils.lerp(bx + 1.2, cx, eased);
      pz = THREE.MathUtils.lerp(bz + spec.dir * 0.6, cz, eased);
      // Carve: three weaving S-turns down the line
      const carve = Math.sin(s * Math.PI * 3.1);
      yaw = baseYaw + carve * 0.46;
      pitch = -0.1 + Math.sin(s * Math.PI) * -0.06 + Math.cos(s * Math.PI * 3.1) * 0.045;
      roll = -carve * 0.4;
    } else if (u < T_KICK_END) {
      chapter = "kick";
      const k = smoothstep(0, 1, (u - T_RIDE_END) / (T_KICK_END - T_RIDE_END));
      px = cx + 1.4 * k;
      pz = cz + spec.dir * 0.9 * k;
      yaw = baseYaw + Math.sin(k * Math.PI) * 0.3;
      pitch = THREE.MathUtils.lerp(-0.08, 0.06, k);
      roll = THREE.MathUtils.lerp(0.18, 0, k);
      ride01 = 1;
    } else {
      chapter = "float";
      px = cx + 1.4;
      pz = cz + spec.dir * 0.9;
      yaw = baseYaw + 0.5;
      pitch = Math.sin(t * 1.8) * 0.06;
      roll = Math.sin(t * 1.35 + 2.1) * 0.12;
      ride01 = 0;
    }

    root.position.set(px, waterY, pz);
    root.rotation.set(0, yaw, 0);

    if (boardPitchRef.current) {
      boardPitchRef.current.rotation.set(pitch, 0, roll);
    }

    // Toggle pose subtrees
    const showProne = chapter === "paddle" || chapter === "float";
    const showSit = chapter === "lineup";
    const showRide = chapter === "pop" || chapter === "ride" || chapter === "kick";
    if (pronePoseRef.current) pronePoseRef.current.visible = showProne;
    if (sitPoseRef.current) sitPoseRef.current.visible = showSit;
    if (ridePoseRef.current) ridePoseRef.current.visible = showRide;

    // Prone paddling strokes (arms alternate, hips kick)
    if (pronePoseRef.current && showProne && paddleArmLRef.current && paddleArmRRef.current) {
      const paddling = chapter === "paddle";
      const stroke = paddling ? Math.sin(t * 6.4) : 0;
      const rest = paddling ? 0 : 0.9;
      paddleArmLRef.current.rotation.x = -0.5 + stroke * 0.85 - rest;
      paddleArmRRef.current.rotation.x = -0.5 - stroke * 0.85 - rest;
    }

    // Seated sway on the lineup
    if (sitPoseRef.current && showSit && seatSwayRef.current) {
      seatSwayRef.current.rotation.z = Math.sin(t * 0.85 + spec.phase) * 0.07;
      seatSwayRef.current.rotation.x = Math.sin(t * 0.6 + spec.phase * 1.7) * 0.05 - 0.04;
    }

    // Standing carve lean: hips drop & lean into the turn, arms counterbalance
    if (ridePoseRef.current && showRide) {
      const carve = chapter === "ride" ? Math.sin(ride01 * Math.PI * 3.1) : 0;
      const popK = chapter === "pop" ? smoothstep(0, 1, (u - T_LINEUP_END) / (T_POP_END - T_LINEUP_END)) : 1;
      if (leanRef.current) {
        leanRef.current.rotation.z = -carve * 0.34 + (1 - popK) * 0.5; // deep squat out of the pop-up
        leanRef.current.position.y = -(1 - popK) * 0.42 - Math.abs(carve) * 0.05;
      }
      if (torsoRef.current) {
        torsoRef.current.rotation.y = carve * 0.22;
      }
      if (armLeadRef.current) {
        armLeadRef.current.rotation.z = 1.62 + carve * 0.42;
        armLeadRef.current.rotation.y = -0.5 - carve * 0.25;
      }
      if (armTrailRef.current) {
        armTrailRef.current.rotation.z = -1.62 + carve * 0.42;
        armTrailRef.current.rotation.y = 0.5 - carve * 0.25;
      }
    }

    // Foam wake trailing behind the board while riding
    if (wakeRef.current && wakeMatRef.current) {
      const wakeStrength = chapter === "ride" ? 0.62 : chapter === "kick" ? 0.34 : chapter === "pop" ? 0.3 : 0;
      wakeMatRef.current.opacity = THREE.MathUtils.lerp(wakeMatRef.current.opacity, wakeStrength, 0.12);
      const len = 2.6 + ride01 * 3.6;
      wakeRef.current.scale.set(1.5 + ride01 * 0.9, len, 1);
      // Push the trail behind the board in world space (plane already rotated flat)
      const backX = Math.sin(yaw);
      const backZ = Math.cos(yaw);
      wakeRef.current.position.set(px - backX * (len * 0.5 + spec.boardLength * 0.35), -0.075, pz - backZ * (len * 0.5 + spec.boardLength * 0.35));
      wakeRef.current.rotation.set(-Math.PI / 2, 0, yaw);
      wakeRef.current.visible = wakeMatRef.current.opacity > 0.03;
    }
  });

  const deckY = 0.052;
  const wetsuit = spec.wetsuit;
  const accent = spec.accent;

  return (
    <>
      <group ref={rootRef} visible={false}>
        {/* Board pitch/roll assembly */}
        <group ref={boardPitchRef}>
          {/* Board hull */}
          <mesh geometry={boardGeo} castShadow>
            <meshStandardMaterial color={spec.boardColor} roughness={0.32} metalness={0.08} />
          </mesh>
          {/* Centre deck stripe */}
          <mesh position={[0, deckY + 0.001, spec.boardLength * 0.06]} rotation-x={-Math.PI / 2}>
            <planeGeometry args={[spec.boardWidth * 0.36, spec.boardLength * 0.66]} />
            <meshStandardMaterial color={spec.stripeColor} roughness={0.3} metalness={0.1} />
          </mesh>
          {/* Traction pad near the tail */}
          <mesh position={[0, deckY + 0.004, -spec.boardLength * 0.33]}>
            <boxGeometry args={[spec.boardWidth * 0.62, 0.012, spec.boardLength * 0.2]} />
            <meshStandardMaterial color={spec.padColor} roughness={0.85} />
          </mesh>
          {/* Single swept-back centre fin */}
          <mesh position={[0, -0.1, -spec.boardLength * 0.4]} scale={[0.16, 1, 1.6]} rotation-x={0.35}>
            <coneGeometry args={[0.075, 0.22, 6]} />
            <meshStandardMaterial color="#e8e4d8" roughness={0.5} />
          </mesh>

          {/* ============ POSE 1: PRONE (paddling out / floating) ============ */}
          <group ref={pronePoseRef}>
            {/* Torso lying along the board */}
            <Limb from={[0, deckY + 0.11, 0.42]} to={[0, deckY + 0.1, -0.42]} radius={0.145} color={wetsuit} roughness={0.5} />
            {/* Hips & legs stretched over the tail */}
            <Limb from={[0, deckY + 0.1, -0.38]} to={[0.0, deckY + 0.07, -spec.boardLength * 0.47]} radius={0.105} color={wetsuit} roughness={0.5} />
            <Limb from={[0.11, deckY + 0.1, -0.36]} to={[0.16, deckY + 0.05, -spec.boardLength * 0.44]} radius={0.085} color={accent} roughness={0.55} />
            <Limb from={[-0.11, deckY + 0.1, -0.36]} to={[-0.16, deckY + 0.05, -spec.boardLength * 0.44]} radius={0.085} color={accent} roughness={0.55} />
            {/* Head up, scanning the sets */}
            <mesh position={[0, deckY + 0.21, 0.58]} castShadow>
              <sphereGeometry args={[0.115, 10, 8]} />
              <meshStandardMaterial color={spec.skin} roughness={0.62} />
            </mesh>
            <mesh position={[0, deckY + 0.245, 0.545]} scale={[1, 0.62, 1]}>
              <sphereGeometry args={[0.112, 10, 8]} />
              <meshStandardMaterial color={spec.hair} roughness={0.7} />
            </mesh>
            {/* Paddling arms (animated) */}
            {[1, -1].map((side) => (
              <group
                key={side}
                ref={side > 0 ? paddleArmLRef : paddleArmRRef}
                position={[side * 0.21, deckY + 0.16, 0.38]}
              >
                <Limb from={[0, 0, 0]} to={[side * 0.1, -0.05, 0.42]} radius={0.062} color={wetsuit} roughness={0.5} />
                <Limb from={[side * 0.1, -0.05, 0.42]} to={[side * 0.13, -0.13, 0.72]} radius={0.052} color={wetsuit} roughness={0.5} />
                <mesh position={[side * 0.13, -0.14, 0.78]}>
                  <sphereGeometry args={[0.062, 8, 6]} />
                  <meshStandardMaterial color={spec.skin} roughness={0.62} />
                </mesh>
              </group>
            ))}
          </group>

          {/* ============ POSE 2: SEATED (lineup, straddling) ============ */}
          <group ref={sitPoseRef} visible={false}>
            <group ref={seatSwayRef}>
              {/* Reclined torso */}
              <Limb from={[0, deckY + 0.08, -0.32]} to={[0, deckY + 0.56, -0.14]} radius={0.15} color={wetsuit} roughness={0.5} />
              {/* Head & hair */}
              <mesh position={[0, deckY + 0.68, -0.1]} castShadow>
                <sphereGeometry args={[0.115, 10, 8]} />
                <meshStandardMaterial color={spec.skin} roughness={0.62} />
              </mesh>
              <mesh position={[0, deckY + 0.71, -0.13]} scale={[1, 0.62, 1]}>
                <sphereGeometry args={[0.112, 10, 8]} />
                <meshStandardMaterial color={spec.hair} roughness={0.7} />
              </mesh>
              {/* Bent knees up either side of the board */}
              <Limb from={[0.13, deckY + 0.14, -0.18]} to={[0.3, deckY + 0.26, 0.14]} radius={0.085} color={wetsuit} roughness={0.5} />
              <Limb from={[-0.13, deckY + 0.14, -0.18]} to={[-0.3, deckY + 0.26, 0.14]} radius={0.085} color={wetsuit} roughness={0.5} />
              <Limb from={[0.3, deckY + 0.26, 0.14]} to={[0.34, deckY + 0.03, 0.1]} radius={0.068} color={accent} roughness={0.55} />
              <Limb from={[-0.3, deckY + 0.26, 0.14]} to={[-0.34, deckY + 0.03, 0.1]} radius={0.068} color={accent} roughness={0.55} />
              {/* Hands planted on the deck behind */}
              <Limb from={[0.16, deckY + 0.44, -0.12]} to={[0.24, deckY + 0.04, -0.5]} radius={0.055} color={wetsuit} roughness={0.5} />
              <Limb from={[-0.16, deckY + 0.44, -0.12]} to={[-0.24, deckY + 0.04, -0.5]} radius={0.055} color={wetsuit} roughness={0.5} />
            </group>
          </group>

          {/* ============ POSE 3: STANDING (take-off, carve & kick-out) ============ */}
          <group ref={ridePoseRef} visible={false}>
            <group ref={leanRef}>
              {/* Hips across the board (sideways stance) */}
              <mesh position={[0, deckY + 0.56, -0.02]} scale={[0.32, 0.2, 0.3]} castShadow>
                <sphereGeometry args={[1, 10, 8]} />
                <meshStandardMaterial color={wetsuit} roughness={0.5} />
              </mesh>
              {/* Torso & shoulders — twisted slightly into the direction of travel */}
              <group ref={torsoRef} position={[0, deckY + 0.56, -0.02]}>
                <Limb from={[0, 0.02, 0]} to={[0, 0.46, 0.03]} radius={0.155} color={wetsuit} roughness={0.5} />
                {/* Chest accent panel */}
                <Limb from={[0, 0.2, 0.155]} to={[0, 0.38, 0.185]} radius={0.055} color={accent} roughness={0.55} />
                {/* Head + hair cap */}
                <mesh position={[0, 0.6, 0.05]} castShadow>
                  <sphereGeometry args={[0.112, 10, 8]} />
                  <meshStandardMaterial color={spec.skin} roughness={0.6} />
                </mesh>
                <mesh position={[0, 0.63, 0.02]} scale={[1, 0.66, 1]}>
                  <sphereGeometry args={[0.108, 10, 8]} />
                  <meshStandardMaterial color={spec.hair} roughness={0.72} />
                </mesh>
                {/* Lead arm (toward the nose) — animated tightrope extend */}
                <group ref={armLeadRef} position={[0, 0.42, 0.17]}>
                  <Limb from={[0, 0, 0]} to={[0.04, -0.3, 0.05]} radius={0.058} color={wetsuit} roughness={0.5} />
                  <Limb from={[0.04, -0.3, 0.05]} to={[0.08, -0.56, 0.12]} radius={0.048} color={wetsuit} roughness={0.5} />
                  <mesh position={[0.08, -0.62, 0.13]}>
                    <sphereGeometry args={[0.06, 8, 6]} />
                    <meshStandardMaterial color={spec.skin} roughness={0.6} />
                  </mesh>
                </group>
                {/* Trailing arm — animated counter-reach */}
                <group ref={armTrailRef} position={[0, 0.42, -0.21]}>
                  <Limb from={[0, 0, 0]} to={[-0.04, -0.3, -0.05]} radius={0.058} color={wetsuit} roughness={0.5} />
                  <Limb from={[-0.04, -0.3, -0.05]} to={[-0.08, -0.56, -0.12]} radius={0.048} color={wetsuit} roughness={0.5} />
                  <mesh position={[-0.08, -0.62, -0.13]}>
                    <sphereGeometry args={[0.06, 8, 6]} />
                    <meshStandardMaterial color={spec.skin} roughness={0.6} />
                  </mesh>
                </group>
              </group>
              {/* Deep-crouched legs staggered along the stringer */}
              <Limb from={[0.03, deckY + 0.54, 0.16]} to={[0.17, deckY + 0.3, 0.33]} radius={0.075} color={wetsuit} roughness={0.5} />
              <Limb from={[0.17, deckY + 0.3, 0.33]} to={[0.05, deckY + 0.03, 0.43]} radius={0.06} color={accent} roughness={0.55} />
              <Limb from={[-0.03, deckY + 0.54, -0.2]} to={[-0.15, deckY + 0.31, -0.37]} radius={0.075} color={wetsuit} roughness={0.5} />
              <Limb from={[-0.15, deckY + 0.31, -0.37]} to={[-0.04, deckY + 0.03, -0.46]} radius={0.06} color={accent} roughness={0.55} />
              {/* Feet planted across the board */}
              <mesh position={[0.05, deckY + 0.035, 0.43]} rotation-y={0.28}>
                <boxGeometry args={[0.1, 0.055, 0.28]} />
                <meshStandardMaterial color="#ece7da" roughness={0.6} />
              </mesh>
              <mesh position={[-0.04, deckY + 0.035, -0.46]} rotation-y={-0.22}>
                <boxGeometry args={[0.1, 0.055, 0.28]} />
                <meshStandardMaterial color="#ece7da" roughness={0.6} />
              </mesh>
            </group>
          </group>
        </group>
      </group>

      {/* Soft elliptical foam wake trailing behind the board */}
      <mesh ref={wakeRef} visible={false}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          ref={wakeMatRef}
          map={foamTex}
          transparent
          opacity={0}
          depthWrite={false}
          color="#f4ffff"
        />
      </mesh>
    </>
  );
}

/* ---------- Two rolling swell crests approaching the beach break */
export function RollingSwells() {
  const geoA = useMemo(() => createSwellRollerGeometry(92, 1.35), []);
  const geoB = useMemo(() => createSwellRollerGeometry(84, 1.1), []);
  useEffect(
    () => () => {
      geoA.dispose();
      geoB.dispose();
    },
    [geoA, geoB],
  );

  const refA = useRef<THREE.Mesh>(null);
  const refB = useRef<THREE.Mesh>(null);
  const clockRef = useRef(0);

  useFrame((_, delta) => {
    if (!useGame.getState().paused) {
      clockRef.current += Math.min(delta, 0.05);
    }
    const t = clockRef.current;
    for (const [ref, phase, travel] of [
      [refA, 0, 40],
      [refB, 3.4, 44],
    ] as const) {
      const m = ref.current;
      if (!m) continue;
      const cycle = 9.5;
      const u = ((t + phase) % cycle) / cycle;
      const travelT = Math.pow(u, 1.55);
      const x = -372 + travelT * travel;
      // Grow to full crest, then collapse into the impact zone
      const grow = smoothstep(0.04, 0.52, u) * (1 - smoothstep(0.74, 0.97, u));
      m.position.set(x, -0.24 + grow * 0.32, m.position.z);
      m.scale.set(1, 0.35 + grow * 0.95, 1);
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.opacity = 0.22 + grow * 0.6;
    }
  });

  return (
    <group>
      <mesh ref={refA} geometry={geoA} position={[-370, -0.24, -288]}>
        <meshStandardMaterial vertexColors transparent opacity={0.5} roughness={0.42} depthWrite={false} />
      </mesh>
      <mesh ref={refB} geometry={geoB} position={[-370, -0.24, -398]}>
        <meshStandardMaterial vertexColors transparent opacity={0.5} roughness={0.42} depthWrite={false} />
      </mesh>
    </group>
  );
}

/* ---------- Persistent foam wash sloshing in the impact zone */
export function ImpactZoneWash() {
  const foamTex = useMemo(() => makeFoamTexture(), []);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);
  const clockRef = useRef(0);
  useEffect(() => () => foamTex.dispose(), [foamTex]);

  useFrame((_, delta) => {
    if (!useGame.getState().paused) {
      clockRef.current += Math.min(delta, 0.05);
    }
    if (matRef.current) {
      matRef.current.opacity = 0.17 + 0.11 * (0.5 + 0.5 * Math.sin(clockRef.current * 0.55));
    }
  });

  return (
    <mesh position={[-331.5, -0.065, -345]} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[15, 178]} />
      <meshBasicMaterial
        ref={matRef}
        map={foamTex}
        transparent
        opacity={0.2}
        depthWrite={false}
        color="#f2fcff"
      />
    </mesh>
  );
}

/* ---------- Red/yellow quartered surf-zone flags flanking the entry gaps */
export function SurfZoneFlags() {
  const quality = useQuality();
  const flagTex = useMemo(() => makeQuarteredFlagTexture(), []);
  const flagA = useRef<THREE.Group>(null);
  const flagB = useRef<THREE.Group>(null);
  const clockRef = useRef(0);
  useEffect(() => () => flagTex.dispose(), [flagTex]);

  useFrame((_, delta) => {
    if (!useGame.getState().paused) {
      clockRef.current += Math.min(delta, 0.05);
    }
    const t = clockRef.current;
    if (flagA.current) flagA.current.rotation.y = 0.35 + Math.sin(t * 2.3) * 0.16;
    if (flagB.current) flagB.current.rotation.y = -0.3 + Math.sin(t * 2.05 + 1.4) * 0.16;
  });

  const posts: Array<{ x: number; z: number; flagRef: typeof flagA }> = [
    { x: -322.3, z: -273, flagRef: flagA },
    { x: -322.3, z: -428, flagRef: flagB },
  ];

  return (
    <group>
      {posts.map((p, idx) => (
        <group key={idx} position={[p.x, 0, p.z]}>
          <mesh position={[0, 1.35, 0]} castShadow={quality.tier !== "low"}>
            <cylinderGeometry args={[0.055, 0.075, 2.7, 8]} />
            <meshStandardMaterial color="#d8d2c4" metalness={0.35} roughness={0.4} />
          </mesh>
          <group ref={p.flagRef} position={[0, 2.42, 0]}>
            <mesh position={[0.48, -0.12, 0]} castShadow={quality.tier !== "low"}>
              <planeGeometry args={[0.96, 0.6]} />
              <meshStandardMaterial map={flagTex} side={THREE.DoubleSide} roughness={0.72} />
            </mesh>
          </group>
        </group>
      ))}
    </group>
  );
}

/* ---------- Offshore pod of dolphins breaking the surface in staggered leaps */
export function LeapingDolphins() {
  const foamTex = useMemo(() => makeFoamTexture(), []);
  useEffect(() => () => foamTex.dispose(), [foamTex]);

  const dolphinA = useRef<THREE.Group>(null);
  const dolphinB = useRef<THREE.Group>(null);
  const dolphinC = useRef<THREE.Group>(null);
  const splashA = useRef<THREE.Mesh>(null);
  const splashB = useRef<THREE.Mesh>(null);
  const splashMatA = useRef<THREE.MeshBasicMaterial>(null);
  const splashMatB = useRef<THREE.MeshBasicMaterial>(null);
  const clockRef = useRef(0);

  const pod = useMemo(
    () => [
      { ref: dolphinA, x: -392, z: -268, phase: 0 },
      { ref: dolphinB, x: -404, z: -296, phase: 0.9 },
      { ref: dolphinC, x: -398, z: -246, phase: 1.7 },
    ],
    [],
  );

  useFrame((_, delta) => {
    if (!useGame.getState().paused) {
      clockRef.current += Math.min(delta, 0.05);
    }
    const t = clockRef.current;
    const CYCLE = 9.0;
    const LEAP = 1.35;
    for (const d of pod) {
      const g = d.ref.current;
      if (!g) continue;
      const u = ((t + d.phase) % CYCLE) / LEAP;
      if (u < 1) {
        // Parabolic breach out of the water, swimming north-east
        const y = Math.sin(u * Math.PI) * 1.85 - 0.18;
        g.visible = true;
        g.position.set(d.x + u * 2.2, y, d.z + u * 3.1 - 1.55);
        g.rotation.set(-Math.cos(u * Math.PI) * 0.95, 0.62, 0);
      } else {
        g.visible = false;
      }
    }
    // Foam puffs where the pod re-enters the swell
    for (const [splash, mat, phase] of [
      [splashA, splashMatA, 0],
      [splashB, splashMatB, 4.5],
    ] as const) {
      const m = splash.current;
      const mt = mat.current;
      if (!m || !mt) continue;
      const pulse = (t + phase) % 9.0;
      const k = THREE.MathUtils.clamp(1 - Math.abs(pulse - 1.5) / 0.9, 0, 1);
      mt.opacity = k * 0.75;
      const s = 1.1 + k * 1.6;
      m.scale.set(s, s, 1);
    }
  });

  return (
    <group>
      {pod.map((d, idx) => (
        <group key={idx} ref={d.ref} visible={false}>
          {/* Sleek body */}
          <mesh scale={[0.32, 0.3, 1.35]} rotation-x={Math.PI / 2} castShadow>
            <capsuleGeometry args={[0.62, 1.15, 6, 12]} />
            <meshStandardMaterial color="#5d7684" roughness={0.32} metalness={0.35} />
          </mesh>
          {/* Paler belly */}
          <mesh position={[0, -0.12, 0.1]} scale={[0.26, 0.2, 1.05]}>
            <capsuleGeometry args={[0.6, 1.0, 4, 10]} />
            <meshStandardMaterial color="#c7d4d9" roughness={0.4} />
          </mesh>
          {/* Dorsal fin */}
          <mesh position={[0, 0.24, -0.12]} scale={[0.08, 0.5, 0.42]}>
            <coneGeometry args={[0.42, 0.62, 6]} />
            <meshStandardMaterial color="#4a5d69" roughness={0.4} />
          </mesh>
          {/* Tail fluke */}
          <mesh position={[0, 0.02, -1.05]} scale={[0.72, 0.09, 0.34]}>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial color="#4a5d69" roughness={0.45} />
          </mesh>
          {/* Beak */}
          <mesh position={[0, -0.02, 1.02]} rotation-x={Math.PI / 2}>
            <coneGeometry args={[0.13, 0.42, 8]} />
            <meshStandardMaterial color="#546a77" roughness={0.4} />
          </mesh>
        </group>
      ))}
      {/* Foam splashes at the breach points */}
      <mesh ref={splashA} position={[-391, -0.08, -267]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[2.1, 1.5]} />
        <meshBasicMaterial ref={splashMatA} map={foamTex} transparent opacity={0} depthWrite={false} color="#f4feff" />
      </mesh>
      <mesh ref={splashB} position={[-396, -0.08, -243]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[2.1, 1.5]} />
        <meshBasicMaterial ref={splashMatB} map={foamTex} transparent opacity={0} depthWrite={false} color="#f4feff" />
      </mesh>
    </group>
  );
}

/** Drop-in replacement for the old capsule surfers inside GoldenBeachLife. */
export function OceanSurfers() {
  return (
    <group>
      <RollingSwells />
      <ImpactZoneWash />
      <SurfZoneFlags />
      <LeapingDolphins />
      {SURFERS.map((spec, idx) => (
        <SurferUnit key={idx} spec={spec} />
      ))}
    </group>
  );
}
