import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type VehicleArchetype = "sedan" | "coupe" | "suv" | "pickup";

export const VEHICLE_ARCHETYPES: readonly VehicleArchetype[] = ["sedan", "coupe", "suv", "pickup"];

export interface VehicleDimensions {
  halfWidth: number;
  halfLength: number;
  wheelX: number;
  frontAxleZ: number;
  rearAxleZ: number;
  wheelRadius: number;
  wheelWidth: number;
  headlightY: number;
  headlightZ: number;
  headlightSpan: number;
  taillightY: number;
  taillightZ: number;
  taillightSpan: number;
}

export interface VehicleVariantGeometry {
  archetype: VehicleArchetype;
  dims: VehicleDimensions;
  body: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  chrome: THREE.BufferGeometry;
  taillights: THREE.BufferGeometry;
  headlights: THREE.BufferGeometry;
  plate: THREE.BufferGeometry;
}

interface ArchetypeSpec {
  dims: VehicleDimensions;
  bodyWidth: number;
  bodyBevel: number;
  bodyBevelThickness: number;
  beltY: number;
  roofY: number;
  hoodZ: number;
  windshieldBaseZ: number;
  roofFrontZ: number;
  roofRearZ: number;
  rearGlassBaseZ: number;
  trunkEndZ: number;
  noseZ: number;
  tailZ: number;
  hoodHeight: number;
  noseHeight: number;
  trunkHeight: number;
  tailHeight: number;
  sillY: number;
  archRadius: number;
  noseTaper: number;
  tailTaper: number;
  glassWidth: number;
  tumblehome: number;
  hasSpoiler: boolean;
  hasRoofRails: boolean;
  hasTruckBed: boolean;
  tailBarFullWidth: boolean;
}

const SPECS: Record<VehicleArchetype, ArchetypeSpec> = {
  sedan: {
    dims: {
      halfWidth: 0.92,
      halfLength: 2.34,
      wheelX: 0.81,
      frontAxleZ: 1.44,
      rearAxleZ: -1.44,
      wheelRadius: 0.34,
      wheelWidth: 0.22,
      headlightY: 0.65,
      headlightZ: 2.35,
      headlightSpan: 0.63,
      taillightY: 0.82,
      taillightZ: -2.35,
      taillightSpan: 0.65,
    },
    bodyWidth: 1.84,
    bodyBevel: 0.045,
    bodyBevelThickness: 0.068,
    beltY: 0.99,
    roofY: 1.45,
    hoodZ: 1.98,
    windshieldBaseZ: 1.08,
    roofFrontZ: 0.4,
    roofRearZ: -0.58,
    rearGlassBaseZ: -1.5,
    trunkEndZ: -2.24,
    noseZ: 2.34,
    tailZ: -2.34,
    hoodHeight: 0.8,
    noseHeight: 0.52,
    trunkHeight: 0.96,
    tailHeight: 0.71,
    sillY: 0.28,
    archRadius: 0.43,
    noseTaper: 0.11,
    tailTaper: 0.085,
    glassWidth: 1.64,
    tumblehome: 0.19,
    hasSpoiler: false,
    hasRoofRails: false,
    hasTruckBed: false,
    tailBarFullWidth: false,
  },
  coupe: {
    dims: {
      halfWidth: 0.93,
      halfLength: 2.28,
      wheelX: 0.815,
      frontAxleZ: 1.42,
      rearAxleZ: -1.38,
      wheelRadius: 0.345,
      wheelWidth: 0.23,
      headlightY: 0.59,
      headlightZ: 2.3,
      headlightSpan: 0.64,
      taillightY: 0.8,
      taillightZ: -2.3,
      taillightSpan: 0.73,
    },
    bodyWidth: 1.86,
    bodyBevel: 0.045,
    bodyBevelThickness: 0.072,
    beltY: 0.93,
    roofY: 1.33,
    hoodZ: 1.94,
    windshieldBaseZ: 0.98,
    roofFrontZ: 0.26,
    roofRearZ: -0.48,
    rearGlassBaseZ: -1.68,
    trunkEndZ: -2.2,
    noseZ: 2.28,
    tailZ: -2.28,
    hoodHeight: 0.73,
    noseHeight: 0.45,
    trunkHeight: 0.95,
    tailHeight: 0.69,
    sillY: 0.24,
    archRadius: 0.44,
    noseTaper: 0.13,
    tailTaper: 0.1,
    glassWidth: 1.66,
    tumblehome: 0.22,
    hasSpoiler: true,
    hasRoofRails: false,
    hasTruckBed: false,
    tailBarFullWidth: true,
  },
  suv: {
    dims: {
      halfWidth: 0.93,
      halfLength: 2.34,
      wheelX: 0.815,
      frontAxleZ: 1.45,
      rearAxleZ: -1.42,
      wheelRadius: 0.39,
      wheelWidth: 0.23,
      headlightY: 0.81,
      headlightZ: 2.36,
      headlightSpan: 0.66,
      taillightY: 0.96,
      taillightZ: -2.36,
      taillightSpan: 0.68,
    },
    bodyWidth: 1.86,
    bodyBevel: 0.045,
    bodyBevelThickness: 0.062,
    beltY: 1.12,
    roofY: 1.72,
    hoodZ: 2.02,
    windshieldBaseZ: 1.1,
    roofFrontZ: 0.56,
    roofRearZ: -1.62,
    rearGlassBaseZ: -2.14,
    trunkEndZ: -2.28,
    noseZ: 2.34,
    tailZ: -2.34,
    hoodHeight: 1.01,
    noseHeight: 0.65,
    trunkHeight: 1.15,
    tailHeight: 0.79,
    sillY: 0.34,
    archRadius: 0.48,
    noseTaper: 0.1,
    tailTaper: 0.065,
    glassWidth: 1.68,
    tumblehome: 0.15,
    hasSpoiler: false,
    hasRoofRails: true,
    hasTruckBed: false,
    tailBarFullWidth: true,
  },
  pickup: {
    dims: {
      halfWidth: 0.93,
      halfLength: 2.35,
      wheelX: 0.815,
      frontAxleZ: 1.46,
      rearAxleZ: -1.44,
      wheelRadius: 0.395,
      wheelWidth: 0.23,
      headlightY: 0.84,
      headlightZ: 2.37,
      headlightSpan: 0.67,
      taillightY: 0.93,
      taillightZ: -2.37,
      taillightSpan: 0.71,
    },
    bodyWidth: 1.86,
    bodyBevel: 0.04,
    bodyBevelThickness: 0.052,
    beltY: 1.12,
    roofY: 1.71,
    hoodZ: 2.06,
    windshieldBaseZ: 1.14,
    roofFrontZ: 0.58,
    roofRearZ: -0.48,
    rearGlassBaseZ: -0.62,
    trunkEndZ: -2.3,
    noseZ: 2.35,
    tailZ: -2.35,
    hoodHeight: 1.04,
    noseHeight: 0.68,
    trunkHeight: 1.13,
    tailHeight: 0.78,
    sillY: 0.36,
    archRadius: 0.49,
    noseTaper: 0.08,
    tailTaper: 0.045,
    glassWidth: 1.7,
    tumblehome: 0.12,
    hasSpoiler: false,
    hasRoofRails: false,
    hasTruckBed: true,
    tailBarFullWidth: false,
  },
};

const cache = new Map<VehicleArchetype, VehicleVariantGeometry>();

export function resolveVehicleArchetype(seed: number): VehicleArchetype {
  const safe = Number.isFinite(seed) ? Math.abs(seed) : 0;
  const hash = Math.abs(Math.sin(safe * 78.233 + 0.37) * 43758.5453);
  const idx = Math.floor(hash) % VEHICLE_ARCHETYPES.length;
  return VEHICLE_ARCHETYPES[idx] ?? "sedan";
}

export function getVehicleDimensions(archetype: VehicleArchetype): VehicleDimensions {
  return SPECS[archetype].dims;
}

function normalizeGeometry(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const clean = geo.index ? geo.toNonIndexed() : geo;
  for (const name of Object.keys(clean.attributes)) {
    if (name !== "position" && name !== "normal") clean.deleteAttribute(name);
  }
  if (!clean.getAttribute("normal")) clean.computeVertexNormals();
  return clean;
}

function mergeClean(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = parts.map(normalizeGeometry);
  const merged = mergeGeometries(prepared, false);
  for (const part of prepared) part.dispose();
  if (!merged) throw new Error("Failed to merge vehicle geometry");
  merged.computeBoundingSphere();
  merged.computeBoundingBox();
  return merged;
}

function makeBox(w: number, h: number, d: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function makeCyl(rt: number, rb: number, h: number, segs: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rt, rb, h, segs);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

/**
 * Width profile along Z for curved nose/tail wrap + sculpted fender arches + body tumblehome.
 */
function flankSculpt(x: number, y: number, z: number, spec: ArchetypeSpec): number {
  const half = spec.bodyWidth / 2;
  const nx = Math.abs(x) / Math.max(0.1, half);
  let scale = 1;

  // Plan-view front nose taper (+Z) ONLY ahead of the front wheel arch so fenders wrap around front wheels
  const frontTaperStart = spec.dims.frontAxleZ + spec.archRadius * 0.42;
  if (z > frontTaperStart) {
    const t = Math.max(0, Math.min(1, (z - frontTaperStart) / Math.max(0.1, spec.noseZ - frontTaperStart)));
    scale -= spec.noseTaper * Math.pow(t, 1.8) * Math.min(1, nx);
  }
  // Plan-view rear tail taper (-Z) ONLY behind the rear wheel arch
  const rearTaperStart = spec.dims.rearAxleZ - spec.archRadius * 0.42;
  if (z < rearTaperStart) {
    const t = Math.max(0, Math.min(1, (rearTaperStart - z) / Math.max(0.1, rearTaperStart - spec.tailZ)));
    scale -= spec.tailTaper * Math.pow(t, 1.9) * Math.min(1, nx);
  }

  // Muscular wheel-arch fender flares around both axles
  const frontDist = Math.abs(z - spec.dims.frontAxleZ);
  const rearDist = Math.abs(z - spec.dims.rearAxleZ);
  const archSpan = spec.archRadius + 0.16;
  const nearWheel = Math.max(
    frontDist < archSpan ? Math.cos((frontDist / archSpan) * Math.PI * 0.5) : 0,
    rearDist < archSpan ? Math.cos((rearDist / archSpan) * Math.PI * 0.5) : 0,
  );
  if (nearWheel > 0 && y > spec.sillY - 0.02 && y < spec.beltY) {
    scale += 0.042 * nearWheel * Math.pow(nx, 1.6);
  }

  // Subtle lower rocker undercut for planted stance
  if (y < spec.sillY + 0.14 && nx > 0.72) {
    const u = Math.max(0, Math.min(1, (spec.sillY + 0.14 - y) / 0.14));
    scale -= 0.032 * u * Math.pow(nx, 2);
  }

  return x * scale;
}

function extrudeSculptedBody(spec: ArchetypeSpec): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const {
    sillY,
    beltY,
    hoodZ,
    windshieldBaseZ,
    trunkEndZ,
    noseZ,
    tailZ,
    hoodHeight,
    noseHeight,
    trunkHeight,
    tailHeight,
    archRadius,
    dims,
  } = spec;

  s.moveTo(tailZ + 0.1, sillY + 0.08);
  s.lineTo(tailZ, tailHeight * 0.68);
  if (spec.hasTruckBed) {
    const bedFloorY = beltY - 0.28;
    s.quadraticCurveTo(tailZ - 0.03, bedFloorY, trunkEndZ, bedFloorY);
    s.lineTo(spec.rearGlassBaseZ - 0.08, bedFloorY);
    s.lineTo(spec.rearGlassBaseZ + 0.04, beltY + 0.02);
  } else {
    s.quadraticCurveTo(tailZ - 0.03, tailHeight, trunkEndZ, trunkHeight);
  }
  s.lineTo(windshieldBaseZ, beltY);
  s.quadraticCurveTo((windshieldBaseZ + hoodZ) * 0.5, (beltY + hoodHeight) * 0.5 + 0.015, hoodZ, hoodHeight);
  s.quadraticCurveTo(noseZ + 0.02, (hoodHeight + noseHeight) * 0.5 + 0.02, noseZ, noseHeight);
  s.quadraticCurveTo(noseZ + 0.01, (noseHeight + sillY) * 0.5, noseZ - 0.1, sillY + 0.04);
  s.lineTo(dims.frontAxleZ + archRadius, sillY);
  s.absarc(dims.frontAxleZ, dims.wheelRadius * 0.94, archRadius, 0, Math.PI, false);
  s.lineTo(dims.rearAxleZ + archRadius, sillY);
  s.absarc(dims.rearAxleZ, dims.wheelRadius * 0.94, archRadius, 0, Math.PI, false);
  s.lineTo(tailZ + 0.16, sillY + 0.04);
  s.closePath();

  const depth = spec.bodyWidth - spec.bodyBevel * 2;
  const g = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: spec.bodyBevelThickness,
    bevelSize: spec.bodyBevel,
    bevelSegments: 4,
    curveSegments: 16,
  });
  g.rotateY(-Math.PI / 2);
  g.translate(depth / 2, 0, 0);

  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const ox = pos.getX(i);
    const oy = pos.getY(i);
    const oz = pos.getZ(i);
    const nx = flankSculpt(ox, oy, oz, spec);
    // Hood crown camber & graceful front/rear bumper plan-view curvature
    const halfW = spec.bodyWidth * 0.5;
    const xRatio = Math.min(1, Math.abs(nx) / Math.max(0.1, halfW));
    const centerFactor = 1 - xRatio * xRatio;
    let ny = oy;
    let nz = oz;
    if (oy > spec.hoodHeight - 0.1 && oz > spec.windshieldBaseZ) {
      ny += 0.032 * centerFactor;
    }
    // Wrap bumper ends smoothly backward/forward in plan view so nose & tail aren't flat walls
    if (oz > spec.hoodZ) {
      const fT = Math.min(1, (oz - spec.hoodZ) / Math.max(0.1, spec.noseZ - spec.hoodZ));
      nz -= 0.075 * Math.pow(xRatio, 2.2) * fT;
    } else if (oz < spec.trunkEndZ) {
      const rT = Math.min(1, (spec.trunkEndZ - oz) / Math.max(0.1, spec.trunkEndZ - spec.tailZ));
      nz += 0.055 * Math.pow(xRatio, 2.2) * rT;
    }
    if (oy > spec.beltY - 0.14) {
      const t = Math.min(1, (oy - (spec.beltY - 0.14)) / 0.34);
      pos.setX(i, nx * (1 - 0.06 * t));
    } else {
      pos.setX(i, nx);
    }
    pos.setY(i, ny);
    pos.setZ(i, nz);
  }
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  const merged = mergeVertices(g, 1e-3);
  g.dispose();
  merged.computeVertexNormals();
  return merged;
}

function cabinHalfWidthAtY(y: number, spec: ArchetypeSpec): number {
  const baseHalf = spec.glassWidth / 2;
  const span = Math.max(0.15, spec.roofY - spec.beltY);
  const t = Math.max(0, Math.min(1.1, (y - spec.beltY) / span));
  return baseHalf * (1 - spec.tumblehome * t);
}

function greenhouseZBounds(y: number, spec: ArchetypeSpec): { front: number; rear: number } {
  const span = Math.max(0.15, spec.roofY - spec.beltY);
  const t = Math.max(0, Math.min(1, (y - spec.beltY) / span));
  const front = THREE.MathUtils.lerp(spec.windshieldBaseZ, spec.roofFrontZ, Math.pow(t, 0.9));
  const rear = THREE.MathUtils.lerp(spec.rearGlassBaseZ, spec.roofRearZ, Math.pow(t, 0.92));
  return { front, rear };
}

function extrudeGreenhouse(spec: ArchetypeSpec): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const baseY = spec.beltY - 0.03;
  s.moveTo(spec.rearGlassBaseZ, baseY);
  s.quadraticCurveTo(
    (spec.rearGlassBaseZ + spec.roofRearZ) * 0.5 - 0.05,
    (spec.beltY + spec.roofY) * 0.5 + 0.05,
    spec.roofRearZ,
    spec.roofY - 0.02,
  );
  s.lineTo(spec.roofFrontZ, spec.roofY - 0.02);
  s.quadraticCurveTo(
    (spec.roofFrontZ + spec.windshieldBaseZ) * 0.5 + 0.04,
    (spec.beltY + spec.roofY) * 0.5 + 0.04,
    spec.windshieldBaseZ,
    baseY,
  );
  s.closePath();

  const bevel = 0.04;
  const depth = spec.glassWidth - bevel * 2;
  const g = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 12,
  });
  g.rotateY(-Math.PI / 2);
  g.translate(depth / 2, 0, 0);

  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const ox = pos.getX(i);
    const oy = pos.getY(i);
    const oz = pos.getZ(i);
    const span = Math.max(0.15, spec.roofY - spec.beltY);
    const t = Math.max(0, Math.min(1.1, (oy - spec.beltY) / span));
    const widthScale = 1 - spec.tumblehome * t;
    // Slight curved windshield/rear wrap in plan view
    const xFrac = Math.min(1, Math.abs(ox) / Math.max(0.1, spec.glassWidth * 0.5));
    let nz = oz;
    if (oz > (spec.roofFrontZ + spec.windshieldBaseZ) * 0.5) {
      nz -= 0.065 * Math.pow(xFrac, 2);
    } else if (oz < (spec.roofRearZ + spec.rearGlassBaseZ) * 0.5) {
      nz += 0.05 * Math.pow(xFrac, 2);
    }
    pos.setX(i, ox * widthScale);
    pos.setZ(i, nz);
  }
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  const merged = mergeVertices(g, 1e-3);
  g.dispose();
  merged.computeVertexNormals();
  return merged;
}

/**
 * Sweep clean painted roof cap & A/C pillars using the exact greenhouse curves
 * so there are zero boxy slabs or pillar gaps.
 */
function buildBodyRoofAndPillars(spec: ArchetypeSpec): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const roofHalfW = cabinHalfWidthAtY(spec.roofY, spec);
  const roofLen = Math.max(0.55, spec.roofFrontZ - spec.roofRearZ + 0.08);
  const roofMidZ = (spec.roofFrontZ + spec.roofRearZ) * 0.5;

  // Crowned roof cap (slightly wider than glass edge so seams stay crisp)
  const roof = new THREE.BoxGeometry(roofHalfW * 2.04, 0.068, roofLen + 0.04, 4, 1, 4);
  const rPos = roof.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rPos.count; i++) {
    const x = rPos.getX(i);
    const y = rPos.getY(i);
    const z = rPos.getZ(i);
    const nx = x / Math.max(0.1, roofHalfW);
    const nz = z / Math.max(0.1, roofLen * 0.5);
    const dome = (1 - Math.min(1, nx * nx * 0.65 + nz * nz * 0.35)) * 0.025;
    rPos.setY(i, y + dome);
  }
  roof.translate(0, spec.roofY - 0.015, roofMidZ);
  roof.computeVertexNormals();
  parts.push(roof);

  // Swept A-pillars and C-pillars following the exact glass edge
  const steps = 4;
  for (const side of [-1, 1]) {
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps;
      const t1 = (i + 1) / steps;
      const y0 = THREE.MathUtils.lerp(spec.beltY, spec.roofY - 0.01, t0);
      const y1 = THREE.MathUtils.lerp(spec.beltY, spec.roofY - 0.01, t1);
      const x0 = side * (cabinHalfWidthAtY(y0, spec) - 0.02);
      const x1 = side * (cabinHalfWidthAtY(y1, spec) - 0.02);
      const z0 = greenhouseZBounds(y0, spec);
      const z1 = greenhouseZBounds(y1, spec);

      // A pillar segment
      parts.push(pillarBeam(
        new THREE.Vector3(x0, y0, z0.front - 0.03),
        new THREE.Vector3(x1, y1, z1.front - 0.03),
        0.065,
        0.075,
      ));
      // C pillar segment (thicker on coupe/sedan/SUV)
      parts.push(pillarBeam(
        new THREE.Vector3(x0, y0, z0.rear + 0.03),
        new THREE.Vector3(x1, y1, z1.rear + 0.03),
        spec.hasTruckBed ? 0.075 : spec.hasSpoiler ? 0.13 : 0.105,
        0.08,
      ));
    }
    // Roof side drip rails
    parts.push(makeBox(0.055, 0.04, roofLen + 0.04, side * (roofHalfW - 0.015), spec.roofY - 0.025, roofMidZ));
  }

  // Archetype-specific sculptural body accents
  if (spec.hasSpoiler) {
    // Rear decklid ducktail spoiler on coupe
    parts.push(makeBox(spec.bodyWidth * 0.84, 0.05, 0.2, 0, spec.trunkHeight + 0.025, spec.trunkEndZ + 0.08, 0.24, 0, 0));
  }
  if (spec.hasTruckBed) {
    // Left & right raised cargo bed side walls + painted tailgate
    const bedWallH = 0.32;
    const bedMidY = spec.beltY - bedWallH * 0.5 + 0.02;
    const bedLen = Math.abs(spec.tailZ - spec.rearGlassBaseZ) - 0.02;
    const bedCenterZ = (spec.rearGlassBaseZ + spec.tailZ) * 0.5;
    for (const side of [-1, 1]) {
      parts.push(makeBox(0.14, bedWallH, bedLen, side * (spec.bodyWidth * 0.445), bedMidY, bedCenterZ));
    }
    parts.push(makeBox(spec.bodyWidth * 0.94, bedWallH + 0.04, 0.12, 0, bedMidY - 0.01, spec.tailZ - spec.bodyBevel + 0.05));
  }
  return parts;
}

function pillarBeam(a: THREE.Vector3, b: THREE.Vector3, thickZ: number, thickX: number): THREE.BufferGeometry {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = Math.max(0.05, dir.length());
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const g = new THREE.BoxGeometry(thickX, len + 0.02, thickZ);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  g.applyQuaternion(quat);
  g.translate(mid.x, mid.y, mid.z);
  return g;
}

function buildTrimParts(spec: ArchetypeSpec): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const half = spec.bodyWidth / 2;
  const { wheelRadius, frontAxleZ, rearAxleZ, wheelX, headlightY, headlightSpan, taillightY, taillightSpan } = spec.dims;

  // B-pillars, rocker skirts, aerodynamic mirrors, & recessed wheel-well liners
  for (const side of [-1, 1]) {
    const xMid = side * cabinHalfWidthAtY((spec.beltY + spec.roofY) * 0.5, spec);
    const bZ = spec.hasTruckBed ? 0.02 : -0.14;
    parts.push(makeBox(0.045, spec.roofY - spec.beltY - 0.02, 0.085, xMid, (spec.beltY + spec.roofY) * 0.5, bZ));
    // Side skirt rocker bar
    parts.push(makeBox(0.055, 0.075, 1.86, side * (half - 0.025), spec.sillY + 0.03, 0.02));
    // Aerodynamic tapered side mirror pod + slim stalk
    const mirrorX = side * (half + 0.075);
    parts.push(makeBox(0.11, 0.032, 0.055, side * (half + 0.015), spec.beltY + 0.05, spec.windshieldBaseZ - 0.24, 0, side * 0.12, side * 0.18));
    parts.push(makeBox(0.14, 0.078, 0.115, mirrorX, spec.beltY + 0.08, spec.windshieldBaseZ - 0.25, 0, -side * 0.22, 0));
    // Door shut lines & crisp side rubbing molding strip
    for (const doorZ of spec.hasTruckBed ? [-0.48, 0.65] : [-0.66, 0.7]) {
      parts.push(makeBox(0.012, spec.beltY - spec.sillY - 0.12, 0.015, side * (half + 0.002), (spec.beltY + spec.sillY) * 0.5, doorZ));
    }
    parts.push(makeBox(0.022, 0.042, 1.56, side * (half - 0.006), spec.sillY + 0.24, 0.04));
    // Wheel-arch matte fender lip surround (eliminates plain flat cutout look)
    for (const axleZ of [frontAxleZ, rearAxleZ]) {
      const lip = new THREE.TorusGeometry(spec.archRadius + 0.018, 0.022, 6, 14, Math.PI);
      lip.rotateY(Math.PI / 2);
      lip.translate(side * (half - 0.012), wheelRadius * 0.94, axleZ);
      parts.push(lip);
    }
    // Recessed dark wheel-well inner tubs behind front & rear tires (stops seeing hollow gaps around wheels)
    for (const axleZ of [frontAxleZ, rearAxleZ]) {
      const liner = new THREE.CylinderGeometry(
        spec.archRadius + 0.025,
        spec.archRadius + 0.025,
        0.34,
        14,
        1,
        true,
        0,
        Math.PI,
      );
      liner.rotateZ(Math.PI / 2);
      liner.rotateX(-Math.PI / 2);
      liner.translate(side * (wheelX - 0.02), wheelRadius * 0.94, axleZ);
      parts.push(liner);
      // Inner suspension / hub backing wall so you never see straight across under the arch
      parts.push(makeCyl(spec.archRadius - 0.02, spec.archRadius - 0.02, 0.04, 12, side * (wheelX - 0.16), wheelRadius * 0.95, axleZ, 0, 0, Math.PI / 2));
    }
  }

  // Dark sculpted interior cabin silhouette (dash, steering wheel, front & rear seats)
  const cabinCenterZ = (spec.roofFrontZ + spec.roofRearZ) * 0.5;
  const dashZ = spec.windshieldBaseZ - 0.22;
  const dashY = spec.beltY - 0.04;
  parts.push(makeBox(spec.glassWidth * 0.82, 0.18, 0.34, 0, dashY, dashZ));
  parts.push(makeBox(0.28, 0.08, 0.24, -0.34, dashY + 0.09, dashZ - 0.06)); // instrument binnacle
  parts.push(makeCyl(0.14, 0.14, 0.026, 12, -0.34, dashY + 0.12, dashZ - 0.22, Math.PI * 0.36, 0, 0)); // steering wheel
  // Front bucket seatbacks + headrests
  for (const sx of [-0.36, 0.36]) {
    const seatZ = cabinCenterZ - 0.08;
    parts.push(makeBox(0.42, 0.44, 0.12, sx, spec.beltY - 0.05, seatZ, -0.18, 0, 0));
    parts.push(makeBox(0.22, 0.16, 0.09, sx, spec.beltY + 0.2, seatZ - 0.05, -0.12, 0, 0));
  }
  // Rear bench backrest & headrests (when not pickup cab-only)
  if (!spec.hasTruckBed) {
    parts.push(makeBox(spec.glassWidth * 0.72, 0.36, 0.12, 0, spec.beltY - 0.06, spec.roofRearZ - 0.12, -0.18, 0, 0));
    for (const sx of [-0.36, 0.36]) {
      parts.push(makeBox(0.2, 0.14, 0.08, sx, spec.beltY + 0.16, spec.roofRearZ - 0.16, -0.12, 0, 0));
    }
  }

  // Front radiator grille + lower air-dam intake + recessed dark headlight bezel housings + rear plate frame
  const frontFaceZ = spec.noseZ + spec.bodyBevel - 0.045;
  const rearFaceZ = spec.tailZ - spec.bodyBevel + 0.04;
  parts.push(makeBox(0.84, 0.2, 0.06, 0, spec.noseHeight + 0.03, frontFaceZ + 0.01));
  parts.push(makeBox(spec.bodyWidth * 0.68, 0.1, 0.07, 0, spec.sillY + 0.1, frontFaceZ - 0.015));
  parts.push(makeBox(spec.bodyWidth * 0.78, 0.05, 0.12, 0, spec.sillY + 0.035, frontFaceZ - 0.02));
  parts.push(makeBox(0.51, 0.155, 0.026, 0, spec.sillY + 0.28, rearFaceZ - 0.016));
  for (const side of [-1, 1]) {
    parts.push(makeBox(0.38, 0.11, 0.055, side * headlightSpan, headlightY, frontFaceZ - 0.055, 0, side * 0.24, 0));
    parts.push(makeBox(0.42, 0.13, 0.055, side * taillightSpan, taillightY, rearFaceZ + 0.015, 0, -side * 0.12, 0));
    parts.push(makeBox(0.16, 0.055, 0.05, side * (headlightSpan - 0.06), spec.sillY + 0.12, frontFaceZ - 0.045, 0, side * 0.16, 0));
  }
  // Rear diffuser valance
  parts.push(makeBox(spec.bodyWidth * 0.74, 0.12, 0.08, 0, spec.sillY + 0.065, rearFaceZ + 0.005));

  // SUV roof rails
  if (spec.hasRoofRails) {
    const railX = cabinHalfWidthAtY(spec.roofY, spec) - 0.08;
    const railLen = spec.roofFrontZ - spec.roofRearZ - 0.18;
    const railZ = (spec.roofFrontZ + spec.roofRearZ) * 0.5;
    for (const side of [-1, 1]) {
      parts.push(makeBox(0.05, 0.055, railLen, side * railX, spec.roofY + 0.045, railZ));
    }
  }

  // Pickup truck bed dark floor liner (clear of extruded bed floor bevel)
  if (spec.hasTruckBed) {
    parts.push(makeBox(spec.bodyWidth * 0.74, 0.03, 1.48, 0, spec.beltY - 0.225, -1.48));
  }

  return mergeClean(parts);
}

function buildChromeParts(spec: ArchetypeSpec): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const half = spec.bodyWidth / 2;
  const frontFaceZ = spec.noseZ + spec.bodyBevel - 0.035;
  const rearFaceZ = spec.tailZ - spec.bodyBevel + 0.035;
  // Front grille accent slats & badge
  parts.push(makeBox(0.78, 0.018, 0.024, 0, spec.noseHeight + 0.065, frontFaceZ + 0.022));
  parts.push(makeBox(0.78, 0.018, 0.024, 0, spec.noseHeight - 0.005, frontFaceZ + 0.022));
  parts.push(makeCyl(0.048, 0.048, 0.024, 12, 0, spec.noseHeight + 0.03, frontFaceZ + 0.03, Math.PI / 2, 0, 0));
  // Door handles
  for (const side of [-1, 1]) {
    parts.push(makeBox(0.03, 0.032, 0.17, side * (half + 0.006), spec.beltY - 0.13, 0.06));
    if (!spec.hasSpoiler) {
      parts.push(makeBox(0.03, 0.032, 0.17, side * (half + 0.006), spec.beltY - 0.13, -0.78));
    }
  }
  // Dual exhaust tips
  for (const side of [-1, 1]) {
    parts.push(makeCyl(0.044, 0.044, 0.1, 10, side * 0.52, spec.sillY + 0.05, rearFaceZ - 0.035, Math.PI / 2, 0, 0));
  }
  return mergeClean(parts);
}

function buildHeadlights(spec: ArchetypeSpec): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const { headlightY, headlightSpan } = spec.dims;
  const frontFaceZ = spec.noseZ + spec.bodyBevel - 0.075;
  for (const side of [-1, 1]) {
    // Sleek sculpted DRL blade + crisp twin projector dots nestled inside the dark housing
    parts.push(makeBox(0.34, 0.026, 0.045, side * headlightSpan, headlightY - 0.024, frontFaceZ - 0.012, 0, side * 0.24, 0));
    parts.push(makeCyl(0.026, 0.026, 0.04, 10, side * (headlightSpan - 0.065), headlightY + 0.012, frontFaceZ - 0.005, Math.PI / 2, side * 0.24, 0));
    parts.push(makeCyl(0.024, 0.024, 0.04, 10, side * (headlightSpan + 0.055), headlightY + 0.012, frontFaceZ - 0.028, Math.PI / 2, side * 0.24, 0));
  }
  return mergeClean(parts);
}

function buildTaillights(spec: ArchetypeSpec): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const { taillightY, taillightSpan } = spec.dims;
  const rearFaceZ = spec.tailZ - spec.bodyBevel + 0.035;
  if (spec.tailBarFullWidth) {
    // Sleek full-width LED light bar + brighter side clusters
    parts.push(makeBox(taillightSpan * 2.02, 0.046, 0.045, 0, taillightY, rearFaceZ - 0.02));
    for (const side of [-1, 1]) {
      parts.push(makeBox(0.33, 0.09, 0.05, side * taillightSpan, taillightY, rearFaceZ - 0.02, 0, -side * 0.14, 0));
    }
  } else {
    for (const side of [-1, 1]) {
      parts.push(makeBox(0.36, 0.095, 0.05, side * taillightSpan, taillightY, rearFaceZ - 0.02, 0, -side * 0.12, 0));
    }
  }
  return mergeClean(parts);
}

function buildPlate(spec: ArchetypeSpec): THREE.BufferGeometry {
  const rearFaceZ = spec.tailZ - spec.bodyBevel + 0.035;
  return makeBox(0.46, 0.125, 0.03, 0, spec.sillY + 0.28, rearFaceZ - 0.025);
}

export function getVehicleVariant(archetype: VehicleArchetype): VehicleVariantGeometry {
  const existing = cache.get(archetype);
  if (existing) return existing;

  const spec = SPECS[archetype];
  const shell = extrudeSculptedBody(spec);
  const roofAndPillars = buildBodyRoofAndPillars(spec);
  const body = mergeClean([shell, ...roofAndPillars]);
  const glass = extrudeGreenhouse(spec);
  const trim = buildTrimParts(spec);
  const chrome = buildChromeParts(spec);
  const taillights = buildTaillights(spec);
  const headlights = buildHeadlights(spec);
  const plate = buildPlate(spec);

  const result: VehicleVariantGeometry = {
    archetype,
    dims: spec.dims,
    body,
    glass,
    trim,
    chrome,
    taillights,
    headlights,
    plate,
  };
  cache.set(archetype, result);
  return result;
}

const alloyWheelCache = new Map<string, THREE.BufferGeometry>();

/** Shared 5-spoke sculpted metallic alloy rim + center hub geometry for traffic and parked cars. */
export function getWheelAlloyGeometry(radius: number, width: number, side = 1): THREE.BufferGeometry {
  const s = side < 0 ? -1 : 1;
  const key = `${radius.toFixed(3)}:${width.toFixed(3)}:${s}`;
  const existing = alloyWheelCache.get(key);
  if (existing) return existing;

  const rimR = radius * 0.68;
  const parts: THREE.BufferGeometry[] = [];
  const torus = new THREE.TorusGeometry(rimR * 0.94, 0.019, 6, 16);
  torus.rotateY(Math.PI / 2);
  torus.translate(s * (width * 0.54), 0, 0);
  parts.push(torus);

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const spoke = new THREE.BoxGeometry(0.024, rimR * 0.94, 0.032);
    spoke.rotateX(a);
    spoke.translate(s * (width * 0.55), Math.cos(a) * rimR * 0.46, Math.sin(a) * rimR * 0.46);
    parts.push(spoke);
  }

  parts.push(makeCyl(rimR * 0.22, rimR * 0.24, 0.028, 10, s * (width * 0.565), 0, 0, 0, 0, Math.PI / 2));

  const merged = mergeClean(parts);
  alloyWheelCache.set(key, merged);
  return merged;
}
