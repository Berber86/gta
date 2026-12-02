import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import {
  BEACH_ACCESS_STAIRS_Z,
  BEACH_STRUCTURES,
  CAPE_LIGHTHOUSE,
  COUNTRY_BARN,
  COUNTRYSIDE_PARKING_BAYS,
  COUNTRYSIDE_ROADS,
  COUNTRYSIDE_VILLAS,
  EMERALD_LAKE,
  OCEAN_PIER,
  OFFSHORE_SEA_STACKS,
  RESERVE_STRUCTURES,
  type CountrysideVillaSpec,
} from "./countryside";
import {
  asphaltTexture,
  barkTexture,
  billboardTexture,
  foliageAlphaTexture,
  frondTexture,
  rng,
  stoneStuccoTexture,
} from "../textures";
import {
  createLeafSprayGeometry,
  createPalmCrownGeometry,
  createPalmFrondGeometry,
  createPalmTrunkGeometry,
  frondDetail,
  palmFrondPoses,
  palmTrunkPose,
} from "../vegetation/palmGeometry";
import { getAtmosphere, normalizedDirection } from "../graphics/atmosphere";
import { useSettings } from "../settings/store";
import { surfaceLighting } from "../graphics/surfaceLighting";
import { useQuality } from "../performance/QualityContext";
import type { WorldScope } from "../world";
import {
  GoldenBeachLife,
  PierForecourtAndParkedCruisers,
  SunsetPierAmusementPlaza,
  VeniceBeachFacilitiesAndBoardwalks,
} from "./GoldenBeachDetails";

const dummy = new THREE.Object3D();
const tint = new THREE.Color();

/* ---------------------------------------------------------- Procedural Maps */

function createProceduralSandTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const r = rng(8841);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const grain = (r() - 0.5) * 18;
      const windRipple = Math.sin(x * 0.34 + Math.sin(y * 0.12) * 1.6) * 5.5;
      data[i * 4] = Math.min(255, Math.max(0, Math.round(227 + grain + windRipple)));
      data[i * 4 + 1] = Math.min(255, Math.max(0, Math.round(202 + grain * 0.9 + windRipple * 0.85)));
      data[i * 4 + 2] = Math.min(255, Math.max(0, Math.round(154 + grain * 0.72 + windRipple * 0.5)));
      data[i * 4 + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(24, 52);
  tex.flipY = true;
  tex.needsUpdate = true;
  return tex;
}

function createProceduralPlankTexture(): THREE.DataTexture {
  const w = 128;
  const h = 128;
  const data = new Uint8Array(w * h * 4);
  const r = rng(4923);
  for (let y = 0; y < h; y++) {
    const plankIdx = Math.floor(y / 16);
    const seam = y % 16 === 0 || y % 16 === 15;
    const plankTone = ((plankIdx * 37) % 19) - 9;
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const buttJoint = x === ((plankIdx * 43) % w);
      const grain = Math.sin(x * 0.35 + plankIdx * 1.7) * 6 + (r() - 0.5) * 8;
      const dark = seam || buttJoint;
      const baseR = dark ? 74 : 152 + plankTone + grain;
      const baseG = dark ? 55 : 116 + plankTone * 0.8 + grain * 0.8;
      const baseB = dark ? 39 : 83 + plankTone * 0.6 + grain * 0.6;
      data[idx] = Math.min(255, Math.max(0, Math.round(baseR)));
      data[idx + 1] = Math.min(255, Math.max(0, Math.round(baseG)));
      data[idx + 2] = Math.min(255, Math.max(0, Math.round(baseB)));
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.flipY = true;
  tex.needsUpdate = true;
  return tex;
}

function createMeadowGrassTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const r = rng(6619);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const patch = Math.sin(x * 0.12) * Math.cos(y * 0.12) * 10;
      const blade = (r() - 0.5) * 18;
      data[idx] = Math.min(255, Math.max(0, Math.round(92 + patch + blade * 0.7)));
      data[idx + 1] = Math.min(255, Math.max(0, Math.round(126 + patch * 1.1 + blade)));
      data[idx + 2] = Math.min(255, Math.max(0, Math.round(74 + patch * 0.6 + blade * 0.6)));
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 36);
  tex.flipY = true;
  tex.needsUpdate = true;
  return tex;
}

/** 8-wedge vertex-colored striped beach umbrella canopy (alternating cream & coastal color). */
function createStripedUmbrellaGeometry(): THREE.BufferGeometry {
  const segments = 8;
  const radius = 1.0;
  const height = 0.44;
  const droop = 0.1;
  const positions: number[] = [];
  const colors: number[] = [];
  const normals: number[] = [];

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const cb = new THREE.Vector3();
  const ab = new THREE.Vector3();

  const pushTri = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, shade: number) => {
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    vA.set(ax, ay, az);
    vB.set(bx, by, bz);
    vC.set(cx, cy, cz);
    cb.subVectors(vC, vB);
    ab.subVectors(vA, vB);
    cb.cross(ab).normalize();
    for (let k = 0; k < 3; k++) {
      normals.push(cb.x, cb.y, cb.z);
      colors.push(shade, shade, shade);
    }
  };

  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const x0 = Math.cos(a0) * radius;
    const z0 = Math.sin(a0) * radius;
    const x1 = Math.cos(a1) * radius;
    const z1 = Math.sin(a1) * radius;
    // Odd wedges stay bright white/cream via high vertex color; even wedges take instanceColor strongly
    const shade = i % 2 === 0 ? 1.0 : 0.46;
    pushTri(0, height, 0, x1, 0, z1, x0, 0, z0, shade);
    // Scalloped valance flap around rim
    pushTri(x0, 0, z0, x1, 0, z1, x1 * 1.02, -droop, z1 * 1.02, shade * 0.92);
    pushTri(x0, 0, z0, x1 * 1.02, -droop, z1 * 1.02, x0 * 1.02, -droop, z0 * 1.02, shade * 0.92);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeBoundingSphere();
  return geo;
}

/** True triangular gable prism roof along X (ridge along X, slopes along +-Z). */
function createGableRoofGeometry(width: number, depth: number, rise: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-depth / 2, 0);
  shape.lineTo(depth / 2, 0);
  shape.lineTo(0, rise);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false, steps: 1 });
  geo.translate(0, 0, -width / 2);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Curved billowing boat sail geometry with wind belly. */
function createBillowingSailGeometry(width: number, height: number, camber: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, height, 6, 8);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = (pos.getX(i) + width / 2) / width; // 0 at mast -> 1 at leech
    const v = (pos.getY(i) + height / 2) / height; // 0 at boom -> 1 at head
    // Triangular taper toward top of mast
    const chord = 1 - v * 0.88;
    pos.setX(i, -width / 2 + u * width * chord);
    const belly = Math.sin(u * Math.PI) * Math.sin(v * Math.PI * 0.85) * camber * chord;
    pos.setZ(i, belly);
  }
  geo.computeVertexNormals();
  return geo;
}

/* -------------------------------------------- Ocean Shader, Yachts & Gulls */

const OCEAN_VERTEX = `
  uniform float uTime;
  varying vec3 vWorldPos;
  varying vec3 vWaveNormal;
  varying float vWave;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float shoreFade = clamp((-318.0 - wp.x) / 36.0, 0.05, 1.0);

    float p1 = wp.x * 0.11 + uTime * 1.42;
    float q1 = wp.z * 0.052 + uTime * 0.68;
    float p2 = wp.x * 0.23 - wp.z * 0.088 + uTime * 2.05;

    float w1 = sin(p1) * cos(q1);
    float w2 = sin(p2) * 0.45;
    float amp = 0.16 * shoreFade;
    wp.y += (w1 + w2) * amp;

    float dwdx = (0.11 * cos(p1) * cos(q1) + 0.23 * 0.45 * cos(p2)) * amp;
    float dwdz = (-0.052 * sin(p1) * sin(q1) - 0.088 * 0.45 * cos(p2)) * amp;
    vWaveNormal = normalize(vec3(-dwdx * 2.4, 1.0, -dwdz * 2.4));
    vWorldPos = wp.xyz;
    vWave = w1 + w2;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OCEAN_FRAGMENT = `
  uniform float uTime;
  uniform vec3 uDeepColor;
  uniform vec3 uMidColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSkyColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform vec3 uFoamColor;
  uniform float uSunGlint;
  varying vec3 vWorldPos;
  varying vec3 vWaveNormal;
  varying float vWave;

  void main() {
    float distShore = max(0.0, -319.0 - vWorldPos.x);
    float shallowT = clamp(distShore / 42.0, 0.0, 1.0);
    float deepT = clamp((distShore - 28.0) / 160.0, 0.0, 1.0);

    vec3 water = mix(uShallowColor, uMidColor, smoothstep(0.0, 1.0, shallowT));
    water = mix(water, uDeepColor, smoothstep(0.0, 1.0, deepT));

    // Analytic micro-ripple normal perturbation + Fresnel sky reflection
    float ripX = sin(vWorldPos.x * 0.65 + uTime * 2.3) * 0.055;
    float ripZ = cos(vWorldPos.z * 0.52 - uTime * 1.8) * 0.055;
    vec3 N = normalize(vWaveNormal + vec3(ripX, 0.0, ripZ));
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
    water = mix(water, uSkyColor, clamp(fresnel * 0.62, 0.0, 0.68));

    // Three-layered rolling surf foam ribbons washing onto Golden Beach
    float bayCurve = sin(vWorldPos.z * 0.038) * 0.22 + cos(vWorldPos.z * 0.09) * 0.08;
    float surfPhase1 = fract(distShore * 0.056 + uTime * 0.25 + bayCurve);
    float surfPhase2 = fract(distShore * 0.088 + uTime * 0.34 - bayCurve * 0.7 + 0.42);
    float surf1 = smoothstep(0.76, 0.94, surfPhase1) * (1.0 - smoothstep(0.94, 1.0, surfPhase1));
    float surf2 = smoothstep(0.80, 0.95, surfPhase2) * (1.0 - smoothstep(0.95, 1.0, surfPhase2)) * 0.65;
    float swashZone = 1.0 - smoothstep(0.0, 30.0, distShore);
    float shoreEdgeFoam = (1.0 - smoothstep(0.0, 4.2, distShore)) * 0.72;
    float whitecap = smoothstep(0.96, 1.42, vWave) * 0.28 * deepT;
    float foamMask = clamp(shoreEdgeFoam + swashZone * (surf1 + surf2) + whitecap, 0.0, 0.95);

    // Directional Sun-Path Specular Glitter Road
    vec3 R = reflect(-V, N);
    float specBroad = pow(max(dot(R, uSunDir), 0.0), 26.0);
    float specSharp = pow(max(dot(R, uSunDir), 0.0), 140.0);
    vec3 sunGlitter = uSunColor * (specBroad * 0.42 + specSharp * 1.45) * uSunGlint;

    vec3 col = mix(water, uFoamColor, foamMask) + sunGlitter * (1.0 - foamMask * 0.65);

    // Softly feather shoreline alpha over wet sand so surf laps seamlessly
    float alpha = smoothstep(-2.5, 2.8, -317.8 - vWorldPos.x) * 0.95;
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function OceanWater() {
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const timeOfDay = useSettings((s) => s.preferences.timeOfDay);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uDeepColor: { value: new THREE.Color("#0a3558") },
      uMidColor: { value: new THREE.Color("#146985") },
      uShallowColor: { value: new THREE.Color("#29b3bd") },
      uSkyColor: { value: new THREE.Color("#9ec7e6") },
      uSunColor: { value: new THREE.Color("#ffe5ba") },
      uSunDir: { value: new THREE.Vector3(-0.6, 0.25, -0.75).normalize() },
      uFoamColor: { value: new THREE.Color("#f5f9fa") },
      uSunGlint: { value: 0.85 },
    }),
    [],
  );

  useEffect(() => {
    const profile = getAtmosphere(timeOfDay);
    const dir = normalizedDirection(profile.sunDirection);
    uniforms.uSunDir.value.set(dir.x, Math.max(0.08, dir.y), dir.z).normalize();
    uniforms.uSkyColor.value.set(profile.skyHorizon);
    uniforms.uSunColor.value.set(profile.sunGlow);

    if (timeOfDay === "night") {
      uniforms.uDeepColor.value.set("#06182c");
      uniforms.uMidColor.value.set("#0d2f47");
      uniforms.uShallowColor.value.set("#155366");
      uniforms.uFoamColor.value.set("#9cb6c7");
      uniforms.uSunGlint.value = 0.25;
    } else if (timeOfDay === "sunset") {
      uniforms.uDeepColor.value.set("#0f3152");
      uniforms.uMidColor.value.set("#1c5f78");
      uniforms.uShallowColor.value.set("#2ea0ad");
      uniforms.uFoamColor.value.set("#ffead6");
      uniforms.uSunGlint.value = 1.45;
    } else {
      uniforms.uDeepColor.value.set("#0a3c66");
      uniforms.uMidColor.value.set("#157494");
      uniforms.uShallowColor.value.set("#28b5c2");
      uniforms.uFoamColor.value.set("#f5fafa");
      uniforms.uSunGlint.value = 0.88;
    }
  }, [timeOfDay, uniforms]);

  useFrame((_, dt) => {
    if (matRef.current) {
      matRef.current.uniforms.uTime.value += Math.min(dt, 0.05);
    }
  });

  return (
    <mesh position={[-777, -0.22, -405]} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[920, 960, 88, 84]} />
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        vertexShader={OCEAN_VERTEX}
        fragmentShader={OCEAN_FRAGMENT}
        transparent
      />
    </mesh>
  );
}

/** Four sculpted offshore white sailboats gliding and heeling gently in the sea breeze. */
function OffshoreSailboats() {
  const refs = useRef<Array<THREE.Group | null>>([]);
  const mainSailGeo = useMemo(() => createBillowingSailGeometry(4.2, 11.2, 0.65), []);
  const jibSailGeo = useMemo(() => createBillowingSailGeometry(3.1, 8.8, 0.48), []);

  useEffect(
    () => () => {
      mainSailGeo.dispose();
      jibSailGeo.dispose();
    },
    [mainSailGeo, jibSailGeo],
  );

  const fleet = useMemo(
    () => [
      { baseX: -435, baseZ: -305, radiusX: 16, radiusZ: 42, speed: 0.09, phase: 0.2, trim: "#1c4e73", sail: "#fbf8f0" },
      { baseX: -492, baseZ: -395, radiusX: 22, radiusZ: 55, speed: 0.075, phase: 2.1, trim: "#9e372b", sail: "#fff6e8" },
      { baseX: -448, baseZ: -485, radiusX: 18, radiusZ: 38, speed: 0.082, phase: 4.0, trim: "#256d65", sail: "#f8f6ee" },
      { baseX: -565, baseZ: -348, radiusX: 26, radiusZ: 64, speed: 0.065, phase: 5.3, trim: "#d4942a", sail: "#fcf9f2" },
    ],
    [],
  );

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    fleet.forEach((b, i) => {
      const node = refs.current[i];
      if (!node) return;
      const a = t * b.speed + b.phase;
      const x = b.baseX + Math.cos(a) * b.radiusX;
      const z = b.baseZ + Math.sin(a) * b.radiusZ;
      const dx = -Math.sin(a) * b.radiusX;
      const dz = Math.cos(a) * b.radiusZ;
      node.position.set(x, -0.16 + Math.sin(t * 1.4 + b.phase) * 0.08, z);
      node.rotation.set(
        Math.sin(t * 1.2 + b.phase) * 0.03,
        Math.atan2(dx, dz),
        0.11 + Math.sin(t * 0.9 + b.phase) * 0.035,
      );
    });
  });

  return (
    <group>
      {fleet.map((b, i) => (
        <group key={i} ref={(el) => { refs.current[i] = el; }}>
          {/* Tapered yacht hull */}
          <mesh position={[0, 0.38, 0]} scale={[1, 0.55, 3.3]} castShadow>
            <cylinderGeometry args={[1.08, 0.68, 1.3, 12]} />
            <meshStandardMaterial color="#f4f2ec" roughness={0.35} />
          </mesh>
          {/* Accent waterline stripe */}
          <mesh position={[0, 0.22, 0]} scale={[1.03, 0.18, 3.32]}>
            <cylinderGeometry args={[1.02, 0.85, 1.0, 12]} />
            <meshStandardMaterial color={b.trim} roughness={0.45} />
          </mesh>
          {/* Cabin coachroof */}
          <mesh position={[0, 0.92, -0.3]} castShadow>
            <boxGeometry args={[1.45, 0.58, 2.8]} />
            <meshStandardMaterial color="#eae4d7" roughness={0.5} />
          </mesh>
          {/* Aluminum mast & boom */}
          <mesh position={[0, 6.4, 0.35]} castShadow>
            <cylinderGeometry args={[0.06, 0.09, 11.8, 8]} />
            <meshStandardMaterial color="#d5dadf" metalness={0.55} roughness={0.35} />
          </mesh>
          <mesh position={[0, 1.85, -1.75]} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.05, 0.05, 4.2, 6]} />
            <meshStandardMaterial color="#d5dadf" metalness={0.5} roughness={0.4} />
          </mesh>
          {/* Billowing Mainsail (+Z is bow, -Z is stern; rotate so mast edge sits at z = 0.3) */}
          <mesh position={[0, 7.5, -1.8]} rotation-y={Math.PI / 2} geometry={mainSailGeo} castShadow>
            <meshStandardMaterial color={b.sail} side={THREE.DoubleSide} roughness={0.68} />
          </mesh>
          {/* Headsail Jib forward toward bow */}
          <mesh position={[0, 6.1, 2.05]} rotation-y={-Math.PI / 2} rotation-z={-0.12} geometry={jibSailGeo}>
            <meshStandardMaterial color={b.sail} side={THREE.DoubleSide} roughness={0.68} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Coastal seagulls soaring in thermal loops over the Ocean Pier and Cape Lighthouse. */
function CoastalSeagulls() {
  const birdRefs = useRef<Array<THREE.Group | null>>([]);
  const wingLRefs = useRef<Array<THREE.Mesh | null>>([]);
  const wingRRefs = useRef<Array<THREE.Mesh | null>>([]);

  const birds = useMemo(() => {
    const r = rng(5103);
    return Array.from({ length: 14 }, (_, idx) => {
      const overPier = idx < 8;
      return {
        cx: overPier ? -342 + (r() - 0.5) * 44 : CAPE_LIGHTHOUSE.x - 12 + (r() - 0.5) * 32,
        cz: overPier ? OCEAN_PIER.z + (r() - 0.5) * 46 : CAPE_LIGHTHOUSE.z + (r() - 0.5) * 36,
        cy: (overPier ? 10.5 : 16.5) + r() * 8.5,
        rx: 14 + r() * 18,
        rz: 12 + r() * 16,
        speed: (0.34 + r() * 0.22) * (idx % 2 === 0 ? 1 : -1),
        phase: r() * Math.PI * 2,
        flapRate: 4.4 + r() * 2.1,
      };
    });
  }, []);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    birds.forEach((b, i) => {
      const g = birdRefs.current[i];
      if (!g) return;
      const ang = t * b.speed + b.phase;
      const x = b.cx + Math.cos(ang) * b.rx;
      const z = b.cz + Math.sin(ang) * b.rz;
      const dx = -Math.sin(ang) * b.rx * b.speed;
      const dz = Math.cos(ang) * b.rz * b.speed;
      g.position.set(x, b.cy + Math.sin(t * 0.9 + b.phase) * 1.1, z);
      g.rotation.set(0, Math.atan2(dx, dz), -Math.sign(b.speed) * 0.24);
      const glideMask = 0.35 + 0.65 * Math.max(0, Math.sin(t * 0.55 + b.phase));
      const flap = Math.sin(t * b.flapRate + b.phase) * 0.48 * glideMask + 0.12;
      if (wingLRefs.current[i]) wingLRefs.current[i]!.rotation.z = flap;
      if (wingRRefs.current[i]) wingRRefs.current[i]!.rotation.z = -flap;
    });
  });

  return (
    <group>
      {birds.map((_, i) => (
        <group key={i} ref={(el) => { birdRefs.current[i] = el; }}>
          <mesh scale={[0.16, 0.14, 0.56]}>
            <sphereGeometry args={[1, 6, 5]} />
            <meshStandardMaterial color="#f5f6f7" roughness={0.7} />
          </mesh>
          <mesh
            ref={(el) => { wingLRefs.current[i] = el; }}
            position={[0.36, 0.02, 0]}
          >
            <boxGeometry args={[0.72, 0.03, 0.22]} />
            <meshStandardMaterial color="#e8edf0" roughness={0.72} />
          </mesh>
          <mesh
            ref={(el) => { wingRRefs.current[i] = el; }}
            position={[-0.36, 0.02, 0]}
          >
            <boxGeometry args={[0.72, 0.03, 0.22]} />
            <meshStandardMaterial color="#e8edf0" roughness={0.72} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* -------------------------- Instanced Coastal California Palms & Dune Agaves */

interface CoastalPalm {
  x: number;
  z: number;
  y: number;
  h: number;
  lean: number;
  rot: number;
  seed: number;
}

function CoastalPalmsAndFlora() {
  const quality = useQuality();
  const tier = quality.tier;
  const timeOfDay = useSettings((s) => s.preferences.timeOfDay);
  const weather = useSettings((s) => s.preferences.weather);
  const rain = weather === "rain";
  const isNight = timeOfDay === "night";
  const isWarmSun = timeOfDay === "sunset" || timeOfDay === "morning";

  const detail = useMemo(() => frondDetail(tier), [tier]);
  const frondsPerPalm = tier === "low" ? 13 : 17;
  const bark = useMemo(() => barkTexture(), []);
  const frond = useMemo(() => frondTexture(), []);
  const agaveAlpha = useMemo(() => foliageAlphaTexture(), []);

  const trunkGeometry = useMemo(() => createPalmTrunkGeometry(detail.trunk.radial, detail.trunk.rings), [detail]);
  const crownGeometry = useMemo(() => createPalmCrownGeometry(), []);
  const frondGeometry = useMemo(
    () => createPalmFrondGeometry(detail.segments, { columns: detail.columns, length: detail.length * 0.92, width: detail.width }),
    [detail],
  );
  const agaveGeometry = useMemo(() => createLeafSprayGeometry(1.15), []);

  useEffect(
    () => () => {
      trunkGeometry.dispose();
      crownGeometry.dispose();
      frondGeometry.dispose();
      agaveGeometry.dispose();
    },
    [trunkGeometry, crownGeometry, frondGeometry, agaveGeometry],
  );

  const palms = useMemo(() => {
    const r = rng(7331);
    const items: CoastalPalm[] = [];
    const push = (x: number, z: number, y = 0.02, hMin = 9.5, hMax = 14.5) => {
      items.push({
        x,
        z,
        y,
        h: hMin + r() * (hMax - hMin),
        lean: (r() - 0.35) * 0.16, // prevailing ocean breeze lean
        rot: r() * Math.PI * 2,
        seed: Math.floor(r() * 10000),
      });
    };

    // Ocean Highway Promenade & Median Edge Row
    for (let z = -542; z <= -232; z += 22) {
      if (Math.abs(z - -260) < 13 || Math.abs(z - -520) < 14) continue;
      if (Math.abs(z - OCEAN_PIER.z) < 11) continue;
      // East side of Ocean Highway
      push(-221.5, z + (r() - 0.5) * 3, 0.02, 10.5, 15.2);
      // West promenade side (outside parking bays)
      const inParking = (z >= -364 && z <= -306) || (z >= -544 && z <= -502);
      if (!inParking) {
        push(-244.8, z + (r() - 0.5) * 2.5, 0.12, 9.8, 14.4);
      }
    }

    // Twin Palm Courts framing the Monumental Ocean Pier Entrance
    for (const sz of [-1, 1]) {
      push(-252.2, OCEAN_PIER.z + sz * 7.8, 0.12, 12.2, 14.8);
      push(-256.8, OCEAN_PIER.z + sz * 10.5, 0.08, 10.0, 12.8);
    }

    // Tropical Palm Oasis around the Chiringuito Tiki Beach Bar
    push(-255.2, -370.2, 0.08, 9.2, 11.8);
    push(-255.8, -385.8, 0.08, 9.6, 12.4);
    push(-265.4, -371.5, 0.05, 8.4, 10.6);
    push(-265.0, -385.2, 0.05, 8.8, 11.2);

    // Lush Landscaped Palm Gardens around the 4 Coastal Malibu Villas
    for (const v of COUNTRYSIDE_VILLAS) {
      if (v.x > 0) continue;
      push(v.x - 9.5, v.z - 10.5, 0.02, 9.5, 12.8);
      push(v.x - 9.5, v.z + 10.5, 0.02, 9.5, 12.8);
      push(v.x + 8.5, v.z + (r() > 0.5 ? 9.5 : -9.5), 0.02, 10.2, 13.5);
    }

    return items;
  }, []);

  const agaves = useMemo(() => {
    const r = rng(4409);
    const out: Array<{ x: number; y: number; z: number; s: number; rot: number }> = [];
    // Upper sand dune crest & seawall base
    for (let z = -500; z <= -234; z += 9.5) {
      if (Math.abs(z - OCEAN_PIER.z) < 9) continue;
      if (BEACH_ACCESS_STAIRS_Z.some((sz) => Math.abs(z - sz) < 4.5)) continue;
      out.push({
        x: -254.2 - r() * 3.2,
        y: 0.06,
        z: z + (r() - 0.5) * 3,
        s: 0.78 + r() * 0.55,
        rot: r() * Math.PI * 2,
      });
    }
    // Cape Sunset headland cliff edges
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const rad = CAPE_LIGHTHOUSE.terraceRadius + 1.8 + r() * 2.6;
      const ax = CAPE_LIGHTHOUSE.x + Math.cos(a) * rad;
      const az = CAPE_LIGHTHOUSE.z + Math.sin(a) * rad;
      if (ax > -288 && Math.abs(az - -525.5) < 5) continue;
      out.push({ x: ax, y: 0.72, z: az, s: 0.85 + r() * 0.6, rot: r() * Math.PI * 2 });
    }
    return out;
  }, []);

  const trunksRef = useRef<THREE.InstancedMesh>(null);
  const crownsRef = useRef<THREE.InstancedMesh>(null);
  const frondsRef = useRef<THREE.InstancedMesh>(null);
  const agavesRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const t = trunksRef.current;
    const c = crownsRef.current;
    const f = frondsRef.current;
    if (!t || !c || !f) return;

    palms.forEach((p, i) => {
      const pose = palmTrunkPose(p.x, p.z, p.h, p.lean, p.y);
      dummy.position.set(pose.centerX, pose.centerY, p.z);
      dummy.rotation.set(0, 0, p.lean);
      dummy.scale.set(1, p.h, 1);
      dummy.updateMatrix();
      t.setMatrixAt(i, dummy.matrix);

      dummy.position.set(pose.topX, pose.topY, p.z);
      dummy.rotation.set(0, p.rot, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      c.setMatrixAt(i, dummy.matrix);

      const poses = palmFrondPoses(frondsPerPalm, p.rot, p.seed);
      poses.forEach((fp, k) => {
        dummy.position.set(pose.topX, pose.topY + 0.12, p.z);
        dummy.rotation.set(0, fp.angle, fp.pitch);
        dummy.scale.set(fp.scale * (0.9 + p.h / 95), 1, fp.scale);
        dummy.updateMatrix();
        f.setMatrixAt(i * frondsPerPalm + k, dummy.matrix);
      });
    });

    for (const m of [t, c, f]) {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }

    if (agavesRef.current) {
      agaves.forEach((a, i) => {
        dummy.position.set(a.x, a.y, a.z);
        dummy.rotation.set(0, a.rot, 0);
        dummy.scale.set(a.s, a.s, a.s);
        dummy.updateMatrix();
        agavesRef.current!.setMatrixAt(i, dummy.matrix);
      });
      agavesRef.current.instanceMatrix.needsUpdate = true;
      agavesRef.current.computeBoundingSphere();
    }
  }, [palms, agaves, frondsPerPalm]);

  return (
    <group>
      <instancedMesh ref={trunksRef} args={[trunkGeometry, undefined, palms.length]} castShadow={tier !== "low"}>
        <meshStandardMaterial map={bark} roughness={1} />
      </instancedMesh>
      <instancedMesh ref={crownsRef} args={[crownGeometry, undefined, palms.length]} castShadow={tier === "high"}>
        <meshStandardMaterial vertexColors roughness={0.95} />
      </instancedMesh>
      <instancedMesh ref={frondsRef} args={[frondGeometry, undefined, palms.length * frondsPerPalm]} castShadow={tier === "high"}>
        <meshStandardMaterial
          map={frond}
          alphaTest={0.5}
          side={THREE.DoubleSide}
          roughness={rain ? 0.42 : 0.72}
          emissive={isNight ? "#0d1a0d" : rain ? "#1d2e18" : isWarmSun ? "#758c30" : "#3a5c22"}
          emissiveMap={frond}
          emissiveIntensity={isNight ? 0.05 : rain ? 0.08 : isWarmSun ? 0.34 : 0.14}
        />
      </instancedMesh>
      <instancedMesh ref={agavesRef} args={[agaveGeometry, undefined, agaves.length]} castShadow={tier === "high"}>
        <meshStandardMaterial
          map={agaveAlpha}
          alphaTest={0.45}
          color="#5f8660"
          side={THREE.DoubleSide}
          roughness={0.86}
        />
      </instancedMesh>
    </group>
  );
}

/* ------------------------------- Countryside Highways & Gateway Signposts */

function CountrysideRoads() {
  const asphalt = useMemo(() => {
    const t = asphaltTexture().clone();
    t.repeat.set(2, 18);
    t.needsUpdate = true;
    return t;
  }, []);
  const signBeach = useMemo(() => billboardTexture(["ЗОЛОТОЙ ПЛЯЖ", "ОКЕАНСКИЙ ПИРС ←"], "#f2ead8", "#185b74"), []);
  const signCape = useMemo(() => billboardTexture(["МАЯК МЫСА ЗАКАТА", "ЮЖНЫЙ БЕРЕГ ←"], "#f2ead8", "#8f3b28"), []);
  const signEstates = useMemo(() => billboardTexture(["СОЛНЕЧНЫЕ ХОЛМЫ", "УСАДЬБЫ И САДЫ →"], "#f2ead8", "#35623d"), []);
  const signLake = useMemo(() => billboardTexture(["ИЗУМРУДНОЕ ОЗЕРО", "ХВОЙНЫЙ ЗАПОВЕДНИК →"], "#f2ead8", "#1e5f59"), []);

  useEffect(
    () => () => {
      asphalt.dispose();
      signBeach.dispose();
      signCape.dispose();
      signEstates.dispose();
      signLake.dispose();
    },
    [asphalt, signBeach, signCape, signEstates, signLake],
  );

  const gatewaySigns = [
    { x: -124, z: -249.5, yaw: Math.PI / 2, map: signBeach },
    { x: -124, z: -509.5, yaw: Math.PI / 2, map: signCape },
    { x: 124, z: -140.5, yaw: -Math.PI / 2, map: signEstates },
    { x: 124, z: -400.5, yaw: -Math.PI / 2, map: signLake },
  ];

  return (
    <group>
      {COUNTRYSIDE_ROADS.map((seg) => {
        const horiz = seg.z0 === seg.z1;
        const length = horiz ? Math.abs(seg.x1 - seg.x0) : Math.abs(seg.z1 - seg.z0);
        const cx = (seg.x0 + seg.x1) / 2;
        const cz = (seg.z0 + seg.z1) / 2;
        const roadW = seg.halfWidth * 1.52;
        return (
          <group key={seg.id}>
            <mesh position={[cx, 0.022, cz]} rotation-x={-Math.PI / 2} rotation-z={horiz ? Math.PI / 2 : 0} receiveShadow>
              <planeGeometry args={[roadW + 4.4, length + 6]} />
              <meshStandardMaterial color="#b4a386" roughness={0.96} />
            </mesh>
            <mesh position={[cx, 0.036, cz]} rotation-x={-Math.PI / 2} rotation-z={horiz ? Math.PI / 2 : 0} receiveShadow>
              <planeGeometry args={[roadW, length + 4]} />
              <meshStandardMaterial map={asphalt} roughness={0.88} />
            </mesh>
            {[-0.18, 0.18].map((off) => (
              <mesh
                key={off}
                position={[horiz ? cx : cx + off, 0.043, horiz ? cz + off : cz]}
                rotation-x={-Math.PI / 2}
              >
                <planeGeometry args={horiz ? [length - 4, 0.12] : [0.12, length - 4]} />
                <meshStandardMaterial color="#d9a73a" roughness={0.78} />
              </mesh>
            ))}
            {[-roadW * 0.45, roadW * 0.45].map((edge) => (
              <mesh
                key={edge}
                position={[horiz ? cx : cx + edge, 0.042, horiz ? cz + edge : cz]}
                rotation-x={-Math.PI / 2}
              >
                <planeGeometry args={horiz ? [length - 4, 0.11] : [0.11, length - 4]} />
                <meshStandardMaterial color="#e7e3d6" roughness={0.82} />
              </mesh>
            ))}
          </group>
        );
      })}

      {COUNTRYSIDE_PARKING_BAYS.map((bay) => {
        const w = bay.maxX - bay.minX;
        const l = bay.maxZ - bay.minZ;
        const cx = (bay.minX + bay.maxX) / 2;
        const cz = (bay.minZ + bay.maxZ) / 2;
        return (
          <group key={bay.id}>
            <mesh position={[cx, 0.033, cz]} rotation-x={-Math.PI / 2} receiveShadow>
              <planeGeometry args={[w, l]} />
              <meshStandardMaterial color="#686d6b" roughness={0.9} />
            </mesh>
            {[-l * 0.34, -l * 0.12, l * 0.12, l * 0.34].map((dz, idx) => (
              <group key={idx}>
                <mesh position={[cx, 0.04, cz + dz]} rotation-x={-Math.PI / 2}>
                  <planeGeometry args={[w * 0.74, 0.12]} />
                  <meshStandardMaterial color="#dfd9c8" roughness={0.85} />
                </mesh>
                {/* Concrete wheel stop */}
                <mesh position={[bay.minX < 0 ? bay.minX + 1.4 : bay.maxX - 1.4, 0.09, cz + dz + 2.1]} castShadow>
                  <boxGeometry args={[0.32, 0.12, 2.2]} />
                  <meshStandardMaterial color="#cfc8b8" roughness={0.9} />
                </mesh>
              </group>
            ))}
          </group>
        );
      })}

      {gatewaySigns.map((s, i) => (
        <group key={i} position={[s.x, 0, s.z]} rotation-y={s.yaw}>
          {[-1.55, 1.55].map((px) => (
            <mesh key={px} position={[px, 1.65, 0]} castShadow>
              <cylinderGeometry args={[0.09, 0.11, 3.3, 8]} />
              <meshStandardMaterial color="#5b432e" roughness={0.88} />
            </mesh>
          ))}
          <mesh position={[0, 2.75, 0]} castShadow>
            <boxGeometry args={[3.7, 1.18, 0.14]} />
            <meshStandardMaterial color="#4e3927" roughness={0.85} />
          </mesh>
          <mesh position={[0, 2.75, 0.08]}>
            <planeGeometry args={[3.45, 0.98]} />
            <meshStandardMaterial map={s.map} roughness={0.68} />
          </mesh>
          <mesh position={[0, 2.75, -0.08]} rotation-y={Math.PI}>
            <planeGeometry args={[3.45, 0.98]} />
            <meshStandardMaterial map={s.map} roughness={0.68} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* --------------------- LOCATION #1: Golden Beach, Seawall & Sunset Pier */

function GoldenBeachAndPier({ lampEmissive }: { lampEmissive: number }) {
  const flagRef = useRef<THREE.Mesh>(null);
  const stucco = useMemo(() => stoneStuccoTexture(), []);
  const sandTex = useMemo(() => createProceduralSandTexture(), []);
  const plankTex = useMemo(() => {
    const t = createProceduralPlankTexture();
    t.repeat.set(22, 3);
    t.needsUpdate = true;
    return t;
  }, []);
  const boardwalkTex = useMemo(() => {
    const t = createProceduralPlankTexture();
    t.repeat.set(2, 62);
    t.needsUpdate = true;
    return t;
  }, []);
  const pierArchSign = useMemo(
    () => billboardTexture(["ЗОЛОТОЙ ПИРС", "SUNSET OCEAN PIER"], "#fff4dc", "#174b63"),
    [],
  );
  const tikiSign = useMemo(
    () => billboardTexture(["SUNSET TIKI BAR", "COLD DRINKS · SURF"], "#ffefc8", "#6d2e1b"),
    [],
  );
  const kioskSign = useMemo(
    () => billboardTexture(["GELATO & COFFEE", "PIER TACKLE"], "#fff7e6", "#23697a"),
    [],
  );
  const umbrellaGeo = useMemo(() => createStripedUmbrellaGeometry(), []);

  useEffect(
    () => () => {
      sandTex.dispose();
      plankTex.dispose();
      boardwalkTex.dispose();
      pierArchSign.dispose();
      tikiSign.dispose();
      kioskSign.dispose();
      umbrellaGeo.dispose();
    },
    [sandTex, plankTex, boardwalkTex, pierArchSign, tikiSign, kioskSign, umbrellaGeo],
  );

  useFrame(({ clock }) => {
    if (flagRef.current) {
      flagRef.current.rotation.y = Math.sin(clock.elapsedTime * 4.2) * 0.22;
    }
  });

  // Sculpted golden sand shoreline with soft coastal dunes & glistening wet tide zone
  const beachGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(88, 344, 24, 48);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i); // -44..+44 around -290 -> [-334, -246]
      const lz = pos.getZ(i);
      const worldX = -290 + lx;
      const worldZ = -392 + lz;
      const t = Math.max(0, Math.min(1, (-253 - worldX) / 76));
      const smooth = t * t * (3 - 2 * t);
      const duneSwell = (1 - t) * Math.sin(worldZ * 0.08) * 0.04;
      pos.setY(i, 0.085 + duneSwell - smooth * 0.44);
    }
    geo.computeVertexNormals();
    return geo;
  }, []);

  useEffect(() => () => beachGeo.dispose(), [beachGeo]);

  // Beach Umbrella + Reclining Lounger + Striped Towel Resort Spots
  const umbrellaSpots = useMemo(() => {
    const r = rng(2207);
    const spots: Array<{ x: number; z: number; y: number; color: string; towelColor: string; yaw: number }> = [];
    const colors = ["#e24e38", "#227fb0", "#ea9e2c", "#21967e", "#d64d6d", "#3566a8"];
    const towelColors = ["#f4bd46", "#39b5b0", "#eb6a56", "#5e92d6", "#e883a0"];
    for (let z = -492; z <= -244; z += 9.5) {
      if (Math.abs(z - OCEAN_PIER.z) < 15 || Math.abs(z - BEACH_STRUCTURES.volleyball.z) < 12) continue;
      if (Math.abs(z - BEACH_STRUCTURES.lifeguard.z) < 8.5 || Math.abs(z - BEACH_STRUCTURES.beachBar.z) < 10) continue;
      if (Math.abs(z - BEACH_STRUCTURES.surfShop.z) < 7.5 || Math.abs(z - BEACH_STRUCTURES.cabanas.z) < 9.5) continue;
      if (Math.abs(z - BEACH_STRUCTURES.firepit.z) < 7.5 || Math.abs(z - BEACH_STRUCTURES.muscleGym.z) < 8.5) continue;
      if (Math.abs(z - BEACH_STRUCTURES.skateBowl.z) < 9.5) continue;
      const x = -270 - r() * 30;
      const sandT = Math.max(0, Math.min(1, (-253 - x) / 72));
      const y = 0.08 - sandT * sandT * (3 - 2 * sandT) * 0.22;
      spots.push({
        x,
        z: z + (r() - 0.5) * 3.2,
        y,
        color: colors[Math.floor(r() * colors.length)],
        towelColor: towelColors[Math.floor(r() * towelColors.length)],
        yaw: (r() - 0.5) * 0.55,
      });
    }
    return spots;
  }, []);

  const umbrellaCanopies = useRef<THREE.InstancedMesh>(null);
  const umbrellaPoles = useRef<THREE.InstancedMesh>(null);
  const loungers = useRef<THREE.InstancedMesh>(null);
  const backrests = useRef<THREE.InstancedMesh>(null);
  const towels = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    if (!umbrellaCanopies.current || !umbrellaPoles.current || !loungers.current || !backrests.current || !towels.current) {
      return;
    }
    umbrellaSpots.forEach((s, i) => {
      dummy.position.set(s.x, s.y + 1.15, s.z);
      dummy.rotation.set(0, 0, 0.05);
      dummy.scale.set(1, 2.32, 1);
      dummy.updateMatrix();
      umbrellaPoles.current!.setMatrixAt(i, dummy.matrix);

      dummy.position.set(s.x - 0.06, s.y + 2.18, s.z);
      dummy.rotation.set(0, s.yaw, 0.05);
      dummy.scale.set(1.62, 1.0, 1.62);
      dummy.updateMatrix();
      umbrellaCanopies.current!.setMatrixAt(i, dummy.matrix);
      tint.set(s.color);
      umbrellaCanopies.current!.setColorAt(i, tint);

      const cosY = Math.cos(s.yaw);
      const sinY = Math.sin(s.yaw);
      const lx = s.x - 0.72;
      const lz = s.z + 1.05;
      dummy.position.set(lx, s.y + 0.22, lz);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.set(1.85, 0.12, 0.76);
      dummy.updateMatrix();
      loungers.current!.setMatrixAt(i, dummy.matrix);

      // Angled reclining backrest on the inland (+X) end of the lounger
      dummy.position.set(lx + cosY * 0.72, s.y + 0.44, lz - sinY * 0.72);
      dummy.rotation.set(0, s.yaw, 0.58);
      dummy.scale.set(0.62, 0.09, 0.74);
      dummy.updateMatrix();
      backrests.current!.setMatrixAt(i, dummy.matrix);

      // Beach towel laid on sand on the opposite side of the umbrella
      dummy.position.set(s.x - 0.65, s.y + 0.04, s.z - 1.08);
      dummy.rotation.set(-Math.PI / 2, 0, s.yaw * 0.6);
      dummy.scale.set(1.75, 0.86, 1);
      dummy.updateMatrix();
      towels.current!.setMatrixAt(i, dummy.matrix);
      tint.set(s.towelColor);
      towels.current!.setColorAt(i, tint);
    });
    for (const m of [umbrellaCanopies.current, umbrellaPoles.current, loungers.current, backrests.current, towels.current]) {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }, [umbrellaSpots]);

  const deckLength = OCEAN_PIER.rampEndX - OCEAN_PIER.tipX;
  const deckCenterX = (OCEAN_PIER.rampEndX + OCEAN_PIER.tipX) / 2;
  const rampLen = Math.hypot(OCEAN_PIER.rampStartX - OCEAN_PIER.rampEndX, OCEAN_PIER.deckY - 0.12);
  const rampPitch = Math.atan2(OCEAN_PIER.deckY - 0.12, OCEAN_PIER.rampStartX - OCEAN_PIER.rampEndX);

  const trestleBents = useMemo(() => {
    const xs: number[] = [];
    for (let x = OCEAN_PIER.rampEndX; x >= OCEAN_PIER.tipX + 2; x -= 8) xs.push(x);
    return xs;
  }, []);

  const railPostXs = useMemo(() => {
    const xs: number[] = [];
    for (let x = OCEAN_PIER.rampEndX; x >= OCEAN_PIER.tipX + 1; x -= 4) {
      if (x > OCEAN_PIER.amusementMinX && x < OCEAN_PIER.amusementMaxX) continue;
      xs.push(x);
    }
    return xs;
  }, []);

  const pierEastRailLen = OCEAN_PIER.rampEndX - OCEAN_PIER.amusementMaxX;
  const pierEastRailCenterX = (OCEAN_PIER.rampEndX + OCEAN_PIER.amusementMaxX) / 2;
  const pierWestRailLen = OCEAN_PIER.amusementMinX - OCEAN_PIER.tipX;
  const pierWestRailCenterX = (OCEAN_PIER.amusementMinX + OCEAN_PIER.tipX) / 2;

  const promenadeLampZs = useMemo(() => {
    const zs: number[] = [];
    for (let z = -536; z <= -236; z += 24) {
      if (Math.abs(z - OCEAN_PIER.z) < 8) continue;
      zs.push(z);
    }
    return zs;
  }, []);

  return (
    <group>
      {/* Landscaped Coastal Bluff Park between Ocean Highway (-235) and Villas */}
      <mesh position={[-195, 0.016, -392]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[108, 360]} />
        <meshStandardMaterial color="#688a52" roughness={0.95} />
      </mesh>

      {/* Sculpted Golden Sand Shoreline */}
      <mesh position={[-290, 0, -392]} geometry={beachGeo} receiveShadow>
        <meshStandardMaterial map={sandTex} roughness={0.92} />
      </mesh>

      {/* Glistening Wet-Sand Mirror Strip right along the Ocean Swash Line */}
      <mesh position={[-319.5, -0.17, -392]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[10.5, 340]} />
        <meshStandardMaterial color="#9e8762" roughness={0.14} metalness={0.28} transparent opacity={0.72} />
      </mesh>

      {/* Raised Coastal Timber Promenade & Travertine Seawall */}
      <mesh position={[-249.2, 0.06, -388]} receiveShadow castShadow>
        <boxGeometry args={[7.4, 0.12, 320]} />
        <meshStandardMaterial map={boardwalkTex} roughness={0.85} />
      </mesh>
      {/* Travertine Seawall Coping & Retaining Face */}
      <mesh position={[-253.05, 0.22, -388]} castShadow receiveShadow>
        <boxGeometry args={[0.52, 0.44, 320]} />
        <meshStandardMaterial color="#dfd7c6" map={stucco} roughness={0.86} />
      </mesh>

      {/* Stone Beach-Access Staircases descending from Promenade onto Sand */}
      {BEACH_ACCESS_STAIRS_Z.map((sz) => (
        <group key={sz} position={[-253.2, 0, sz]}>
          {[0, 1, 2, 3].map((step) => (
            <mesh key={step} position={[-0.45 - step * 0.45, 0.18 - step * 0.04, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.48, 0.16, 3.6]} />
              <meshStandardMaterial color="#dcd3c1" map={stucco} roughness={0.88} />
            </mesh>
          ))}
          {[-1.92, 1.92].map((cz) => (
            <mesh key={cz} position={[-1.1, 0.28, cz]} castShadow>
              <boxGeometry args={[2.1, 0.42, 0.26]} />
              <meshStandardMaterial color="#cfc5b2" map={stucco} roughness={0.88} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Promenade Stone Piers, Ornamental Twin-Globe Coastal Lampposts & Sunset Benches */}
      {promenadeLampZs.map((lz, idx) => (
        <group key={lz} position={[-252.6, 0.12, lz]}>
          <mesh position={[-0.45, 0.28, 0]} castShadow>
            <boxGeometry args={[0.78, 0.56, 0.78]} />
            <meshStandardMaterial color="#dfd6c5" map={stucco} roughness={0.86} />
          </mesh>
          <mesh position={[-0.45, 2.05, 0]} castShadow>
            <cylinderGeometry args={[0.07, 0.1, 3.1, 8]} />
            <meshStandardMaterial color="#2f3a3d" metalness={0.45} roughness={0.55} />
          </mesh>
          <mesh position={[-0.45, 3.55, 0]}>
            <boxGeometry args={[0.08, 0.08, 0.86]} />
            <meshStandardMaterial color="#2f3a3d" metalness={0.45} roughness={0.55} />
          </mesh>
          {[-0.38, 0.38].map((gz) => (
            <mesh key={gz} position={[-0.45, 3.72, gz]}>
              <sphereGeometry args={[0.17, 10, 8]} />
              <meshStandardMaterial
                color="#fff2d4"
                emissive="#ffbd63"
                emissiveIntensity={0.42 + lampEmissive * 1.65}
                roughness={0.28}
              />
            </mesh>
          ))}
          {idx % 2 === 0 && (
            <group position={[0.45, 0, 4.2]}>
              <mesh position={[0, 0.26, 0]} castShadow>
                <boxGeometry args={[0.55, 0.08, 2.1]} />
                <meshStandardMaterial color="#8c623d" roughness={0.84} />
              </mesh>
              <mesh position={[0.24, 0.52, 0]} rotation-z={-0.18} castShadow>
                <boxGeometry args={[0.08, 0.48, 2.1]} />
                <meshStandardMaterial color="#8c623d" roughness={0.84} />
              </mesh>
            </group>
          )}
        </group>
      ))}

      {/* Instanced 2-Tone Striped Beach Umbrellas, Articulated Loungers & Towels */}
      <instancedMesh ref={umbrellaPoles} args={[undefined, undefined, umbrellaSpots.length]} castShadow>
        <cylinderGeometry args={[0.042, 0.048, 1, 6]} />
        <meshStandardMaterial color="#dfd8ca" roughness={0.65} />
      </instancedMesh>
      <instancedMesh ref={umbrellaCanopies} args={[umbrellaGeo, undefined, umbrellaSpots.length]} castShadow>
        <meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={0.76} />
      </instancedMesh>
      <instancedMesh ref={loungers} args={[undefined, undefined, umbrellaSpots.length]} castShadow receiveShadow>
        <boxGeometry />
        <meshStandardMaterial color="#f3eee3" roughness={0.8} />
      </instancedMesh>
      <instancedMesh ref={backrests} args={[undefined, undefined, umbrellaSpots.length]} castShadow>
        <boxGeometry />
        <meshStandardMaterial color="#f3eee3" roughness={0.8} />
      </instancedMesh>
      <instancedMesh ref={towels} args={[undefined, undefined, umbrellaSpots.length]} receiveShadow>
        <planeGeometry />
        <meshStandardMaterial roughness={0.92} />
      </instancedMesh>

      {/* Monumental Santa Monica-Style Pier Entrance Archway */}
      <group position={[OCEAN_PIER.rampStartX - 0.8, 0.12, OCEAN_PIER.z]}>
        {[-4.55, 4.55].map((pz) => (
          <group key={pz} position={[0, 0, pz]}>
            <mesh position={[0, 0.65, 0]} castShadow receiveShadow>
              <boxGeometry args={[1.15, 1.3, 1.15]} />
              <meshStandardMaterial color="#ded5c3" map={stucco} roughness={0.88} />
            </mesh>
            <mesh position={[0, 3.35, 0]} castShadow>
              <boxGeometry args={[0.48, 4.4, 0.48]} />
              <meshStandardMaterial color="#f2ede2" roughness={0.76} />
            </mesh>
            {/* Coastal pennant atop pylon */}
            <mesh position={[-0.35, 5.95, 0]}>
              <coneGeometry args={[0.24, 0.78, 3]} />
              <meshStandardMaterial color={pz > 0 ? "#e04f3a" : "#2487a6"} roughness={0.7} />
            </mesh>
          </group>
        ))}
        {/* Overhead Archway Truss & Illuminated Pier Sign */}
        <mesh position={[0, 4.95, 0]} castShadow>
          <boxGeometry args={[0.46, 1.48, 10.2]} />
          <meshStandardMaterial color="#174b63" roughness={0.72} />
        </mesh>
        <mesh position={[0.25, 4.95, 0]} rotation-y={Math.PI / 2}>
          <planeGeometry args={[8.4, 1.24]} />
          <meshStandardMaterial map={pierArchSign} roughness={0.62} />
        </mesh>
        <mesh position={[-0.25, 4.95, 0]} rotation-y={-Math.PI / 2}>
          <planeGeometry args={[8.4, 1.24]} />
          <meshStandardMaterial map={pierArchSign} roughness={0.62} />
        </mesh>
        {/* Warm marquee bulbs under archway */}
        {[-3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6].map((bz) => (
          <mesh key={bz} position={[0, 4.14, bz]}>
            <sphereGeometry args={[0.09, 8, 6]} />
            <meshStandardMaterial
              color="#fff1c7"
              emissive="#ffb64d"
              emissiveIntensity={0.65 + lampEmissive * 1.75}
            />
          </mesh>
        ))}
      </group>

      {/* Walkable 126-metre Timber Ocean Pier & Two-Tier Sunset Pavilion */}
      <group>
        {/* Sloped Approach Ramp */}
        <mesh
          position={[
            (OCEAN_PIER.rampStartX + OCEAN_PIER.rampEndX) / 2,
            (0.12 + OCEAN_PIER.deckY) / 2 - 0.08,
            OCEAN_PIER.z,
          ]}
          rotation-z={-rampPitch}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[rampLen, 0.24, OCEAN_PIER.halfWidth * 2]} />
          <meshStandardMaterial map={plankTex} roughness={0.85} />
        </mesh>

        {/* Main Horizontal Pier Plank Deck & Side Stringer Beams */}
        <mesh position={[deckCenterX, OCEAN_PIER.deckY - 0.12, OCEAN_PIER.z]} castShadow receiveShadow>
          <boxGeometry args={[deckLength, 0.24, OCEAN_PIER.halfWidth * 2]} />
          <meshStandardMaterial map={plankTex} roughness={0.84} />
        </mesh>
        {[-OCEAN_PIER.halfWidth + 0.18, OCEAN_PIER.halfWidth - 0.18].map((sz) => (
          <mesh key={sz} position={[deckCenterX, OCEAN_PIER.deckY - 0.34, OCEAN_PIER.z + sz]}>
            <boxGeometry args={[deckLength, 0.26, 0.28]} />
            <meshStandardMaterial color="#4a3727" roughness={0.92} />
          </mesh>
        ))}

        {/* Cross-Braced Timber Trestle Bents with Barnacle Collars */}
        {trestleBents.map((bx) => (
          <group key={bx} position={[bx, 0, OCEAN_PIER.z]}>
            {/* Horizontal trestle cap beam */}
            <mesh position={[0, OCEAN_PIER.deckY - 0.52, 0]}>
              <boxGeometry args={[0.34, 0.28, OCEAN_PIER.halfWidth * 1.92]} />
              <meshStandardMaterial color="#4c3828" roughness={0.92} />
            </mesh>
            {/* Twin pilings + dark marine barnacle collar */}
            {[-3.55, 3.55].map((pz) => (
              <group key={pz} position={[0, 0, pz]}>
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
            {/* Diagonal X cross-bracing between pilings */}
            {[-1, 1].map((dir) => (
              <mesh key={dir} position={[0, OCEAN_PIER.deckY - 1.35, 0]} rotation-x={dir * 1.14}>
                <boxGeometry args={[0.12, 0.14, 7.6]} />
                <meshStandardMaterial color="#5c4430" roughness={0.92} />
              </mesh>
            ))}
          </group>
        ))}

        {/* Post-and-Rail Wooden Balustrades (split cleanly around the mid-pier Amusement Plaza!) */}
        {[-OCEAN_PIER.halfWidth + 0.14, OCEAN_PIER.halfWidth - 0.14].map((rz) => (
          <group key={rz}>
            {[
              { cx: pierEastRailCenterX, len: pierEastRailLen },
              { cx: pierWestRailCenterX, len: pierWestRailLen },
            ].map((seg, sIdx) => (
              <group key={sIdx}>
                <mesh position={[seg.cx, OCEAN_PIER.deckY + 0.96, OCEAN_PIER.z + rz]} castShadow>
                  <boxGeometry args={[seg.len, 0.1, 0.16]} />
                  <meshStandardMaterial color="#876342" roughness={0.82} />
                </mesh>
                <mesh position={[seg.cx, OCEAN_PIER.deckY + 0.52, OCEAN_PIER.z + rz]}>
                  <boxGeometry args={[seg.len, 0.07, 0.09]} />
                  <meshStandardMaterial color="#7a593c" roughness={0.85} />
                </mesh>
              </group>
            ))}
            {railPostXs.map((px, idx) => (
              <group key={px}>
                <mesh position={[px, OCEAN_PIER.deckY + 0.5, OCEAN_PIER.z + rz]} castShadow>
                  <boxGeometry args={[0.13, 1.0, 0.13]} />
                  <meshStandardMaterial color="#6b4d34" roughness={0.86} />
                </mesh>
                {/* Red & white ring lifebuoys hung along outer pier rails */}
                {idx % 5 === 1 && (px > OCEAN_PIER.amusementMaxX || px + 2 < OCEAN_PIER.amusementMinX) && (
                  <mesh
                    position={[px + 2, OCEAN_PIER.deckY + 0.56, OCEAN_PIER.z + rz + Math.sign(rz) * 0.12]}
                  >
                    <torusGeometry args={[0.32, 0.09, 8, 16]} />
                    <meshStandardMaterial color="#df4231" roughness={0.6} />
                  </mesh>
                )}
              </group>
            ))}
          </group>
        ))}

        {/* Mid-Pier Amusement Plaza: Giant Ferris Wheel, Vintage Carousel, Retro Arcade & Seafood Grill */}
        <SunsetPierAmusementPlaza plankTex={plankTex} lampEmissive={lampEmissive} />

        {/* Pier Lampposts, Festoon Garlands & Pier Benches */}
        {[-270, -294, -318, -342, -360].map((lx, idx) =>
          [-OCEAN_PIER.halfWidth + 0.24, OCEAN_PIER.halfWidth - 0.24].map((rz) => (
            <group key={`${lx}-${rz}`} position={[lx, OCEAN_PIER.deckY, OCEAN_PIER.z + rz]}>
              <mesh position={[0, 1.65, 0]} castShadow>
                <cylinderGeometry args={[0.07, 0.095, 3.3, 8]} />
                <meshStandardMaterial color="#31393d" metalness={0.42} roughness={0.58} />
              </mesh>
              <mesh position={[0, 3.38, 0]}>
                <sphereGeometry args={[0.21, 10, 8]} />
                <meshStandardMaterial
                  color="#fff1d0"
                  emissive="#ffbd63"
                  emissiveIntensity={0.48 + lampEmissive * 1.65}
                  roughness={0.28}
                />
              </mesh>
              {/* Draped festoon bulbs to next lamppost */}
              {idx < 4 &&
                [-6, -12, -18].map((dx) => (
                  <mesh key={dx} position={[dx, 3.05 - (dx === -12 ? 0.22 : 0.1), 0]}>
                    <sphereGeometry args={[0.075, 6, 6]} />
                    <meshStandardMaterial
                      color="#ffecb8"
                      emissive="#ffb145"
                      emissiveIntensity={0.55 + lampEmissive * 1.5}
                    />
                  </mesh>
                ))}
            </group>
          )),
        )}

        {/* Pier-Side Gelato & Tackle Kiosk on North Apron (x = -292, z = -335 + 2.65) */}
        <group position={[-292, OCEAN_PIER.deckY, OCEAN_PIER.z + 2.65]}>
          <mesh position={[0, 1.25, 0]} castShadow receiveShadow>
            <boxGeometry args={[4.1, 2.5, 2.05]} />
            <meshStandardMaterial color="#f2ece0" roughness={0.78} />
          </mesh>
          {/* Service counter & window facing south toward pier promenade */}
          <mesh position={[0, 1.35, -1.04]}>
            <planeGeometry args={[2.6, 1.05]} />
            <meshStandardMaterial
              color="#2d4c59"
              emissive="#ffc982"
              emissiveIntensity={0.35 + lampEmissive * 0.9}
              roughness={0.25}
            />
          </mesh>
          <mesh position={[0, 0.82, -1.22]} castShadow>
            <boxGeometry args={[3.1, 0.1, 0.42]} />
            <meshStandardMaterial color="#8d623d" roughness={0.8} />
          </mesh>
          {/* Coastal awning & rooftop sign */}
          <mesh position={[0, 2.15, -1.35]} rotation-x={0.35} castShadow>
            <boxGeometry args={[3.6, 0.08, 0.95]} />
            <meshStandardMaterial color="#237a8c" roughness={0.74} />
          </mesh>
          <mesh position={[0, 2.75, 0]} rotation-y={Math.PI / 4} castShadow>
            <coneGeometry args={[2.9, 1.05, 4]} />
            <meshStandardMaterial color="#23697a" roughness={0.8} />
          </mesh>
          <mesh position={[0, 2.38, -1.06]} rotation-y={Math.PI}>
            <planeGeometry args={[2.8, 0.48]} />
            <meshStandardMaterial map={kioskSign} roughness={0.65} />
          </mesh>
        </group>

        {/* Brass Coin-Operated Ocean Viewing Binoculars near Pier End */}
        {[-2.8, 2.8].map((bz) => (
          <group key={bz} position={[-356, OCEAN_PIER.deckY, OCEAN_PIER.z + bz]}>
            <mesh position={[0, 0.68, 0]} castShadow>
              <cylinderGeometry args={[0.06, 0.14, 1.36, 8]} />
              <meshStandardMaterial color="#4b5257" metalness={0.6} roughness={0.4} />
            </mesh>
            <mesh position={[-0.08, 1.42, 0]} rotation-z={Math.PI / 2}>
              <cylinderGeometry args={[0.11, 0.09, 0.44, 10]} />
              <meshStandardMaterial color="#c99e48" metalness={0.72} roughness={0.28} />
            </mesh>
          </group>
        ))}

        {/* Two-Tier Octagonal Sunset Belvedere Pavilion & Lower Boat Landing at Pier Tip */}
        <group position={[OCEAN_PIER.tipX + 5.5, OCEAN_PIER.deckY, OCEAN_PIER.z]}>
          {Array.from({ length: 8 }, (_, idx) => {
            const ang = (idx / 8) * Math.PI * 2 + Math.PI / 8;
            const cx = Math.cos(ang) * 3.35;
            const cz = Math.sin(ang) * 3.35;
            return (
              <group key={idx}>
                <mesh position={[cx, 1.7, cz]} castShadow>
                  <cylinderGeometry args={[0.14, 0.16, 3.4, 8]} />
                  <meshStandardMaterial color="#6e4f35" roughness={0.82} />
                </mesh>
                {/* Carved knee brace */}
                <mesh position={[cx * 0.86, 3.05, cz * 0.86]} rotation={[0, -ang, 0.65]}>
                  <boxGeometry args={[0.82, 0.11, 0.11]} />
                  <meshStandardMaterial color="#7d5a3c" roughness={0.84} />
                </mesh>
              </group>
            );
          })}
          {/* Lower Pagoda Eave + Clerestory Drum + Upper Cupola Roof */}
          <mesh position={[0, 4.08, 0]} rotation-y={Math.PI / 8} castShadow>
            <coneGeometry args={[4.65, 1.55, 8]} />
            <meshStandardMaterial color="#8a4b34" roughness={0.84} />
          </mesh>
          <mesh position={[0, 4.92, 0]} rotation-y={Math.PI / 8}>
            <cylinderGeometry args={[1.65, 1.75, 0.92, 8]} />
            <meshStandardMaterial
              color="#fff0cc"
              emissive="#ffbd61"
              emissiveIntensity={0.45 + lampEmissive * 1.4}
              roughness={0.32}
            />
          </mesh>
          <mesh position={[0, 5.88, 0]} rotation-y={Math.PI / 8} castShadow>
            <coneGeometry args={[2.28, 1.28, 8]} />
            <meshStandardMaterial color="#7c422d" roughness={0.84} />
          </mesh>
          <mesh position={[0, 6.72, 0]}>
            <cylinderGeometry args={[0.03, 0.06, 0.78, 6]} />
            <meshStandardMaterial color="#c99e48" metalness={0.7} roughness={0.3} />
          </mesh>
          {/* Warm pendant globe inside pavilion */}
          <mesh position={[0, 3.2, 0]}>
            <sphereGeometry args={[0.32, 12, 10]} />
            <meshStandardMaterial
              color="#ffe9ba"
              emissive="#ffb34f"
              emissiveIntensity={0.65 + lampEmissive * 1.95}
              roughness={0.26}
            />
          </mesh>
          {/* Lower Water-Level Boat Landing Stage on North Flank */}
          <mesh position={[1.2, -OCEAN_PIER.deckY + 0.18, 5.2]} castShadow receiveShadow>
            <boxGeometry args={[6.4, 0.24, 2.2]} />
            <meshStandardMaterial map={plankTex} roughness={0.86} />
          </mesh>
        </group>
      </group>

      {/* Detailed California Stilted Lifeguard Tower */}
      <group position={[BEACH_STRUCTURES.lifeguard.x, 0, BEACH_STRUCTURES.lifeguard.z]}>
        {[
          [-1.5, -1.5],
          [1.5, -1.5],
          [-1.5, 1.5],
          [1.5, 1.5],
        ].map(([px, pz], idx) => (
          <mesh key={idx} position={[px, 1.35, pz]} castShadow>
            <boxGeometry args={[0.24, 2.7, 0.24]} />
            <meshStandardMaterial color="#dfd9cc" roughness={0.8} />
          </mesh>
        ))}
        {/* Diagonal cross-braces between stilts */}
        {[-1.5, 1.5].map((pz) => (
          <group key={pz}>
            <mesh position={[0, 1.35, pz]} rotation-z={0.78}>
              <boxGeometry args={[0.1, 3.7, 0.1]} />
              <meshStandardMaterial color="#cfc8b8" roughness={0.84} />
            </mesh>
            <mesh position={[0, 1.35, pz]} rotation-z={-0.78}>
              <boxGeometry args={[0.1, 3.7, 0.1]} />
              <meshStandardMaterial color="#cfc8b8" roughness={0.84} />
            </mesh>
          </group>
        ))}
        {/* Sloped wooden access stair on inland (+X) side */}
        <mesh position={[2.55, 1.38, 0]} rotation-z={0.74} castShadow>
          <boxGeometry args={[3.6, 0.18, 1.15]} />
          <meshStandardMaterial color="#b49a74" roughness={0.86} />
        </mesh>
        {/* Observation catwalk deck + perimeter safety railing */}
        <mesh position={[0, 2.75, 0]} castShadow receiveShadow>
          <boxGeometry args={[4.6, 0.22, 4.6]} />
          <meshStandardMaterial color="#baa17c" roughness={0.85} />
        </mesh>
        {[-2.2, 2.2].map((rz) => (
          <mesh key={`rz-${rz}`} position={[0, 3.38, rz]}>
            <boxGeometry args={[4.5, 0.08, 0.08]} />
            <meshStandardMaterial color="#e8eef2" roughness={0.75} />
          </mesh>
        ))}
        <mesh position={[-2.2, 3.38, 0]}>
          <boxGeometry args={[0.08, 0.08, 4.5]} />
          <meshStandardMaterial color="#e8eef2" roughness={0.75} />
        </mesh>
        {/* Cabin body, mullioned window band & pitched coastal roof */}
        <mesh position={[0, 4.05, 0]} castShadow>
          <boxGeometry args={[3.25, 2.4, 3.25]} />
          <meshStandardMaterial color="#eef3f6" roughness={0.76} />
        </mesh>
        <mesh position={[0, 4.38, 0]}>
          <boxGeometry args={[3.32, 0.82, 3.32]} />
          <meshStandardMaterial color="#27536b" metalness={0.38} roughness={0.22} />
        </mesh>
        <mesh position={[0, 5.68, 0]} rotation-y={Math.PI / 4} castShadow>
          <coneGeometry args={[3.05, 1.12, 4]} />
          <meshStandardMaterial color="#29769e" roughness={0.74} />
        </mesh>
        {/* Red rescue torpedo buoy, yellow rescue board & fluttering flag */}
        <mesh position={[-1.7, 3.55, 0.65]} castShadow>
          <boxGeometry args={[0.14, 0.98, 0.34]} />
          <meshStandardMaterial color="#d93829" roughness={0.52} />
        </mesh>
        <mesh position={[0, 3.7, -1.74]} rotation-z={0.18} castShadow>
          <capsuleGeometry args={[0.22, 1.65, 4, 8]} />
          <meshStandardMaterial color="#f2ba38" roughness={0.4} />
        </mesh>
        <mesh position={[-1.5, 6.25, -1.5]}>
          <cylinderGeometry args={[0.03, 0.03, 1.6, 6]} />
          <meshStandardMaterial color="#d8dde0" metalness={0.5} roughness={0.4} />
        </mesh>
        <mesh ref={flagRef} position={[-1.92, 6.78, -1.5]}>
          <planeGeometry args={[0.84, 0.48]} />
          <meshStandardMaterial color="#e3422b" side={THREE.DoubleSide} roughness={0.7} />
        </mesh>
      </group>

      {/* Authentic Tiki Chiringuito Beach Bar, Flaming Torches & Surfboard Rack */}
      <group position={[BEACH_STRUCTURES.beachBar.x, 0.05, BEACH_STRUCTURES.beachBar.z]}>
        <mesh position={[0, 0.12, 0]} receiveShadow castShadow>
          <boxGeometry args={[8.4, 0.24, 6.8]} />
          <meshStandardMaterial map={plankTex} roughness={0.85} />
        </mesh>
        {/* Bamboo corner posts */}
        {[
          [-2.35, -2.5],
          [-2.35, 2.5],
          [2.85, -2.5],
          [2.85, 2.5],
        ].map(([bx, bz], idx) => (
          <mesh key={idx} position={[bx, 1.5, bz]} castShadow>
            <cylinderGeometry args={[0.11, 0.13, 2.6, 8]} />
            <meshStandardMaterial color="#b5894c" roughness={0.82} />
          </mesh>
        ))}
        {/* Kitchen back room & bamboo front bar counter */}
        <mesh position={[1.15, 1.45, 0]} castShadow>
          <boxGeometry args={[4.1, 2.4, 4.9]} />
          <meshStandardMaterial color="#8b623b" roughness={0.88} />
        </mesh>
        <mesh position={[-1.85, 0.74, 0]} castShadow>
          <boxGeometry args={[0.9, 1.18, 4.9]} />
          <meshStandardMaterial color="#b3834c" roughness={0.78} />
        </mesh>
        {/* 5 round bamboo bar stools */}
        {[-1.8, -0.9, 0, 0.9, 1.8].map((sz) => (
          <group key={sz} position={[-2.72, 0.24, sz]}>
            <mesh position={[0, 0.36, 0]} castShadow>
              <cylinderGeometry args={[0.05, 0.07, 0.72, 6]} />
              <meshStandardMaterial color="#7a5634" roughness={0.86} />
            </mesh>
            <mesh position={[0, 0.74, 0]} castShadow>
              <cylinderGeometry args={[0.24, 0.22, 0.09, 10]} />
              <meshStandardMaterial color="#c99658" roughness={0.78} />
            </mesh>
          </group>
        ))}
        {/* Two-tier tropical thatch roof & illuminated Sunset Tiki Bar sign */}
        <mesh position={[0.15, 3.25, 0]} rotation-y={Math.PI / 4} castShadow>
          <coneGeometry args={[6.1, 1.85, 4]} />
          <meshStandardMaterial color="#bc9652" roughness={0.95} />
        </mesh>
        <mesh position={[0.15, 4.18, 0]} rotation-y={Math.PI / 4} castShadow>
          <coneGeometry args={[3.4, 1.25, 4]} />
          <meshStandardMaterial color="#cfa85e" roughness={0.95} />
        </mesh>
        <mesh position={[-2.42, 2.65, 0]} rotation-y={-Math.PI / 2}>
          <planeGeometry args={[3.6, 0.68]} />
          <meshStandardMaterial
            map={tikiSign}
            emissive="#ffae42"
            emissiveMap={tikiSign}
            emissiveIntensity={0.22 + lampEmissive * 0.75}
            roughness={0.62}
          />
        </mesh>
        {/* Warm festoon bulbs & corner Tiki torches */}
        {[-2.1, -0.7, 0.7, 2.1].map((bz) => (
          <mesh key={bz} position={[-2.38, 2.28, bz]}>
            <sphereGeometry args={[0.1, 8, 6]} />
            <meshStandardMaterial
              color="#ffe8b3"
              emissive="#ffae42"
              emissiveIntensity={0.7 + lampEmissive * 1.85}
            />
          </mesh>
        ))}
        {[
          [-3.85, -3.05],
          [-3.85, 3.05],
        ].map(([tx, tz], idx) => (
          <group key={idx} position={[tx, 0.24, tz]}>
            <mesh position={[0, 0.95, 0]}>
              <cylinderGeometry args={[0.05, 0.06, 1.9, 6]} />
              <meshStandardMaterial color="#7d5833" roughness={0.9} />
            </mesh>
            <mesh position={[0, 2.04, 0]}>
              <coneGeometry args={[0.16, 0.38, 6]} />
              <meshBasicMaterial color="#ff962e" />
            </mesh>
          </group>
        ))}
        {/* Finned Colorful Surfboard Rack */}
        <mesh position={[-2.85, 0.65, 4.35]}>
          <boxGeometry args={[0.95, 0.1, 2.8]} />
          <meshStandardMaterial color="#6e4e32" roughness={0.88} />
        </mesh>
        {[
          [-0.95, "#f05e47"],
          [-0.48, "#2db5b0"],
          [0, "#f3be3b"],
          [0.48, "#3578b8"],
          [0.95, "#e86f8c"],
        ].map(([sz, col], idx) => (
          <mesh key={idx} position={[-2.85, 1.32, Number(sz) + 4.35]} rotation={[0.1, 0, -0.18]} castShadow>
            <capsuleGeometry args={[0.22, 1.82, 4, 10]} />
            <meshStandardMaterial color={String(col)} roughness={0.34} metalness={0.12} />
          </mesh>
        ))}
      </group>

      {/* Pro Beach Volleyball Court with Boundary Lines & Referee Stand */}
      <group position={[BEACH_STRUCTURES.volleyball.x, 0.04, BEACH_STRUCTURES.volleyball.z]}>
        {/* Crisp court boundary tapes on sand */}
        {[-8, 8].map((lx) => (
          <mesh key={`vx-${lx}`} position={[lx, 0.02, 0]} rotation-x={-Math.PI / 2}>
            <planeGeometry args={[0.14, 9.0]} />
            <meshStandardMaterial color="#2779a8" roughness={0.85} />
          </mesh>
        ))}
        {[-4.5, 4.5].map((lz) => (
          <mesh key={`vz-${lz}`} position={[0, 0.02, lz]} rotation-x={-Math.PI / 2}>
            <planeGeometry args={[16.14, 0.14]} />
            <meshStandardMaterial color="#2779a8" roughness={0.85} />
          </mesh>
        ))}
        {[-4.6, 4.6].map((pz) => (
          <mesh key={pz} position={[0, 1.28, pz]} castShadow>
            <cylinderGeometry args={[0.08, 0.08, 2.55, 8]} />
            <meshStandardMaterial color="#f2be38" roughness={0.62} />
          </mesh>
        ))}
        <mesh position={[0, 1.86, 0]}>
          <boxGeometry args={[0.04, 0.92, 9.0]} />
          <meshStandardMaterial color="#f2efe6" wireframe />
        </mesh>
        {[2.33, 1.39].map((ty) => (
          <mesh key={ty} position={[0, ty, 0]}>
            <boxGeometry args={[0.07, 0.08, 9.1]} />
            <meshStandardMaterial color="#f5f2e9" roughness={0.7} />
          </mesh>
        ))}
        {/* Wooden referee chair */}
        <mesh position={[0, 0.95, 5.45]} castShadow>
          <boxGeometry args={[0.75, 1.9, 0.75]} />
          <meshStandardMaterial color="#8c643f" roughness={0.86} />
        </mesh>
      </group>

      {/* Pier Forecourt Compass Plaza, Bike Path, Crosswalks, Dolphin Fountains & Parked Beach Cruisers */}
      <PierForecourtAndParkedCruisers lampEmissive={lampEmissive} />

      {/* Surf & SUP Rental Shack, Changing Cabanas, Outdoor Showers, Firepit, Muscle Gym & Skate Bowl */}
      <VeniceBeachFacilitiesAndBoardwalks plankTex={plankTex} lampEmissive={lampEmissive} />

      {/* Living Animated Beachgoers, Pier Strollers, Lifeguard, Volleyball Rally, Surfers & Buoys */}
      <GoldenBeachLife />
    </group>
  );
}

/* -------- LOCATION #2: Cape Sunset Lighthouse, Sea Stacks & Malibu Villas */

function CapeSunsetLighthouse({ windowEmission, lampEmissive }: { windowEmission: number; lampEmissive: number }) {
  const quality = useQuality();
  const beaconRef = useRef<THREE.Group>(null);
  const foamRefs = useRef<Array<THREE.Mesh | null>>([]);
  const stucco = useMemo(() => stoneStuccoTexture(), []);
  const keeperRoofGeo = useMemo(() => createGableRoofGeometry(9.6, 7.6, 2.25), []);

  useEffect(() => () => keeperRoofGeo.dispose(), [keeperRoofGeo]);

  useFrame(({ clock }, dt) => {
    if (beaconRef.current) {
      beaconRef.current.rotation.y += Math.min(dt, 0.05) * 0.85;
    }
    const t = clock.elapsedTime;
    foamRefs.current.forEach((m, i) => {
      if (!m) return;
      const pulse = 1 + Math.sin(t * 1.9 + i * 1.7) * 0.14;
      m.scale.set(pulse, pulse, 1);
    });
  });

  const bands = [
    { y: 2.2, h: 4.4, r0: 3.08, r1: 2.76, color: "#f3efe6" },
    { y: 6.4, h: 4.0, r0: 2.76, r1: 2.46, color: "#c43929" },
    { y: 10.4, h: 4.0, r0: 2.46, r1: 2.18, color: "#f3efe6" },
    { y: 14.4, h: 4.0, r0: 2.18, r1: 1.92, color: "#c43929" },
    { y: 18.2, h: 3.6, r0: 1.92, r1: 1.72, color: "#f3efe6" },
  ];

  // Spiral staircase slot windows ascending the lighthouse shaft
  const towerWindows = [
    { y: 4.2, ang: 0.4, r: 2.92 },
    { y: 8.3, ang: 1.45, r: 2.61 },
    { y: 12.3, ang: 2.55, r: 2.32 },
    { y: 16.3, ang: 3.7, r: 2.05 },
    { y: 18.7, ang: 4.85, r: 1.82 },
  ];

  // Wrought-iron cliffside overlook railing posts (open on east approach side!)
  const cliffRailPosts = useMemo(() => {
    const out: Array<{ x: number; z: number; ang: number }> = [];
    const r = CAPE_LIGHTHOUSE.terraceRadius - 0.55;
    for (let i = 0; i < 28; i++) {
      const ang = (i / 28) * Math.PI * 2;
      // Leave eastern entrance open (-0.34 .. +0.34 rad around +X)
      if (Math.cos(ang) > 0.91 && Math.abs(Math.sin(ang)) < 0.42) continue;
      out.push({ x: Math.cos(ang) * r, z: Math.sin(ang) * r, ang });
    }
    return out;
  }, []);

  const rampSlope = Math.atan2(CAPE_LIGHTHOUSE.terraceY - 0.04, 21);

  return (
    <group>
      {/* Offshore Sea-Stack Rocks with Animated Breaking Surf-Foam Collars */}
      {OFFSHORE_SEA_STACKS.map((st, idx) => (
        <group key={idx} position={[st.x, -0.2, st.z]}>
          <mesh position={[0, st.height * 0.36, 0]} rotation={[0.12, idx * 1.1, 0.08]} castShadow receiveShadow>
            <dodecahedronGeometry args={[st.radius, 1]} />
            <meshStandardMaterial color="#5d5952" roughness={0.96} />
          </mesh>
          <mesh position={[0.9, st.height * 0.68, -0.6]} rotation={[0.2, idx * 0.7, -0.15]} castShadow>
            <dodecahedronGeometry args={[st.radius * 0.62, 0]} />
            <meshStandardMaterial color="#6d685f" roughness={0.95} />
          </mesh>
          <mesh
            ref={(el) => { foamRefs.current[idx] = el; }}
            position={[0, 0.04, 0]}
            rotation-x={-Math.PI / 2}
          >
            <ringGeometry args={[st.radius * 0.88, st.radius * 1.38, 24]} />
            <meshBasicMaterial color="#eef7f9" transparent opacity={0.68} depthWrite={false} />
          </mesh>
        </group>
      ))}

      {/* Paved Stone Approach Ramp connecting Parking Bay (-266, -525.5) up to Terrace (-287, -525.5) */}
      <group position={[-276.5, (CAPE_LIGHTHOUSE.terraceY + 0.04) / 2, -525.5]}>
        <mesh rotation-z={-rampSlope} receiveShadow castShadow>
          <boxGeometry args={[21.8, 0.28, 6.8]} />
          <meshStandardMaterial color="#cec5b4" map={stucco} roughness={0.88} />
        </mesh>
        {[-3.55, 3.55].map((rz) => (
          <mesh key={rz} position={[0, 0.36, rz]} rotation-z={-rampSlope} castShadow>
            <boxGeometry args={[21.6, 0.56, 0.34]} />
            <meshStandardMaterial color="#bdb3a1" map={stucco} roughness={0.9} />
          </mesh>
        ))}
      </group>

      {/* Main Cape Sunset Promontory & Heritage Lighthouse */}
      <group position={[CAPE_LIGHTHOUSE.x, 0, CAPE_LIGHTHOUSE.z]}>
        {/* Lower granite cliff shelf + upper paved stone overlook terrace */}
        <mesh position={[0, 0.35, 0]} receiveShadow castShadow>
          <cylinderGeometry args={[CAPE_LIGHTHOUSE.terraceRadius + 3.5, CAPE_LIGHTHOUSE.terraceRadius + 8.5, 1.1, 20]} />
          <meshStandardMaterial color="#6d675d" map={stucco} roughness={0.96} />
        </mesh>
        <mesh position={[0, CAPE_LIGHTHOUSE.terraceY / 2, 0]} receiveShadow castShadow>
          <cylinderGeometry args={[CAPE_LIGHTHOUSE.terraceRadius, CAPE_LIGHTHOUSE.terraceRadius + 2.8, CAPE_LIGHTHOUSE.terraceY, 24]} />
          <meshStandardMaterial color="#857d70" map={stucco} roughness={0.92} />
        </mesh>
        {/* Circular stone esplanade paving medallion */}
        <mesh position={[0, CAPE_LIGHTHOUSE.terraceY + 0.02, 0]} rotation-x={-Math.PI / 2} receiveShadow>
          <circleGeometry args={[CAPE_LIGHTHOUSE.terraceRadius - 0.4, 32]} />
          <meshStandardMaterial color="#cfc6b5" map={stucco} roughness={0.88} />
        </mesh>

        {/* Wrought-Iron Cliffside Safety Railings & Overlook Benches */}
        {cliffRailPosts.map((p, idx) => (
          <group key={idx} position={[p.x, CAPE_LIGHTHOUSE.terraceY, p.z]} rotation-y={-p.ang}>
            <mesh position={[0, 0.52, 0]} castShadow>
              <cylinderGeometry args={[0.05, 0.06, 1.04, 6]} />
              <meshStandardMaterial color="#2a3034" metalness={0.55} roughness={0.48} />
            </mesh>
            <mesh position={[0, 1.0, 0]}>
              <boxGeometry args={[0.08, 0.07, 4.7]} />
              <meshStandardMaterial color="#2a3034" metalness={0.55} roughness={0.48} />
            </mesh>
            <mesh position={[0, 0.56, 0]}>
              <boxGeometry args={[0.06, 0.05, 4.7]} />
              <meshStandardMaterial color="#2a3034" metalness={0.5} roughness={0.5} />
            </mesh>
          </group>
        ))}

        {/* Sunset Overlook Bench & Brass Binoculars facing the Offshore Sea Stacks */}
        <group position={[-15.5, CAPE_LIGHTHOUSE.terraceY, -2.5]}>
          <mesh position={[0, 0.28, 0]} castShadow>
            <boxGeometry args={[0.6, 0.1, 2.4]} />
            <meshStandardMaterial color="#825b39" roughness={0.84} />
          </mesh>
          <mesh position={[0, 0.68, 3.2]} castShadow>
            <cylinderGeometry args={[0.06, 0.14, 1.36, 8]} />
            <meshStandardMaterial color="#424a4f" metalness={0.6} roughness={0.4} />
          </mesh>
          <mesh position={[-0.08, 1.42, 3.2]} rotation-z={Math.PI / 2}>
            <cylinderGeometry args={[0.11, 0.09, 0.46, 10]} />
            <meshStandardMaterial color="#cca048" metalness={0.74} roughness={0.28} />
          </mesh>
        </group>

        {/* Perimeter Granite Cliff Boulders */}
        {[
          [-19.5, -11, 4.6],
          [-22.5, 4.5, 5.2],
          [-16.5, 16.5, 4.2],
          [3.5, -20.5, 3.9],
          [-9.5, -21, 4.4],
          [-12, 20.5, 3.8],
        ].map(([bx, bz, s], idx) => (
          <mesh key={idx} position={[bx, 0.55, bz]} rotation={[0.2 * idx, 0.7 * idx, 0]} castShadow receiveShadow>
            <dodecahedronGeometry args={[s, 0]} />
            <meshStandardMaterial color="#676259" roughness={0.96} />
          </mesh>
        ))}

        {/* 24-Metre Striped Heritage Lighthouse Tower */}
        <group position={[0, CAPE_LIGHTHOUSE.terraceY, 0]}>
          {/* Octagonal rusticated granite base */}
          <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[3.55, 3.95, 1.1, 8]} />
            <meshStandardMaterial color="#837c70" map={stucco} roughness={0.9} />
          </mesh>

          {/* Projecting Stone Entrance Vestibule facing East (+X) */}
          <group position={[3.05, 0, 0]}>
            <mesh position={[0, 1.55, 0]} castShadow receiveShadow>
              <boxGeometry args={[1.65, 3.1, 2.25]} />
              <meshStandardMaterial color="#ece6da" map={stucco} roughness={0.84} />
            </mesh>
            <mesh position={[0, 3.45, 0]} rotation-z={Math.PI / 2} castShadow>
              <cylinderGeometry args={[1.28, 1.28, 1.72, 3]} />
              <meshStandardMaterial color="#b34432" roughness={0.84} />
            </mesh>
            <mesh position={[0.84, 1.28, 0]} rotation-y={Math.PI / 2}>
              <planeGeometry args={[1.15, 2.25]} />
              <meshStandardMaterial color="#593a24" roughness={0.78} />
            </mesh>
            <mesh position={[0.92, 2.58, 0]}>
              <sphereGeometry args={[0.13, 8, 6]} />
              <meshStandardMaterial
                color="#fff0cc"
                emissive="#ffb856"
                emissiveIntensity={0.6 + lampEmissive * 1.7}
              />
            </mesh>
          </group>

          {/* Crimson-and-Ivory Masonry Bands */}
          {bands.map((b, idx) => (
            <mesh key={idx} position={[0, b.y, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[b.r1, b.r0, b.h, 20]} />
              <meshStandardMaterial color={b.color} map={stucco} roughness={0.76} />
            </mesh>
          ))}

          {/* Spiral Staircase Recessed Windows & Stone Sills */}
          {towerWindows.map((w, idx) => (
            <group key={idx} rotation-y={w.ang}>
              <mesh position={[0, w.y, w.r]}>
                <boxGeometry args={[0.56, 1.05, 0.14]} />
                <meshStandardMaterial
                  color="#2a3f4d"
                  emissive="#ffc87d"
                  emissiveIntensity={0.18 + windowEmission * 0.85}
                  roughness={0.28}
                />
              </mesh>
              <mesh position={[0, w.y - 0.56, w.r + 0.06]}>
                <boxGeometry args={[0.72, 0.12, 0.22]} />
                <meshStandardMaterial color="#dcd4c4" roughness={0.88} />
              </mesh>
            </group>
          ))}

          {/* Corbelled Cornice & Iron Observation Gallery with 20 Railing Stanchions */}
          <mesh position={[0, 19.85, 0]} castShadow>
            <cylinderGeometry args={[2.18, 1.74, 0.42, 20]} />
            <meshStandardMaterial color="#dcd4c4" map={stucco} roughness={0.85} />
          </mesh>
          <mesh position={[0, 20.18, 0]} castShadow>
            <cylinderGeometry args={[2.45, 2.18, 0.28, 20]} />
            <meshStandardMaterial color="#272d31" metalness={0.5} roughness={0.5} />
          </mesh>
          <mesh position={[0, 21.12, 0]} rotation-x={Math.PI / 2}>
            <torusGeometry args={[2.36, 0.045, 6, 24]} />
            <meshStandardMaterial color="#272d31" metalness={0.55} roughness={0.45} />
          </mesh>
          {Array.from({ length: 16 }, (_, idx) => {
            const ang = (idx / 16) * Math.PI * 2;
            return (
              <mesh key={idx} position={[Math.cos(ang) * 2.36, 20.72, Math.sin(ang) * 2.36]}>
                <cylinderGeometry args={[0.03, 0.03, 0.88, 6]} />
                <meshStandardMaterial color="#272d31" metalness={0.55} roughness={0.45} />
              </mesh>
            );
          })}

          {/* Glazed Decagonal Lantern Room + Iron Mullions */}
          <mesh position={[0, 21.58, 0]}>
            <cylinderGeometry args={[1.58, 1.58, 2.52, 12]} />
            <meshStandardMaterial
              color="#dff2f7"
              transparent
              opacity={0.42}
              roughness={0.12}
              metalness={0.35}
            />
          </mesh>
          {Array.from({ length: 10 }, (_, idx) => {
            const ang = (idx / 10) * Math.PI * 2;
            return (
              <mesh key={idx} position={[Math.cos(ang) * 1.6, 21.58, Math.sin(ang) * 1.6]}>
                <boxGeometry args={[0.07, 2.54, 0.07]} />
                <meshStandardMaterial color="#23292d" metalness={0.55} roughness={0.45} />
              </mesh>
            );
          })}

          {/* Rotating Crystal Fresnel Lens Assembly + Twin Volumetric Searchlight Cones */}
          <group ref={beaconRef} position={[0, 21.58, 0]}>
            <mesh>
              <cylinderGeometry args={[0.88, 0.88, 1.48, 12]} />
              <meshStandardMaterial
                color="#fff6d6"
                emissive="#ffc25e"
                emissiveIntensity={2.2}
                roughness={0.15}
              />
            </mesh>
            {[-1, 1].map((dir) => (
              <mesh key={dir} position={[dir * 18, -0.9, 0]} rotation-z={dir * (Math.PI / 2 - 0.05)}>
                <coneGeometry args={[4.6, 36, 18, 1, true]} />
                <meshBasicMaterial
                  color="#ffdf9a"
                  transparent
                  opacity={0.13 + windowEmission * 0.18}
                  side={THREE.DoubleSide}
                  depthWrite={false}
                  blending={THREE.AdditiveBlending}
                />
              </mesh>
            ))}
          </group>
          {quality.tier !== "low" && (
            <pointLight position={[0, 21.6, 0]} color="#ffca72" intensity={3.5 + lampEmissive * 6} distance={34} decay={2} />
          )}

          {/* Verdigris Copper Dome, Ventilation Ball & Weathervane */}
          <mesh position={[0, 23.38, 0]} castShadow>
            <coneGeometry args={[1.86, 1.42, 16]} />
            <meshStandardMaterial color="#3b7064" metalness={0.38} roughness={0.54} />
          </mesh>
          <mesh position={[0, 24.22, 0]}>
            <sphereGeometry args={[0.24, 10, 8]} />
            <meshStandardMaterial color="#c99d45" metalness={0.72} roughness={0.3} />
          </mesh>
          <mesh position={[0, 24.85, 0]}>
            <cylinderGeometry args={[0.035, 0.06, 1.25, 8]} />
            <meshStandardMaterial color="#2b3136" metalness={0.6} roughness={0.4} />
          </mesh>
        </group>

        {/* Authentic Gable-Roofed Keeper's Stone Cottage & Historic Ship's Anchor */}
        <group
          position={[
            BEACH_STRUCTURES.keeperHouse.x - CAPE_LIGHTHOUSE.x,
            CAPE_LIGHTHOUSE.terraceY,
            BEACH_STRUCTURES.keeperHouse.z - CAPE_LIGHTHOUSE.z,
          ]}
        >
          <mesh position={[0, 2.1, 0]} castShadow receiveShadow>
            <boxGeometry args={[9.0, 4.2, 7.0]} />
            <meshStandardMaterial color="#eae1d1" map={stucco} roughness={0.85} />
          </mesh>
          {/* True triangular gable roof + brick chimney */}
          <mesh position={[0, 4.2, 0]} geometry={keeperRoofGeo} castShadow>
            <meshStandardMaterial color="#9c4530" roughness={0.84} />
          </mesh>
          <mesh position={[-2.8, 5.25, -1.6]} castShadow>
            <boxGeometry args={[0.88, 2.4, 0.88]} />
            <meshStandardMaterial color="#8f4a3a" roughness={0.9} />
          </mesh>
          {/* Covered front timber porch facing North (+Z) */}
          <mesh position={[0, 2.72, 4.35]} rotation-x={0.18} castShadow>
            <boxGeometry args={[5.8, 0.16, 1.9]} />
            <meshStandardMaterial color="#7d583a" roughness={0.85} />
          </mesh>
          {[-2.4, -0.8, 0.8, 2.4].map((px) => (
            <mesh key={px} position={[px, 1.35, 5.05]} castShadow>
              <boxGeometry args={[0.15, 2.7, 0.15]} />
              <meshStandardMaterial color="#f2ede2" roughness={0.78} />
            </mesh>
          ))}
          <mesh position={[0, 1.25, 3.53]}>
            <planeGeometry args={[1.15, 2.25]} />
            <meshStandardMaterial color="#613f28" roughness={0.8} />
          </mesh>
          {/* Shuttered glowing cottage windows */}
          {[-2.5, 2.5].map((wx) => (
            <group key={wx} position={[wx, 2.25, 3.53]}>
              <mesh>
                <planeGeometry args={[1.28, 1.28]} />
                <meshStandardMaterial
                  color="#354e5d"
                  emissive="#ffc478"
                  emissiveIntensity={0.16 + windowEmission * 0.88}
                  roughness={0.28}
                />
              </mesh>
              {[-0.86, 0.86].map((sx) => (
                <mesh key={sx} position={[sx, 0, 0.02]}>
                  <boxGeometry args={[0.36, 1.32, 0.05]} />
                  <meshStandardMaterial color="#2e594d" roughness={0.82} />
                </mesh>
              ))}
            </group>
          ))}

          {/* Historic Cast-Iron Ship's Anchor Monument in Forecourt */}
          <group position={[6.2, 0, 4.2]}>
            <mesh position={[0, 0.32, 0]} castShadow receiveShadow>
              <boxGeometry args={[1.6, 0.64, 1.6]} />
              <meshStandardMaterial color="#8b8478" map={stucco} roughness={0.9} />
            </mesh>
            <group position={[0, 1.35, 0]} rotation={[0.28, 0.4, 0]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.08, 0.1, 1.85, 8]} />
                <meshStandardMaterial color="#252a2e" metalness={0.65} roughness={0.42} />
              </mesh>
              <mesh position={[0, 0.72, 0]} rotation-z={Math.PI / 2}>
                <cylinderGeometry args={[0.06, 0.06, 1.15, 8]} />
                <meshStandardMaterial color="#252a2e" metalness={0.65} roughness={0.42} />
              </mesh>
              <mesh position={[0, -0.58, 0]} rotation-z={Math.PI}>
                <torusGeometry args={[0.58, 0.09, 8, 14, Math.PI]} />
                <meshStandardMaterial color="#252a2e" metalness={0.65} roughness={0.42} />
              </mesh>
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}

/* --------------- Multi-Wing Malibu Coastal & Countryside Villa Estates */

function VillaBuilding({ villa, windowEmission }: { villa: CountrysideVillaSpec; windowEmission: number }) {
  const stucco = useMemo(() => stoneStuccoTexture(), []);
  const gableGeo = useMemo(
    () => (villa.style !== "coastal" ? createGableRoofGeometry(villa.width + 1.0, villa.depth + 1.0, 2.65) : null),
    [villa.style, villa.width, villa.depth],
  );
  useEffect(() => () => gableGeo?.dispose(), [gableGeo]);

  const isCoastalWest = villa.x < -150;
  const garageSign = (villa.poolOffsetZ ?? -1) < 0 ? 1 : -1;
  const halfZ = villa.width / 2; // yaw is +-PI/2
  const halfX = villa.depth / 2;
  const drivewayLen = isCoastalWest ? Math.abs(villa.x - -235) - 9.5 : 0;

  return (
    <group position={[villa.x, 0, villa.z]}>
      {/* Private Paved Driveway & Stone Gate Pillars connecting Malibu Villas to Ocean Highway (-235) */}
      {isCoastalWest && (
        <group position={[0, 0, garageSign * (halfZ + 2.9)]}>
          <mesh position={[-halfX - drivewayLen / 2 + 1, 0.025, 0]} rotation-x={-Math.PI / 2} receiveShadow>
            <planeGeometry args={[drivewayLen + 2, 5.4]} />
            <meshStandardMaterial color="#7d7a72" roughness={0.9} />
          </mesh>
          {/* Twin stone entrance gate piers near Ocean Highway */}
          {[-3.2, 3.2].map((pz) => (
            <group key={pz} position={[-halfX - drivewayLen + 2.2, 0, pz]}>
              <mesh position={[0, 0.85, 0]} castShadow>
                <boxGeometry args={[0.72, 1.7, 0.72]} />
                <meshStandardMaterial color="#dfd8c8" map={stucco} roughness={0.86} />
              </mesh>
              <mesh position={[0, 1.82, 0]}>
                <sphereGeometry args={[0.16, 8, 6]} />
                <meshStandardMaterial
                  color="#fff1cf"
                  emissive="#ffbc5e"
                  emissiveIntensity={0.45 + windowEmission * 1.4}
                />
              </mesh>
            </group>
          ))}
          {/* Attached 1-Storey Garage / Guest Wing */}
          <mesh position={[-halfX * 0.08, 1.85, 0]} castShadow receiveShadow>
            <boxGeometry args={[villa.depth * 0.74, 3.7, 5.8]} />
            <meshStandardMaterial color={villa.wallColor} map={stucco} roughness={0.85} />
          </mesh>
          <mesh position={[-halfX * 0.08, 3.82, 0]} castShadow>
            <boxGeometry args={[villa.depth * 0.78, 0.28, 6.1]} />
            <meshStandardMaterial color={villa.roofColor} roughness={0.72} />
          </mesh>
          {/* Cedar sectional garage door facing Ocean Highway (-X) */}
          <mesh position={[-halfX * 0.08 - (villa.depth * 0.74) / 2 - 0.03, 1.38, 0]} rotation-y={-Math.PI / 2}>
            <planeGeometry args={[4.2, 2.45]} />
            <meshStandardMaterial color="#8a5f3b" roughness={0.78} />
          </mesh>
        </group>
      )}

      {/* Main 2-Storey Architectural Residence */}
      <group rotation-y={villa.yaw}>
        <mesh position={[0, 0.14, 0]} receiveShadow castShadow>
          <boxGeometry args={[villa.width + 2.6, 0.28, villa.depth + 3.0]} />
          <meshStandardMaterial color="#d2c9b8" map={stucco} roughness={0.88} />
        </mesh>

        <mesh position={[0, 0.28 + villa.height / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[villa.width, villa.height, villa.depth]} />
          <meshStandardMaterial color={villa.wallColor} map={stucco} roughness={0.84} />
        </mesh>

        {/* Horizontal architectural floor-band molding */}
        <mesh position={[0, 0.28 + villa.height * 0.5, 0]}>
          <boxGeometry args={[villa.width + 0.18, 0.22, villa.depth + 0.18]} />
          <meshStandardMaterial color={villa.trimColor} roughness={0.8} />
        </mesh>

        {villa.style === "coastal" ? (
          <>
            {/* Cantilevered Malibu flat roof + warm cedar soffit + upper glass-railed oceanview terrace */}
            <mesh position={[0, 0.28 + villa.height + 0.24, 0.45]} castShadow>
              <boxGeometry args={[villa.width + 1.8, 0.46, villa.depth + 2.1]} />
              <meshStandardMaterial color={villa.roofColor} roughness={0.65} />
            </mesh>
            <mesh position={[0, villa.height * 0.53, villa.depth / 2 + 1.35]} castShadow>
              <boxGeometry args={[villa.width * 0.82, 0.24, 2.6]} />
              <meshStandardMaterial color={villa.trimColor} roughness={0.76} />
            </mesh>
            <mesh position={[0, villa.height * 0.53 + 0.58, villa.depth / 2 + 2.56]}>
              <boxGeometry args={[villa.width * 0.82, 1.0, 0.08]} />
              <meshStandardMaterial color="#8bc7dc" transparent opacity={0.46} metalness={0.42} roughness={0.16} />
            </mesh>
            {/* Cedar pergola louver slat frame over ground patio */}
            <mesh position={[0, 3.15, -villa.depth / 2 - 1.2]} castShadow>
              <boxGeometry args={[villa.width * 0.58, 0.16, 2.2]} />
              <meshStandardMaterial color={villa.trimColor} roughness={0.8} />
            </mesh>
          </>
        ) : (
          <>
            {/* True Pitched Triangular Gable Roof + Stone Chimney + Columned Veranda */}
            {gableGeo && (
              <mesh position={[0, 0.28 + villa.height, 0]} geometry={gableGeo} castShadow>
                <meshStandardMaterial color={villa.roofColor} roughness={0.86} />
              </mesh>
            )}
            <mesh position={[villa.width * 0.28, 0.28 + villa.height + 1.85, -villa.depth * 0.2]} castShadow>
              <boxGeometry args={[0.98, 2.7, 0.98]} />
              <meshStandardMaterial color="#857b70" map={stucco} roughness={0.92} />
            </mesh>
            <mesh position={[0, 2.92, villa.depth / 2 + 1.4]} castShadow>
              <boxGeometry args={[villa.width * 0.74, 0.22, 2.8]} />
              <meshStandardMaterial color={villa.trimColor} roughness={0.84} />
            </mesh>
            {[-villa.width * 0.31, -villa.width * 0.1, villa.width * 0.1, villa.width * 0.31].map((cx) => (
              <mesh key={cx} position={[cx, 1.56, villa.depth / 2 + 2.55]} castShadow>
                <cylinderGeometry args={[0.14, 0.16, 2.68, 8]} />
                <meshStandardMaterial color={villa.style === "chalet" ? villa.trimColor : "#f0e8da"} roughness={0.82} />
              </mesh>
            ))}
          </>
        )}

        {/* Recessed Mullioned Windows & Sliding Glass Patio Doors */}
        {[0.28, 0.72].flatMap((ly) =>
          [-0.31, 0, 0.31].flatMap((fx) =>
            [-1, 1].map((side) => {
              const winW = villa.width * 0.21;
              const winH = ly < 0.5 ? 1.85 : 1.42;
              const zPos = side * (villa.depth / 2 + 0.03);
              return (
                <group key={`${ly}-${fx}-${side}`} position={[fx * villa.width, 0.28 + ly * villa.height, zPos]} rotation-y={side > 0 ? 0 : Math.PI}>
                  <mesh>
                    <planeGeometry args={[winW, winH]} />
                    <meshStandardMaterial
                      color="#2f4a59"
                      emissive="#ffc67e"
                      emissiveIntensity={0.14 + windowEmission * 0.88}
                      roughness={0.24}
                      metalness={0.3}
                    />
                  </mesh>
                  {/* Dark bronze frame & central mullion */}
                  <mesh position={[0, 0, 0.015]}>
                    <boxGeometry args={[0.06, winH + 0.08, 0.04]} />
                    <meshStandardMaterial color="#2b2f33" roughness={0.6} />
                  </mesh>
                  <mesh position={[0, -winH / 2 - 0.05, 0.04]}>
                    <boxGeometry args={[winW + 0.16, 0.09, 0.12]} />
                    <meshStandardMaterial color="#d9d1c2" roughness={0.86} />
                  </mesh>
                </group>
              );
            }),
          ),
        )}
      </group>

      {/* Luxury Infinity Pool Courtyard with Sunbeds, Umbrella & Manicured Hedges */}
      {villa.hasPool && (
        <group position={[villa.poolOffsetX ?? 0, 0.06, villa.poolOffsetZ ?? 0]}>
          {/* Wide Travertine Sun-Deck & Pool Basin */}
          <mesh position={[0, 0.08, 0]} receiveShadow castShadow>
            <boxGeometry args={[7.6, 0.22, 10.8]} />
            <meshStandardMaterial color="#e8e0d0" map={stucco} roughness={0.82} />
          </mesh>
          <mesh position={[-0.35, 0.21, 0]} rotation-x={-Math.PI / 2}>
            <planeGeometry args={[5.2, 8.6]} />
            <meshStandardMaterial
              color="#1fbcd4"
              emissive="#108196"
              emissiveIntensity={0.42 + windowEmission * 0.55}
              roughness={0.12}
              metalness={0.25}
            />
          </mesh>
          {/* Poolside Sun Loungers & Resort Parasol on Inland Apron */}
          {[-2.2, 2.2].map((lz) => (
            <mesh key={lz} position={[2.85, 0.3, lz]} castShadow>
              <boxGeometry args={[1.65, 0.14, 0.72]} />
              <meshStandardMaterial color="#f5f1e8" roughness={0.78} />
            </mesh>
          ))}
          <mesh position={[2.85, 1.35, 0]}>
            <cylinderGeometry args={[0.04, 0.045, 2.2, 6]} />
            <meshStandardMaterial color="#dcd5c6" roughness={0.7} />
          </mesh>
          <mesh position={[2.85, 2.42, 0]} castShadow>
            <coneGeometry args={[1.48, 0.45, 8]} />
            <meshStandardMaterial color="#f0e8d5" roughness={0.78} />
          </mesh>
          {/* Low manicured privacy hedge along outer edge */}
          <mesh position={[0, 0.52, (villa.poolOffsetZ ?? 0) > 0 ? 5.65 : -5.65]} castShadow>
            <boxGeometry args={[7.8, 0.85, 0.65]} />
            <meshStandardMaterial color="#3f6e3a" roughness={0.94} />
          </mesh>
        </group>
      )}
    </group>
  );
}

/* -------- LOCATIONS #3 & #4: Sunny Hills Ranch & Emerald Lake Reserve */

function CountryRanchAndVineyard({ windowEmission }: { windowEmission: number }) {
  const bladesRef = useRef<THREE.Group>(null);
  const grassTex = useMemo(() => createMeadowGrassTexture(), []);

  useEffect(() => () => grassTex.dispose(), [grassTex]);

  useFrame((_, dt) => {
    if (bladesRef.current) {
      bladesRef.current.rotation.z += Math.min(dt, 0.05) * 0.9;
    }
  });

  const vines = useMemo(() => {
    const out: Array<{ x: number; z: number }> = [];
    for (let z = -202; z <= -178; z += 4.8) {
      for (let x = 266; x <= 326; x += 4.2) {
        out.push({ x, z });
      }
    }
    return out;
  }, []);
  const vineCanopies = useRef<THREE.InstancedMesh>(null);
  const vinePosts = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    if (!vineCanopies.current || !vinePosts.current) return;
    vines.forEach((v, i) => {
      dummy.position.set(v.x, 0.75, v.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.12, 1.5, 0.12);
      dummy.updateMatrix();
      vinePosts.current!.setMatrixAt(i, dummy.matrix);

      dummy.position.set(v.x, 1.25, v.z);
      dummy.scale.set(3.8, 0.68, 0.85);
      dummy.updateMatrix();
      vineCanopies.current!.setMatrixAt(i, dummy.matrix);
    });
    vinePosts.current.instanceMatrix.needsUpdate = true;
    vineCanopies.current.instanceMatrix.needsUpdate = true;
    vinePosts.current.computeBoundingSphere();
    vineCanopies.current.computeBoundingSphere();
  }, [vines]);

  return (
    <group>
      <mesh position={[262, 0.017, -262]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[248, 372]} />
        <meshStandardMaterial map={grassTex} roughness={0.96} />
      </mesh>

      {[
        { x: 274, z: -165, w: 58, l: 6.5 },
        { x: 278, z: -126, w: 66, l: 6.0 },
        { x: 218, z: -166, w: 36, l: 5.5 },
        { x: 218, z: -204, w: 36, l: 5.5 },
        { x: 266, z: -214, w: 46, l: 5.5 },
      ].map((lane, idx) => (
        <mesh key={idx} position={[lane.x, 0.026, lane.z]} rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[lane.w, lane.l]} />
          <meshStandardMaterial color="#c4b293" roughness={0.95} />
        </mesh>
      ))}

      <group position={[COUNTRY_BARN.x, 0, COUNTRY_BARN.z]}>
        <mesh position={[0, 3.2, 0]} castShadow receiveShadow>
          <boxGeometry args={[COUNTRY_BARN.depth, 6.4, COUNTRY_BARN.width]} />
          <meshStandardMaterial color="#9b3428" roughness={0.86} />
        </mesh>
        <mesh position={[0, 7.35, 0]} rotation-y={Math.PI / 4} castShadow>
          <coneGeometry args={[9.6, 3.4, 4]} />
          <meshStandardMaterial color="#4e433c" roughness={0.9} />
        </mesh>
        <mesh position={[-COUNTRY_BARN.depth / 2 - 0.04, 2.2, 0]} rotation-y={-Math.PI / 2}>
          <planeGeometry args={[4.4, 4.1]} />
          <meshStandardMaterial color="#efeae0" roughness={0.8} />
        </mesh>
        <mesh position={[-COUNTRY_BARN.depth / 2 - 0.06, 2.2, 0]} rotation-y={-Math.PI / 2}>
          <planeGeometry args={[3.8, 3.6]} />
          <meshStandardMaterial color="#7d271e" roughness={0.85} />
        </mesh>
        <mesh position={[-COUNTRY_BARN.depth / 2 - 0.05, 5.2, 0]} rotation-y={-Math.PI / 2}>
          <planeGeometry args={[1.8, 1.5]} />
          <meshStandardMaterial
            color="#3d4f58"
            emissive="#ffc278"
            emissiveIntensity={windowEmission * 0.65}
          />
        </mesh>
      </group>

      <group position={[COUNTRY_BARN.siloX, 0, COUNTRY_BARN.siloZ]}>
        <mesh position={[0, 5.8, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[COUNTRY_BARN.siloRadius, COUNTRY_BARN.siloRadius, 11.6, 16]} />
          <meshStandardMaterial color="#b9bfc2" metalness={0.48} roughness={0.46} />
        </mesh>
        <mesh position={[0, 11.6, 0]} castShadow>
          <sphereGeometry args={[COUNTRY_BARN.siloRadius, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#c8cfd2" metalness={0.52} roughness={0.4} />
        </mesh>
      </group>

      <group position={[COUNTRY_BARN.windmillX, 0, COUNTRY_BARN.windmillZ]}>
        <mesh position={[0, 6.5, 0]} castShadow>
          <cylinderGeometry args={[0.75, 1.95, 13, 8]} />
          <meshStandardMaterial color="#6e5a47" roughness={0.88} />
        </mesh>
        <group ref={bladesRef} position={[-0.95, 12.6, 0]} rotation-y={-Math.PI / 2}>
          {[0, 1, 2, 3].map((idx) => (
            <group key={idx} rotation-z={(idx * Math.PI) / 2}>
              <mesh position={[0, 2.4, 0]} castShadow>
                <boxGeometry args={[0.62, 4.4, 0.08]} />
                <meshStandardMaterial color="#eae2d0" roughness={0.8} />
              </mesh>
            </group>
          ))}
        </group>
      </group>

      <instancedMesh ref={vinePosts} args={[undefined, undefined, vines.length]} castShadow>
        <boxGeometry />
        <meshStandardMaterial color="#6a4f36" roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={vineCanopies} args={[undefined, undefined, vines.length]} castShadow receiveShadow>
        <boxGeometry />
        <meshStandardMaterial color="#4f7c38" roughness={0.92} />
      </instancedMesh>

      {[-222, -192, -138, -108].map((fz) => (
        <group key={fz} position={[252.5, 0, fz]}>
          {[-8, -4, 0, 4, 8].map((dz) => (
            <mesh key={dz} position={[0, 0.55, dz]} castShadow>
              <boxGeometry args={[0.16, 1.1, 0.16]} />
              <meshStandardMaterial color="#6e5138" roughness={0.9} />
            </mesh>
          ))}
          {[0.42, 0.84].map((ry) => (
            <mesh key={ry} position={[0, ry, 0]} castShadow>
              <boxGeometry args={[0.09, 0.1, 16.2]} />
              <meshStandardMaterial color="#7d5d41" roughness={0.88} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

function EmeraldLakeAndReserve({ lampEmissive }: { lampEmissive: number }) {
  const quality = useQuality();
  const boat1Ref = useRef<THREE.Group>(null);
  const boat2Ref = useRef<THREE.Group>(null);
  const flameRef = useRef<THREE.Mesh>(null);
  const plankTex = useMemo(() => {
    const t = createProceduralPlankTexture();
    t.repeat.set(9, 2);
    t.needsUpdate = true;
    return t;
  }, []);

  useEffect(() => () => plankTex.dispose(), [plankTex]);

  const pines = useMemo(() => {
    const r = rng(9973);
    const list: Array<{ x: number; z: number; scale: number; shade: number }> = [];
    for (let i = 0; i < 210; i++) {
      const x = 160 + r() * 212;
      const z = -434 + r() * 195;
      if (Math.abs(x - 240) < 15.5) continue;
      if (x < 252 && Math.abs(z - -390) < 14) continue;
      if (x >= 232 && x <= 266 && z >= -365 && z <= -315) continue;
      const ldx = (x - EMERALD_LAKE.x) / (EMERALD_LAKE.radiusX + 4.5);
      const ldz = (z - EMERALD_LAKE.z) / (EMERALD_LAKE.radiusZ + 4.5);
      if (ldx * ldx + ldz * ldz < 1) continue;
      if (Math.hypot(x - 204, z - -336) < 13) continue;
      if (Math.hypot(x - RESERVE_STRUCTURES.watchtower.x, z - RESERVE_STRUCTURES.watchtower.z) < 7) continue;
      if (Math.hypot(x - RESERVE_STRUCTURES.boathouse.x, z - RESERVE_STRUCTURES.boathouse.z) < 7) continue;
      if (Math.hypot(x - RESERVE_STRUCTURES.campsite.x, z - RESERVE_STRUCTURES.campsite.z) < 9.5) continue;
      list.push({ x, z, scale: 0.85 + r() * 0.75, shade: r() });
    }
    return list;
  }, []);

  const trunks = useRef<THREE.InstancedMesh>(null);
  const tierLow = useRef<THREE.InstancedMesh>(null);
  const tierMid = useRef<THREE.InstancedMesh>(null);
  const tierTop = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    if (!trunks.current || !tierLow.current || !tierMid.current || !tierTop.current) return;
    pines.forEach((p, i) => {
      const s = p.scale;
      dummy.rotation.set(0, p.shade * Math.PI * 2, 0);
      dummy.position.set(p.x, 1.3 * s, p.z);
      dummy.scale.set(0.26 * s, 2.6 * s, 0.26 * s);
      dummy.updateMatrix();
      trunks.current!.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, 3.1 * s, p.z);
      dummy.scale.set(2.25 * s, 3.0 * s, 2.25 * s);
      dummy.updateMatrix();
      tierLow.current!.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, 5.0 * s, p.z);
      dummy.scale.set(1.72 * s, 2.7 * s, 1.72 * s);
      dummy.updateMatrix();
      tierMid.current!.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, 6.7 * s, p.z);
      dummy.scale.set(1.18 * s, 2.3 * s, 1.18 * s);
      dummy.updateMatrix();
      tierTop.current!.setMatrixAt(i, dummy.matrix);

      tint.set(p.shade > 0.66 ? "#2d5a3c" : p.shade > 0.33 ? "#244c34" : "#346341");
      tierLow.current!.setColorAt(i, tint);
      tierMid.current!.setColorAt(i, tint);
      tierTop.current!.setColorAt(i, tint);
    });
    for (const m of [trunks.current, tierLow.current, tierMid.current, tierTop.current]) {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }, [pines]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (boat1Ref.current) {
      boat1Ref.current.position.y = 0.04 + Math.sin(t * 1.6) * 0.04;
      boat1Ref.current.rotation.z = Math.sin(t * 1.2) * 0.04;
    }
    if (boat2Ref.current) {
      boat2Ref.current.position.y = 0.04 + Math.cos(t * 1.45 + 1.1) * 0.04;
      boat2Ref.current.rotation.z = Math.cos(t * 1.1 + 0.8) * 0.04;
    }
    if (flameRef.current) {
      const f = 0.92 + Math.sin(t * 11.3) * 0.1 + Math.cos(t * 17.1) * 0.06;
      flameRef.current.scale.set(f, 0.88 + Math.sin(t * 14.2) * 0.16, f);
    }
  });

  const dockLen = EMERALD_LAKE.dockMaxX - EMERALD_LAKE.dockMinX;
  const dockCenterX = (EMERALD_LAKE.dockMinX + EMERALD_LAKE.dockMaxX) / 2;

  return (
    <group>
      <mesh
        position={[EMERALD_LAKE.x, 0.022, EMERALD_LAKE.z]}
        rotation-x={-Math.PI / 2}
        scale={[EMERALD_LAKE.radiusX + 4.5, EMERALD_LAKE.radiusZ + 4.5, 1]}
        receiveShadow
      >
        <circleGeometry args={[1, 44]} />
        <meshStandardMaterial color="#b7ab8e" roughness={0.94} />
      </mesh>

      <mesh
        position={[EMERALD_LAKE.x, 0.032, EMERALD_LAKE.z]}
        rotation-x={-Math.PI / 2}
        scale={[EMERALD_LAKE.radiusX, EMERALD_LAKE.radiusZ, 1]}
      >
        <circleGeometry args={[1, 48]} />
        <meshStandardMaterial
          color="#1b7f86"
          emissive="#0d444a"
          emissiveIntensity={0.28}
          roughness={0.14}
          metalness={0.38}
        />
      </mesh>

      {[
        [292, -304, 2.2],
        [338, -302, 2.8],
        [347, -338, 3.1],
        [336, -378, 2.5],
        [296, -376, 2.0],
      ].map(([bx, bz, s], idx) => (
        <mesh key={idx} position={[bx, 0.45, bz]} rotation={[0.3 * idx, 0.9 * idx, 0]} castShadow receiveShadow>
          <dodecahedronGeometry args={[s, 0]} />
          <meshStandardMaterial color="#76756e" roughness={0.94} />
        </mesh>
      ))}

      <group>
        <mesh position={[dockCenterX, EMERALD_LAKE.dockY - 0.08, EMERALD_LAKE.z]} castShadow receiveShadow>
          <boxGeometry args={[dockLen, 0.16, EMERALD_LAKE.dockHalfWidth * 2]} />
          <meshStandardMaterial map={plankTex} roughness={0.86} />
        </mesh>
        {[274, 282, 290, 298, 303].flatMap((px) =>
          [-2.05, 2.05].map((dz) => (
            <mesh key={`${px}-${dz}`} position={[px, 0.35, EMERALD_LAKE.z + dz]} castShadow>
              <cylinderGeometry args={[0.13, 0.15, 1.4, 8]} />
              <meshStandardMaterial color="#58422d" roughness={0.92} />
            </mesh>
          )),
        )}
        <mesh position={[EMERALD_LAKE.dockMaxX - 0.6, EMERALD_LAKE.dockY + 1.45, EMERALD_LAKE.z + 1.9]}>
          <cylinderGeometry args={[0.06, 0.07, 2.6, 6]} />
          <meshStandardMaterial color="#4a3726" roughness={0.88} />
        </mesh>
        <mesh position={[EMERALD_LAKE.dockMaxX - 0.6, EMERALD_LAKE.dockY + 2.82, EMERALD_LAKE.z + 1.9]}>
          <sphereGeometry args={[0.18, 10, 8]} />
          <meshStandardMaterial
            color="#ffe9ba"
            emissive="#ffb347"
            emissiveIntensity={0.55 + lampEmissive * 1.7}
          />
        </mesh>
      </group>

      <group ref={boat1Ref} position={[299, 0.04, EMERALD_LAKE.z - 4.2]} rotation-y={0.25}>
        <mesh castShadow>
          <boxGeometry args={[3.4, 0.48, 1.35]} />
          <meshStandardMaterial color="#8d5534" roughness={0.82} />
        </mesh>
        <mesh position={[0, 0.2, 0]}>
          <boxGeometry args={[2.9, 0.25, 1.05]} />
          <meshStandardMaterial color="#52331f" roughness={0.88} />
        </mesh>
      </group>
      <group ref={boat2Ref} position={[302, 0.04, EMERALD_LAKE.z + 4.4]} rotation-y={-0.38}>
        <mesh castShadow>
          <boxGeometry args={[3.4, 0.48, 1.35]} />
          <meshStandardMaterial color="#3c6f7d" roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.2, 0]}>
          <boxGeometry args={[2.9, 0.25, 1.05]} />
          <meshStandardMaterial color="#4e3826" roughness={0.88} />
        </mesh>
      </group>

      <group position={[RESERVE_STRUCTURES.boathouse.x, 0, RESERVE_STRUCTURES.boathouse.z]}>
        <mesh position={[0, 1.9, 0]} castShadow receiveShadow>
          <boxGeometry args={[7.4, 3.8, 5.8]} />
          <meshStandardMaterial color="#7a583b" roughness={0.88} />
        </mesh>
        <mesh position={[0, 4.65, 0]} rotation-y={Math.PI / 4} castShadow>
          <coneGeometry args={[5.4, 2.0, 4]} />
          <meshStandardMaterial color="#3a4e3d" roughness={0.88} />
        </mesh>
      </group>

      <group position={[RESERVE_STRUCTURES.watchtower.x, 0, RESERVE_STRUCTURES.watchtower.z]}>
        {[
          [-2.1, -2.1],
          [2.1, -2.1],
          [-2.1, 2.1],
          [2.1, 2.1],
        ].map(([lx, lz], idx) => (
          <mesh key={idx} position={[lx, 4.5, lz]} castShadow>
            <cylinderGeometry args={[0.18, 0.24, 9.0, 8]} />
            <meshStandardMaterial color="#624730" roughness={0.9} />
          </mesh>
        ))}
        <mesh position={[0, 9.1, 0]} castShadow>
          <boxGeometry args={[5.6, 0.28, 5.6]} />
          <meshStandardMaterial color="#876342" roughness={0.86} />
        </mesh>
        <mesh position={[0, 10.65, 0]} castShadow>
          <boxGeometry args={[3.8, 2.8, 3.8]} />
          <meshStandardMaterial color="#7d5b3c" roughness={0.86} />
        </mesh>
        <mesh position={[0, 11.0, 0]}>
          <boxGeometry args={[3.9, 0.95, 3.9]} />
          <meshStandardMaterial
            color="#3c5864"
            emissive="#ffc275"
            emissiveIntensity={0.25 + lampEmissive * 0.9}
            roughness={0.28}
          />
        </mesh>
        <mesh position={[0, 12.9, 0]} rotation-y={Math.PI / 4} castShadow>
          <coneGeometry args={[3.5, 1.85, 4]} />
          <meshStandardMaterial color="#334c39" roughness={0.86} />
        </mesh>
      </group>

      <group position={[RESERVE_STRUCTURES.campsite.x, 0, RESERVE_STRUCTURES.campsite.z]}>
        {[
          [-4.2, -2.8, 0.45, "#d88a3b"],
          [4.0, -2.4, -0.52, "#4c8768"],
        ].map(([tx, tz, ry, col], idx) => (
          <mesh key={idx} position={[Number(tx), 1.05, Number(tz)]} rotation-y={Number(ry)} castShadow receiveShadow>
            <coneGeometry args={[1.95, 2.1, 4]} />
            <meshStandardMaterial color={String(col)} roughness={0.86} />
          </mesh>
        ))}
        {[0, 2.1, 4.2].map((ang, idx) => (
          <mesh
            key={idx}
            position={[Math.cos(ang) * 2.55, 0.24, Math.sin(ang) * 2.55]}
            rotation={[0, -ang, Math.PI / 2]}
            castShadow
          >
            <cylinderGeometry args={[0.22, 0.22, 1.9, 8]} />
            <meshStandardMaterial color="#5e432c" roughness={0.92} />
          </mesh>
        ))}
        <mesh position={[0, 0.12, 0]} receiveShadow>
          <torusGeometry args={[0.78, 0.18, 8, 14]} />
          <meshStandardMaterial color="#6e6b64" roughness={0.95} />
        </mesh>
        <mesh ref={flameRef} position={[0, 0.62, 0]}>
          <coneGeometry args={[0.48, 1.15, 7]} />
          <meshBasicMaterial color="#ff8f29" />
        </mesh>
        <mesh position={[0, 0.45, 0]}>
          <coneGeometry args={[0.28, 0.72, 6]} />
          <meshBasicMaterial color="#fff0a6" />
        </mesh>
        {quality.tier !== "low" && (
          <pointLight position={[0, 1.35, 0]} color="#ff9938" intensity={3.2 + lampEmissive * 5.5} distance={18} decay={2} />
        )}
      </group>

      <instancedMesh ref={trunks} args={[undefined, undefined, pines.length]} castShadow>
        <cylinderGeometry args={[0.65, 1, 1, 6]} />
        <meshStandardMaterial color="#543e2b" roughness={0.96} />
      </instancedMesh>
      <instancedMesh ref={tierLow} args={[undefined, undefined, pines.length]} castShadow receiveShadow>
        <coneGeometry args={[1, 1, 7]} />
        <meshStandardMaterial roughness={0.92} />
      </instancedMesh>
      <instancedMesh ref={tierMid} args={[undefined, undefined, pines.length]} castShadow>
        <coneGeometry args={[1, 1, 7]} />
        <meshStandardMaterial roughness={0.92} />
      </instancedMesh>
      <instancedMesh ref={tierTop} args={[undefined, undefined, pines.length]} castShadow>
        <coneGeometry args={[1, 1, 7]} />
        <meshStandardMaterial roughness={0.92} />
      </instancedMesh>
    </group>
  );
}

export function Countryside({ scope }: { scope: WorldScope }) {
  const timeOfDay = useSettings((s) => s.preferences.timeOfDay);
  const weather = useSettings((s) => s.preferences.weather);
  const windowEmission = surfaceLighting(timeOfDay, weather).windowEmission;
  const lampEmissive = timeOfDay === "night" ? 1 : timeOfDay === "sunset" ? 0.55 : 0.08;

  if (scope !== "full") return null;

  return (
    <group>
      <OceanWater />
      <OffshoreSailboats />
      <CoastalSeagulls />
      <CoastalPalmsAndFlora />
      <CountrysideRoads />
      <GoldenBeachAndPier lampEmissive={lampEmissive} />
      <CapeSunsetLighthouse windowEmission={windowEmission} lampEmissive={lampEmissive} />
      <CountryRanchAndVineyard windowEmission={windowEmission} />
      <EmeraldLakeAndReserve lampEmissive={lampEmissive} />
      {COUNTRYSIDE_VILLAS.map((villa) => (
        <VillaBuilding key={villa.id} villa={villa} windowEmission={windowEmission} />
      ))}
    </group>
  );
}
