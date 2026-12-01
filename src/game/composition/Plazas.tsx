import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useGame } from "../store";
import { PLAZA_SITES, type PlazaSite } from "./districts";
import { Monument } from "../architecture/Monument";
import { inWorldScope, type WorldScope } from "../world";
import { getAtmosphere, weatherLighting } from "../graphics/atmosphere";
import { useSettings } from "../settings/store";
import { foliageAlphaTexture, foliageTexture, rng, stoneStuccoTexture } from "../textures";
import { createLeafSprayGeometry, createShrubMassGeometry } from "../vegetation/palmGeometry";

const stone = new THREE.MeshStandardMaterial({ color: "#cfc3ac", map: stoneStuccoTexture(), roughness: 0.9 });
const darkStone = new THREE.MeshStandardMaterial({ color: "#989084", map: stoneStuccoTexture(), roughness: 0.94 });
const metal = new THREE.MeshStandardMaterial({ color: "#4e524e", roughness: 0.48, metalness: 0.62 });
const bronze = new THREE.MeshStandardMaterial({ color: "#9e7950", roughness: 0.42, metalness: 0.68 });
const woodSlat = new THREE.MeshStandardMaterial({ color: "#8a623e", roughness: 0.82 });
const soil = new THREE.MeshStandardMaterial({ color: "#514a3d", roughness: 1 });

function makePaving(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to create plaza paving");
  const r = rng(917);
  ctx.fillStyle = "#b7aa95";
  ctx.fillRect(0, 0, 256, 256);
  // Subtle mineral stone variation per paver tile + crisp mortar seams
  for (let row = 0; row < 8; row++) {
    const y = row * 32;
    for (let col = -1; col < 5; col++) {
      const x = col * 64 + (row % 2) * 32;
      const tone = Math.round((r() - 0.5) * 20);
      ctx.fillStyle = `rgb(${182 + tone},${168 + tone},${146 + tone})`;
      ctx.fillRect(x + 2, y + 2, 62, 30);
    }
    ctx.fillStyle = "rgba(56,50,42,.48)";
    ctx.fillRect(0, y, 256, 2);
    for (let col = -1; col < 5; col++) {
      const x = col * 64 + (row % 2) * 32;
      ctx.fillRect(x, y, 2, 32);
    }
  }
  // Fine stone aggregate speckles & scattered leaf debris
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = r() > 0.5 ? "rgba(255,248,236,0.1)" : "rgba(48,42,34,0.14)";
    ctx.fillRect(r() * 256, r() * 256, 1.5, 1.5);
  }
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = `rgba(${96 + Math.round(r() * 34)},${84 + Math.round(r() * 26)},${56 + Math.round(r() * 18)},0.38)`;
    ctx.beginPath();
    ctx.ellipse(r() * 256, r() * 256, 2 + r() * 2, 1 + r() * 1, r() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 8);
  texture.anisotropy = 4;
  return texture;
}

function makeClockFace(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to create clock face");
  ctx.fillStyle = "#eee5d0";
  ctx.beginPath();
  ctx.arc(128, 128, 119, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#765c3e";
  ctx.lineWidth = 8;
  ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI / 6;
    ctx.beginPath();
    ctx.moveTo(128 + Math.sin(angle) * 86, 128 - Math.cos(angle) * 86);
    ctx.lineTo(128 + Math.sin(angle) * 101, 128 - Math.cos(angle) * 101);
    ctx.lineWidth = i % 3 === 0 ? 6 : 3;
    ctx.stroke();
  }
  ctx.strokeStyle = "#383b37";
  ctx.lineCap = "round";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(83, 99);
  ctx.lineTo(128, 128);
  ctx.lineTo(186, 83);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(128, 128, 7, 0, Math.PI * 2);
  ctx.fillStyle = "#383b37";
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function plazaSign(site: PlazaSite): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unable to create plaza sign");
  const names = { clock: "CLOCK SQUARE", garden: "SCULPTURE GARDEN", fountain: "FOUNTAIN SQUARE" };
  ctx.fillStyle = "#405647";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#c8b68f";
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 500, 116);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#f4e9d6";
  ctx.font = "bold 40px sans-serif";
  ctx.fillText(names[site.id], 256, 47, 460);
  ctx.font = "20px sans-serif";
  ctx.fillText("SUNSET CITY", 256, 90);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function SquareBase({ site, texture }: { site: PlazaSite; texture: THREE.Texture }) {
  const sign = useMemo(() => plazaSign(site), [site]);
  useEffect(() => () => sign.dispose(), [sign]);
  const streetSide = -Math.sign(site.x);
  const signX = streetSide * (site.width / 2 - 0.6);
  return <>
    <mesh position={[0, 0.035, 0]} rotation-x={-Math.PI / 2} receiveShadow>
      <planeGeometry args={[site.width, site.length]} />
      <meshStandardMaterial map={texture} roughness={0.95} />
    </mesh>
    {/* Paved threshold apron bridges x = ±11.3..±13.5 sidewalk edge seamlessly into the plaza */}
    <mesh position={[streetSide * (site.width / 2 + 1.3), 0.032, 0]} rotation-x={-Math.PI / 2} receiveShadow>
      <planeGeometry args={[2.8, site.length]} />
      <meshStandardMaterial map={texture} roughness={0.95} />
    </mesh>
    {/* Flush granite threshold strip marks the plaza entry off the boulevard sidewalk */}
    <mesh position={[streetSide * (site.width / 2 + 0.12), 0.06, 0]} material={darkStone} receiveShadow>
      <boxGeometry args={[0.24, 0.12, site.length]} />
    </mesh>
    {/* Low curb keeps the plaza legible as a place rather than an empty lot. */}
    {[-1, 1].map((side) => <mesh key={side} position={[0, 0.12, side * (site.length / 2 - 0.15)]} material={darkStone}>
      <boxGeometry args={[site.width, 0.24, 0.3]} />
    </mesh>)}
    <group position={[signX, 0, site.length / 2 - 3.1]}>
      <mesh position={[0, 1.05, 0]} material={metal}><boxGeometry args={[0.14, 2.1, 0.14]} /></mesh>
      <mesh position={[0, 2.15, 0]} material={metal}><boxGeometry args={[0.18, 0.75, 3.25]} /></mesh>
      <mesh position={[streetSide * 0.1, 2.15, 0]} rotation-y={streetSide * Math.PI / 2}>
        <planeGeometry args={[3.1, 0.67]} /><meshStandardMaterial map={sign} roughness={0.8} />
      </mesh>
    </group>
    <PlazaFurniture site={site} />
  </>;
}

/** Frames repeat within each square, but are instanced to keep draw calls down. */
function PlazaFurniture({ site }: { site: PlazaSite }) {
  const pots = useRef<THREE.InstancedMesh>(null);
  const dirt = useRef<THREE.InstancedMesh>(null);
  const shrubs = useRef<THREE.InstancedMesh>(null);
  const shrubSprays = useRef<THREE.InstancedMesh>(null);
  const seats = useRef<THREE.InstancedMesh>(null);
  const backs = useRef<THREE.InstancedMesh>(null);
  const legs = useRef<THREE.InstancedMesh>(null);
  const bollards = useRef<THREE.InstancedMesh>(null);
  const lampPosts = useRef<THREE.InstancedMesh>(null);
  const lampGlobes = useRef<THREE.InstancedMesh>(null);

  const foliageTex = useMemo(() => foliageTexture(), []);
  const foliageAlpha = useMemo(() => foliageAlphaTexture(), []);
  const shrubGeo = useMemo(() => createShrubMassGeometry(3.1), []);
  const shrubSprayGeo = useMemo(() => createLeafSprayGeometry(0.85), []);
  const shrubMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#8ba86e", map: foliageTex, roughness: 0.94 }),
    [foliageTex],
  );
  const shrubSprayMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#a4c07e",
        map: foliageAlpha,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        roughness: 0.88,
      }),
    [foliageAlpha],
  );
  useEffect(() => () => {
    shrubGeo.dispose();
    shrubSprayGeo.dispose();
    shrubMat.dispose();
    shrubSprayMat.dispose();
  }, [shrubGeo, shrubSprayGeo, shrubMat, shrubSprayMat]);

  const timeOfDay = useSettings((state) => state.preferences.timeOfDay);
  const weather = useSettings((state) => state.preferences.weather);
  const lampGlow = weatherLighting(getAtmosphere(timeOfDay), weather).streetLights;

  useLayoutEffect(() => {
    if (!pots.current || !dirt.current || !shrubs.current || !shrubSprays.current || !seats.current || !backs.current || !legs.current || !bollards.current || !lampPosts.current || !lampGlobes.current) return;
    const object = new THREE.Object3D();
    let i = 0;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * (site.width / 2 - 3);
      const z = sz * (site.length / 2 - 4);
      object.rotation.set(0, 0, 0);
      object.scale.set(1, 1, 1);
      object.position.set(x, 0.24, z); object.updateMatrix(); pots.current.setMatrixAt(i, object.matrix);
      object.position.set(x, 0.5, z); object.updateMatrix(); dirt.current.setMatrixAt(i, object.matrix);
      object.position.set(x, 1.15, z);
      object.rotation.set(0, i * 1.4, 0);
      object.scale.set(1.18, 1.04, 1.18);
      object.updateMatrix();
      shrubs.current.setMatrixAt(i, object.matrix);

      for (let k = 0; k < 4; k++) {
        const a = i * 1.1 + (k / 4) * Math.PI * 2;
        object.position.set(x + Math.cos(a) * 0.34, 1.18 + (k === 0 ? 0.26 : 0), z + Math.sin(a) * 0.34);
        object.rotation.set(0.2 * (k - 1.5), a, 0.16);
        object.scale.setScalar(1.05 + (k % 2) * 0.18);
        object.updateMatrix();
        shrubSprays.current.setMatrixAt(i * 4 + k, object.matrix);
      }

      // Classic short globe plaza lamp inboard of each planter
      const lx = sx * (site.width / 2 - 5.4);
      const lz = sz * (site.length / 2 - 6.2);
      object.rotation.set(0, 0, 0);
      object.scale.set(1, 1, 1);
      object.position.set(lx, 1.65, lz); object.updateMatrix(); lampPosts.current.setMatrixAt(i, object.matrix);
      object.position.set(lx, 3.35, lz); object.updateMatrix(); lampGlobes.current.setMatrixAt(i, object.matrix);
      i++;
    }
    for (const [seatIndex, side] of [-1, 1].entries()) {
      const x = side * 7.5;
      const z = -site.length / 2 + 5;
      object.rotation.set(0, 0, 0);
      object.position.set(x, 0.46, z); object.updateMatrix(); seats.current.setMatrixAt(seatIndex, object.matrix);
      object.position.set(x, 0.78, z - 0.28); object.rotation.set(-0.18, 0, 0); object.updateMatrix(); backs.current.setMatrixAt(seatIndex, object.matrix);
      object.rotation.set(0, 0, 0);
      for (const [legIndex, offset] of [-0.95, 0.95].entries()) {
        object.position.set(x + offset, 0.36, z); object.updateMatrix();
        legs.current.setMatrixAt(seatIndex * 2 + legIndex, object.matrix);
      }
    }
    const streetX = -Math.sign(site.x) * (site.width / 2 - 0.55);
    for (let b = 0; b < 7; b++) {
      const bz = -site.length / 2 + 3.2 + b * ((site.length - 6.4) / 6);
      object.rotation.set(0, 0, 0);
      object.position.set(streetX, 0.48, bz);
      object.updateMatrix();
      bollards.current.setMatrixAt(b, object.matrix);
    }
    for (const mesh of [pots.current, dirt.current, shrubs.current, shrubSprays.current, seats.current, backs.current, legs.current, bollards.current, lampPosts.current, lampGlobes.current]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, [site]);

  return <>
    <instancedMesh ref={pots} args={[undefined, undefined, 4]} material={stone} castShadow receiveShadow><boxGeometry args={[2.7, 0.48, 2.7]} /></instancedMesh>
    <instancedMesh ref={dirt} args={[undefined, undefined, 4]} material={soil}><boxGeometry args={[2.35, 0.08, 2.35]} /></instancedMesh>
    <instancedMesh ref={shrubs} args={[shrubGeo, shrubMat, 4]} castShadow />
    <instancedMesh ref={shrubSprays} args={[shrubSprayGeo, shrubSprayMat, 16]} />
    <instancedMesh ref={seats} args={[undefined, undefined, 2]} material={woodSlat} castShadow><boxGeometry args={[2.4, 0.1, 0.56]} /></instancedMesh>
    <instancedMesh ref={backs} args={[undefined, undefined, 2]} material={woodSlat} castShadow><boxGeometry args={[2.4, 0.42, 0.08]} /></instancedMesh>
    <instancedMesh ref={legs} args={[undefined, undefined, 4]} material={metal} castShadow><boxGeometry args={[0.1, 0.72, 0.62]} /></instancedMesh>
    <instancedMesh ref={bollards} args={[undefined, undefined, 7]} material={metal} castShadow><cylinderGeometry args={[0.1, 0.13, 0.9, 8]} /></instancedMesh>
    <instancedMesh ref={lampPosts} args={[undefined, undefined, 4]} material={metal} castShadow><cylinderGeometry args={[0.06, 0.11, 3.2, 8]} /></instancedMesh>
    <instancedMesh ref={lampGlobes} args={[undefined, undefined, 4]}>
      <sphereGeometry args={[0.24, 12, 10]} />
      <meshStandardMaterial color="#fff3d4" emissive="#ffd995" emissiveIntensity={0.25 + lampGlow * 2.6} roughness={0.22} toneMapped={false} />
    </instancedMesh>
  </>;
}

function ClockTower({ face }: { face: THREE.Texture }) {
  return <>
    <mesh position={[0, 0.25, 0]} material={darkStone} receiveShadow><boxGeometry args={[8, 0.5, 8]} /></mesh>
    {/* Subtle inlaid bronze plaza medallion ring framing the clock tower base. */}
    <mesh position={[0, 0.045, 0]} rotation-x={-Math.PI / 2} material={bronze}>
      <ringGeometry args={[5.5, 5.95, 48]} />
    </mesh>
    <mesh position={[0, 0.043, 0]} rotation-x={-Math.PI / 2} material={darkStone}>
      <ringGeometry args={[4.4, 5.5, 48]} />
    </mesh>
    {/* The shaft carries window courses on all four sides. */}
    <group position={[0, 0.5, 0]}>
      <Monument kind="clock" width={4.4} height={16.2} depth={4.4} plinth={0.5} />
    </group>
    {[-1, 1].flatMap((sx) => [-1, 1].map((sz) => (
      <mesh key={`${sx}-${sz}`} position={[sx * 2.22, 8.5, sz * 2.22]} material={darkStone}>
        <boxGeometry args={[0.24, 15.2, 0.24]} />
      </mesh>
    )))}
    <mesh position={[0, 17.1, 0]} material={darkStone} castShadow><boxGeometry args={[5.2, 0.8, 5.2]} /></mesh>
    <mesh position={[0, 19.3, 0]} material={stone} castShadow><boxGeometry args={[4.2, 3.6, 4.2]} /></mesh>
    {/* Clock faces on all 4 sides (±X and ±Z) with bronze bezel frames. */}
    {[-1, 1].map((side) => (
      <group key={`x-${side}`} position={[side * 2.13, 19.3, 0]} rotation-y={side * Math.PI / 2}>
        <mesh>
          <planeGeometry args={[3, 3]} />
          <meshStandardMaterial map={face} roughness={0.76} transparent alphaTest={0.5} />
        </mesh>
        <mesh position={[0, 0, 0.02]} material={bronze}>
          <torusGeometry args={[1.48, 0.075, 8, 32]} />
        </mesh>
      </group>
    ))}
    {[-1, 1].map((side) => (
      <group key={`z-${side}`} position={[0, 19.3, side * 2.13]} rotation-y={side > 0 ? 0 : Math.PI}>
        <mesh>
          <planeGeometry args={[3, 3]} />
          <meshStandardMaterial map={face} roughness={0.76} transparent alphaTest={0.5} />
        </mesh>
        <mesh position={[0, 0, 0.02]} material={bronze}>
          <torusGeometry args={[1.48, 0.075, 8, 32]} />
        </mesh>
      </group>
    ))}
    <mesh position={[0, 21.3, 0]} material={darkStone} castShadow><boxGeometry args={[5, 0.45, 5]} /></mesh>
    <mesh position={[0, 23.3, 0]} material={bronze} castShadow><coneGeometry args={[2.7, 3.8, 4]} /></mesh>
    <mesh position={[0, 25.5, 0]} material={bronze}><sphereGeometry args={[0.5, 10, 8]} /></mesh>
  </>;
}

function SculptureGarden() {
  const foliageTex = useMemo(() => foliageTexture(), []);
  const foliageAlpha = useMemo(() => foliageAlphaTexture(), []);
  const shrubGeo = useMemo(() => createShrubMassGeometry(4.1), []);
  const shrubSprayGeo = useMemo(() => createLeafSprayGeometry(0.68), []);
  const bushMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#8ba86e", map: foliageTex, roughness: 0.94 }),
    [foliageTex],
  );
  const bushSprayMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#a4c07e",
        map: foliageAlpha,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        roughness: 0.88,
      }),
    [foliageAlpha],
  );
  useEffect(() => () => {
    shrubGeo.dispose();
    shrubSprayGeo.dispose();
    bushMat.dispose();
    bushSprayMat.dispose();
  }, [shrubGeo, shrubSprayGeo, bushMat, bushSprayMat]);

  return <>
    <mesh position={[0, 0.18, 0]} material={darkStone}><cylinderGeometry args={[4.8, 5, 0.36, 32]} /></mesh>
    <mesh position={[0, 0.45, 0]} material={stone}><cylinderGeometry args={[4, 4.5, 0.4, 32]} /></mesh>
    <mesh position={[0, 1.1, 0]} material={darkStone}><boxGeometry args={[3, 1.2, 3]} /></mesh>
    <mesh position={[0, 7.3, 0]} rotation-z={0.22} material={bronze} castShadow>
      <torusGeometry args={[3.6, 0.34, 10, 48]} />
    </mesh>
    <mesh position={[0, 7.3, 0]} rotation-y={Math.PI / 2} rotation-z={-0.27} material={bronze} castShadow>
      <torusGeometry args={[3.6, 0.28, 10, 48]} />
    </mesh>
    <mesh position={[0, 7.3, 0]} material={stone}><sphereGeometry args={[1.25, 16, 12]} /></mesh>
    {[-1, 1].map((side) => <group key={side} position={[side * 7, 0, 5]}>
      <mesh position={[0, 0.3, 0]} material={stone}><boxGeometry args={[3, 0.6, 6]} /></mesh>
      <mesh position={[0, 0.64, 0]} material={soil}><boxGeometry args={[2.7, 0.1, 5.7]} /></mesh>
      {[-1.7, 0, 1.7].map((z, idx) => (
        <group key={z} position={[0, 1.06, z]} rotation-y={idx * 1.4 + side * 0.7}>
          <mesh geometry={shrubGeo} material={bushMat} scale={[0.84, 0.78, 0.84]} castShadow />
          <mesh geometry={shrubSprayGeo} material={bushSprayMat} position={[0, 0.14, 0]} scale={0.96} />
          <mesh geometry={shrubSprayGeo} material={bushSprayMat} position={[0.16, 0.04, 0.14]} rotation-y={0.9} scale={0.82} />
        </group>
      ))}
    </group>)}
  </>;
}

function Fountain() {
  const stream = useRef<THREE.Group>(null);
  const plume = useRef<THREE.Mesh>(null);
  const time = useRef(0);
  useFrame((_, delta) => {
    if (useGame.getState().paused) return;
    time.current += Math.min(delta, 0.05);
    if (stream.current) {
      stream.current.rotation.y = time.current * 0.18;
      stream.current.scale.y = 0.96 + Math.sin(time.current * 6.2) * 0.04;
    }
    if (plume.current) {
      plume.current.scale.y = 0.94 + Math.sin(time.current * 8.4) * 0.06;
    }
  });
  return <>
    <mesh position={[0, 0.3, 0]} material={stone} castShadow receiveShadow><cylinderGeometry args={[6.1, 6.4, 0.6, 32]} /></mesh>
    <mesh position={[0, 0.61, 0]}><cylinderGeometry args={[5.5, 5.5, 0.06, 32]} /><meshStandardMaterial color="#4e7f8e" metalness={0.22} roughness={0.04} envMapIntensity={2.25} /></mesh>
    <mesh position={[0, 1.3, 0]} material={stone} castShadow><cylinderGeometry args={[0.65, 1.3, 1.5, 12]} /></mesh>
    <mesh position={[0, 2.15, 0]} material={stone}><cylinderGeometry args={[2.9, 2.3, 0.35, 24]} /></mesh>
    <mesh position={[0, 2.7, 0]} material={bronze} castShadow><cylinderGeometry args={[0.25, 0.55, 1, 12]} /></mesh>
    <group ref={stream}>
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const angle = i * Math.PI / 3;
        return <mesh key={i} position={[Math.cos(angle) * 1.55, 2.0, Math.sin(angle) * 1.55]} rotation-z={Math.cos(angle) * 0.5} rotation-x={-Math.sin(angle) * 0.5}>
          <cylinderGeometry args={[0.045, 0.075, 1.9, 5]} />
          <meshBasicMaterial color="#d2eeee" transparent opacity={0.54} depthWrite={false} />
        </mesh>;
      })}
    </group>
    <mesh ref={plume} position={[0, 4.15, 0]}><cylinderGeometry args={[0.04, 0.1, 2.1, 6]} /><meshBasicMaterial color="#d8f2f2" transparent opacity={0.58} depthWrite={false} /></mesh>
  </>;
}

export function Plazas({ scope = "full" }: { scope?: WorldScope }) {
  const paving = useMemo(makePaving, []);
  const clock = useMemo(makeClockFace, []);
  const sites = useMemo(() => PLAZA_SITES.filter((site) => inWorldScope(site.z, scope, 12)), [scope]);
  useEffect(() => () => { paving.dispose(); clock.dispose(); }, [paving, clock]);
  return <>
    {sites.map((site) => <group key={site.id} position={[site.x, 0, site.z]}>
      <SquareBase site={site} texture={paving} />
      {site.id === "clock" && <ClockTower face={clock} />}
      {site.id === "garden" && <SculptureGarden />}
      {site.id === "fountain" && <Fountain />}
    </group>)}
  </>;
}
