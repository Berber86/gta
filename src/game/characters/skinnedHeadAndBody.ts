import * as THREE from "three";
import {
  applyHumanoidSkinWeights,
  type HumanoidMetrics,
} from "./humanoidSkeleton.ts";

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function gaussian(x: number, center: number, width: number): number {
  const t = (x - center) / (width || 1);
  return Math.exp(-t * t);
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0 || 1)));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export interface LoftRingDef {
  y: number;
  cx?: number;
  cz?: number;
  rx: number;
  rz: number;
  deform?: (theta: number, out: THREE.Vector3) => void;
}

export function buildWatertightLoft(
  rings: readonly LoftRingDef[],
  radialSegs: number,
  capBottom = true,
  capTop = true,
): THREE.BufferGeometry {
  const rows = rings.length;
  const cols = radialSegs + 1;
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const v = new THREE.Vector3();

  for (let r = 0; r < rows; r++) {
    const ring = rings[r];
    const vv = rows > 1 ? r / (rows - 1) : 0;
    const cx = ring.cx ?? 0;
    const cz = ring.cz ?? 0;
    for (let c = 0; c <= radialSegs; c++) {
      const u = c / radialSegs;
      const theta = -Math.PI * 0.5 + u * Math.PI * 2;
      v.set(cx + Math.cos(theta) * ring.rx, ring.y, cz + Math.sin(theta) * ring.rz);
      if (ring.deform) ring.deform(theta, v);
      pos.push(v.x, v.y, v.z);
      uvs.push(u, vv);
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < radialSegs; c++) {
      const a = r * cols + c;
      const b = (r + 1) * cols + c;
      const d = (r + 1) * cols + c + 1;
      const e = r * cols + c + 1;
      idx.push(a, b, e, b, d, e);
    }
  }

  if (capBottom && rings.length > 0) {
    const bot = rings[0];
    const bi = pos.length / 3;
    pos.push(bot.cx ?? 0, bot.y, bot.cz ?? 0);
    uvs.push(0.5, 0);
    for (let c = 0; c < radialSegs; c++) idx.push(bi, c, c + 1);
  }
  if (capTop && rings.length > 0) {
    const top = rings[rows - 1];
    const ti = pos.length / 3;
    const rs = (rows - 1) * cols;
    pos.push(top.cx ?? 0, top.y, top.cz ?? 0);
    uvs.push(0.5, 1);
    for (let c = 0; c < radialSegs; c++) idx.push(ti, rs + c + 1, rs + c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function applyVertexTone(
  geo: THREE.BufferGeometry,
  shadeAt: (p: THREE.Vector3) => number,
): THREE.BufferGeometry {
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const s = Math.max(0.45, Math.min(1.06, shadeAt(v)));
    const lin = Math.pow(s, 2.2);
    col[i * 3] = lin;
    col[i * 3 + 1] = lin;
    col[i * 3 + 2] = lin;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return geo;
}

export function mergeSkinnedParts(list: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const valid = list.filter((g) => (g.getAttribute("position")?.count ?? 0) > 0);
  if (valid.length === 0) return new THREE.BufferGeometry();

  let totalV = 0;
  let totalI = 0;
  let hasColor = false;
  let hasSkin = false;
  for (const g of valid) {
    totalV += g.getAttribute("position").count;
    totalI += g.index ? g.index.count : g.getAttribute("position").count;
    if (g.getAttribute("color")) hasColor = true;
    if (g.getAttribute("skinIndex")) hasSkin = true;
  }

  const posOut = new Float32Array(totalV * 3);
  const normOut = new Float32Array(totalV * 3);
  const uvOut = new Float32Array(totalV * 2);
  const colOut = hasColor ? new Float32Array(totalV * 3) : null;
  const siOut = hasSkin ? new Uint16Array(totalV * 4) : null;
  const swOut = hasSkin ? new Float32Array(totalV * 4) : null;
  const idxOut = new Uint32Array(totalI);

  let vo = 0;
  let io = 0;
  for (const g of valid) {
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    const pos = g.getAttribute("position") as THREE.BufferAttribute;
    const norm = g.getAttribute("normal") as THREE.BufferAttribute;
    const uv = g.getAttribute("uv") as THREE.BufferAttribute | undefined;
    const col = g.getAttribute("color") as THREE.BufferAttribute | undefined;
    const si = g.getAttribute("skinIndex") as THREE.BufferAttribute | undefined;
    const sw = g.getAttribute("skinWeight") as THREE.BufferAttribute | undefined;

    for (let i = 0; i < pos.count; i++) {
      const p3 = (vo + i) * 3;
      posOut[p3] = pos.getX(i);
      posOut[p3 + 1] = pos.getY(i);
      posOut[p3 + 2] = pos.getZ(i);
      normOut[p3] = norm.getX(i);
      normOut[p3 + 1] = norm.getY(i);
      normOut[p3 + 2] = norm.getZ(i);
      if (colOut) {
        colOut[p3] = col ? col.getX(i) : 1;
        colOut[p3 + 1] = col ? col.getY(i) : 1;
        colOut[p3 + 2] = col ? col.getZ(i) : 1;
      }
      const u2 = (vo + i) * 2;
      uvOut[u2] = uv ? uv.getX(i) : 0.5;
      uvOut[u2 + 1] = uv ? uv.getY(i) : 0.5;
      if (siOut && swOut) {
        const s4 = (vo + i) * 4;
        if (si && sw) {
          siOut[s4] = si.getX(i);
          siOut[s4 + 1] = si.getY(i);
          siOut[s4 + 2] = si.getZ(i);
          siOut[s4 + 3] = si.getW(i);
          swOut[s4] = sw.getX(i);
          swOut[s4 + 1] = sw.getY(i);
          swOut[s4 + 2] = sw.getZ(i);
          swOut[s4 + 3] = sw.getW(i);
        } else {
          swOut[s4] = 1;
        }
      }
    }

    if (g.index) {
      for (let i = 0; i < g.index.count; i++) idxOut[io + i] = g.index.getX(i) + vo;
      io += g.index.count;
    } else {
      for (let i = 0; i < pos.count; i++) idxOut[io + i] = vo + i;
      io += pos.count;
    }
    vo += pos.count;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(posOut, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(normOut, 3));
  out.setAttribute("uv", new THREE.BufferAttribute(uvOut, 2));
  if (colOut) out.setAttribute("color", new THREE.BufferAttribute(colOut, 3));
  if (siOut && swOut) {
    out.setAttribute("skinIndex", new THREE.BufferAttribute(siOut, 4));
    out.setAttribute("skinWeight", new THREE.BufferAttribute(swOut, 4));
  }
  out.setIndex(new THREE.BufferAttribute(idxOut, 1));
  return out;
}

export function loftCurveStrap(
  points: readonly THREE.Vector3[],
  halfW: number,
  halfT: number,
  segs: number,
  radial = 8,
  taperEnd = 1.0,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([...points]);
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const cols = radial + 1;
  const sideRef = new THREE.Vector3(1, 0, 0);
  const nrm = new THREE.Vector3();
  const bin = new THREE.Vector3();

  for (let s = 0; s <= segs; s++) {
    const u = s / segs;
    const scale = lerp(1.0, taperEnd, u * u);
    const c = curve.getPointAt(u);
    const t = curve.getTangentAt(u).normalize();
    nrm.crossVectors(t, sideRef);
    if (nrm.lengthSq() < 1e-4) nrm.set(0, 0, 1);
    nrm.normalize();
    bin.crossVectors(nrm, t).normalize();
    for (let r = 0; r <= radial; r++) {
      const th = (r / radial) * Math.PI * 2;
      const bw = Math.cos(th) * halfW * scale;
      const nt = Math.sin(th) * halfT * scale;
      pos.push(
        c.x + bin.x * bw + nrm.x * nt,
        c.y + bin.y * bw + nrm.y * nt,
        c.z + bin.z * bw + nrm.z * nt,
      );
      uvs.push(r / radial, u);
    }
  }
  for (let s = 0; s < segs; s++) {
    for (let r = 0; r < radial; r++) {
      const a = s * cols + r;
      const b = (s + 1) * cols + r;
      const d = (s + 1) * cols + r + 1;
      const e = s * cols + r + 1;
      idx.push(a, b, e, b, d, e);
    }
  }
  // Cap start & end of strap so tips are watertight
  const botCenter = curve.getPointAt(0);
  const bi = pos.length / 3;
  pos.push(botCenter.x, botCenter.y, botCenter.z);
  uvs.push(0.5, 0);
  for (let r = 0; r < radial; r++) idx.push(bi, r, r + 1);

  const topCenter = curve.getPointAt(1);
  const ti = pos.length / 3;
  const topBase = segs * cols;
  pos.push(topCenter.x, topCenter.y, topCenter.z);
  uvs.push(0.5, 1);
  for (let r = 0; r < radial; r++) idx.push(ti, topBase + r + 1, topBase + r);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Canonical adult eye placement in head-center space (+Z front).
 * Recessed naturally beneath supraorbital brow ridge and behind nasal bridge.
 */
export function recessedEyeOffset(m: HumanoidMetrics, feminine: boolean): THREE.Vector3 {
  return new THREE.Vector3(
    feminine ? 0.0280 : 0.0295,
    0.0085,
    Math.min(0.0815, feminine ? m.headRadiusZ * 0.80 : m.headRadiusZ * 0.81),
  );
}
export const ADULT_EYE_RADIUS = 0.0094;

export type TorsoGarmentFit = "tank" | "sleeved";

/**
 * Evaluates the exact exposed upper-torso/shoulder/trapezius surface radius so
 * form-fitting tank tops and collars can sit strictly outside skin by mathematical construction.
 */
export function evaluateTorsoSkinContour(
  m: HumanoidMetrics,
  feminine: boolean,
  y: number,
  theta: number,
  garmentFit: TorsoGarmentFit = "tank",
): { x: number; z: number } {
  const frontAngle = Math.PI * 0.5;
  const shoulderMul = feminine ? 0.87 : 1.0;
  const dF = Math.abs(angleDiff(theta, frontAngle));
  const dB = Math.abs(angleDiff(theta, -frontAngle));
  const dFlank = Math.min(Math.abs(angleDiff(theta, 0)), Math.abs(angleDiff(theta, Math.PI)));

  // Smooth anatomical torso table from hip through waist, chest, clavicles, trapezius, to cervical neck
  const table: Array<[number, number, number, number]> = [
    [m.hipY - 0.07, 0.136 * (feminine ? 1.03 : 0.96), 0.092, 0.001],
    [m.hipY + 0.02, 0.146 * (feminine ? 1.04 : 0.97), 0.098, 0.001],
    [m.waistY - 0.02, 0.136 * (feminine ? 0.85 : 0.96), 0.090, -0.001],
    [m.waistY + 0.05, 0.142 * (feminine ? 0.87 : 0.98), 0.094, -0.001],
    [m.chestY - 0.04, 0.154 * shoulderMul, 0.101, 0.001],
    [m.chestY + 0.025, 0.162 * shoulderMul, 0.103, 0.002],
    [m.shoulderY - 0.032, 0.168 * shoulderMul, 0.096, -0.001],
    [m.shoulderY - 0.004, 0.160 * shoulderMul, 0.084, -0.006],
    [m.shoulderY + 0.022, 0.128 * shoulderMul, 0.070, -0.012],
    [m.shoulderY + 0.044, 0.088 * shoulderMul, 0.061, -0.016],
    [m.neckBaseY, feminine ? 0.053 : 0.063, feminine ? 0.050 : 0.058, -0.018],
    [m.neckBaseY + 0.036, feminine ? 0.050 : 0.059, feminine ? 0.049 : 0.056, -0.017],
  ];

  let rx = table[table.length - 1][1];
  let rz = table[table.length - 1][2];
  let cz = table[table.length - 1][3];
  if (y <= table[0][0]) {
    rx = table[0][1];
    rz = table[0][2];
    cz = table[0][3];
  } else {
    for (let i = 0; i < table.length - 1; i++) {
      const a = table[i];
      const b = table[i + 1];
      if (y >= a[0] && y <= b[0]) {
        const t = (y - a[0]) / (b[0] - a[0] || 1);
        rx = lerp(a[1], b[1], t);
        rz = lerp(a[2], b[2], t);
        cz = lerp(a[3], b[3], t);
        break;
      }
    }
  }

  // Under-garment tuck for clothed characters so hidden torso skin never pokes through shirts/jackets
  if (garmentFit === "sleeved") {
    const tuck = 1 - 0.18 * (1 - smoothstep(m.shoulderY - 0.025, m.neckBaseY - 0.008, y));
    rx *= tuck;
    rz *= tuck;
  }

  let x = Math.cos(theta) * rx;
  let z = cz + Math.sin(theta) * rz;

  // Sculpted pectorals, sternum valley, clavicle collarbones, suprasternal notch & sternocleidomastoid V-tendons
  const fitScale = garmentFit === "sleeved" ? 0.30 : 1.0;
  const chestMask = gaussian(y, m.chestY + 0.022, 0.056) * fitScale;
  const pec = gaussian(dF, 0.40, 0.25) * (feminine ? 0.010 : 0.0135) * chestMask;
  const lowerPecFold = -gaussian(dF, 0.42, 0.22) * gaussian(y, m.chestY - 0.032, 0.014) * (feminine ? 0.0015 : 0.0038) * fitScale;
  const sternum = -gaussian(dF, 0, 0.11) * 0.0065 * chestMask;
  const spineGroove = -gaussian(dB, 0, 0.15) * gaussian(y, m.chestY + 0.03, 0.09) * 0.0055;
  const clavicle = gaussian(dF, 0.44, 0.25) * gaussian(y, m.shoulderY - 0.018, 0.015) * 0.0072 * fitScale;
  const jugularPit = -gaussian(dF, 0, 0.13) * gaussian(y, m.shoulderY - 0.008, 0.016) * 0.0070 * fitScale;
  const trapLift = gaussian(dFlank, 0.25, 0.35) * gaussian(y, m.shoulderY + 0.022, 0.024) * 0.0045;
  const scm = gaussian(dF, 0.34, 0.15) * gaussian(y, m.neckBaseY + 0.014, 0.028) * 0.0042;

  z += pec + lowerPecFold + sternum + clavicle + jugularPit + scm - spineGroove;
  x += Math.cos(theta) * trapLift;

  return { x, z };
}

function smax(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / (k || 1e-4);
  return Math.max(a, b) + h * h * k * 0.25;
}

/**
 * Evaluates the clean anatomical human head + mandible + cervical neck radial distance from
 * the central neck/cranial axis (x = 0, z = axisCz) at height y and angle theta.
 * Built as the smooth C1 union of:
 * 1) Rounded neurocranium ellipsoid (forehead, parietal skull, occiput)
 * 2) Vertical front facial mask & chiseled mandible (cheekbones, gonial jaw angles, projecting chin, flat sub-chin)
 * 3) Muscular cervical neck & trapezius column (smooth straight nape into occiput, zero collar step!)
 */
function evaluateHeadNeckPoint(
  m: HumanoidMetrics,
  feminine: boolean,
  garmentFit: TorsoGarmentFit,
  y: number,
  theta: number,
  out: THREE.Vector3,
): void {
  const frontAngle = Math.PI * 0.5;
  const rxH = m.headRadiusX * (feminine ? 0.95 : 1.0);
  const ryH = m.headRadiusY * (feminine ? 0.97 : 1.0);
  const rzH = m.headRadiusZ * (feminine ? 0.96 : 1.0);

  const dy = y - m.headCenterY; // 0 at eye level, +ryH at crown, -0.102 at chin bottom
  const dFront = angleDiff(theta, frontAngle);
  const absF = Math.abs(dFront);
  const dBack = Math.abs(angleDiff(theta, -frontAngle));
  const cTh = Math.cos(theta);
  const sTh = Math.sin(theta);

  // Base torso/trapezius/cervical-neck contour up to mid-cranium
  const neckClampedY = Math.min(y, m.neckBaseY + 0.045);
  const neckPt = evaluateTorsoSkinContour(m, feminine, neckClampedY, theta, garmentFit);
  // Taper neck column smoothly inside upper cranium so it vanishes above ear level
  const neckFade = 1 - smoothstep(-0.045, 0.035, dy);
  const neckAxisZ = -0.017;
  const rNeck = Math.hypot(neckPt.x, neckPt.z - neckAxisZ) * (0.55 + 0.45 * neckFade);

  // 1) Neurocranium dome centered slightly above & behind eye center: (0, +0.014, -0.010)
  const cranDy = (dy - 0.014) / (ryH - 0.014);
  let rSkull = 0;
  if (cranDy < 1.0) {
    const cranLat = cranDy > 0
      ? Math.sqrt(Math.max(0, 1 - cranDy * cranDy))
      : Math.sqrt(Math.max(0, 1 - Math.pow(cranDy * 0.88, 2)));
    const parietal = 1.0 + 0.04 * gaussian(dy, 0.028, 0.036);
    const sRx = rxH * cranLat * parietal;
    const sRz = rzH * 1.03 * cranLat;
    // Express skull surface relative to neckAxisZ (-0.017)
    const skullShiftZ = 0.007; // (-0.010) - (-0.017) = +0.007
    // Solve |neckAxis + r*dir - skullCenter| = 1 along (cTh, sTh)
    const ox = 0;
    const oz = -skullShiftZ;
    const A = (cTh * cTh) / (sRx * sRx || 1e-6) + (sTh * sTh) / (sRz * sRz || 1e-6);
    const B = 2 * ((ox * cTh) / (sRx * sRx || 1e-6) + (oz * sTh) / (sRz * sRz || 1e-6));
    const C = (ox * ox) / (sRx * sRx || 1e-6) + (oz * oz) / (sRz * sRz || 1e-6) - 1;
    const disc = B * B - 4 * A * C;
    if (disc > 0 && A > 1e-6) {
      rSkull = Math.max(0, (-B + Math.sqrt(disc)) / (2 * A));
    }
  }

  // 2) Chiseled vertical facial mask & mandible (dy in [-0.101 .. +0.030], front & sides)
  const chinBot = feminine ? -0.088 : -0.101;
  const jawMaskY =
    smoothstep(chinBot - 0.014, chinBot + 0.012, dy) *
    (1 - smoothstep(0.010, 0.055, dy));
  // Front-half angular envelope (cheekbones -> gonial jaw corners -> chin)
  const frontMaskA = 1 - smoothstep(1.15, 2.05, absF);
  // Width tapers cleanly from cheekbone (dy=0) down to gonial jaw (dy=-0.054) to chin
  const hNorm = Math.max(0, Math.min(1, (dy - chinBot) / (0.01 - chinBot)));
  const jawRx = rxH * lerp(feminine ? 0.50 : 0.66, 0.98, Math.pow(hNorm, feminine ? 0.52 : 0.58));
  // Front projection stays VERTICAL from brow down to chin! Relative to neckAxisZ (-0.017), frontZ +0.085 is r = 0.102!
  const jawFrontR = (feminine ? 0.095 : 0.101) * lerp(0.95, 1.0, hNorm);
  const rJawBase =
    1 / Math.sqrt((cTh * cTh) / (jawRx * jawRx || 1e-6) + (sTh * sTh) / (jawFrontR * jawFrontR || 1e-6));
  // Add crisp gonial jaw corner fullness & square/oval mental chin pad
  const gonial = gaussian(dy, feminine ? -0.050 : -0.058, 0.022) * gaussian(absF, 0.96, 0.28) * (feminine ? 0.003 : 0.009);
  const chinPad = gaussian(dy, chinBot + 0.012, 0.015) * gaussian(absF, 0, feminine ? 0.22 : 0.34) * (feminine ? 0.005 : 0.009);
  const rMandible = (rJawBase + gonial + chinPad) * jawMaskY * frontMaskA;

  // Smooth C1 anatomical union of cranium + mandible + cervical neck!
  const rHead = smax(rSkull, rMandible, 0.014);
  // Above crown, let skull close to 0 cleanly; below chinBot, blend smoothly into neck column
  const neckUnionMask = 1 - smoothstep(-0.035, 0.025, dy);
  let r = neckUnionMask > 0.001 ? smax(rHead, rNeck * neckUnionMask, 0.012) : rHead;

  // Crisp craniofacial surface landmarks on the unified head shell (zero neck distortion!)
  const faceMask = smoothstep(chinBot + 0.004, chinBot + 0.022, dy) * (1 - smoothstep(0.055, 0.090, dy));
  if (faceMask > 0.001) {
    // Concave orbital sockets tucked cleanly beneath supraorbital brow ridge
    const eyeSocket = -gaussian(dy, 0.0085, 0.0115) * gaussian(absF, 0.355, 0.145) * 0.0190;
    const browRidge = gaussian(dy, 0.0245, 0.0095) * gaussian(absF, 0.28, 0.26) * (feminine ? 0.0028 : 0.0060);
    const glabella = gaussian(dy, 0.023, 0.008) * gaussian(absF, 0, 0.09) * (feminine ? 0.0018 : 0.0038);

    // Malar cheekbones & subtle buccal hollow
    const malar = gaussian(dy, -0.012, 0.016) * gaussian(absF, 0.56, 0.22) * (feminine ? 0.0065 : 0.0055);
    const buccal = -gaussian(dy, -0.048, 0.018) * gaussian(absF, 0.62, 0.20) * (feminine ? 0.0020 : 0.0042);
    const temple = -gaussian(dy, 0.022, 0.022) * gaussian(absF, 0.96, 0.24) * 0.0045;

    // Crisp straight dorsal nasal bridge + projecting tip + flat columella underside + alar nostril wings!
    // Bridge ramps linearly from radix (dy=+0.014) down to nasal tip (dy=-0.024), then drops crisply at subnasale (-0.033)!
    const noseRise = smoothstep(0.020, -0.022, dy) * (1 - smoothstep(-0.025, -0.035, dy));
    const noseLateral = gaussian(absF, 0, 0.088);
    const noseProj = noseRise * noseLateral * (feminine ? 0.021 : 0.024);
    const noseBridgeUpper = gaussian(dy, -0.002, 0.014) * gaussian(absF, 0, 0.078) * (feminine ? 0.007 : 0.009);
    const alarWings = gaussian(dy, -0.027, 0.0065) * gaussian(absF, 0.135, 0.048) * (feminine ? 0.0055 : 0.0070);

    // Distinct sculpted upper & lower lips + oral fissure + mentolabial chin sulcus!
    const cupid = 1 - gaussian(absF, 0, 0.038) * 0.22;
    const upperLip = gaussian(dy, -0.043, 0.0052) * gaussian(absF, 0, 0.165) * 0.0078 * cupid;
    const mouthLine = -gaussian(dy, -0.049, 0.0026) * gaussian(absF, 0, 0.175) * 0.0058;
    const lowerLip = gaussian(dy, -0.056, 0.0058) * gaussian(absF, 0, 0.150) * 0.0074;
    const chinSulcus = -gaussian(dy, -0.068, 0.0065) * gaussian(absF, 0, 0.18) * 0.0052;

    // Nuchal hollow at back of upper neck below occipital protuberance
    const nuchal = -gaussian(dy, -0.062, 0.026) * gaussian(dBack, 0, 0.45) * 0.0045;

    r +=
      (eyeSocket +
        browRidge +
        glabella +
        malar +
        buccal +
        temple +
        noseProj +
        noseBridgeUpper +
        alarWings +
        upperLip +
        mouthLine +
        lowerLip +
        chinSulcus +
        nuchal) *
      faceMask;
  }

  // Smooth blend from pure torso/neck contour below neckBaseY + 0.015 into unified head/neck above
  const headDomainBlend = smoothstep(m.neckBaseY - 0.008, m.neckBaseY + 0.024, y);
  const hx = cTh * r;
  const hz = neckAxisZ + sTh * r;
  out.set(lerp(neckPt.x, hx, headDomainBlend), y, lerp(neckPt.z, hz, headDomainBlend));
}

/**
 * Unified seamless Head + Ears + Neck + Trapezius + Torso skin mesh in canonical standing space (y = 0..totalHeight).
 */
export function createUnifiedHeadNeckTorsoGeometry(
  m: HumanoidMetrics,
  feminine: boolean,
  fullTorso = true,
  garmentFit: TorsoGarmentFit = "tank",
  includeHead = true,
): THREE.BufferGeometry {
  const frontAngle = Math.PI * 0.5;
  const rxH = m.headRadiusX * (feminine ? 0.95 : 1.0);
  const ryH = m.headRadiusY * (feminine ? 0.97 : 1.0);

  const botY = fullTorso ? m.hipY - 0.07 : m.chestY - 0.06;
  const headBotUv = m.headCenterY - 0.128;
  const headTopUv = m.headCenterY + 0.114;

  const torsoYs: number[] = fullTorso
    ? [
        botY,
        m.hipY + 0.02,
        m.waistY - 0.02,
        m.waistY + 0.05,
        m.chestY - 0.04,
        m.chestY + 0.025,
        m.shoulderY - 0.032,
        m.shoulderY - 0.004,
        m.shoulderY + 0.022,
        m.shoulderY + 0.044,
        m.neckBaseY,
      ]
    : [
        botY,
        m.chestY + 0.025,
        m.shoulderY - 0.028,
        m.shoulderY + 0.002,
        m.shoulderY + 0.030,
        m.neckBaseY,
      ];

  const rings: LoftRingDef[] = torsoYs.map((y) => ({
    y,
    rx: 0.1,
    rz: 0.1,
    deform: (theta, out) => {
      const c = evaluateTorsoSkinContour(m, feminine, y, theta, garmentFit);
      out.set(c.x, y, c.z);
    },
  }));

  // Optional high-detail head: the hero uses a dedicated SDF-sculpted head mesh
  // attached to the head bone, so the torso stops at the neck base.
  const headRings = includeHead ? 40 : 0;
  const yStart = m.neckBaseY + 0.010;
  const yCrown = m.headCenterY + ryH - 0.001;
  for (let i = 0; i < headRings; i++) {
    const t = i / (headRings - 1);
    // Slightly cosine-eased near crown so skull dome rounds off smoothly without a flat cap
    const easedT = t < 0.80 ? (t / 0.80) * 0.82 : 0.82 + Math.sin(((t - 0.80) / 0.20) * Math.PI * 0.5) * 0.18;
    const y = lerp(yStart, yCrown, easedT);
    rings.push({
      y,
      cz: -0.010,
      rx: 0.02,
      rz: 0.02,
      deform: (theta, out) => {
        evaluateHeadNeckPoint(m, feminine, garmentFit, y, theta, out);
      },
    });
  }

  const radialSegs = 48;
  const headTorso = buildWatertightLoft(rings, radialSegs, true, true);

  // Seam-free continuous cylindrical facial UV mapping:
  // u uses exact monotonic ring parameter (1 - c/radialSegs -> u=0.5 at +Z front, zero back-seam wraparound smear!),
  // and v clamps smoothly to neutral lower-neck skin band (v=0.015) without any triangle UV jump.
  const pos = headTorso.getAttribute("position") as THREE.BufferAttribute;
  const uv = headTorso.getAttribute("uv") as THREE.BufferAttribute;
  const totalRingVerts = rings.length * (radialSegs + 1);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const v = Math.max(0.014, Math.min(0.992, (y - headBotUv) / (headTopUv - headBotUv)));
    if (i < totalRingVerts) {
      const c = i % (radialSegs + 1);
      // theta = -PI/2 + (c/N)*2PI => +Z front is c = N*0.5 (u=0.5); +X left is c = N*0.25 -> u = 0.5 + atan2(+X,+Z)/2PI = 0.75 when u = 1 - c/N?
      // Check: at c = N*0.25, theta = 0 -> x = +rx, z = 0 -> atan2(+rx, 0) = +PI/2 -> 0.5 + 0.25 = 0.75!
      // At c = N*0.50, theta = +PI/2 -> x = 0, z = +rz -> u = 0.50!
      // At c = N*0.75, theta = +PI -> x = -rx, z = 0 -> u = 0.25!
      const u = 1 - c / radialSegs;
      uv.setXY(i, u, v);
    } else {
      uv.setXY(i, 0.5, y > m.headCenterY ? 0.992 : 0.014);
    }
  }
  uv.needsUpdate = true;

  // Sculpted anatomical external ears (helix rim, antihelix, concha hollow & lobule) angled naturally at 12 deg
  const parts: THREE.BufferGeometry[] = [headTorso];
  for (const side of (includeHead ? [-1, 1] : []) as readonly (-1 | 1)[]) {
    const ear = new THREE.SphereGeometry(0.0185, 14, 12);
    const ePos = ear.getAttribute("position") as THREE.BufferAttribute;
    const eUv = ear.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < ePos.count; i++) {
      const lx = ePos.getX(i);
      const ly = ePos.getY(i);
      const lz = ePos.getZ(i);
      const ny = ly / 0.0185;
      const nz = lz / 0.0185;
      // Taper narrower at lobe (ny < 0), wider at upper helix (ny > 0)
      const widthScale = 0.82 + 0.22 * smoothstep(-0.8, 0.6, ny);
      let x = lx * 0.30;
      const y = ly * 1.46;
      const z = lz * 0.82 * widthScale - y * 0.18;
      // Carve concha bowl on outer face while raising outer helix rim
      const radialBowl = Math.hypot(ny * 0.85, (nz + 0.1) * 1.05);
      if (lx * side > 0) {
        if (radialBowl < 0.62) x -= side * (0.62 - radialBowl) * 0.0065;
        else if (radialBowl < 0.95) x += side * 0.0018;
      }
      const wx = x + side * (rxH * 0.965);
      const wy = y + m.headCenterY - 0.009;
      const wz = z - 0.014;
      ePos.setXYZ(i, wx, wy, wz);
      eUv.setXY(
        i,
        side > 0 ? 0.765 : 0.235,
        Math.max(0.02, Math.min(0.98, (wy - headBotUv) / (headTopUv - headBotUv))),
      );
    }
    ear.computeVertexNormals();
    parts.push(ear);
  }

  const merged = mergeSkinnedParts(parts);
  for (const p of parts) p.dispose();

  applyVertexTone(merged, (p) => {
    const y = p.y;
    const front = Math.abs(angleDiff(Math.atan2(p.x, p.z), frontAngle));
    if (y >= m.neckBaseY - 0.005) {
      const earConcha = gaussian(Math.abs(p.x), rxH * 0.97, 0.014) * gaussian(y, m.headCenterY - 0.009, 0.018) * 0.16;
      // Crisp natural sub-mandibular shadow under chin & jawline
      const subJaw =
        gaussian(y, m.headCenterY - ryH * 0.88, 0.018) *
        gaussian(front, 0, 0.75) *
        0.09;
      const socketAO =
        gaussian(Math.abs(p.x), feminine ? 0.028 : 0.0295, 0.014) *
        gaussian(y, m.headCenterY + 0.009, 0.012) *
        (p.z > 0.04 ? 0.05 : 0);
      return 1.0 - earConcha - subJaw - socketAO;
    }
    const clav = gaussian(front, 0.38, 0.24) * gaussian(y, m.shoulderY - 0.015, 0.020) * 0.08;
    const shoulderMul = feminine ? 0.87 : 1.0;
    const armpit = gaussian(Math.abs(p.x), 0.155 * shoulderMul, 0.038) * gaussian(y, m.chestY + 0.03, 0.048) * 0.14;
    const pecUnder = gaussian(front, 0.34, 0.26) * gaussian(y, m.chestY - 0.02, 0.024) * 0.08;
    return 1.0 - clav - armpit - pecUnder;
  });

  return applyHumanoidSkinWeights(merged, m, "torso", feminine);
}

export type ArmSkinCoverage = "bare" | "shortSleeve" | "longSleeve";

/**
 * Continuous sculpted arm + articulated 5-finger semi-pronated hand:
 * - "bare": full deltoid cap -> biceps/triceps -> elbow -> brachioradialis forearm -> wrist -> palm, thumb & 4 curled fingers
 * - "shortSleeve": starts cleanly tucked inside short-sleeve cuff (zero deltoid poke-through)
 * - "longSleeve": starts cleanly tucked inside long-sleeve wrist cuff (zero sleeve poke-through on blazers/bombers/hoodies)
 */
export function createSkinnedArmGeometry(
  m: HumanoidMetrics,
  side: -1 | 1,
  feminine: boolean,
  coverageOrBare: ArmSkinCoverage | boolean = true,
): THREE.BufferGeometry {
  const coverage: ArmSkinCoverage =
    typeof coverageOrBare === "boolean"
      ? coverageOrBare
        ? "bare"
        : "shortSleeve"
      : coverageOrBare;

  const shoulderSpan = m.shoulderHalfSpan * (feminine ? 0.87 : 1.0);
  const elbowY = m.shoulderY - m.upperArmLength;
  const wristY = elbowY - m.forearmLength;
  const armScale = feminine ? 0.84 : 1.0;

  const rings: LoftRingDef[] = [];

  if (coverage === "bare") {
    rings.push(
      // Tucked shoulder root inside socket (medial wall stays strictly >= 0.134 m so it never clips tank armhole!)
      { y: m.shoulderY + 0.022, cx: side * (shoulderSpan - 0.036), cz: -0.004, rx: 0.038 * armScale, rz: 0.045 * armScale },
      // Sculpted 3-head lateral/anterior/posterior deltoid cap
      {
        y: m.shoulderY - 0.008,
        cx: side * (shoulderSpan - 0.006),
        cz: -0.002,
        rx: 0.053 * armScale,
        rz: 0.058 * armScale,
        deform: (th, out) => {
          const lat = side > 0 ? Math.max(0, Math.cos(th)) : Math.max(0, -Math.cos(th));
          const med = side > 0 ? Math.max(0, -Math.cos(th)) : Math.max(0, Math.cos(th));
          out.x += side * (lat * 0.009 - med * 0.006) * armScale;
        },
      },
      {
        y: m.shoulderY - 0.054,
        cx: side * (shoulderSpan + 0.004),
        cz: -0.001,
        rx: 0.054 * armScale,
        rz: 0.058 * armScale,
        deform: (th, out) => {
          const lat = side > 0 ? Math.max(0, Math.cos(th)) : Math.max(0, -Math.cos(th));
          const med = side > 0 ? Math.max(0, -Math.cos(th)) : Math.max(0, Math.cos(th));
          out.x += side * (lat * 0.008 - med * 0.007) * armScale;
        },
      },
      // Deltoid-biceps transition & athletic biceps peak (+Z) / triceps horseshoe (-Z)
      {
        y: m.shoulderY - 0.112,
        cx: side * (shoulderSpan + 0.003),
        rx: 0.048 * armScale,
        rz: 0.054 * armScale,
        deform: (th, out) => {
          const med = side > 0 ? Math.max(0, -Math.cos(th)) : Math.max(0, Math.cos(th));
          out.x -= side * med * 0.004 * armScale;
          const bicep = Math.max(0, Math.sin(th)) * 0.0065 * armScale;
          const tricep = Math.max(0, -Math.sin(th)) * 0.0055 * armScale;
          out.z += bicep - tricep;
        },
      },
      {
        y: m.shoulderY - 0.185,
        cx: side * (shoulderSpan + 0.001),
        rx: 0.045 * armScale,
        rz: 0.050 * armScale,
        deform: (th, out) => {
          const bicep = Math.max(0, Math.sin(th)) * 0.0055 * armScale;
          const tricep = Math.max(0, -Math.sin(th)) * 0.0035 * armScale;
          out.z += bicep - tricep;
        },
      },
      { y: elbowY + 0.026, cx: side * shoulderSpan, rx: 0.039 * armScale, rz: 0.042 * armScale },
    );
  } else if (coverage === "shortSleeve") {
    // Tucked smoothly inside short-sleeve cuff above biceps
    const sleeveInsertY = m.shoulderY - 0.078;
    rings.push(
      { y: sleeveInsertY, cx: side * shoulderSpan, rx: 0.033 * armScale, rz: 0.035 * armScale },
      { y: m.shoulderY - 0.120, cx: side * shoulderSpan, rx: 0.045 * armScale, rz: 0.048 * armScale },
      { y: m.shoulderY - 0.195, cx: side * shoulderSpan, rx: 0.042 * armScale, rz: 0.045 * armScale },
      { y: elbowY + 0.026, cx: side * shoulderSpan, rx: 0.038 * armScale, rz: 0.040 * armScale },
    );
  }

  if (coverage !== "longSleeve") {
    // Elbow olecranon & brachioradialis upper-forearm swell down to wrist
    rings.push(
      {
        y: elbowY - 0.004,
        cx: side * shoulderSpan,
        cz: -0.002,
        rx: 0.040 * armScale,
        rz: 0.042 * armScale,
      },
      {
        y: elbowY - 0.048,
        cx: side * shoulderSpan,
        cz: 0.002,
        rx: 0.042 * armScale,
        rz: 0.044 * armScale,
        deform: (th, out) => {
          // Brachioradialis anterior-lateral forearm contour
          out.z += Math.max(0, Math.sin(th)) * 0.0035 * armScale;
        },
      },
      { y: elbowY - 0.118, cx: side * shoulderSpan, cz: 0.001, rx: 0.035 * armScale, rz: 0.037 * armScale },
      { y: elbowY - 0.190, cx: side * shoulderSpan, rx: 0.027 * armScale, rz: 0.031 * armScale },
    );
  } else {
    // Long-sleeve mode: tucked cleanly 4.2 cm inside jacket/shirt wrist cuff so sleeves NEVER clip
    rings.push(
      { y: wristY + 0.044, cx: side * shoulderSpan, rx: 0.019 * armScale, rz: 0.022 * armScale },
      { y: wristY + 0.022, cx: side * shoulderSpan, rx: 0.021 * armScale, rz: 0.026 * armScale },
    );
  }

  // Semi-pronated anatomical wrist & metacarpal palm (palm faces inward -side*X toward thigh, thumb +Z forward)
  const knuckleY = wristY - 0.074 * armScale;
  rings.push(
    { y: wristY + 0.008, cx: side * shoulderSpan, rx: 0.020 * armScale, rz: 0.028 * armScale },
    { y: wristY - 0.006, cx: side * shoulderSpan, cz: 0.002, rx: 0.019 * armScale, rz: 0.030 * armScale },
    {
      y: wristY - 0.034 * armScale,
      cx: side * (shoulderSpan + 0.002),
      cz: 0.004 * armScale,
      rx: 0.017 * armScale,
      rz: 0.039 * armScale,
    },
    {
      y: wristY - 0.058 * armScale,
      cx: side * (shoulderSpan + 0.001),
      cz: 0.003 * armScale,
      rx: 0.015 * armScale,
      rz: 0.041 * armScale,
    },
    {
      y: knuckleY,
      cx: side * (shoulderSpan - 0.001),
      cz: 0.002 * armScale,
      rx: 0.013 * armScale,
      rz: 0.039 * armScale,
    },
  );

  const armAndPalm = buildWatertightLoft(rings, 18, true, true);
  const handParts: THREE.BufferGeometry[] = [armAndPalm];

  // Opposable 3-segment thumb emerging from radial/anterior border (+Z) and curving naturally forward-downward
  handParts.push(
    loftCurveStrap(
      [
        new THREE.Vector3(side * (shoulderSpan - 0.003 * armScale), wristY - 0.026 * armScale, 0.026 * armScale),
        new THREE.Vector3(side * (shoulderSpan - 0.009 * armScale), wristY - 0.050 * armScale, 0.042 * armScale),
        new THREE.Vector3(side * (shoulderSpan - 0.014 * armScale), wristY - 0.072 * armScale, 0.045 * armScale),
        new THREE.Vector3(side * (shoulderSpan - 0.017 * armScale), wristY - 0.088 * armScale, 0.041 * armScale),
      ],
      0.0082 * armScale,
      0.0076 * armScale,
      6,
      7,
      0.74,
    ),
  );

  // 4 distinct sculpted, naturally relaxed curled fingers (index -> middle -> ring -> pinky along Z)
  const fingerSpecs: Array<[number, number, number, number]> = [
    // [zOffset, length, radius, curlInward]
    [0.030, 0.072, 0.0064, 0.016], // index
    [0.010, 0.079, 0.0066, 0.018], // middle
    [-0.012, 0.074, 0.0063, 0.020], // ring
    [-0.032, 0.060, 0.0055, 0.021], // pinky
  ];
  for (const [zf, len, rad, curl] of fingerSpecs) {
    const z0 = (zf + 0.002) * armScale;
    const x0 = side * (shoulderSpan + 0.001 * armScale);
    const L = len * armScale;
    const C = curl * armScale;
    handParts.push(
      loftCurveStrap(
        [
          new THREE.Vector3(x0, knuckleY + 0.004 * armScale, z0),
          new THREE.Vector3(x0 - side * C * 0.22, knuckleY - L * 0.42, z0 + 0.002 * armScale),
          new THREE.Vector3(x0 - side * C * 0.65, knuckleY - L * 0.76, z0 + 0.003 * armScale),
          new THREE.Vector3(x0 - side * C * 1.05, knuckleY - L * 0.98, z0 + 0.002 * armScale),
        ],
        rad * armScale,
        rad * 0.92 * armScale,
        6,
        6,
        0.72,
      ),
    );
  }

  const merged = mergeSkinnedParts(handParts);
  for (const g of handParts) g.dispose();

  const uv = merged.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.10, 0.02);
  uv.needsUpdate = true;

  applyVertexTone(merged, (p) => {
    const inner = gaussian(p.x - side * shoulderSpan, -side * 0.032, 0.026) * 0.06;
    const elbowCrease = gaussian(p.y, elbowY, 0.024) * (p.z > 0 ? 0.06 : 0.03);
    const fingerCrease = p.y < knuckleY ? gaussian((p.x - side * shoulderSpan) * side, -0.012, 0.015) * 0.05 : 0;
    return 1.0 - inner - elbowCrease - fingerCrease;
  });

  return applyHumanoidSkinWeights(merged, m, side === 1 ? "armL" : "armR", feminine);
}

export type LegSkinCoverage = "shorts" | "trousers";

/**
 * Continuous skinned leg:
 * - "shorts": sculpted quadriceps -> patella kneecap -> gastrocnemius calf heads -> Achilles & ankle
 * - "trousers": compact ankle segment tucked cleanly inside trouser hem & shoe collar (zero trouser poke-through)
 */
export function createSkinnedLegGeometry(
  m: HumanoidMetrics,
  side: -1 | 1,
  feminine: boolean,
  startYOrCoverage: number | LegSkinCoverage = "shorts",
): THREE.BufferGeometry {
  const hipSpan = m.hipHalfSpan * (feminine ? 1.04 : 1.0);
  const legScale = feminine ? 0.90 : 1.0;

  let rings: LoftRingDef[];
  let topY: number;

  if (startYOrCoverage === "trousers") {
    topY = m.ankleY + 0.052;
    rings = [
      { y: topY, cx: side * hipSpan, rx: 0.028 * legScale, rz: 0.030 * legScale },
      { y: m.ankleY + 0.018, cx: side * hipSpan, rx: 0.032 * legScale, rz: 0.034 * legScale },
      { y: m.ankleY - 0.010, cx: side * hipSpan, rx: 0.031 * legScale, rz: 0.033 * legScale },
    ];
  } else {
    topY = typeof startYOrCoverage === "number" ? startYOrCoverage : m.hipY - 0.22;
    rings = [
      // Tucked smoothly inside shorts leg hem
      { y: topY, cx: side * hipSpan, rx: 0.064 * legScale, rz: 0.068 * legScale },
      {
        y: lerp(topY, m.kneeY, 0.48),
        cx: side * hipSpan,
        cz: 0.003,
        rx: 0.066 * legScale,
        rz: 0.070 * legScale,
        deform: (th, out) => {
          // Vastus medialis & rectus femoris quad sweep
          out.z += Math.max(0, Math.sin(th)) * 0.005 * legScale;
        },
      },
      { y: m.kneeY + 0.038, cx: side * hipSpan, cz: 0.002, rx: 0.056 * legScale, rz: 0.058 * legScale },
      // Patella kneecap (+Z) & popliteal hollow (-Z)
      {
        y: m.kneeY,
        cx: side * hipSpan,
        rx: 0.052 * legScale,
        rz: 0.055 * legScale,
        deform: (th, out) => {
          const patella = gaussian(angleDiff(th, Math.PI * 0.5), 0, 0.35) * 0.0045 * legScale;
          const popliteal = gaussian(angleDiff(th, -Math.PI * 0.5), 0, 0.40) * 0.0040 * legScale;
          out.z += patella - popliteal;
        },
      },
      { y: m.kneeY - 0.052, cx: side * hipSpan, cz: -0.003, rx: 0.052 * legScale, rz: 0.056 * legScale },
      // Athletic gastrocnemius calf belly
      {
        y: m.kneeY - 0.122,
        cx: side * hipSpan,
        cz: -0.009,
        rx: 0.056 * legScale,
        rz: 0.064 * legScale,
        deform: (th, out) => {
          out.z -= Math.max(0, -Math.sin(th)) * 0.005 * legScale;
        },
      },
      { y: m.kneeY - 0.220, cx: side * hipSpan, cz: -0.005, rx: 0.044 * legScale, rz: 0.048 * legScale },
      { y: m.ankleY + 0.062, cx: side * hipSpan, cz: -0.002, rx: 0.035 * legScale, rz: 0.038 * legScale },
      { y: m.ankleY - 0.008, cx: side * hipSpan, rx: 0.032 * legScale, rz: 0.034 * legScale },
    ];
  }

  const leg = buildWatertightLoft(rings, 18, true, true);
  const uv = leg.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.10, 0.02);
  uv.needsUpdate = true;

  applyVertexTone(leg, (p) => {
    const hemShadow = smoothstep(topY - 0.08, topY - 0.01, p.y) * 0.13;
    const kneeBack = gaussian(p.y, m.kneeY, 0.032) * (p.z < 0 ? 0.11 : 0.03);
    return 1.0 - hemShadow - kneeBack;
  });

  return applyHumanoidSkinWeights(leg, m, side === 1 ? "legL" : "legR", feminine);
}

/**
 * Recessed almond eye geometry with polar UVs for createHumanEyeTexture() PLUS
 * anatomical vertex-color pupil/iris/limbal-ring/sclera fallback when untextured.
 */
export function createAdultEyeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(ADULT_EYE_RADIUS, 20, 16);
  geo.rotateX(Math.PI * 0.5);
  geo.scale(1.0, 0.96, 0.72);

  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const uv = geo.getAttribute("uv") as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / ADULT_EYE_RADIUS;
    const y = pos.getY(i) / (ADULT_EYE_RADIUS * 0.96);
    const z = pos.getZ(i) / (ADULT_EYE_RADIUS * 0.72);
    // Planar corneal UV mapping so (u=0.5, v=0.5) is dead-center on the +Z pupil without polar pinching
    if (z >= 0) {
      uv.setXY(i, 0.5 + x * 0.46, 0.5 + y * 0.46);
    } else {
      uv.setXY(i, 0.04, 0.04);
    }
    const rFront = Math.hypot(x, y);
    // Crisp corneal catchlight even in untextured vertex-color fallback
    const catchDist = Math.hypot(x + 0.16, y - 0.18);
    if (z > 0 && catchDist < 0.095) {
      c.setRGB(0.98, 0.98, 1.0);
    } else if (z > 0 && rFront < 0.23) {
      c.setRGB(0.022, 0.022, 0.028); // deep pupil
    } else if (z > 0 && rFront < 0.54) {
      const limbal = rFront > 0.45 ? 0.36 : 1.0;
      c.setRGB(0.28 * limbal, 0.19 * limbal, 0.11 * limbal); // warm iris + dark limbal ring
    } else {
      const lidShade = 0.88 - Math.max(0, y) * 0.24;
      c.setRGB(lidShade, lidShade * 0.97, lidShade * 0.94); // natural shaded sclera
    }
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  uv.needsUpdate = true;
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return geo;
}

/**
 * Sleek almond tarsal eyelids with a crisp dark upper eyelash margin:
 * - Wide-open at resting `eyelid.rotation.x = 0.24` (revealing >92% of iris, 100% of pupil & white sclera corners!)
 * - Closes smoothly across the eye during periodic blinks (`rotation.x -> 1.09`)
 */
export function createAdultEyelidGeometry(): { upper: THREE.BufferGeometry; lower: THREE.BufferGeometry } {
  const upper = new THREE.SphereGeometry(
    ADULT_EYE_RADIUS * 1.045,
    16,
    7,
    0,
    Math.PI,
    Math.PI * 0.06,
    Math.PI * 0.27,
  );
  upper.scale(1.04, 0.96, 0.73);
  // Pre-rotated -0.24 rad so resting rig rotation.x = +0.24 places lash margin naturally across top 15% of iris (zero sclera above iris!)
  upper.rotateX(-0.24);
  const uUv = upper.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uUv.count; i++) uUv.setXY(i, 0.10, 0.02);
  uUv.needsUpdate = true;
  upper.computeBoundingBox();
  const minUpperY = upper.boundingBox!.min.y;
  applyVertexTone(upper, (p) => {
    // Crisp dark espresso eyelash fringe along the lowest 1.8 mm of the upper eyelid!
    const lashBlend = smoothstep(minUpperY + 0.0003, minUpperY + 0.0013, p.y);
    return lerp(0.24, 0.95, lashBlend);
  });

  const lower = new THREE.SphereGeometry(
    ADULT_EYE_RADIUS * 1.035,
    14,
    4,
    0,
    Math.PI,
    Math.PI * 0.74,
    Math.PI * 0.16,
  );
  lower.scale(1.03, 0.96, 0.72);
  const lUv = lower.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < lUv.count; i++) lUv.setXY(i, 0.10, 0.02);
  lUv.needsUpdate = true;
  applyVertexTone(lower, (p) => (p.y > -0.0068 ? 0.84 : 0.95));
  return { upper, lower };
}

export type HairStyleKind = "crop" | "bob" | "ponytail" | "cap" | "bald";

/**
 * Builds a closed, skull-hugging men's / short-tapered hair shell with natural occipital nape taper,
 * clean ear cutouts, temple sideburns, and sculpted crown locks — built in head-local space (headCenterY = 0).
 */
function buildFittedHairVolume(
  rxH: number,
  ryH: number,
  rzH: number,
  opts: {
    napeY: number;
    crownLoft: number;
    quiffLoft: number;
    sideThickness: number;
    pulledBack?: boolean;
    underCap?: boolean;
  },
): THREE.BufferGeometry {
  const frontAngle = Math.PI * 0.5;
  const rows = 16;
  const segs = 36;
  const cols = segs + 1;
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];

  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1);

    for (let c = 0; c <= segs; c++) {
      const u = c / segs;
      const th = -Math.PI * 0.5 + u * Math.PI * 2;
      const dF = Math.abs(angleDiff(th, frontAngle));
      const dB = Math.abs(angleDiff(th, -frontAngle));
      const dEar = Math.min(Math.abs(angleDiff(th, 0.14)), Math.abs(angleDiff(th, Math.PI - 0.14)));

      // Hairline contour:
      // - underCap: low front fringe at y ~ 0.22*ryH so dark hair fills the backwards-cap keyhole arch cleanly!
      // - crop (!pulledBack): natural masculine horizontal/widow's-peak fringe with slight temple recession
      // - pulledBack (ponytail): sleek swept-back hairline
      let foreheadLine: number;
      if (opts.underCap) {
        foreheadLine = ryH * 0.20 * (1 - smoothstep(0.55, 0.95, dF));
      } else if (opts.pulledBack) {
        foreheadLine = ryH * 0.44 * Math.pow(Math.max(0, Math.cos((dF / 0.95) * Math.PI * 0.5)), 1.15);
      } else {
        const templeRecess = gaussian(dF, 0.46, 0.15) * 0.008;
        const fringeDip = -gaussian(dF, 0, 0.18) * 0.004;
        const lateralDrop = 1 - smoothstep(0.62, 0.95, dF);
        foreheadLine = (ryH * 0.34 + templeRecess + fringeDip) * lateralDrop;
      }
      const earArch = gaussian(dEar, 0, 0.24) * (ryH * 0.16);
      const sideburnDip = -gaussian(dF, 0.98, 0.12) * (opts.pulledBack ? 0.012 : 0.022);
      const napeDrop = opts.napeY * Math.pow(Math.max(0, Math.cos((Math.min(Math.PI, dB) / 1.35) * Math.PI * 0.5)), 1.2);
      const minHairY =
        dF < 0.95
          ? foreheadLine + sideburnDip
          : Math.max(napeDrop, -0.014 + earArch + sideburnDip);

      const y = lerp(minHairY, ryH + opts.crownLoft, Math.pow(t, 0.88));
      // Match neurocranium dome (centered at y = +0.012, z = -0.010, sRz = rzH * 1.03)
      const cranNormY = (y - 0.012) / Math.max(0.06, ryH - 0.012 + Math.max(0, opts.crownLoft));
      const lat = cranNormY > 0
        ? Math.sqrt(Math.max(0.0006, 1 - Math.min(0.999, cranNormY * cranNormY)))
        : Math.sqrt(Math.max(0.04, 1 - Math.pow(cranNormY * 0.88, 2)));

      // Taper fade thin at lower nape/sideburns, fuller at upper temples & crown
      const rootTaper = smoothstep(0.0, 0.24, t);
      const wave = Math.sin(th * 11 + t * 5.5) * 0.0020 * rootTaper * (opts.pulledBack ? 0.35 : 1.0);
      const quiff =
        opts.quiffLoft *
        gaussian(dF, 0, 0.55) *
        smoothstep(0.18, 0.65, t) *
        (1 - smoothstep(0.75, 0.98, t));

      const thickX = rxH * 1.015 * lat + (opts.sideThickness * rootTaper + 0.0024) * (1 - 0.45 * Math.pow(t, 3)) + wave;
      const occiputShift = -0.010 * smoothstep(-0.07, -0.01, y);
      const thickZ = rzH * 1.045 * lat + (opts.sideThickness * 1.08 * rootTaper + 0.0028) * (1 - 0.45 * Math.pow(t, 3)) + wave;

      pos.push(
        Math.cos(th) * thickX,
        y + quiff * 0.55,
        occiputShift + Math.sin(th) * thickZ + quiff,
      );
      uvs.push(u, t);
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < segs; c++) {
      const a = r * cols + c;
      const b = (r + 1) * cols + c;
      const d = (r + 1) * cols + c + 1;
      const e = r * cols + c + 1;
      idx.push(a, b, e, b, d, e);
    }
  }
  // Crown cap
  const ti = pos.length / 3;
  const rs = (rows - 1) * cols;
  pos.push(0, ryH + opts.crownLoft, -0.008);
  uvs.push(0.5, 1);
  for (let c = 0; c < segs; c++) idx.push(ti, rs + c + 1, rs + c);

  // Inner skull-seal rim at r=0 so lower hairline never shows hollow underside
  const bi = pos.length / 3;
  pos.push(0, 0.015, -0.010);
  uvs.push(0.5, 0);
  for (let c = 0; c < segs; c++) idx.push(bi, c, c + 1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Layered sculpted hair & headwear geometries in head-local coordinates (centered at headCenterY = 0).
 */
export function createLayeredHairGeometry(
  m: HumanoidMetrics,
  style: HairStyleKind,
  feminine: boolean,
): {
  crown: THREE.BufferGeometry | null;
  ponytail: THREE.BufferGeometry | null;
  capCrown: THREE.BufferGeometry | null;
  capVisor: THREE.BufferGeometry | null;
  capStrap: THREE.BufferGeometry | null;
} {
  if (style === "bald") {
    return { crown: null, ponytail: null, capCrown: null, capVisor: null, capStrap: null };
  }

  const rxH = m.headRadiusX * (feminine ? 0.95 : 1.0);
  const ryH = m.headRadiusY * (feminine ? 0.97 : 1.0);
  const rzH = m.headRadiusZ * (feminine ? 0.96 : 1.0);
  const frontAngle = Math.PI * 0.5;

  const shadeHairRoots = (geo: THREE.BufferGeometry, minY: number, maxY: number) => {
    applyVertexTone(geo, (p) => {
      const t = Math.max(0, Math.min(1, (p.y - minY) / (maxY - minY || 1)));
      const strandVar = 0.045 * Math.sin(p.x * 85 + p.z * 65);
      return 0.74 + t * 0.24 + strandVar;
    });
  };

  if (style === "cap") {
    // Clean tapered low-fade hair hugging nape, temple sideburns & forehead keyhole, tucked cleanly inside capCrown
    const crown = buildFittedHairVolume(rxH * 1.004, ryH * 0.94, rzH * 1.012, {
      napeY: -0.066,
      crownLoft: -0.004,
      quiffLoft: 0.0,
      sideThickness: 0.0026,
      pulledBack: true,
      underCap: true,
    });
    shadeHairRoots(crown, -0.066, ryH);

    // Snug, low-profile 6-panel backwards baseball cap enclosing full neurocranium & occiput cleanly
    const cRows = 13;
    const cSegs = 32;
    const pos: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    const rxCap = rxH * 1.072;
    const ryCap = ryH * 0.98;
    const rzCap = rzH * 1.125;
    const capCz = -0.012;

    for (let r = 0; r < cRows; r++) {
      const v = r / (cRows - 1);
      const phi = 0.02 + v * (Math.PI * 0.5 - 0.02);
      const lat = Math.max(0.025, Math.cos(phi));
      for (let c = 0; c <= cSegs; c++) {
        const u = c / cSegs;
        const theta = -Math.PI * 0.5 + u * Math.PI * 2;
        const dEar = Math.min(Math.abs(angleDiff(theta, 0.12)), Math.abs(angleDiff(theta, Math.PI - 0.12)));
        const rimTilt = Math.sin(theta) * 0.014;
        const earCut = gaussian(dEar, 0, 0.28) * 0.013 * (1 - v);
        // Backwards snapback cap: visor is in back (-Z), so semi-circular snapback keyhole arch faces FORWARD (+Z forehead)!
        const dFrontKey = Math.abs(angleDiff(theta, frontAngle));
        const keyhole =
          dFrontKey < 0.26 && v < 0.28
            ? (1 - v / 0.28) * 0.018 * Math.cos((dFrontKey / 0.26) * Math.PI * 0.5)
            : 0;
        const seam = 1 + 0.0028 * Math.cos(u * Math.PI * 12) * (1 - v * 0.5);
        const y = 0.012 + rimTilt * (1 - v * 0.7) + earCut + keyhole + Math.sin(phi) * ryCap;
        pos.push(
          rxCap * lat * Math.cos(theta) * seam,
          y,
          capCz + rzCap * lat * Math.sin(theta) * seam,
        );
        uvs.push(u, v);
      }
    }
    const cols = cSegs + 1;
    for (let r = 0; r < cRows - 1; r++) {
      for (let c = 0; c < cSegs; c++) {
        const a = r * cols + c;
        const b = (r + 1) * cols + c;
        const d = (r + 1) * cols + c + 1;
        const e = r * cols + c + 1;
        idx.push(a, b, e, b, d, e);
      }
    }
    // Top cap button/crown closure
    const topIdx = pos.length / 3;
    const topStart = (cRows - 1) * cols;
    pos.push(0, 0.014 + ryCap, capCz);
    uvs.push(0.5, 1);
    for (let c = 0; c < cSegs; c++) idx.push(topIdx, topStart + c + 1, topStart + c);

    // Sweatband inner rim return so cap never looks paper-thin
    const bandIdx = pos.length / 3;
    for (let c = 0; c <= cSegs; c++) {
      const p3 = c * 3;
      pos.push(pos[p3] * 0.93, pos[p3 + 1] + 0.003, capCz + (pos[p3 + 2] - capCz) * 0.93);
      uvs.push(c / cSegs, 0);
    }
    for (let c = 0; c < cSegs; c++) {
      const a = c;
      const b = c + 1;
      const d = bandIdx + c + 1;
      const e = bandIdx + c;
      idx.push(a, b, d, a, d, e);
    }

    const capCrown = new THREE.BufferGeometry();
    capCrown.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    capCrown.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    capCrown.setIndex(idx);
    capCrown.computeVertexNormals();

    // Sculpted curved rear visor (-Z) angled naturally downward
    const visorW = rxH * 1.66;
    const capVisor = new THREE.BoxGeometry(visorW, 0.0065, 0.076, 12, 1, 6);
    const vp = capVisor.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < vp.count; i++) {
      const x = vp.getX(i);
      const y = vp.getY(i);
      const z = vp.getZ(i);
      const backT = Math.max(0, Math.min(1, (0.038 - z) / 0.076));
      const nx = x / (visorW * 0.5);
      const rw = Math.sqrt(Math.max(0.66, 1 - Math.pow(backT, 1.8) * 0.30));
      vp.setXYZ(
        i,
        x * rw,
        y - nx * nx * 0.013 * (0.35 + backT * 0.65) - backT * 0.014,
        z - (1 - rw) * 0.004,
      );
    }
    capVisor.translate(0, -0.002, capCz - rzCap - 0.020);
    capVisor.computeVertexNormals();
    applyVertexTone(capCrown, (p) => 0.88 + Math.max(0, p.y) * 1.0);
    applyVertexTone(capVisor, (p) => (p.y < -0.008 ? 0.80 : 0.97));

    // Front snapback adjustment strap bridging across the keyhole arch on the forehead (+Z)
    const strapPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i++) {
      const th = lerp(frontAngle - 0.27, frontAngle + 0.27, i / 8);
      strapPts.push(new THREE.Vector3(rxCap * 1.002 * Math.cos(th), 0.027, capCz + rzCap * 1.006 * Math.sin(th)));
    }
    const capStrap = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strapPts), 12, 0.0028, 6, false);
    capStrap.scale(1, 1.5, 0.7);
    applyVertexTone(capStrap, () => 0.84);

    return { crown, ponytail: null, capCrown, capVisor, capStrap };
  }

  if (style === "crop") {
    // Full cohesive men's short textured haircut with natural front quiff, temple taper & nape coverage (zero horns!)
    const crown = buildFittedHairVolume(rxH, ryH, rzH, {
      napeY: -0.072,
      crownLoft: 0.014,
      quiffLoft: 0.014,
      sideThickness: 0.0075,
      pulledBack: false,
    });
    shadeHairRoots(crown, -0.072, ryH + 0.022);
    return { crown, ponytail: null, capCrown: null, capVisor: null, capStrap: null };
  }

  if (style === "bob") {
    // Continuous, thick, closed 3D jaw-length bob with crown part, curtain bangs & turned-in ends (zero gaps!)
    const rows = 16;
    const segs = 32;
    const cols = segs + 1;
    const pos: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];

    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1);
      // Outer hair curtain from chin-level (-0.118) continuously up to closed crown (+ryH + 0.015)
      const yB = lerp(-0.118, ryH + 0.015, t);
      // Face opening narrows gracefully into curtain bangs on forehead, closing completely at crown (t >= 0.72)
      const openA =
        t < 0.42
          ? 0.70
          : t < 0.76
            ? 0.70 * Math.cos(((t - 0.42) / 0.34) * Math.PI * 0.5)
            : 0.0;
      const thStart = frontAngle + openA;
      const thSpan = Math.PI * 2 - openA * 2;

      // Natural bob bell silhouette: sits cleanly outside skull/forehead (+8 mm) with zero forehead intersection!
      const tipTuck = smoothstep(0.0, 0.22, t);
      const crownDome = t > 0.56 ? Math.max(0.02, Math.cos(((t - 0.56) / 0.44) * Math.PI * 0.5)) : 1.0;
      const rx = rxH * (1.05 + 0.14 * tipTuck) * crownDome;
      const rz = rzH * (1.08 + 0.12 * tipTuck) * crownDome;
      const cz = -0.008 * crownDome;

      for (let c = 0; c <= segs; c++) {
        const u = c / segs;
        const th = thStart + u * thSpan;
        const strand = Math.sin(th * 10 + t * 3.5) * 0.0028 * crownDome;
        const crownLift = smoothstep(0.60, 1.0, t) * 0.009;
        const partDip = t > 0.78 && Math.abs(Math.cos(th)) < 0.16 ? -0.0025 * (t - 0.78) * 4 : 0;
        pos.push(
          Math.cos(th) * (rx + strand),
          yB + crownLift + partDip,
          cz + Math.sin(th) * (rz + strand),
        );
        uvs.push(u, t);
      }
    }

    // Inner lining layer so bob has real hair volume thickness around cheeks & neck (never hollow!)
    const innerBase = pos.length / 3;
    for (let r = 0; r < rows; r++) {
      const oRow = r * cols;
      const t = r / (rows - 1);
      const shrink = t > 0.72 ? 0.96 : 0.87;
      for (let c = 0; c <= segs; c++) {
        const p3 = (oRow + c) * 3;
        pos.push(pos[p3] * shrink, pos[p3 + 1] + 0.003, -0.010 + (pos[p3 + 2] + 0.010) * shrink);
        uvs.push(c / segs, t);
      }
    }

    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < segs; c++) {
        // Outer shell
        const a = r * cols + c;
        const b = (r + 1) * cols + c;
        const d = (r + 1) * cols + c + 1;
        const e = r * cols + c + 1;
        idx.push(a, b, e, b, d, e);
        // Inner lining (reversed winding)
        const ia = innerBase + a;
        const ib = innerBase + b;
        const id = innerBase + d;
        const ie = innerBase + e;
        idx.push(ia, ie, ib, ib, ie, id);
      }
    }
    // Stitch bottom hem & front bang edges between outer and inner shells
    for (let c = 0; c < segs; c++) {
      idx.push(c, c + 1, innerBase + c + 1, c, innerBase + c + 1, innerBase + c);
    }
    for (let r = 0; r < rows - 1; r++) {
      const l0 = r * cols;
      const l1 = (r + 1) * cols;
      idx.push(l0, innerBase + l0, innerBase + l1, l0, innerBase + l1, l1);
      const r0 = r * cols + segs;
      const r1 = (r + 1) * cols + segs;
      idx.push(r0, r1, innerBase + r1, r0, innerBase + r1, innerBase + r0);
    }
    // Crown center cap
    const topCenter = pos.length / 3;
    const topRing = (rows - 1) * cols;
    pos.push(0, ryH + 0.016, -0.010);
    uvs.push(0.5, 1);
    for (let c = 0; c < segs; c++) idx.push(topCenter, topRing + c + 1, topRing + c);

    const crown = new THREE.BufferGeometry();
    crown.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    crown.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    crown.setIndex(idx);
    crown.computeVertexNormals();
    shadeHairRoots(crown, -0.118, ryH + 0.016);
    return { crown, ponytail: null, capCrown: null, capVisor: null, capStrap: null };
  }

  // "ponytail": Sleek gathered hair volume covering crown, temples & occipital nape + sculpted S-curve ponytail
  const crown = buildFittedHairVolume(rxH, ryH, rzH, {
    napeY: -0.072,
    crownLoft: 0.010,
    quiffLoft: 0.004,
    sideThickness: 0.0065,
    pulledBack: true,
  });
  shadeHairRoots(crown, -0.072, ryH + 0.010);

  const tailRings: LoftRingDef[] = [
    { y: 0.008, cz: 0.006, rx: 0.019, rz: 0.019 },
    { y: -0.010, cz: -0.008, rx: 0.022, rz: 0.021 },
    { y: -0.052, cz: -0.028, rx: 0.034, rz: 0.028 },
    { y: -0.115, cz: -0.036, rx: 0.031, rz: 0.025 },
    { y: -0.175, cz: -0.028, rx: 0.021, rz: 0.018 },
    { y: -0.225, cz: -0.016, rx: 0.008, rz: 0.008 },
  ];
  const ponytail = buildWatertightLoft(tailRings, 14, true, true);
  shadeHairRoots(ponytail, -0.225, 0.008);
  return { crown, ponytail, capCrown: null, capVisor: null, capStrap: null };
}
