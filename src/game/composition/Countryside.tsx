import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import {
  BEACH_STRUCTURES,
  CAPE_LIGHTHOUSE,
  COUNTRY_BARN,
  COUNTRYSIDE_PARKING_BAYS,
  COUNTRYSIDE_ROADS,
  COUNTRYSIDE_VILLAS,
  EMERALD_LAKE,
  OCEAN_PIER,
  RESERVE_STRUCTURES,
  type CountrysideVillaSpec,
} from "./countryside";
import { asphaltTexture, billboardTexture, rng, stoneStuccoTexture } from "../textures";
import { useSettings } from "../settings/store";
import { surfaceLighting } from "../graphics/surfaceLighting";
import { useQuality } from "../performance/QualityContext";
import type { WorldScope } from "../world";

const dummy = new THREE.Object3D();
const tint = new THREE.Color();

function createProceduralSandTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const r = rng(8841);
  for (let i = 0; i < size * size; i++) {
    const grain = (r() - 0.5) * 20;
    const ripple = Math.sin((i % size) * 0.28) * 5;
    data[i * 4] = Math.min(255, Math.max(0, Math.round(224 + grain + ripple)));
    data[i * 4 + 1] = Math.min(255, Math.max(0, Math.round(199 + grain * 0.9 + ripple)));
    data[i * 4 + 2] = Math.min(255, Math.max(0, Math.round(150 + grain * 0.75)));
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(22, 48);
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
      const grain = Math.sin(x * 0.35 + plankIdx * 1.7) * 6 + (r() - 0.5) * 8;
      const baseR = seam ? 78 : 148 + plankTone + grain;
      const baseG = seam ? 58 : 114 + plankTone * 0.8 + grain * 0.8;
      const baseB = seam ? 42 : 82 + plankTone * 0.6 + grain * 0.6;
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

const OCEAN_VERTEX = `
  uniform float uTime;
  varying vec3 vWorldPos;
  varying float vWave;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float w1 = sin(wp.x * 0.11 + uTime * 1.45) * cos(wp.z * 0.05 + uTime * 0.7);
    float w2 = sin(wp.x * 0.24 - wp.z * 0.09 + uTime * 2.1) * 0.45;
    float shoreFade = clamp((-320.0 - wp.x) / 38.0, 0.08, 1.0);
    float disp = (w1 + w2) * 0.14 * shoreFade;
    wp.y += disp;
    vWorldPos = wp.xyz;
    vWave = w1 + w2;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OCEAN_FRAGMENT = `
  uniform float uTime;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uFoamColor;
  uniform float uSunGlint;
  varying vec3 vWorldPos;
  varying float vWave;
  void main() {
    // Shore sits along x ~ -321; deeper water toward -x
    float distShore = max(0.0, -320.0 - vWorldPos.x);
    float depthT = clamp(distShore / 115.0, 0.0, 1.0);
    vec3 water = mix(uShallowColor, uDeepColor, smoothstep(0.0, 1.0, depthT));

    // Rolling surf lines approaching the beach (+x)
    float surfPhase = fract(distShore * 0.058 + uTime * 0.26 + sin(vWorldPos.z * 0.045) * 0.18);
    float surfBand = smoothstep(0.76, 0.95, surfPhase) * (1.0 - smoothstep(0.95, 1.0, surfPhase));
    float shoreFoam = (1.0 - smoothstep(0.0, 26.0, distShore)) * (0.42 + 0.58 * surfBand);
    float whitecap = smoothstep(0.92, 1.38, vWave) * 0.28 * depthT;

    float shimmer = pow(max(0.0, sin(vWorldPos.x * 0.45 + uTime * 2.6) * cos(vWorldPos.z * 0.33 - uTime * 1.9)), 6.0) * uSunGlint;
    vec3 col = mix(water, uFoamColor, clamp(shoreFoam + whitecap, 0.0, 0.92));
    col += vec3(1.0, 0.88, 0.68) * shimmer * 0.45;

    gl_FragColor = vec4(col, 0.94);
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
      uDeepColor: { value: new THREE.Color("#0d3f66") },
      uShallowColor: { value: new THREE.Color("#219db0") },
      uFoamColor: { value: new THREE.Color("#f3f7f8") },
      uSunGlint: { value: 0.7 },
    }),
    [],
  );

  useEffect(() => {
    if (timeOfDay === "night") {
      uniforms.uDeepColor.value.set("#071c33");
      uniforms.uShallowColor.value.set("#12485c");
      uniforms.uFoamColor.value.set("#9fb8c9");
      uniforms.uSunGlint.value = 0.22;
    } else if (timeOfDay === "sunset") {
      uniforms.uDeepColor.value.set("#12395c");
      uniforms.uShallowColor.value.set("#288ea0");
      uniforms.uFoamColor.value.set("#ffe6cf");
      uniforms.uSunGlint.value = 1.15;
    } else {
      uniforms.uDeepColor.value.set("#0d446e");
      uniforms.uShallowColor.value.set("#22a6b8");
      uniforms.uFoamColor.value.set("#f4f9fa");
      uniforms.uSunGlint.value = 0.75;
    }
  }, [timeOfDay, uniforms]);

  useFrame((_, dt) => {
    if (matRef.current) {
      matRef.current.uniforms.uTime.value += Math.min(dt, 0.05);
    }
  });

  return (
    <mesh position={[-565, -0.22, -395]} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[495, 450, 56, 48]} />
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

/** Countryside asphalt roads, parking bays, guardrails, and gateway directional signs. */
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
            {/* Gravel/earth shoulder */}
            <mesh position={[cx, 0.022, cz]} rotation-x={-Math.PI / 2} rotation-z={horiz ? Math.PI / 2 : 0} receiveShadow>
              <planeGeometry args={[roadW + 4.4, length + 6]} />
              <meshStandardMaterial color="#b4a386" roughness={0.96} />
            </mesh>
            {/* Asphalt surface */}
            <mesh position={[cx, 0.036, cz]} rotation-x={-Math.PI / 2} rotation-z={horiz ? Math.PI / 2 : 0} receiveShadow>
              <planeGeometry args={[roadW, length + 4]} />
              <meshStandardMaterial map={asphalt} roughness={0.88} />
            </mesh>
            {/* Double center yellow line */}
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
            {/* White edge lines */}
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

      {/* Scenic parking bays */}
      {COUNTRYSIDE_PARKING_BAYS.map((bay) => {
        const w = bay.maxX - bay.minX;
        const l = bay.maxZ - bay.minZ;
        const cx = (bay.minX + bay.maxX) / 2;
        const cz = (bay.minZ + bay.maxZ) / 2;
        return (
          <group key={bay.id}>
            <mesh position={[cx, 0.033, cz]} rotation-x={-Math.PI / 2} receiveShadow>
              <planeGeometry args={[w, l]} />
              <meshStandardMaterial color="#6d716e" roughness={0.92} />
            </mesh>
            {[-l * 0.3, 0, l * 0.3].map((dz, idx) => (
              <mesh key={idx} position={[cx, 0.04, cz + dz]} rotation-x={-Math.PI / 2}>
                <planeGeometry args={[w * 0.72, 0.12]} />
                <meshStandardMaterial color="#dfd9c8" roughness={0.85} />
              </mesh>
            ))}
          </group>
        );
      })}

      {/* Highway gateway directional signs */}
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

/** Golden Sand Beach, Walkable Wooden Ocean Pier & Pavilion, Lifeguard Tower, Beach Umbrellas & Tiki Bar. */
function GoldenBeachAndPier({ lampEmissive }: { lampEmissive: number }) {
  const sandTex = useMemo(() => createProceduralSandTexture(), []);
  const plankTex = useMemo(() => {
    const t = createProceduralPlankTexture();
    t.repeat.set(18, 3);
    t.needsUpdate = true;
    return t;
  }, []);
  const boardwalkTex = useMemo(() => {
    const t = createProceduralPlankTexture();
    t.repeat.set(2, 56);
    t.needsUpdate = true;
    return t;
  }, []);

  useEffect(
    () => () => {
      sandTex.dispose();
      plankTex.dispose();
      boardwalkTex.dispose();
    },
    [sandTex, plankTex, boardwalkTex],
  );

  // Sloped golden sand beach mesh matching countrysideGroundHeight
  const beachGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(86, 336, 18, 36);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i); // -43 (ocean side, world -332) to +43 (promenade side, world -246)
      const worldX = -289 + lx;
      const t = Math.max(0, Math.min(1, (-253 - worldX) / 76));
      const smooth = t * t * (3 - 2 * t);
      pos.setY(i, 0.08 - smooth * 0.42);
    }
    geo.computeVertexNormals();
    return geo;
  }, []);

  useEffect(() => () => beachGeo.dispose(), [beachGeo]);

  // Instanced beach umbrellas & loungers
  const umbrellaSpots = useMemo(() => {
    const r = rng(2207);
    const spots: Array<{ x: number; z: number; y: number; color: string; yaw: number }> = [];
    const colors = ["#e0533c", "#2d89b8", "#e8a838", "#2fa084", "#d95f76", "#f0e6d2"];
    for (let z = -485; z <= -248; z += 14) {
      if (Math.abs(z - OCEAN_PIER.z) < 14 || Math.abs(z - BEACH_STRUCTURES.volleyball.z) < 13) continue;
      if (Math.abs(z - BEACH_STRUCTURES.lifeguard.z) < 9 || Math.abs(z - BEACH_STRUCTURES.beachBar.z) < 10) continue;
      const x = -272 - r() * 26;
      const sandT = Math.max(0, Math.min(1, (-253 - x) / 72));
      const y = 0.08 - sandT * sandT * (3 - 2 * sandT) * 0.22;
      spots.push({
        x,
        z: z + (r() - 0.5) * 4,
        y,
        color: colors[Math.floor(r() * colors.length)],
        yaw: (r() - 0.5) * 0.6,
      });
    }
    return spots;
  }, []);

  const umbrellaCanopies = useRef<THREE.InstancedMesh>(null);
  const umbrellaPoles = useRef<THREE.InstancedMesh>(null);
  const loungers = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    if (!umbrellaCanopies.current || !umbrellaPoles.current || !loungers.current) return;
    umbrellaSpots.forEach((s, i) => {
      dummy.position.set(s.x, s.y + 1.15, s.z);
      dummy.rotation.set(0, 0, 0.06);
      dummy.scale.set(1, 2.3, 1);
      dummy.updateMatrix();
      umbrellaPoles.current!.setMatrixAt(i, dummy.matrix);

      dummy.position.set(s.x - 0.06, s.y + 2.28, s.z);
      dummy.rotation.set(0, s.yaw, 0.06);
      dummy.scale.set(1.65, 0.52, 1.65);
      dummy.updateMatrix();
      umbrellaCanopies.current!.setMatrixAt(i, dummy.matrix);
      tint.set(s.color);
      umbrellaCanopies.current!.setColorAt(i, tint);

      dummy.position.set(s.x - 0.85, s.y + 0.22, s.z + 0.9);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.set(1.95, 0.16, 0.78);
      dummy.updateMatrix();
      loungers.current!.setMatrixAt(i, dummy.matrix);
    });
    for (const m of [umbrellaCanopies.current, umbrellaPoles.current, loungers.current]) {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }
    if (umbrellaCanopies.current.instanceColor) umbrellaCanopies.current.instanceColor.needsUpdate = true;
  }, [umbrellaSpots]);

  const deckLength = OCEAN_PIER.rampEndX - OCEAN_PIER.tipX; // 112 m
  const deckCenterX = (OCEAN_PIER.rampEndX + OCEAN_PIER.tipX) / 2;
  const rampLen = Math.hypot(OCEAN_PIER.rampStartX - OCEAN_PIER.rampEndX, OCEAN_PIER.deckY - 0.12);
  const rampPitch = Math.atan2(OCEAN_PIER.deckY - 0.12, OCEAN_PIER.rampStartX - OCEAN_PIER.rampEndX);

  const pilings = useMemo(() => {
    const out: Array<{ x: number; z: number }> = [];
    for (let x = OCEAN_PIER.rampEndX; x >= OCEAN_PIER.tipX + 2; x -= 8) {
      out.push({ x, z: OCEAN_PIER.z - 3.6 }, { x, z: OCEAN_PIER.z + 3.6 });
    }
    return out;
  }, []);

  return (
    <group>
      {/* Coastal green park bluff between Ocean Highway (-235) and Villas (-165) */}
      <mesh position={[-195, 0.016, -392]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[108, 360]} />
        <meshStandardMaterial color="#6e8d58" roughness={0.95} />
      </mesh>

      {/* Sloped Golden Sand Shoreline */}
      <mesh position={[-289, 0, -392]} geometry={beachGeo} receiveShadow>
        <meshStandardMaterial map={sandTex} roughness={0.94} />
      </mesh>

      {/* Raised Coastal Timber Promenade */}
      <mesh position={[-249.2, 0.06, -388]} receiveShadow castShadow>
        <boxGeometry args={[7.2, 0.12, 318]} />
        <meshStandardMaterial map={boardwalkTex} roughness={0.86} />
      </mesh>

      {/* Instanced Beach Umbrellas & Sun Loungers */}
      <instancedMesh ref={umbrellaPoles} args={[undefined, undefined, umbrellaSpots.length]} castShadow>
        <cylinderGeometry args={[0.045, 0.05, 1, 6]} />
        <meshStandardMaterial color="#ddd5c5" roughness={0.7} />
      </instancedMesh>
      <instancedMesh ref={umbrellaCanopies} args={[undefined, undefined, umbrellaSpots.length]} castShadow>
        <coneGeometry args={[1, 1, 8]} />
        <meshStandardMaterial roughness={0.78} />
      </instancedMesh>
      <instancedMesh ref={loungers} args={[undefined, undefined, umbrellaSpots.length]} castShadow receiveShadow>
        <boxGeometry />
        <meshStandardMaterial color="#f2ede2" roughness={0.82} />
      </instancedMesh>

      {/* Walkable Wooden Ocean Pier & Sunset Pavilion */}
      <group>
        {/* Sloped Wooden Approach Ramp */}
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
          <boxGeometry args={[rampLen, 0.22, OCEAN_PIER.halfWidth * 2]} />
          <meshStandardMaterial map={plankTex} roughness={0.86} />
        </mesh>

        {/* Main Horizontal Pier Plank Deck */}
        <mesh position={[deckCenterX, OCEAN_PIER.deckY - 0.12, OCEAN_PIER.z]} castShadow receiveShadow>
          <boxGeometry args={[deckLength, 0.24, OCEAN_PIER.halfWidth * 2]} />
          <meshStandardMaterial map={plankTex} roughness={0.85} />
        </mesh>

        {/* Timber Support Pilings into Ocean Floor */}
        {pilings.map((p, i) => (
          <mesh key={i} position={[p.x, OCEAN_PIER.deckY - 2.1, p.z]} castShadow>
            <cylinderGeometry args={[0.22, 0.25, 4.1, 8]} />
            <meshStandardMaterial color="#4e3b2b" roughness={0.94} />
          </mesh>
        ))}

        {/* Wooden Side Railings & String-Lit Lampposts */}
        {[-OCEAN_PIER.halfWidth + 0.14, OCEAN_PIER.halfWidth - 0.14].map((rz) => (
          <group key={rz}>
            <mesh position={[deckCenterX, OCEAN_PIER.deckY + 0.92, OCEAN_PIER.z + rz]} castShadow>
              <boxGeometry args={[deckLength, 0.1, 0.12]} />
              <meshStandardMaterial color="#7a593c" roughness={0.85} />
            </mesh>
            <mesh position={[deckCenterX, OCEAN_PIER.deckY + 0.48, OCEAN_PIER.z + rz]}>
              <boxGeometry args={[deckLength, 0.07, 0.08]} />
              <meshStandardMaterial color="#7a593c" roughness={0.85} />
            </mesh>
          </group>
        ))}
        {[-270, -294, -318, -342, -364].map((lx) =>
          [-OCEAN_PIER.halfWidth + 0.22, OCEAN_PIER.halfWidth - 0.22].map((rz) => (
            <group key={`${lx}-${rz}`} position={[lx, OCEAN_PIER.deckY, OCEAN_PIER.z + rz]}>
              <mesh position={[0, 1.55, 0]} castShadow>
                <cylinderGeometry args={[0.07, 0.09, 3.1, 8]} />
                <meshStandardMaterial color="#3c352f" metalness={0.35} roughness={0.65} />
              </mesh>
              <mesh position={[0, 3.18, 0]}>
                <sphereGeometry args={[0.2, 10, 8]} />
                <meshStandardMaterial
                  color="#fff0cf"
                  emissive="#ffbd63"
                  emissiveIntensity={0.45 + lampEmissive * 1.6}
                  roughness={0.3}
                />
              </mesh>
            </group>
          )),
        )}

        {/* Octagonal Sunset Pavilion at the Ocean End of the Pier */}
        <group position={[OCEAN_PIER.tipX + 5.5, OCEAN_PIER.deckY, OCEAN_PIER.z]}>
          {Array.from({ length: 8 }, (_, idx) => {
            const ang = (idx / 8) * Math.PI * 2 + Math.PI / 8;
            return (
              <mesh key={idx} position={[Math.cos(ang) * 3.3, 1.65, Math.sin(ang) * 3.3]} castShadow>
                <cylinderGeometry args={[0.13, 0.15, 3.3, 8]} />
                <meshStandardMaterial color="#6e4f35" roughness={0.84} />
              </mesh>
            );
          })}
          <mesh position={[0, 4.15, 0]} rotation-y={Math.PI / 8} castShadow>
            <coneGeometry args={[4.45, 2.05, 8]} />
            <meshStandardMaterial color="#8a4b34" roughness={0.86} />
          </mesh>
          <mesh position={[0, 3.15, 0]}>
            <sphereGeometry args={[0.32, 12, 10]} />
            <meshStandardMaterial
              color="#ffe9ba"
              emissive="#ffb34f"
              emissiveIntensity={0.6 + lampEmissive * 1.9}
              roughness={0.28}
            />
          </mesh>
        </group>
      </group>

      {/* Stilted California Lifeguard Tower */}
      <group position={[BEACH_STRUCTURES.lifeguard.x, 0, BEACH_STRUCTURES.lifeguard.z]}>
        {[
          [-1.5, -1.5],
          [1.5, -1.5],
          [-1.5, 1.5],
          [1.5, 1.5],
        ].map(([px, pz], idx) => (
          <mesh key={idx} position={[px, 1.35, pz]} castShadow>
            <boxGeometry args={[0.24, 2.7, 0.24]} />
            <meshStandardMaterial color="#d8d2c5" roughness={0.82} />
          </mesh>
        ))}
        <mesh position={[0, 2.75, 0]} castShadow receiveShadow>
          <boxGeometry args={[4.4, 0.22, 4.4]} />
          <meshStandardMaterial color="#baa17c" roughness={0.86} />
        </mesh>
        <mesh position={[0, 4.05, 0]} castShadow>
          <boxGeometry args={[3.2, 2.4, 3.2]} />
          <meshStandardMaterial color="#e8eef2" roughness={0.78} />
        </mesh>
        {/* Panoramic lookout window band */}
        <mesh position={[0, 4.35, 0]}>
          <boxGeometry args={[3.28, 0.78, 3.28]} />
          <meshStandardMaterial color="#2f5c74" metalness={0.35} roughness={0.25} />
        </mesh>
        <mesh position={[0, 5.65, 0]} rotation-y={Math.PI / 4} castShadow>
          <coneGeometry args={[2.9, 1.05, 4]} />
          <meshStandardMaterial color="#2f7ca3" roughness={0.76} />
        </mesh>
        {/* Red rescue float */}
        <mesh position={[-1.68, 3.55, 0.6]} castShadow>
          <boxGeometry args={[0.14, 0.95, 0.34]} />
          <meshStandardMaterial color="#d93829" roughness={0.55} />
        </mesh>
      </group>

      {/* Chiringuito Thatch-Roof Beach Bar & Surfboard Rack */}
      <group position={[BEACH_STRUCTURES.beachBar.x, 0.05, BEACH_STRUCTURES.beachBar.z]}>
        <mesh position={[0, 0.12, 0]} receiveShadow>
          <boxGeometry args={[8.2, 0.24, 6.6]} />
          <meshStandardMaterial map={plankTex} roughness={0.86} />
        </mesh>
        <mesh position={[0.9, 1.45, 0]} castShadow>
          <boxGeometry args={[4.6, 2.4, 4.8]} />
          <meshStandardMaterial color="#8b623b" roughness={0.88} />
        </mesh>
        {/* Bar counter facing ocean */}
        <mesh position={[-1.95, 0.72, 0]} castShadow>
          <boxGeometry args={[0.85, 1.15, 4.8]} />
          <meshStandardMaterial color="#a87949" roughness={0.8} />
        </mesh>
        {/* Thatch hipped roof */}
        <mesh position={[0, 3.45, 0]} rotation-y={Math.PI / 4} castShadow>
          <coneGeometry args={[5.8, 2.25, 4]} />
          <meshStandardMaterial color="#b99352" roughness={0.95} />
        </mesh>
        {/* Warm festoon bulbs */}
        {[-2.1, -0.7, 0.7, 2.1].map((bz) => (
          <mesh key={bz} position={[-2.35, 2.38, bz]}>
            <sphereGeometry args={[0.11, 8, 6]} />
            <meshStandardMaterial
              color="#ffe8b3"
              emissive="#ffae42"
              emissiveIntensity={0.7 + lampEmissive * 1.8}
            />
          </mesh>
        ))}
        {/* Surfboards standing in rack */}
        {[
          [-0.8, "#f05e47"],
          [0, "#2db5b0"],
          [0.8, "#f3be3b"],
        ].map(([sz, col], idx) => (
          <mesh key={idx} position={[-2.8, 1.25, Number(sz) + 4.1]} rotation={[0.14, 0, -0.18]} castShadow>
            <capsuleGeometry args={[0.24, 1.75, 4, 10]} />
            <meshStandardMaterial color={String(col)} roughness={0.38} metalness={0.12} />
          </mesh>
        ))}
      </group>

      {/* Beach Volleyball Court */}
      <group position={[BEACH_STRUCTURES.volleyball.x, 0.04, BEACH_STRUCTURES.volleyball.z]}>
        {[-4.5, 4.5].map((pz) => (
          <mesh key={pz} position={[0, 1.25, pz]} castShadow>
            <cylinderGeometry args={[0.06, 0.06, 2.5, 8]} />
            <meshStandardMaterial color="#dfd9ce" roughness={0.6} />
          </mesh>
        ))}
        <mesh position={[0, 1.85, 0]}>
          <boxGeometry args={[0.05, 0.92, 8.9]} />
          <meshStandardMaterial color="#f2efe6" wireframe />
        </mesh>
        <mesh position={[0, 2.32, 0]}>
          <boxGeometry args={[0.07, 0.08, 9.0]} />
          <meshStandardMaterial color="#e04e39" roughness={0.7} />
        </mesh>
      </group>
    </group>
  );
}

/** Cape Sunset Striped Lighthouse with Rotating Beacon, Rocky Promontory & Keeper's Cottage. */
function CapeSunsetLighthouse({ windowEmission }: { windowEmission: number }) {
  const beaconRef = useRef<THREE.Group>(null);
  const stucco = useMemo(() => stoneStuccoTexture(), []);

  useFrame((_, dt) => {
    if (beaconRef.current) {
      beaconRef.current.rotation.y += Math.min(dt, 0.05) * 0.85;
    }
  });

  const bands = [
    { y: 2.2, h: 4.4, r0: 3.05, r1: 2.75, color: "#f2eee6" },
    { y: 6.4, h: 4.0, r0: 2.75, r1: 2.46, color: "#c23b2b" },
    { y: 10.4, h: 4.0, r0: 2.46, r1: 2.18, color: "#f2eee6" },
    { y: 14.4, h: 4.0, r0: 2.18, r1: 1.92, color: "#c23b2b" },
    { y: 18.2, h: 3.6, r0: 1.92, r1: 1.72, color: "#f2eee6" },
  ];

  return (
    <group position={[CAPE_LIGHTHOUSE.x, 0, CAPE_LIGHTHOUSE.z]}>
      {/* Rocky coastal headland terrace */}
      <mesh position={[0, CAPE_LIGHTHOUSE.terraceY / 2 - 0.15, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[CAPE_LIGHTHOUSE.terraceRadius - 2, CAPE_LIGHTHOUSE.terraceRadius + 5, CAPE_LIGHTHOUSE.terraceY + 0.3, 14]} />
        <meshStandardMaterial color="#7d766b" map={stucco} roughness={0.95} />
      </mesh>
      {/* Coastal granite boulders */}
      {[
        [-18, -10, 4.8],
        [-21, 5, 5.4],
        [-15, 16, 4.2],
        [4, -19, 3.8],
        [-9, -20, 4.5],
      ].map(([bx, bz, s], idx) => (
        <mesh key={idx} position={[bx, 0.6, bz]} rotation={[0.2 * idx, 0.7 * idx, 0]} castShadow receiveShadow>
          <dodecahedronGeometry args={[s, 0]} />
          <meshStandardMaterial color="#68635a" roughness={0.96} />
        </mesh>
      ))}

      {/* Lighthouse Tower on the Stone Terrace */}
      <group position={[0, CAPE_LIGHTHOUSE.terraceY, 0]}>
        <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[3.5, 3.9, 0.9, 16]} />
          <meshStandardMaterial color="#8b8478" map={stucco} roughness={0.9} />
        </mesh>
        {bands.map((b, idx) => (
          <mesh key={idx} position={[0, b.y, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[b.r1, b.r0, b.h, 18]} />
            <meshStandardMaterial color={b.color} map={stucco} roughness={0.78} />
          </mesh>
        ))}
        {/* Iron observation gallery */}
        <mesh position={[0, 20.15, 0]} castShadow>
          <cylinderGeometry args={[2.35, 2.1, 0.36, 18]} />
          <meshStandardMaterial color="#2b3136" metalness={0.45} roughness={0.55} />
        </mesh>
        {/* Glazed Fresnel Lantern Room */}
        <mesh position={[0, 21.55, 0]}>
          <cylinderGeometry args={[1.52, 1.52, 2.45, 14]} />
          <meshStandardMaterial
            color="#fff3cf"
            emissive="#ffbe5c"
            emissiveIntensity={1.35}
            roughness={0.2}
            metalness={0.15}
          />
        </mesh>
        {/* Copper dome & lightning spire */}
        <mesh position={[0, 23.25, 0]} castShadow>
          <coneGeometry args={[1.82, 1.35, 16]} />
          <meshStandardMaterial color="#3c6e63" metalness={0.35} roughness={0.58} />
        </mesh>
        <mesh position={[0, 24.45, 0]}>
          <cylinderGeometry args={[0.04, 0.08, 1.25, 8]} />
          <meshStandardMaterial color="#2b3136" metalness={0.6} roughness={0.4} />
        </mesh>

        {/* Rotating Volumetric Beacon Cones */}
        <group ref={beaconRef} position={[0, 21.55, 0]}>
          {[-1, 1].map((dir) => (
            <mesh key={dir} position={[dir * 16, -0.8, 0]} rotation-z={dir * (Math.PI / 2 - 0.05)}>
              <coneGeometry args={[4.2, 32, 16, 1, true]} />
              <meshBasicMaterial
                color="#ffdf9a"
                transparent
                opacity={0.14 + windowEmission * 0.16}
                side={THREE.DoubleSide}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
          ))}
        </group>
      </group>

      {/* Stone Keeper's Cottage */}
      <group
        position={[
          BEACH_STRUCTURES.keeperHouse.x - CAPE_LIGHTHOUSE.x,
          CAPE_LIGHTHOUSE.terraceY,
          BEACH_STRUCTURES.keeperHouse.z - CAPE_LIGHTHOUSE.z,
        ]}
      >
        <mesh position={[0, 2.1, 0]} castShadow receiveShadow>
          <boxGeometry args={[9.0, 4.2, 7.0]} />
          <meshStandardMaterial color="#e8dfd0" map={stucco} roughness={0.86} />
        </mesh>
        <mesh position={[0, 5.15, 0]} rotation-y={Math.PI / 4} castShadow>
          <coneGeometry args={[6.4, 2.2, 4]} />
          <meshStandardMaterial color="#9e4731" roughness={0.85} />
        </mesh>
        {[-2.2, 2.2].map((wx) => (
          <mesh key={wx} position={[wx, 2.2, 3.53]}>
            <planeGeometry args={[1.35, 1.25]} />
            <meshStandardMaterial
              color="#3a5260"
              emissive="#ffc478"
              emissiveIntensity={windowEmission * 0.85}
              roughness={0.3}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function VillaBuilding({ villa, windowEmission }: { villa: CountrysideVillaSpec; windowEmission: number }) {
  const stucco = useMemo(() => stoneStuccoTexture(), []);
  return (
    <group position={[villa.x, 0, villa.z]}>
      <group rotation-y={villa.yaw}>
        {/* Raised stone terrace plinth */}
        <mesh position={[0, 0.12, 0]} receiveShadow castShadow>
          <boxGeometry args={[villa.width + 2.4, 0.24, villa.depth + 2.8]} />
          <meshStandardMaterial color="#cfc6b6" map={stucco} roughness={0.9} />
        </mesh>

        {/* Main ground + upper floor mass */}
        <mesh position={[0, 0.24 + villa.height / 2, 0]} castShadow receiveShadow>
          <boxGeometry args={[villa.width, villa.height, villa.depth]} />
          <meshStandardMaterial color={villa.wallColor} map={stucco} roughness={0.85} />
        </mesh>

        {/* Architectural Roof by Villa Style */}
        {villa.style === "coastal" ? (
          <>
            {/* Cantilevered modern flat roof overhang + upper glass sun-deck */}
            <mesh position={[0, 0.24 + villa.height + 0.22, 0.35]} castShadow>
              <boxGeometry args={[villa.width + 1.4, 0.44, villa.depth + 1.6]} />
              <meshStandardMaterial color={villa.roofColor} roughness={0.68} />
            </mesh>
            <mesh position={[0, villa.height * 0.54, villa.depth / 2 + 1.1]} castShadow>
              <boxGeometry args={[villa.width * 0.76, 0.22, 2.2]} />
              <meshStandardMaterial color={villa.trimColor} roughness={0.78} />
            </mesh>
            <mesh position={[0, villa.height * 0.54 + 0.55, villa.depth / 2 + 2.12]}>
              <boxGeometry args={[villa.width * 0.76, 0.95, 0.08]} />
              <meshStandardMaterial color="#88c3d8" transparent opacity={0.48} metalness={0.4} roughness={0.18} />
            </mesh>
          </>
        ) : (
          <>
            {/* Pitched terracotta or timber chalet roof + stone chimney */}
            <mesh position={[0, 0.24 + villa.height + 1.35, 0]} rotation-y={Math.PI / 4} castShadow>
              <coneGeometry args={[Math.max(villa.width, villa.depth) * 0.78, 2.85, 4]} />
              <meshStandardMaterial color={villa.roofColor} roughness={0.88} />
            </mesh>
            <mesh position={[villa.width * 0.28, 0.24 + villa.height + 1.85, -villa.depth * 0.18]} castShadow>
              <boxGeometry args={[0.95, 2.6, 0.95]} />
              <meshStandardMaterial color="#857b70" map={stucco} roughness={0.92} />
            </mesh>
            {/* Covered front veranda porch */}
            <mesh position={[0, 2.85, villa.depth / 2 + 1.35]} castShadow>
              <boxGeometry args={[villa.width * 0.72, 0.22, 2.7]} />
              <meshStandardMaterial color={villa.trimColor} roughness={0.84} />
            </mesh>
            {[-villa.width * 0.3, -villa.width * 0.1, villa.width * 0.1, villa.width * 0.3].map((cx) => (
              <mesh key={cx} position={[cx, 1.52, villa.depth / 2 + 2.45]} castShadow>
                <cylinderGeometry args={[0.14, 0.16, 2.6, 8]} />
                <meshStandardMaterial color={villa.style === "chalet" ? villa.trimColor : "#eee6d8"} roughness={0.82} />
              </mesh>
            ))}
          </>
        )}

        {/* Two-storey warm windows on front & back facades */}
        {[0.34, 0.72].flatMap((ly) =>
          [-0.3, 0, 0.3].flatMap((fx) =>
            [-1, 1].map((side) => (
              <mesh
                key={`${ly}-${fx}-${side}`}
                position={[fx * villa.width, 0.24 + ly * villa.height, side * (villa.depth / 2 + 0.03)]}
                rotation-y={side > 0 ? 0 : Math.PI}
              >
                <planeGeometry args={[villa.width * 0.19, 1.32]} />
                <meshStandardMaterial
                  color="#354f5e"
                  emissive="#ffc57d"
                  emissiveIntensity={0.12 + windowEmission * 0.85}
                  roughness={0.28}
                  metalness={0.25}
                />
              </mesh>
            )),
          ),
        )}
      </group>

      {/* Optional Turquoise Swimming Pool in World Offset */}
      {villa.hasPool && (
        <group position={[villa.poolOffsetX ?? 0, 0.06, villa.poolOffsetZ ?? 0]}>
          <mesh position={[0, 0.08, 0]} receiveShadow castShadow>
            <boxGeometry args={[7.2, 0.2, 10.4]} />
            <meshStandardMaterial color="#e8e1d3" roughness={0.82} />
          </mesh>
          <mesh position={[0, 0.2, 0]} rotation-x={-Math.PI / 2}>
            <planeGeometry args={[5.8, 9.0]} />
            <meshStandardMaterial
              color="#22b8cf"
              emissive="#107c91"
              emissiveIntensity={0.35 + windowEmission * 0.45}
              roughness={0.16}
              metalness={0.2}
            />
          </mesh>
        </group>
      )}
    </group>
  );
}

/** Sunny Hills Country Estates: Green Meadows, Barn, Silo, Rotating Windmill, Vineyard & Ranch Fences. */
function CountryRanchAndVineyard({ windowEmission }: { windowEmission: number }) {
  const bladesRef = useRef<THREE.Group>(null);
  const grassTex = useMemo(() => createMeadowGrassTexture(), []);

  useEffect(() => () => grassTex.dispose(), [grassTex]);

  useFrame((_, dt) => {
    if (bladesRef.current) {
      bladesRef.current.rotation.z += Math.min(dt, 0.05) * 0.9;
    }
  });

  // Vineyard trellis rows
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
      {/* Lush green valley meadow carpet */}
      <mesh position={[262, 0.017, -262]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[248, 372]} />
        <meshStandardMaterial map={grassTex} roughness={0.96} />
      </mesh>

      {/* Gravel estate lanes connecting Valley Highway (240) to the Villas & Barn */}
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

      {/* Classic Red Country Barn & Grain Silo */}
      <group position={[COUNTRY_BARN.x, 0, COUNTRY_BARN.z]}>
        <mesh position={[0, 3.2, 0]} castShadow receiveShadow>
          <boxGeometry args={[COUNTRY_BARN.depth, 6.4, COUNTRY_BARN.width]} />
          <meshStandardMaterial color="#9b3428" roughness={0.86} />
        </mesh>
        <mesh position={[0, 7.35, 0]} rotation-y={Math.PI / 4} castShadow>
          <coneGeometry args={[9.6, 3.4, 4]} />
          <meshStandardMaterial color="#4e433c" roughness={0.9} />
        </mesh>
        {/* White barn door frame */}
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

      {/* Galvanized Grain Silo */}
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

      {/* Rotating Country Windmill */}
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

      {/* Instanced Vineyard Rows */}
      <instancedMesh ref={vinePosts} args={[undefined, undefined, vines.length]} castShadow>
        <boxGeometry />
        <meshStandardMaterial color="#6a4f36" roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={vineCanopies} args={[undefined, undefined, vines.length]} castShadow receiveShadow>
        <boxGeometry />
        <meshStandardMaterial color="#4f7c38" roughness={0.92} />
      </instancedMesh>

      {/* Split-Rail Wooden Ranch Fences along Valley Highway */}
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

/** Emerald Lake, Walkable Fishing Dock, Bobbing Rowboats, Pine Forest, Watchtower & Glowing Campfire. */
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

  // Multi-tiered evergreen pine forest around Emerald Lake & eastern foothills
  const pines = useMemo(() => {
    const r = rng(9973);
    const list: Array<{ x: number; z: number; scale: number; shade: number }> = [];
    for (let i = 0; i < 210; i++) {
      const x = 160 + r() * 212;
      const z = -434 + r() * 195; // [-434, -239]
      // Clear Valley Highway, South Reserve Road, Parking Bay, Lake & Structures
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
      {/* Pebble & sandy shoreline ring around Emerald Lake */}
      <mesh
        position={[EMERALD_LAKE.x, 0.022, EMERALD_LAKE.z]}
        rotation-x={-Math.PI / 2}
        scale={[EMERALD_LAKE.radiusX + 4.5, EMERALD_LAKE.radiusZ + 4.5, 1]}
        receiveShadow
      >
        <circleGeometry args={[1, 44]} />
        <meshStandardMaterial color="#b7ab8e" roughness={0.94} />
      </mesh>

      {/* Shimmering Emerald Mountain Lake Surface */}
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

      {/* Shoreline Granite Boulders */}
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

      {/* Walkable Wooden Fishing Dock */}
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
        {/* Warm lantern at end of fishing dock */}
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

      {/* Two Gently Bobbing Wooden Rowboats */}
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

      {/* Rustic Lakeside Boathouse */}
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

      {/* Timber Forest Ranger Watchtower */}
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

      {/* Cozy Forest Campsite with Tents & Animated Glowing Campfire */}
      <group position={[RESERVE_STRUCTURES.campsite.x, 0, RESERVE_STRUCTURES.campsite.z]}>
        {/* A-frame canvas tents */}
        {[
          [-4.2, -2.8, 0.45, "#d88a3b"],
          [4.0, -2.4, -0.52, "#4c8768"],
        ].map(([tx, tz, ry, col], idx) => (
          <mesh key={idx} position={[Number(tx), 1.05, Number(tz)]} rotation-y={Number(ry)} castShadow receiveShadow>
            <coneGeometry args={[1.95, 2.1, 4]} />
            <meshStandardMaterial color={String(col)} roughness={0.86} />
          </mesh>
        ))}
        {/* Log seats around fire */}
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
        {/* Stone fire ring & flickering flame */}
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

      {/* Instanced Multi-Tiered Evergreen Pine Forest */}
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
      <CountrysideRoads />
      <GoldenBeachAndPier lampEmissive={lampEmissive} />
      <CapeSunsetLighthouse windowEmission={windowEmission} />
      <CountryRanchAndVineyard windowEmission={windowEmission} />
      <EmeraldLakeAndReserve lampEmissive={lampEmissive} />
      {COUNTRYSIDE_VILLAS.map((villa) => (
        <VillaBuilding key={villa.id} villa={villa} windowEmission={windowEmission} />
      ))}
    </group>
  );
}
