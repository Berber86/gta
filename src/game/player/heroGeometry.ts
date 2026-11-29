import * as THREE from "three";
import { HERO_PROPORTIONS } from "./heroProportions.ts";

export interface LoftRing {
  y: number;
  cx?: number;
  cz?: number;
  rx: number;
  rz: number;
  deform?: (theta: number, out: { x: number; y: number; z: number }) => void;
}

/**
 * Builds a watertight, outward-facing lofted BufferGeometry from vertical rings.
 * Angles run from -PI/2 (back, -Z) through 0 (+X, hero left), +PI/2 (+Z, front face),
 * +PI (-X, hero right) back to +3*PI/2 (-Z), placing the UV seam cleanly at the rear.
 */
export function loftRings(
  rings: LoftRing[],
  radialSegments: number,
  capBottom = true,
  capTop = true,
): THREE.BufferGeometry {
  const cols = radialSegments + 1;
  const rows = rings.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const scratch = { x: 0, y: 0, z: 0 };

  for (let r = 0; r < rows; r++) {
    const ring = rings[r];
    const cx = ring.cx ?? 0;
    const cz = ring.cz ?? 0;
    const v = rows > 1 ? r / (rows - 1) : 0;
    for (let c = 0; c < cols; c++) {
      const u = c / radialSegments;
      const theta = -Math.PI * 0.5 + u * Math.PI * 2;
      let px = cx + ring.rx * Math.cos(theta);
      let py = ring.y;
      let pz = cz + ring.rz * Math.sin(theta);
      if (ring.deform) {
        scratch.x = px;
        scratch.y = py;
        scratch.z = pz;
        ring.deform(theta, scratch);
        px = scratch.x;
        py = scratch.y;
        pz = scratch.z;
      }
      positions.push(px, py, pz);
      uvs.push(u, v);
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < radialSegments; c++) {
      const a = r * cols + c;
      const b = (r + 1) * cols + c;
      const d = (r + 1) * cols + c + 1;
      const e = r * cols + c + 1;
      indices.push(a, b, e);
      indices.push(b, d, e);
    }
  }

  if (capBottom && rows > 0) {
    const bot = rings[0];
    const centerIdx = positions.length / 3;
    positions.push(bot.cx ?? 0, bot.y, bot.cz ?? 0);
    uvs.push(0.5, 0);
    for (let c = 0; c < radialSegments; c++) {
      indices.push(centerIdx, c, c + 1);
    }
  }

  if (capTop && rows > 0) {
    const top = rings[rows - 1];
    const centerIdx = positions.length / 3;
    positions.push(top.cx ?? 0, top.y, top.cz ?? 0);
    uvs.push(0.5, 1);
    const base = (rows - 1) * cols;
    for (let c = 0; c < radialSegments; c++) {
      indices.push(centerIdx, base + c + 1, base + c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function gaussian(x: number, center: number, width: number): number {
  const d = (x - center) / width;
  return Math.exp(-d * d);
}

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Builds a closed oval ribbon lofted along a 3D spline (used for flat tank shoulder straps).
 */
function loftStrapAlongCurve(
  points: THREE.Vector3[],
  halfWidth: number,
  halfThick: number,
  tubularSegments = 18,
  radialSegments = 12,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const worldSide = new THREE.Vector3(1, 0, 0);
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const v = i / tubularSegments;
    const pt = curve.getPointAt(v);
    const tangent = curve.getTangentAt(v).normalize();
    normal.crossVectors(tangent, worldSide).normalize();
    binormal.crossVectors(normal, tangent).normalize();

    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const a = u * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const vx = pt.x + binormal.x * halfWidth * ca + normal.x * halfThick * sa;
      const vy = pt.y + binormal.y * halfWidth * ca + normal.y * halfThick * sa;
      const vz = pt.z + binormal.z * halfWidth * ca + normal.z * halfThick * sa;
      positions.push(vx, vy, vz);
      uvs.push(u, v);
    }
  }

  const cols = radialSegments + 1;
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const d = (i + 1) * cols + j + 1;
      const e = i * cols + j + 1;
      indices.push(a, e, b, b, e, d);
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
 * Anatomically sculpted head mesh centered at local (0, 0, 0).
 * Faces +Z with brow ridge, deep eye orbits, nose bridge/tip, cheekbones, lips, strong jaw & cranium.
 */
export function createHeroHeadGeometry(): THREE.BufferGeometry {
  const { headRadiusX: rxBase, headRadiusY: ryBase, headRadiusZ: rzBase } = HERO_PROPORTIONS;
  const ringCount = 36;
  const radial = 48;
  const rings: LoftRing[] = [];
  const frontAngle = Math.PI * 0.5;

  for (let i = 0; i < ringCount; i++) {
    const t = i / (ringCount - 1);
    const phi = -Math.PI * 0.5 + t * Math.PI;
    const y = Math.sin(phi) * ryBase;
    const lat = Math.max(0.06, Math.cos(phi));

    const widthScale = t < 0.44 ? 0.86 + 0.14 * (t / 0.44) : 1.0 - 0.03 * Math.max(0, t - 0.68);
    const rx = rxBase * lat * widthScale;
    const rz = rzBase * lat * (t > 0.55 ? 1.02 : 0.95);
    const cz = t < 0.35 ? 0.013 * (1 - t / 0.35) : t > 0.72 ? -0.008 * ((t - 0.72) / 0.28) : 0;

    rings.push({
      y,
      cz,
      rx,
      rz,
      deform: (theta, out) => {
        const dFront = angleDiff(theta, frontAngle);
        const absF = Math.abs(dFront);

        // Crisp square masculine chin & jawline
        const jawT = gaussian(t, 0.23, 0.13);
        const chinForward = gaussian(t, 0.18, 0.065) * gaussian(dFront, 0, 0.30) * 0.017;
        const jawAngle = jawT * gaussian(absF, 0.92, 0.28) * 0.012;

        // Crisp upper & lower lip bow
        const upperLip = gaussian(t, 0.332, 0.022) * gaussian(dFront, 0, 0.19) * 0.0095;
        const lowerLip = gaussian(t, 0.288, 0.022) * gaussian(dFront, 0, 0.17) * 0.0085;
        const mouthCrease = -gaussian(t, 0.310, 0.010) * gaussian(dFront, 0, 0.19) * 0.0065;

        // Cheekbones
        const cheek = gaussian(t, 0.47, 0.080) * gaussian(absF, 0.56, 0.24) * 0.011;

        // Sharp sculpted nasal bridge + tip + nostril wings
        const noseBridge = gaussian(t, 0.485, 0.095) * gaussian(dFront, 0, 0.105) * 0.019;
        const noseTip = gaussian(t, 0.415, 0.038) * gaussian(dFront, 0, 0.095) * 0.016;
        const noseWings = gaussian(t, 0.40, 0.026) * gaussian(absF, 0.145, 0.065) * 0.0075;

        // Wide clean eye sockets flanking nasal bridge so eyeballs + eyelids sit unobstructed
        const eyeSocket = -gaussian(t, 0.54, 0.056) * gaussian(absF, 0.31, 0.165) * 0.017;

        // Supraorbital brow ridge
        const browRidge = gaussian(t, 0.62, 0.040) * gaussian(dFront, 0, 0.52) * 0.013;

        // Temple flatten
        const temple = -gaussian(t, 0.62, 0.12) * gaussian(absF, 1.15, 0.30) * 0.005;

        const radialAdd = chinForward + jawAngle + upperLip + lowerLip + mouthCrease + cheek + noseBridge + noseTip + noseWings + eyeSocket + browRidge + temple;
        const angleScale = Math.max(0.05, Math.hypot(out.x, out.z - cz));
        out.x += (out.x / angleScale) * radialAdd * 0.62;
        out.z += ((out.z - cz) / angleScale) * radialAdd;
      },
    });
  }

  return loftRings(rings, radial, true, true);
}

/**
 * Sculpted external ear (helix + concha silhouette), placed on +/-X head side.
 */
export function createEarGeometry(side: -1 | 1): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.022, 12, 10);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);
    x *= 0.34;
    y *= 1.38;
    const zShift = z * 0.85 + y * 0.18;
    const r = Math.hypot(y / 1.35, z / 0.85);
    if (x * side > 0 && r < 0.013) {
      x -= side * (0.013 - r) * 0.38;
    }
    pos.setXYZ(i, x, y, zShift);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createEyebrowGeometry(side: -1 | 1): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector3(side * 0.012, 0.001, 0.002),
    new THREE.Vector3(side * 0.025, 0.004, 0.003),
    new THREE.Vector3(side * 0.040, 0.002, -0.003),
    new THREE.Vector3(side * 0.049, -0.003, -0.012),
  ];
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 10, 0.0042, 6, false);
  geo.scale(1, 0.65, 0.85);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Backwards baseball/snapback cap with structured crown, forehead arch cutout,
 * snapback strap, top button, and prominent curved rear visor over the nape.
 */
export function createBackwardsCapParts(): {
  crown: THREE.BufferGeometry;
  visor: THREE.BufferGeometry;
  strap: THREE.BufferGeometry;
  button: THREE.BufferGeometry;
} {
  const { headRadiusX: rxH, headRadiusY: ryH, headRadiusZ: rzH } = HERO_PROPORTIONS;
  const crownRows = 12;
  const crownSegs = 36;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Sculpted low-profile crown hugging the head naturally without cone-head height
  for (let r = 0; r < crownRows; r++) {
    const v = r / (crownRows - 1);
    const phi = 0.14 + v * (Math.PI * 0.5 - 0.14);
    const lat = Math.max(0.04, Math.cos(phi));
    const y = Math.sin(phi) * (ryH * 1.075) + 0.004;

    for (let c = 0; c <= crownSegs; c++) {
      const u = c / crownSegs;
      const theta = -Math.PI * 0.5 + u * Math.PI * 2;
      const dFront = Math.abs(angleDiff(theta, Math.PI * 0.5));
      const cutoutLift = dFront < 0.44 ? (1 - v) * 0.036 * Math.cos((dFront / 0.44) * Math.PI * 0.5) : 0;
      const panelCrease = 1 + 0.005 * Math.cos(u * Math.PI * 12) * (1 - v * 0.5);
      const px = (rxH * 1.095) * lat * Math.cos(theta) * panelCrease;
      const pz = (rzH * 1.095) * lat * Math.sin(theta) * panelCrease - 0.004;
      positions.push(px, y + cutoutLift, pz);
      uvs.push(u, v);
    }
  }
  const cols = crownSegs + 1;
  for (let r = 0; r < crownRows - 1; r++) {
    for (let c = 0; c < crownSegs; c++) {
      const a = r * cols + c;
      const b = (r + 1) * cols + c;
      const d = (r + 1) * cols + c + 1;
      const e = r * cols + c + 1;
      indices.push(a, b, e, b, d, e);
    }
  }
  const crown = new THREE.BufferGeometry();
  crown.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  crown.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  crown.setIndex(indices);
  crown.computeVertexNormals();

  // Gently arched, subtly upturned athletic rear cap bill (-Z)
  const visorGeo = new THREE.BoxGeometry(0.148, 0.0065, 0.098, 16, 1, 10);
  const vPos = visorGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < vPos.count; i++) {
    const x = vPos.getX(i);
    const y = vPos.getY(i);
    const z = vPos.getZ(i);
    const backT = (0.049 - z) / 0.098;
    const nx = x / 0.074;
    const roundWidth = Math.sqrt(Math.max(0.24, 1 - Math.pow(backT, 2.0) * 0.72));
    const sx = x * roundWidth;
    const archY = -nx * nx * 0.012 * (0.3 + backT * 0.7) + backT * 0.011;
    const zRound = z - (1 - roundWidth) * 0.008;
    vPos.setXYZ(i, sx, y + archY, zRound);
  }
  visorGeo.translate(0, 0.032, -rzH - 0.022);
  visorGeo.computeVertexNormals();

  const strapCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.040, 0.058, rzH * 0.92),
    new THREE.Vector3(0, 0.060, rzH * 1.01),
    new THREE.Vector3(0.040, 0.058, rzH * 0.92),
  ]);
  const strap = new THREE.TubeGeometry(strapCurve, 12, 0.0038, 6, false);
  strap.computeVertexNormals();

  const button = new THREE.SphereGeometry(0.010, 12, 8);
  button.scale(1, 0.42, 1);
  button.translate(0, ryH * 1.075 + 0.006, -0.004);
  button.computeVertexNormals();

  return { crown, visor: visorGeo, strap, button };
}

/**
 * Forehead hair fringe peeking under the snapback arch + tapered sideburns & clean nape.
 */
export function createHeroHairGeometry(): THREE.BufferGeometry {
  const { headRadiusX: rxH, headRadiusZ: rzH } = HERO_PROPORTIONS;
  const rings: LoftRing[] = [
    {
      y: -0.022,
      cz: -0.008,
      rx: rxH * 0.94,
      rz: rzH * 0.935,
      deform: (theta, out) => {
        const dFront = Math.abs(angleDiff(theta, Math.PI * 0.5));
        if (dFront < 1.15) out.y += 0.095 * (1 - dFront / 1.15);
      },
    },
    {
      y: 0.022,
      cz: -0.004,
      rx: rxH * 0.985,
      rz: rzH * 0.975,
      deform: (theta, out) => {
        const dFront = Math.abs(angleDiff(theta, Math.PI * 0.5));
        if (dFront < 1.05) out.y += 0.054 * (1 - dFront / 1.05);
      },
    },
    {
      y: 0.068,
      cz: -0.002,
      rx: rxH * 0.98,
      rz: rzH * 0.98,
    },
  ];
  return loftRings(rings, 24, false, true);
}

/**
 * Continuous neck, sloped trapezius, clavicles, and upper chest/shoulder bridge.
 * Built relative to chestY so shoulder joints merge cleanly into the upper torso.
 */
export function createHeroNeckChestSkinGeometry(): THREE.BufferGeometry {
  const p = HERO_PROPORTIONS;
  const dy = p.chestY;
  const rings: LoftRing[] = [
    { y: p.chestY - 0.08 - dy, cz: 0.006, rx: 0.144, rz: 0.098 },
    { y: p.chestY + 0.02 - dy, cz: 0.006, rx: 0.156, rz: 0.098 },
    {
      y: p.shoulderY - 0.018 - dy,
      cz: 0.002,
      rx: 0.192,
      rz: 0.078,
      deform: (theta, out) => {
        const dFront = angleDiff(theta, Math.PI * 0.5);
        const notch = -gaussian(dFront, 0, 0.22) * 0.008;
        const clav = gaussian(Math.abs(dFront), 0.56, 0.28) * 0.006;
        out.z += notch + clav;
      },
    },
    {
      y: p.shoulderY + 0.014 - dy,
      cz: -0.002,
      rx: 0.134,
      rz: 0.068,
    },
    {
      y: p.neckBaseY + 0.014 - dy,
      cz: -0.002,
      rx: 0.064,
      rz: 0.062,
      deform: (theta, out) => {
        const dFront = angleDiff(theta, Math.PI * 0.5);
        out.z += gaussian(Math.abs(dFront), 0.42, 0.22) * 0.005;
      },
    },
    { y: p.headCenterY - 0.065 - dy, cz: 0.0, rx: 0.058, rz: 0.060 },
    { y: p.headCenterY - 0.015 - dy, cz: 0.002, rx: 0.056, rz: 0.058 },
  ];
  return loftRings(rings, 28, true, true);
}

/**
 * Relaxed-fit scalloped cotton tank top body + wide ribbed shoulder straps + collar trim.
 * Comfortably overlaps outside the cargo shorts waistband with zero z-fighting.
 */
export function createHeroTankTopParts(): {
  body: THREE.BufferGeometry;
  leftStrap: THREE.BufferGeometry;
  rightStrap: THREE.BufferGeometry;
  neckTrim: THREE.BufferGeometry;
} {
  const p = HERO_PROPORTIONS;
  const dy = p.chestY;
  const rings: LoftRing[] = [];
  const ringCount = 20;
  const radial = 36;

  const hemAt = (theta: number) => Math.pow(Math.abs(Math.cos(theta)), 1.7) * 0.028;

  // Inner tucked hem edge for crisp cloth thickness from below
  rings.push({
    y: p.hipY - 0.032 - dy,
    cz: 0.006,
    rx: 0.164,
    rz: 0.114,
    deform: (theta, out) => {
      out.y += hemAt(theta);
    },
  });

  for (let i = 0; i < ringCount; i++) {
    const t = i / (ringCount - 1);
    const baseY = THREE.MathUtils.lerp(p.hipY - 0.034, p.shoulderY - 0.044, t) - dy;
    const chestCurve = Math.sin(t * Math.PI * 0.5);
    const waistDip = gaussian(t, 0.42, 0.22);
    const rx = THREE.MathUtils.lerp(0.180, 0.162, chestCurve) - waistDip * 0.010;
    const rz = THREE.MathUtils.lerp(0.128, 0.104, chestCurve) - waistDip * 0.008;
    const cz = THREE.MathUtils.lerp(0.005, 0.004, t);

    rings.push({
      y: baseY,
      cz,
      rx,
      rz,
      deform: (theta, out) => {
        const dFront = Math.abs(angleDiff(theta, Math.PI * 0.5));
        const dBack = Math.abs(angleDiff(theta, -Math.PI * 0.5));
        if (t < 0.28) {
          const hemWeight = 1 - t / 0.28;
          out.y += hemWeight * hemAt(theta);
        }
        // Smooth U-neck front & back scoop and smooth underarm curve merging cleanly into straps
        if (t > 0.54) {
          const topWeight = (t - 0.54) / 0.46;
          const armCut = gaussian(Math.abs(Math.abs(theta - Math.PI * 0.5) - Math.PI * 0.5), 0, 0.50) * 0.050;
          out.y -= topWeight * armCut;
          if (dFront < 0.92) {
            out.y -= topWeight * 0.056 * Math.cos((dFront / 0.92) * Math.PI * 0.5);
          }
          if (dBack < 0.88) {
            out.y -= topWeight * 0.048 * Math.cos((dBack / 0.88) * Math.PI * 0.5);
          }
        }
        const pecs = gaussian(t, 0.78, 0.16) * gaussian(dFront, 0.36, 0.26) * 0.009;
        const drape = (1 - t * 0.55) * 0.0038 * Math.sin(theta * 7 + t * 2.2);
        const angleLen = Math.max(0.05, Math.hypot(out.x, out.z - cz));
        out.x += (out.x / angleLen) * drape;
        out.z += ((out.z - cz) / angleLen) * (drape + pecs);
      },
    });
  }

  rings.push({
    y: p.shoulderY - 0.048 - dy,
    cz: 0.003,
    rx: 0.132,
    rz: 0.086,
    deform: (theta, out) => {
      const dFront = Math.abs(angleDiff(theta, Math.PI * 0.5));
      const dBack = Math.abs(angleDiff(theta, -Math.PI * 0.5));
      const armCut = gaussian(Math.abs(Math.abs(theta - Math.PI * 0.5) - Math.PI * 0.5), 0, 0.50) * 0.050;
      out.y -= armCut;
      if (dFront < 0.92) out.y -= 0.056 * Math.cos((dFront / 0.92) * Math.PI * 0.5);
      if (dBack < 0.88) out.y -= 0.048 * Math.cos((dBack / 0.88) * Math.PI * 0.5);
    },
  });

  const body = loftRings(rings, radial, false, false);

  // Straps hug the exact clavicle/trapezius surface contour with flat cotton rib thickness
  const makeStrap = (side: -1 | 1): THREE.BufferGeometry => {
    const sx = side * 0.086;
    return loftStrapAlongCurve(
      [
        new THREE.Vector3(sx * 1.04, p.shoulderY - 0.098 - dy, 0.088),
        new THREE.Vector3(sx * 1.02, p.shoulderY - 0.046 - dy, 0.072),
        new THREE.Vector3(sx * 0.99, p.shoulderY - 0.004 - dy, 0.036),
        new THREE.Vector3(sx * 0.97, p.shoulderY + 0.007 - dy, -0.002),
        new THREE.Vector3(sx * 0.99, p.shoulderY - 0.006 - dy, -0.042),
        new THREE.Vector3(sx * 1.02, p.shoulderY - 0.048 - dy, -0.070),
        new THREE.Vector3(sx * 1.04, p.shoulderY - 0.098 - dy, -0.078),
      ],
      0.024,
      0.0048,
      20,
      12,
    );
  };

  // Ribbed U-neck binding trim seamlessly bridging front & back collar edges
  const neckFront = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.086, p.shoulderY - 0.046 - dy, 0.076),
    new THREE.Vector3(0.052, p.shoulderY - 0.088 - dy, 0.100),
    new THREE.Vector3(0.0, p.shoulderY - 0.102 - dy, 0.110),
    new THREE.Vector3(-0.052, p.shoulderY - 0.088 - dy, 0.100),
    new THREE.Vector3(-0.086, p.shoulderY - 0.046 - dy, 0.076),
  ]);
  const neckBack = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.086, p.shoulderY - 0.046 - dy, -0.068),
    new THREE.Vector3(0.050, p.shoulderY - 0.082 - dy, -0.088),
    new THREE.Vector3(0.0, p.shoulderY - 0.094 - dy, -0.095),
    new THREE.Vector3(-0.050, p.shoulderY - 0.082 - dy, -0.088),
    new THREE.Vector3(-0.086, p.shoulderY - 0.046 - dy, -0.068),
  ]);
  const frontTube = new THREE.TubeGeometry(neckFront, 16, 0.0056, 7, false);
  const backTube = new THREE.TubeGeometry(neckBack, 16, 0.0056, 7, false);
  const neckTrim = mergeGeometries([frontTube, backTube]);
  frontTube.dispose();
  backTube.dispose();
  neckTrim.computeVertexNormals();

  return {
    body,
    leftStrap: makeStrap(1),
    rightStrap: makeStrap(-1),
    neckTrim,
  };
}

/**
 * Thin silver/gold hero chain necklace proud of chest skin along the collarbones.
 */
export function createHeroNecklaceGeometry(): THREE.BufferGeometry {
  const p = HERO_PROPORTIONS;
  const dy = p.chestY;
  const curve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0, p.neckBaseY + 0.012 - dy, -0.064),
      new THREE.Vector3(0.062, p.neckBaseY + 0.002 - dy, -0.016),
      new THREE.Vector3(0.064, p.shoulderY - 0.002 - dy, 0.044),
      new THREE.Vector3(0.028, p.shoulderY - 0.042 - dy, 0.098),
      new THREE.Vector3(0, p.shoulderY - 0.062 - dy, 0.112),
      new THREE.Vector3(-0.028, p.shoulderY - 0.042 - dy, 0.098),
      new THREE.Vector3(-0.064, p.shoulderY - 0.002 - dy, 0.044),
      new THREE.Vector3(-0.062, p.neckBaseY + 0.002 - dy, -0.016),
    ],
    true,
  );
  const geo = new THREE.TubeGeometry(curve, 36, 0.0038, 7, true);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted upper arm starting at shoulder pivot (0, 0, 0) down to elbow (0, -upperArmLength, 0).
 * Rounded deltoid cap blends smoothly into shoulder without jutting above trapezius.
 */
export function createHeroUpperArmGeometry(side: -1 | 1): THREE.BufferGeometry {
  const len = HERO_PROPORTIONS.upperArmLength;
  const rings: LoftRing[] = [];
  const count = 16;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const y = THREE.MathUtils.lerp(-len - 0.022, 0.022, t);
    const topCap = t > 0.78 ? Math.sqrt(Math.max(0.45, 1 - Math.pow((t - 0.78) / 0.22, 2) * 0.55)) : 1;
    const botCap = t < 0.10 ? Math.sqrt(Math.max(0.84, 1 - Math.pow((0.10 - t) / 0.10, 2) * 0.16)) : 1;

    const delt = gaussian(t, 0.68, 0.16) * 0.010;
    const bicep = gaussian(t, 0.44, 0.20) * 0.008;
    const baseRx = THREE.MathUtils.lerp(0.0368, 0.041, Math.min(1, t * 3.5));
    const baseRz = THREE.MathUtils.lerp(0.0376, 0.044, Math.min(1, t * 3.5));
    const rx = (baseRx + delt * 0.80 + bicep * 0.42) * topCap * botCap;
    const rz = (baseRz + delt * 0.65 + bicep * 0.85) * topCap * botCap;

    rings.push({
      y,
      cx: side * (delt * 0.15 - (t > 0.46 ? (t - 0.46) * 0.078 : 0)),
      cz: bicep * 0.26,
      rx,
      rz,
    });
  }
  return loftRings(rings, 20, true, true);
}

/**
 * Sculpted forearm starting inside elbow pivot (0, 0, 0) down to wrist (0, -forearmLength, 0).
 */
export function createHeroForearmGeometry(side: -1 | 1): THREE.BufferGeometry {
  const len = HERO_PROPORTIONS.forearmLength;
  const rings: LoftRing[] = [];
  const count = 14;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const y = THREE.MathUtils.lerp(-len - 0.006, 0.024, t);
    const topCap = t > 0.88 ? Math.sqrt(Math.max(0.84, 1 - Math.pow((t - 0.88) / 0.12, 2) * 0.16)) : 1;
    const muscle = gaussian(t, 0.66, 0.22) * 0.011 * (t > 0.85 ? (1 - t) / 0.15 : 1);
    const rx = (THREE.MathUtils.lerp(0.023, 0.0362, t) + muscle * 0.44) * topCap;
    const rz = (THREE.MathUtils.lerp(0.031, 0.0368, t) + muscle * 0.60) * topCap;
    rings.push({
      y,
      cx: side * muscle * 0.14,
      cz: muscle * 0.16,
      rx,
      rz,
    });
  }
  return loftRings(rings, 18, true, true);
}

/**
 * Sculpted hand split into Palm+Thumb (wrist pivot) and 4 Fingers cluster (knuckle pivot).
 */
export function createHeroHandParts(side: -1 | 1): {
  palmAndThumb: THREE.BufferGeometry;
  fingers: THREE.BufferGeometry;
  knuckleY: number;
} {
  const palmRings: LoftRing[] = [
    { y: -0.088, cz: 0.003, rx: 0.014, rz: 0.039 },
    { y: -0.068, cz: 0.002, rx: 0.015, rz: 0.040 },
    { y: -0.035, cz: 0.001, rx: 0.016, rz: 0.036 },
    { y: 0.005, cz: 0.0, rx: 0.020, rz: 0.029 },
  ];
  const palm = loftRings(palmRings, 14, true, true);

  const thumbCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-side * 0.004, -0.022, 0.024),
    new THREE.Vector3(-side * 0.010, -0.056, 0.043),
    new THREE.Vector3(-side * 0.006, -0.089, 0.048),
  ]);
  const thumb = new THREE.TubeGeometry(thumbCurve, 10, 0.010, 8, false);
  const thumbTip = new THREE.SphereGeometry(0.0095, 8, 8);
  thumbTip.translate(-side * 0.006, -0.089, 0.048);

  const palmAndThumb = mergeGeometries([palm, thumb, thumbTip]);
  palm.dispose();
  thumb.dispose();
  thumbTip.dispose();

  const fingerSpecs = [
    { z: 0.027, len: 0.071, r: 0.0084, xBend: -side * 0.007 },
    { z: 0.009, len: 0.079, r: 0.0086, xBend: -side * 0.009 },
    { z: -0.010, len: 0.073, r: 0.0082, xBend: -side * 0.008 },
    { z: -0.027, len: 0.059, r: 0.0071, xBend: -side * 0.006 },
  ];
  const fingerGeos: THREE.BufferGeometry[] = [];
  for (const f of fingerSpecs) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.004, f.z),
      new THREE.Vector3(f.xBend * 0.55, -f.len * 0.52, f.z),
      new THREE.Vector3(f.xBend * 1.45, -f.len, f.z),
    ]);
    const tube = new THREE.TubeGeometry(curve, 8, f.r, 7, false);
    const tip = new THREE.SphereGeometry(f.r * 0.94, 7, 7);
    tip.translate(f.xBend * 1.45, -f.len, f.z);
    fingerGeos.push(tube, tip);
  }
  const fingers = mergeGeometries(fingerGeos);
  for (const g of fingerGeos) g.dispose();

  return { palmAndThumb, fingers, knuckleY: -0.082 };
}

/**
 * Chronograph watch (left wrist) & woven cord bracelets (right wrist).
 */
export function createWristAccessoryParts(side: -1 | 1): {
  strap: THREE.BufferGeometry;
  caseMetal?: THREE.BufferGeometry;
  dial?: THREE.BufferGeometry;
} {
  if (side === 1) {
    const strap = new THREE.TorusGeometry(0.028, 0.0052, 8, 20);
    strap.rotateX(Math.PI / 2);
    strap.scale(0.86, 1.35, 1.15);
    strap.computeVertexNormals();

    const bezel = new THREE.CylinderGeometry(0.016, 0.017, 0.009, 20);
    bezel.rotateZ(Math.PI / 2);
    bezel.translate(0.0245, 0, 0);

    const crown = new THREE.CylinderGeometry(0.0028, 0.0028, 0.005, 8);
    crown.rotateX(Math.PI / 2);
    crown.translate(0.0255, 0, 0.0165);

    const caseMetal = mergeGeometries([bezel, crown]);
    bezel.dispose();
    crown.dispose();

    const dial = new THREE.CylinderGeometry(0.0128, 0.0128, 0.0025, 20);
    dial.rotateZ(Math.PI / 2);
    dial.translate(0.029, 0, 0);

    return { strap, caseMetal, dial };
  }

  const b1 = new THREE.TorusGeometry(0.0285, 0.0035, 7, 18);
  b1.rotateX(Math.PI / 2);
  b1.scale(0.88, 1, 1.14);
  b1.translate(0, 0.011, 0);

  const b2 = new THREE.TorusGeometry(0.029, 0.0032, 7, 18);
  b2.rotateX(Math.PI / 2);
  b2.rotateZ(0.08);
  b2.scale(0.88, 1, 1.14);
  b2.translate(0, 0.002, 0);

  const b3 = new THREE.TorusGeometry(0.028, 0.0033, 7, 18);
  b3.rotateX(Math.PI / 2);
  b3.rotateZ(-0.07);
  b3.scale(0.88, 1, 1.14);
  b3.translate(0, -0.007, 0);

  const strap = mergeGeometries([b1, b2, b3]);
  b1.dispose();
  b2.dispose();
  b3.dispose();
  return { strap };
}

/**
 * Tailored pelvis/hip shorts waistband nested cleanly inside the scalloped tank hem.
 */
export function createCargoShortsPelvisGeometry(): THREE.BufferGeometry {
  const p = HERO_PROPORTIONS;
  const dy = p.hipY;
  const rings: LoftRing[] = [
    { y: p.hipY - 0.065 - dy, cz: -0.003, rx: 0.156, rz: 0.104 },
    { y: p.hipY + 0.010 - dy, cz: -0.002, rx: 0.162, rz: 0.108 },
    { y: p.hipY + 0.072 - dy, cz: 0.002, rx: 0.156, rz: 0.104 },
    { y: p.waistY + 0.010 - dy, cz: 0.003, rx: 0.150, rz: 0.100 },
  ];
  return loftRings(rings, 28, true, true);
}

/**
 * Tailored cargo shorts leg attached to thigh pivot with sleek chamfered 3D cargo pocket.
 */
export function createCargoShortsLegGeometry(side: -1 | 1): THREE.BufferGeometry {
  const sleeveRings: LoftRing[] = [
    { y: -0.340, cx: side * 0.002, cz: 0.002, rx: 0.076, rz: 0.082 },
  ];
  const count = 12;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const y = THREE.MathUtils.lerp(-0.350, 0.015, t);
    const cuffStep = t < 0.09 ? 1.02 : 1.0;
    // Stay generously outside thigh radius up to t=0.68 (-0.10m), then tuck inside pelvis
    const hipTuck = t > 0.68 ? ((t - 0.68) / 0.32) : 0;
    const rx = THREE.MathUtils.lerp(0.094, 0.068, hipTuck * hipTuck) * cuffStep;
    const rz = THREE.MathUtils.lerp(0.102, 0.088, hipTuck) * cuffStep;
    const cx = side * THREE.MathUtils.lerp(0.003, -0.014, hipTuck);
    sleeveRings.push({
      y,
      cx,
      cz: 0.002,
      rx,
      rz,
      deform: (theta, out) => {
        const fold = 0.0024 * Math.sin(theta * 5 + t * 2.5);
        out.x += Math.cos(theta) * fold;
        out.z += Math.sin(theta) * fold;
      },
    });
  }
  const sleeve = loftRings(sleeveRings, 22, false, true);

  // Sleek beveled cargo bellows pocket flush on mid-outer thigh (well below tank hem!)
  const pocketBody = new THREE.BoxGeometry(0.014, 0.118, 0.106, 1, 4, 4);
  pocketBody.rotateZ(-side * 0.04);
  pocketBody.translate(side * 0.095, -0.240, 0.002);

  const pocketFlap = new THREE.BoxGeometry(0.018, 0.032, 0.112);
  pocketFlap.rotateZ(side * 0.04);
  pocketFlap.translate(side * 0.098, -0.186, 0.002);

  const snap1 = new THREE.CylinderGeometry(0.0040, 0.0040, 0.005, 8);
  snap1.rotateZ(Math.PI / 2);
  snap1.translate(side * 0.108, -0.194, 0.034);

  const snap2 = new THREE.CylinderGeometry(0.0040, 0.0040, 0.005, 8);
  snap2.rotateZ(Math.PI / 2);
  snap2.translate(side * 0.108, -0.194, -0.030);

  const merged = mergeGeometries([sleeve, pocketBody, pocketFlap, snap1, snap2]);
  sleeve.dispose();
  pocketBody.dispose();
  pocketFlap.dispose();
  snap1.dispose();
  snap2.dispose();
  return merged;
}

/**
 * Lower thigh & patella knee cap extending from inside shorts (-0.24m) down to knee (-thighLength).
 */
export function createHeroThighGeometry(): THREE.BufferGeometry {
  const len = HERO_PROPORTIONS.thighLength;
  const rings: LoftRing[] = [];
  const count = 14;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const y = THREE.MathUtils.lerp(-len - 0.024, -0.24, t);
    const botCap = t < 0.12 ? Math.sqrt(Math.max(0.84, 1 - Math.pow((0.12 - t) / 0.12, 2) * 0.16)) : 1;
    const rx = THREE.MathUtils.lerp(0.0535, 0.078, t) * botCap;
    const rz = THREE.MathUtils.lerp(0.0550, 0.082, t) * botCap;
    rings.push({ y, cz: t < 0.25 ? 0.003 * (1 - t / 0.25) : 0, rx, rz });
  }
  return loftRings(rings, 20, true, true);
}

/**
 * Sculpted calf & ankle extending from knee pivot (0, 0, 0) down to ankle (0, -shinLength, 0),
 * plus ribbed white crew sock cuff.
 */
export function createHeroShinParts(): {
  skin: THREE.BufferGeometry;
  sock: THREE.BufferGeometry;
} {
  const len = HERO_PROPORTIONS.shinLength;
  const skinRings: LoftRing[] = [];
  const count = 16;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const y = THREE.MathUtils.lerp(-len + 0.03, 0.024, t);
    const topCap = t > 0.88 ? Math.sqrt(Math.max(0.84, 1 - Math.pow((t - 0.88) / 0.12, 2) * 0.16)) : 1;
    const calf = gaussian(t, 0.62, 0.20) * 0.017 * (t > 0.85 ? (1 - t) / 0.15 : 1);
    const rx = (THREE.MathUtils.lerp(0.038, 0.0525, t) + calf * 0.68) * topCap;
    const rz = (THREE.MathUtils.lerp(0.041, 0.0540, t) + calf) * topCap;
    skinRings.push({
      y,
      cz: -calf * 0.35 + (t > 0.85 ? 0.002 : 0),
      rx,
      rz,
    });
  }
  const skin = loftRings(skinRings, 20, true, true);

  const sockRings: LoftRing[] = [
    { y: -len - 0.015, rx: 0.042, rz: 0.046 },
    { y: -len + 0.032, rx: 0.042, rz: 0.045 },
    { y: -len + 0.072, rx: 0.044, rz: 0.047 },
  ];
  const sock = loftRings(sockRings, 18, true, true);
  return { skin, sock };
}

/**
 * Multi-part sculpted street sneaker centered at ankle pivot (0, 0, 0).
 */
export function createSneakerParts(): {
  outsole: THREE.BufferGeometry;
  midsole: THREE.BufferGeometry;
  upper: THREE.BufferGeometry;
  laces: THREE.BufferGeometry;
} {
  const groundY = -HERO_PROPORTIONS.ankleY;

  const outsoleRings: LoftRing[] = [
    { y: groundY, cz: 0.068, rx: 0.052, rz: 0.140 },
    { y: groundY + 0.012, cz: 0.068, rx: 0.053, rz: 0.141 },
  ];
  const outsole = loftRings(outsoleRings, 22, true, true);
  curveShoeToeRocker(outsole, groundY, 0.006);

  const midsoleRings: LoftRing[] = [
    { y: groundY + 0.011, cz: 0.068, rx: 0.053, rz: 0.140 },
    { y: groundY + 0.033, cz: 0.064, rx: 0.051, rz: 0.136 },
  ];
  const midsole = loftRings(midsoleRings, 22, true, true);
  curveShoeToeRocker(midsole, groundY, 0.004);

  const upperRings: LoftRing[] = [
    { y: groundY + 0.030, cz: 0.064, rx: 0.050, rz: 0.134 },
    {
      y: groundY + 0.056,
      cz: 0.054,
      rx: 0.048,
      rz: 0.120,
      deform: (theta, out) => {
        const dFront = Math.abs(angleDiff(theta, Math.PI * 0.5));
        if (dFront < 0.72) out.y -= 0.012 * Math.cos((dFront / 0.72) * Math.PI * 0.5);
      },
    },
    {
      y: groundY + 0.080,
      cz: 0.018,
      rx: 0.046,
      rz: 0.072,
      deform: (theta, out) => {
        const dFront = Math.abs(angleDiff(theta, Math.PI * 0.5));
        if (dFront < 0.45) out.y += 0.012 * Math.cos((dFront / 0.45) * Math.PI * 0.5);
      },
    },
    {
      y: groundY + 0.094,
      cz: 0.002,
      rx: 0.046,
      rz: 0.053,
      deform: (theta, out) => {
        const dFront = Math.abs(angleDiff(theta, Math.PI * 0.5));
        if (dFront < 0.45) out.y += 0.010 * Math.cos((dFront / 0.45) * Math.PI * 0.5);
      },
    },
  ];
  const upper = loftRings(upperRings, 22, true, true);

  const laceGeos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    const zPos = THREE.MathUtils.lerp(0.112, 0.062, t);
    const yPos = groundY + THREE.MathUtils.lerp(0.056, 0.082, t);
    const bar = new THREE.CylinderGeometry(0.0026, 0.0026, 0.046, 6);
    bar.rotateZ(Math.PI / 2);
    bar.rotateY(i % 2 === 0 ? 0.24 : -0.24);
    bar.translate(0, yPos, zPos);
    laceGeos.push(bar);
  }
  const laces = mergeGeometries(laceGeos);
  for (const g of laceGeos) g.dispose();

  return { outsole, midsole, upper, laces };
}

function curveShoeToeRocker(geo: THREE.BufferGeometry, groundY: number, lift: number): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    if (z > 0.155) {
      const t = Math.min(1, (z - 0.155) / 0.055);
      pos.setY(i, pos.getY(i) + t * t * lift);
    } else if (pos.getY(i) < groundY + 0.002) {
      pos.setY(i, groundY);
    }
  }
  geo.computeVertexNormals();
}

export function mergeGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let vertOffset = 0;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (const g of geos) {
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = g.attributes.position as THREE.BufferAttribute;
    const norm = g.attributes.normal as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute | undefined;

    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
      if (uv) uvs.push(uv.getX(i), uv.getY(i));
      else uvs.push(0, 0);
    }

    if (g.index) {
      const idx = g.index;
      for (let i = 0; i < idx.count; i++) {
        indices.push(idx.getX(i) + vertOffset);
      }
    } else {
      for (let i = 0; i < pos.count; i++) {
        indices.push(i + vertOffset);
      }
    }
    vertOffset += pos.count;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  out.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  out.setIndex(indices);
  return out;
}
