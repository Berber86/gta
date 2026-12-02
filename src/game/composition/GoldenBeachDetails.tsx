import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import {
  BEACH_STRUCTURES,
  COUNTRYSIDE_BEACH_CARS,
  OCEAN_HIGHWAY_X,
  OCEAN_PIER,
} from "./countryside";
import { billboardTexture, rng, stoneStuccoTexture } from "../textures";
import { getVehicleVariant, getWheelAlloyGeometry } from "../vehicles/vehicleVariants";
import { createNpcRig, type NpcRig } from "../cityLife/npcRig";
import { getNpcTextureAtlas } from "../cityLife/npcTextures";
import { stridePhase } from "../cityLife/anatomy";
import type { Pedestrian } from "../cityLife/pedestrians";
import { focusPosition, useGame } from "../store";
import { useSettings } from "../settings/store";
import { useQuality } from "../performance/QualityContext";

/* ------------------------------------------- Shared Procedural Geometries */

/** 12-wedge vertex-colored scalloped circus/carousel dome canopy. */
function createCarouselDomeGeometry(segments = 12, radius = 4.5, rise = 1.65, droop = 0.28): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const cb = new THREE.Vector3();
  const ab = new THREE.Vector3();

  const pushTri = (
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    cx: number,
    cy: number,
    cz: number,
    col: THREE.Color,
  ) => {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    vA.set(ax, ay, az);
    vB.set(bx, by, bz);
    vC.set(cx, cy, cz);
    cb.subVectors(vC, vB);
    ab.subVectors(vA, vB);
    cb.cross(ab).normalize();
    for (let k = 0; k < 3; k++) {
      normals.push(cb.x, cb.y, cb.z);
      colors.push(col.r, col.g, col.b);
    }
  };

  const cream = new THREE.Color("#f8f1df");
  const coral = new THREE.Color("#d94432");
  const gold = new THREE.Color("#e8ab38");

  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const x0 = Math.cos(a0) * radius;
    const z0 = Math.sin(a0) * radius;
    const x1 = Math.cos(a1) * radius;
    const z1 = Math.sin(a1) * radius;
    const col = i % 2 === 0 ? coral : cream;
    pushTri(0, rise, 0, x1, 0, z1, x0, 0, z0, col);
    // Scalloped valance trim
    const valCol = i % 2 === 0 ? gold : coral;
    pushTri(x0, 0, z0, x1, 0, z1, x1 * 1.01, -droop, z1 * 1.01, valCol);
    pushTri(x0, 0, z0, x1 * 1.01, -droop, z1 * 1.01, x0 * 1.01, -droop, z0 * 1.01, valCol);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeBoundingSphere();
  return geo;
}

/** Curved U-channel concrete skate half-pipe geometry extruded along Z. */
function createSkateHalfpipeGeometry(width = 8.4, length = 11.4, height = 1.45): THREE.BufferGeometry {
  const halfW = width / 2;
  const flatHalf = 1.55;
  const shape = new THREE.Shape();
  shape.moveTo(-halfW, height);
  shape.lineTo(-halfW + 0.55, height);
  shape.quadraticCurveTo(-flatHalf - 0.35, 0.24, -flatHalf, 0.22);
  shape.lineTo(flatHalf, 0.22);
  shape.quadraticCurveTo(flatHalf + 0.35, 0.24, halfW - 0.55, height);
  shape.lineTo(halfW, height);
  shape.lineTo(halfW, 0);
  shape.lineTo(-halfW, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false, steps: 1 });
  geo.translate(0, 0, -length / 2);
  geo.computeVertexNormals();
  return geo;
}

/* --------------------- 1. Sunset Pier Mid-Deck Amusement Plaza & Dining */

export function SunsetPierAmusementPlaza({
  plankTex,
  lampEmissive,
}: {
  plankTex: THREE.DataTexture;
  lampEmissive: number;
}) {
  const wheelRef = useRef<THREE.Group>(null);
  const gondolaRefs = useRef<Array<THREE.Group | null>>([]);
  const carouselTurntableRef = useRef<THREE.Group>(null);
  const horseRefs = useRef<Array<THREE.Group | null>>([]);

  const domeGeo = useMemo(() => createCarouselDomeGeometry(12, 4.45, 1.62, 0.26), []);
  const wheelTicketSign = useMemo(
    () => billboardTexture(["КОЛЕСО ОБОЗРЕНИЯ", "PACIFIC WHEEL"], "#fff5df", "#1a4a69"),
    [],
  );
  const arcadeSign = useMemo(
    () => billboardTexture(["PIER ARCADE", "ИГРЫ · ПРИЗЫ · ТИР"], "#fff3d6", "#7a234a"),
    [],
  );
  const seafoodSign = useMemo(
    () => billboardTexture(["CAPTAIN'S GRILL", "FISH & CHIPS · CRAB"], "#f9f3e3", "#1b4459"),
    [],
  );

  useEffect(
    () => () => {
      domeGeo.dispose();
      wheelTicketSign.dispose();
      arcadeSign.dispose();
      seafoodSign.dispose();
    },
    [domeGeo, wheelTicketSign, arcadeSign, seafoodSign],
  );

  const gondolaColors = useMemo(
    () => [
      "#e3533d",
      "#2499a8",
      "#f0b138",
      "#3674b5",
      "#db4f79",
      "#2ca67c",
      "#e3533d",
      "#2499a8",
      "#f0b138",
      "#3674b5",
      "#db4f79",
      "#2ca67c",
    ],
    [],
  );

  const carouselSteedColors = useMemo(
    () => ["#f6f1e6", "#d95643", "#ecd08b", "#3a89a8", "#f6f1e6", "#e58068", "#dfc07c", "#479989"],
    [],
  );

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const wheelAngle = t * 0.28;
    if (wheelRef.current) {
      // Wheel sits in X-Y plane (axle along Z), so rotate around Z!
      wheelRef.current.rotation.z = wheelAngle;
    }
    // Counter-rotate every gondola cabin so passengers always hang upright under gravity
    for (let i = 0; i < gondolaRefs.current.length; i++) {
      const g = gondolaRefs.current[i];
      if (g) g.rotation.z = -wheelAngle + Math.sin(t * 1.5 + i) * 0.035;
    }

    if (carouselTurntableRef.current) {
      carouselTurntableRef.current.rotation.y = -t * 0.65;
    }
    for (let i = 0; i < horseRefs.current.length; i++) {
      const h = horseRefs.current[i];
      if (h) h.position.y = 1.05 + Math.sin(t * 2.6 + (i * Math.PI) / 2) * 0.22;
    }
  });

  const apronLen = OCEAN_PIER.amusementMaxX - OCEAN_PIER.amusementMinX; // 30 m
  const apronCenterX = (OCEAN_PIER.amusementMinX + OCEAN_PIER.amusementMaxX) / 2; // -329
  const wingDepth = OCEAN_PIER.amusementHalfWidth - OCEAN_PIER.halfWidth; // 9.4 m each side
  const wingCenterOffset = OCEAN_PIER.halfWidth + wingDepth / 2; // 8.8 m

  const wheelRadius = 8.6;
  const wheelHubY = 11.2;

  return (
    <group>
      {/* North & South Widened Timber Amusement Deck Wings */}
      {[-1, 1].map((side) => {
        const wz = OCEAN_PIER.z + side * wingCenterOffset;
        const outerZ = OCEAN_PIER.z + side * (OCEAN_PIER.amusementHalfWidth - 0.14);
        return (
          <group key={side}>
            <mesh position={[apronCenterX, OCEAN_PIER.deckY - 0.12, wz]} castShadow receiveShadow>
              <boxGeometry args={[apronLen, 0.24, wingDepth]} />
              <meshStandardMaterial map={plankTex} roughness={0.84} />
            </mesh>
            {/* Outer stringer beam */}
            <mesh position={[apronCenterX, OCEAN_PIER.deckY - 0.34, outerZ]}>
              <boxGeometry args={[apronLen, 0.26, 0.28]} />
              <meshStandardMaterial color="#4a3727" roughness={0.92} />
            </mesh>
            {/* Supporting Ocean Pilings & Cross-Braced Trestle Bents under Amusement Wings */}
            {[-341, -333, -325, -317].map((px) => (
              <group key={px} position={[px, 0, 0]}>
                <mesh position={[0, OCEAN_PIER.deckY - 0.52, wz]}>
                  <boxGeometry args={[0.32, 0.26, wingDepth - 0.4]} />
                  <meshStandardMaterial color="#4c3828" roughness={0.92} />
                </mesh>
                {[side * 7.2, side * 12.6].map((pz) => (
                  <group key={pz} position={[0, 0, OCEAN_PIER.z + pz]}>
                    <mesh position={[0, OCEAN_PIER.deckY - 2.15, 0]} castShadow>
                      <cylinderGeometry args={[0.23, 0.26, 4.2, 8]} />
                      <meshStandardMaterial color="#523d2b" roughness={0.94} />
                    </mesh>
                    <mesh position={[0, -0.15, 0]}>
                      <cylinderGeometry args={[0.27, 0.28, 0.85, 8]} />
                      <meshStandardMaterial color="#2a332d" roughness={0.98} />
                    </mesh>
                  </group>
                ))}
                {/* Diagonal X cross-bracing under wing */}
                {[-1, 1].map((d) => (
                  <mesh key={d} position={[0, OCEAN_PIER.deckY - 1.35, OCEAN_PIER.z + side * 9.9]} rotation-x={d * 1.05}>
                    <boxGeometry args={[0.12, 0.14, 6.2]} />
                    <meshStandardMaterial color="#5c4430" roughness={0.92} />
                  </mesh>
                ))}
              </group>
            ))}

            {/* Outer Wing Wooden Balustrade + Side Return Balustrades */}
            <mesh position={[apronCenterX, OCEAN_PIER.deckY + 0.96, outerZ]} castShadow>
              <boxGeometry args={[apronLen, 0.1, 0.16]} />
              <meshStandardMaterial color="#876342" roughness={0.82} />
            </mesh>
            <mesh position={[apronCenterX, OCEAN_PIER.deckY + 0.52, outerZ]}>
              <boxGeometry args={[apronLen, 0.07, 0.09]} />
              <meshStandardMaterial color="#7a593c" roughness={0.85} />
            </mesh>
            {[OCEAN_PIER.amusementMinX + 0.14, OCEAN_PIER.amusementMaxX - 0.14].map((rx) => (
              <group key={rx} position={[rx, OCEAN_PIER.deckY, wz]}>
                <mesh position={[0, 0.96, 0]} castShadow>
                  <boxGeometry args={[0.16, 0.1, wingDepth]} />
                  <meshStandardMaterial color="#876342" roughness={0.82} />
                </mesh>
                <mesh position={[0, 0.52, 0]}>
                  <boxGeometry args={[0.09, 0.07, wingDepth]} />
                  <meshStandardMaterial color="#7a593c" roughness={0.85} />
                </mesh>
              </group>
            ))}
            {[-343, -338, -333, -328, -323, -318, -314.5].map((px, idx) => (
              <group key={px}>
                <mesh position={[px, OCEAN_PIER.deckY + 0.5, outerZ]} castShadow>
                  <boxGeometry args={[0.13, 1.0, 0.13]} />
                  <meshStandardMaterial color="#6b4d34" roughness={0.86} />
                </mesh>
                {idx % 3 === 1 && (
                  <mesh position={[px + 1.8, OCEAN_PIER.deckY + 0.56, outerZ + side * 0.12]}>
                    <torusGeometry args={[0.32, 0.09, 8, 16]} />
                    <meshStandardMaterial color="#df4231" roughness={0.6} />
                  </mesh>
                )}
              </group>
            ))}
          </group>
        );
      })}

      {/* 1A. GIANT ILLUMINATED COASTAL FERRIS WHEEL ("Pacific Sunset Wheel") on North Apron */}
      <group position={[-328, OCEAN_PIER.deckY, OCEAN_PIER.z + 9.3]}>
        {/* Raised Timber Boarding Platform & Ticket Booth */}
        <mesh position={[0, 0.24, 0]} castShadow receiveShadow>
          <boxGeometry args={[14.4, 0.48, 5.4]} />
          <meshStandardMaterial color="#7d593b" roughness={0.85} />
        </mesh>
        {/* Steps from main pier promenade onto Ferris Wheel boarding platform */}
        <mesh position={[0, 0.12, -3.05]} castShadow receiveShadow>
          <boxGeometry args={[4.2, 0.24, 0.72]} />
          <meshStandardMaterial color="#8f6745" roughness={0.84} />
        </mesh>
        {/* Ticket Booth on East corner of platform */}
        <group position={[5.6, 0.48, -1.55]}>
          <mesh position={[0, 1.15, 0]} castShadow>
            <boxGeometry args={[2.2, 2.3, 1.8]} />
            <meshStandardMaterial color="#f4efe3" roughness={0.78} />
          </mesh>
          <mesh position={[0, 1.25, -0.92]} rotation-y={Math.PI}>
            <planeGeometry args={[1.35, 0.92]} />
            <meshStandardMaterial
              color="#28495c"
              emissive="#ffc97d"
              emissiveIntensity={0.4 + lampEmissive * 0.95}
            />
          </mesh>
          <mesh position={[0, 2.55, 0]} rotation-y={Math.PI / 4} castShadow>
            <coneGeometry args={[1.78, 0.78, 4]} />
            <meshStandardMaterial color="#1d5678" roughness={0.76} />
          </mesh>
          <mesh position={[0, 2.08, -0.93]} rotation-y={Math.PI}>
            <planeGeometry args={[2.05, 0.42]} />
            <meshStandardMaterial map={wheelTicketSign} roughness={0.62} />
          </mesh>
        </group>

        {/* Heavy 4-Leg Steel A-Frame Support Towers */}
        {[-1.35, 1.35].map((az) => (
          <group key={az} position={[0, 0.48, az]}>
            <mesh position={[-2.95, wheelHubY / 2 - 0.1, 0]} rotation-z={-0.26} castShadow>
              <boxGeometry args={[0.34, wheelHubY + 0.4, 0.34]} />
              <meshStandardMaterial color="#1d3b52" metalness={0.58} roughness={0.38} />
            </mesh>
            <mesh position={[2.95, wheelHubY / 2 - 0.1, 0]} rotation-z={0.26} castShadow>
              <boxGeometry args={[0.34, wheelHubY + 0.4, 0.34]} />
              <meshStandardMaterial color="#1d3b52" metalness={0.58} roughness={0.38} />
            </mesh>
            <mesh position={[0, 4.6, 0]}>
              <boxGeometry args={[3.9, 0.24, 0.24]} />
              <meshStandardMaterial color="#1d3b52" metalness={0.55} roughness={0.4} />
            </mesh>
          </group>
        ))}

        {/* Central Steel Axle & Glowing Starburst Hub */}
        <mesh position={[0, wheelHubY + 0.48, 0]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.48, 0.48, 3.3, 14]} />
          <meshStandardMaterial color="#e5edf2" metalness={0.68} roughness={0.3} />
        </mesh>
        {[-1.42, 1.42].map((hz) => (
          <mesh key={hz} position={[0, wheelHubY + 0.48, hz]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[1.18, 1.18, 0.14, 16]} />
            <meshStandardMaterial
              color="#fff0c9"
              emissive="#ffaa44"
              emissiveIntensity={0.85 + lampEmissive * 1.8}
              roughness={0.25}
            />
          </mesh>
        ))}

        {/* Rotating Spoked Ferris Wheel Rim & 12 Self-Leveling Gondola Cabins */}
        <group ref={wheelRef} position={[0, wheelHubY + 0.48, 0]}>
          {/* Dual Outer & Inner Steel Rims */}
          {[-0.95, 0.95].map((rz) => (
            <group key={rz} position={[0, 0, rz]}>
              <mesh>
                <torusGeometry args={[wheelRadius, 0.13, 10, 48]} />
                <meshStandardMaterial color="#f2f5f7" metalness={0.5} roughness={0.35} />
              </mesh>
              <mesh>
                <torusGeometry args={[wheelRadius * 0.64, 0.08, 8, 36]} />
                <meshStandardMaterial
                  color="#ffe4b5"
                  emissive="#ff7b47"
                  emissiveIntensity={0.55 + lampEmissive * 1.55}
                  roughness={0.3}
                />
              </mesh>
            </group>
          ))}

          {/* 12 Radial Spoke Trusses, Rim Lights & Self-Leveling Gondola Cabins */}
          {gondolaColors.map((col, idx) => {
            const ang = (idx / 12) * Math.PI * 2;
            const gx = Math.cos(ang) * wheelRadius;
            const gy = Math.sin(ang) * wheelRadius;
            return (
              <group key={idx}>
                {/* Twin steel radial spokes */}
                {[-0.95, 0.95].map((sz) => (
                  <mesh
                    key={sz}
                    position={[gx / 2, gy / 2, sz]}
                    rotation-z={ang + Math.PI / 2}
                  >
                    <cylinderGeometry args={[0.045, 0.055, wheelRadius, 6]} />
                    <meshStandardMaterial color="#dce4eb" metalness={0.52} roughness={0.38} />
                  </mesh>
                ))}
                {/* Horizontal cross-bar axle from which gondola hangs */}
                <mesh position={[gx, gy, 0]} rotation-x={Math.PI / 2}>
                  <cylinderGeometry args={[0.06, 0.06, 2.05, 8]} />
                  <meshStandardMaterial color="#cfd8e0" metalness={0.6} roughness={0.35} />
                </mesh>
                {/* Glowing neon rim jewel light */}
                {[-1.06, 1.06].map((lz) => (
                  <mesh key={lz} position={[gx, gy, lz]}>
                    <sphereGeometry args={[0.14, 8, 6]} />
                    <meshStandardMaterial
                      color="#fff3d1"
                      emissive={idx % 2 === 0 ? "#ffb246" : "#ff5f6d"}
                      emissiveIntensity={0.85 + lampEmissive * 1.95}
                    />
                  </mesh>
                ))}

                {/* Counter-rotating Upright Gondola Cabin */}
                <group
                  ref={(el) => { gondolaRefs.current[idx] = el; }}
                  position={[gx, gy, 0]}
                >
                  {/* Hanger yoke arms */}
                  {[-0.68, 0.68].map((yz) => (
                    <mesh key={yz} position={[0, -0.58, yz]}>
                      <cylinderGeometry args={[0.03, 0.03, 1.15, 6]} />
                      <meshStandardMaterial color="#d8e0e6" metalness={0.6} roughness={0.35} />
                    </mesh>
                  ))}
                  {/* Gondola canopy roof */}
                  <mesh position={[0, -1.08, 0]} castShadow>
                    <cylinderGeometry args={[0.92, 1.02, 0.22, 8]} />
                    <meshStandardMaterial color="#f7f4eb" roughness={0.62} />
                  </mesh>
                  {/* Glazed upper observation band */}
                  <mesh position={[0, -1.48, 0]}>
                    <cylinderGeometry args={[0.84, 0.82, 0.58, 8]} />
                    <meshStandardMaterial
                      color="#264759"
                      emissive="#ffd291"
                      emissiveIntensity={0.22 + lampEmissive * 0.75}
                      roughness={0.18}
                      metalness={0.35}
                    />
                  </mesh>
                  {/* Painted colorful lower gondola tub */}
                  <mesh position={[0, -2.02, 0]} castShadow>
                    <cylinderGeometry args={[0.82, 0.64, 0.62, 8]} />
                    <meshStandardMaterial color={col} roughness={0.42} metalness={0.14} />
                  </mesh>
                </group>
              </group>
            );
          })}
        </group>
      </group>

      {/* 1B. RETRO PIER ARCADE BOOTH beside the Ferris Wheel */}
      <group position={[-340.2, OCEAN_PIER.deckY, OCEAN_PIER.z + 9.5]}>
        <mesh position={[0, 1.65, 0]} castShadow receiveShadow>
          <boxGeometry args={[4.8, 3.3, 4.2]} />
          <meshStandardMaterial color="#f2eadb" roughness={0.78} />
        </mesh>
        {/* Open arcade recessed interior facing south toward main pier */}
        <mesh position={[0, 1.42, -2.12]} rotation-y={Math.PI}>
          <planeGeometry args={[3.7, 2.15]} />
          <meshStandardMaterial color="#1e1930" roughness={0.85} />
        </mesh>
        {/* Glowing retro arcade cabinet screens inside */}
        {[-1.2, -0.4, 0.4, 1.2].map((ax, i) => (
          <mesh key={ax} position={[ax, 1.45, -2.14]} rotation-y={Math.PI}>
            <planeGeometry args={[0.52, 0.74]} />
            <meshStandardMaterial
              color="#ffffff"
              emissive={i % 2 === 0 ? "#33d6e8" : "#ff5992"}
              emissiveIntensity={0.85 + lampEmissive * 1.3}
            />
          </mesh>
        ))}
        {/* Neon rooftop cornice & Pier Arcade billboard */}
        <mesh position={[0, 3.52, 0]} castShadow>
          <boxGeometry args={[5.1, 0.48, 4.5]} />
          <meshStandardMaterial color="#7a234a" roughness={0.7} />
        </mesh>
        <mesh position={[0, 3.02, -2.14]} rotation-y={Math.PI}>
          <planeGeometry args={[4.2, 0.78]} />
          <meshStandardMaterial
            map={arcadeSign}
            emissive="#ff9ad0"
            emissiveMap={arcadeSign}
            emissiveIntensity={0.28 + lampEmissive * 0.85}
            roughness={0.55}
          />
        </mesh>
      </group>

      {/* 1C. VINTAGE COASTAL CAROUSEL PAVILION ("Морская Карусель") on South Apron */}
      <group position={[-328, OCEAN_PIER.deckY, OCEAN_PIER.z - 8.2]}>
        {/* Stepped octagonal mahogany base */}
        <mesh position={[0, 0.16, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[4.35, 4.55, 0.32, 16]} />
          <meshStandardMaterial color="#7c4f32" roughness={0.78} />
        </mesh>
        {/* Central mirrored brass carousel drum */}
        <mesh position={[0, 1.95, 0]} castShadow>
          <cylinderGeometry args={[0.92, 0.98, 3.3, 12]} />
          <meshStandardMaterial color="#e3bd68" metalness={0.68} roughness={0.26} />
        </mesh>

        {/* Rotating Turntable, Brass Poles & Bobbing Painted Carousel Steeds */}
        <group ref={carouselTurntableRef} position={[0, 0.34, 0]}>
          <mesh receiveShadow>
            <cylinderGeometry args={[3.95, 3.95, 0.1, 20]} />
            <meshStandardMaterial color="#a97548" roughness={0.68} />
          </mesh>
          {carouselSteedColors.map((col, idx) => {
            const ang = (idx / 8) * Math.PI * 2;
            const r = 2.85;
            const hx = Math.cos(ang) * r;
            const hz = Math.sin(ang) * r;
            return (
              <group key={idx} position={[hx, 0, hz]} rotation-y={-ang}>
                {/* Polished brass pole */}
                <mesh position={[0, 1.65, 0]}>
                  <cylinderGeometry args={[0.04, 0.04, 3.2, 8]} />
                  <meshStandardMaterial color="#dfba5f" metalness={0.78} roughness={0.22} />
                </mesh>
                {/* Bobbing painted carousel mount */}
                <group ref={(el) => { horseRefs.current[idx] = el; }} position={[0, 1.05, 0]}>
                  <mesh castShadow rotation-x={Math.PI / 2}>
                    <capsuleGeometry args={[0.22, 0.68, 4, 8]} />
                    <meshStandardMaterial color={col} roughness={0.42} />
                  </mesh>
                  {/* Neck & head */}
                  <mesh position={[0, 0.34, 0.38]} rotation-x={-0.38} castShadow>
                    <capsuleGeometry args={[0.13, 0.38, 4, 6]} />
                    <meshStandardMaterial color={col} roughness={0.42} />
                  </mesh>
                  {/* Crimson saddle */}
                  <mesh position={[0, 0.21, -0.02]}>
                    <boxGeometry args={[0.32, 0.1, 0.36]} />
                    <meshStandardMaterial color="#b53328" roughness={0.65} />
                  </mesh>
                </group>
              </group>
            );
          })}
        </group>

        {/* Scalloped 12-Wedge Striped Carousel Roof, Marquee Lights & Brass Finial */}
        <mesh position={[0, 3.45, 0]}>
          <cylinderGeometry args={[4.38, 4.38, 0.36, 16]} />
          <meshStandardMaterial color="#e6b347" roughness={0.55} metalness={0.3} />
        </mesh>
        <mesh position={[0, 3.62, 0]} geometry={domeGeo} castShadow>
          <meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={0.72} />
        </mesh>
        {Array.from({ length: 12 }, (_, idx) => {
          const a = (idx / 12) * Math.PI * 2;
          return (
            <mesh key={idx} position={[Math.cos(a) * 4.44, 3.44, Math.sin(a) * 4.44]}>
              <sphereGeometry args={[0.095, 8, 6]} />
              <meshStandardMaterial
                color="#fff3cf"
                emissive="#ffb648"
                emissiveIntensity={0.8 + lampEmissive * 1.85}
              />
            </mesh>
          );
        })}
        <mesh position={[0, 5.58, 0]}>
          <cylinderGeometry args={[0.03, 0.08, 0.72, 8]} />
          <meshStandardMaterial color="#dfb656" metalness={0.75} roughness={0.25} />
        </mesh>
      </group>

      {/* 1D. CAPTAIN'S FISH & CHIPS SEAFOOD GRILL + PICNIC TABLES on South Pier Apron */}
      <group position={[-304.3, OCEAN_PIER.deckY, OCEAN_PIER.z - 2.75]}>
        <mesh position={[0, 1.32, 0]} castShadow receiveShadow>
          <boxGeometry args={[5.4, 2.64, 2.1]} />
          <meshStandardMaterial color="#274b63" roughness={0.8} />
        </mesh>
        {/* White clapboard corner trim & serving counter facing north (+Z) */}
        <mesh position={[0, 0.84, 1.22]} castShadow>
          <boxGeometry args={[4.2, 0.1, 0.44]} />
          <meshStandardMaterial color="#efeae0" roughness={0.78} />
        </mesh>
        <mesh position={[0, 1.38, 1.06]}>
          <planeGeometry args={[2.9, 1.02]} />
          <meshStandardMaterial
            color="#37281e"
            emissive="#ffc578"
            emissiveIntensity={0.42 + lampEmissive * 0.95}
          />
        </mesh>
        {/* Brass nautical porthole windows */}
        {[-2.05, 2.05].map((px) => (
          <mesh key={px} position={[px, 1.48, 1.07]}>
            <torusGeometry args={[0.28, 0.055, 8, 16]} />
            <meshStandardMaterial color="#cfa046" metalness={0.72} roughness={0.28} />
          </mesh>
        ))}
        {/* Pitched cedar shingle roof, copper flue & Captain's Grill sign */}
        <mesh position={[0, 3.05, 0]} rotation-y={Math.PI / 4} castShadow>
          <coneGeometry args={[3.55, 1.15, 4]} />
          <meshStandardMaterial color="#784f37" roughness={0.86} />
        </mesh>
        <mesh position={[1.6, 3.45, -0.35]} castShadow>
          <cylinderGeometry args={[0.14, 0.16, 1.1, 8]} />
          <meshStandardMaterial color="#4a7b6f" metalness={0.4} roughness={0.52} />
        </mesh>
        <mesh position={[0, 2.38, 1.08]}>
          <planeGeometry args={[3.8, 0.54]} />
          <meshStandardMaterial map={seafoodSign} roughness={0.62} />
        </mesh>
        {/* Adjacent Pier Dining Picnic Tables on South Apron */}
        {[-3.9, 3.9].map((tx) => (
          <group key={tx} position={[tx, 0, 0.25]}>
            <mesh position={[0, 0.38, 0]} castShadow>
              <boxGeometry args={[1.45, 0.08, 0.95]} />
              <meshStandardMaterial color="#8f6440" roughness={0.84} />
            </mesh>
            <mesh position={[0, 1.15, 0]}>
              <cylinderGeometry args={[0.035, 0.04, 1.8, 6]} />
              <meshStandardMaterial color="#dfd8c8" roughness={0.7} />
            </mesh>
            <mesh position={[0, 2.05, 0]} castShadow>
              <coneGeometry args={[1.15, 0.38, 8]} />
              <meshStandardMaterial color="#d94836" roughness={0.76} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
}

/* --------- 2. Pier Forecourt Plaza, Bike Lane, Crosswalks & Parked Cars */

export function PierForecourtAndParkedCruisers({ lampEmissive }: { lampEmissive: number }) {
  const quality = useQuality();
  const stucco = useMemo(() => stoneStuccoTexture(), []);
  const wheelTireGeo = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 14);
    g.rotateZ(Math.PI / 2);
    return g;
  }, []);
  const wheelRimL = useMemo(() => getWheelAlloyGeometry(0.34, 0.24, -1), []);
  const wheelRimR = useMemo(() => getWheelAlloyGeometry(0.34, 0.24, 1), []);

  useEffect(() => () => wheelTireGeo.dispose(), [wheelTireGeo]);

  return (
    <group>
      {/* Terracotta-Coral Coastal Bike Path along the Promenade (-246.3) */}
      <mesh position={[-246.35, 0.124, -388]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[1.65, 316]} />
        <meshStandardMaterial color="#b3533d" roughness={0.86} />
      </mesh>
      {[-0.78, 0.78].map((bx) => (
        <mesh key={bx} position={[-246.35 + bx, 0.126, -388]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[0.08, 316]} />
          <meshStandardMaterial color="#efeae0" roughness={0.82} />
        </mesh>
      ))}

      {/* Crisp Zebra Pedestrian Crosswalks across Ocean Highway (-235) at Pier (-335) & Lifeguard (-294) */}
      {[OCEAN_PIER.z, BEACH_STRUCTURES.lifeguard.z].map((cz) => (
        <group key={cz} position={[OCEAN_HIGHWAY_X, 0.044, cz]}>
          {[-6.0, -4.5, -3.0, -1.5, 0, 1.5, 3.0, 4.5, 6.0].map((sx) => (
            <mesh key={sx} position={[sx, 0, 0]} rotation-x={-Math.PI / 2}>
              <planeGeometry args={[0.72, 3.6]} />
              <meshStandardMaterial color="#eae5d7" roughness={0.82} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Circular Mosaic Compass-Rose Medallion in Pier Entrance Plaza */}
      <group position={[-249.2, 0.126, OCEAN_PIER.z]}>
        <mesh rotation-x={-Math.PI / 2} receiveShadow>
          <circleGeometry args={[3.85, 32]} />
          <meshStandardMaterial color="#dfd4be" roughness={0.84} />
        </mesh>
        <mesh position={[0, 0.003, 0]} rotation-x={-Math.PI / 2}>
          <ringGeometry args={[2.85, 3.45, 32]} />
          <meshStandardMaterial color="#1d5b73" roughness={0.8} />
        </mesh>
        {[0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4].map((ang, idx) => (
          <mesh key={idx} position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, ang]}>
            <planeGeometry args={[idx % 2 === 0 ? 5.4 : 3.6, 0.34]} />
            <meshStandardMaterial color={idx % 2 === 0 ? "#c44733" : "#d99d38"} roughness={0.78} />
          </mesh>
        ))}
      </group>

      {/* Twin Travertine Wave & Bronze Dolphin Fountains flanking Pier Entrance */}
      {[-7.4, 7.4].map((fz) => (
        <group key={fz} position={[-248.4, 0.12, OCEAN_PIER.z + fz]}>
          <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[1.68, 1.82, 0.56, 18]} />
            <meshStandardMaterial color="#dfd7c6" map={stucco} roughness={0.84} />
          </mesh>
          <mesh position={[0, 0.57, 0]} rotation-x={-Math.PI / 2}>
            <circleGeometry args={[1.46, 18]} />
            <meshStandardMaterial
              color="#22bdd1"
              emissive="#117c8f"
              emissiveIntensity={0.48 + lampEmissive * 0.7}
              roughness={0.14}
            />
          </mesh>
          {/* Central stone pedestal & sculpted bronze leaping wave/dolphin arc */}
          <mesh position={[0, 0.85, 0]} castShadow>
            <cylinderGeometry args={[0.32, 0.44, 0.95, 10]} />
            <meshStandardMaterial color="#d4cbb8" map={stucco} roughness={0.86} />
          </mesh>
          <mesh position={[0, 1.58, 0]} rotation={[0, fz > 0 ? 0.4 : -0.4, Math.PI / 4]} castShadow>
            <torusGeometry args={[0.52, 0.13, 8, 14, Math.PI * 1.15]} />
            <meshStandardMaterial color="#6e5c3e" metalness={0.68} roughness={0.32} />
          </mesh>
          {/* Shimmering translucent fountain spray plume */}
          <mesh position={[0, 1.55, 0]}>
            <coneGeometry args={[0.42, 0.95, 10, 1, true]} />
            <meshBasicMaterial color="#dcf7fa" transparent opacity={0.42} side={THREE.DoubleSide} depthWrite={false} />
          </mesh>
        </group>
      ))}

      {/* Coastal Bike Rack & Parked Beach Cruiser Bicycles near Pier Entrance */}
      <group position={[-250.6, 0.12, OCEAN_PIER.z + 10.4]}>
        {[-0.8, 0, 0.8].map((bz, idx) => (
          <group key={bz} position={[0, 0, bz]}>
            <mesh position={[0, 0.42, 0]}>
              <torusGeometry args={[0.38, 0.03, 6, 12, Math.PI]} />
              <meshStandardMaterial color="#c8d0d6" metalness={0.7} roughness={0.3} />
            </mesh>
            {idx !== 1 && (
              <group position={[0.15, 0.34, 0.18]}>
                {[-0.48, 0.48].map((wx) => (
                  <mesh key={wx} position={[wx, 0, 0]}>
                    <torusGeometry args={[0.31, 0.035, 6, 14]} />
                    <meshStandardMaterial color="#25282b" roughness={0.85} />
                  </mesh>
                ))}
                <mesh position={[0, 0.22, 0]} rotation-z={0.24}>
                  <cylinderGeometry args={[0.025, 0.025, 0.95, 6]} />
                  <meshStandardMaterial color={idx === 0 ? "#2da6af" : "#e36348"} roughness={0.4} metalness={0.3} />
                </mesh>
              </group>
            )}
          </group>
        ))}
      </group>

      {/* 4 Sculpted Clearcoat-Painted Beach Cruiser Vehicles in Outer Stalls of Beach Parking */}
      {COUNTRYSIDE_BEACH_CARS.map((car, idx) => {
        const variant = getVehicleVariant(car.archetype);
        const { dims } = variant;
        return (
          <group key={idx} position={[car.x, 0.038, car.z]} rotation-y={car.yaw}>
            <mesh geometry={variant.body} castShadow={quality.tier !== "low"} receiveShadow>
              <meshPhysicalMaterial
                color={car.color}
                metalness={0.24}
                roughness={0.26}
                clearcoat={1}
                clearcoatRoughness={0.05}
              />
            </mesh>
            <mesh geometry={variant.glass}>
              <meshStandardMaterial color="#0b131a" metalness={0.35} roughness={0.08} transparent opacity={0.88} />
            </mesh>
            <mesh geometry={variant.trim}>
              <meshStandardMaterial color="#181a1d" roughness={0.6} />
            </mesh>
            <mesh geometry={variant.chrome}>
              <meshStandardMaterial color="#dfe4eb" metalness={0.92} roughness={0.18} />
            </mesh>
            <mesh geometry={variant.headlights}>
              <meshStandardMaterial color="#edf2f7" emissive="#cdd8e8" emissiveIntensity={0.15} />
            </mesh>
            <mesh geometry={variant.taillights}>
              <meshStandardMaterial color="#6e0e0e" emissive="#a81818" emissiveIntensity={0.22} />
            </mesh>
            <mesh geometry={variant.plate}>
              <meshStandardMaterial color="#f0efe8" roughness={0.5} />
            </mesh>
            {[dims.frontAxleZ, dims.rearAxleZ].flatMap((az) =>
              [-1, 1].map((side) => (
                <group key={`${az}-${side}`} position={[side * dims.wheelX, dims.wheelRadius, az]}>
                  <mesh geometry={wheelTireGeo}>
                    <meshStandardMaterial color="#151618" roughness={0.9} />
                  </mesh>
                  <mesh geometry={side < 0 ? wheelRimL : wheelRimR}>
                    <meshStandardMaterial color="#c8cdd6" metalness={0.88} roughness={0.24} />
                  </mesh>
                </group>
              )),
            )}
            {/* Strapped Surfboards on Beach Pickup / SUV */}
            {car.surfRack && (
              <group position={[0, car.archetype === "suv" ? 1.72 : 1.18, -0.45]}>
                {[-0.28, 0.28].map((sx, sIdx) => (
                  <mesh key={sx} position={[sx, 0, 0]} rotation={[Math.PI / 2 + (car.archetype === "pickup" ? 0.16 : 0), 0, 0]} castShadow>
                    <capsuleGeometry args={[0.2, 1.65, 4, 8]} />
                    <meshStandardMaterial color={sIdx === 0 ? "#f4be3b" : "#f05c48"} roughness={0.32} />
                  </mesh>
                ))}
              </group>
            )}
          </group>
        );
      })}
    </group>
  );
}

/* ---- 3. Venice-Style Beach Facilities, Boardwalks, Muscle Gym & Skate Bowl */

export function VeniceBeachFacilitiesAndBoardwalks({
  plankTex,
  lampEmissive,
}: {
  plankTex: THREE.DataTexture;
  lampEmissive: number;
}) {
  const quality = useQuality();
  const fireFlameRef = useRef<THREE.Mesh>(null);
  const stucco = useMemo(() => stoneStuccoTexture(), []);
  const skateBowlGeo = useMemo(() => createSkateHalfpipeGeometry(8.4, 11.4, 1.42), []);
  const surfShopSign = useMemo(
    () => billboardTexture(["SURF & SUP RENTALS", "ПРОКАТ ДОСОК · УРОКИ"], "#f8f4e6", "#1a6873"),
    [],
  );
  const surfReportSign = useMemo(
    () => billboardTexture(["ВОЛНА 1.5 М · СЕТ 8С", "ВОДА +23° · ВЕТЕР ЮЗ"], "#20333b", "#d9f4fa"),
    [],
  );
  const skateMuralTex = useMemo(
    () => billboardTexture(["GOLDEN BEACH SKATE", "VENICE WAVE BOWL"], "#ffbe5c", "#1d4b6e"),
    [],
  );

  useEffect(
    () => () => {
      skateBowlGeo.dispose();
      surfShopSign.dispose();
      surfReportSign.dispose();
      skateMuralTex.dispose();
    },
    [skateBowlGeo, surfShopSign, surfReportSign, skateMuralTex],
  );

  useFrame(({ clock }) => {
    if (fireFlameRef.current) {
      const t = clock.elapsedTime;
      const s = 0.92 + Math.sin(t * 10.5) * 0.11;
      fireFlameRef.current.scale.set(s, 0.9 + Math.cos(t * 13.8) * 0.15, s);
    }
  });

  const cabanaColors = ["#3a94b5", "#e2634d", "#45a68c", "#ebb13d"];

  return (
    <group>
      {/* Slatted Timber Sand-Walkways across Hot Dry Sand */}
      {[
        { x: -263.5, z: -294, lenX: 16.5, lenZ: 2.1 }, // To Lifeguard Tower
        { x: -259.5, z: -358, lenX: 9.0, lenZ: 2.1 }, // South of Pier
        { x: -263.5, z: -424, lenX: 16.5, lenZ: 2.1 }, // To Volleyball Court
      ].map((p, idx) => (
        <mesh key={idx} position={[p.x, 0.075, p.z]} rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[p.lenX, p.lenZ]} />
          <meshStandardMaterial map={plankTex} roughness={0.88} />
        </mesh>
      ))}

      {/* 3A. SURF & SUP RENTAL SHACK (-258.5, -268) */}
      <group position={[BEACH_STRUCTURES.surfShop.x, 0.06, BEACH_STRUCTURES.surfShop.z]}>
        <mesh position={[0, 0.1, 0]} receiveShadow castShadow>
          <boxGeometry args={[6.4, 0.2, 7.6]} />
          <meshStandardMaterial map={plankTex} roughness={0.86} />
        </mesh>
        <mesh position={[0.35, 1.45, 0]} castShadow receiveShadow>
          <boxGeometry args={[4.4, 2.5, 5.8]} />
          <meshStandardMaterial color="#cfe6e3" roughness={0.8} />
        </mesh>
        {/* Slanted corrugated coastal roof */}
        <mesh position={[0.15, 2.88, 0]} rotation-z={0.14} castShadow>
          <boxGeometry args={[5.8, 0.18, 6.6]} />
          <meshStandardMaterial color="#236873" metalness={0.28} roughness={0.58} />
        </mesh>
        {/* Open rental window facing boardwalk (+X) & Ocean (-X) */}
        <mesh position={[2.57, 1.45, 0]} rotation-y={Math.PI / 2}>
          <planeGeometry args={[3.4, 1.15]} />
          <meshStandardMaterial
            color="#2b424a"
            emissive="#ffc980"
            emissiveIntensity={0.3 + lampEmissive * 0.85}
          />
        </mesh>
        <mesh position={[-1.88, 2.32, 0]} rotation-y={-Math.PI / 2}>
          <planeGeometry args={[4.2, 0.68]} />
          <meshStandardMaterial map={surfShopSign} roughness={0.62} />
        </mesh>
        <mesh position={[2.58, 2.32, 0]} rotation-y={Math.PI / 2}>
          <planeGeometry args={[4.2, 0.68]} />
          <meshStandardMaterial map={surfShopSign} roughness={0.62} />
        </mesh>
        {/* Surf Report Chalkboard A-Frame */}
        <mesh position={[2.75, 0.72, 3.15]} rotation={[0, 0.35, -0.14]} castShadow>
          <boxGeometry args={[0.08, 1.15, 0.88]} />
          <meshStandardMaterial map={surfReportSign} roughness={0.78} />
        </mesh>
        {/* Lineup of 7 Colorful Epoxy Longboards & SUP Boards leaning on Display Rack */}
        {[
          [-2.3, "#f25b44"],
          [-1.55, "#28b0ba"],
          [-0.8, "#f4be3b"],
          [-0.05, "#3a78bd"],
          [0.7, "#ea7392"],
          [1.45, "#42b883"],
          [2.2, "#f28d35"],
        ].map(([bz, col], idx) => (
          <mesh key={idx} position={[-2.35, 1.28, Number(bz)]} rotation={[0.06, 0, -0.22]} castShadow>
            <capsuleGeometry args={[0.21, 1.92, 4, 8]} />
            <meshStandardMaterial color={String(col)} roughness={0.3} metalness={0.14} />
          </mesh>
        ))}
      </group>

      {/* 3B. COLORFUL BEACH CHANGING CABANAS & TILED OUTDOOR RINSE SHOWERS (-256.8, -316) */}
      <group position={[BEACH_STRUCTURES.cabanas.x, 0.07, BEACH_STRUCTURES.cabanas.z]}>
        {cabanaColors.map((col, idx) => {
          const cz = -3.45 + idx * 2.3;
          return (
            <group key={idx} position={[0, 0, cz]}>
              <mesh position={[0, 1.18, 0]} castShadow receiveShadow>
                <boxGeometry args={[2.15, 2.36, 1.85]} />
                <meshStandardMaterial color={col} roughness={0.78} />
              </mesh>
              {/* White corner pilasters & louvered cabana door */}
              <mesh position={[-1.09, 1.08, 0]} rotation-y={-Math.PI / 2}>
                <planeGeometry args={[0.92, 1.88]} />
                <meshStandardMaterial color="#f5f1e8" roughness={0.75} />
              </mesh>
              <mesh position={[0, 2.68, 0]} rotation-y={Math.PI / 4} castShadow>
                <coneGeometry args={[1.68, 0.72, 4]} />
                <meshStandardMaterial color="#f7f3ea" roughness={0.76} />
              </mesh>
            </group>
          );
        })}

        {/* Travertine Outdoor Beach Shower Pad & 3 Chrome Gooseneck Showers */}
        <group position={[-0.2, 0.02, -6.6]}>
          <mesh rotation-x={-Math.PI / 2} receiveShadow>
            <planeGeometry args={[3.4, 3.8]} />
            <meshStandardMaterial color="#dad1bf" map={stucco} roughness={0.55} />
          </mesh>
          {[-1.1, 0, 1.1].map((sz) => (
            <group key={sz} position={[0.85, 0, sz]}>
              <mesh position={[0, 1.18, 0]} castShadow>
                <cylinderGeometry args={[0.045, 0.055, 2.36, 8]} />
                <meshStandardMaterial color="#d8e0e6" metalness={0.85} roughness={0.2} />
              </mesh>
              <mesh position={[-0.28, 2.32, 0]} rotation-z={0.55}>
                <cylinderGeometry args={[0.03, 0.03, 0.55, 6]} />
                <meshStandardMaterial color="#d8e0e6" metalness={0.85} roughness={0.2} />
              </mesh>
              <mesh position={[-0.48, 2.18, 0]}>
                <coneGeometry args={[0.12, 0.14, 8]} />
                <meshStandardMaterial color="#cfd8de" metalness={0.85} roughness={0.22} />
              </mesh>
            </group>
          ))}
        </group>
      </group>

      {/* 3C. TIKI SUNSET BONFIRE LOUNGE & POLYNESIAN OUTRIGGER CANOE (-270, -390) */}
      <group position={[BEACH_STRUCTURES.firepit.x, 0.04, BEACH_STRUCTURES.firepit.z]}>
        {/* Circular stone firepit collar, logs & flickering sunset flames */}
        <mesh position={[0, 0.18, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[1.22, 1.35, 0.36, 16]} />
          <meshStandardMaterial color="#7d766b" map={stucco} roughness={0.92} />
        </mesh>
        <mesh position={[0, 0.37, 0]} rotation-x={-Math.PI / 2}>
          <circleGeometry args={[1.02, 16]} />
          <meshStandardMaterial color="#2a211c" emissive="#bf4315" emissiveIntensity={0.65} roughness={0.95} />
        </mesh>
        <mesh ref={fireFlameRef} position={[0, 0.72, 0]}>
          <coneGeometry args={[0.48, 1.08, 7]} />
          <meshBasicMaterial color="#ff932b" />
        </mesh>
        <mesh position={[0, 0.55, 0]}>
          <coneGeometry args={[0.26, 0.68, 6]} />
          <meshBasicMaterial color="#fff1a8" />
        </mesh>
        {quality.tier !== "low" && (
          <pointLight position={[0, 1.35, 0]} color="#ff9838" intensity={2.8 + lampEmissive * 5.0} distance={16} decay={2} />
        )}

        {/* Ring of 6 Colorful Wooden Adirondack Beach Chairs */}
        {Array.from({ length: 6 }, (_, idx) => {
          const ang = (idx / 6) * Math.PI * 2 + 0.3;
          const cx = Math.cos(ang) * 2.85;
          const cz = Math.sin(ang) * 2.85;
          const cols = ["#e25b45", "#2b96a6", "#f0b43a", "#3d78b2", "#e25b45", "#2b96a6"];
          return (
            <group key={idx} position={[cx, 0, cz]} rotation-y={-ang + Math.PI / 2}>
              <mesh position={[0, 0.28, 0]} rotation-x={-0.15} castShadow>
                <boxGeometry args={[0.72, 0.08, 0.68]} />
                <meshStandardMaterial color={cols[idx]} roughness={0.78} />
              </mesh>
              <mesh position={[0, 0.62, -0.28]} rotation-x={-0.34} castShadow>
                <boxGeometry args={[0.68, 0.74, 0.08]} />
                <meshStandardMaterial color={cols[idx]} roughness={0.78} />
              </mesh>
            </group>
          );
        })}

        {/* Classic Wooden Polynesian Outrigger Canoe resting on the Sand */}
        <group position={[-4.8, 0.18, 3.6]} rotation-y={0.22}>
          <mesh scale={[0.65, 0.55, 3.6]} castShadow>
            <cylinderGeometry args={[0.52, 0.36, 1.2, 10]} />
            <meshStandardMaterial color="#8f5834" roughness={0.76} />
          </mesh>
          {/* Outrigger ama float & curvedakas crossbeams */}
          <mesh position={[-1.25, -0.05, 0]} scale={[0.25, 0.25, 2.6]} castShadow>
            <cylinderGeometry args={[0.42, 0.32, 1.0, 8]} />
            <meshStandardMaterial color="#dfc28f" roughness={0.78} />
          </mesh>
          {[-0.8, 0.8].map((az) => (
            <mesh key={az} position={[-0.62, 0.12, az]} rotation-z={Math.PI / 2}>
              <cylinderGeometry args={[0.04, 0.04, 1.35, 6]} />
              <meshStandardMaterial color="#6e4427" roughness={0.85} />
            </mesh>
          ))}
        </group>
      </group>

      {/* 3D. VENICE-STYLE "MUSCLE BEACH" OUTDOOR CALISTHENICS & BARBELL GYM (-261.5, -402) */}
      <group position={[BEACH_STRUCTURES.muscleGym.x, 0.05, BEACH_STRUCTURES.muscleGym.z]}>
        {/* Sand-bordered rubberized athletic workout pad */}
        <mesh position={[0, 0.02, 0]} rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[8.8, 10.6]} />
          <meshStandardMaterial color="#2b5d78" roughness={0.86} />
        </mesh>
        {/* Powder-coated Calisthenics Pull-Up & Monkey-Bar Steel Rig */}
        {[
          [-2.6, -3.2],
          [-2.6, 0],
          [-2.6, 3.2],
          [0.2, -3.2],
          [0.2, 0],
          [0.2, 3.2],
        ].map(([px, pz], idx) => (
          <mesh key={idx} position={[px, 1.32, pz]} castShadow>
            <cylinderGeometry args={[0.055, 0.055, 2.64, 8]} />
            <meshStandardMaterial color="#e04e39" metalness={0.48} roughness={0.42} />
          </mesh>
        ))}
        {/* Overhead monkey-bar rails */}
        {[-2.6, 0.2].map((rx) => (
          <mesh key={rx} position={[rx, 2.54, 0]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.04, 0.04, 6.5, 8]} />
            <meshStandardMaterial color="#25292e" metalness={0.65} roughness={0.35} />
          </mesh>
        ))}
        {[-3.2, -1.6, 0, 1.6, 3.2].map((rz) => (
          <mesh key={rz} position={[-1.2, 2.54, rz]} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.035, 0.035, 2.8, 8]} />
            <meshStandardMaterial color="#d5dce3" metalness={0.75} roughness={0.28} />
          </mesh>
        ))}

        {/* 2 Bench-Press Stations with Olympic Barbells & Cast-Iron Weight Plates */}
        {[-2.0, 2.0].map((bz) => (
          <group key={bz} position={[2.45, 0, bz]}>
            <mesh position={[0, 0.24, 0]} castShadow>
              <boxGeometry args={[1.35, 0.12, 0.38]} />
              <meshStandardMaterial color="#23272b" roughness={0.7} />
            </mesh>
            {/* Barbell chrome shaft & iron discs */}
            <mesh position={[-0.42, 0.78, 0]} rotation-x={Math.PI / 2} castShadow>
              <cylinderGeometry args={[0.025, 0.025, 2.05, 8]} />
              <meshStandardMaterial color="#dce3eb" metalness={0.85} roughness={0.22} />
            </mesh>
            {[-0.86, -0.78, 0.78, 0.86].map((wz, wIdx) => (
              <mesh key={wIdx} position={[-0.42, 0.78, wz]} rotation-x={Math.PI / 2} castShadow>
                <cylinderGeometry args={[0.24, 0.24, 0.045, 12]} />
                <meshStandardMaterial color="#1d2024" metalness={0.55} roughness={0.45} />
              </mesh>
            ))}
          </group>
        ))}

        {/* Architectural Triangular Sun-Shade Canopy Sail overhead */}
        <mesh position={[0, 3.85, 0]} rotation={[-Math.PI / 2 + 0.08, 0, 0.18]} castShadow>
          <circleGeometry args={[5.2, 3]} />
          <meshStandardMaterial color="#f5efe0" side={THREE.DoubleSide} roughness={0.78} />
        </mesh>
      </group>

      {/* 3E. SCULPTED CONCRETE COASTAL SKATE & CRUISER BOWL + STREET-ART MURAL (-260, -444) */}
      <group position={[BEACH_STRUCTURES.skateBowl.x, 0.04, BEACH_STRUCTURES.skateBowl.z]}>
        <mesh geometry={skateBowlGeo} castShadow receiveShadow>
          <meshStandardMaterial color="#c9c3b6" map={stucco} roughness={0.78} />
        </mesh>
        {/* Galvanized steel coping pipes along both quarter-pipe lips */}
        {[-3.65, 3.65].map((cx) => (
          <mesh key={cx} position={[cx, 1.44, 0]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.045, 0.045, 11.4, 8]} />
            <meshStandardMaterial color="#d6dde3" metalness={0.82} roughness={0.24} />
          </mesh>
        ))}
        {/* California Wave Street-Art Mural Wall along East Edge */}
        <mesh position={[4.38, 1.25, 0]} castShadow>
          <boxGeometry args={[0.28, 2.5, 11.2]} />
          <meshStandardMaterial color="#dfd8c8" map={stucco} roughness={0.86} />
        </mesh>
        <mesh position={[4.22, 1.45, 0]} rotation-y={-Math.PI / 2}>
          <planeGeometry args={[9.6, 1.68]} />
          <meshStandardMaterial map={skateMuralTex} roughness={0.68} />
        </mesh>
      </group>

      {/* 3F. SCULPTED SANDCASTLES, ICE COOLERS & BEACH BALLS ON SAND */}
      {[
        { x: -281, z: -282, ball: "#ef5241" },
        { x: -286, z: -312, ball: "#299ec2" },
        { x: -279, z: -362, ball: "#f2ba38" },
        { x: -288, z: -410, ball: "#33b08a" },
      ].map((sc, idx) => (
        <group key={idx} position={[sc.x, 0.01, sc.z]}>
          {/* Multi-turret sandcastle */}
          <mesh position={[0, 0.16, 0]} castShadow>
            <cylinderGeometry args={[0.42, 0.54, 0.32, 10]} />
            <meshStandardMaterial color="#dfc28b" roughness={0.95} />
          </mesh>
          {[-0.26, 0.26].map((tx) => (
            <mesh key={tx} position={[tx, 0.38, 0]} castShadow>
              <cylinderGeometry args={[0.12, 0.15, 0.34, 8]} />
              <meshStandardMaterial color="#dfc28b" roughness={0.95} />
            </mesh>
          ))}
          <mesh position={[0, 0.48, 0]}>
            <coneGeometry args={[0.18, 0.28, 8]} />
            <meshStandardMaterial color="#d8b87e" roughness={0.95} />
          </mesh>
          {/* Beach cooler & colorful beach ball nearby */}
          <mesh position={[1.15, 0.18, 0.45]} castShadow>
            <boxGeometry args={[0.54, 0.36, 0.36]} />
            <meshStandardMaterial color={sc.ball} roughness={0.48} />
          </mesh>
          <mesh position={[1.15, 0.37, 0.45]}>
            <boxGeometry args={[0.56, 0.06, 0.38]} />
            <meshStandardMaterial color="#f6f4ee" roughness={0.45} />
          </mesh>
          <mesh position={[-0.95, 0.22, 0.65]} castShadow>
            <sphereGeometry args={[0.22, 12, 10]} />
            <meshStandardMaterial color={sc.ball} roughness={0.32} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* ------ 4. Living Animated Beachgoers, Volleyball Rally, Surfers & Buoys */

interface BeachActorSpec {
  person: Pedestrian;
  kind: "pierStroller" | "boardwalkStroller" | "lifeguard" | "angler" | "bartender" | "volleyball";
  baseX: number;
  baseY: number;
  baseZ: number;
  span: number;
  speed: number;
  facing: number;
  phase: number;
}

function makeCoastalPerson(
  id: number,
  seedR: () => number,
  shirt: string,
  trousers: string,
  hairStyle: "crop" | "bob" | "ponytail" | "bald",
): Pedestrian {
  const skins = ["#d6ad8c", "#b98766", "#e1bea1", "#c49a76", "#8b604d"];
  const hairs = ["#292621", "#564638", "#ae8b60", "#332d2b", "#867060"];
  const skin = skins[Math.floor(seedR() * skins.length)];
  const hair = hairs[Math.floor(seedR() * hairs.length)];
  return {
    id,
    segment: { avenue: 0, side: 1, x: 0, minZ: -100, maxZ: 100 },
    scope: "full",
    initialDistance: 0,
    direction: 1,
    speed: 1.25,
    height: 1.68 + seedR() * 0.16,
    build: 0.92 + seedR() * 0.16,
    shirt,
    trousers,
    skin,
    hair,
    outfit: {
      shirt,
      coat: null,
      trousers,
      shoes: "#f0ece4",
      skin,
      hair,
      bag: id % 4 === 0 ? "tote" : "none",
      fit: 0.45,
      hairStyle,
      coatLength: 0,
    },
    strideSpeed: 1.25,
    kerbOffset: 8,
    weaveAmplitude: 0,
    weaveRate: 0,
    armSwing: 0.95,
    handsInPockets: false,
    greets: true,
    idlePhase: seedR() * 6.28,
    gaitOffset: seedR() * 6.28,
    walkSeconds: 30,
    pauseSeconds: 4,
    scheduleOffset: 0,
  };
}

export function GoldenBeachLife() {
  const quality = useQuality();
  const rain = useSettings((s) => s.preferences.weather) === "rain";
  const atlas = useMemo(() => getNpcTextureAtlas(), []);

  const groupRef = useRef<THREE.Group>(null);
  const rigsRef = useRef<NpcRig[]>([]);
  const ballRef = useRef<THREE.Mesh>(null);
  const surferRefs = useRef<Array<THREE.Group | null>>([]);
  const buoyRefs = useRef<Array<THREE.Mesh | null>>([]);
  const elapsedRef = useRef(0);

  const actors = useMemo<BeachActorSpec[]>(() => {
    const r = rng(6149);
    const all: BeachActorSpec[] = [
      // Pier strollers walking along the main ocean pier
      {
        person: makeCoastalPerson(901, r, "#f2785c", "#f0eadc", "ponytail"),
        kind: "pierStroller",
        baseX: -312,
        baseY: OCEAN_PIER.deckY,
        baseZ: OCEAN_PIER.z - 1.4,
        span: 46,
        speed: 1.22,
        facing: -Math.PI / 2,
        phase: 0.1,
      },
      {
        person: makeCoastalPerson(902, r, "#2f89a8", "#dfd6c3", "crop"),
        kind: "pierStroller",
        baseX: -308,
        baseY: OCEAN_PIER.deckY,
        baseZ: OCEAN_PIER.z + 0.6,
        span: 42,
        speed: 1.15,
        facing: Math.PI / 2,
        phase: 2.4,
      },
      // Boardwalk strollers along the timber promenade
      {
        person: makeCoastalPerson(903, r, "#f2bc46", "#35536e", "bob"),
        kind: "boardwalkStroller",
        baseX: -249.5,
        baseY: 0.12,
        baseZ: -332,
        span: 48,
        speed: 1.28,
        facing: 0,
        phase: 1.2,
      },
      {
        person: makeCoastalPerson(904, r, "#47a891", "#e8e2d3", "crop"),
        kind: "boardwalkStroller",
        baseX: -250.8,
        baseY: 0.12,
        baseZ: -366,
        span: 44,
        speed: 1.18,
        facing: Math.PI,
        phase: 3.7,
      },
      // Lifeguard standing watch on the elevated Lifeguard Tower catwalk
      {
        person: makeCoastalPerson(905, r, "#d93b2b", "#d93b2b", "crop"),
        kind: "lifeguard",
        baseX: BEACH_STRUCTURES.lifeguard.x - 1.85,
        baseY: 2.86,
        baseZ: BEACH_STRUCTURES.lifeguard.z - 0.5,
        span: 0,
        speed: 0,
        facing: -Math.PI / 2,
        phase: 0.8,
      },
      // Pier Anglers at the Ocean Pier Belvedere edge
      {
        person: makeCoastalPerson(906, r, "#4d7863", "#786c58", "crop"),
        kind: "angler",
        baseX: OCEAN_PIER.tipX + 9.5,
        baseY: OCEAN_PIER.deckY,
        baseZ: OCEAN_PIER.z - 3.35,
        span: 0,
        speed: 0,
        facing: Math.PI,
        phase: 1.9,
      },
      {
        person: makeCoastalPerson(907, r, "#d99e43", "#3d4e5e", "bald"),
        kind: "angler",
        baseX: OCEAN_PIER.tipX + 14.5,
        baseY: OCEAN_PIER.deckY,
        baseZ: OCEAN_PIER.z + 3.35,
        span: 0,
        speed: 0,
        facing: 0,
        phase: 4.1,
      },
      // Tiki Bar Bartender & Patio Guest
      {
        person: makeCoastalPerson(908, r, "#e35b48", "#35393d", "ponytail"),
        kind: "bartender",
        baseX: BEACH_STRUCTURES.beachBar.x - 0.95,
        baseY: 0.29,
        baseZ: BEACH_STRUCTURES.beachBar.z,
        span: 0,
        speed: 0,
        facing: -Math.PI / 2,
        phase: 2.2,
      },
      {
        person: makeCoastalPerson(909, r, "#3b92b5", "#ebe4d5", "bob"),
        kind: "bartender",
        baseX: BEACH_STRUCTURES.beachBar.x - 3.35,
        baseY: 0.29,
        baseZ: BEACH_STRUCTURES.beachBar.z + 0.9,
        span: 0,
        speed: 0,
        facing: Math.PI / 2,
        phase: 5.0,
      },
      // Two Beach Volleyball Players rallying across the net
      {
        person: makeCoastalPerson(910, r, "#f0684d", "#2c4559", "ponytail"),
        kind: "volleyball",
        baseX: BEACH_STRUCTURES.volleyball.x - 3.6,
        baseY: 0.04,
        baseZ: BEACH_STRUCTURES.volleyball.z - 0.6,
        span: 0,
        speed: 0,
        facing: Math.PI / 2,
        phase: 0,
      },
      {
        person: makeCoastalPerson(911, r, "#2aa6b5", "#f2ece0", "crop"),
        kind: "volleyball",
        baseX: BEACH_STRUCTURES.volleyball.x + 3.6,
        baseY: 0.04,
        baseZ: BEACH_STRUCTURES.volleyball.z + 0.6,
        span: 0,
        speed: 0,
        facing: -Math.PI / 2,
        phase: Math.PI,
      },
    ];
    return quality.tier === "low" ? all.slice(0, 6) : all;
  }, [quality.tier]);

  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    const created: NpcRig[] = [];
    for (const spec of actors) {
      const rig = createNpcRig(atlas, { lightweight: quality.tier !== "high" });
      rig.bindPerson(spec.person);
      rig.root.position.set(spec.baseX, spec.baseY, spec.baseZ);
      rig.root.rotation.set(0, spec.facing, 0);
      rig.update(spec.person, 0, spec.phase, true, 0, 0, false, 0);
      group.add(rig.root);
      created.push(rig);
    }
    rigsRef.current = created;
    return () => {
      for (const rig of created) {
        group.remove(rig.root);
        rig.dispose();
      }
      rigsRef.current = [];
    };
  }, [actors, atlas, quality.tier]);

  const surfers = useMemo(
    () => [
      { baseX: -338, baseZ: -282, color: "#f25b44", speed: 0.42, phase: 0.3 },
      { baseX: -346, baseZ: -312, color: "#28b8c2", speed: 0.36, phase: 1.9 },
      { baseX: -342, baseZ: -364, color: "#f3be3b", speed: 0.4, phase: 3.4 },
      { baseX: -350, baseZ: -416, color: "#e86892", speed: 0.35, phase: 5.1 },
    ],
    [],
  );

  const swimBuoys = useMemo(() => [-264, -288, -312, -360, -388, -416, -444], []);

  useFrame((_, dt) => {
    if (!useGame.getState().paused) {
      elapsedRef.current += Math.min(dt, 0.05);
    }
    const t = elapsedRef.current;
    const focus = focusPosition();

    // Cull animation updates cleanly when player is far away in downtown or East Valley
    const distToBeach = Math.hypot(focus.x - -285, focus.z - -345);
    if (distToBeach > 220) return;

    // Animate beach & pier human rigs
    const rigs = rigsRef.current;
    for (let i = 0; i < actors.length; i++) {
      const rig = rigs[i];
      const a = actors[i];
      if (!rig) continue;

      if (a.kind === "pierStroller") {
        const u = Math.sin(t * (a.speed / a.span) * 2 + a.phase);
        const dir = Math.cos(t * (a.speed / a.span) * 2 + a.phase) >= 0 ? 1 : -1;
        const x = a.baseX + u * (a.span / 2);
        const facing = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
        rig.root.position.set(x, a.baseY, a.baseZ);
        rig.root.rotation.set(0, facing, 0);
        const gait = stridePhase(t, a.speed, a.person.gaitOffset);
        rig.update(a.person, gait, t + a.phase, false, 0, 0, rain, 0);
      } else if (a.kind === "boardwalkStroller") {
        const u = Math.sin(t * (a.speed / a.span) * 2 + a.phase);
        const dir = Math.cos(t * (a.speed / a.span) * 2 + a.phase) >= 0 ? 1 : -1;
        const z = a.baseZ + u * (a.span / 2);
        const facing = dir > 0 ? 0 : Math.PI;
        rig.root.position.set(a.baseX, a.baseY, z);
        rig.root.rotation.set(0, facing, 0);
        const gait = stridePhase(t, a.speed, a.person.gaitOffset);
        rig.update(a.person, gait, t + a.phase, false, 0, 0, rain, 0);
      } else if (a.kind === "volleyball") {
        // Jump slightly as the volleyball arrives on their side!
        const rallyPhase = (t * 1.35 + a.phase) % (Math.PI * 2);
        const hop = Math.max(0, Math.sin(rallyPhase)) * 0.22;
        const waveRaise = Math.max(0, Math.sin(rallyPhase)) * 0.95;
        rig.root.position.set(a.baseX, a.baseY + hop, a.baseZ);
        rig.update(a.person, 0, t + a.phase, true, waveRaise, 0, rain, 0);
      } else {
        const dx = focus.x - a.baseX;
        const dz = focus.z - a.baseZ;
        const near = Math.hypot(dx, dz);
        const rawYaw = Math.atan2(dx, dz) - a.facing;
        const lookYaw = near < 18 ? Math.atan2(Math.sin(rawYaw), Math.cos(rawYaw)) * 0.65 : 0;
        const wave = near < 14 ? Math.max(0, Math.sin(t * 2.2 + a.phase)) * 0.7 : 0;
        rig.update(a.person, 0, t + a.phase, true, wave, lookYaw, rain, 0);
      }
    }

    // Arcing Beach Volleyball Rally back and forth over the net!
    if (ballRef.current) {
      const u = Math.sin(t * 1.35); // -1 (west player) .. +1 (east player)
      const arc = Math.cos((u * Math.PI) / 2); // peak right above the net (u = 0)
      ballRef.current.position.set(
        BEACH_STRUCTURES.volleyball.x + u * 3.55,
        1.55 + arc * 2.15,
        BEACH_STRUCTURES.volleyball.z + u * 0.55,
      );
      ballRef.current.rotation.z = t * 4.5;
    }

    // Surfers gliding & carving along incoming swells
    surfers.forEach((s, idx) => {
      const g = surferRefs.current[idx];
      if (!g) return;
      const ph = t * s.speed + s.phase;
      const sx = s.baseX + Math.sin(ph) * 6.5;
      const sz = s.baseZ + Math.cos(ph * 0.7) * 8.5;
      g.position.set(sx, -0.17 + Math.sin(t * 1.8 + s.phase) * 0.08, sz);
      g.rotation.set(0.04, Math.PI / 2 + Math.cos(ph) * 0.32, Math.sin(t * 1.5 + idx) * 0.08);
    });

    // Floating Swim-Zone Safety Buoys bobbing in the surf
    swimBuoys.forEach((_, idx) => {
      const b = buoyRefs.current[idx];
      if (b) {
        b.position.y = -0.14 + Math.sin(t * 2.1 + idx * 0.9) * 0.07;
      }
    });
  });

  return (
    <group>
      {/* Skinned Animated Beachgoers, Lifeguard, Bartender & Pier Strollers */}
      <group ref={groupRef} />

      {/* Slender Carbon Fishing Rods at the Pier Angler spots */}
      {[
        { x: OCEAN_PIER.tipX + 9.5, z: OCEAN_PIER.z - 3.65, dirZ: -1 },
        { x: OCEAN_PIER.tipX + 14.5, z: OCEAN_PIER.z + 3.65, dirZ: 1 },
      ].map((r, idx) => (
        <mesh
          key={idx}
          position={[r.x, OCEAN_PIER.deckY + 1.45, r.z + r.dirZ * 0.75]}
          rotation={[r.dirZ * 0.95, 0, 0]}
        >
          <cylinderGeometry args={[0.012, 0.026, 2.6, 6]} />
          <meshStandardMaterial color="#2a3036" metalness={0.5} roughness={0.35} />
        </mesh>
      ))}

      {/* Arcing Rally Volleyball over the Beach Volleyball Court */}
      <mesh
        ref={ballRef}
        position={[BEACH_STRUCTURES.volleyball.x, 2.8, BEACH_STRUCTURES.volleyball.z]}
        castShadow
      >
        <sphereGeometry args={[0.17, 12, 10]} />
        <meshStandardMaterial color="#faf7ee" roughness={0.4} />
      </mesh>

      {/* 4 Ocean Surfers carving on Longboards in the Turquoise Swell */}
      {surfers.map((s, idx) => (
        <group key={idx} ref={(el) => { surferRefs.current[idx] = el; }}>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <capsuleGeometry args={[0.24, 1.95, 4, 10]} />
            <meshStandardMaterial color={s.color} roughness={0.28} />
          </mesh>
          {/* Compact crouched surfer silhouette in dark wetsuit */}
          <mesh position={[0, 0.58, 0]} rotation-x={0.22} castShadow>
            <capsuleGeometry args={[0.15, 0.62, 4, 8]} />
            <meshStandardMaterial color="#1f2a33" roughness={0.65} />
          </mesh>
          <mesh position={[0, 1.06, 0.08]} castShadow>
            <sphereGeometry args={[0.13, 8, 8]} />
            <meshStandardMaterial color="#d4a682" roughness={0.7} />
          </mesh>
        </group>
      ))}

      {/* Floating Red & Yellow Swim-Zone Marker Buoys */}
      {swimBuoys.map((bz, idx) => (
        <mesh
          key={bz}
          ref={(el) => { buoyRefs.current[idx] = el; }}
          position={[-331.5, -0.14, bz]}
        >
          <sphereGeometry args={[0.28, 10, 8]} />
          <meshStandardMaterial color={idx % 2 === 0 ? "#e3422e" : "#f2be38"} roughness={0.38} />
        </mesh>
      ))}
    </group>
  );
}
