import * as THREE from "three";
import { HERO_PROPORTIONS } from "./heroProportions.ts";
import {
  buildSculptedHeroHairGeometry,
  buildSculptedHeroHeadGeometry,
  evalHeroHeadSdf,
  shrinkWrapToSkull,
} from "./heroSculpt.ts";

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
 * Uses implicit SDF + Surface Nets with deep eye sockets, brow ridge, sculpted nose/nostrils,
 * lips, square jaw, carved ears, upper neck, and vertex-colored facial realism.
 */
export function createHeroHeadGeometry(): THREE.BufferGeometry {
  return buildSculptedHeroHeadGeometry();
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
 * Backwards baseball/snapback cap fitted snugly & realistically over cranium:
 * low natural crown profile, flush woven strap inside compact keyhole cutout,
 * and a wide gently curved baseball visor sloping over the nape.
 */
export function createBackwardsCapParts(): {
  crown: THREE.BufferGeometry;
  visor: THREE.BufferGeometry;
  strap: THREE.BufferGeometry;
  button: THREE.BufferGeometry;
} {
  const crownRows = 14;
  const crownSegs = 40;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const rxCap = 0.0835;
  const ryCap = 0.0965;
  const rzCap = 0.1075;
  const cyCap = 0.022;
  const czCap = -0.008;
  const tmp = new THREE.Vector3();

  for (let r = 0; r < crownRows; r++) {
    const v = r / (crownRows - 1);
    const phi = 0.075 + v * (Math.PI * 0.5 - 0.075);
    const lat = Math.max(0.03, Math.cos(phi));
    const yBase = cyCap + Math.sin(phi) * ryCap;

    for (let c = 0; c <= crownSegs; c++) {
      const u = c / crownSegs;
      const theta = -Math.PI * 0.5 + u * Math.PI * 2;
      const dFront = Math.abs(angleDiff(theta, Math.PI * 0.5));
      const arch = dFront < 0.42 ? (1 - v) * 0.014 * Math.cos((dFront / 0.42) * Math.PI * 0.5) : 0;
      const sideTrim = Math.abs(Math.cos(theta)) * (1 - v) * 0.003;
      const panelCrease = 1 + 0.004 * Math.cos(u * Math.PI * 12) * (1 - v * 0.55);
      tmp.set(
        rxCap * lat * Math.cos(theta) * panelCrease,
        yBase + arch + sideTrim,
        czCap + rzCap * lat * Math.sin(theta) * panelCrease,
      );
      shrinkWrapToSkull(tmp, 0.0045);
      positions.push(tmp.x, tmp.y, tmp.z);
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

  // Wide full-bodied curved baseball visor growing cleanly out of the rear crown rim (-Z)
  const visorGeo = new THREE.BoxGeometry(0.166, 0.0086, 0.124, 16, 1, 10);
  const vPos = visorGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < vPos.count; i++) {
    const x = vPos.getX(i);
    const y = vPos.getY(i);
    const z = vPos.getZ(i);
    const backT = (0.062 - z) / 0.124;
    const nx = x / 0.083;
    const roundWidth = Math.sqrt(Math.max(0.76, 1 - Math.pow(backT, 2.2) * 0.22));
    const sx = x * roundWidth;
    const archY = -nx * nx * 0.016 * (0.30 + backT * 0.70) - backT * 0.016;
    const zRound = z - (1 - roundWidth) * 0.004;
    vPos.setXYZ(i, sx, y + archY, zRound);
  }
  visorGeo.translate(0, cyCap + 0.015, czCap - rzCap - 0.012);
  visorGeo.computeVertexNormals();

  // Flush flat woven strap tucked cleanly inside the front keyhole arch
  const strapPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 10; i++) {
    const theta = THREE.MathUtils.lerp(Math.PI * 0.5 - 0.40, Math.PI * 0.5 + 0.40, i / 10);
    const phi = 0.095;
    const lat = Math.cos(phi);
    const pt = new THREE.Vector3(
      rxCap * 1.01 * lat * Math.cos(theta),
      cyCap + Math.sin(phi) * ryCap + 0.005,
      czCap + rzCap * 1.01 * lat * Math.sin(theta),
    );
    shrinkWrapToSkull(pt, 0.0055);
    strapPts.push(pt);
  }
  const strap = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strapPts), 14, 0.0026, 7, false);
  strap.scale(1, 1.85, 0.65);
  strap.computeVertexNormals();

  const button = new THREE.SphereGeometry(0.0095, 12, 8);
  button.scale(1, 0.42, 1);
  button.translate(0, cyCap + ryCap + 0.001, czCap);
  button.computeVertexNormals();

  return { crown, visor: visorGeo, strap, button };
}

/**
 * Close-cropped buzz-cut sideburns and nape taper strictly underneath the cap.
 */
export function createHeroHairGeometry(): THREE.BufferGeometry {
  return buildSculptedHeroHairGeometry();
}

/**
 * Shared upper-torso surface sampler so neckChestSkin and tank straps never collide or bury straps inside shoulders!
 */
function sampleChestSurfaceAt(yWorld: number, theta: number): { x: number; y: number; z: number } {
  const p = HERO_PROPORTIONS;
  const t = Math.max(0, Math.min(1, (yWorld - (p.shoulderY - 0.075)) / 0.115));
  const rx = THREE.MathUtils.lerp(0.150, 0.136, Math.pow(t, 1.3));
  const rz = THREE.MathUtils.lerp(0.090, 0.072, Math.pow(t, 1.1));
  const cz = THREE.MathUtils.lerp(0.003, 0.000, t);
  const dFront = angleDiff(theta, Math.PI * 0.5);
  const absF = Math.abs(dFront);
  const upperPec = (1 - t) * gaussian(absF, 0.30, 0.22) * 0.014;
  const clav = gaussian(t, 0.62, 0.25) * gaussian(absF, 0.40, 0.24) * 0.009;
  const notch = -gaussian(absF, 0, 0.16) * 0.007;
  return {
    x: rx * Math.cos(theta),
    y: yWorld - p.chestY,
    z: cz + rz * Math.sin(theta) + upperPec + clav + notch,
  };
}

/**
 * Muscular athletic neck, balanced trapezius, clavicles, and upper chest core.
 * Strictly recessed inside the tank top & straps everywhere under cloth so straps ride proud on top.
 */
export function createHeroNeckChestSkinGeometry(): THREE.BufferGeometry {
  const p = HERO_PROPORTIONS;
  const dy = p.chestY;
  const rings: LoftRing[] = [
    // Deep recessed torso core beneath the tank top (guaranteed >= 22mm inside cloth)
    { y: p.chestY - 0.08 - dy, cz: 0.004, rx: 0.120, rz: 0.074 },
    { y: p.chestY + 0.012 - dy, cz: 0.004, rx: 0.128, rz: 0.078 },
    // Exposed upper chest & shoulder shelf smoothly feeding into deltoid overlap
    {
      y: p.shoulderY - 0.048 - dy,
      cz: 0.003,
      rx: 0.148,
      rz: 0.088,
      deform: (theta, out) => {
        const dFront = angleDiff(theta, Math.PI * 0.5);
        const absF = Math.abs(dFront);
        const upperPec = gaussian(absF, 0.28, 0.20) * 0.014;
        const notch = -gaussian(absF, 0, 0.15) * 0.007;
        // Gently depress zone directly under tank straps so straps never sink into trapezius
        const underFrontStrap = gaussian(absF, 0.85, 0.20) * 0.007;
        const underBackStrap = gaussian(Math.abs(angleDiff(theta, -Math.PI * 0.5)), 0.85, 0.20) * 0.007;
        out.z += upperPec + notch - underFrontStrap + underBackStrap;
      },
    },
    {
      y: p.shoulderY - 0.008 - dy,
      cz: 0.001,
      rx: 0.142,
      rz: 0.074,
      deform: (theta, out) => {
        const dFront = angleDiff(theta, Math.PI * 0.5);
        const absF = Math.abs(dFront);
        const clav = gaussian(absF, 0.40, 0.24) * 0.009;
        const notch = -gaussian(absF, 0, 0.15) * 0.007;
        out.z += clav + notch;
      },
    },
    // Clean trapezius flare starting below the cylindrical neck
    {
      y: p.neckBaseY - 0.026 - dy,
      cz: -0.001,
      rx: 0.084,
      rz: 0.062,
    },
    // Upright cylindrical athletic neck matching head neck seam smoothly
    {
      y: p.neckBaseY - 0.002 - dy,
      cz: -0.001,
      rx: 0.058,
      rz: 0.057,
      deform: (theta, out) => {
        const dFront = angleDiff(theta, Math.PI * 0.5);
        out.z += gaussian(Math.abs(dFront), 0.38, 0.18) * 0.003;
      },
    },
    { y: p.headCenterY - 0.074 - dy, cz: 0.000, rx: 0.057, rz: 0.056 },
    { y: p.headCenterY - 0.022 - dy, cz: 0.002, rx: 0.056, rz: 0.055 },
  ];
  return loftRings(rings, 24, true, true);
}

/**
 * Tailored relaxed-fit ribbed cotton tank top:
 * continuous chest/waist drape with sculpted cotton folds, hem thickness,
 * wide straps explicitly offset ABOVE the upper-chest & trapezius skin surface (zero sinking!),
 * and smooth U-neck/armhole binding trim.
 */
export function createHeroTankTopParts(): {
  body: THREE.BufferGeometry;
  leftStrap: THREE.BufferGeometry;
  rightStrap: THREE.BufferGeometry;
  neckTrim: THREE.BufferGeometry;
  hemRoll: THREE.BufferGeometry;
} {
  const p = HERO_PROPORTIONS;
  const dy = p.chestY;
  const rings: LoftRing[] = [];
  const ringCount = 14;
  const radial = 28;

  const hemAt = (theta: number) => Math.pow(Math.abs(Math.cos(theta)), 1.6) * 0.008;

  const rimCurveAt = (theta: number): number => {
    const frontCenter = Math.abs(angleDiff(theta, Math.PI * 0.5));
    const backCenter = Math.abs(angleDiff(theta, -Math.PI * 0.5));
    const armL = Math.abs(angleDiff(theta, 0));
    const armR = Math.abs(angleDiff(theta, Math.PI));
    const uNeck = gaussian(frontCenter, 0, 0.50) * 0.052;
    const backNeck = gaussian(backCenter, 0, 0.52) * 0.044;
    const armScoop = (gaussian(armL, 0, 0.70) + gaussian(armR, 0, 0.70)) * 0.046;
    return uNeck + backNeck + armScoop;
  };

  const torsoRxAt = (t: number) => {
    // Athletic tank: cinched waist, pec volume, slight hem flare — never a cylinder
    const chest = gaussian(t, 0.70, 0.18) * 0.028;
    const waist = gaussian(t, 0.32, 0.16) * 0.012;
    const hemFlare = gaussian(t, 0.05, 0.10) * 0.010;
    return 0.152 + chest - waist + hemFlare - t * 0.004;
  };
  const torsoRzAt = (t: number) => {
    const pecs = gaussian(t, 0.72, 0.16) * 0.030;
    const waist = gaussian(t, 0.32, 0.16) * 0.010;
    return 0.096 + pecs - waist - t * 0.002;
  };
  const torsoCzAt = (t: number) => THREE.MathUtils.lerp(0.008, 0.004, t);

  rings.push({
    y: p.hipY - 0.044 - dy,
    cz: 0.006,
    rx: 0.156,
    rz: 0.106,
    deform: (theta, out) => {
      out.y += hemAt(theta) * 0.65;
    },
  });

  for (let i = 0; i < ringCount; i++) {
    const t = i / (ringCount - 1);
    const baseY = THREE.MathUtils.lerp(p.hipY - 0.056, p.shoulderY - 0.054, t) - dy;
    const rx = torsoRxAt(t);
    const rz = torsoRzAt(t);
    const cz = torsoCzAt(t);

    rings.push({
      y: baseY,
      cz,
      rx,
      rz,
      deform: (theta, out) => {
        const dFront = Math.abs(angleDiff(theta, Math.PI * 0.5));
        if (t < 0.26) {
          out.y += (1 - t / 0.26) * hemAt(theta);
        }
        if (t > 0.42) {
          const topWeight = Math.pow((t - 0.42) / 0.58, 1.25);
          out.y -= topWeight * rimCurveAt(theta);
        }
        const pecs = gaussian(t, 0.76, 0.17) * gaussian(dFront, 0.34, 0.24) * 0.020;
        // Asymmetric cloth: real jerseys don't mirror. Bias folds so the left hangs differently.
        const diagFoldA = Math.sin(theta * 4.2 + t * 6.2 + 0.65) * 0.0160 * (1 - t * 0.22);
        const diagFoldB = Math.sin(theta * 7.4 - t * 4.0 - 0.4) * 0.0090 * Math.max(0, 1 - Math.abs(t - 0.38) * 1.2);
        const sideBias = Math.sin(theta + 0.55) * 0.007 * (1 - t);
        const waistPuckers = gaussian(t, 0.24, 0.18) * Math.cos(theta * 3.0 + 0.4) * 0.010;
        const gravityDrape = (1 - t) * 0.0080 * (0.40 + 0.60 * Math.cos(theta * 2 + 0.35));
        const drape = diagFoldA + diagFoldB + waistPuckers + gravityDrape + sideBias;
        const angleLen = Math.max(0.05, Math.hypot(out.x, out.z - cz));
        out.x += (out.x / angleLen) * drape;
        out.z += ((out.z - cz) / angleLen) * (drape + pecs);
      },
    });
  }

  const body = loftRings(rings, radial, false, false);

  const bPos = body.attributes.position as THREE.BufferAttribute;
  const bCol = new Float32Array(bPos.count * 3);
  for (let i = 0; i < bPos.count; i++) {
    const vx = bPos.getX(i);
    const vy = bPos.getY(i);
    const vz = bPos.getZ(i);
    const theta = Math.atan2(vz - 0.004, vx);
    const tApprox = Math.max(0, Math.min(1, (vy + dy - (p.hipY - 0.048)) / (p.shoulderY - 0.054 - (p.hipY - 0.048))));
    const foldWave = Math.sin(theta * 5.0 + tApprox * 5.5) * 0.65 + Math.sin(theta * 9.0 - tApprox * 3.8) * 0.35;
    const foldShade = 0.94 + 0.06 * foldWave - 0.07 * Math.max(0, 0.22 - tApprox);
    const lin = Math.pow(Math.max(0.55, Math.min(1.0, foldShade)), 2.2);
    bCol[i * 3] = lin;
    bCol[i * 3 + 1] = lin;
    bCol[i * 3 + 2] = lin;
  }
  body.setAttribute("color", new THREE.BufferAttribute(bCol, 3));

  // Straps broaden smoothly downward to swallow tank corner peaks cleanly with zero notched step
  const makeStrap = (side: -1 | 1): THREE.BufferGeometry => {
    const thFront = side > 0 ? 0.90 : Math.PI - 0.90;
    const thBack = side > 0 ? -0.90 : -Math.PI + 0.90;
    const fJoin = {
      x: torsoRxAt(1) * Math.cos(thFront),
      y: p.shoulderY - 0.054 - rimCurveAt(thFront) - dy,
      z: torsoCzAt(1) + torsoRzAt(1) * Math.sin(thFront),
    };
    const bJoin = {
      x: torsoRxAt(1) * Math.cos(thBack),
      y: p.shoulderY - 0.054 - rimCurveAt(thBack) - dy,
      z: torsoCzAt(1) + torsoRzAt(1) * Math.sin(thBack),
    };

    const fUpper = sampleChestSurfaceAt(p.shoulderY - 0.014, side > 0 ? 0.82 : Math.PI - 0.82);
    const bUpper = sampleChestSurfaceAt(p.shoulderY - 0.016, side > 0 ? -0.82 : -Math.PI + 0.82);

    const strap = loftStrapAlongCurve(
      [
        new THREE.Vector3(fJoin.x * 0.98, fJoin.y - 0.040, fJoin.z - 0.006),
        new THREE.Vector3(fJoin.x * 0.99, fJoin.y - 0.004, fJoin.z + 0.001),
        new THREE.Vector3(fUpper.x * 0.98, fUpper.y + 0.004, fUpper.z + 0.012),
        new THREE.Vector3(side * 0.084, p.shoulderY + 0.002 - dy, 0.002),
        new THREE.Vector3(bUpper.x * 0.98, bUpper.y + 0.004, bUpper.z - 0.012),
        new THREE.Vector3(bJoin.x * 0.99, bJoin.y - 0.004, bJoin.z - 0.001),
        new THREE.Vector3(bJoin.x * 0.98, bJoin.y - 0.040, bJoin.z + 0.006),
      ],
      0.021,
      0.0038,
      20,
      8,
    );
    const sPos = strap.attributes.position as THREE.BufferAttribute;
    const sUv = strap.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < sPos.count; i++) {
      const v = sUv.getY(i);
      const endFlare = Math.max(0, 1 - Math.min(v / 0.24, (1 - v) / 0.24));
      if (endFlare > 0) {
        const s = endFlare * endFlare;
        const x = sPos.getX(i);
        const z = sPos.getZ(i);
        // Widen gently outward along strap base & feather inward into chest cloth so join is invisible
        sPos.setX(i, x + Math.sign(x - side * 0.088) * 0.010 * s);
        sPos.setZ(i, z * (1 - 0.14 * s));
      }
    }
    strap.computeVertexNormals();
    return strap;
  };

  const pointOnTopRim = (theta: number) =>
    new THREE.Vector3(
      torsoRxAt(1) * Math.cos(theta),
      p.shoulderY - 0.054 - rimCurveAt(theta) - dy,
      torsoCzAt(1) + torsoRzAt(1) * Math.sin(theta),
    );

  const frontNeckPts: THREE.Vector3[] = [];
  const backNeckPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const u = i / 12;
    frontNeckPts.push(pointOnTopRim(THREE.MathUtils.lerp(1.16, Math.PI - 1.16, u)));
    backNeckPts.push(pointOnTopRim(THREE.MathUtils.lerp(-1.16, -Math.PI + 1.16, u)));
  }

  const trimParts = [
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(frontNeckPts), 14, 0.0028, 6, false),
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(backNeckPts), 14, 0.0028, 6, false),
  ];
  const neckTrim = mergeGeometries(trimParts);
  for (const part of trimParts) part.dispose();
  neckTrim.computeVertexNormals();

  const hemRoll = loftRings(
    [
      { y: p.hipY - 0.052 - dy, cz: 0.006, rx: 0.161, rz: 0.111 },
      { y: p.hipY - 0.036 - dy, cz: 0.006, rx: 0.164, rz: 0.114 },
    ],
    24,
    true,
    true,
  );

  return {
    body,
    leftStrap: makeStrap(1),
    rightStrap: makeStrap(-1),
    neckTrim,
    hemRoll,
  };
}

/**
 * Gold hero chain necklace draped naturally over the upper chest strictly ABOVE the tank U-neck.
 */
export function createHeroNecklaceGeometry(): THREE.BufferGeometry {
  const p = HERO_PROPORTIONS;
  const dy = p.chestY;
  const curve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0, p.neckBaseY - 0.002 - dy, -0.062),
      new THREE.Vector3(0.060, p.neckBaseY - 0.014 - dy, -0.010),
      new THREE.Vector3(0.062, p.shoulderY - 0.010 - dy, 0.052),
      new THREE.Vector3(0.028, p.shoulderY - 0.040 - dy, 0.094),
      new THREE.Vector3(0, p.shoulderY - 0.056 - dy, 0.101),
      new THREE.Vector3(-0.028, p.shoulderY - 0.040 - dy, 0.094),
      new THREE.Vector3(-0.062, p.shoulderY - 0.010 - dy, 0.052),
      new THREE.Vector3(-0.060, p.neckBaseY - 0.014 - dy, -0.010),
    ],
    true,
  );
  const geo = new THREE.TubeGeometry(curve, 28, 0.0038, 6, true);
  geo.computeVertexNormals();
  return geo;
}

function hash1(i: number): number {
  const h = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return h - Math.floor(h);
}

/**
 * Short 3-day stubble fibers sitting on the jaw SDF so close-ups show hair, not a painted stain.
 */
export function createHeroStubbleGeometry(): THREE.BufferGeometry {
  const fibers: THREE.BufferGeometry[] = [];
  let i = 0;
  for (let ix = -5; ix <= 5; ix++) {
    for (let iy = 0; iy < 6; iy++) {
      i++;
      const x = ix * 0.011 + (hash1(i) - 0.5) * 0.004;
      const y = -0.040 - iy * 0.0085;
      const z = 0.055 + (1 - Math.abs(ix) / 5) * 0.042 + (hash1(i * 2) - 0.5) * 0.01;
      const p = new THREE.Vector3(x, y, z);
      const d = evalHeroHeadSdf(p);
      if (d > 0.018 || d < -0.012) continue;
      shrinkWrapToSkull(p, 0.0009);
      const len = 0.0034 + hash1(i * 9.2) * 0.0026;
      const dir = new THREE.Vector3(p.x * 0.12, 0.42 + hash1(i) * 0.35, p.z * 0.1).normalize();
      const tip = p.clone().addScaledVector(dir, len);
      fibers.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p, tip]), 2, 0.00052, 3, false));
    }
  }
  const merged = mergeGeometries(fibers.length ? fibers : [new THREE.SphereGeometry(0.002, 6, 6)]);
  for (const f of fibers) f.dispose();
  return merged;
}

/**
 * Temple-to-nape hair locks that break the helmet silhouette of the cap.
 */
export function createHeroHairLockGeometry(side: -1 | 1): THREE.BufferGeometry {
  const locks: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 4; k++) {
    const y0 = 0.018 - k * 0.012;
    const z0 = -0.012 - k * 0.008;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * (0.072 + k * 0.004), y0 + 0.022, z0 + 0.018),
      new THREE.Vector3(side * (0.078 + k * 0.003), y0, z0),
      new THREE.Vector3(side * (0.070 + k * 0.002), y0 - 0.028, z0 - 0.016),
    ]);
    locks.push(new THREE.TubeGeometry(curve, 6, 0.0055 - k * 0.0006, 5, false));
  }
  const merged = mergeGeometries(locks);
  for (const g of locks) g.dispose();
  return merged;
}

/** Thin wet lip strip along the mouth crease. */
export function createHeroLipGlossGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.022, -0.057, 0.092),
    new THREE.Vector3(-0.010, -0.0555, 0.102),
    new THREE.Vector3(0, -0.055, 0.105),
    new THREE.Vector3(0.010, -0.0555, 0.102),
    new THREE.Vector3(0.022, -0.057, 0.092),
  ]);
  const geo = new THREE.TubeGeometry(curve, 12, 0.0022, 5, false);
  geo.computeVertexNormals();
  return geo;
}

/** Superficial forearm veins — they catch raking sunset light on bare arms. */
export function createHeroForearmVeinGeometry(side: -1 | 1): THREE.BufferGeometry {
  const len = HERO_PROPORTIONS.forearmLength;
  const a = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.004, -0.04, 0.032),
    new THREE.Vector3(side * 0.006, -len * 0.45, 0.030),
    new THREE.Vector3(side * 0.003, -len * 0.88, 0.018),
  ]);
  const b = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * -0.008, -0.06, 0.028),
    new THREE.Vector3(side * -0.004, -len * 0.55, 0.026),
    new THREE.Vector3(side * -0.002, -len * 0.92, 0.014),
  ]);
  const ga = new THREE.TubeGeometry(a, 6, 0.00115, 4, false);
  const gb = new THREE.TubeGeometry(b, 6, 0.00095, 4, false);
  const merged = mergeGeometries([ga, gb]);
  ga.dispose();
  gb.dispose();
  return merged;
}

/**
 * Sculpted upper arm starting inside the torso deltoid pocket down to elbow (0, -upperArmLength, 0).
 * Deltoid cap tucks deeply inward into upper chest so shoulders never look detached or floating.
 */
export function createHeroUpperArmGeometry(side: -1 | 1): THREE.BufferGeometry {
  const len = HERO_PROPORTIONS.upperArmLength;
  const rings: LoftRing[] = [];
  const count = 14;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const y = THREE.MathUtils.lerp(-len - 0.024, 0.032, t);
    const topCap = t > 0.80 ? Math.sqrt(Math.max(0.56, 1 - Math.pow((t - 0.80) / 0.20, 2) * 0.44)) : 1;
    const botCap = t < 0.06 ? 0.94 : 1;

    const delt = gaussian(t, 0.80, 0.20) * 0.034;
    const bicep = gaussian(t, 0.40, 0.18) * 0.022;
    const tricep = gaussian(t, 0.50, 0.16) * 0.014;
    const elbow = gaussian(t, 0.05, 0.08) * 0.007;
    const baseRx = THREE.MathUtils.lerp(0.038, 0.050, Math.min(1, t * 2.8));
    const baseRz = THREE.MathUtils.lerp(0.039, 0.052, Math.min(1, t * 2.8));
    const rx = (baseRx + delt * 0.92 + bicep * 0.38 + elbow) * topCap * botCap;
    const rz = (baseRz + delt * 0.72 + bicep * 0.95 + tricep) * topCap * botCap;

    // Pull upper deltoid strongly inward toward torso chest/clavicle to eliminate arm-socket gap
    const inwardShoulder = t > 0.56 ? Math.pow((t - 0.56) / 0.44, 1.3) * 0.046 : 0;
    rings.push({
      y,
      cx: side * (delt * 0.08 - inwardShoulder),
      cz: bicep * 0.28,
      rx,
      rz,
    });
  }
  // Open elbow end buried inside forearm overlap so normals never tilt downward into a dark seam
  return loftRings(rings, 20, false, true);
}

/**
 * Sculpted forearm starting seamlessly inside elbow pivot (0, 0, 0) down to wrist (0, -forearmLength, 0).
 */
export function createHeroForearmGeometry(side: -1 | 1): THREE.BufferGeometry {
  const len = HERO_PROPORTIONS.forearmLength;
  const rings: LoftRing[] = [];
  const count = 14;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const y = THREE.MathUtils.lerp(-len - 0.008, 0.026, t);
    const topCap = t > 0.90 ? 0.93 : 1;
    const muscle = gaussian(t, 0.64, 0.20) * 0.018 * (t > 0.85 ? (1 - t) / 0.15 : 1);
    const wristTaper = t < 0.18 ? 0.82 + t * 1.0 : 1;
    const rx = (THREE.MathUtils.lerp(0.022, 0.040, t) + muscle * 0.42) * topCap * wristTaper;
    const rz = (THREE.MathUtils.lerp(0.028, 0.042, t) + muscle * 0.70) * topCap * wristTaper;
    rings.push({
      y,
      cx: side * muscle * 0.14,
      cz: muscle * 0.16,
      rx,
      rz,
    });
  }
  return loftRings(rings, 20, true, false);
}

/**
 * Articulated 5-finger hand split into Palm+Thumb+Knuckles (wrist pivot) and 4 Fingers (knuckle pivot).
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
    { y: 0.006, cz: 0.0, rx: 0.021, rz: 0.030 },
  ];
  const palm = loftRings(palmRings, 12, true, true);

  // Subtle anatomical knuckle ridge across dorsal palm edge
  const knuckleGeos: THREE.BufferGeometry[] = [palm];
  for (const kz of [0.027, 0.009, -0.010, -0.027]) {
    const k = new THREE.SphereGeometry(0.0095, 6, 6);
    k.translate(-side * 0.006, -0.082, kz);
    knuckleGeos.push(k);
  }

  const thumbCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-side * 0.004, -0.022, 0.024),
    new THREE.Vector3(-side * 0.011, -0.056, 0.044),
    new THREE.Vector3(-side * 0.006, -0.090, 0.048),
  ]);
  const thumb = new THREE.TubeGeometry(thumbCurve, 8, 0.0102, 7, false);
  const thumbTip = new THREE.SphereGeometry(0.0096, 7, 7);
  thumbTip.translate(-side * 0.006, -0.090, 0.048);
  knuckleGeos.push(thumb, thumbTip);

  const palmAndThumb = mergeGeometries(knuckleGeos);
  for (const g of knuckleGeos) g.dispose();

  const fingerSpecs = [
    { z: 0.027, len: 0.072, r: 0.0085, xBend: -side * 0.008 },
    { z: 0.009, len: 0.080, r: 0.0087, xBend: -side * 0.010 },
    { z: -0.010, len: 0.074, r: 0.0083, xBend: -side * 0.009 },
    { z: -0.027, len: 0.060, r: 0.0072, xBend: -side * 0.007 },
  ];
  const fingerGeos: THREE.BufferGeometry[] = [];
  for (const f of fingerSpecs) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.004, f.z),
      new THREE.Vector3(f.xBend * 0.60, -f.len * 0.52, f.z),
      new THREE.Vector3(f.xBend * 1.55, -f.len, f.z),
    ]);
    const tube = new THREE.TubeGeometry(curve, 6, f.r, 6, false);
    const tip = new THREE.SphereGeometry(f.r * 0.94, 6, 6);
    tip.translate(f.xBend * 1.55, -f.len, f.z);
    const nail = new THREE.BoxGeometry(f.r * 1.15, 0.0042, f.r * 0.85);
    nail.translate(f.xBend * 1.45, -f.len + 0.006, f.z - side * 0.001);
    fingerGeos.push(tube, tip, nail);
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
 * Woven/leather belt & metallic buckle perched neatly at shorts waistband beneath tank hem.
 */
export function createShortsBeltParts(): {
  belt: THREE.BufferGeometry;
  buckle: THREE.BufferGeometry;
} {
  const p = HERO_PROPORTIONS;
  const dy = p.hipY;
  const belt = loftRings(
    [
      { y: p.waistY - 0.026 - dy, cz: 0.003, rx: 0.157, rz: 0.106 },
      { y: p.waistY + 0.004 - dy, cz: 0.003, rx: 0.156, rz: 0.105 },
    ],
    22,
    true,
    true,
  );
  const buckle = new THREE.BoxGeometry(0.038, 0.028, 0.012);
  buckle.translate(0, p.waistY - 0.011 - dy, 0.109);
  return { belt, buckle };
}

/**
 * Tailored pelvis/hip cargo shorts waistband nested cleanly inside the scalloped tank hem.
 */
export function createCargoShortsPelvisGeometry(): THREE.BufferGeometry {
  const p = HERO_PROPORTIONS;
  const dy = p.hipY;
  const rings: LoftRing[] = [
    { y: p.hipY - 0.068 - dy, cz: -0.003, rx: 0.160, rz: 0.106 },
    { y: p.hipY + 0.010 - dy, cz: -0.002, rx: 0.165, rz: 0.110 },
    { y: p.hipY + 0.074 - dy, cz: 0.002, rx: 0.158, rz: 0.106 },
    { y: p.waistY + 0.012 - dy, cz: 0.003, rx: 0.152, rz: 0.102 },
  ];
  const core = loftRings(rings, 22, true, true);
  const flyPlacket = new THREE.BoxGeometry(0.026, 0.110, 0.010);
  flyPlacket.translate(0.006, p.hipY + 0.016 - dy, 0.104);
  const merged = mergeGeometries([core, flyPlacket]);
  core.dispose();
  flyPlacket.dispose();
  return merged;
}

/**
 * Relaxed-fit knee-skimming cargo shorts leg with fabric folds & chamfered 3D bellows pocket.
 */
export function createCargoShortsLegGeometry(side: -1 | 1): THREE.BufferGeometry {
  const sleeveRings: LoftRing[] = [
    { y: -0.365, cx: side * 0.002, cz: 0.002, rx: 0.082, rz: 0.086 },
  ];
  const count = 10;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const y = THREE.MathUtils.lerp(-0.378, 0.018, t);
    const cuffStep = t < 0.10 ? 1.025 : 1.0;
    const hipTuck = t > 0.68 ? ((t - 0.68) / 0.32) : 0;
    // Relaxed casual street fit (~10% roomier than tight thigh)
    const rx = THREE.MathUtils.lerp(0.098, 0.072, hipTuck * hipTuck) * cuffStep;
    const rz = THREE.MathUtils.lerp(0.106, 0.092, hipTuck) * cuffStep;
    const cx = side * THREE.MathUtils.lerp(0.003, -0.014, hipTuck);
    sleeveRings.push({
      y,
      cx,
      cz: 0.002,
      rx,
      rz,
      deform: (theta, out) => {
        const fold = 0.0085 * Math.sin(theta * 5 + t * 2.8) + 0.0045 * Math.cos(theta * 8 - t * 2.0);
        out.x += Math.cos(theta) * fold;
        out.z += Math.sin(theta) * fold;
      },
    });
  }
  const sleeve = loftRings(sleeveRings, 20, false, true);

  // Multi-pleated 3D cargo pocket + beveled storm flap + twin snap buttons
  const pocketBody = new THREE.BoxGeometry(0.016, 0.128, 0.112, 1, 3, 3);
  pocketBody.rotateZ(-side * 0.04);
  pocketBody.translate(side * 0.100, -0.252, 0.002);

  const centerPleat = new THREE.BoxGeometry(0.019, 0.122, 0.022);
  centerPleat.rotateZ(-side * 0.04);
  centerPleat.translate(side * 0.103, -0.254, 0.002);

  const pocketFlap = new THREE.BoxGeometry(0.020, 0.036, 0.118);
  pocketFlap.rotateZ(side * 0.05);
  pocketFlap.translate(side * 0.103, -0.194, 0.002);

  const snap1 = new THREE.CylinderGeometry(0.0042, 0.0042, 0.005, 8);
  snap1.rotateZ(Math.PI / 2);
  snap1.translate(side * 0.113, -0.203, 0.036);

  const snap2 = new THREE.CylinderGeometry(0.0042, 0.0042, 0.005, 8);
  snap2.rotateZ(Math.PI / 2);
  snap2.translate(side * 0.113, -0.203, -0.032);

  const merged = mergeGeometries([sleeve, pocketBody, centerPleat, pocketFlap, snap1, snap2]);
  sleeve.dispose();
  pocketBody.dispose();
  centerPleat.dispose();
  pocketFlap.dispose();
  snap1.dispose();
  snap2.dispose();
  return merged;
}

/**
 * Lower thigh & rounded knee joint extending seamlessly from inside shorts down past knee pivot (-thighLength).
 */
export function createHeroThighGeometry(): THREE.BufferGeometry {
  const len = HERO_PROPORTIONS.thighLength;
  const rings: LoftRing[] = [];
  const count = 10;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const y = THREE.MathUtils.lerp(-len - 0.028, -0.25, t);
    const botCap = t < 0.08 ? 0.96 : 1;
    const rx = THREE.MathUtils.lerp(0.0545, 0.078, t) * botCap;
    const rz = THREE.MathUtils.lerp(0.0565, 0.082, t) * botCap;
    rings.push({ y, cz: t < 0.25 ? 0.003 * (1 - t / 0.25) : 0, rx, rz });
  }
  // Leave bottom open inside knee overlap so vertex normals stay smooth across knee joint
  return loftRings(rings, 16, false, true);
}

/**
 * Sculpted calf & ankle extending seamlessly into knee pivot (0, 0, 0) down to ankle (0, -shinLength, 0),
 * plus ribbed white crew sock cuff.
 */
export function createHeroShinParts(): {
  skin: THREE.BufferGeometry;
  sock: THREE.BufferGeometry;
} {
  const len = HERO_PROPORTIONS.shinLength;
  const skinRings: LoftRing[] = [];
  const count = 12;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const y = THREE.MathUtils.lerp(-len + 0.03, 0.026, t);
    const topCap = t > 0.90 ? 0.96 : 1;
    const calf = gaussian(t, 0.62, 0.20) * 0.017 * (t > 0.85 ? (1 - t) / 0.15 : 1);
    const rx = (THREE.MathUtils.lerp(0.038, 0.0545, t) + calf * 0.68) * topCap;
    const rz = (THREE.MathUtils.lerp(0.041, 0.0565, t) + calf) * topCap;
    skinRings.push({
      y,
      cz: -calf * 0.35 + (t > 0.85 ? 0.002 : 0),
      rx,
      rz,
    });
  }
  const skin = loftRings(skinRings, 16, true, false);

  const sockRings: LoftRing[] = [
    { y: -len - 0.015, rx: 0.042, rz: 0.046 },
    { y: -len + 0.032, rx: 0.042, rz: 0.045 },
    { y: -len + 0.072, rx: 0.044, rz: 0.047 },
  ];
  const sock = loftRings(sockRings, 16, true, true);
  return { skin, sock };
}

/**
 * Multi-part sculpted street sneaker centered at ankle pivot (0, 0, 0) with tongue, cupsole & laces.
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
  const outsole = loftRings(outsoleRings, 18, true, true);
  curveShoeToeRocker(outsole, groundY, 0.006);

  const midsoleRings: LoftRing[] = [
    { y: groundY + 0.011, cz: 0.068, rx: 0.053, rz: 0.140 },
    { y: groundY + 0.034, cz: 0.064, rx: 0.051, rz: 0.136 },
  ];
  const midsole = loftRings(midsoleRings, 18, true, true);
  curveShoeToeRocker(midsole, groundY, 0.004);

  const upperRings: LoftRing[] = [
    { y: groundY + 0.031, cz: 0.064, rx: 0.050, rz: 0.134 },
    {
      y: groundY + 0.058,
      cz: 0.054,
      rx: 0.048,
      rz: 0.120,
      deform: (theta, out) => {
        const dFront = Math.abs(angleDiff(theta, Math.PI * 0.5));
        if (dFront < 0.72) out.y -= 0.012 * Math.cos((dFront / 0.72) * Math.PI * 0.5);
      },
    },
    {
      y: groundY + 0.082,
      cz: 0.018,
      rx: 0.046,
      rz: 0.072,
      deform: (theta, out) => {
        const dFront = Math.abs(angleDiff(theta, Math.PI * 0.5));
        if (dFront < 0.45) out.y += 0.013 * Math.cos((dFront / 0.45) * Math.PI * 0.5);
      },
    },
    {
      y: groundY + 0.095,
      cz: 0.002,
      rx: 0.046,
      rz: 0.053,
      deform: (theta, out) => {
        const dFront = Math.abs(angleDiff(theta, Math.PI * 0.5));
        if (dFront < 0.45) out.y += 0.011 * Math.cos((dFront / 0.45) * Math.PI * 0.5);
      },
    },
  ];
  const upperBody = loftRings(upperRings, 18, true, true);
  // Crisp padded sneaker tongue & contrasting heel collar tab
  const tongue = new THREE.BoxGeometry(0.046, 0.038, 0.016);
  tongue.rotateX(-0.55);
  tongue.translate(0, groundY + 0.084, 0.054);
  const heelTab = new THREE.BoxGeometry(0.038, 0.042, 0.014);
  heelTab.translate(0, groundY + 0.066, -0.056);
  const upper = mergeGeometries([upperBody, tongue, heelTab]);
  upperBody.dispose();
  tongue.dispose();
  heelTab.dispose();

  const laceGeos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    const zPos = THREE.MathUtils.lerp(0.114, 0.064, t);
    const yPos = groundY + THREE.MathUtils.lerp(0.058, 0.084, t);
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
