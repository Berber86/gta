import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  createPalmCrownGeometry,
  createPalmFrondGeometry,
  createPalmTrunkGeometry,
  createShrubMassGeometry,
  frondDetail,
  palmFrondPoses,
  palmTrunkPose,
} from "../vegetation/palmGeometry.ts";

/**
 * Procedural architectural geometry & sRGB/PBR texture suite for Clock Square ("Часовая площадь")
 * and shared civic plaza furniture.
 *
 * NOTE ON COLOR MANAGEMENT (Three.js r152+):
 * Textures tagged `THREE.SRGBColorSpace` expect perceptual sRGB bytes [0..255] directly.
 * Never convert hex via `new THREE.Color(hex).r * 255` into an sRGB buffer (that double-applies gamma).
 */

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function hash2(ix: number, iy: number): number {
  let n = (ix * 374761393 + iy * 668265263) | 0;
  n = ((n ^ (n >> 13)) * 1274126177) | 0;
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number): number {
  return (
    0.55 * smoothNoise(x, y) +
    0.3 * smoothNoise(x * 2.03 + 11.7, y * 2.03 + 5.3) +
    0.15 * smoothNoise(x * 4.11 + 23.1, y * 4.11 + 17.9)
  );
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0 || 1e-6)));
  return t * t * (3 - 2 * t);
}

function pushTransformed(
  bucket: THREE.BufferGeometry[],
  geo: THREE.BufferGeometry,
  matrix?: THREE.Matrix4,
): void {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (matrix) g.applyMatrix4(matrix);
  if (!g.getAttribute("normal")) g.computeVertexNormals();
  if (!g.getAttribute("uv")) {
    const count = g.getAttribute("position").count;
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  bucket.push(g);
  geo.dispose();
}

const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _s = new THREE.Vector3();

function matTRS(
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.Matrix4 {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _v.set(x, y, z);
  _s.set(sx, sy, sz);
  return _m4.compose(_v, _q, _s).clone();
}

function addBox(
  bucket: THREE.BufferGeometry[],
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): void {
  pushTransformed(bucket, new THREE.BoxGeometry(w, h, d), matTRS(x, y, z, rx, ry, rz));
}

function addCyl(
  bucket: THREE.BufferGeometry[],
  rt: number,
  rb: number,
  h: number,
  segs: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  openEnded = false,
): void {
  pushTransformed(
    bucket,
    new THREE.CylinderGeometry(rt, rb, h, segs, 1, openEnded),
    matTRS(x, y, z, rx, ry, rz),
  );
}

function addSphere(
  bucket: THREE.BufferGeometry[],
  r: number,
  ws: number,
  hs: number,
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = 1,
  sz = 1,
): void {
  pushTransformed(
    bucket,
    new THREE.SphereGeometry(r, ws, hs),
    matTRS(x, y, z, 0, 0, 0, sx, sy, sz),
  );
}

/** Builds a semicircular voussoir stone arch in the XY plane (extruded along Z), then transforms it. */
function addStoneArch(
  bucket: THREE.BufferGeometry[],
  innerRadius: number,
  radialThickness: number,
  depth: number,
  segments: number,
  x: number,
  y: number,
  z: number,
  ry = 0,
  withKeystone = true,
): void {
  const chordFactor = 1.03;
  for (let i = 0; i < segments; i++) {
    const a0 = (Math.PI * i) / segments;
    const a1 = (Math.PI * (i + 1)) / segments;
    const amid = 0.5 * (a0 + a1);
    const isKey = withKeystone && i === Math.floor(segments / 2);
    const thick = isKey ? radialThickness * 1.24 : radialThickness;
    const dUse = isKey ? depth * 1.14 : depth;
    const rMid = innerRadius + thick * 0.5;
    const arcLen = (innerRadius + radialThickness * 0.55) * (a1 - a0) * chordFactor;
    const vx = Math.cos(amid) * rMid;
    const vy = Math.sin(amid) * rMid;
    const local = matTRS(vx, vy, 0, 0, 0, amid - Math.PI / 2);
    const world = matTRS(x, y, z, 0, ry, 0).multiply(local);
    pushTransformed(bucket, new THREE.BoxGeometry(arcLen, thick, dUse), world);
  }
}

function finalizeBucket(bucket: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (bucket.length === 0) {
    return new THREE.BoxGeometry(0.001, 0.001, 0.001);
  }
  const merged = mergeGeometries(bucket, false);
  for (const b of bucket) b.dispose();
  merged.computeBoundingSphere();
  return merged;
}

// ============================================================================
// 1. BESPOKE CLOCK SQUARE MOSAIC PAVING TEXTURES (Albedo + Normal + Roughness)
// ============================================================================

export interface PlazaPavingTextures {
  map: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
}

/**
 * Generates a dedicated 1:1 court mosaic for Clock Square (24m x 32m):
 * - Honed cream/sandstone ashlar courses with subtle mineral variation
 * - Double charcoal-granite & warm terracotta perimeter Greek-frame
 * - Four axial granite/porphyry promenades
 * - Central 16-point compass-rose & sunburst medallion around the Clock Tower
 */
export function createClockSquareCourtTextures(highDetail = true): PlazaPavingTextures {
  const W = highDetail ? 768 : 512;
  const H = highDetail ? 1024 : 512;
  const albedo = new Uint8Array(W * H * 4);
  const rough = new Uint8Array(W * H * 4);
  const heights = new Float32Array(W * H);

  const halfX = 12.0;
  const halfZ = 16.0;

  for (let py = 0; py < H; py++) {
    // PlaneGeometry(24, 32) rotated -PI/2 around X maps u: [0..1] -> local x [-12..+12], v: [0..1] -> local z [+16..-16]
    const v = (py + 0.5) / H;
    const lz = (0.5 - v) * (halfZ * 2);
    const absZ = Math.abs(lz);

    for (let px = 0; px < W; px++) {
      const u = (px + 0.5) / W;
      const lx = (u - 0.5) * (halfX * 2);
      const absX = Math.abs(lx);
      const r = Math.hypot(lx, lz);
      const theta = Math.atan2(lz, lx);

      const grain = fbm(lx * 3.1 + 40, lz * 3.1 + 40);
      const fine = hash2(px, py) * 0.5 + 0.5;

      // Default warm honed cream travertine ashlar stone (0.48m x 0.48m staggered courses)
      const row = Math.floor((lz + 32) / 0.48);
      const stagger = (row & 1) * 0.24;
      const col = Math.floor((lx + 24 + stagger) / 0.48);
      const cellX = (((lx + 24 + stagger) % 0.48) + 0.48) % 0.48;
      const cellZ = (((lz + 32) % 0.48) + 0.48) % 0.48;
      const stoneTone = (hash2(col * 7 + 3, row * 13 + 5) - 0.5) * 14;
      const jointDist = Math.min(cellX, 0.48 - cellX, cellZ, 0.48 - cellZ);
      let jointMask = 1 - smoothstep(0.011, 0.026, jointDist);

      let cr = 224 + stoneTone + (grain - 0.5) * 14;
      let cg = 210 + stoneTone * 0.92 + (grain - 0.5) * 13;
      let cb = 186 + stoneTone * 0.78 + (grain - 0.5) * 11;
      let roughnessVal = 205;
      let heightVal = 0.75 + (grain - 0.5) * 0.08;

      // Subtle diagonal travertine Herringbone / Diamond pattern inside the four corner courts
      if (absX > 3.2 && absX < 10.6 && absZ > 3.6 && absZ < 14.6 && r > 8.65) {
        const d1 = (lx + lz) * 1.45;
        const d2 = (lx - lz) * 1.45;
        const dc1 = Math.abs(d1 - Math.round(d1));
        const dc2 = Math.abs(d2 - Math.round(d2));
        const dJoint = 1 - smoothstep(0.022, 0.052, Math.min(dc1, dc2));
        const dTile = hash2(Math.floor(d1) + 91, Math.floor(d2) + 37) - 0.5;
        cr = 218 + dTile * 12 + (grain - 0.5) * 12;
        cg = 202 + dTile * 10 + (grain - 0.5) * 11;
        cb = 178 + dTile * 8 + (grain - 0.5) * 10;
        jointMask = dJoint;
      }

      // Outer perimeter double border frame (charcoal granite outer + terracotta porphyry band)
      const edgeDist = Math.min(halfX - absX, halfZ - absZ);
      if (edgeDist < 0.42) {
        // Outer dark charcoal granite curb header
        cr = 86 + (grain - 0.5) * 14;
        cg = 84 + (grain - 0.5) * 13;
        cb = 82 + (grain - 0.5) * 12;
        roughnessVal = 138;
        jointMask = 1 - smoothstep(0.01, 0.025, Math.abs(((lx + lz + 50) % 0.6) - 0.3) - 0.28);
        heightVal = 0.84;
      } else if (edgeDist > 0.72 && edgeDist < 1.08) {
        // Warm terracotta porphyry accent frame
        cr = 176 + (grain - 0.5) * 16;
        cg = 114 + (grain - 0.5) * 12;
        cb = 88 + (grain - 0.5) * 10;
        roughnessVal = 158;
        jointMask = 0.15;
        heightVal = 0.78;
      } else if (Math.abs(edgeDist - 0.72) < 0.035 || Math.abs(edgeDist - 1.08) < 0.035) {
        jointMask = 0.9;
      }

      // Four cardinal axial walkway borders leading to the Clock Tower
      const onEastWestAxis = absZ < 2.85 && absX > 3.2 && absX < 11.28;
      const onNorthSouthAxis = absX < 2.35 && absZ > 3.2 && absZ < 14.92;
      if ((onEastWestAxis || onNorthSouthAxis) && r > 8.55) {
        const runnerDist = onEastWestAxis ? Math.abs(absZ - 2.55) : Math.abs(absX - 2.08);
        if (runnerDist < 0.22) {
          // Dark basalt runner border
          cr = 88 + (grain - 0.5) * 12;
          cg = 86 + (grain - 0.5) * 12;
          cb = 85 + (grain - 0.5) * 12;
          roughnessVal = 132;
          jointMask *= 0.4;
        } else if (runnerDist < 0.38) {
          // Gilded-ochre travertine trim
          cr = 208;
          cg = 174;
          cb = 124;
          roughnessVal = 148;
        } else {
          // Bright honed cream promenade slabs (0.8m x 0.8m)
          const pCellX = Math.abs((((lx + 32) % 0.8) + 0.8) % 0.8);
          const pCellZ = Math.abs((((lz + 32) % 0.8) + 0.8) % 0.8);
          const pJoint = 1 - smoothstep(0.012, 0.028, Math.min(pCellX, 0.8 - pCellX, pCellZ, 0.8 - pCellZ));
          cr = 233 + (grain - 0.5) * 10;
          cg = 221 + (grain - 0.5) * 9;
          cb = 199 + (grain - 0.5) * 8;
          roughnessVal = 176;
          jointMask = pJoint;
        }
      }

      // Grand 16-Point Compass-Rose & Sunburst Medallion (r <= 8.65 m)
      if (r <= 8.65) {
        if (r > 8.15) {
          // Outer dark granite ring with brass hairline borders
          const brassEdge = Math.abs(r - 8.60) < 0.045 || Math.abs(r - 8.19) < 0.045;
          if (brassEdge) {
            cr = 198;
            cg = 160;
            cb = 88;
            roughnessVal = 82;
            jointMask = 0;
            heightVal = 0.86;
          } else {
            cr = 78 + (grain - 0.5) * 12;
            cg = 77 + (grain - 0.5) * 12;
            cb = 79 + (grain - 0.5) * 12;
            roughnessVal = 124;
            const segA = Math.abs((((theta + Math.PI) / (Math.PI / 24)) % 1) - 0.5);
            jointMask = 1 - smoothstep(0.45, 0.49, 0.5 - segA);
          }
        } else if (r > 7.62) {
          // Cream limestone fret ring with radial tick inlays
          const tick = Math.abs(Math.sin(theta * 32));
          if (tick > 0.965) {
            cr = 112;
            cg = 94;
            cb = 76;
            roughnessVal = 150;
          } else {
            cr = 236 + (grain - 0.5) * 8;
            cg = 225 + (grain - 0.5) * 8;
            cb = 204 + (grain - 0.5) * 8;
            roughnessVal = 172;
          }
          jointMask = 0.1;
        } else if (r > 3.65) {
          // Radial 16-point compass sunburst rays over warm buff travertine disk
          const tNorm = (r - 3.65) / (7.62 - 3.65);
          // 8 primary rays + 8 secondary rays
          const a8 = (((theta + Math.PI) / (Math.PI / 4)) % 1 + 1) % 1;
          const dist8 = Math.abs(a8 - 0.5) * 2; // 0 at ray center, 1 between rays
          const rayWidth8 = Math.max(0.02, 0.42 * (1 - tNorm * 0.86));

          const a16 = (((theta + Math.PI + Math.PI / 8) / (Math.PI / 4)) % 1 + 1) % 1;
          const dist16 = Math.abs(a16 - 0.5) * 2;
          const rayWidth16 = Math.max(0.015, 0.30 * (1 - tNorm * 1.12));

          if (dist8 < rayWidth8) {
            // Two-tone compass point (light cream & dark charcoal halves like classic nautical rose!)
            const side = a8 < 0.5;
            if (Math.abs(dist8 - rayWidth8) < 0.035) {
              cr = 192;
              cg = 154;
              cb = 84;
              roughnessVal = 88;
            } else if (side) {
              cr = 174 + (grain - 0.5) * 12;
              cg = 108 + (grain - 0.5) * 10;
              cb = 82 + (grain - 0.5) * 10;
              roughnessVal = 138;
            } else {
              cr = 84 + (grain - 0.5) * 10;
              cg = 82 + (grain - 0.5) * 10;
              cb = 84 + (grain - 0.5) * 10;
              roughnessVal = 128;
            }
            jointMask = 0.08;
          } else if (tNorm < 0.86 && dist16 < rayWidth16) {
            // Warm ochre-sandstone secondary compass points
            cr = 196 + (grain - 0.5) * 10;
            cg = 158 + (grain - 0.5) * 10;
            cb = 114 + (grain - 0.5) * 8;
            roughnessVal = 152;
            jointMask = 0.12;
          } else {
            // Concentric fanned limestone blocks
            const ringIdx = Math.floor((r - 3.65) / 0.52);
            const rLocal = ((r - 3.65) % 0.52) / 0.52;
            const angSegs = 28 + ringIdx * 4;
            const aLocal = (((theta + Math.PI + ringIdx * 0.11) / ((Math.PI * 2) / angSegs)) % 1 + 1) % 1;
            const cJoint =
              1 -
              smoothstep(
                0.025,
                0.06,
                Math.min(rLocal, 1 - rLocal, aLocal, 1 - aLocal),
              );
            const fanTone = (hash2(ringIdx + 17, Math.floor(((theta + Math.PI) / (Math.PI * 2)) * angSegs)) - 0.5) * 10;
            cr = 230 + fanTone + (grain - 0.5) * 10;
            cg = 217 + fanTone * 0.9 + (grain - 0.5) * 9;
            cb = 194 + fanTone * 0.8 + (grain - 0.5) * 8;
            roughnessVal = 182;
            jointMask = cJoint;
          }
        } else {
          // Inner dark-granite & brass collar beneath the Clock Tower steps
          const brassInner = Math.abs(r - 3.62) < 0.05;
          cr = brassInner ? 198 : 82;
          cg = brassInner ? 160 : 80;
          cb = brassInner ? 88 : 80;
          roughnessVal = brassInner ? 84 : 132;
          jointMask = 0;
        }
      }

      // Subtle architectural contact shadow around the central tower podium & western fountain basin
      const podiumBox = Math.max(absX, absZ);
      if (podiumBox > 2.95 && podiumBox < 3.65) {
        const ao = 0.82 + 0.18 * smoothstep(3.0, 3.65, podiumBox);
        cr *= ao;
        cg *= ao;
        cb *= ao;
      }
      const westFountainDist = Math.hypot(lx + 9.25, lz);
      if (westFountainDist > 2.35 && westFountainDist < 3.05) {
        const ao = 0.85 + 0.15 * smoothstep(2.35, 3.05, westFountainDist);
        cr *= ao;
        cg *= ao;
        cb *= ao;
      }

      // Apply recessed stone mortar joints + micro speckle
      if (jointMask > 0.01) {
        const jm = jointMask * 0.34;
        cr = cr * (1 - jm) + 126 * jm;
        cg = cg * (1 - jm) + 116 * jm;
        cb = cb * (1 - jm) + 102 * jm;
        roughnessVal = Math.min(250, roughnessVal + jointMask * 45);
        heightVal -= jointMask * 0.32;
      }

      const speck = (fine - 0.5) * 5;
      const idx = (py * W + px) * 4;
      albedo[idx] = clampByte(cr + speck);
      albedo[idx + 1] = clampByte(cg + speck);
      albedo[idx + 2] = clampByte(cb + speck);
      albedo[idx + 3] = 255;

      const rByte = clampByte(roughnessVal);
      rough[idx] = rByte;
      rough[idx + 1] = rByte;
      rough[idx + 2] = rByte;
      rough[idx + 3] = 255;

      heights[py * W + px] = heightVal;
    }
  }

  // Derive tangent-space normal map from stone heightfield
  const normal = new Uint8Array(W * H * 4);
  const strength = 2.4;
  for (let py = 0; py < H; py++) {
    const ym = Math.max(0, py - 1);
    const yp = Math.min(H - 1, py + 1);
    for (let px = 0; px < W; px++) {
      const xm = Math.max(0, px - 1);
      const xp = Math.min(W - 1, px + 1);
      const dx = (heights[py * W + xp] - heights[py * W + xm]) * strength;
      const dy = (heights[yp * W + px] - heights[ym * W + px]) * strength;
      const inv = 1 / Math.hypot(dx, dy, 1);
      const idx = (py * W + px) * 4;
      normal[idx] = clampByte((-dx * inv * 0.5 + 0.5) * 255);
      normal[idx + 1] = clampByte((dy * inv * 0.5 + 0.5) * 255);
      normal[idx + 2] = clampByte((inv * 0.5 + 0.5) * 255);
      normal[idx + 3] = 255;
    }
  }

  const map = new THREE.DataTexture(albedo, W, H, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.flipY = true;
  map.anisotropy = 8;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;

  const normalMap = new THREE.DataTexture(normal, W, H, THREE.RGBAFormat);
  normalMap.flipY = true;
  normalMap.anisotropy = 4;
  normalMap.generateMipmaps = true;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.magFilter = THREE.LinearFilter;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(rough, W, H, THREE.RGBAFormat);
  roughnessMap.flipY = true;
  roughnessMap.anisotropy = 4;
  roughnessMap.generateMipmaps = true;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.magFilter = THREE.LinearFilter;
  roughnessMap.needsUpdate = true;

  return { map, normalMap, roughnessMap };
}

/** Shared tiled travertine ashlar texture for Sculpture Garden & Fountain Square. */
export function createSharedPlazaTravertineTexture(): THREE.DataTexture {
  const S = 256;
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    const row = Math.floor(y / 32);
    const stag = (row & 1) * 32;
    const cy = y % 32;
    for (let x = 0; x < S; x++) {
      const col = Math.floor((x + stag) / 64);
      const cx = (x + stag) % 64;
      const jDist = Math.min(cx, 64 - cx, cy, 32 - cy);
      const joint = 1 - smoothstep(1.2, 3.0, jDist);
      const tone = (hash2(col + 11, row + 29) - 0.5) * 16;
      const g = (fbm(x * 0.08, y * 0.08) - 0.5) * 14;
      let r = 222 + tone + g;
      let gr = 207 + tone * 0.9 + g;
      let b = 182 + tone * 0.8 + g;
      r = r * (1 - joint * 0.32) + 126 * joint * 0.32;
      gr = gr * (1 - joint * 0.32) + 116 * joint * 0.32;
      b = b * (1 - joint * 0.32) + 102 * joint * 0.32;
      const i = (y * S + x) * 4;
      data[i] = clampByte(r);
      data[i + 1] = clampByte(gr);
      data[i + 2] = clampByte(b);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = true;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 10);
  tex.anisotropy = 8;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// 2. ILLUMINATED ROMAN-NUMERAL CLOCK DIAL (512x512 Albedo + Emissive Map)
// ============================================================================

export interface ClockDialTextures {
  map: THREE.Texture;
  emissiveMap: THREE.DataTexture;
}

/** Stroke segments for crisp Roman glyph rendering even in headless environments without DOM canvas. */
const ROMAN_STROKES: Record<string, Array<[number, number, number, number]>> = {
  I: [
    [0, -0.45, 0, 0.45],
    [-0.14, -0.45, 0.14, -0.45],
    [-0.14, 0.45, 0.14, 0.45],
  ],
  V: [
    [-0.24, -0.45, 0, 0.45],
    [0.24, -0.45, 0, 0.45],
    [-0.32, -0.45, -0.14, -0.45],
    [0.14, -0.45, 0.32, -0.45],
  ],
  X: [
    [-0.25, -0.45, 0.25, 0.45],
    [0.25, -0.45, -0.25, 0.45],
    [-0.33, -0.45, -0.15, -0.45],
    [0.15, -0.45, 0.33, -0.45],
    [-0.33, 0.45, -0.15, 0.45],
    [0.15, 0.45, 0.33, 0.45],
  ],
};

function distToSegment(
  px: number,
  py: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-8) return Math.hypot(px - x0, py - y0);
  const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / len2));
  return Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy));
}

function evalRomanNumeralMask(numeral: string, lx: number, ly: number, scale: number): number {
  const chars = numeral.split("");
  const spacing = 0.56 * scale;
  const startX = -((chars.length - 1) * spacing) / 2;
  let minD = 1e9;
  for (let ci = 0; ci < chars.length; ci++) {
    const strokes = ROMAN_STROKES[chars[ci]];
    if (!strokes) continue;
    const cx = (lx - (startX + ci * spacing)) / scale;
    const cy = ly / scale;
    for (const [x0, y0, x1, y1] of strokes) {
      const d = distToSegment(cx, cy, x0, y0, x1, y1);
      if (d < minD) minD = d;
    }
  }
  return 1 - smoothstep(0.068, 0.115, minD);
}

const ROMAN_HOURS = [
  "XII",
  "I",
  "II",
  "III",
  "IV",
  "V",
  "VI",
  "VII",
  "VIII",
  "IX",
  "X",
  "XI",
];

/**
 * High-contrast horological tower dial with:
 * - Warm guilloche ivory face & outer railway 60-minute chapter ring
 * - Radial serif Roman numerals (XII..XI)
 * - Inner gilded bronze sunburst rose filigree
 * - Matching backlit night-illumination emissiveMap (numerals & hands stay dark silhouettes!)
 */
export function createClockDialTextures(): ClockDialTextures {
  const S = 512;
  const albedo = new Uint8Array(S * S * 4);
  const emissive = new Uint8Array(S * S * 4);
  const half = S * 0.5;

  // Precompute rotated numeral centers (bottom arc IV..VIII flipped upright so every numeral reads cleanly from the plaza)
  const hourDefs = ROMAN_HOURS.map((label, h) => {
    const ang = (h / 12) * Math.PI * 2 - Math.PI / 2;
    const rot = h >= 4 && h <= 8 ? ang - Math.PI / 2 : ang + Math.PI / 2;
    return {
      label,
      cx: Math.cos(ang) * 0.675,
      cy: Math.sin(ang) * 0.675,
      cosR: Math.cos(rot),
      sinR: Math.sin(rot),
    };
  });

  for (let py = 0; py < S; py++) {
    // Flip Y so +12 o'clock is at top of UV
    const ny = (half - (py + 0.5)) / half;
    for (let px = 0; px < S; px++) {
      const nx = (px + 0.5 - half) / half;
      const r = Math.hypot(nx, ny);
      const ang = Math.atan2(-ny, nx); // screen-like angle where -PI/2 is 12 o'clock

      // Warm backlit milk-glass / porcelain ivory dial base
      const vignette = 1 - 0.14 * smoothstep(0.45, 0.98, r);
      const guilloche = Math.sin(r * 120) * Math.cos(ang * 24) * 3.5;
      let cr = (249 + guilloche) * vignette;
      let cg = (242 + guilloche * 0.9) * vignette;
      let cb = (224 + guilloche * 0.7) * vignette;
      let em = r < 0.94 ? (0.94 - 0.16 * r * r) : 0.08;

      // Outer bronze chapter ring & railway minute track
      if (r > 0.925) {
        cr = 44;
        cg = 39;
        cb = 34;
        em = 0.02;
      } else if (Math.abs(r - 0.905) < 0.011 || Math.abs(r - 0.825) < 0.008) {
        cr = 42;
        cg = 36;
        cb = 30;
        em = 0.06;
      } else if (r > 0.825 && r < 0.905) {
        // 60 minute ticks + 12 gilded cabochon markers
        const m60 = (((ang + Math.PI) / ((Math.PI * 2) / 60)) % 1 + 1) % 1;
        const m12 = (((ang + Math.PI) / ((Math.PI * 2) / 12)) % 1 + 1) % 1;
        const d12 = Math.abs(m12 - 0.5) * ((Math.PI * 2 * r) / 12);
        const d60 = Math.abs(m60 - 0.5) * ((Math.PI * 2 * r) / 60);
        if (d12 < 0.017) {
          // Major hour marker bar with gold center
          cr = d12 < 0.008 ? 196 : 36;
          cg = d12 < 0.008 ? 154 : 31;
          cb = d12 < 0.008 ? 76 : 27;
          em = 0.05;
        } else if (d60 < 0.0075 && r > 0.845) {
          cr = 48;
          cg = 42;
          cb = 36;
          em = 0.08;
        }
      }

      // Inner decorative ring & gilded bronze sun-medallion filigree
      if (Math.abs(r - 0.515) < 0.008 || Math.abs(r - 0.485) < 0.005) {
        cr = 172;
        cg = 132;
        cb = 68;
        em *= 0.35;
      } else if (r < 0.485 && r > 0.11) {
        const star = Math.abs(Math.sin(ang * 12));
        const starR = 0.16 + 0.25 * Math.pow(star, 1.8);
        if (Math.abs(r - starR) < 0.011 || (r < 0.26 && Math.abs(Math.sin(ang * 8)) > 0.95)) {
          cr = 188;
          cg = 148;
          cb = 80;
          em *= 0.45;
        }
      } else if (r <= 0.11) {
        cr = 164;
        cg = 126;
        cb = 62;
        em = 0.08;
      }

      // Crisp dark-charcoal Roman numerals (XII .. XI)
      if (r > 0.51 && r < 0.83) {
        // Screen-space coordinates where +Y is down for upright strokes
        const sx = nx;
        const sy = -ny;
        for (let h = 0; h < 12; h++) {
          const hd = hourDefs[h];
          const dx = sx - hd.cx;
          const dy = sy - hd.cy;
          if (dx * dx + dy * dy > 0.065) continue;
          const rx = dx * hd.cosR + dy * hd.sinR;
          const ry = -dx * hd.sinR + dy * hd.cosR;
          const mask = evalRomanNumeralMask(hd.label, rx, ry, 0.175);
          if (mask > 0.01) {
            cr = cr * (1 - mask) + 28 * mask;
            cg = cg * (1 - mask) + 25 * mask;
            cb = cb * (1 - mask) + 24 * mask;
            em *= 1 - mask * 0.92;
          }
        }
      }

      const idx = (py * S + px) * 4;
      albedo[idx] = clampByte(cr);
      albedo[idx + 1] = clampByte(cg);
      albedo[idx + 2] = clampByte(cb);
      albedo[idx + 3] = 255;

      // Warm amber-ivory milk-glass backlight for dusk/night
      emissive[idx] = clampByte(em * 255);
      emissive[idx + 1] = clampByte(em * 224);
      emissive[idx + 2] = clampByte(em * 168);
      emissive[idx + 3] = 255;
    }
  }

  const map = new THREE.DataTexture(albedo, S, S, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.flipY = true;
  map.anisotropy = 8;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.needsUpdate = true;

  const emissiveMap = new THREE.DataTexture(emissive, S, S, THREE.RGBAFormat);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.flipY = true;
  emissiveMap.generateMipmaps = true;
  emissiveMap.minFilter = THREE.LinearMipmapLinearFilter;
  emissiveMap.needsUpdate = true;

  return { map, emissiveMap };
}

/** Striped terracotta-and-cream canvas parasol texture + bronze civic plaque texture. */
export function createStripedParasolTexture(): THREE.DataTexture {
  const S = 256;
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    const v = y / S;
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const stripe = Math.floor(u * 16) % 2 === 0;
      const weave = (hash2(x, y) - 0.5) * 8;
      // Warm gold fringe trim near outer rim (v near 0)
      const rim = v < 0.055;
      let r = rim ? 204 : stripe ? 196 : 244;
      let g = rim ? 164 : stripe ? 92 : 235;
      let b = rim ? 88 : stripe ? 64 : 214;
      r += weave;
      g += weave;
      b += weave;
      const i = (y * S + x) * 4;
      data[i] = clampByte(r);
      data[i + 1] = clampByte(g);
      data[i + 2] = clampByte(b);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = true;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function createCivicPlaqueTexture(title: string, subtitle: string): THREE.Texture {
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 192;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#241e19";
      ctx.fillRect(0, 0, 512, 192);
      ctx.strokeStyle = "#c9a45c";
      ctx.lineWidth = 6;
      ctx.strokeRect(12, 12, 488, 168);
      ctx.lineWidth = 2;
      ctx.strokeRect(22, 22, 468, 148);
      ctx.fillStyle = "#e8c982";
      ctx.font = "700 34px Georgia, serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(title, 256, 80);
      ctx.fillStyle = "#cdb07a";
      ctx.font = "600 18px Georgia, serif";
      ctx.fillText(subtitle, 256, 128);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      return tex;
    }
  }
  // Pure pixel fallback for Node tests / headless renders
  const W = 256;
  const H = 96;
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const border =
        x === 6 || x === W - 7 || y === 6 || y === H - 7 ||
        ((x > 28 && x < W - 28) && (y === 40 || y === 42 || y === 58));
      const i = (y * W + x) * 4;
      data[i] = border ? 204 : 38;
      data[i + 1] = border ? 166 : 31;
      data[i + 2] = border ? 94 : 26;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = true;
  tex.needsUpdate = true;
  return tex;
}

/** Animated shimmering turquoise pool water texture. */
export function createFountainWaterTexture(): THREE.DataTexture {
  const S = 256;
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const nx = (x / S - 0.5) * 2;
      const ny = (y / S - 0.5) * 2;
      const r = Math.hypot(nx, ny);
      const ripple = Math.sin(r * 28) * 0.5 + 0.5;
      const caustic = fbm(x * 0.07, y * 0.07);
      const highlight = Math.pow(Math.max(0, caustic * 0.7 + ripple * 0.3), 2.2);
      const i = (y * S + x) * 4;
      data[i] = clampByte(46 + highlight * 145);
      data[i + 1] = clampByte(142 + highlight * 96);
      data[i + 2] = clampByte(168 + highlight * 76);
      data[i + 3] = 232;
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = true;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Soft radial warm glow sprite texture for evening ground lamp pools. */
export function createWarmLightPoolTexture(): THREE.DataTexture {
  const S = 128;
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (x + 0.5 - S / 2) / (S / 2);
      const dy = (y + 0.5 - S / 2) / (S / 2);
      const d = Math.min(1, Math.hypot(dx, dy));
      const a = Math.pow(1 - d, 2.4);
      const i = (y * S + x) * 4;
      data[i] = 255;
      data[i + 1] = 214;
      data[i + 2] = 142;
      data[i + 3] = clampByte(a * 175);
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = true;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// 3. MERGED ARCHITECTURAL GEOMETRY SUITE FOR CLOCK SQUARE
// ============================================================================

export interface ClockSquareArchitectureMeshes {
  /** Warm cream limestone & travertine masonry (tower pilasters/arches, belvedere columns/balustrade, planters, piers) */
  limestone: THREE.BufferGeometry;
  /** Honed charcoal/basalt granite steps, rusticated quoins, curbs, thresholds & plinth moldings */
  darkGranite: THREE.BufferGeometry;
  /** Patinated architectural bronze & verdigris copper (bell, bezels, plaques, fountain spout, kiosk roof, finials) */
  bronze: THREE.BufferGeometry;
  /** Verdigris-patinated octagonal campanile dome & kiosk cupola panels */
  copperDome: THREE.BufferGeometry;
  /** Forged charcoal wrought-iron (portal doors/grille, belfry rails, lampposts, bench frames, bollards, café chairs) */
  wroughtIron: THREE.BufferGeometry;
  /** Warm oiled teak & cedar wood (pergola rafters, multi-slat bench seats/backs, kiosk joinery) */
  warmWood: THREE.BufferGeometry;
  /** Glowing frosted lantern glass globes, tower carriage sconces, belfry beacon & kiosk warm counter window */
  lanternGlass: THREE.BufferGeometry;
  /** Rich garden soil beds inside planters */
  planterSoil: THREE.BufferGeometry;
  /** Sculpted 3D clock hand geometries (centered at pivot origin, pointing +Y at 12 o'clock) */
  hourHand: THREE.BufferGeometry;
  minuteHand: THREE.BufferGeometry;
}

function createClockHandGeometry(length: number, width: number, tailLength: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Tapered shaft
  addBox(parts, width, length * 0.76, 0.032, 0, length * 0.38, 0);
  // Breguet / spade pointer tip
  addCyl(parts, width * 1.45, width * 1.45, 0.034, 12, 0, length * 0.72, 0, Math.PI / 2, 0, 0);
  addBox(parts, width * 0.62, length * 0.28, 0.032, 0, length * 0.86, 0);
  // Counterweight tail
  addBox(parts, width * 0.85, tailLength, 0.03, 0, -tailLength * 0.5, 0);
  addCyl(parts, width * 1.15, width * 1.15, 0.034, 10, 0, -tailLength, 0, Math.PI / 2, 0, 0);
  return finalizeBucket(parts);
}

/** Appends one sculpted slatted park bench (length 2.15 m along Z when rotY = 0, facing +X). */
function appendParkBench(
  iron: THREE.BufferGeometry[],
  wood: THREE.BufferGeometry[],
  cx: number,
  cz: number,
  rotY: number,
): void {
  const m = matTRS(cx, 0.035, cz, 0, rotY, 0);
  const put = (
    bucket: THREE.BufferGeometry[],
    w: number,
    h: number,
    d: number,
    lx: number,
    ly: number,
    lz: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => {
    pushTransformed(bucket, new THREE.BoxGeometry(w, h, d), m.clone().multiply(matTRS(lx, ly, lz, rx, ry, rz)));
  };

  // Three cast-iron scrolled leg & armrest frames (left, center, right)
  for (const lz of [-0.88, 0, 0.88]) {
    put(iron, 0.055, 0.42, 0.06, 0.2, 0.21, lz, 0, 0, -0.08);
    put(iron, 0.055, 0.44, 0.06, -0.2, 0.22, lz, 0, 0, 0.08);
    put(iron, 0.54, 0.045, 0.06, 0.0, 0.42, lz);
    put(iron, 0.05, 0.48, 0.055, -0.24, 0.64, lz, 0, 0, 0.18);
    // Armrest loop on outer + center frames
    put(iron, 0.46, 0.04, 0.05, 0.01, 0.61, lz);
    put(iron, 0.045, 0.18, 0.05, 0.22, 0.51, lz);
  }
  // Under-seat iron stretcher bar
  put(iron, 0.045, 0.045, 1.84, 0, 0.22, 0);

  // 5 contoured teak seat slats
  for (let s = 0; s < 5; s++) {
    const lx = -0.18 + s * 0.095;
    const curveY = 0.455 + Math.sin((s / 4) * Math.PI) * 0.012;
    put(wood, 0.076, 0.034, 2.08, lx, curveY, 0);
  }
  // 4 angled teak backrest slats
  for (let b = 0; b < 4; b++) {
    const t = b / 3;
    const lx = -0.215 - t * 0.072;
    const ly = 0.55 + t * 0.30;
    put(wood, 0.032, 0.072, 2.08, lx, ly, 0, 0, 0, 0.2);
  }
}

/** Appends a fluted twin-arm heritage cast-iron lamppost with glowing lantern globes. */
function appendHeritageLamppost(
  iron: THREE.BufferGeometry[],
  bronze: THREE.BufferGeometry[],
  glass: THREE.BufferGeometry[],
  cx: number,
  cz: number,
  rotY = 0,
): void {
  const y0 = 0.035;
  addCyl(iron, 0.26, 0.32, 0.22, 8, cx, y0 + 0.11, cz);
  addCyl(iron, 0.18, 0.25, 0.52, 8, cx, y0 + 0.48, cz);
  addCyl(bronze, 0.2, 0.2, 0.07, 10, cx, y0 + 0.76, cz);
  addCyl(iron, 0.072, 0.13, 3.05, 10, cx, y0 + 2.28, cz);
  addCyl(bronze, 0.11, 0.09, 0.12, 10, cx, y0 + 3.82, cz);
  // Central finial spire
  addCyl(iron, 0.02, 0.065, 0.42, 8, cx, y0 + 4.08, cz);
  addSphere(bronze, 0.055, 8, 6, cx, y0 + 4.31, cz);

  // Twin scrolled cross-arms + hexagonal glass globes
  const cosR = Math.cos(rotY);
  const sinR = Math.sin(rotY);
  for (const side of [-1, 1]) {
    const off = side * 0.56;
    const lx = cx + cosR * off;
    const lz = cz - sinR * off;
    addBox(iron, 1.16, 0.055, 0.055, cx, y0 + 3.76, cz, 0, rotY, 0);
    // Decorative S-scroll brace
    addBox(
      iron,
      0.52,
      0.04,
      0.04,
      cx + cosR * (side * 0.28),
      y0 + 3.56,
      cz - sinR * (side * 0.28),
      0,
      rotY,
      side * 0.58,
    );
    // Lantern cradle, warm frosted glass globe, and bronze pagoda cap
    addCyl(bronze, 0.11, 0.06, 0.09, 8, lx, y0 + 3.83, lz);
    addCyl(glass, 0.175, 0.125, 0.34, 8, lx, y0 + 4.04, lz);
    addCyl(iron, 0.03, 0.21, 0.14, 8, lx, y0 + 4.28, lz);
    addSphere(bronze, 0.035, 6, 5, lx, y0 + 4.37, lz);
  }
}

/**
 * Builds the entire static architectural masonry & streetscape suite for Clock Square (`24m x 32m`).
 * Merging by material collapses 600+ carved stone/iron/bronze/wood parts into 7 draw calls!
 */
export function buildClockSquareArchitecture(): ClockSquareArchitectureMeshes {
  const limestone: THREE.BufferGeometry[] = [];
  const darkGranite: THREE.BufferGeometry[] = [];
  const bronze: THREE.BufferGeometry[] = [];
  const copperDome: THREE.BufferGeometry[] = [];
  const wroughtIron: THREE.BufferGeometry[] = [];
  const warmWood: THREE.BufferGeometry[] = [];
  const lanternGlass: THREE.BufferGeometry[] = [];
  const planterSoil: THREE.BufferGeometry[] = [];

  // --------------------------------------------------------------------------
  // A. SLOPED BOULEVARD THRESHOLD APRON & PLAZA CURB SKIRTS
  // Bridges local x = +12.0 (y = 0.035) cleanly up to boulevard sidewalk x = +14.22 (y = 0.149)
  // --------------------------------------------------------------------------
  addBox(darkGranite, 24.08, 0.08, 32.08, 0, -0.006, 0);
  {
    const dx = 2.24;
    const dy = 0.148 - 0.035;
    const rampLen = Math.hypot(dx, dy);
    const tilt = Math.atan2(dy, dx);
    addBox(limestone, rampLen, 0.09, 31.4, 13.11, 0.091 - 0.044, 0, 0, 0, tilt);
    // Dark granite border headers & inlaid bronze threshold strips on the ramp
    addBox(darkGranite, 0.24, 0.095, 31.6, 12.08, 0.039 - 0.044, 0, 0, 0, tilt);
    addBox(darkGranite, 0.24, 0.095, 31.6, 14.12, 0.144 - 0.044, 0, 0, 0, tilt);
    addBox(bronze, 0.055, 0.098, 10.4, 12.24, 0.048 - 0.044, 0, 0, 0, tilt);
    addBox(bronze, 0.055, 0.098, 10.4, 13.96, 0.136 - 0.044, 0, 0, 0, tilt);
  }

  // Low sculpted stone garden curbs, classical corner balustrade returns & floral troughs along North/South flanks
  for (const sz of [-1, 1]) {
    const zCurb = sz * 15.74;
    addBox(darkGranite, 22.8, 0.20, 0.44, -0.2, 0.135, zCurb);
    addBox(limestone, 22.9, 0.07, 0.52, -0.2, 0.265, zCurb);
    // Classical corner balustrade wings tying West Belvedere (-11.48) and East Entrance Piers (+11.35) into the flanks
    for (const [xStart, xEnd] of [
      [-11.48, -6.2],
      [6.2, 11.35],
    ] as const) {
      const span = xEnd - xStart;
      const midX = 0.5 * (xStart + xEnd);
      addBox(limestone, span, 0.10, 0.44, midX, 0.34, sz * 15.58);
      addBox(limestone, span + 0.08, 0.12, 0.48, midX, 1.02, sz * 15.58);
      for (let bx = xStart + 0.48; bx <= xEnd - 0.42; bx += 0.54) {
        addCyl(limestone, 0.06, 0.078, 0.58, 8, bx, 0.67, sz * 15.58);
      }
      const pierX = xStart < 0 ? xEnd : xStart;
      addBox(limestone, 0.62, 1.12, 0.62, pierX, 0.595, sz * 15.58);
      addBox(darkGranite, 0.72, 0.10, 0.72, pierX, 1.20, sz * 15.58);
      addSphere(limestone, 0.15, 8, 6, pierX, 1.38, sz * 15.58, 1, 1.15, 1);
    }
    // Low travertine floral trough planter in the central flank bay (x = -1.3, z = +-15.08)
    addBox(darkGranite, 4.4, 0.14, 0.96, -1.3, 0.105, sz * 15.08);
    addBox(limestone, 4.24, 0.32, 0.84, -1.3, 0.33, sz * 15.08);
    addBox(limestone, 4.46, 0.08, 1.02, -1.3, 0.52, sz * 15.08);
    addBox(planterSoil, 3.96, 0.08, 0.64, -1.3, 0.50, sz * 15.08);
  }

  // --------------------------------------------------------------------------
  // B. MONUMENTAL CIVIC CAMPANILE / CLOCK TOWER (Center 0, 0, height 29.65m)
  // --------------------------------------------------------------------------
  // 1. 3-tier chamfered dark-granite & travertine stepped podium (within +-3.10m so all pigeons stay clear)
  addBox(darkGranite, 6.20, 0.13, 6.20, 0, 0.10, 0);
  addBox(limestone, 5.68, 0.13, 5.68, 0, 0.23, 0);
  addBox(darkGranite, 5.18, 0.14, 5.18, 0, 0.365, 0);
  // 4 corner podium piers with bronze architectural uplight sconces
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(limestone, 0.92, 0.72, 0.92, sx * 2.38, 0.76, sz * 2.38);
      addBox(darkGranite, 1.02, 0.10, 1.02, sx * 2.38, 1.16, sz * 2.38);
      addCyl(bronze, 0.14, 0.18, 0.14, 8, sx * 2.38, 1.28, sz * 2.38);
      addSphere(lanternGlass, 0.11, 8, 6, sx * 2.38, 1.38, sz * 2.38, 1, 0.7, 1);
    }
  }

  // 2. Rusticated limestone pedestal base (y = 0.43 .. 4.35m)
  addBox(darkGranite, 4.92, 0.34, 4.92, 0, 0.60, 0);
  for (let c = 0; c < 6; c++) {
    const cy = 0.98 + c * 0.52;
    const w = c % 2 === 0 ? 4.74 : 4.64;
    addBox(limestone, w, 0.46, w, 0, cy, 0);
  }
  // Projecting pedestal dado cornice (y = 3.92 .. 4.36m)
  addBox(darkGranite, 4.98, 0.14, 4.98, 0, 3.96, 0);
  addBox(limestone, 5.26, 0.22, 5.26, 0, 4.14, 0);
  addBox(darkGranite, 5.04, 0.10, 5.04, 0, 4.30, 0);

  // 3. Sculpted Deep-Recessed East Boulevard Arched Portal (+X face, facing the avenue!)
  // Left & right jamb piers + upper spandrel leaving a shadow-casting doorway reveal in z = [-0.82, +0.82]
  for (const sz of [-1.14, 1.14]) {
    addBox(limestone, 0.44, 3.44, 0.64, 2.54, 2.15, sz);
  }
  addBox(limestone, 0.44, 0.46, 2.92, 2.54, 3.74, 0);
  // Twin fluted portal columns + capitals + plinths
  for (const sz of [-1.06, 1.06]) {
    addBox(darkGranite, 0.42, 0.34, 0.42, 2.78, 0.60, sz);
    addCyl(limestone, 0.155, 0.18, 2.06, 12, 2.78, 1.80, sz);
    addBox(limestone, 0.40, 0.18, 0.40, 2.78, 2.91, sz);
  }
  // 3D Semicircular stone archivolt & portal cornice hood
  addStoneArch(limestone, 0.84, 0.28, 0.44, 11, 2.68, 2.68, 0, Math.PI / 2, true);
  addBox(darkGranite, 0.54, 0.14, 3.04, 2.74, 3.96, 0);
  // Recessed wrought-iron doorway surround + carved walnut double doors + brass ring handles
  addBox(wroughtIron, 0.12, 2.26, 1.66, 2.40, 1.56, 0);
  for (const sz of [-0.40, 0.40]) {
    addBox(warmWood, 0.10, 2.16, 0.74, 2.45, 1.52, sz);
    // Raised upper & lower door panels
    addBox(warmWood, 0.04, 0.76, 0.50, 2.51, 2.02, sz);
    addBox(warmWood, 0.04, 0.78, 0.50, 2.51, 1.04, sz);
  }
  addBox(bronze, 0.05, 2.16, 0.05, 2.52, 1.52, 0);
  addCyl(bronze, 0.055, 0.055, 0.04, 10, 2.54, 1.46, -0.13, 0, 0, Math.PI / 2);
  addCyl(bronze, 0.055, 0.055, 0.04, 10, 2.54, 1.46, 0.13, 0, 0, Math.PI / 2);
  // Dark wrought-iron semicircular fanlight backing + radial gilded bronze transom bars
  addCyl(wroughtIron, 0.82, 0.82, 0.10, 18, 2.42, 2.68, 0, 0, 0, Math.PI / 2);
  addBox(bronze, 0.06, 0.07, 1.66, 2.48, 2.68, 0);
  for (let rIdx = 0; rIdx < 5; rIdx++) {
    const ra = -Math.PI * 0.42 + (rIdx / 4) * Math.PI * 0.84;
    addBox(
      bronze,
      0.04,
      0.76,
      0.035,
      2.49,
      2.68 + Math.cos(ra) * 0.38,
      Math.sin(ra) * 0.38,
      ra,
      0,
      0,
    );
  }
  // Twin glowing carriage sconces flanking the East Portal
  for (const sz of [-1.42, 1.42]) {
    addBox(wroughtIron, 0.28, 0.06, 0.06, 2.62, 2.48, sz);
    addCyl(bronze, 0.12, 0.08, 0.08, 6, 2.76, 2.44, sz);
    addCyl(lanternGlass, 0.12, 0.09, 0.26, 6, 2.76, 2.61, sz);
    addCyl(wroughtIron, 0.02, 0.15, 0.12, 6, 2.76, 2.80, sz);
  }
  // Molded bronze relief frames on North, South & West pedestal faces
  for (const [fx, fz, ry] of [
    [-2.40, 0, -Math.PI / 2],
    [0, 2.40, 0],
    [0, -2.40, Math.PI],
  ] as const) {
    addBox(limestone, 2.18, 1.24, 0.14, fx, 2.35, fz, 0, ry, 0);
    addBox(bronze, 1.88, 0.94, 0.18, fx, 2.35, fz, 0, ry, 0);
  }

  // 4. Articulated Campanile Shaft (y = 4.36 .. 17.40m) wrapping Monument(4.36, 16.0, 4.36)
  // Alternating rusticated corner quoins climbing all 4 corners
  for (let q = 0; q < 22; q++) {
    const qy = 4.58 + q * 0.55;
    const even = q % 2 === 0;
    const lx = even ? 0.68 : 0.44;
    const lz = even ? 0.44 : 0.68;
    const bucket = even ? limestone : darkGranite;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(bucket, lx, 0.46, lz, sx * (2.22 - lx * 0.32), qy, sz * (2.22 - lz * 0.32));
      }
    }
  }
  // Paired vertical stone pilasters + recessed arched lancet louvre windows on all 4 shaft faces
  for (let side = 0; side < 4; side++) {
    const ry = (side * Math.PI) / 2;
    const cosR = Math.cos(ry);
    const sinR = Math.sin(ry);
    const faceM = matTRS(0, 0, 0, 0, ry, 0);
    for (const off of [-0.94, 0.94]) {
      pushTransformed(
        limestone,
        new THREE.BoxGeometry(0.28, 12.15, 0.16),
        faceM.clone().multiply(matTRS(off, 10.52, 2.22)),
      );
    }
    // Two vertical tiers of arched belfry-shaft lancet openings with bronze louvres & corbel sills
    for (const wy of [6.95, 11.15, 14.75]) {
      const lH = wy > 13 ? 1.55 : 2.05;
      pushTransformed(
        limestone,
        new THREE.BoxGeometry(1.16, 0.14, 0.28),
        faceM.clone().multiply(matTRS(0, wy - lH / 2 - 0.07, 2.26)),
      );
      pushTransformed(
        wroughtIron,
        new THREE.BoxGeometry(0.84, lH, 0.12),
        faceM.clone().multiply(matTRS(0, wy, 2.20)),
      );
      for (let sl = -2; sl <= 2; sl++) {
        pushTransformed(
          bronze,
          new THREE.BoxGeometry(0.78, 0.05, 0.16),
          faceM.clone().multiply(matTRS(0, wy + sl * 0.28, 2.23, 0.35, 0, 0)),
        );
      }
      addStoneArch(
        limestone,
        0.42,
        0.18,
        0.24,
        7,
        sinR * 2.24,
        wy + lH / 2,
        cosR * 2.24,
        ry,
        true,
      );
    }
  }
  // Intermediate molded stone belt courses (y = 8.95m & 13.05m)
  for (const by of [8.95, 13.05]) {
    addBox(limestone, 4.74, 0.18, 4.74, 0, by, 0);
    addBox(darkGranite, 4.62, 0.09, 4.62, 0, by - 0.13, 0);
  }

  // Grand Corbelled Gallery Cornice with 7 stone brackets per side (y = 16.55 .. 17.45m)
  addBox(darkGranite, 4.74, 0.16, 4.74, 0, 16.62, 0);
  for (let side = 0; side < 4; side++) {
    const ry = (side * Math.PI) / 2;
    const m = matTRS(0, 0, 0, 0, ry, 0);
    for (let k = -3; k <= 3; k++) {
      pushTransformed(
        limestone,
        new THREE.BoxGeometry(0.22, 0.42, 0.38),
        m.clone().multiply(matTRS(k * 0.66, 16.92, 2.44)),
      );
      pushTransformed(
        darkGranite,
        new THREE.BoxGeometry(0.18, 0.20, 0.24),
        m.clone().multiply(matTRS(k * 0.66, 16.66, 2.34)),
      );
    }
  }
  addBox(limestone, 5.42, 0.24, 5.42, 0, 17.24, 0);
  addBox(darkGranite, 5.56, 0.12, 5.56, 0, 17.42, 0);

  // 5. 4-Sided Illuminated Horological Clock Chamber (y = 17.48 .. 21.42m)
  addBox(limestone, 4.66, 3.68, 4.66, 0, 19.32, 0);
  // 8 corner colonnettes framing all 4 clock faces
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(darkGranite, 0.56, 0.24, 0.56, sx * 2.18, 17.60, sz * 2.18);
      addCyl(limestone, 0.18, 0.21, 3.12, 12, sx * 2.18, 19.28, sz * 2.18);
      addBox(limestone, 0.54, 0.24, 0.54, sx * 2.18, 20.96, sz * 2.18);
    }
  }
  // 3D Stone Ocular Moldings + Stepped Bronze & Iron Bezels on all 4 clock faces (center y = 19.34m, r = 1.28m)
  for (let side = 0; side < 4; side++) {
    const ry = (side * Math.PI) / 2;
    const m = matTRS(0, 19.34, 0, 0, ry, 0);
    // 24-segment circular stone collar + bronze bezel ring around dial at z = +2.35
    for (let seg = 0; seg < 24; seg++) {
      const a = ((seg + 0.5) / 24) * Math.PI * 2;
      const cx = Math.cos(a);
      const cy = Math.sin(a);
      pushTransformed(
        limestone,
        new THREE.BoxGeometry(0.42, 0.18, 0.18),
        m.clone().multiply(matTRS(cx * 1.44, cy * 1.44, 2.36, 0, 0, a - Math.PI / 2)),
      );
      pushTransformed(
        bronze,
        new THREE.BoxGeometry(0.36, 0.11, 0.16),
        m.clone().multiply(matTRS(cx * 1.31, cy * 1.31, 2.41, 0, 0, a - Math.PI / 2)),
      );
    }
    // Arched stone pediment hood over each clock dial
    addStoneArch(
      darkGranite,
      1.48,
      0.14,
      0.24,
      9,
      Math.sin(ry) * 2.38,
      19.34,
      Math.cos(ry) * 2.38,
      ry,
      true,
    );
  }
  // Clock stage upper cornice (y = 21.12 .. 21.52m)
  addBox(darkGranite, 5.04, 0.14, 5.04, 0, 21.18, 0);
  addBox(limestone, 5.32, 0.22, 5.32, 0, 21.36, 0);
  addBox(darkGranite, 4.46, 0.12, 4.46, 0, 21.52, 0);

  // 6. Open 4-Sided Arched Bell Loggia / Belfry + Hanging Cast-Bronze Bell (y = 21.58 .. 25.45m)
  // Floor deck of open belfry
  addBox(darkGranite, 3.96, 0.16, 3.96, 0, 21.64, 0);
  // 4 L-shaped stone corner piers + twin inner arch columns
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(limestone, 0.66, 3.55, 0.66, sx * 1.56, 23.48, sz * 1.56);
      addBox(darkGranite, 0.76, 0.18, 0.76, sx * 1.56, 23.72, sz * 1.56);
    }
  }
  for (let side = 0; side < 4; side++) {
    const ry = (side * Math.PI) / 2;
    const sinR = Math.sin(ry);
    const cosR = Math.cos(ry);
    const m = matTRS(0, 0, 0, 0, ry, 0);

    // Belfry stone balustrade & balusters across the open arch bay (span 2.18m)
    pushTransformed(
      limestone,
      new THREE.BoxGeometry(2.44, 0.12, 0.34),
      m.clone().multiply(matTRS(0, 22.36, 1.56)),
    );
    for (let b = -4; b <= 4; b++) {
      pushTransformed(
        limestone,
        new THREE.CylinderGeometry(0.055, 0.07, 0.62, 8),
        m.clone().multiply(matTRS(b * 0.24, 22.01, 1.56)),
      );
    }
    // Paired inner colonnettes supporting the open belfry arch (springing at y = 23.72m, innerRadius = 0.96m)
    for (const cx of [-1.06, 1.06]) {
      pushTransformed(
        limestone,
        new THREE.CylinderGeometry(0.13, 0.15, 1.98, 10),
        m.clone().multiply(matTRS(cx, 22.73, 1.56)),
      );
    }
    addStoneArch(
      limestone,
      0.95,
      0.28,
      0.58,
      11,
      sinR * 1.56,
      23.72,
      cosR * 1.56,
      ry,
      true,
    );
    // Spandrel wall infill corners above the arch up to y = 25.25m
    for (const sx of [-1.22, 1.22]) {
      pushTransformed(
        limestone,
        new THREE.BoxGeometry(0.68, 0.92, 0.54),
        m.clone().multiply(matTRS(sx, 24.78, 1.56)),
      );
    }
    pushTransformed(
      limestone,
      new THREE.BoxGeometry(3.78, 0.28, 0.62),
      m.clone().multiply(matTRS(0, 25.14, 1.56)),
    );
  }
  // Belfry ceiling & overhanging entablature cornice (y = 25.26 .. 25.72m)
  addBox(darkGranite, 4.18, 0.16, 4.18, 0, 25.34, 0);
  addBox(limestone, 4.42, 0.22, 4.42, 0, 25.52, 0);

  // Suspended Cast-Bronze Civic Bell inside the open belfry (y = 22.65 .. 24.55m)
  addBox(warmWood, 2.75, 0.24, 0.28, 0, 24.62, 0);
  addBox(wroughtIron, 0.72, 0.34, 0.34, 0, 24.42, 0);
  {
    const bellPts = [
      new THREE.Vector2(0.0, 1.18),
      new THREE.Vector2(0.26, 1.16),
      new THREE.Vector2(0.34, 0.96),
      new THREE.Vector2(0.40, 0.56),
      new THREE.Vector2(0.52, 0.24),
      new THREE.Vector2(0.72, 0.04),
      new THREE.Vector2(0.74, 0.0),
      new THREE.Vector2(0.64, 0.0),
      new THREE.Vector2(0.44, 0.24),
      new THREE.Vector2(0.32, 0.92),
      new THREE.Vector2(0.0, 1.02),
    ];
    pushTransformed(
      bronze,
      new THREE.LatheGeometry(bellPts, 20),
      matTRS(0, 23.08, 0),
    );
    // Bell clapper + warm upward belfry lantern beacon
    addCyl(wroughtIron, 0.035, 0.035, 0.85, 8, 0, 23.35, 0);
    addSphere(bronze, 0.13, 10, 8, 0, 22.92, 0);
    addCyl(lanternGlass, 0.18, 0.22, 0.16, 8, 0, 21.80, 0);
  }

  // 7. Octagonal Verdigris-Copper Dome, Lantern Cupola & Bronze Weathervane (y = 25.63 .. 29.65m)
  addCyl(limestone, 1.88, 1.98, 0.38, 8, 0, 25.82, 0, 0, Math.PI / 8, 0);
  addCyl(darkGranite, 1.96, 1.90, 0.14, 8, 0, 26.06, 0, 0, Math.PI / 8, 0);
  {
    const domePts = [
      new THREE.Vector2(1.88, 0.0),
      new THREE.Vector2(1.86, 0.34),
      new THREE.Vector2(1.70, 0.78),
      new THREE.Vector2(1.36, 1.24),
      new THREE.Vector2(0.88, 1.58),
      new THREE.Vector2(0.52, 1.78),
    ];
    pushTransformed(
      copperDome,
      new THREE.LatheGeometry(domePts, 8),
      matTRS(0, 26.12, 0, 0, Math.PI / 8, 0),
    );
    // 8 curved raised bronze ribs following every octagonal ridge of the dome from drum to lantern
    for (let rIdx = 0; rIdx < 8; rIdx++) {
      const ra = (rIdx * Math.PI) / 4 + Math.PI / 8;
      const m = matTRS(0, 26.12, 0, 0, ra, 0);
      for (let sIdx = 0; sIdx < domePts.length - 1; sIdx++) {
        const p0 = domePts[sIdx];
        const p1 = domePts[sIdx + 1];
        // In Three.js LatheGeometry, vertex angle theta maps to (-sin(theta) * r, y, cos(theta) * r), so theta = 0 is +X!
        // With matTRS(..., ry = ra), local +X aligns with radial ridge ra when ra = k * PI/4 + PI/8.
        const r0 = p0.x + 0.04;
        const r1 = p1.x + 0.04;
        const dr = r1 - r0;
        const dy = p1.y - p0.y;
        const segLen = Math.hypot(dr, dy) + 0.03;
        const tiltZ = Math.atan2(-dr, dy);
        pushTransformed(
          bronze,
          new THREE.BoxGeometry(0.09, segLen, 0.09),
          m.clone().multiply(matTRS(0.5 * (r0 + r1), 0.5 * (p0.y + p1.y), 0, 0, 0, tiltZ)),
        );
      }
    }
  }
  // Airy rooftop mini-cupola lantern + glowing amber beacon + weathervane spire
  addCyl(bronze, 0.60, 0.64, 0.14, 8, 0, 27.96, 0, 0, Math.PI / 8, 0);
  addCyl(lanternGlass, 0.40, 0.40, 0.62, 8, 0, 28.34, 0);
  for (let p = 0; p < 8; p++) {
    const pa = (p * Math.PI) / 4 + Math.PI / 8;
    addCyl(bronze, 0.04, 0.045, 0.66, 6, Math.cos(pa) * 0.48, 28.34, Math.sin(pa) * 0.48);
  }
  addCyl(copperDome, 0.06, 0.62, 0.48, 8, 0, 28.90, 0, 0, Math.PI / 8, 0);
  addCyl(bronze, 0.025, 0.055, 0.62, 8, 0, 29.36, 0);
  addSphere(bronze, 0.14, 10, 8, 0, 29.18, 0);
  // N-S-E-W Weathervane crossbars & banner
  addBox(bronze, 0.92, 0.03, 0.03, 0, 29.52, 0);
  addBox(bronze, 0.03, 0.03, 0.92, 0, 29.52, 0);
  addBox(bronze, 0.36, 0.11, 0.02, -0.22, 29.62, 0);

  // --------------------------------------------------------------------------
  // C. WESTERN CLASSICAL PERGOLA BELVEDERE & REFLECTING WALL FOUNTAIN
  // Closes the raw mid-block lawn gap along local x = -11.45 (z in [-15.6, +15.6])
  // --------------------------------------------------------------------------
  // Continuous classical balustrade wall along West boundary
  addBox(darkGranite, 0.56, 0.28, 31.2, -11.48, 0.175, 0);
  addBox(limestone, 0.48, 0.12, 31.2, -11.48, 0.37, 0);
  addBox(limestone, 0.54, 0.14, 31.3, -11.48, 1.08, 0);
  for (let bz = -15.0; bz <= 15.0; bz += 0.55) {
    if (Math.abs(bz) < 1.85) continue; // Covered by central fountain stela
    addCyl(limestone, 0.065, 0.085, 0.60, 8, -11.48, 0.72, bz);
  }
  // 6 rusticated balustrade piers with carved stone urn finials
  for (const pz of [-15.4, -9.2, -2.1, 2.1, 9.2, 15.4]) {
    addBox(limestone, 0.72, 1.22, 0.72, -11.48, 0.645, pz);
    addBox(darkGranite, 0.82, 0.12, 0.82, -11.48, 1.31, pz);
    addCyl(limestone, 0.22, 0.12, 0.26, 10, -11.48, 1.50, pz);
    addSphere(limestone, 0.18, 10, 8, -11.48, 1.68, pz, 1, 1.15, 1);
  }

  // 6-Column Classical Pergola Colonnade (x = -9.95, z = -7.5 .. +7.5)
  const pergolaCols = [-7.5, -4.6, -1.9, 1.9, 4.6, 7.5];
  for (const cz of pergolaCols) {
    // Front Tuscan column + rear engaged pilaster
    addBox(darkGranite, 0.68, 0.26, 0.68, -9.95, 0.165, cz);
    addCyl(limestone, 0.22, 0.26, 3.62, 14, -9.95, 2.10, cz);
    addCyl(limestone, 0.30, 0.23, 0.16, 14, -9.95, 3.98, cz);
    addBox(limestone, 0.64, 0.16, 0.64, -9.95, 4.14, cz);

    addBox(limestone, 0.44, 3.05, 0.52, -11.42, 2.68, cz);
    addBox(warmWood, 2.25, 0.20, 0.22, -10.55, 4.32, cz);
  }
  // Classical limestone architrave beams spanning front & rear of the pergola
  addBox(limestone, 0.48, 0.30, 16.0, -9.95, 4.37, 0);
  addBox(darkGranite, 0.56, 0.10, 16.2, -9.95, 4.56, 0);
  addBox(limestone, 0.42, 0.28, 16.0, -11.42, 4.37, 0);
  // 21 cantilevered cedar pergola rafters & longitudinal purlins
  for (let rz = -8.0; rz <= 8.01; rz += 0.8) {
    addBox(warmWood, 2.86, 0.14, 0.09, -10.52, 4.68, rz);
  }
  for (const px of [-11.35, -10.65, -9.95, -9.35]) {
    addBox(warmWood, 0.08, 0.07, 16.4, px, 4.78, 0);
  }

  // Central Arched Wall-Niche Fountain Stela & Semicircular Basin (x = -9.35, z = 0)
  addBox(limestone, 0.68, 3.25, 3.45, -11.32, 1.66, 0);
  addStoneArch(limestone, 0.92, 0.26, 0.34, 11, -10.92, 2.18, 0, Math.PI / 2, true);
  addBox(darkGranite, 0.42, 1.82, 1.68, -10.98, 1.24, 0);
  // Bronze fountain lion-medallion & spout + upper stone catch-bowl
  addCyl(bronze, 0.28, 0.30, 0.10, 14, -10.74, 1.86, 0, 0, 0, Math.PI / 2);
  addCyl(bronze, 0.055, 0.07, 0.32, 10, -10.58, 1.82, 0, 0, 0, Math.PI / 2);
  addCyl(limestone, 0.68, 0.32, 0.24, 14, -10.35, 1.12, 0);
  addCyl(limestone, 0.22, 0.28, 0.72, 12, -10.35, 0.64, 0);
  // Molded travertine fountain basin rim & solid dark-granite basin floor (radius 2.42m centered at x = -9.35, z = 0)
  pushTransformed(
    darkGranite,
    new THREE.CylinderGeometry(2.24, 2.24, 0.36, 24, 1, false, 0, Math.PI * 1.12),
    matTRS(-9.35, 0.22, 0, 0, -Math.PI * 0.06, 0),
  );
  for (let seg = 0; seg < 20; seg++) {
    const a = -Math.PI * 0.58 + ((seg + 0.5) / 20) * Math.PI * 1.16;
    const bx = -9.35 + Math.cos(a) * 2.34;
    const bz = Math.sin(a) * 2.34;
    addBox(darkGranite, 0.42, 0.16, 0.44, bx, 0.115, bz, 0, -a, 0);
    addBox(limestone, 0.36, 0.34, 0.42, bx, 0.36, bz, 0, -a, 0);
    addBox(limestone, 0.46, 0.10, 0.46, bx, 0.56, bz, 0, -a, 0);
  }
  // Two low bronze secondary bubbler nozzles inside the reflecting pool
  for (const nz of [-1.05, 1.05]) {
    addCyl(bronze, 0.06, 0.09, 0.34, 8, -8.55, 0.24, nz);
  }

  // --------------------------------------------------------------------------
  // D. FOUR MONUMENTAL CORNER PALM PLANTERS (local x = +-8.8, z = +-12.2)
  // Wide chamfered sit-wall ledges + rich dark soil beds
  // --------------------------------------------------------------------------
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = sx * 8.8;
      const pz = sz * 12.2;
      addBox(darkGranite, 3.24, 0.16, 3.24, px, 0.115, pz);
      addBox(limestone, 3.04, 0.42, 3.04, px, 0.40, pz);
      // Bullnose sit-wall coping rim (hollowed center filled with soil)
      addBox(limestone, 3.32, 0.11, 0.42, px, 0.655, pz - 1.45);
      addBox(limestone, 3.32, 0.11, 0.42, px, 0.655, pz + 1.45);
      addBox(limestone, 0.42, 0.11, 2.48, px - 1.45, 0.655, pz);
      addBox(limestone, 0.42, 0.11, 2.48, px + 1.45, 0.655, pz);
      // Decorative recessed bronze medallions on planter faces
      addBox(bronze, 1.45, 0.18, 3.08, px, 0.40, pz);
      addBox(bronze, 3.08, 0.18, 1.45, px, 0.40, pz);
      addBox(planterSoil, 2.52, 0.10, 2.52, px, 0.60, pz);
    }
  }

  // --------------------------------------------------------------------------
  // E. EAST BOULEVARD ENTRANCE PIERS & FLUTED CAST-IRON BOLLARDS
  // --------------------------------------------------------------------------
  for (const sz of [-1, 1]) {
    const pz = sz * 13.7;
    addBox(darkGranite, 1.28, 0.28, 1.28, 11.35, 0.175, pz);
    addBox(limestone, 1.10, 2.08, 1.10, 11.35, 1.35, pz);
    addBox(darkGranite, 1.26, 0.14, 1.26, 11.35, 2.46, pz);
    addBox(limestone, 1.34, 0.18, 1.34, 11.35, 2.61, pz);
    addCyl(bronze, 0.24, 0.34, 0.18, 8, 11.35, 2.79, pz);
    addSphere(lanternGlass, 0.24, 12, 10, 11.35, 3.06, pz);
    addCyl(bronze, 0.04, 0.16, 0.14, 8, 11.35, 3.32, pz);
  }
  // 8 Fluted heritage bollards flanking the wide 10.4m central entrance (z in [-5.2, +5.2] stays 100% open!)
  for (const bz of [-11.6, -9.6, -7.6, -5.6, 5.6, 7.6, 9.6, 11.6]) {
    addCyl(darkGranite, 0.16, 0.19, 0.12, 10, 11.55, 0.095, bz);
    addCyl(wroughtIron, 0.095, 0.135, 0.78, 10, 11.55, 0.54, bz);
    addCyl(bronze, 0.115, 0.115, 0.05, 10, 11.55, 0.76, bz);
    addSphere(wroughtIron, 0.10, 10, 8, 11.55, 0.96, bz);
  }

  // --------------------------------------------------------------------------
  // F. NORTH-EAST ESPRESSO KIOSK ("CAFFE DELL'OROLOGIO") & BISTRO TERRACE
  // Located in sunny pocket (x in [+6.2, +9.6], z in [+8.2, +13.2]) clear of all pigeons!
  // --------------------------------------------------------------------------
  {
    const kx = 8.45;
    const kz = 11.15;
    addCyl(darkGranite, 1.38, 1.44, 0.18, 8, kx, 0.125, kz, 0, Math.PI / 8, 0);
    addCyl(warmWood, 1.24, 1.26, 1.02, 8, kx, 0.72, kz, 0, Math.PI / 8, 0);
    // Marble wrap-around espresso bar counter
    addCyl(limestone, 1.38, 1.34, 0.09, 8, kx, 1.26, kz, 0, Math.PI / 8, 0);
    // Warm glowing interior kiosk window + corner mullions
    addCyl(lanternGlass, 1.06, 1.06, 1.18, 8, kx, 1.88, kz, 0, Math.PI / 8, 0);
    for (let p = 0; p < 8; p++) {
      const a = (p * Math.PI) / 4 + Math.PI / 8;
      addBox(
        wroughtIron,
        0.10,
        1.26,
        0.10,
        kx + Math.cos(a) * 1.18,
        1.90,
        kz + Math.sin(a) * 1.18,
        0,
        -a,
        0,
      );
    }
    // Moulded fascia + 8-sided patinated copper bell-roof & brass finial
    addCyl(wroughtIron, 1.44, 1.36, 0.22, 8, kx, 2.58, kz, 0, Math.PI / 8, 0);
    const kioskRoofPts = [
      new THREE.Vector2(1.58, 0.0),
      new THREE.Vector2(1.24, 0.34),
      new THREE.Vector2(0.72, 0.76),
      new THREE.Vector2(0.18, 1.12),
      new THREE.Vector2(0.0, 1.20),
    ];
    pushTransformed(
      copperDome,
      new THREE.LatheGeometry(kioskRoofPts, 8),
      matTRS(kx, 2.69, kz, 0, Math.PI / 8, 0),
    );
    addSphere(bronze, 0.11, 8, 6, kx, 3.95, kz);
    addCyl(bronze, 0.02, 0.04, 0.28, 6, kx, 4.12, kz);
  }

  // Two sculpted café bistro tables + wrought-iron chairs + espresso cups (parasol canopies added as textured mesh)
  const bistroSpots = [
    { x: 6.35, z: 12.45 },
    { x: 8.55, z: 8.25 },
  ];
  for (const bs of bistroSpots) {
    // Marble tabletop with brass rim + cast-iron pedestal + parasol mast
    addCyl(wroughtIron, 0.26, 0.32, 0.06, 12, bs.x, 0.065, bs.z);
    addCyl(wroughtIron, 0.04, 0.055, 0.70, 8, bs.x, 0.42, bs.z);
    addCyl(bronze, 0.56, 0.56, 0.045, 18, bs.x, 0.77, bs.z);
    addCyl(limestone, 0.535, 0.535, 0.052, 18, bs.x, 0.775, bs.z);
    addCyl(warmWood, 0.028, 0.032, 2.42, 8, bs.x, 1.26, bs.z);
    addSphere(bronze, 0.055, 8, 6, bs.x, 2.66, bs.z);
    // Two porcelain cups
    for (const [cx, cz] of [
      [0.16, -0.14],
      [-0.15, 0.16],
    ]) {
      addCyl(limestone, 0.065, 0.05, 0.014, 10, bs.x + cx, 0.81, bs.z + cz);
      addCyl(limestone, 0.036, 0.028, 0.048, 10, bs.x + cx, 0.835, bs.z + cz);
    }
    // Four sculpted 4-legged wrought-iron café chairs with wood seats & curved backs around each table
    for (let cIdx = 0; cIdx < 4; cIdx++) {
      const ca = (cIdx * Math.PI) / 2 + 0.35;
      const chX = bs.x + Math.cos(ca) * 0.78;
      const chZ = bs.z - Math.sin(ca) * 0.78;
      const cm = matTRS(chX, 0.035, chZ, 0, ca + Math.PI, 0);
      pushTransformed(
        warmWood,
        new THREE.CylinderGeometry(0.21, 0.21, 0.035, 12),
        cm.clone().multiply(matTRS(0, 0.44, 0)),
      );
      for (const lx of [-0.14, 0.14]) {
        for (const lz of [-0.14, 0.14]) {
          pushTransformed(
            wroughtIron,
            new THREE.CylinderGeometry(0.016, 0.014, 0.44, 6),
            cm.clone().multiply(matTRS(lx, 0.22, lz)),
          );
        }
      }
      // Curved backrest uprights + top rail
      for (const lz of [-0.15, 0.15]) {
        pushTransformed(
          wroughtIron,
          new THREE.CylinderGeometry(0.015, 0.015, 0.42, 6),
          cm.clone().multiply(matTRS(-0.18, 0.65, lz, 0, 0, 0.12)),
        );
      }
      pushTransformed(
        wroughtIron,
        new THREE.BoxGeometry(0.03, 0.08, 0.34),
        cm.clone().multiply(matTRS(-0.20, 0.82, 0)),
      );
    }
  }
  // Wooden A-frame chalkboard menu easel welcoming guests to Caffè dell'Orologio
  {
    const em = matTRS(7.05, 0.035, 10.05, 0, -0.72, 0);
    pushTransformed(
      warmWood,
      new THREE.BoxGeometry(0.05, 0.96, 0.56),
      em.clone().multiply(matTRS(0.14, 0.46, 0, 0, 0, 0.18)),
    );
    pushTransformed(
      warmWood,
      new THREE.BoxGeometry(0.05, 0.96, 0.56),
      em.clone().multiply(matTRS(-0.14, 0.46, 0, 0, 0, -0.18)),
    );
    pushTransformed(
      wroughtIron,
      new THREE.BoxGeometry(0.06, 0.72, 0.46),
      em.clone().multiply(matTRS(0.15, 0.50, 0, 0, 0, 0.18)),
    );
  }

  // --------------------------------------------------------------------------
  // G. SIX CONTOURED SLATTED PARK BENCHES, WASTE RECEPTACLES & EIGHT HERITAGE LAMPPOSTS
  // --------------------------------------------------------------------------
  // North & South benches facing the Clock Tower + West benches flanking the reflecting fountain
  appendParkBench(wroughtIron, warmWood, -3.8, -12.7, Math.PI / 2);
  appendParkBench(wroughtIron, warmWood, 3.6, -12.7, Math.PI / 2);
  appendParkBench(wroughtIron, warmWood, -3.8, 12.7, -Math.PI / 2);
  appendParkBench(wroughtIron, warmWood, 2.6, 12.7, -Math.PI / 2);
  appendParkBench(wroughtIron, warmWood, -7.4, -5.3, 0);
  appendParkBench(wroughtIron, warmWood, -7.4, 5.3, 0);

  // 4 Heritage cast-iron slatted waste bins beside benches & entrance
  for (const [bx, bz] of [
    [5.2, -12.7],
    [-5.4, 12.7],
    [10.4, -4.4],
    [10.4, 4.4],
  ] as const) {
    addCyl(darkGranite, 0.24, 0.26, 0.10, 10, bx, 0.085, bz);
    addCyl(wroughtIron, 0.22, 0.19, 0.68, 10, bx, 0.46, bz);
    addCyl(bronze, 0.235, 0.235, 0.05, 10, bx, 0.78, bz);
    addSphere(wroughtIron, 0.21, 10, 6, bx, 0.84, bz, 1, 0.45, 1);
  }

  // 8 Twin-arm heritage lampposts framing the outer promenade (100% clear of pigeon zones!)
  appendHeritageLamppost(wroughtIron, bronze, lanternGlass, 10.2, -5.8, Math.PI / 2);
  appendHeritageLamppost(wroughtIron, bronze, lanternGlass, 10.2, 5.8, Math.PI / 2);
  appendHeritageLamppost(wroughtIron, bronze, lanternGlass, 3.2, -11.2, 0);
  appendHeritageLamppost(wroughtIron, bronze, lanternGlass, 3.2, 11.2, 0);
  appendHeritageLamppost(wroughtIron, bronze, lanternGlass, -6.2, -11.2, 0);
  appendHeritageLamppost(wroughtIron, bronze, lanternGlass, -6.2, 11.2, 0);
  appendHeritageLamppost(wroughtIron, bronze, lanternGlass, -6.8, -3.4, Math.PI / 2);
  appendHeritageLamppost(wroughtIron, bronze, lanternGlass, -6.8, 3.4, Math.PI / 2);

  return {
    limestone: finalizeBucket(limestone),
    darkGranite: finalizeBucket(darkGranite),
    bronze: finalizeBucket(bronze),
    copperDome: finalizeBucket(copperDome),
    wroughtIron: finalizeBucket(wroughtIron),
    warmWood: finalizeBucket(warmWood),
    lanternGlass: finalizeBucket(lanternGlass),
    planterSoil: finalizeBucket(planterSoil),
    hourHand: createClockHandGeometry(0.70, 0.075, 0.18),
    minuteHand: createClockHandGeometry(1.02, 0.052, 0.24),
  };
}

/** Lamp ground-pool coordinates for Clock Square evening illumination. */
export const CLOCK_SQUARE_LIGHT_POOLS: ReadonlyArray<[number, number, number]> = [
  [10.2, -5.8, 4.4],
  [10.2, 5.8, 4.4],
  [3.2, -11.2, 4.2],
  [3.2, 11.2, 4.2],
  [-6.2, -11.2, 4.2],
  [-6.2, 11.2, 4.2],
  [-6.8, -3.4, 4.2],
  [-6.8, 3.4, 4.2],
  [3.6, 0.0, 5.0], // East Portal warm spill
  [8.2, 10.6, 4.6], // Espresso Kiosk warm terrace spill
];

export interface ClockSquareVegetationMeshes {
  palmTrunks: THREE.BufferGeometry;
  palmCrowns: THREE.BufferGeometry;
  palmFronds: THREE.BufferGeometry;
  evergreenShrubs: THREE.BufferGeometry;
  bougainvilleaBlossoms: THREE.BufferGeometry;
}

/**
 * Builds merged 3D vegetation for Clock Square:
 * - 4 tall California palms in the 4 corner travertine planters (leaning gently inward so zero fronds clip neighbours)
 * - Lush multi-lobed evergreen shrubs in the 4 corner planters & cascading over the 6-column Western Pergola
 * - Vibrant coral/magenta Mediterranean bougainvillea flower clusters on planters & pergola rafters
 */
export function buildClockSquareVegetation(
  tier: "low" | "medium" | "high" = "high",
): ClockSquareVegetationMeshes {
  const detail = frondDetail(tier);
  const unitTrunk = createPalmTrunkGeometry(detail.trunk.radial, detail.trunk.rings);
  const unitCrown = createPalmCrownGeometry();
  const unitFrond = createPalmFrondGeometry(detail.segments, {
    length: 3.45,
    width: 0.68,
    droop: 1.55,
    columns: detail.columns,
  });

  const trunks: THREE.BufferGeometry[] = [];
  const crowns: THREE.BufferGeometry[] = [];
  const fronds: THREE.BufferGeometry[] = [];
  const shrubs: THREE.BufferGeometry[] = [];
  const blossoms: THREE.BufferGeometry[] = [];

  const palmSpecs = [
    { x: -8.5, z: -11.6, h: 12.6, lean: -0.045, rot: 0.4, seed: 11 },
    { x: 8.5, z: -11.6, h: 11.8, lean: 0.042, rot: 1.9, seed: 23 },
    { x: -8.5, z: 11.6, h: 13.4, lean: -0.05, rot: 3.1, seed: 37 },
    { x: 8.5, z: 11.6, h: 12.2, lean: 0.038, rot: 4.7, seed: 53 },
  ];

  const frondCount = tier === "low" ? 13 : tier === "medium" ? 16 : 19;

  for (const p of palmSpecs) {
    const pose = palmTrunkPose(p.x, p.z, p.h, p.lean, 0.62);
    pushTransformed(
      trunks,
      unitTrunk.clone(),
      matTRS(pose.centerX, pose.centerY, pose.z, 0, p.rot, p.lean, 1.05, p.h, 1.05),
    );
    pushTransformed(
      crowns,
      unitCrown.clone(),
      matTRS(pose.topX, pose.topY, pose.z, 0, p.rot, 0),
    );
    const fPoses = palmFrondPoses(frondCount, p.rot, p.seed);
    for (const fp of fPoses) {
      const m = matTRS(pose.topX, pose.topY, pose.z, 0, fp.angle, fp.pitch, fp.scale, fp.scale, fp.scale);
      pushTransformed(fronds, unitFrond.clone(), m);
    }
  }

  unitTrunk.dispose();
  unitCrown.dispose();
  unitFrond.dispose();

  // Ensure vertex colors exist on trunks/fronds if not present, while crowns keep their vertex colors
  const shrubProtoA = createShrubMassGeometry(2.4);
  const shrubProtoB = createShrubMassGeometry(5.9);
  const blossomProto = createShrubMassGeometry(9.1);

  // 1. Multi-tiered underplanting & bougainvillea in the 4 corner palm planters
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const px = sx * 8.8;
      const pz = sz * 12.2;
      const offsets: Array<[number, number, number, number]> = [
        [-0.78, -0.72, 1.05, 0.72],
        [0.82, -0.68, 0.96, 0.68],
        [-0.72, 0.78, 0.98, 0.70],
        [0.76, 0.76, 1.08, 0.75],
        [0.0, -0.92, 0.85, 0.62],
        [0.0, 0.92, 0.88, 0.64],
      ];
      offsets.forEach(([ox, oz, sXZ, sY], idx) => {
        const proto = idx % 2 === 0 ? shrubProtoA : shrubProtoB;
        pushTransformed(
          shrubs,
          proto.clone(),
          matTRS(px + ox, 0.82, pz + oz, 0, idx * 1.3 + sx, 0, sXZ, sY, sXZ),
        );
      });
      // Bright coral-magenta bougainvillea blossom accents
      for (const [bx, bz, bs] of [
        [-0.86, 0.12, 0.48],
        [0.86, -0.18, 0.52],
        [0.18, sz > 0 ? -0.88 : 0.88, 0.46],
      ]) {
        pushTransformed(
          blossoms,
          blossomProto.clone(),
          matTRS(px + bx, 1.02, pz + bz, 0, bx * 3.1, 0, bs, bs * 0.78, bs),
        );
      }
    }
  }

  // 2. Cascading pergola vine canopy & bougainvillea clusters atop the Western 6-column Pergola (y = 4.86m)
  for (let vz = -7.4; vz <= 7.41; vz += 1.48) {
    const vx = -10.55 + Math.sin(vz * 1.3) * 0.32;
    const proto = Math.abs(Math.round(vz)) % 2 === 0 ? shrubProtoA : shrubProtoB;
    pushTransformed(
      shrubs,
      proto.clone(),
      matTRS(vx, 4.88, vz, 0, vz * 0.9, 0, 1.35, 0.42, 1.25),
    );
    if (Math.abs(vz) > 0.6 && Math.round((vz + 8) / 1.48) % 2 === 0) {
      pushTransformed(
        blossoms,
        blossomProto.clone(),
        matTRS(vx + 0.52, 4.74, vz + 0.22, 0.25, vz * 1.7, 0, 0.62, 0.44, 0.66),
      );
    }
  }

  // 3. Low manicured hedge clusters flanking the Western Fountain wall-stela (x = -10.8, z = +-3.2)
  for (const hz of [-3.25, 3.25]) {
    pushTransformed(
      shrubs,
      shrubProtoA.clone(),
      matTRS(-10.75, 0.58, hz, 0, hz, 0, 1.05, 0.74, 1.25),
    );
    pushTransformed(
      blossoms,
      blossomProto.clone(),
      matTRS(-10.48, 0.82, hz * 0.92, 0, -hz, 0, 0.46, 0.38, 0.46),
    );
  }

  // 4. Lush shrubs & bougainvillea in the North & South travertine floral troughs (x = -1.3, z = +-15.08)
  for (const sz of [-1, 1]) {
    for (let tx = -2.8; tx <= 0.25; tx += 0.98) {
      pushTransformed(
        shrubs,
        shrubProtoB.clone(),
        matTRS(tx, 0.72, sz * 15.08, 0, tx * 1.4, 0, 0.78, 0.56, 0.52),
      );
    }
    for (const bx of [-2.35, -0.35]) {
      pushTransformed(
        blossoms,
        blossomProto.clone(),
        matTRS(bx, 0.86, sz * 14.98, 0, bx * 2.1, 0, 0.42, 0.34, 0.36),
      );
    }
  }

  shrubProtoA.dispose();
  shrubProtoB.dispose();
  blossomProto.dispose();

  return {
    palmTrunks: finalizeBucket(trunks),
    palmCrowns: finalizeBucket(crowns),
    palmFronds: finalizeBucket(fronds),
    evergreenShrubs: finalizeBucket(shrubs),
    bougainvilleaBlossoms: finalizeBucket(blossoms),
  };
}

