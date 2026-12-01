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
    const s = Math.max(0.50, Math.min(1.06, shadeAt(v)));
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
    const c = curve.getPointAt(u);
    const t = curve.getTangentAt(u).normalize();
    nrm.crossVectors(t, sideRef);
    if (nrm.lengthSq() < 1e-4) nrm.set(0, 0, 1);
    nrm.normalize();
    bin.crossVectors(nrm, t).normalize();
    for (let r = 0; r <= radial; r++) {
      const th = (r / radial) * Math.PI * 2;
      const bw = Math.cos(th) * halfW;
      const nt = Math.sin(th) * halfT;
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
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Canonical adult eye placement in head-center space (+Z front).
 * Smaller, deeply recessed eyes eliminate the "ping-pong doll eyes" effect.
 */
export function recessedEyeOffset(m: HumanoidMetrics, feminine: boolean): THREE.Vector3 {
  return new THREE.Vector3(
    feminine ? 0.0260 : 0.0275,
    0.0085,
    Math.min(0.0815, m.headRadiusZ * 0.875),
  );
}
export const ADULT_EYE_RADIUS = 0.0092;

/**
 * Unified seamless Head + Ears + Neck + Trapezius + Torso skin mesh in canonical standing space (y = 0..totalHeight).
 * Zero horizontal neck/skull seam; cylindrical facial UV aligns 1:1 with createHeadAlbedoMap().
 */
export function createUnifiedHeadNeckTorsoGeometry(
  m: HumanoidMetrics,
  feminine: boolean,
  fullTorso = true,
): THREE.BufferGeometry {
  const frontAngle = Math.PI * 0.5;
  const rxH = m.headRadiusX * (feminine ? 0.94 : 1.0);
  const ryH = m.headRadiusY * (feminine ? 0.97 : 1.0);
  const rzH = m.headRadiusZ * (feminine ? 0.95 : 1.0);
  const shoulderMul = feminine ? 0.87 : 1.0;

  // Lower torso + upper chest + neck + head in ONE continuous loft from waist/hip to crown
  const botY = fullTorso ? m.hipY - 0.07 : m.chestY - 0.075;
  const neckJoinY = m.headCenterY - ryH * 0.78;
  const headBotUv = m.headCenterY - 0.130;
  const headTopUv = m.headCenterY + 0.110;

  const rings: LoftRingDef[] = [];

  if (fullTorso) {
    rings.push(
      { y: botY, cz: 0.002, rx: 0.140 * (feminine ? 1.04 : 0.98), rz: 0.096 },
      { y: m.hipY + 0.02, cz: 0.002, rx: 0.152 * (feminine ? 1.05 : 0.98), rz: 0.104 },
      { y: m.waistY - 0.02, cz: 0.0, rx: 0.142 * (feminine ? 0.86 : 0.98), rz: 0.094 },
      { y: m.waistY + 0.04, cz: -0.002, rx: 0.147 * (feminine ? 0.88 : 1.0), rz: 0.098 },
      { y: m.chestY - 0.04, cz: 0.002, rx: 0.160 * shoulderMul, rz: 0.106 },
    );
  } else {
    rings.push({ y: botY, cz: 0.004, rx: 0.142 * shoulderMul, rz: 0.092 });
  }

  // Chest -> shoulders -> trapezius -> neck base -> upper neck
  rings.push(
    {
      y: m.chestY + 0.025,
      cz: 0.004,
      rx: 0.164 * shoulderMul,
      rz: 0.106,
      deform: (theta, out) => {
        const dF = Math.abs(angleDiff(theta, frontAngle));
        const dB = Math.abs(angleDiff(theta, -Math.PI * 0.5));
        const pec = gaussian(dF, 0.36, 0.26) * (feminine ? 0.011 : 0.012);
        const sternum = -gaussian(dF, 0, 0.12) * 0.005;
        const spine = -gaussian(dB, 0, 0.15) * 0.006;
        out.z += pec + sternum - spine;
      },
    },
    {
      y: m.shoulderY - 0.018,
      cz: 0.001,
      rx: 0.174 * shoulderMul,
      rz: 0.088,
      deform: (theta, out) => {
        const dF = Math.abs(angleDiff(theta, frontAngle));
        out.z += -gaussian(dF, 0, 0.18) * 0.006 + gaussian(dF, 0.45, 0.25) * 0.005;
      },
    },
    {
      y: m.shoulderY + 0.022,
      cz: -0.004,
      rx: 0.120 * shoulderMul,
      rz: 0.072,
    },
    {
      y: m.neckBaseY,
      cz: -0.005,
      rx: feminine ? 0.052 : 0.062,
      rz: feminine ? 0.052 : 0.060,
      deform: (theta, out) => {
        // Sternocleidomastoid V-contour
        const dF = Math.abs(angleDiff(theta, frontAngle));
        out.z += gaussian(dF, 0.36, 0.18) * 0.0035;
      },
    },
    {
      y: m.neckBaseY + 0.042,
      cz: -0.003,
      rx: feminine ? 0.048 : 0.057,
      rz: feminine ? 0.050 : 0.058,
    },
  );

  // Sculpted adult skull rings (36 rings from jaw/sub-chin up to crown)
  const headRings = 36;
  for (let i = 0; i < headRings; i++) {
    const t = i / (headRings - 1);
    const phi = lerp(-Math.PI * 0.39, Math.PI * 0.5, t);
    const y = m.headCenterY + Math.sin(phi) * ryH;
    const lat = Math.max(0.04, Math.cos(phi));

    // Blend lower skull smoothly with neck at bottom rings so throat & jawline merge organically
    const neckBlend = i < 4 ? (4 - i) / 4 : 0;
    const jawTaper = feminine ? 0.77 + 0.23 * Math.min(1, t / 0.42) : 0.89 + 0.11 * Math.min(1, t / 0.42);
    const skullWidth = t < 0.44 ? jawTaper : 1.0 - 0.04 * Math.max(0, t - 0.68);
    const rx = lerp(rxH * lat * skullWidth, feminine ? 0.048 : 0.057, neckBlend * 0.65);
    const rz = lerp(rzH * lat * (t > 0.52 ? 1.02 : 0.96), feminine ? 0.050 : 0.058, neckBlend * 0.55);
    const cz = t < 0.30 ? 0.008 * (1 - t / 0.30) : t > 0.72 ? -0.008 * ((t - 0.72) / 0.28) : 0;

    rings.push({
      y: Math.max(neckJoinY, y),
      cz,
      rx,
      rz,
      deform: (theta, out) => {
        const dFront = angleDiff(theta, frontAngle);
        const absF = Math.abs(dFront);

        const chinMul = feminine ? 0.76 : 1.16;
        const jawMul = feminine ? 0.52 : 1.18;
        const browMul = feminine ? 0.78 : 1.20;
        const cheekMul = feminine ? 1.20 : 0.95;

        // Sharp masculine chin & gonial jaw angle (carved jaw edge, not round ball)
        const jawT = gaussian(t, 0.21, 0.11);
        const chinFwd = gaussian(t, 0.15, 0.055) * gaussian(dFront, 0, feminine ? 0.20 : 0.28) * 0.015 * chinMul;
        const jawAngle = jawT * gaussian(absF, 0.94, 0.24) * 0.011 * jawMul;

        // Sculpted lips & mouth crease aligned to createHeadAlbedoMap() (canvasY ~0.658 -> t ~0.281)
        const cupid = 1 - gaussian(dFront, 0, 0.04) * 0.22;
        const upperLip = gaussian(t, 0.296, 0.016) * gaussian(dFront, 0, 0.16) * 0.0066 * cupid;
        const lowerLip = gaussian(t, 0.258, 0.017) * gaussian(dFront, 0, 0.15) * 0.0064;
        const mouthCrease = -gaussian(t, 0.278, 0.008) * gaussian(dFront, 0, 0.17) * 0.0060;
        const philtrum = -gaussian(t, 0.326, 0.018) * gaussian(dFront, 0, 0.04) * 0.0026;

        // Sculpted zygomatic cheekbones aligned below orbital plane (canvasY ~0.510 -> t ~0.402)
        const cheek = gaussian(t, 0.395, 0.058) * gaussian(absF, 0.48, 0.24) * 0.0095 * cheekMul;
        const cheekFull = gaussian(t, 0.355, 0.072) * gaussian(absF, 0.28, 0.20) * 0.0055;

        // Straight structured nose bridge, tip & alar wings aligned to canvasY 0.562..0.584 (t ~0.343..0.358)
        const noseBridge = gaussian(t, 0.430, 0.070) * gaussian(dFront, 0, 0.105) * (feminine ? 0.0145 : 0.0180);
        const noseTip = gaussian(t, 0.360, 0.032) * gaussian(dFront, 0, 0.105) * (feminine ? 0.0125 : 0.0150);
        const noseWings = gaussian(t, 0.346, 0.022) * gaussian(absF, 0.138, 0.056) * (feminine ? 0.0052 : 0.0068);

        // Deep orbital eye sockets centered behind recessedEyeOffset() (dy +0.0085 -> t ~0.464)
        // with compact vertical spread so brow ridge above and cheekbone below stay crisp
        const eyeSocket = -gaussian(t, 0.464, 0.025) * gaussian(absF, 0.310, 0.132) * 0.0145;
        const browRidge = gaussian(t, 0.520, 0.034) * gaussian(dFront, 0, 0.46) * 0.0110 * browMul;

        // Flat adult temple planes (eliminates spherical balloon cranium!)
        const temple = -gaussian(t, 0.60, 0.12) * gaussian(absF, 1.15, 0.28) * 0.0075;

        const add =
          chinFwd +
          jawAngle +
          upperLip +
          lowerLip +
          mouthCrease +
          philtrum +
          cheek +
          cheekFull +
          noseBridge +
          noseTip +
          noseWings +
          eyeSocket +
          browRidge +
          temple;

        const scale = Math.max(0.04, Math.hypot(out.x, out.z - cz));
        out.x += (out.x / scale) * add * 0.60;
        out.z += ((out.z - cz) / scale) * add;
      },
    });
  }

  const headTorso = buildWatertightLoft(rings, 44, true, true);

  // Project clean cylindrical facial UV onto all vertices so createHeadAlbedoMap() aligns exactly
  const pos = headTorso.getAttribute("position") as THREE.BufferAttribute;
  const uv = headTorso.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y >= m.neckBaseY - 0.015) {
      const u = 0.5 + Math.atan2(x, z) / (Math.PI * 2);
      const v = Math.max(0, Math.min(1, (y - headBotUv) / (headTopUv - headBotUv)));
      uv.setXY(i, u, v);
    } else {
      // Neutral lower-edge skin UV on neck/torso so facial features never smear onto chest
      uv.setXY(i, 0.10, 0.02);
    }
  }
  uv.needsUpdate = true;

  // Sculpted external ears attached seamlessly to head
  const parts: THREE.BufferGeometry[] = [headTorso];
  for (const side of [-1, 1] as const) {
    const ear = new THREE.SphereGeometry(0.019, 12, 10);
    const ePos = ear.getAttribute("position") as THREE.BufferAttribute;
    const eUv = ear.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < ePos.count; i++) {
      let x = ePos.getX(i) * 0.34;
      const y = ePos.getY(i) * 1.38;
      const z = ePos.getZ(i) * 0.85 + y * 0.16;
      const r = Math.hypot(y / 1.35, z / 0.85);
      if (x * side > 0 && r < 0.012) x -= side * (0.012 - r) * 0.42;
      const wx = x + side * (rxH * 0.96);
      const wy = y + m.headCenterY - 0.008;
      const wz = z - 0.010;
      ePos.setXYZ(i, wx, wy, wz);
      eUv.setXY(
        i,
        0.5 + Math.atan2(wx, wz) / (Math.PI * 2),
        Math.max(0, Math.min(1, (wy - headBotUv) / (headTopUv - headBotUv))),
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
    if (y >= m.neckBaseY + 0.01) {
      // Subtle concha ear AO + sub-jaw shadow (never muddies cheeks)
      const earConcha = gaussian(Math.abs(p.x), rxH * 0.98, 0.014) * gaussian(y, m.headCenterY - 0.008, 0.018) * 0.16;
      const subJaw = gaussian(y, m.headCenterY - 0.088, 0.020) * (p.z < 0.05 ? 0.10 : 0.06);
      return 1.0 - earConcha - subJaw;
    }
    const clav = gaussian(front, 0.38, 0.24) * gaussian(y, m.shoulderY - 0.01, 0.022) * 0.09;
    const armpit = gaussian(Math.abs(p.x), 0.155 * shoulderMul, 0.038) * gaussian(y, m.chestY + 0.03, 0.048) * 0.15;
    const pecUnder = gaussian(front, 0.32, 0.26) * gaussian(y, m.chestY - 0.02, 0.024) * 0.08;
    return 1.0 - clav - armpit - pecUnder;
  });

  return applyHumanoidSkinWeights(merged, m, "torso", feminine);
}

/**
 * Continuous skinned arm (shoulder deltoid cap -> bicep -> elbow -> forearm -> wrist -> palm & curled fingers).
 * Eliminates detached stick arms and elbow balls.
 */
export function createSkinnedArmGeometry(
  m: HumanoidMetrics,
  side: -1 | 1,
  feminine: boolean,
  bareUpperArm = true,
): THREE.BufferGeometry {
  const shoulderSpan = m.shoulderHalfSpan * (feminine ? 0.87 : 1.0);
  const elbowY = m.shoulderY - m.upperArmLength;
  const wristY = elbowY - m.forearmLength;
  const armScale = feminine ? 0.84 : 1.0;

  const rings: LoftRingDef[] = [];
  // Overlap inside torso shoulder socket so raising arms never exposes holes
  if (bareUpperArm) {
    rings.push(
      { y: m.shoulderY + 0.018, cx: side * (shoulderSpan - 0.042), rx: 0.048 * armScale, rz: 0.052 * armScale },
      { y: m.shoulderY - 0.004, cx: side * (shoulderSpan - 0.012), rx: 0.058 * armScale, rz: 0.062 * armScale },
      { y: m.shoulderY - 0.045, cx: side * shoulderSpan, rx: 0.057 * armScale, rz: 0.060 * armScale },
      { y: m.shoulderY - 0.115, cx: side * shoulderSpan, rx: 0.052 * armScale, rz: 0.055 * armScale },
      { y: m.shoulderY - 0.195, cx: side * shoulderSpan, rx: 0.046 * armScale, rz: 0.048 * armScale },
      { y: elbowY + 0.025, cx: side * shoulderSpan, rx: 0.041 * armScale, rz: 0.042 * armScale },
    );
  } else {
    // Sleeve overlap start slightly above elbow
    rings.push({ y: elbowY + 0.055, cx: side * shoulderSpan, rx: 0.036 * armScale, rz: 0.037 * armScale });
  }

  // Elbow through forearm to wrist
  rings.push(
    { y: elbowY - 0.005, cx: side * shoulderSpan, rx: 0.042 * armScale, rz: 0.043 * armScale },
    { y: elbowY - 0.045, cx: side * shoulderSpan, rx: 0.043 * armScale, rz: 0.044 * armScale },
    { y: elbowY - 0.110, cx: side * shoulderSpan, rx: 0.037 * armScale, rz: 0.036 * armScale },
    { y: elbowY - 0.185, cx: side * shoulderSpan, rx: 0.030 * armScale, rz: 0.028 * armScale },
    { y: wristY + 0.012, cx: side * shoulderSpan, rx: 0.024 * armScale, rz: 0.020 * armScale },
    { y: wristY, cx: side * shoulderSpan, rx: 0.022 * armScale, rz: 0.018 * armScale },
    // Palm & fingers taper
    { y: wristY - 0.035, cx: side * shoulderSpan, cz: 0.003, rx: 0.021 * armScale, rz: 0.035 * armScale },
    { y: wristY - 0.078, cx: side * shoulderSpan, cz: 0.004, rx: 0.018 * armScale, rz: 0.037 * armScale },
    { y: wristY - 0.125, cx: side * (shoulderSpan - 0.006), cz: 0.006, rx: 0.014 * armScale, rz: 0.030 * armScale },
    { y: wristY - 0.158, cx: side * (shoulderSpan - 0.016), cz: 0.005, rx: 0.010 * armScale, rz: 0.022 * armScale },
  );

  const arm = buildWatertightLoft(rings, 18, true, true);

  // Thumb anchored smoothly to palm
  const thumb = loftCurveStrap(
    [
      new THREE.Vector3(side * (shoulderSpan - 0.004), wristY - 0.022, 0.024 * armScale),
      new THREE.Vector3(side * (shoulderSpan - 0.014), wristY - 0.048, 0.038 * armScale),
      new THREE.Vector3(side * (shoulderSpan - 0.020), wristY - 0.068, 0.040 * armScale),
    ],
    0.0095 * armScale,
    0.0095 * armScale,
    6,
    8,
  );

  const merged = mergeSkinnedParts([arm, thumb]);
  arm.dispose();
  thumb.dispose();

  // Neutral skin UV (keeps clean skin tone without facial decals)
  const uv = merged.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.10, 0.02);
  uv.needsUpdate = true;

  applyVertexTone(merged, (p) => {
    const inner = gaussian(p.x - side * shoulderSpan, -side * 0.035, 0.028) * 0.10;
    const elbowCrease = gaussian(p.y, elbowY, 0.025) * (p.z > 0 ? 0.10 : 0.04);
    const palmShade = p.y < wristY - 0.08 ? 0.06 : 0;
    return 1.0 - inner - elbowCrease - palmShade;
  });

  return applyHumanoidSkinWeights(merged, m, side === 1 ? "armL" : "armR", feminine);
}

/**
 * Continuous skinned bare leg (thigh -> knee -> calf -> ankle) for characters in shorts.
 */
export function createSkinnedLegGeometry(
  m: HumanoidMetrics,
  side: -1 | 1,
  feminine: boolean,
  startY = m.hipY - 0.18,
): THREE.BufferGeometry {
  const hipSpan = m.hipHalfSpan * (feminine ? 1.04 : 1.0);
  const legScale = feminine ? 0.90 : 1.0;

  const rings: LoftRingDef[] = [
    { y: startY, cx: side * hipSpan, rx: 0.074 * legScale, rz: 0.078 * legScale },
    { y: lerp(startY, m.kneeY, 0.45), cx: side * hipSpan, rx: 0.068 * legScale, rz: 0.072 * legScale },
    { y: m.kneeY + 0.035, cx: side * hipSpan, rx: 0.058 * legScale, rz: 0.060 * legScale },
    { y: m.kneeY, cx: side * hipSpan, rx: 0.055 * legScale, rz: 0.057 * legScale },
    { y: m.kneeY - 0.055, cx: side * hipSpan, cz: -0.002, rx: 0.055 * legScale, rz: 0.058 * legScale },
    {
      y: m.kneeY - 0.125,
      cx: side * hipSpan,
      cz: -0.008,
      rx: 0.057 * legScale,
      rz: 0.064 * legScale,
    },
    { y: m.kneeY - 0.220, cx: side * hipSpan, cz: -0.004, rx: 0.046 * legScale, rz: 0.049 * legScale },
    { y: m.ankleY + 0.060, cx: side * hipSpan, rx: 0.036 * legScale, rz: 0.038 * legScale },
    { y: m.ankleY - 0.005, cx: side * hipSpan, rx: 0.033 * legScale, rz: 0.035 * legScale },
  ];

  const leg = buildWatertightLoft(rings, 18, true, true);
  const uv = leg.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.10, 0.02);
  uv.needsUpdate = true;

  applyVertexTone(leg, (p) => {
    const shortsShadow = smoothstep(startY - 0.09, startY - 0.01, p.y) * 0.12;
    const kneeBack = gaussian(p.y, m.kneeY, 0.032) * (p.z < 0 ? 0.12 : 0.04);
    return 1.0 - shortsShadow - kneeBack;
  });

  return applyHumanoidSkinWeights(leg, m, side === 1 ? "legL" : "legR", feminine);
}

/**
 * Recessed almond eye geometry (sclera + spherical iris + cornea) with polar UVs for createHumanEyeTexture().
 */
export function createAdultEyeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(ADULT_EYE_RADIUS, 16, 12);
  geo.rotateX(Math.PI * 0.5);
  geo.scale(1.0, 0.96, 0.72);
  return geo;
}

/**
 * Eyelid hood wrapping the recessed eyeball cleanly, matching head skin color/UV.
 */
export function createAdultEyelidGeometry(): { upper: THREE.BufferGeometry; lower: THREE.BufferGeometry } {
  const upper = new THREE.SphereGeometry(ADULT_EYE_RADIUS * 1.12, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.44);
  upper.scale(1.03, 0.96, 0.76);
  const uUv = upper.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uUv.count; i++) uUv.setXY(i, 0.10, 0.02);
  uUv.needsUpdate = true;
  applyVertexTone(upper, () => 0.94);

  const lower = new THREE.SphereGeometry(ADULT_EYE_RADIUS * 1.10, 12, 6, 0, Math.PI * 2, Math.PI * 0.66, Math.PI * 0.34);
  lower.scale(1.02, 0.96, 0.75);
  const lUv = lower.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < lUv.count; i++) lUv.setXY(i, 0.10, 0.02);
  lUv.needsUpdate = true;
  applyVertexTone(lower, () => 0.96);
  return { upper, lower };
}

export type HairStyleKind = "crop" | "bob" | "ponytail" | "cap" | "bald";

/**
 * Layered sculpted hair clusters with jagged strand silhouette and root-to-tip vertex AO.
 * Built in canonical head-local coordinates (centered at headCenterY).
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

  const rxH = m.headRadiusX * (feminine ? 0.94 : 1.0);
  const ryH = m.headRadiusY * (feminine ? 0.97 : 1.0);
  const rzH = m.headRadiusZ * (feminine ? 0.95 : 1.0);
  const frontAngle = Math.PI * 0.5;

  const shadeHairRoots = (geo: THREE.BufferGeometry, minY: number, maxY: number) => {
    applyVertexTone(geo, (p) => {
      const t = Math.max(0, Math.min(1, (p.y - minY) / (maxY - minY || 1)));
      const strandVar = 0.06 * Math.sin(p.x * 95 + p.z * 70);
      return 0.72 + t * 0.28 + strandVar;
    });
  };

  if (style === "cap") {
    // Low-tapered fade sides + backwards baseball cap with compact curved visor
    const fadeRings: LoftRingDef[] = [
      { y: -0.025, cz: -0.008, rx: rxH * 0.96, rz: rzH * 0.95 },
      {
        y: 0.018,
        cz: -0.006,
        rx: rxH * 1.01,
        rz: rzH * 1.01,
        deform: (theta, out) => {
          const dF = Math.abs(angleDiff(theta, frontAngle));
          if (dF < 0.88) out.y -= 0.012 * (1 - dF / 0.88);
        },
      },
      { y: 0.048, cz: -0.005, rx: rxH * 0.98, rz: rzH * 0.98 },
    ];
    const crown = buildWatertightLoft(fadeRings, 24, false, false);
    shadeHairRoots(crown, -0.025, 0.048);

    // 6-panel cap shell
    const cRows = 11;
    const cSegs = 28;
    const pos: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    const rxCap = rxH * 1.11;
    const ryCap = ryH * 0.94;
    const rzCap = rzH * 1.11;
    for (let r = 0; r < cRows; r++) {
      const v = r / (cRows - 1);
      const phi = 0.14 + v * (Math.PI * 0.5 - 0.14);
      const lat = Math.max(0.03, Math.cos(phi));
      const y = 0.016 + Math.sin(phi) * ryCap;
      for (let c = 0; c <= cSegs; c++) {
        const u = c / cSegs;
        const theta = -Math.PI * 0.5 + u * Math.PI * 2;
        const dF = Math.abs(angleDiff(theta, frontAngle));
        const keyhole = dF < 0.42 ? (1 - v) * 0.016 * Math.cos((dF / 0.42) * Math.PI * 0.5) : 0;
        const seam = 1 + 0.004 * Math.cos(u * Math.PI * 12) * (1 - v * 0.5);
        pos.push(
          rxCap * lat * Math.cos(theta) * seam,
          y + keyhole,
          -0.008 + rzCap * lat * Math.sin(theta) * seam,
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
    const capCrown = new THREE.BufferGeometry();
    capCrown.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    capCrown.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    capCrown.setIndex(idx);
    capCrown.computeVertexNormals();

    // Compact curved rear visor
    const capVisor = new THREE.BoxGeometry(rxH * 1.92, 0.0075, 0.088, 10, 1, 6);
    const vp = capVisor.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < vp.count; i++) {
      const x = vp.getX(i);
      const y = vp.getY(i);
      const z = vp.getZ(i);
      const backT = Math.max(0, Math.min(1, (0.044 - z) / 0.088));
      const nx = x / (rxH * 0.96);
      const rw = Math.sqrt(Math.max(0.70, 1 - Math.pow(backT, 2.0) * 0.28));
      vp.setXYZ(
        i,
        x * rw,
        y - nx * nx * 0.014 * (0.30 + backT * 0.70) - backT * 0.018,
        z - (1 - rw) * 0.004,
      );
    }
    capVisor.translate(0, 0.026, -rzCap + 0.002);
    capVisor.computeVertexNormals();
    applyVertexTone(capCrown, (p) => 0.90 + Math.max(0, p.y) * 1.2);
    applyVertexTone(capVisor, (p) => (p.y < 0.025 ? 0.84 : 0.98));

    // Snapback front strap across keyhole
    const strapPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 8; i++) {
      const th = lerp(frontAngle - 0.38, frontAngle + 0.38, i / 8);
      strapPts.push(new THREE.Vector3(rxCap * 0.98 * Math.cos(th), 0.032, -0.008 + rzCap * 0.98 * Math.sin(th)));
    }
    const capStrap = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strapPts), 12, 0.0028, 6, false);
    capStrap.scale(1, 1.6, 0.65);

    return { crown, ponytail: null, capCrown, capVisor, capStrap };
  }

  if (style === "crop") {
    // Tightly fitted side-taper cap + 9 overlapping sculpted crown/fringe locks
    const baseRings: LoftRingDef[] = [
      { y: -0.018, cz: -0.012, rx: rxH * 0.98, rz: rzH * 0.98 },
      {
        y: 0.024,
        cz: -0.007,
        rx: rxH * 1.03,
        rz: rzH * 1.03,
        deform: (theta, out) => {
          const dF = Math.abs(angleDiff(theta, frontAngle));
          if (dF < 0.92) out.y -= 0.012 * (1 - dF / 0.92);
        },
      },
      {
        y: 0.058,
        cz: -0.006,
        rx: rxH * 1.02,
        rz: rzH * 1.02,
        deform: (theta, out) => {
          const dF = Math.abs(angleDiff(theta, frontAngle));
          if (dF < 0.78) out.y += 0.010 * (1 - dF / 0.78);
        },
      },
      { y: ryH * 1.01, cz: -0.008, rx: rxH * 0.62, rz: rzH * 0.68 },
      { y: ryH * 1.07, cz: -0.008, rx: rxH * 0.12, rz: rzH * 0.14 },
    ];
    const base = buildWatertightLoft(baseRings, 26, false, true);
    const locks: THREE.BufferGeometry[] = [base];
    for (let k = -3; k <= 3; k++) {
      const ox = k * 0.018;
      const lock = loftCurveStrap(
        [
          new THREE.Vector3(ox * 0.85, ryH * 1.02, -0.025),
          new THREE.Vector3(ox * 0.98, ryH * 1.00 + (Math.abs(k) % 2) * 0.006, 0.028),
          new THREE.Vector3(ox * 1.06, 0.068 + (k % 2) * 0.005, rzH * 0.88),
        ],
        0.014,
        0.0085,
        7,
        6,
      );
      locks.push(lock);
    }
    const crown = mergeSkinnedParts(locks);
    for (const l of locks) l.dispose();
    shadeHairRoots(crown, -0.018, ryH * 1.08);
    return { crown, ponytail: null, capCrown: null, capVisor: null, capStrap: null };
  }

  if (style === "bob") {
    // Open-face sculpted layered bob with sweeping curtain bangs & tapered ends
    const rows = 12;
    const segs = 26;
    const cols = segs + 1;
    const pos: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1);
      const yB = lerp(-0.135, ryH * 1.04, t);
      const openA = t < 0.70 ? 0.76 : Math.max(0.08, 0.76 * (1 - (t - 0.70) / 0.30));
      const thStart = frontAngle + openA;
      const thSpan = Math.PI * 2 - openA * 2;
      const flare = t < 0.56 ? 1.15 - t * 0.05 : Math.max(0.18, Math.cos(((t - 0.56) / 0.44) * Math.PI * 0.45) * 1.12);
      for (let c = 0; c <= segs; c++) {
        const u = c / segs;
        const th = thStart + u * thSpan;
        const strand = Math.sin(th * 9 + t * 4) * 0.0035 * (1 - t * 0.5);
        pos.push(
          Math.cos(th) * (rxH * flare + strand),
          yB,
          -0.006 + Math.sin(th) * (rzH * flare * 1.04 + strand),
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
    const shell = new THREE.BufferGeometry();
    shell.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    shell.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    shell.setIndex(idx);
    shell.computeVertexNormals();

    const crownCap = buildWatertightLoft(
      [
        { y: 0.052, cz: -0.006, rx: rxH * 1.10, rz: rzH * 1.10 },
        { y: 0.086, cz: -0.006, rx: rxH * 0.92, rz: rzH * 0.92 },
        { y: ryH * 1.08, cz: -0.006, rx: rxH * 0.35, rz: rzH * 0.35 },
      ],
      24,
      false,
      true,
    );
    const locks: THREE.BufferGeometry[] = [shell, crownCap];
    for (const s of [-1, 1]) {
      locks.push(
        loftCurveStrap(
          [
            new THREE.Vector3(s * 0.032, 0.072, 0.056),
            new THREE.Vector3(s * 0.074, 0.025, 0.040),
            new THREE.Vector3(s * 0.084, -0.048, 0.018),
            new THREE.Vector3(s * 0.076, -0.116, -0.004),
          ],
          0.017,
          0.008,
          10,
          7,
        ),
      );
    }
    const crown = mergeSkinnedParts(locks);
    for (const l of locks) l.dispose();
    shadeHairRoots(crown, -0.135, ryH * 1.08);
    return { crown, ponytail: null, capCrown: null, capVisor: null, capStrap: null };
  }

  // "ponytail"
  const crownRings: LoftRingDef[] = [
    {
      y: -0.010,
      cz: -0.006,
      rx: rxH * 0.98,
      rz: rzH * 0.98,
      deform: (th, out) => {
        if (Math.abs(angleDiff(th, frontAngle)) < 1.1) out.y += 0.032;
      },
    },
    { y: 0.044, cz: -0.006, rx: rxH * 1.04, rz: rzH * 1.04 },
    { y: 0.082, cz: -0.008, rx: rxH * 0.92, rz: rzH * 0.92 },
    { y: ryH * 1.05, cz: -0.008, rx: rxH * 0.35, rz: rzH * 0.38 },
  ];
  const crown = buildWatertightLoft(crownRings, 26, false, true);
  shadeHairRoots(crown, -0.010, ryH * 1.05);

  const tailRings: LoftRingDef[] = [
    { y: 0.0, cz: 0.0, rx: 0.018, rz: 0.018 },
    { y: -0.045, cz: -0.026, rx: 0.032, rz: 0.026 },
    { y: -0.125, cz: -0.032, rx: 0.027, rz: 0.022 },
    { y: -0.205, cz: -0.020, rx: 0.011, rz: 0.010 },
  ];
  const ponytail = buildWatertightLoft(tailRings, 14, true, true);
  shadeHairRoots(ponytail, -0.205, 0.0);
  return { crown, ponytail, capCrown: null, capVisor: null, capStrap: null };
}
