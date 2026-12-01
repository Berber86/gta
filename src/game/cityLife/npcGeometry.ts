import * as THREE from "three";
import { NPC_BASE, type NpcArchetype, type NpcEyewearKind, type NpcHairKind } from "./npcProportions.ts";

export interface NpcLoftRing {
  y: number;
  cx?: number;
  cz?: number;
  rx: number;
  rz: number;
  deform?: (theta: number, out: THREE.Vector3) => void;
}

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function gaussian(x: number, center: number, width: number): number {
  const t = (x - center) / width;
  return Math.exp(-t * t);
}

/**
 * Watertight lofted geometry along Y rings with outward winding and clean UV seam at -Z.
 * theta = +PI/2 (+Z front) maps to u = 0.5; v = 0 at ring 0 (bottom), v = 1 at top.
 */
export function npcLoftRings(
  rings: readonly NpcLoftRing[],
  radialSegments: number,
  capBottom = true,
  capTop = true,
): THREE.BufferGeometry {
  const rows = rings.length;
  const cols = radialSegments + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const scratch = new THREE.Vector3();

  for (let r = 0; r < rows; r++) {
    const ring = rings[r];
    const v = rows > 1 ? r / (rows - 1) : 0;
    const cx = ring.cx ?? 0;
    const cz = ring.cz ?? 0;
    for (let c = 0; c <= radialSegments; c++) {
      const u = c / radialSegments;
      const theta = -Math.PI * 0.5 + u * Math.PI * 2;
      scratch.set(
        cx + Math.cos(theta) * ring.rx,
        ring.y,
        cz + Math.sin(theta) * ring.rz,
      );
      if (ring.deform) ring.deform(theta, scratch);
      positions.push(scratch.x, scratch.y, scratch.z);
      uvs.push(u, v);
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < radialSegments; c++) {
      const a = r * cols + c;
      const b = (r + 1) * cols + c;
      const d = (r + 1) * cols + c + 1;
      const e = r * cols + c + 1;
      indices.push(a, b, e, b, d, e);
    }
  }

  if (capBottom && rings.length > 0) {
    const bot = rings[0];
    const botIdx = positions.length / 3;
    positions.push(bot.cx ?? 0, bot.y, bot.cz ?? 0);
    uvs.push(0.5, 0);
    for (let c = 0; c < radialSegments; c++) {
      indices.push(botIdx, c, c + 1);
    }
  }

  if (capTop && rings.length > 0) {
    const top = rings[rows - 1];
    const topIdx = positions.length / 3;
    const rowStart = (rows - 1) * cols;
    positions.push(top.cx ?? 0, top.y, top.cz ?? 0);
    uvs.push(0.5, 1);
    for (let c = 0; c < radialSegments; c++) {
      indices.push(topIdx, rowStart + c + 1, rowStart + c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function applyNpcVertexShade(
  geo: THREE.BufferGeometry,
  shadeAt: (p: THREE.Vector3) => number,
): THREE.BufferGeometry {
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const s = Math.max(0.55, Math.min(1.06, shadeAt(v)));
    const lin = Math.pow(s, 2.2);
    col[i * 3] = lin;
    col[i * 3 + 1] = lin;
    col[i * 3 + 2] = lin;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return geo;
}

export function mergeNpcGeometries(list: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const valid = list.filter((g) => g.getAttribute("position")?.count > 0);
  if (valid.length === 0) return new THREE.BufferGeometry();

  let totalVerts = 0;
  let totalIdx = 0;
  let anyColors = false;
  for (const g of valid) {
    totalVerts += g.getAttribute("position").count;
    totalIdx += g.index ? g.index.count : g.getAttribute("position").count;
    if (g.getAttribute("color")) anyColors = true;
  }

  const posOut = new Float32Array(totalVerts * 3);
  const normOut = new Float32Array(totalVerts * 3);
  const uvOut = new Float32Array(totalVerts * 2);
  const colOut = anyColors ? new Float32Array(totalVerts * 3) : null;
  const idxOut = new Uint32Array(totalIdx);

  let vOffset = 0;
  let iOffset = 0;

  for (const g of valid) {
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    const pos = g.getAttribute("position") as THREE.BufferAttribute;
    const norm = g.getAttribute("normal") as THREE.BufferAttribute;
    const uv = g.getAttribute("uv") as THREE.BufferAttribute | undefined;
    const col = g.getAttribute("color") as THREE.BufferAttribute | undefined;

    for (let i = 0; i < pos.count; i++) {
      const vo = (vOffset + i) * 3;
      posOut[vo] = pos.getX(i);
      posOut[vo + 1] = pos.getY(i);
      posOut[vo + 2] = pos.getZ(i);

      normOut[vo] = norm.getX(i);
      normOut[vo + 1] = norm.getY(i);
      normOut[vo + 2] = norm.getZ(i);

      if (colOut) {
        colOut[vo] = col ? col.getX(i) : 1;
        colOut[vo + 1] = col ? col.getY(i) : 1;
        colOut[vo + 2] = col ? col.getZ(i) : 1;
      }

      const uvo = (vOffset + i) * 2;
      uvOut[uvo] = uv ? uv.getX(i) : 0.5;
      uvOut[uvo + 1] = uv ? uv.getY(i) : 0.5;
    }

    if (g.index) {
      for (let i = 0; i < g.index.count; i++) {
        idxOut[iOffset + i] = g.index.getX(i) + vOffset;
      }
      iOffset += g.index.count;
    } else {
      for (let i = 0; i < pos.count; i++) {
        idxOut[iOffset + i] = vOffset + i;
      }
      iOffset += pos.count;
    }
    vOffset += pos.count;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(posOut, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(normOut, 3));
  out.setAttribute("uv", new THREE.BufferAttribute(uvOut, 2));
  if (colOut) out.setAttribute("color", new THREE.BufferAttribute(colOut, 3));
  out.setIndex(new THREE.BufferAttribute(idxOut, 1));
  return out;
}

function loftStrapAlongCurve(
  points: readonly THREE.Vector3[],
  halfWidth: number,
  halfThick: number,
  segments: number,
  radial = 10,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([...points]);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const cols = radial + 1;
  const worldSide = new THREE.Vector3(1, 0, 0);
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();

  for (let s = 0; s <= segments; s++) {
    const u = s / segments;
    const center = curve.getPointAt(u);
    const tangent = curve.getTangentAt(u).normalize();
    normal.crossVectors(tangent, worldSide);
    if (normal.lengthSq() < 1e-4) normal.set(0, 0, 1);
    normal.normalize();
    binormal.crossVectors(normal, tangent).normalize();

    for (let r = 0; r <= radial; r++) {
      const theta = (r / radial) * Math.PI * 2;
      const bw = Math.cos(theta) * halfWidth;
      const nt = Math.sin(theta) * halfThick;
      positions.push(
        center.x + binormal.x * bw + normal.x * nt,
        center.y + binormal.y * bw + normal.y * nt,
        center.z + binormal.z * bw + normal.z * nt,
      );
      uvs.push(r / radial, u);
    }
  }

  for (let s = 0; s < segments; s++) {
    for (let r = 0; r < radial; r++) {
      const a = s * cols + r;
      const b = (s + 1) * cols + r;
      const d = (s + 1) * cols + r + 1;
      const e = s * cols + r + 1;
      indices.push(a, b, e, b, d, e);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * High-resolution anatomical skull (40 x 52) with distinct feminine & masculine morphology:
 * Cupid's bow lips, philtrum, nostril wings, orbital sockets, cheekbones, gonial jaw, chin.
 */
export function createNpcHeadGeometry(feminine: boolean): THREE.BufferGeometry {
  const rxBase = NPC_BASE.headRadiusX * (feminine ? 0.94 : 1.0);
  const ryBase = NPC_BASE.headRadiusY;
  const rzBase = NPC_BASE.headRadiusZ * (feminine ? 0.96 : 1.0);
  const ringCount = 40;
  const radial = 52;
  const rings: NpcLoftRing[] = [];
  const frontAngle = Math.PI * 0.5;

  for (let i = 0; i < ringCount; i++) {
    const t = i / (ringCount - 1);
    const phi = -Math.PI * 0.5 + t * Math.PI;
    const y = Math.sin(phi) * ryBase;
    const lat = Math.max(0.05, Math.cos(phi));

    const jawTaper = feminine ? 0.78 + 0.22 * (t / 0.44) : 0.87 + 0.13 * (t / 0.44);
    const widthScale = t < 0.44 ? jawTaper : 1.0 - 0.03 * Math.max(0, t - 0.68);
    const rx = rxBase * lat * widthScale;
    const rz = rzBase * lat * (t > 0.55 ? 1.02 : 0.95);
    const cz = t < 0.35 ? 0.012 * (1 - t / 0.35) : t > 0.72 ? -0.008 * ((t - 0.72) / 0.28) : 0;

    rings.push({
      y,
      cz,
      rx,
      rz,
      deform: (theta, out) => {
        const dFront = angleDiff(theta, frontAngle);
        const absF = Math.abs(dFront);

        const chinMul = feminine ? 0.78 : 1.12;
        const jawMul = feminine ? 0.55 : 1.15;
        const browMul = feminine ? 0.62 : 1.15;
        const cheekMul = feminine ? 1.24 : 0.92;
        const lipMul = feminine ? 1.20 : 0.96;

        // Chin & mandibular gonial angle
        const jawT = gaussian(t, 0.23, 0.12);
        const chinForward = gaussian(t, 0.18, 0.060) * gaussian(dFront, 0, feminine ? 0.22 : 0.30) * 0.016 * chinMul;
        const jawAngle = jawT * gaussian(absF, 0.92, 0.26) * 0.011 * jawMul;

        // Cupid's bow upper lip, full lower lip, crisp mouth parting crease & philtrum
        const cupidDip = 1 - gaussian(dFront, 0, 0.045) * 0.22;
        const upperLip = gaussian(t, 0.332, 0.020) * gaussian(dFront, 0, 0.18) * 0.0092 * lipMul * cupidDip;
        const lowerLip = gaussian(t, 0.287, 0.021) * gaussian(dFront, 0, 0.16) * 0.0088 * lipMul;
        const mouthCrease = -gaussian(t, 0.310, 0.009) * gaussian(dFront, 0, 0.18) * 0.0068;
        const philtrum = -gaussian(t, 0.365, 0.022) * gaussian(dFront, 0, 0.045) * 0.0032;

        // Malar cheekbones & smooth infraorbital fullness (eliminates sunken under-eye hollows)
        const cheek = gaussian(t, 0.46, 0.095) * gaussian(absF, 0.44, 0.30) * 0.0110 * cheekMul;
        const cheekFull = gaussian(t, 0.42, 0.11) * gaussian(absF, 0.28, 0.24) * 0.0075;

        // Sculpted nasal bridge, nasal tip, alar wings & subtle brow glabella
        const noseBridge = gaussian(t, 0.495, 0.095) * gaussian(dFront, 0, 0.132) * (feminine ? 0.0155 : 0.0185);
        const noseTip = gaussian(t, 0.415, 0.038) * gaussian(dFront, 0, 0.115) * (feminine ? 0.0135 : 0.0155);
        const noseWings = gaussian(t, 0.400, 0.026) * gaussian(absF, 0.145, 0.064) * (feminine ? 0.0058 : 0.0074);

        // Soft orbital eye sockets
        const eyeSocket = -gaussian(t, 0.545, 0.048) * gaussian(absF, 0.325, 0.155) * 0.0145;

        // Supraorbital brow ridge
        const browRidge = gaussian(t, 0.625, 0.040) * gaussian(dFront, 0, 0.50) * 0.011 * browMul;

        // Temple contour
        const temple = -gaussian(t, 0.62, 0.11) * gaussian(absF, 1.15, 0.28) * 0.0055;

        const radialAdd =
          chinForward +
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
        const angleScale = Math.max(0.05, Math.hypot(out.x, out.z - cz));
        out.x += (out.x / angleScale) * radialAdd * 0.62;
        out.z += ((out.z - cz) / angleScale) * radialAdd;
      },
    });
  }

  return npcLoftRings(rings, radial, true, true);
}

/** Multi-contour external ear (helix + concha + lobe). */
export function createNpcEarGeometry(side: -1 | 1): THREE.BufferGeometry {
  const helix = new THREE.SphereGeometry(0.021, 12, 10);
  const pos = helix.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    x *= 0.34;
    y *= 1.38;
    const zShift = z * 0.85 + y * 0.18;
    const r = Math.hypot(y / 1.35, z / 0.85);
    if (x * side > 0 && r < 0.013) {
      x -= side * (0.013 - r) * 0.42;
    }
    pos.setXYZ(i, x, y, zShift);
  }
  helix.computeVertexNormals();
  applyNpcVertexShade(helix, (p) => {
    const r = Math.hypot(p.y / 1.35, p.z / 0.85);
    const concha = p.x * side > 0 && r < 0.013 ? (0.013 - r) / 0.013 : 0;
    return 1.0 - concha * 0.22;
  });
  return helix;
}

export function createNpcEyebrowGeometry(side: -1 | 1, feminine: boolean): THREE.BufferGeometry {
  const arch = feminine ? 0.0062 : 0.0032;
  const pts = [
    new THREE.Vector3(side * 0.011, 0.001, 0.002),
    new THREE.Vector3(side * 0.024, arch, 0.003),
    new THREE.Vector3(side * 0.038, arch * 0.65, -0.003),
    new THREE.Vector3(side * 0.048, -0.003, -0.011),
  ];
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 12, feminine ? 0.0030 : 0.0044, 6, false);
  geo.scale(1, 0.62, 0.82);
  geo.computeVertexNormals();
  return geo;
}

/** Layered 3D eye parts: sclera globe, spherical 3D iris dome, pupil core, specular cornea cap, eyelids + lash line. */
export function createNpcEyeGeometries(): {
  sclera: THREE.BufferGeometry;
  iris: THREE.BufferGeometry;
  pupil: THREE.BufferGeometry;
  cornea: THREE.BufferGeometry;
  upperLid: THREE.BufferGeometry;
  lowerLid: THREE.BufferGeometry;
  lashRim: THREE.BufferGeometry;
} {
  const sclera = new THREE.SphereGeometry(0.0110, 16, 12);
  applyNpcVertexShade(sclera, (p) => {
    const front = Math.max(0, p.z / 0.0110);
    const edgeShade = (1 - front) * 0.26;
    const upperLidAO = Math.max(0, p.y / 0.0110) * 0.14;
    return 1.0 - edgeShade - upperLidAO;
  });

  // Curved spherical iris cap hugging the sclera pole cleanly from any viewing angle
  const irisR = 0.01112;
  const irisTheta = 0.56;
  const irisMaxXY = irisR * Math.sin(irisTheta);
  const iris = new THREE.SphereGeometry(irisR, 18, 10, 0, Math.PI * 2, 0, irisTheta);
  iris.rotateX(Math.PI * 0.5);
  const irisPos = iris.attributes.position as THREE.BufferAttribute;
  const irisUv = iris.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < irisPos.count; i++) {
    irisUv.setXY(
      i,
      0.5 + irisPos.getX(i) / (2 * irisMaxXY),
      0.5 + irisPos.getY(i) / (2 * irisMaxXY),
    );
  }
  irisUv.needsUpdate = true;

  const pupil = new THREE.SphereGeometry(0.01122, 14, 8, 0, Math.PI * 2, 0, 0.25);
  pupil.rotateX(Math.PI * 0.5);

  // Specular wet cornea cap catching reflections
  const cornea = new THREE.SphereGeometry(0.0114, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.36);
  cornea.rotateX(Math.PI * 0.5);

  const upperLid = new THREE.SphereGeometry(0.0121, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.40);
  const lowerLid = new THREE.SphereGeometry(0.0118, 12, 6, 0, Math.PI * 2, Math.PI * 0.65, Math.PI * 0.35);

  // Dark upper eyelash arc along eyelid lower rim
  const lashCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.0105, 0.001, 0.0055),
    new THREE.Vector3(0, 0.0048, 0.0118),
    new THREE.Vector3(0.0105, 0.001, 0.0055),
  ]);
  const lashRim = new THREE.TubeGeometry(lashCurve, 10, 0.0009, 5, false);
  applyNpcVertexShade(lashRim, () => 1.0);

  return { sclera, iris, pupil, cornea, upperLid, lowerLid, lashRim };
}

export function createNpcBeardGeometry(): THREE.BufferGeometry {
  const rxH = NPC_BASE.headRadiusX;
  const ryH = NPC_BASE.headRadiusY;
  const rzH = NPC_BASE.headRadiusZ;
  const rings: NpcLoftRing[] = [];
  const count = 10;
  const frontAngle = Math.PI * 0.5;

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    // Hug the lower jawbone & chin tightly below mouth without jutting out like a mask
    const phi = THREE.MathUtils.lerp(-Math.PI * 0.43, -0.25, t);
    const y = Math.sin(phi) * ryH - 0.001;
    const lat = Math.max(0.14, Math.cos(phi));
    const cz = 0.007 * (1 - t * 0.5);
    rings.push({
      y,
      cz,
      rx: rxH * lat * 0.85,
      rz: rzH * lat * 0.90,
      deform: (theta, out) => {
        const dFront = Math.abs(angleDiff(theta, frontAngle));
        // Taper neatly behind jawline ears
        if (dFront > 1.15) {
          out.x *= 0.74;
          out.z -= 0.018;
        }
        const chin = gaussian(t, 0.26, 0.24) * gaussian(dFront, 0, 0.24) * 0.0065;
        const jaw = gaussian(dFront, 0.82, 0.26) * 0.0040;
        // Keep mouth recess open cleanly below lower lip
        const mouthClear = gaussian(t, 0.90, 0.20) * gaussian(dFront, 0, 0.34) * -0.017;
        const len = Math.max(0.04, Math.hypot(out.x, out.z - cz));
        out.x += (out.x / len) * (chin + jaw) * 0.52;
        out.z += ((out.z - cz) / len) * (chin + jaw + mouthClear);
      },
    });
  }
  const beard = npcLoftRings(rings, 28, true, false);
  applyNpcVertexShade(beard, (p) => {
    const topFade = Math.max(0, (p.y + 0.025) * 4.5);
    return 1.0 - Math.min(0.24, topFade * 0.16);
  });
  return beard;
}

/**
 * Rich multi-lock sculpted 3D hair parts.
 * Ponytail returns an animated trailing ponytail geometry anchored at the back crown.
 */
export function createNpcHairParts(
  hairKind: NpcHairKind,
  feminine: boolean,
): {
  crown: THREE.BufferGeometry | null;
  ponytail: THREE.BufferGeometry | null;
  capCrown: THREE.BufferGeometry | null;
  capVisor: THREE.BufferGeometry | null;
  capStrap: THREE.BufferGeometry | null;
} {
  const rxH = NPC_BASE.headRadiusX * (feminine ? 0.94 : 1.0);
  const ryH = NPC_BASE.headRadiusY;
  const rzH = NPC_BASE.headRadiusZ * (feminine ? 0.96 : 1.0);
  const frontAngle = Math.PI * 0.5;

  if (hairKind === "bald") {
    return { crown: null, ponytail: null, capCrown: null, capVisor: null, capStrap: null };
  }

  if (hairKind === "cap") {
    // Low-fade hair smoothly meets inside the cap band with zero temple gap
    const hairRings: NpcLoftRing[] = [
      { y: -0.030, cz: -0.010, rx: rxH * 0.94, rz: rzH * 0.94 },
      {
        y: 0.016,
        cz: -0.006,
        rx: rxH * 0.98,
        rz: rzH * 0.98,
        deform: (theta, out) => {
          const dF = Math.abs(angleDiff(theta, frontAngle));
          if (dF < 0.85) out.y -= 0.012 * (1 - dF / 0.85);
        },
      },
      {
        y: 0.045,
        cz: -0.005,
        rx: rxH * 0.96,
        rz: rzH * 0.96,
        deform: (theta, out) => {
          const dF = Math.abs(angleDiff(theta, frontAngle));
          if (dF < 0.78) out.y -= 0.022 * (1 - dF / 0.78);
        },
      },
    ];
    const crown = npcLoftRings(hairRings, 22, false, false);

    // 6-panel snapback crown (backwards wear: neat front forehead keyhole + fitted strap)
    const capRows = 12;
    const capSegs = 32;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let r = 0; r < capRows; r++) {
      const v = r / (capRows - 1);
      const phi = 0.25 + v * (Math.PI * 0.5 - 0.25);
      const lat = Math.max(0.04, Math.cos(phi));
      const y = Math.sin(phi) * (ryH * 1.075) + 0.007;
      for (let c = 0; c <= capSegs; c++) {
        const u = c / capSegs;
        const theta = -Math.PI * 0.5 + u * Math.PI * 2;
        const dF = Math.abs(angleDiff(theta, frontAngle));
        const cutout = dF < 0.44 ? (1 - v) * 0.022 * Math.cos((dF / 0.44) * Math.PI * 0.5) : 0;
        const crease = 1 + 0.006 * Math.cos(u * Math.PI * 12) * (1 - v * 0.5);
        positions.push(
          rxH * 1.08 * lat * Math.cos(theta) * crease,
          y + cutout,
          rzH * 1.075 * lat * Math.sin(theta) * crease - 0.005,
        );
        uvs.push(u, v);
      }
    }
    const cols = capSegs + 1;
    for (let r = 0; r < capRows - 1; r++) {
      for (let c = 0; c < capSegs; c++) {
        const a = r * cols + c;
        const b = (r + 1) * cols + c;
        const d = (r + 1) * cols + c + 1;
        const e = r * cols + c + 1;
        indices.push(a, b, e, b, d, e);
      }
    }
    const capCrown = new THREE.BufferGeometry();
    capCrown.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    capCrown.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    capCrown.setIndex(indices);
    capCrown.computeVertexNormals();

    const visor = new THREE.BoxGeometry(0.156, 0.0080, 0.110, 14, 1, 8);
    const vPos = visor.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < vPos.count; i++) {
      const x = vPos.getX(i);
      const y = vPos.getY(i);
      const z = vPos.getZ(i);
      const backT = Math.max(0, Math.min(1, (0.055 - z) / 0.110));
      const nx = x / 0.078;
      const roundWidth = Math.sqrt(Math.max(0.28, 1 - Math.pow(backT, 2.2) * 0.68));
      vPos.setXYZ(
        i,
        x * roundWidth,
        y - nx * nx * 0.014 * (0.25 + backT * 0.75) + backT * 0.005,
        z - (1 - roundWidth) * 0.010,
      );
    }
    visor.translate(0, 0.038, -rzH - 0.032);
    visor.computeVertexNormals();

    // Trim snapback strap sitting flush inside forehead keyhole arch
    const strap = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.036, 0.046, rzH * 0.84),
        new THREE.Vector3(0, 0.046, rzH * 0.87),
        new THREE.Vector3(0.036, 0.046, rzH * 0.84),
      ]),
      10,
      0.0024,
      6,
      false,
    );
    strap.computeVertexNormals();
    return { crown, ponytail: null, capCrown, capVisor: visor, capStrap: strap };
  }

  if (hairKind === "crop") {
    // Textured tapered crop + layered sculpted front quiff locks
    const baseRings: NpcLoftRing[] = [];
    for (let i = 0; i < 10; i++) {
      const t = i / 9;
      const phi = THREE.MathUtils.lerp(0.10, Math.PI * 0.5, t);
      const lat = Math.max(0.05, Math.cos(phi));
      const y = Math.sin(phi) * (ryH * 1.08) + 0.004;
      baseRings.push({
        y,
        cz: -0.004,
        rx: rxH * 1.06 * lat,
        rz: rzH * 1.05 * lat,
        deform: (theta, out) => {
          const dF = Math.abs(angleDiff(theta, frontAngle));
          if (t < 0.45 && dF < 0.85) {
            out.y += (1 - t / 0.45) * 0.044 * Math.cos((dF / 0.85) * Math.PI * 0.5);
          }
          // Textured top volume & subtle wave ridges
          if (t > 0.55) {
            const top = (t - 0.55) / 0.45;
            const wave = Math.sin(theta * 9 + t * 5) * 0.0032 * top;
            out.y += top * 0.012 * gaussian(dF, 0.4, 0.9) + wave;
            out.z += top * gaussian(dF, 0, 0.65) * 0.010;
          }
        },
      });
    }
    const base = npcLoftRings(baseRings, 32, false, true);

    // 4 sculpted hair locks along front hairline & crown for authentic 3D texture
    const lockGeos: THREE.BufferGeometry[] = [base];
    const offsets = [-0.036, -0.012, 0.014, 0.036];
    for (let k = 0; k < offsets.length; k++) {
      const ox = offsets[k];
      const lock = loftStrapAlongCurve(
        [
          new THREE.Vector3(ox * 0.9, ryH * 0.98, -0.01),
          new THREE.Vector3(ox, ryH * 0.94, 0.045),
          new THREE.Vector3(ox * 1.08, 0.068 + (k % 2) * 0.005, rzH * 0.88),
        ],
        0.016,
        0.0095,
        8,
        8,
      );
      lockGeos.push(lock);
    }
    const crown = mergeNpcGeometries(lockGeos);
    for (const g of lockGeos) g.dispose();
    return { crown, ponytail: null, capCrown: null, capVisor: null, capStrap: null };
  }

  if (hairKind === "bob") {
    // Open-face shoulder-framing wavy bob: wraps cheeks & temples outside face opening (NEVER clips over eyes!)
    // plus full closed top crown parting cleanly down to the forehead hairline.
    const rows = 14;
    const uSegs = 28;
    const cols = uSegs + 1;
    const bPos: number[] = [];
    const bUvs: number[] = [];
    const bIdx: number[] = [];
    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1);
      const yBase = THREE.MathUtils.lerp(-0.145, ryH * 1.02, t);
      const openAngle = t < 0.68 ? 0.72 : Math.max(0.08, 0.72 * (1 - (t - 0.68) / 0.32));
      const thetaStart = frontAngle + openAngle;
      const thetaSpan = Math.PI * 2 - openAngle * 2;
      const flare = t < 0.56 ? 1.15 - t * 0.06 : Math.max(0.18, Math.cos(((t - 0.56) / 0.44) * Math.PI * 0.45) * 1.13);
      for (let c = 0; c <= uSegs; c++) {
        const u = c / uSegs;
        const theta = thetaStart + u * thetaSpan;
        const wave = Math.sin(theta * 8 + t * 4) * 0.0030 * (1 - t * 0.5);
        const x = Math.cos(theta) * (rxH * flare + wave);
        const z = -0.005 + Math.sin(theta) * (rzH * flare * 1.04 + wave);
        bPos.push(x, yBase, z);
        bUvs.push(u, t);
      }
    }
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < uSegs; c++) {
        const a = r * cols + c;
        const b = (r + 1) * cols + c;
        const d = (r + 1) * cols + c + 1;
        const e = r * cols + c + 1;
        bIdx.push(a, b, e, b, d, e);
      }
    }
    const baseShell = new THREE.BufferGeometry();
    baseShell.setAttribute("position", new THREE.Float32BufferAttribute(bPos, 3));
    baseShell.setAttribute("uv", new THREE.Float32BufferAttribute(bUvs, 2));
    baseShell.setIndex(bIdx);
    baseShell.computeVertexNormals();

    // Closed skull cap on upper crown (y >= 0.054) matching baseShell flare for zero crown ridge
    const capCrownHair = npcLoftRings(
      [
        {
          y: 0.050,
          cz: -0.005,
          rx: rxH * 1.10,
          rz: rzH * 1.10,
          deform: (theta, out) => {
            const dF = Math.abs(angleDiff(theta, frontAngle));
            if (dF < 0.56) out.y += 0.014 * Math.cos((dF / 0.56) * Math.PI * 0.5);
          },
        },
        { y: 0.084, cz: -0.005, rx: rxH * 0.94, rz: rzH * 0.94 },
        { y: ryH * 1.08, cz: -0.006, rx: rxH * 0.45, rz: rzH * 0.45 },
      ],
      28,
      false,
      true,
    );

    // Sculpted side curtain wave locks framing cheeks cleanly outside eyes
    const leftLock = loftStrapAlongCurve(
      [
        new THREE.Vector3(0.038, 0.072, 0.066),
        new THREE.Vector3(0.080, 0.030, 0.048),
        new THREE.Vector3(0.094, -0.042, 0.026),
        new THREE.Vector3(0.088, -0.116, 0.006),
      ],
      0.018,
      0.009,
      12,
      8,
    );
    const rightLock = loftStrapAlongCurve(
      [
        new THREE.Vector3(-0.038, 0.072, 0.066),
        new THREE.Vector3(-0.080, 0.030, 0.048),
        new THREE.Vector3(-0.094, -0.042, 0.026),
        new THREE.Vector3(-0.088, -0.116, 0.006),
      ],
      0.018,
      0.009,
      12,
      8,
    );
    const crown = mergeNpcGeometries([baseShell, capCrownHair, leftLock, rightLock]);
    baseShell.dispose();
    capCrownHair.dispose();
    leftLock.dispose();
    rightLock.dispose();
    return { crown, ponytail: null, capCrown: null, capVisor: null, capStrap: null };
  }

  // "ponytail": sleek swept crown + scrunchie tie + trailing articulated ponytail lock
  const crownRings: NpcLoftRing[] = [];
  for (let i = 0; i < 11; i++) {
    const t = i / 10;
    const phi = THREE.MathUtils.lerp(0.06, Math.PI * 0.5, t);
    const lat = Math.max(0.04, Math.cos(phi));
    crownRings.push({
      y: Math.sin(phi) * (ryH * 1.06) + 0.004,
      cz: -0.004,
      rx: rxH * 1.05 * lat,
      rz: rzH * 1.04 * lat,
      deform: (theta, out) => {
        const dF = Math.abs(angleDiff(theta, frontAngle));
        if (t < 0.45 && dF < 0.90) {
          out.y += (1 - t / 0.45) * 0.048 * Math.cos((dF / 0.90) * Math.PI * 0.5);
        }
      },
    });
  }
  const sleekCrown = npcLoftRings(crownRings, 30, false, true);
  const band = new THREE.TorusGeometry(0.024, 0.006, 8, 16);
  band.rotateX(Math.PI * 0.35);
  band.translate(0, 0.018, -rzH * 1.04);
  const crown = mergeNpcGeometries([sleekCrown, band]);
  sleekCrown.dispose();
  band.dispose();

  // Ponytail anchored at (0, 0, 0) in ponytail pivot (placed at back of skull)
  const tailRings: NpcLoftRing[] = [];
  for (let i = 0; i < 10; i++) {
    const t = i / 9;
    const y = -t * 0.215;
    const z = -Math.sin(t * Math.PI * 0.7) * 0.056;
    const r = t < 0.18 ? THREE.MathUtils.lerp(0.018, 0.036, t / 0.18) : THREE.MathUtils.lerp(0.036, 0.008, (t - 0.18) / 0.82);
    tailRings.push({
      y,
      cz: z,
      rx: r * 1.08,
      rz: r * 0.88,
      deform: (theta, out) => {
        const rib = Math.sin(theta * 7) * 0.0022 * (1 - Math.abs(t - 0.5));
        out.x += Math.cos(theta) * rib;
      },
    });
  }
  const ponytail = npcLoftRings(tailRings, 14, true, true);
  return { crown, ponytail, capCrown: null, capVisor: null, capStrap: null };
}

/** Sunglasses perched on nasal bridge & temples. */
export function createNpcEyewearParts(kind: Exclude<NpcEyewearKind, "none">): {
  frame: THREE.BufferGeometry;
  lens: THREE.BufferGeometry;
} {
  const frameParts: THREE.BufferGeometry[] = [];
  const lensParts: THREE.BufferGeometry[] = [];

  // Nasal bridge & brow bar
  const bridge = new THREE.CylinderGeometry(0.0018, 0.0018, 0.022, 6);
  bridge.rotateZ(Math.PI / 2);
  bridge.translate(0, 0.016, 0.104);
  frameParts.push(bridge);

  if (kind === "aviators") {
    const browBar = new THREE.CylinderGeometry(0.0014, 0.0014, 0.088, 6);
    browBar.rotateZ(Math.PI / 2);
    browBar.translate(0, 0.023, 0.103);
    frameParts.push(browBar);
  }

  for (const side of [-1, 1] as const) {
    const lx = side * 0.027;
    const rimRadius = kind === "aviators" ? 0.0165 : 0.016;
    const rim = new THREE.TorusGeometry(rimRadius, kind === "aviators" ? 0.0015 : 0.0026, 6, 18);
    rim.scale(1.12, kind === "aviators" ? 0.96 : 0.82, 1);
    rim.rotateY(-side * 0.14);
    rim.translate(lx, 0.013, 0.101);
    frameParts.push(rim);

    const lens = new THREE.CircleGeometry(rimRadius * 0.97, 16);
    lens.scale(1.12, kind === "aviators" ? 0.96 : 0.82, 1);
    lens.rotateY(-side * 0.14);
    lens.translate(lx, 0.013, 0.1015);
    lensParts.push(lens);

    // Temple arm curving back over ear
    const temple = loftStrapAlongCurve(
      [
        new THREE.Vector3(side * 0.046, 0.018, 0.094),
        new THREE.Vector3(side * 0.076, 0.017, 0.040),
        new THREE.Vector3(side * 0.082, 0.013, -0.014),
        new THREE.Vector3(side * 0.078, 0.004, -0.034),
      ],
      0.0016,
      0.0024,
      8,
      6,
    );
    frameParts.push(temple);
  }

  const frame = mergeNpcGeometries(frameParts);
  const lens = mergeNpcGeometries(lensParts);
  for (const g of frameParts) g.dispose();
  for (const g of lensParts) g.dispose();
  return { frame, lens };
}

export function createNpcEarringsGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const hoop = new THREE.TorusGeometry(0.009, 0.0015, 6, 16);
    hoop.rotateY(Math.PI / 2);
    hoop.translate(side * (NPC_BASE.headRadiusX * 0.96), -0.025, -0.010);
    parts.push(hoop);
  }
  const merged = mergeNpcGeometries(parts);
  for (const g of parts) g.dispose();
  return merged;
}

/** Neck + clavicle + upper chest skin (tailored cleanly for each archetype neckline). */
export function createNpcNeckChestSkinGeometry(
  feminine: boolean,
  archetype: NpcArchetype,
): THREE.BufferGeometry {
  const dy = NPC_BASE.chestY;
  const shoulderMul = feminine ? 0.89 : 1.02;
  const deepNeck = archetype === "chic" || archetype === "blazer";
  const topY = NPC_BASE.headCenterY - 0.014 - dy;
  const rings: NpcLoftRing[] = [
    {
      y: NPC_BASE.chestY - (deepNeck ? 0.095 : 0.055) - dy,
      cz: 0.005,
      rx: 0.142 * shoulderMul,
      rz: feminine ? 0.088 : 0.096,
    },
    {
      y: NPC_BASE.chestY + 0.020 - dy,
      cz: 0.005,
      rx: 0.152 * shoulderMul,
      rz: feminine ? 0.088 : 0.096,
    },
    {
      y: NPC_BASE.shoulderY - 0.018 - dy,
      cz: 0.002,
      rx: 0.184 * shoulderMul,
      rz: 0.075,
      deform: (theta, out) => {
        const dF = angleDiff(theta, frontAngleConst);
        out.z += -gaussian(dF, 0, 0.22) * 0.007 + gaussian(Math.abs(dF), 0.56, 0.26) * 0.006;
      },
    },
    { y: NPC_BASE.shoulderY + 0.014 - dy, cz: -0.002, rx: 0.128 * shoulderMul, rz: 0.066 },
    {
      y: NPC_BASE.neckBaseY + 0.014 - dy,
      cz: -0.002,
      rx: feminine ? 0.057 : 0.066,
      rz: feminine ? 0.055 : 0.063,
      deform: (theta, out) => {
        const dF = angleDiff(theta, frontAngleConst);
        out.z += gaussian(Math.abs(dF), 0.42, 0.22) * 0.004;
      },
    },
    { y: NPC_BASE.headCenterY - 0.062 - dy, cz: 0.0, rx: feminine ? 0.053 : 0.060, rz: feminine ? 0.053 : 0.061 },
    { y: topY, cz: 0.002, rx: feminine ? 0.051 : 0.057, rz: feminine ? 0.051 : 0.058 },
  ];
  const geo = npcLoftRings(rings, 26, true, true);
  applyNpcVertexShade(geo, (p) => {
    const y = p.y + dy;
    // Keep top neck pure 1.0 so faceMat/head connects seamlessly
    const neckFade = y > NPC_BASE.neckBaseY + 0.01 ? 0 : Math.min(1, (NPC_BASE.neckBaseY + 0.01 - y) / 0.06);
    const jugular = gaussian(p.x, 0, 0.030) * gaussian(y, NPC_BASE.shoulderY - 0.01, 0.025) * 0.10;
    const clavicle = gaussian(Math.abs(p.x), 0.065, 0.032) * gaussian(y, NPC_BASE.shoulderY - 0.02, 0.022) * 0.08;
    return 1.0 - neckFade * (jugular + clavicle);
  });
  return geo;
}
const frontAngleConst = Math.PI * 0.5;

export interface NpcTorsoGarmentParts {
  innerShirt: THREE.BufferGeometry | null;
  outerGarment: THREE.BufferGeometry;
  trim: THREE.BufferGeometry | null;
  hardware: THREE.BufferGeometry | null;
}

/**
 * Rich multi-layered streetwear torso geometries per archetype:
 * - "bomber": open structured bomber jacket over crew tee + ribbed trims + metallic zipper
 * - "blazer": tailored notched-lapel blazer over open shirt + buttons + pocket square
 * - "hoodie": relaxed pullover hoodie + 3D draped back hood + kangaroo pocket + drawstrings
 * - "chic": contoured feminine ribbed top / cropped camp shirt + collar & pendant
 */
export function createNpcTorsoGarments(
  archetype: NpcArchetype,
  feminine: boolean,
): NpcTorsoGarmentParts {
  const dy = NPC_BASE.chestY;
  const sm = feminine ? 0.89 : 1.02;
  const hm = feminine ? 1.05 : 0.96;

  if (archetype === "bomber" || archetype === "blazer") {
    // Inner tee/shirt covering chest & torso cleanly
    const teeRings: NpcLoftRing[] = [];
    for (let i = 0; i < 12; i++) {
      const t = i / 11;
      const y = THREE.MathUtils.lerp(NPC_BASE.hipY - 0.025, NPC_BASE.shoulderY - 0.025, t) - dy;
      const waistDip = gaussian(t, 0.40, 0.22);
      const rx = THREE.MathUtils.lerp(0.156 * hm, 0.168 * sm, t) - waistDip * 0.012;
      const rz = THREE.MathUtils.lerp(0.106, 0.110, t) - waistDip * 0.008;
      teeRings.push({
        y,
        cz: 0.006,
        rx,
        rz,
        deform: (theta, out) => {
          const dF = Math.abs(angleDiff(theta, frontAngleConst));
          if (t > 0.65 && dF < 0.72) {
            out.y -= ((t - 0.65) / 0.35) * (archetype === "blazer" ? 0.062 : 0.036) * Math.cos((dF / 0.72) * Math.PI * 0.5);
          }
          const pec = gaussian(t, 0.76, 0.16) * gaussian(dF, 0.35, 0.24) * 0.008;
          out.z += pec;
        },
      });
    }
    const innerShirt = npcLoftRings(teeRings, 28, true, true);
    applyNpcVertexShade(innerShirt, (p) => {
      const y = p.y + dy;
      const sideAO = gaussian(Math.abs(p.x), 0.125, 0.055) * 0.14;
      const collarShadow = gaussian(y, NPC_BASE.shoulderY - 0.03, 0.03) * 0.08;
      const hemShadow = gaussian(y, NPC_BASE.hipY - 0.01, 0.03) * 0.08;
      return 1.0 - sideAO - collarShadow - hemShadow;
    });

    // Open jacket / blazer shell wrapping back & left/right front panels (open center gap exposes innerShirt!)
    const rows = 15;
    const uSegs = 28;
    const cols = uSegs + 1;
    const pos: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    const jacketBottom = archetype === "blazer" ? NPC_BASE.hipY - 0.105 : NPC_BASE.hipY - 0.022;
    const jacketTop = NPC_BASE.shoulderY + 0.004;

    // theta spans from center-right front opening (+PI/2 - openGap) around the back (-PI/2) to center-left front (+PI/2 + openGap)
    const openAngle = archetype === "blazer" ? 0.26 : 0.21;
    const thetaStart = Math.PI * 0.5 + openAngle;
    const thetaSpan = Math.PI * 2 - openAngle * 2;

    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1);
      const yBase = THREE.MathUtils.lerp(jacketBottom, jacketTop, v) - dy;
      const waistDip = gaussian(v, 0.42, 0.22);
      const rx = THREE.MathUtils.lerp(0.184 * hm, 0.194 * sm, Math.min(1, v * 1.15)) - waistDip * (feminine ? 0.018 : 0.008);
      const rz = THREE.MathUtils.lerp(0.130, 0.134, v) - waistDip * 0.005;

      for (let c = 0; c <= uSegs; c++) {
        const u = c / uSegs;
        const theta = thetaStart + u * thetaSpan;
        let x = Math.cos(theta) * rx;
        let z = 0.006 + Math.sin(theta) * rz;
        let y = yBase;

        // Taper shoulders gently at top edge without leaving corner gaps
        if (v > 0.78) {
          const topT = (v - 0.78) / 0.22;
          const dBack = Math.abs(angleDiff(theta, -Math.PI * 0.5));
          if (dBack < 0.85) y += topT * 0.018 * Math.cos((dBack / 0.85) * Math.PI * 0.5);
          x *= 1 - topT * 0.07;
          z *= 1 - topT * 0.07;
        }
        // Subtle cloth folds
        const fold = Math.sin(theta * 6 + v * 3) * 0.0028 * (1 - v * 0.4);
        const l = Math.max(0.05, Math.hypot(x, z));
        x += (x / l) * fold;
        z += (z / l) * fold;
        pos.push(x, y, z);
        uvs.push(u, v);
      }
    }
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < uSegs; c++) {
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

    const outerParts: THREE.BufferGeometry[] = [shell];
    const trimParts: THREE.BufferGeometry[] = [];
    const hwParts: THREE.BufferGeometry[] = [];

    if (archetype === "bomber") {
      // Ribbed standing collar + ribbed hem band + slanted welt pockets + metal zipper track
      const collarCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.042, NPC_BASE.shoulderY - 0.004 - dy, 0.110),
        new THREE.Vector3(0.088, NPC_BASE.neckBaseY - 0.008 - dy, 0.025),
        new THREE.Vector3(0.0, NPC_BASE.neckBaseY + 0.010 - dy, -0.072),
        new THREE.Vector3(-0.088, NPC_BASE.neckBaseY - 0.008 - dy, 0.025),
        new THREE.Vector3(-0.042, NPC_BASE.shoulderY - 0.004 - dy, 0.110),
      ]);
      trimParts.push(new THREE.TubeGeometry(collarCurve, 18, 0.011, 7, false));

      const hemCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.038, jacketBottom + 0.006 - dy, 0.132),
        new THREE.Vector3(0.182 * hm, jacketBottom + 0.006 - dy, 0.036),
        new THREE.Vector3(0.0, jacketBottom + 0.006 - dy, -0.124),
        new THREE.Vector3(-0.182 * hm, jacketBottom + 0.006 - dy, 0.036),
        new THREE.Vector3(-0.038, jacketBottom + 0.006 - dy, 0.132),
      ]);
      trimParts.push(new THREE.TubeGeometry(hemCurve, 22, 0.012, 7, false));

      for (const side of [-1, 1] as const) {
        const welt = new THREE.BoxGeometry(0.056, 0.014, 0.012);
        welt.rotateZ(side * 0.42);
        welt.rotateY(-side * 0.34);
        welt.translate(side * 0.112, NPC_BASE.waistY - 0.03 - dy, 0.106);
        trimParts.push(welt);

        // Zipper teeth strip along front opening
        const zip = new THREE.BoxGeometry(0.007, jacketTop - jacketBottom - 0.04, 0.008);
        zip.translate(side * 0.036, (jacketTop + jacketBottom) * 0.5 - dy - 0.01, 0.132);
        hwParts.push(zip);
      }
      const pull = new THREE.BoxGeometry(0.008, 0.018, 0.008);
      pull.translate(0.036, NPC_BASE.chestY + 0.04 - dy, 0.139);
      hwParts.push(pull);
    } else {
      // Tailored blazer notched lapels + welt pocket + buttons
      for (const side of [-1, 1] as const) {
        const lapel = loftStrapAlongCurve(
          [
            new THREE.Vector3(side * 0.052, NPC_BASE.neckBaseY - 0.006 - dy, 0.068),
            new THREE.Vector3(side * 0.062, NPC_BASE.shoulderY - 0.025 - dy, 0.118),
            new THREE.Vector3(side * 0.044, NPC_BASE.chestY - 0.05 - dy, 0.128),
          ],
          0.022,
          0.0055,
          10,
          8,
        );
        outerParts.push(lapel);
      }
      const collarBack = new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.065, NPC_BASE.neckBaseY - 0.008 - dy, 0.042),
          new THREE.Vector3(0.0, NPC_BASE.neckBaseY + 0.008 - dy, -0.072),
          new THREE.Vector3(-0.065, NPC_BASE.neckBaseY - 0.008 - dy, 0.042),
        ]),
        12,
        0.010,
        6,
        false,
      );
      outerParts.push(collarBack);

      // Pocket square detail on left chest
      const square = new THREE.BoxGeometry(0.036, 0.018, 0.008);
      square.rotateY(-0.26);
      square.translate(0.095, NPC_BASE.chestY + 0.022 - dy, 0.112);
      trimParts.push(square);

      // Two tortoise/metal blazer buttons
      for (const by of [NPC_BASE.waistY + 0.03 - dy, NPC_BASE.waistY - 0.035 - dy]) {
        const btn = new THREE.CylinderGeometry(0.008, 0.008, 0.005, 10);
        btn.rotateX(Math.PI / 2);
        btn.translate(-0.045, by, 0.125);
        hwParts.push(btn);
      }
    }

    const outerGarment = mergeNpcGeometries(outerParts);
    for (const g of outerParts) g.dispose();
    applyNpcVertexShade(outerGarment, (p) => {
      const y = p.y + dy;
      const armpit = gaussian(Math.abs(p.x), 0.165, 0.045) * gaussian(y, NPC_BASE.chestY + 0.03, 0.06) * 0.16;
      const waistCrease = gaussian(y, NPC_BASE.waistY, 0.05) * 0.06;
      const hem = gaussian(y, jacketBottom + 0.02, 0.035) * 0.10;
      return 1.0 - armpit - waistCrease - hem;
    });
    const trim = trimParts.length ? mergeNpcGeometries(trimParts) : null;
    for (const g of trimParts) g.dispose();
    const hardware = hwParts.length ? mergeNpcGeometries(hwParts) : null;
    for (const g of hwParts) g.dispose();
    return { innerShirt, outerGarment, trim, hardware };
  }

  if (archetype === "hoodie") {
    const bodyRings: NpcLoftRing[] = [];
    for (let i = 0; i < 16; i++) {
      const t = i / 15;
      const y = THREE.MathUtils.lerp(NPC_BASE.hipY - 0.025, NPC_BASE.shoulderY - 0.002, t) - dy;
      const waistDip = gaussian(t, 0.42, 0.22);
      const rx = THREE.MathUtils.lerp(0.172, 0.178 * sm, Math.sin(t * Math.PI * 0.5)) - waistDip * 0.008;
      const rz = THREE.MathUtils.lerp(0.122, 0.124, Math.sin(t * Math.PI * 0.5)) - waistDip * 0.005;
      bodyRings.push({
        y,
        cz: 0.005,
        rx,
        rz,
        deform: (theta, out) => {
          const fold = Math.sin(theta * 6 + t * 3) * 0.0035 * (1 - t * 0.4);
          const l = Math.max(0.05, Math.hypot(out.x, out.z));
          out.x += (out.x / l) * fold;
          out.z += (out.z / l) * fold;
        },
      });
    }
    const body = npcLoftRings(bodyRings, 32, true, true);

    // 3D draped hood resting around the back of neck & upper shoulders
    const hood = loftStrapAlongCurve(
      [
        new THREE.Vector3(0.072, NPC_BASE.shoulderY - 0.002 - dy, 0.088),
        new THREE.Vector3(0.092, NPC_BASE.neckBaseY - 0.018 - dy, -0.022),
        new THREE.Vector3(0.0, NPC_BASE.shoulderY + 0.006 - dy, -0.132),
        new THREE.Vector3(-0.092, NPC_BASE.neckBaseY - 0.018 - dy, -0.022),
        new THREE.Vector3(-0.072, NPC_BASE.shoulderY - 0.002 - dy, 0.088),
      ],
      0.036,
      0.016,
      18,
      10,
    );

    // Front kangaroo pocket
    const pocket = new THREE.BoxGeometry(0.185, 0.115, 0.032, 8, 4, 2);
    const pPos = pocket.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pPos.count; i++) {
      const x = pPos.getX(i);
      const y = pPos.getY(i);
      const z = pPos.getZ(i);
      const curveZ = -x * x * 1.4;
      const topNarrow = y > 0 ? 0.84 : 1.0;
      pPos.setXYZ(i, x * topNarrow, y, z + curveZ);
    }
    pocket.translate(0, NPC_BASE.waistY - 0.015 - dy, 0.115);
    pocket.computeVertexNormals();

    const outerGarment = mergeNpcGeometries([body, hood, pocket]);
    body.dispose();
    hood.dispose();
    pocket.dispose();
    applyNpcVertexShade(outerGarment, (p) => {
      const y = p.y + dy;
      const armpit = gaussian(Math.abs(p.x), 0.16, 0.045) * gaussian(y, NPC_BASE.chestY + 0.03, 0.055) * 0.16;
      const underHood = gaussian(y, NPC_BASE.shoulderY - 0.015, 0.035) * (p.z < 0.05 ? 0.12 : 0.06);
      const pocketEdge = gaussian(y, NPC_BASE.waistY - 0.065, 0.024) * gaussian(p.x, 0, 0.10) * (p.z > 0.08 ? 0.14 : 0);
      return 1.0 - armpit - underHood - pocketEdge;
    });

    // Ribbed bottom cuff + two drawstrings + metallic aglets
    const hemRing = new THREE.TorusGeometry(0.155, 0.014, 8, 28);
    hemRing.rotateX(Math.PI / 2);
    hemRing.scale(1.06, 1.0, 0.74);
    hemRing.translate(0, NPC_BASE.hipY - 0.022 - dy, 0.006);

    const dsL = loftStrapAlongCurve(
      [
        new THREE.Vector3(0.026, NPC_BASE.shoulderY - 0.012 - dy, 0.112),
        new THREE.Vector3(0.030, NPC_BASE.chestY + 0.03 - dy, 0.128),
        new THREE.Vector3(0.028, NPC_BASE.chestY - 0.06 - dy, 0.128),
      ],
      0.0032,
      0.0032,
      8,
      6,
    );
    const dsR = loftStrapAlongCurve(
      [
        new THREE.Vector3(-0.026, NPC_BASE.shoulderY - 0.012 - dy, 0.112),
        new THREE.Vector3(-0.030, NPC_BASE.chestY + 0.03 - dy, 0.128),
        new THREE.Vector3(-0.028, NPC_BASE.chestY - 0.06 - dy, 0.128),
      ],
      0.0032,
      0.0032,
      8,
      6,
    );
    const trim = mergeNpcGeometries([hemRing, dsL, dsR]);
    hemRing.dispose();
    dsL.dispose();
    dsR.dispose();

    const agL = new THREE.CylinderGeometry(0.0038, 0.0038, 0.014, 6);
    agL.translate(0.028, NPC_BASE.chestY - 0.068 - dy, 0.128);
    const agR = new THREE.CylinderGeometry(0.0038, 0.0038, 0.014, 6);
    agR.translate(-0.028, NPC_BASE.chestY - 0.068 - dy, 0.128);
    const hardware = mergeNpcGeometries([agL, agR]);
    agL.dispose();
    agR.dispose();

    return { innerShirt: null, outerGarment, trim, hardware };
  }

  // "chic": sculpted ribbed sleeveless mock-neck / cropped top with flattering contour & gold pendant
  const chicRings: NpcLoftRing[] = [];
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const y = THREE.MathUtils.lerp(NPC_BASE.waistY - 0.035, NPC_BASE.shoulderY - 0.052, t) - dy;
    const waistCurve = gaussian(t, 0.20, 0.28);
    const rx = THREE.MathUtils.lerp(0.132, 0.146 * sm, t) - waistCurve * 0.005;
    const rz = THREE.MathUtils.lerp(0.092, 0.102, t);
    chicRings.push({
      y,
      cz: 0.006,
      rx,
      rz,
      deform: (theta, out) => {
        const dF = Math.abs(angleDiff(theta, frontAngleConst));
        const dB = Math.abs(angleDiff(theta, -Math.PI * 0.5));
        const bust = gaussian(t, 0.65, 0.20) * gaussian(dF, 0.36, 0.26) * 0.014;
        out.z += bust;
        if (t > 0.65) {
          const topW = (t - 0.65) / 0.35;
          const armCut = gaussian(Math.abs(Math.abs(theta - Math.PI * 0.5) - Math.PI * 0.5), 0, 0.42) * 0.018;
          out.y -= topW * armCut;
          if (dF < 0.72) out.y -= topW * 0.024 * Math.cos((dF / 0.72) * Math.PI * 0.5);
          if (dB < 0.70) out.y -= topW * 0.020 * Math.cos((dB / 0.70) * Math.PI * 0.5);
        }
      },
    });
  }
  const chicBody = npcLoftRings(chicRings, 32, true, false);
  const makeStrap = (side: -1 | 1) =>
    loftStrapAlongCurve(
      [
        new THREE.Vector3(side * 0.072, NPC_BASE.shoulderY - 0.068 - dy, 0.078),
        new THREE.Vector3(side * 0.070, NPC_BASE.shoulderY - 0.024 - dy, 0.056),
        new THREE.Vector3(side * 0.068, NPC_BASE.shoulderY + 0.004 - dy, 0.015),
        new THREE.Vector3(side * 0.068, NPC_BASE.shoulderY + 0.002 - dy, -0.024),
        new THREE.Vector3(side * 0.072, NPC_BASE.shoulderY - 0.068 - dy, -0.068),
      ],
      0.016,
      0.0055,
      14,
      8,
    );
  const sL = makeStrap(1);
  const sR = makeStrap(-1);
  const outerGarment = mergeNpcGeometries([chicBody, sL, sR]);
  chicBody.dispose();
  sL.dispose();
  sR.dispose();
  applyNpcVertexShade(outerGarment, (p) => {
    const y = p.y + dy;
    const underBust = gaussian(y, NPC_BASE.chestY - 0.045, 0.032) * (p.z > 0.04 ? 0.12 : 0.05);
    const armpit = gaussian(Math.abs(p.x), 0.135, 0.038) * gaussian(y, NPC_BASE.chestY + 0.02, 0.045) * 0.14;
    return 1.0 - underBust - armpit;
  });

  // Layered gold chain necklace + subtle circular pendant
  const neckChain = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.054, NPC_BASE.neckBaseY - 0.008 - dy, -0.024),
      new THREE.Vector3(0.056, NPC_BASE.shoulderY - 0.010 - dy, 0.052),
      new THREE.Vector3(0.0, NPC_BASE.shoulderY - 0.068 - dy, 0.096),
      new THREE.Vector3(-0.056, NPC_BASE.shoulderY - 0.010 - dy, 0.052),
      new THREE.Vector3(-0.054, NPC_BASE.neckBaseY - 0.008 - dy, -0.024),
    ]),
    20,
    0.0028,
    6,
    false,
  );
  const pendant = new THREE.CylinderGeometry(0.007, 0.007, 0.0025, 12);
  pendant.rotateX(Math.PI * 0.45);
  pendant.translate(0, NPC_BASE.shoulderY - 0.075 - dy, 0.098);
  const hardware = mergeNpcGeometries([neckChain, pendant]);
  neckChain.dispose();
  pendant.dispose();

  return { innerShirt: null, outerGarment, trim: null, hardware };
}

/**
 * Pelvis + waistband + belt + buckle + belt loops.
 * Supports high-waisted chic trousers/shorts or mid-rise jeans/joggers.
 */
export function createNpcPelvisBottomParts(
  archetype: NpcArchetype,
  feminine: boolean,
): {
  cloth: THREE.BufferGeometry;
  belt: THREE.BufferGeometry;
  buckle: THREE.BufferGeometry;
} {
  const highWaist = archetype === "chic";
  const topY = highWaist ? NPC_BASE.waistY - NPC_BASE.hipY + 0.025 : NPC_BASE.waistY - NPC_BASE.hipY - 0.018;
  const hm = feminine ? 1.07 : 0.96;

  const rings: NpcLoftRing[] = [
    { y: -0.088, cz: 0.0, rx: 0.156 * hm, rz: 0.106 },
    { y: -0.032, cz: 0.002, rx: 0.160 * hm, rz: 0.108 },
    { y: 0.028, cz: 0.004, rx: 0.152 * hm, rz: 0.102 },
    { y: topY, cz: 0.006, rx: 0.138 * (feminine ? 0.92 : 1.01), rz: 0.092 },
  ];
  const cloth = npcLoftRings(rings, 28, true, true);
  applyNpcVertexShade(cloth, (p) => {
    const fly = gaussian(p.x, 0, 0.024) * gaussian(p.y, -0.02, 0.045) * (p.z > 0.06 ? 0.14 : 0);
    const waistShadow = gaussian(p.y, topY - 0.02, 0.022) * 0.10;
    const seatShadow = gaussian(p.y, -0.065, 0.028) * 0.09;
    return 1.0 - fly - waistShadow - seatShadow;
  });

  const beltY = topY - 0.016;
  const beltRadius = 0.141 * (feminine ? 0.93 : 1.01);
  const beltBand = new THREE.TorusGeometry(beltRadius, 0.011, 8, 28);
  beltBand.rotateX(Math.PI / 2);
  beltBand.scale(1.0, 1.0, 0.67);
  beltBand.translate(0, beltY, 0.006);

  const loopParts: THREE.BufferGeometry[] = [beltBand];
  for (const ang of [0.45, -0.45, 1.65, -1.65, Math.PI]) {
    const loop = new THREE.BoxGeometry(0.010, 0.030, 0.009);
    loop.rotateY(-ang);
    loop.translate(Math.sin(ang) * beltRadius * 1.01, beltY, 0.006 + Math.cos(ang) * beltRadius * 0.68);
    loopParts.push(loop);
  }
  const belt = mergeNpcGeometries(loopParts);
  for (const g of loopParts) g.dispose();
  applyNpcVertexShade(belt, () => 1.0);

  const buckle = new THREE.BoxGeometry(0.034, 0.025, 0.010);
  buckle.translate(0, beltY, 0.006 + beltRadius * 0.69);

  return { cloth, belt, buckle };
}

/**
 * Full-length trouser/jean/jogger sleeve OR chic tailored shorts sleeve + thigh skin.
 */
export function createNpcLegParts(
  archetype: NpcArchetype,
  feminine: boolean,
  side: -1 | 1,
): {
  upperLegCloth: THREE.BufferGeometry;
  thighSkin: THREE.BufferGeometry | null;
  shinCloth: THREE.BufferGeometry | null;
  shinSkin: THREE.BufferGeometry | null;
  sock: THREE.BufferGeometry;
} {
  const thighLen = NPC_BASE.thighLength;
  const shinLen = NPC_BASE.shinLength;
  const useShorts = archetype === "chic";

  if (useShorts) {
    // Crisp high-waisted tailored shorts sleeve (zero thigh poke-through)
    const sleeveRings: NpcLoftRing[] = [{ y: -0.255, cx: side * 0.002, rx: 0.072, rz: 0.078 }];
    for (let i = 0; i < 10; i++) {
      const t = i / 9;
      const y = THREE.MathUtils.lerp(-0.265, 0.018, t);
      const tuck = t > 0.68 ? (t - 0.68) / 0.32 : 0;
      const rx = THREE.MathUtils.lerp(0.090, 0.068, tuck * tuck);
      const rz = THREE.MathUtils.lerp(0.098, 0.086, tuck);
      sleeveRings.push({
        y,
        cx: side * THREE.MathUtils.lerp(0.002, -0.014, tuck),
        cz: 0.002,
        rx,
        rz,
      });
    }
    const upperLegCloth = npcLoftRings(sleeveRings, 22, false, true);
    applyNpcVertexShade(upperLegCloth, (p) => 1.0 - gaussian(p.y, -0.24, 0.03) * 0.12);

    // Smooth seamless thigh down to patella cap
    const thighRings: NpcLoftRing[] = [];
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      const y = THREE.MathUtils.lerp(-thighLen - 0.022, -0.18, t);
      const cap = t < 0.14 ? Math.sqrt(Math.max(0.55, 1 - Math.pow((0.14 - t) / 0.14, 2) * 0.45)) : 1;
      thighRings.push({
        y,
        cz: t < 0.22 ? 0.003 * (1 - t / 0.22) : 0,
        rx: THREE.MathUtils.lerp(0.052, 0.072, t) * cap,
        rz: THREE.MathUtils.lerp(0.054, 0.076, t) * cap,
      });
    }
    const thighSkin = npcLoftRings(thighRings, 20, true, true);
    applyNpcVertexShade(thighSkin, (p) => 1.0 - gaussian(p.y, -0.23, 0.04) * 0.12);

    const shinRings: NpcLoftRing[] = [];
    for (let i = 0; i < 15; i++) {
      const t = i / 14;
      const y = THREE.MathUtils.lerp(-shinLen + 0.025, 0.018, t);
      const cap = t > 0.86 ? Math.sqrt(Math.max(0.55, 1 - Math.pow((t - 0.86) / 0.14, 2) * 0.45)) : 1;
      const calf = gaussian(t, 0.60, 0.20) * (feminine ? 0.013 : 0.016) * (t > 0.85 ? (1 - t) / 0.15 : 1);
      shinRings.push({
        y,
        cz: -calf * 0.34,
        rx: (THREE.MathUtils.lerp(0.035, 0.047, t) + calf * 0.66) * cap,
        rz: (THREE.MathUtils.lerp(0.038, 0.049, t) + calf) * cap,
      });
    }
    const shinSkin = npcLoftRings(shinRings, 20, true, true);
    applyNpcVertexShade(shinSkin, (p) => 1.0 - gaussian(p.y, -0.02, 0.035) * (p.z < 0 ? 0.12 : 0.04));
    const sock = npcLoftRings(
      [
        { y: -shinLen - 0.012, rx: 0.040, rz: 0.043 },
        { y: -shinLen + 0.058, rx: 0.042, rz: 0.044 },
      ],
      16,
      true,
      true,
    );
    applyNpcVertexShade(sock, () => 1.0);
    return { upperLegCloth, thighSkin, shinCloth: null, shinSkin, sock };
  }

  // Full-length trousers / cuffed joggers / jeans
  const upperRings: NpcLoftRing[] = [];
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const y = THREE.MathUtils.lerp(-thighLen - 0.020, 0.020, t);
    const botCap = t < 0.12 ? Math.sqrt(Math.max(0.72, 1 - Math.pow((0.12 - t) / 0.12, 2) * 0.28)) : 1;
    const topTuck = t > 0.72 ? (t - 0.72) / 0.28 : 0;
    const rx = THREE.MathUtils.lerp(0.062, 0.088, t) * (1 - topTuck * 0.22) * botCap;
    const rz = THREE.MathUtils.lerp(0.065, 0.094, t) * (1 - topTuck * 0.10) * botCap;
    upperRings.push({
      y,
      cx: side * THREE.MathUtils.lerp(0.002, -0.012, topTuck),
      cz: 0.002,
      rx,
      rz,
      deform: (theta, out) => {
        const fold = 0.0022 * Math.sin(theta * 5 + t * 3);
        out.x += Math.cos(theta) * fold;
        out.z += Math.sin(theta) * fold;
      },
    });
  }
  let upperLegCloth = npcLoftRings(upperRings, 22, true, true);

  // Add side cargo pocket on hoodie joggers
  if (archetype === "hoodie") {
    const pkt = new THREE.BoxGeometry(0.014, 0.11, 0.095, 1, 3, 3);
    pkt.translate(side * 0.084, -0.21, 0.002);
    const flap = new THREE.BoxGeometry(0.018, 0.028, 0.100);
    flap.translate(side * 0.086, -0.16, 0.002);
    const merged = mergeNpcGeometries([upperLegCloth, pkt, flap]);
    upperLegCloth.dispose();
    pkt.dispose();
    flap.dispose();
    upperLegCloth = merged;
  }
  applyNpcVertexShade(upperLegCloth, (p) => {
    const topShadow = gaussian(p.y, -0.02, 0.04) * 0.10;
    const kneeCrease = gaussian(p.y, -thighLen + 0.01, 0.04) * 0.09;
    return 1.0 - topShadow - kneeCrease;
  });

  const lowerRings: NpcLoftRing[] = [];
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const endY = archetype === "hoodie" ? -shinLen + 0.036 : -shinLen + 0.012;
    const y = THREE.MathUtils.lerp(endY, 0.016, t);
    const topCap = t > 0.86 ? Math.sqrt(Math.max(0.72, 1 - Math.pow((t - 0.86) / 0.14, 2) * 0.28)) : 1;
    const taper = archetype === "hoodie" ? 0.044 : 0.052;
    const rx = THREE.MathUtils.lerp(taper, 0.060, t) * topCap;
    const rz = THREE.MathUtils.lerp(taper + 0.003, 0.064, t) * topCap;
    lowerRings.push({
      y,
      cz: 0.002,
      rx,
      rz,
      deform: (theta, out) => {
        const fold = 0.0020 * Math.sin(theta * 4 + t * 2.5);
        out.x += Math.cos(theta) * fold;
        out.z += Math.sin(theta) * fold;
      },
    });
  }
  let shinCloth = npcLoftRings(lowerRings, 20, true, true);
  if (archetype === "bomber" || archetype === "hoodie") {
    const cuff = new THREE.TorusGeometry(archetype === "hoodie" ? 0.044 : 0.053, 0.0085, 7, 18);
    cuff.rotateX(Math.PI / 2);
    cuff.translate(0, archetype === "hoodie" ? -shinLen + 0.038 : -shinLen + 0.015, 0.002);
    const merged = mergeNpcGeometries([shinCloth, cuff]);
    shinCloth.dispose();
    cuff.dispose();
    shinCloth = merged;
  }
  applyNpcVertexShade(shinCloth, (p) => {
    const kneeCrease = gaussian(p.y, -0.015, 0.04) * (p.z < 0 ? 0.12 : 0.05);
    const hemCrease = gaussian(p.y, -shinLen + 0.04, 0.035) * 0.09;
    return 1.0 - kneeCrease - hemCrease;
  });

  const sock = npcLoftRings(
    [
      { y: -shinLen - 0.012, rx: 0.040, rz: 0.043 },
      { y: -shinLen + 0.045, rx: 0.042, rz: 0.044 },
    ],
    16,
    true,
    true,
  );
  applyNpcVertexShade(sock, () => 1.0);
  return { upperLegCloth, thighSkin: null, shinCloth, shinSkin: null, sock };
}

/**
 * Sleeved or bare arms with smooth shoulder/elbow transitions + optional rolled cuffs.
 */
export function createNpcArmParts(
  archetype: NpcArchetype,
  feminine: boolean,
  side: -1 | 1,
): {
  upperArmCloth: THREE.BufferGeometry | null;
  upperArmSkin: THREE.BufferGeometry | null;
  forearmCloth: THREE.BufferGeometry | null;
  forearmSkin: THREE.BufferGeometry | null;
} {
  const uLen = NPC_BASE.upperArmLength;
  const fLen = NPC_BASE.forearmLength;
  const m = feminine ? 0.86 : 1.0;

  if (archetype === "chic") {
    // Sculpted bare athletic/slender arms
    const uRings: NpcLoftRing[] = [];
    for (let i = 0; i < 15; i++) {
      const t = i / 14;
      const y = THREE.MathUtils.lerp(-uLen - 0.014, 0.016, t);
      const topCap = t > 0.80 ? Math.sqrt(Math.max(0.54, 1 - Math.pow((t - 0.80) / 0.20, 2) * 0.44)) : 1;
      const botCap = t < 0.14 ? Math.sqrt(Math.max(0.68, 1 - Math.pow((0.14 - t) / 0.14, 2) * 0.30)) : 1;
      const delt = gaussian(t, 0.72, 0.15) * 0.014 * m;
      const rx = (THREE.MathUtils.lerp(0.031, 0.037, Math.min(1, t * 2)) * m + delt) * topCap * botCap;
      const rz = (THREE.MathUtils.lerp(0.033, 0.040, Math.min(1, t * 2)) * m + delt) * topCap * botCap;
      uRings.push({
        y,
        cx: side * (delt * 0.12 - (t > 0.48 ? (t - 0.48) * 0.095 : 0)),
        cz: 0.002,
        rx,
        rz,
      });
    }
    const upperArmSkin = npcLoftRings(uRings, 18, true, true);
    applyNpcVertexShade(upperArmSkin, (p) => {
      const inner = (p.x * side < 0 ? 0.08 : 0);
      const elbow = gaussian(p.y, -uLen + 0.015, 0.028) * (p.z > 0 ? 0.08 : 0.03);
      return 1.0 - inner - elbow;
    });

    const fRings: NpcLoftRing[] = [];
    for (let i = 0; i < 13; i++) {
      const t = i / 12;
      const y = THREE.MathUtils.lerp(-fLen - 0.005, 0.014, t);
      const topCap = t > 0.85 ? Math.sqrt(Math.max(0.68, 1 - Math.pow((t - 0.85) / 0.15, 2) * 0.30)) : 1;
      const muscle = gaussian(t, 0.65, 0.22) * 0.008 * m * (t > 0.85 ? (1 - t) / 0.15 : 1);
      fRings.push({
        y,
        cz: muscle * 0.15,
        rx: (THREE.MathUtils.lerp(0.021, 0.032, t) * m + muscle * 0.45) * topCap,
        rz: (THREE.MathUtils.lerp(0.028, 0.034, t) * m + muscle * 0.55) * topCap,
      });
    }
    const forearmSkin = npcLoftRings(fRings, 18, true, true);
    applyNpcVertexShade(forearmSkin, (p) => 1.0 - gaussian(p.y, 0.0, 0.03) * (p.z > 0 ? 0.08 : 0.03));
    return { upperArmCloth: null, upperArmSkin, forearmCloth: null, forearmSkin };
  }

  // Long jacket/hoodie/blazer sleeves with ribbed/tailored cuffs
  const uRings: NpcLoftRing[] = [];
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const y = THREE.MathUtils.lerp(-uLen - 0.015, 0.018, t);
    const topCap = t > 0.80 ? Math.sqrt(Math.max(0.54, 1 - Math.pow((t - 0.80) / 0.20, 2) * 0.44)) : 1;
    const botCap = t < 0.12 ? Math.sqrt(Math.max(0.70, 1 - Math.pow((0.12 - t) / 0.12, 2) * 0.28)) : 1;
    const puff = archetype === "bomber" ? 0.009 : archetype === "hoodie" ? 0.006 : 0.002;
    const delt = gaussian(t, 0.74, 0.16) * 0.011 * m;
    const rx = (0.044 * m + puff + delt) * topCap * botCap;
    const rz = (0.047 * m + puff + delt * 0.9) * topCap * botCap;
    uRings.push({
      y,
      cx: side * -(t > 0.50 ? (t - 0.50) * 0.092 : 0),
      cz: 0.002,
      rx,
      rz,
      deform: (theta, out) => {
        const fold = 0.0018 * Math.sin(theta * 5 + t * 4);
        out.x += Math.cos(theta) * fold;
        out.z += Math.sin(theta) * fold;
      },
    });
  }
  const upperArmCloth = npcLoftRings(uRings, 18, true, true);
  applyNpcVertexShade(upperArmCloth, (p) => {
    const inner = (p.x * side < 0 ? 0.10 : 0);
    const elbow = gaussian(p.y, -uLen + 0.015, 0.03) * 0.08;
    return 1.0 - inner - elbow;
  });

  const fRings: NpcLoftRing[] = [];
  for (let i = 0; i < 13; i++) {
    const t = i / 12;
    const y = THREE.MathUtils.lerp(-fLen + 0.012, 0.015, t);
    const topCap = t > 0.86 ? Math.sqrt(Math.max(0.70, 1 - Math.pow((t - 0.86) / 0.14, 2) * 0.28)) : 1;
    const puff = archetype === "bomber" ? 0.007 : archetype === "hoodie" ? 0.005 : 0.002;
    fRings.push({
      y,
      rx: (THREE.MathUtils.lerp(0.032, 0.043, t) * m + puff) * topCap,
      rz: (THREE.MathUtils.lerp(0.036, 0.045, t) * m + puff) * topCap,
      deform: (theta, out) => {
        const fold = 0.0016 * Math.sin(theta * 4 + t * 3);
        out.x += Math.cos(theta) * fold;
        out.z += Math.sin(theta) * fold;
      },
    });
  }
  let forearmCloth = npcLoftRings(fRings, 18, true, true);
  if (archetype === "bomber" || archetype === "hoodie") {
    const cuff = new THREE.TorusGeometry(0.033 * m + 0.002, 0.0075, 7, 16);
    cuff.rotateX(Math.PI / 2);
    cuff.translate(0, -fLen + 0.016, 0);
    const merged = mergeNpcGeometries([forearmCloth, cuff]);
    forearmCloth.dispose();
    cuff.dispose();
    forearmCloth = merged;
  }
  applyNpcVertexShade(forearmCloth, (p) => {
    const elbow = gaussian(p.y, 0.0, 0.032) * 0.10;
    const cuffShade = gaussian(p.y, -fLen + 0.025, 0.020) * 0.08;
    return 1.0 - elbow - cuffShade;
  });

  return { upperArmCloth, upperArmSkin: null, forearmCloth, forearmSkin: null };
}

/**
 * True 5-digit sculpted human hand (surpasses hero rig's solid finger block):
 * - Palm + wrist + thenar pad + opposable 2-segment thumb
 * - Separate knuckle-hinged 4-finger cluster with 4 distinct tapered fingers & realistic stagger
 */
export function createNpcHandParts(side: -1 | 1, feminine: boolean): {
  palmAndThumb: THREE.BufferGeometry;
  fingers: THREE.BufferGeometry;
  knuckleY: number;
} {
  const s = feminine ? 0.94 : 1.06;
  const knuckleY = -0.074 * s;

  // Anatomical palm with wrist neck & metacarpal taper
  const palmRings: NpcLoftRing[] = [
    { y: knuckleY - 0.006, cx: side * 0.002, rx: 0.013 * s, rz: 0.033 * s },
    { y: -0.038 * s, cx: side * 0.002, rx: 0.014 * s, rz: 0.033 * s },
    { y: 0.010 * s, rx: 0.018 * s, rz: 0.027 * s },
  ];
  const palm = npcLoftRings(palmRings, 14, true, true);

  // Two-segment opposable thumb angling down & forward
  const thumb = loftStrapAlongCurve(
    [
      new THREE.Vector3(-side * 0.003, -0.016 * s, 0.023 * s),
      new THREE.Vector3(-side * 0.009, -0.044 * s, 0.039 * s),
      new THREE.Vector3(-side * 0.006, -0.068 * s, 0.046 * s),
    ],
    0.0078 * s,
    0.0072 * s,
    8,
    8,
  );
  const palmAndThumb = mergeNpcGeometries([palm, thumb]);
  palm.dispose();
  thumb.dispose();
  applyNpcVertexShade(palmAndThumb, (p) => 0.94 + 0.06 * Math.min(1, Math.max(0, (p.y + 0.07) / 0.06)));

  // Four distinct tapered sculpted fingers (Index, Middle, Ring, Pinky)
  const fingerSpecs: ReadonlyArray<{ zOff: number; len: number; r: number }> = [
    { zOff: 0.023 * s, len: 0.064 * s, r: 0.0068 * s }, // Index
    { zOff: 0.008 * s, len: 0.072 * s, r: 0.0071 * s }, // Middle
    { zOff: -0.008 * s, len: 0.066 * s, r: 0.0067 * s }, // Ring
    { zOff: -0.023 * s, len: 0.052 * s, r: 0.0058 * s }, // Pinky
  ];
  const fingerGeos: THREE.BufferGeometry[] = [];
  for (const spec of fingerSpecs) {
    const f = loftStrapAlongCurve(
      [
        new THREE.Vector3(0, 0.004, spec.zOff),
        new THREE.Vector3(-side * 0.010, -spec.len * 0.52, spec.zOff),
        new THREE.Vector3(-side * 0.026, -spec.len * 0.86, spec.zOff * 0.94),
      ],
      spec.r,
      spec.r * 0.92,
      8,
      7,
    );
    fingerGeos.push(f);
  }
  const fingers = mergeNpcGeometries(fingerGeos);
  for (const g of fingerGeos) g.dispose();
  applyNpcVertexShade(fingers, (p) => 0.94 + 0.06 * Math.min(1, Math.max(0, (p.y + 0.06) / 0.05)));

  return { palmAndThumb, fingers, knuckleY };
}

/** Footwear archetypes: street high-top, running trainer, or suede loafer. */
export function createNpcFootwearParts(archetype: NpcArchetype): {
  outsole: THREE.BufferGeometry;
  midsole: THREE.BufferGeometry;
  upper: THREE.BufferGeometry;
  laces: THREE.BufferGeometry | null;
} {
  const groundY = -NPC_BASE.ankleY;
  const isLoafer = archetype === "blazer";
  const isRunner = archetype === "hoodie";

  const curveRocker = (geo: THREE.BufferGeometry, amt: number) => {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      const y = pos.getY(i);
      if (z > 0.145) {
        const t = (z - 0.145) / 0.065;
        pos.setY(i, y + t * t * amt);
      }
    }
    geo.computeVertexNormals();
  };

  const outsole = npcLoftRings(
    [
      { y: groundY, cz: 0.064, rx: isLoafer ? 0.047 : 0.051, rz: 0.136 },
      { y: groundY + 0.011, cz: 0.064, rx: isLoafer ? 0.047 : 0.052, rz: 0.137 },
    ],
    22,
    true,
    true,
  );
  curveRocker(outsole, 0.006);

  const midH = isLoafer ? 0.020 : isRunner ? 0.036 : 0.030;
  const midsole = npcLoftRings(
    [
      { y: groundY + 0.010, cz: 0.064, rx: isLoafer ? 0.046 : 0.052, rz: 0.136 },
      { y: groundY + midH, cz: 0.060, rx: isLoafer ? 0.044 : 0.050, rz: 0.132 },
    ],
    22,
    true,
    true,
  );
  curveRocker(midsole, 0.004);

  const highCollar = archetype === "bomber" ? 0.108 : 0.088;
  const upper = npcLoftRings(
    [
      { y: groundY + midH - 0.003, cz: 0.060, rx: isLoafer ? 0.044 : 0.049, rz: 0.130 },
      {
        y: groundY + 0.054,
        cz: 0.050,
        rx: isLoafer ? 0.042 : 0.047,
        rz: 0.116,
        deform: (theta, out) => {
          const dF = Math.abs(angleDiff(theta, frontAngleConst));
          if (dF < 0.72) out.y -= 0.011 * Math.cos((dF / 0.72) * Math.PI * 0.5);
        },
      },
      {
        y: groundY + highCollar - 0.014,
        cz: 0.016,
        rx: 0.044,
        rz: 0.068,
        deform: (theta, out) => {
          const dF = Math.abs(angleDiff(theta, frontAngleConst));
          if (dF < 0.45) out.y += 0.010 * Math.cos((dF / 0.45) * Math.PI * 0.5);
        },
      },
      {
        y: groundY + highCollar,
        cz: 0.002,
        rx: 0.044,
        rz: 0.051,
      },
    ],
    22,
    true,
    true,
  );

  applyNpcVertexShade(upper, (p) => {
    const soleEdge = gaussian(p.y, groundY + midH, 0.012) * 0.14;
    const tongue = gaussian(p.y, groundY + 0.066, 0.018) * gaussian(p.z, 0.075, 0.035) * 0.10;
    return 1.0 - soleEdge - tongue;
  });

  if (isLoafer) {
    // Sleek loafer vamp strap across instep
    const pennyStrap = new THREE.BoxGeometry(0.082, 0.007, 0.022);
    pennyStrap.translate(0, groundY + 0.056, 0.074);
    applyNpcVertexShade(pennyStrap, () => 1.0);
    return { outsole, midsole, upper, laces: pennyStrap };
  }

  const laceBars: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    for (const s of [-1, 1]) {
      const bar = new THREE.CylinderGeometry(0.0022, 0.0022, 0.046, 6);
      bar.rotateZ(Math.PI / 2);
      bar.rotateY(s * 0.40);
      bar.rotateX(-0.20);
      bar.translate(0, groundY + THREE.MathUtils.lerp(0.054, 0.080, t), THREE.MathUtils.lerp(0.106, 0.058, t));
      laceBars.push(bar);
    }
  }
  const laces = mergeNpcGeometries(laceBars);
  for (const g of laceBars) g.dispose();
  return { outsole, midsole, upper, laces };
}

/** 3D sculpted bags (backpack with curved shoulder straps, crossbody strap+bag, hand tote). */
export function createNpcBagParts(
  bagKind: "backpack" | "shoulder" | "tote",
): {
  bagBody: THREE.BufferGeometry;
  straps: THREE.BufferGeometry | null;
} {
  const dy = NPC_BASE.chestY;

  if (bagKind === "backpack") {
    const mainPack = new THREE.BoxGeometry(0.24, 0.34, 0.125, 6, 8, 4);
    const pPos = mainPack.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pPos.count; i++) {
      const x = pPos.getX(i);
      const y = pPos.getY(i);
      const z = pPos.getZ(i);
      const topNarrow = y > 0.06 ? 1 - (y - 0.06) * 1.4 : 1.0;
      const round = Math.max(0.7, 1 - (x * x * 4 + y * y * 1.6));
      pPos.setXYZ(i, x * topNarrow, y, z * (0.72 + 0.28 * round));
    }
    mainPack.translate(0, NPC_BASE.chestY - 0.055 - dy, -0.178);
    mainPack.computeVertexNormals();

    const frontPouch = new THREE.BoxGeometry(0.19, 0.16, 0.042, 4, 4, 2);
    frontPouch.translate(0, NPC_BASE.chestY - 0.125 - dy, -0.248);

    const handle = new THREE.TorusGeometry(0.036, 0.008, 6, 12, Math.PI);
    handle.translate(0, NPC_BASE.chestY + 0.115 - dy, -0.155);

    const bagBody = mergeNpcGeometries([mainPack, frontPouch, handle]);
    mainPack.dispose();
    frontPouch.dispose();
    handle.dispose();

    const strapParts: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1] as const) {
      strapParts.push(
        loftStrapAlongCurve(
          [
            new THREE.Vector3(side * 0.086, NPC_BASE.shoulderY - 0.01 - dy, -0.120),
            new THREE.Vector3(side * 0.112, NPC_BASE.shoulderY + 0.018 - dy, 0.014),
            new THREE.Vector3(side * 0.128, NPC_BASE.chestY + 0.01 - dy, 0.132),
            new THREE.Vector3(side * 0.156, NPC_BASE.waistY + 0.03 - dy, 0.072),
            new THREE.Vector3(side * 0.132, NPC_BASE.waistY - 0.02 - dy, -0.134),
          ],
          0.016,
          0.0050,
          14,
          6,
        ),
      );
    }
    const straps = mergeNpcGeometries(strapParts);
    for (const g of strapParts) g.dispose();
    return { bagBody, straps };
  }

  if (bagKind === "shoulder") {
    // Crossbody messenger bag resting against left hip + diagonal strap across torso
    const pouch = new THREE.BoxGeometry(0.075, 0.20, 0.24, 3, 5, 5);
    const pouchPos = pouch.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pouchPos.count; i++) {
      const x = pouchPos.getX(i);
      const y = pouchPos.getY(i);
      const z = pouchPos.getZ(i);
      // Bevel the slab so it reads as a soft leather messenger bag, not a crate.
      const u = Math.abs(x) / 0.0375;
      const v = Math.abs(y) / 0.10;
      const w = Math.abs(z) / 0.12;
      const corner = Math.max(0, u + v + w - 1.62);
      const k = 1 - Math.min(0.34, corner * 0.42);
      pouchPos.setXYZ(i, x * k, y * k, z * k);
    }
    pouch.computeVertexNormals();
    pouch.translate(0.195, NPC_BASE.hipY - 0.02 - dy, -0.02);
    const flap = new THREE.BoxGeometry(0.082, 0.12, 0.246, 2, 3, 4);
    const flapPos = flap.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < flapPos.count; i++) {
      const x = flapPos.getX(i);
      const y = flapPos.getY(i);
      const z = flapPos.getZ(i);
      const u = Math.abs(x) / 0.041;
      const w = Math.abs(z) / 0.123;
      const k = 1 - Math.min(0.26, Math.max(0, u * 0.35 + w - 0.98) * 0.5);
      flapPos.setXYZ(i, x * k, y, z * k);
    }
    flap.computeVertexNormals();
    flap.translate(0.198, NPC_BASE.hipY + 0.025 - dy, -0.02);
    const bagBody = mergeNpcGeometries([pouch, flap]);
    pouch.dispose();
    flap.dispose();

    const diagStrap = loftStrapAlongCurve(
      [
        new THREE.Vector3(0.185, NPC_BASE.hipY + 0.08 - dy, 0.07),
        new THREE.Vector3(0.04, NPC_BASE.chestY - 0.04 - dy, 0.140),
        new THREE.Vector3(-0.085, NPC_BASE.shoulderY + 0.018 - dy, 0.01),
        new THREE.Vector3(-0.02, NPC_BASE.chestY - 0.03 - dy, -0.134),
        new THREE.Vector3(0.175, NPC_BASE.hipY + 0.08 - dy, -0.08),
      ],
      0.018,
      0.005,
      18,
      6,
    );
    return { bagBody, straps: diagStrap };
  }

  // "tote": sculpted rounded leather/canvas tote held beside right hand
  const body = new THREE.BoxGeometry(0.092, 0.24, 0.22, 4, 6, 5);
  const bPos = body.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < bPos.count; i++) {
    const x = bPos.getX(i);
    const y = bPos.getY(i);
    const z = bPos.getZ(i);
    const topFlare = 1 + (y / 0.12) * 0.12;
    const round = Math.max(0.78, 1 - (x * x * 12 + z * z * 4) * 0.4);
    bPos.setXYZ(i, x * topFlare * round, y * (0.94 + 0.06 * round), z * topFlare);
  }
  body.translate(-0.046, -0.165, 0);
  body.computeVertexNormals();
  const h1 = new THREE.TorusGeometry(0.056, 0.006, 6, 14, Math.PI);
  h1.rotateY(Math.PI / 2);
  h1.translate(-0.024, -0.042, 0);
  const h2 = new THREE.TorusGeometry(0.056, 0.006, 6, 14, Math.PI);
  h2.rotateY(Math.PI / 2);
  h2.translate(-0.068, -0.042, 0);
  const bagBody = mergeNpcGeometries([body, h1, h2]);
  body.dispose();
  h1.dispose();
  h2.dispose();
  return { bagBody, straps: null };
}

export function createWristWatchParts(side: -1 | 1): {
  strap: THREE.BufferGeometry;
  bezel: THREE.BufferGeometry;
} {
  const strap = new THREE.TorusGeometry(0.032, 0.0055, 6, 16);
  strap.rotateX(Math.PI / 2);
  strap.scale(0.84, 1.0, 1.06);
  applyNpcVertexShade(strap, () => 1.0);
  const bezel = new THREE.CylinderGeometry(0.013, 0.013, 0.006, 12);
  bezel.rotateZ(Math.PI / 2);
  bezel.translate(side * 0.026, 0, 0);
  return { strap, bezel };
}

export interface NpcArchetypeCache {
  neckChestSkin: THREE.BufferGeometry;
  torso: NpcTorsoGarmentParts;
  pelvisBottom: ReturnType<typeof createNpcPelvisBottomParts>;
  legL: ReturnType<typeof createNpcLegParts>;
  legR: ReturnType<typeof createNpcLegParts>;
  armL: ReturnType<typeof createNpcArmParts>;
  armR: ReturnType<typeof createNpcArmParts>;
  footwear: ReturnType<typeof createNpcFootwearParts>;
}

export interface NpcSharedGeometries {
  headMale: THREE.BufferGeometry;
  headFemale: THREE.BufferGeometry;
  earL: THREE.BufferGeometry;
  earR: THREE.BufferGeometry;
  earrings: THREE.BufferGeometry;
  eyebrowMaleL: THREE.BufferGeometry;
  eyebrowMaleR: THREE.BufferGeometry;
  eyebrowFemaleL: THREE.BufferGeometry;
  eyebrowFemaleR: THREE.BufferGeometry;
  eyes: ReturnType<typeof createNpcEyeGeometries>;
  beard: THREE.BufferGeometry;
  handL: ReturnType<typeof createNpcHandParts>;
  handR: ReturnType<typeof createNpcHandParts>;
  handFemaleL: ReturnType<typeof createNpcHandParts>;
  handFemaleR: ReturnType<typeof createNpcHandParts>;
  watchL: ReturnType<typeof createWristWatchParts>;
  watchR: ReturnType<typeof createWristWatchParts>;
  eyewearAviators: ReturnType<typeof createNpcEyewearParts>;
  eyewearWayfarers: ReturnType<typeof createNpcEyewearParts>;
  hairMap: Map<string, ReturnType<typeof createNpcHairParts>>;
  bags: {
    backpack: ReturnType<typeof createNpcBagParts>;
    shoulder: ReturnType<typeof createNpcBagParts>;
    tote: ReturnType<typeof createNpcBagParts>;
  };
  archetypes: Map<string, NpcArchetypeCache>;
}

let cachedShared: NpcSharedGeometries | null = null;

export function getNpcSharedGeometries(): NpcSharedGeometries {
  if (cachedShared) return cachedShared;

  const hairMap = new Map<string, ReturnType<typeof createNpcHairParts>>();
  for (const hk of ["crop", "bob", "ponytail", "bald", "cap"] as const) {
    for (const fem of [false, true]) {
      hairMap.set(`${hk}:${fem ? "f" : "m"}`, createNpcHairParts(hk, fem));
    }
  }

  const archetypes = new Map<string, NpcArchetypeCache>();
  for (const arch of ["bomber", "blazer", "hoodie", "chic"] as const) {
    for (const fem of [false, true]) {
      archetypes.set(`${arch}:${fem ? "f" : "m"}`, {
        neckChestSkin: createNpcNeckChestSkinGeometry(fem, arch),
        torso: createNpcTorsoGarments(arch, fem),
        pelvisBottom: createNpcPelvisBottomParts(arch, fem),
        legL: createNpcLegParts(arch, fem, 1),
        legR: createNpcLegParts(arch, fem, -1),
        armL: createNpcArmParts(arch, fem, 1),
        armR: createNpcArmParts(arch, fem, -1),
        footwear: createNpcFootwearParts(arch),
      });
    }
  }

  cachedShared = {
    headMale: createNpcHeadGeometry(false),
    headFemale: createNpcHeadGeometry(true),
    earL: createNpcEarGeometry(1),
    earR: createNpcEarGeometry(-1),
    earrings: createNpcEarringsGeometry(),
    eyebrowMaleL: createNpcEyebrowGeometry(1, false),
    eyebrowMaleR: createNpcEyebrowGeometry(-1, false),
    eyebrowFemaleL: createNpcEyebrowGeometry(1, true),
    eyebrowFemaleR: createNpcEyebrowGeometry(-1, true),
    eyes: createNpcEyeGeometries(),
    beard: createNpcBeardGeometry(),
    handL: createNpcHandParts(1, false),
    handR: createNpcHandParts(-1, false),
    handFemaleL: createNpcHandParts(1, true),
    handFemaleR: createNpcHandParts(-1, true),
    watchL: createWristWatchParts(1),
    watchR: createWristWatchParts(-1),
    eyewearAviators: createNpcEyewearParts("aviators"),
    eyewearWayfarers: createNpcEyewearParts("wayfarers"),
    hairMap,
    bags: {
      backpack: createNpcBagParts("backpack"),
      shoulder: createNpcBagParts("shoulder"),
      tote: createNpcBagParts("tote"),
    },
    archetypes,
  };
  return cachedShared;
}
