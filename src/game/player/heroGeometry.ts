import * as THREE from "three";
import { buildSculptedHeroHairGeometry, buildSculptedHeroHeadGeometry, shrinkWrapToSkull } from "./heroSculpt.ts";
import { angleDiff } from "./meshLoft.ts";

/**
 * Head, hair, cap and facial landmarks stay implicit-surface sculpted (SDF +
 * surface nets). Body, garments, limbs, hands and footwear live in
 * `heroBody.ts`, where they are driven by an anatomy profile table; the names
 * below are re-exported so the rig keeps one import site.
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
  const crownRows = 11;
  const crownSegs = 30;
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

  // Compact curved baseball visor growing cleanly out of the rear crown rim (-Z)
  const visorGeo = new THREE.BoxGeometry(0.156, 0.0080, 0.092, 10, 1, 6);
  const vPos = visorGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < vPos.count; i++) {
    const x = vPos.getX(i);
    const y = vPos.getY(i);
    const z = vPos.getZ(i);
    const backT = Math.max(0, Math.min(1, (0.046 - z) / 0.092));
    const nx = x / 0.078;
    const roundWidth = Math.sqrt(Math.max(0.72, 1 - Math.pow(backT, 2.1) * 0.26));
    const sx = x * roundWidth;
    const archY = -nx * nx * 0.015 * (0.30 + backT * 0.70) - backT * 0.020;
    const zRound = z - (1 - roundWidth) * 0.004;
    vPos.setXYZ(i, sx, y + archY, zRound);
  }
  visorGeo.translate(0, cyCap + 0.012, czCap - rzCap + 0.004);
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

export {
  createTorsoGeometry as createHeroNeckChestSkinGeometry,
  createTankTopParts as createHeroTankTopParts,
  createUpperArmGeometry as createHeroUpperArmGeometry,
  createForearmGeometry as createHeroForearmGeometry,
  createHandParts as createHeroHandParts,
  createThighGeometry as createHeroThighGeometry,
  createShinParts as createHeroShinParts,
  createSneakerParts,
  createCargoShortsPelvisGeometry,
  createCargoShortsLegGeometry,
  createShortsBeltParts,
  createNecklaceGeometry as createHeroNecklaceGeometry,
  createWristAccessoryParts,
} from "./heroBody.ts";
