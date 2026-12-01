import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { AtmosphereProfile } from "./atmosphere";

/**
 * Clouds were drei `Cloud` volumes, which need a PNG from a third-party CDN and
 * drew nothing on a phone: the volumes sat at 110 m while the top edge of a 60°
 * frame from a 3 m camera is about 124 m at 300 m out, and their `fade` erased
 * them before they were that far. The sky was therefore a flat gradient with no
 * cloud at all.
 *
 * These are flat cloud sheets with a generated soft texture. They are cheap (one
 * instanced draw call per grid cell, no lighting, no shadows), they always face
 * the camera, and they are placed by elevation angle rather than by a fixed
 * height, so a bank at 8° above the horizon is visible whatever the camera pitch.
 */
export interface CloudCover {
  /** Vertical thickness of the deck, in degrees above the horizon. */
  band: number;
  opacity: number;
  color: string;
  /** Metres from the camera plane: farther sheets are bigger and slower. */
  distance: number;
}

/** Sheets drawn per unit of the tier's cloud budget. */
export const CLOUDS_PER_SLOT = 5;

/**
 * Cloud budget per preset. The count is a quality-tier decision, the look is a
 * preset decision, so they live next to the atmosphere values they belong to.
 */
export function cloudCover(profile: AtmosphereProfile): CloudCover {
  const stormy = profile.cloudOpacity > 0.7;
  return {
    band: stormy ? 16 : 11,
    opacity: Math.min(0.95, profile.cloudOpacity * 1.45),
    color: profile.cloudColor,
    distance: 700,
  };
}

interface Sheet {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotation: number;
  opacity: number;
}

/** Deterministic sheets on a ring around the road, in world space. */
export function createCloudSheets(profile: AtmosphereProfile, count: number, distance = 700): Sheet[] {
  const cover = cloudCover(profile);
  const sheets: Sheet[] = [];
  if (count <= 0) return sheets;
  // A tiny LCG keeps the layout stable across reloads without pulling in Random.
  let seed = 1337;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < count; i++) {
    // Elevation in degrees, denser near the horizon and thinning upwards.
    const t = rnd();
    const elevation = 2 + t * t * cover.band;
    // Spread around the compass, biased to the sides of the boulevard where the
    // horizon is not blocked by the skyline towers.
    const angle = rnd() * Math.PI * 2;
    const reach = distance * (0.75 + rnd() * 0.5);
    const horizontal = Math.cos((elevation * Math.PI) / 180) * reach;
    sheets.push({
      x: Math.cos(angle) * horizontal,
      y: Math.sin((elevation * Math.PI) / 180) * reach,
      z: Math.sin(angle) * horizontal,
      scale: (140 + rnd() * 220) * (reach / distance),
      rotation: (rnd() - 0.5) * 0.25,
      opacity: cover.opacity * (0.55 + rnd() * 0.45),
    });
  }
  return sheets;
}

/** Soft, volumetric cloud sheet: sunlit upper wisps and shaded base puffs, no hard edges. */
function cloudTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 512, 256);
  let seed = 77;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  // Subtle cooler underbelly puffs first, then bright sunlit crown wisps above.
  for (let i = 0; i < 62; i++) {
    const x = 38 + rnd() * 436;
    const isCrest = i >= 26;
    const y = isCrest ? 72 + rnd() * 72 : 108 + rnd() * 68;
    const radius = isCrest ? 22 + rnd() * 58 : 30 + rnd() * 72;
    const alpha = (isCrest ? 0.16 : 0.12) + rnd() * 0.24;
    const tone = isCrest ? "255,255,255" : "220,224,234";
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, `rgba(${tone},${alpha})`);
    g.addColorStop(0.52, `rgba(${tone},${alpha * 0.56})`);
    g.addColorStop(1, `rgba(${tone},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, radius * 1.62, radius * 0.68, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 2;
  return texture;
}

function CloudCell({ sheets, profile }: { sheets: Sheet[]; profile: AtmosphereProfile }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const transform = useMemo(() => new THREE.Object3D(), []);
  const texture = useMemo(cloudTexture, []);
  const lastCam = useRef({ x: NaN, y: NaN, z: NaN, timer: 0 });
  useEffect(() => () => texture.dispose(), [texture]);

  useLayoutEffect(() => {
    const instance = mesh.current;
    if (!instance) return;
    const base = new THREE.Color(profile.cloudColor);
    const warm = new THREE.Color(profile.sunGlow);
    const cool = new THREE.Color(profile.skyMiddle);
    const sunLen = Math.hypot(profile.sunDirection.x, profile.sunDirection.z) || 1;
    const sx = profile.sunDirection.x / sunLen;
    const sz = profile.sunDirection.z / sunLen;
    const c = new THREE.Color();
    sheets.forEach((sheet, index) => {
      const hLen = Math.hypot(sheet.x, sheet.z) || 1;
      const sunAlign = (sheet.x * sx + sheet.z * sz) / hLen;
      c.copy(base);
      if (sunAlign > 0) c.lerp(warm, sunAlign * 0.42 * profile.sunDisc);
      else c.lerp(cool, -sunAlign * 0.24);
      instance.setColorAt(index, c);
    });
    if (instance.instanceColor) instance.instanceColor.needsUpdate = true;
  }, [sheets, profile]);

  useFrame(({ camera }, delta) => {
    const instance = mesh.current;
    if (!instance) return;
    lastCam.current.timer += delta;
    const moved =
      Math.abs(camera.position.x - lastCam.current.x) +
      Math.abs(camera.position.z - lastCam.current.z);
    if (Number.isFinite(moved) && moved < 0.75 && lastCam.current.timer < 0.12) return;
    const step = lastCam.current.timer;
    lastCam.current.timer = 0;
    lastCam.current.x = camera.position.x;
    lastCam.current.y = camera.position.y;
    lastCam.current.z = camera.position.z;
    sheets.forEach((sheet, index) => {
      // Sheets follow the camera so the ring is always around the player.
      sheet.rotation += step * 0.004;
      transform.position.set(camera.position.x + sheet.x, sheet.y, camera.position.z + sheet.z);
      transform.rotation.set(0, Math.atan2(sheet.x, sheet.z), sheet.rotation);
      transform.scale.set(sheet.scale, sheet.scale * 0.55, 1);
      transform.updateMatrix();
      instance.setMatrixAt(index, transform.matrix);
    });
    instance.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, sheets.length]} frustumCulled={false}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial
        map={texture}
        color="#ffffff"
        transparent
        opacity={cloudCover(profile).opacity}
        depthWrite={false}
        side={THREE.DoubleSide}
        toneMapped={false}
        fog={false}
      />
    </instancedMesh>
  );
}

/**
 * Cloud deck. `count` comes from the quality tier (`qualityProfile().clouds`),
 * which is why a phone draws the same shapes as a desktop, only fewer of them.
 */
export function CloudCover({
  profile,
  count,
  cells = 2,
}: {
  profile: AtmosphereProfile;
  count: number;
  cells?: number;
}) {
  const sheets = useMemo(() => createCloudSheets(profile, count), [profile, count]);
  // At most two instanced meshes: any more and the cloud deck costs more draw
  // calls than the whole shop frontage. The sheets follow the camera every frame,
  // so they are never frustum culled anyway; this is only a size cap.
  const groups = useMemo(() => {
    const buckets = Math.max(1, Math.min(cells, sheets.length || 1));
    return Array.from({ length: buckets }, (_, index) => ({
      key: `cloud-${index}`,
      items: sheets.filter((_, i) => i % buckets === index),
    })).filter((group) => group.items.length > 0);
  }, [sheets, cells]);
  return <>{groups.map((group) => <CloudCell key={group.key} sheets={group.items} profile={profile} />)}</>;
}
