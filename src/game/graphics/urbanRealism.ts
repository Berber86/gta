import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CROSS_HALF, CROSS_STREETS, ROAD_END, ROAD_START, SIDE_STREETS } from "../world.ts";

/* ------------------------ Safe Geometry Merge Helper ------------------------ */

function toNonIndexedWithAttrs(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry[] {
  return geometries.map((geo) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.getAttribute("uv")) {
      const count = g.getAttribute("position").count;
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    if (!g.getAttribute("normal")) {
      g.computeVertexNormals();
    }
    geo.dispose();
    return g;
  });
}

function inCrossStreetZone(z: number, pad: number): boolean {
  return CROSS_STREETS.some((cross) => Math.abs(z - cross) < CROSS_HALF + pad);
}

/* ------------------ 1. Sculpted American Fire Hydrant Geometry ------------------ */

/**
 * Multi-part sculpted cast-iron American fire hydrant (matching reference streetscape):
 * base flange, fluted standpipe barrel, nozzle collar, twin 2.5" side hose nozzles,
 * front 4.5" pumper steamer nozzle, domed bonnet and top pentagon operating nut.
 * Origin sits on sidewalk level `y = 0` (height ~0.88 m).
 */
export function createSculptedHydrantGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Ground mounting flange + bolted lower shoe
  const flange = new THREE.CylinderGeometry(0.22, 0.24, 0.06, 14);
  flange.translate(0, 0.03, 0);
  parts.push(flange);

  const lowerBarrel = new THREE.CylinderGeometry(0.145, 0.165, 0.34, 12);
  lowerBarrel.translate(0, 0.23, 0);
  parts.push(lowerBarrel);

  // Mid breakaway flange ring
  const midRing = new THREE.CylinderGeometry(0.175, 0.175, 0.045, 14);
  midRing.translate(0, 0.41, 0);
  parts.push(midRing);

  // Upper nozzle body
  const upperBody = new THREE.CylinderGeometry(0.155, 0.15, 0.25, 14);
  upperBody.translate(0, 0.555, 0);
  parts.push(upperBody);

  // Twin side 2.5" hose outlets + hex caps (±X)
  for (const side of [-1, 1] as const) {
    const nozzle = new THREE.CylinderGeometry(0.052, 0.056, 0.11, 10);
    nozzle.rotateZ(Math.PI / 2);
    nozzle.translate(side * 0.185, 0.56, 0);
    parts.push(nozzle);

    const cap = new THREE.CylinderGeometry(0.062, 0.062, 0.036, 6);
    cap.rotateZ(Math.PI / 2);
    cap.translate(side * 0.245, 0.56, 0);
    parts.push(cap);
  }

  // Front 4.5" steamer pumper outlet (+Z toward street)
  const steamer = new THREE.CylinderGeometry(0.076, 0.082, 0.11, 12);
  steamer.rotateX(Math.PI / 2);
  steamer.translate(0, 0.535, 0.18);
  parts.push(steamer);

  const steamerCap = new THREE.CylinderGeometry(0.088, 0.088, 0.04, 6);
  steamerCap.rotateX(Math.PI / 2);
  steamerCap.translate(0, 0.535, 0.242);
  parts.push(steamerCap);

  // Upper bonnet flange + domed cap + pentagon operating nut
  const bonnetRing = new THREE.CylinderGeometry(0.178, 0.178, 0.04, 14);
  bonnetRing.translate(0, 0.695, 0);
  parts.push(bonnetRing);

  const bonnet = new THREE.SphereGeometry(0.155, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
  bonnet.scale(1, 0.85, 1);
  bonnet.translate(0, 0.71, 0);
  parts.push(bonnet);

  const nut = new THREE.CylinderGeometry(0.036, 0.042, 0.055, 5);
  nut.translate(0, 0.855, 0);
  parts.push(nut);

  const merged = mergeGeometries(toNonIndexedWithAttrs(parts), false)!;
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

/* ---------------- 2. Sculpted Slatted Municipal Litter Bin Geometry ---------------- */

/**
 * Architectural slatted steel street litter receptacle with anchored plinth,
 * vertical perimeter ribs, upper collar band and domed rain hood (`height ~1.16 m`).
 */
export function createSlattedBinGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const plinth = new THREE.CylinderGeometry(0.31, 0.34, 0.08, 16);
  plinth.translate(0, 0.04, 0);
  parts.push(plinth);

  const liner = new THREE.CylinderGeometry(0.285, 0.265, 0.78, 16);
  liner.translate(0, 0.47, 0);
  parts.push(liner);

  // 12 architectural vertical steel slats around the drum
  const slatCount = 12;
  for (let i = 0; i < slatCount; i++) {
    const a = (i / slatCount) * Math.PI * 2;
    const slat = new THREE.BoxGeometry(0.042, 0.76, 0.024);
    slat.rotateY(-a);
    slat.translate(Math.sin(a) * 0.295, 0.47, Math.cos(a) * 0.295);
    parts.push(slat);
  }

  const collar = new THREE.CylinderGeometry(0.325, 0.315, 0.055, 18);
  collar.translate(0, 0.875, 0);
  parts.push(collar);

  // Twin side support posts + domed rain hood
  for (const side of [-1, 1] as const) {
    const post = new THREE.BoxGeometry(0.04, 0.17, 0.05);
    post.translate(side * 0.275, 0.97, 0);
    parts.push(post);
  }

  const hood = new THREE.SphereGeometry(0.33, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.48);
  hood.scale(1, 0.52, 1);
  hood.translate(0, 1.02, 0);
  parts.push(hood);

  const merged = mergeGeometries(toNonIndexedWithAttrs(parts), false)!;
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

/* ----------- 3. Utility Poles, Crossarms, Transformers & Overhead Wires ----------- */

export interface UtilityPolePlacement {
  x: number;
  z: number;
  avenue: number;
  side: -1 | 1;
  hasTransformer: boolean;
}

export interface UtilityGridLayout {
  poles: UtilityPolePlacement[];
  wirePositions: Float32Array;
}

/**
 * Tall wooden/composite American street utility pole (`height = 9.8 m`) with
 * dual horizontal crossarms, diagonal brace struts and 6 pin insulators.
 */
export function createUtilityPoleGeometry(): {
  wood: THREE.BufferGeometry;
  hardware: THREE.BufferGeometry;
  transformer: THREE.BufferGeometry;
} {
  const woodParts: THREE.BufferGeometry[] = [];
  const hardwareParts: THREE.BufferGeometry[] = [];

  // Tapered main utility pole mast
  const mast = new THREE.CylinderGeometry(0.095, 0.148, 9.8, 12);
  mast.translate(0, 4.9, 0);
  woodParts.push(mast);

  // Lower & upper wooden crossarms oriented across X (`width = 2.2 m`)
  for (const armY of [8.42, 9.24]) {
    const arm = new THREE.BoxGeometry(2.2, 0.11, 0.10);
    arm.translate(0, armY, 0);
    woodParts.push(arm);

    // Diagonal galvanized V-braces under each crossarm
    for (const side of [-1, 1] as const) {
      const brace = new THREE.BoxGeometry(0.72, 0.03, 0.025);
      brace.rotateZ(side * 0.56);
      brace.translate(side * 0.34, armY - 0.24, 0.055);
      hardwareParts.push(brace);
    }

    // 3 ceramic pin insulators along each crossarm (`x = -0.92, -0.32, +0.92`)
    for (const ix of [-0.92, -0.32, 0.92]) {
      const insulator = new THREE.CylinderGeometry(0.036, 0.048, 0.13, 8);
      insulator.translate(ix, armY + 0.115, 0);
      hardwareParts.push(insulator);
    }
  }

  // Pole-mounted cylindrical electrical distribution transformer (`y = 7.05 m`)
  const txParts: THREE.BufferGeometry[] = [];
  const drum = new THREE.CylinderGeometry(0.25, 0.25, 0.88, 14);
  drum.translate(0.34, 7.05, 0);
  txParts.push(drum);
  const lid = new THREE.CylinderGeometry(0.27, 0.26, 0.06, 14);
  lid.translate(0.34, 7.51, 0);
  txParts.push(lid);
  const bracket = new THREE.BoxGeometry(0.28, 0.12, 0.10);
  bracket.translate(0.16, 7.22, 0);
  txParts.push(bracket);
  for (const bz of [-0.09, 0.09]) {
    const bushing = new THREE.CylinderGeometry(0.025, 0.034, 0.22, 8);
    bushing.translate(0.36, 7.64, bz);
    txParts.push(bushing);
  }

  const wood = mergeGeometries(toNonIndexedWithAttrs(woodParts), false)!;
  const hardware = mergeGeometries(toNonIndexedWithAttrs(hardwareParts), false)!;
  const transformer = mergeGeometries(toNonIndexedWithAttrs(txParts), false)!;
  wood.computeBoundingSphere();
  hardware.computeBoundingSphere();
  transformer.computeBoundingSphere();
  return { wood, hardware, transformer };
}

/**
 * Generates utility poles along Sunset Boulevard & side avenues plus sagging
 * catenary multi-wire spans along each block and high-clearance cross-street ties
 * matching the overhead cable silhouette in `images.jpg`.
 */
export function createUtilityGridLayout(): UtilityGridLayout {
  const poles: UtilityPolePlacement[] = [];
  const segments: number[] = [];

  const pushCatenary = (
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    sag: number,
    steps = 7,
  ) => {
    let px = x0;
    let py = y0;
    let pz = z0;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const nx = x0 + (x1 - x0) * t;
      const nz = z0 + (z1 - z0) * t;
      const ny = y0 + (y1 - y0) * t - 4 * t * (1 - t) * sag;
      segments.push(px, py, pz, nx, ny, nz);
      px = nx;
      py = ny;
      pz = nz;
    }
  };

  const wireInsulatorOffsets: Array<[number, number]> = [
    [-0.92, 9.36],
    [-0.32, 9.36],
    [0.92, 9.36],
    [-0.92, 8.54],
    [0.92, 8.54],
  ];

  // Main boulevard (`x = 0`) gets utility poles on both outer sidewalk edges (`x = ±11.85`)
  // and side avenues get outer-curb utility runs (`x = avenue - 11.85`).
  const corridors: Array<{ avenue: number; side: -1 | 1 }> = [
    { avenue: 0, side: -1 },
    { avenue: 0, side: 1 },
    { avenue: -78, side: -1 },
    { avenue: 78, side: 1 },
  ];

  for (const { avenue, side } of corridors) {
    const poleX = avenue + side * 11.85;
    const corridorPoles: UtilityPolePlacement[] = [];
    let idx = 0;
    for (let z = ROAD_START - 14; z >= ROAD_END + 14; z -= 34) {
      if (inCrossStreetZone(z, 6.5)) continue;
      const p: UtilityPolePlacement = {
        x: poleX,
        z,
        avenue,
        side,
        hasTransformer: idx % 3 === 1,
      };
      corridorPoles.push(p);
      poles.push(p);
      idx++;
    }

    // Connect consecutive poles along the avenue with 5 sagging catenary conductors
    for (let i = 0; i < corridorPoles.length - 1; i++) {
      const a = corridorPoles[i];
      const b = corridorPoles[i + 1];
      const span = Math.abs(a.z - b.z);
      if (span > 75) continue;
      const sag = Math.min(0.85, span * 0.015);
      for (const [ox, oy] of wireInsulatorOffsets) {
        pushCatenary(a.x + ox, oy, a.z, b.x + ox, oy, b.z, sag, 7);
      }
    }
  }

  // Crisscrossing overhead cross-boulevard tie spans on Sunset Boulevard (`avenue = 0`)
  // matching the dramatic sky wires in `images.jpg`!
  const leftBoulevard = poles.filter((p) => p.avenue === 0 && p.side === -1);
  const rightBoulevard = poles.filter((p) => p.avenue === 0 && p.side === 1);
  for (let i = 0; i < Math.min(leftBoulevard.length, rightBoulevard.length); i += 2) {
    const lp = leftBoulevard[i];
    const rp = rightBoulevard[i];
    if (Math.abs(lp.z - rp.z) < 8) {
      pushCatenary(lp.x + 0.92, 9.36, lp.z, rp.x - 0.92, 9.36, rp.z, 0.52, 8);
      // Slight diagonal secondary service tie to next pole when nearby
      const rpDiag = rightBoulevard[i + 1];
      if (rpDiag && Math.abs(lp.z - rpDiag.z) < 42) {
        pushCatenary(lp.x + 0.92, 8.54, lp.z, rpDiag.x - 0.92, 8.54, rpDiag.z, 0.64, 8);
      }
    }
  }

  return {
    poles,
    wirePositions: new Float32Array(segments),
  };
}

/* ---------- 4. Skyline Lattice Construction Tower Crane (`images (1).jpg`) ---------- */

export interface TowerCranePlacement {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
}

/**
 * Iconic skyline construction tower crane matching the sunset horizon silhouette
 * in `images (1).jpg`: lattice steel mast, slewing cab, counter-jib with concrete
 * counterweights, 38 m horizontal lattice jib, cathead pendant cables & trolley hook.
 */
export function createTowerCraneGeometry(): {
  steelYellow: THREE.BufferGeometry;
  darkRigging: THREE.BufferGeometry;
  counterweight: THREE.BufferGeometry;
  beaconPos: [number, number, number];
} {
  const yellow: THREE.BufferGeometry[] = [];
  const dark: THREE.BufferGeometry[] = [];
  const concrete: THREE.BufferGeometry[] = [];

  const mastHeight = 44;
  const halfMast = 0.85;
  // 4 corner mast chords
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const chord = new THREE.BoxGeometry(0.14, mastHeight, 0.14);
      chord.translate(sx * halfMast, mastHeight / 2, sz * halfMast);
      yellow.push(chord);
    }
  }
  // Horizontal & diagonal X-bracing bays up the mast
  const bays = 14;
  const bayH = mastHeight / bays;
  for (let b = 0; b < bays; b++) {
    const y0 = b * bayH;
    const ym = y0 + bayH * 0.5;
    for (const s of [-1, 1]) {
      const hX = new THREE.BoxGeometry(halfMast * 2, 0.08, 0.08);
      hX.translate(0, y0 + bayH, s * halfMast);
      yellow.push(hX);

      const hZ = new THREE.BoxGeometry(0.08, 0.08, halfMast * 2);
      hZ.translate(s * halfMast, y0 + bayH, 0);
      yellow.push(hZ);

      const diagLen = Math.hypot(halfMast * 2, bayH);
      const tilt = Math.atan2(halfMast * 2, bayH) * (b % 2 === 0 ? 1 : -1);
      const dFront = new THREE.BoxGeometry(0.065, diagLen, 0.065);
      dFront.rotateZ(tilt);
      dFront.translate(0, ym, s * halfMast);
      yellow.push(dFront);

      const dSide = new THREE.BoxGeometry(0.065, diagLen, 0.065);
      dSide.rotateX(tilt);
      dSide.translate(s * halfMast, ym, 0);
      yellow.push(dSide);
    }
  }

  // Slewing turntable + glazed operator cab (`y = 44.5 m`)
  const turntable = new THREE.CylinderGeometry(1.15, 1.15, 0.65, 12);
  turntable.translate(0, mastHeight + 0.32, 0);
  dark.push(turntable);

  const cab = new THREE.BoxGeometry(1.45, 2.05, 1.75);
  cab.translate(1.15, mastHeight + 1.35, 0.35);
  dark.push(cab);

  // Cathead apex tower (`+7.2 m` above mast)
  const apexH = 7.2;
  const apexY = mastHeight + 0.65;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const strut = new THREE.BoxGeometry(0.11, apexH, 0.11);
      strut.rotateZ(sx * 0.10);
      strut.rotateX(-sz * 0.10);
      strut.translate(sx * 0.45, apexY + apexH / 2, sz * 0.45);
      yellow.push(strut);
    }
  }

  // Horizontal main jib (`+Z` forward `36 m`) + triangular top chord
  const jibY = mastHeight + 1.1;
  const jibLen = 36;
  for (const sx of [-0.68, 0.68]) {
    const bottomChord = new THREE.BoxGeometry(0.12, 0.12, jibLen);
    bottomChord.translate(sx, jibY, jibLen / 2);
    yellow.push(bottomChord);
  }
  const topChord = new THREE.BoxGeometry(0.13, 0.13, jibLen);
  topChord.translate(0, jibY + 1.25, jibLen / 2);
  yellow.push(topChord);

  for (let z = 2; z <= jibLen; z += 3) {
    const cross = new THREE.BoxGeometry(1.36, 0.08, 0.08);
    cross.translate(0, jibY, z);
    yellow.push(cross);
    for (const sx of [-1, 1]) {
      const web = new THREE.BoxGeometry(0.07, 1.42, 0.07);
      web.rotateZ(sx * 0.48);
      web.translate(sx * 0.34, jibY + 0.62, z);
      yellow.push(web);
    }
  }

  // Counter-jib (`-Z` backward `13.5 m`) + concrete counterweight blocks
  const counterLen = 13.5;
  for (const sx of [-0.68, 0.68]) {
    const cBeam = new THREE.BoxGeometry(0.14, 0.22, counterLen);
    cBeam.translate(sx, jibY, -counterLen / 2);
    yellow.push(cBeam);
  }
  for (let k = 0; k < 4; k++) {
    const slab = new THREE.BoxGeometry(1.55, 2.35, 0.68);
    slab.translate(0, jibY - 0.35, -9.8 - k * 0.82);
    concrete.push(slab);
  }

  // Steel pendant suspension rods from cathead apex (`y = apexY + apexH`) to jib & counter-jib
  const topApexY = apexY + apexH;
  const addCable = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r = 0.035) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dy, dz);
    const rod = new THREE.CylinderGeometry(r, r, len, 6);
    const dir = new THREE.Vector3(dx, dy, dz).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    rod.applyQuaternion(quat);
    rod.translate((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
    dark.push(rod);
  };
  addCable(0, topApexY, 0, 0, jibY + 1.25, 27, 0.04);
  addCable(0, topApexY, 0, 0, jibY + 1.25, 14, 0.035);
  addCable(0, topApexY, 0, -0.5, jibY + 0.1, -12.2, 0.04);
  addCable(0, topApexY, 0, 0.5, jibY + 0.1, -12.2, 0.04);

  // Travelling trolley + dual hoist cables + hook block at `z = 22.5 m`
  const trolleyZ = 22.5;
  const trolley = new THREE.BoxGeometry(1.48, 0.34, 1.35);
  trolley.translate(0, jibY - 0.18, trolleyZ);
  dark.push(trolley);
  addCable(-0.22, jibY - 0.35, trolleyZ, -0.22, jibY - 12.5, trolleyZ, 0.025);
  addCable(0.22, jibY - 0.35, trolleyZ, 0.22, jibY - 12.5, trolleyZ, 0.025);
  const hookBlock = new THREE.BoxGeometry(0.68, 0.85, 0.42);
  hookBlock.translate(0, jibY - 12.9, trolleyZ);
  yellow.push(hookBlock);

  const steelYellow = mergeGeometries(toNonIndexedWithAttrs(yellow), false)!;
  const darkRigging = mergeGeometries(toNonIndexedWithAttrs(dark), false)!;
  const counterweight = mergeGeometries(toNonIndexedWithAttrs(concrete), false)!;
  steelYellow.computeBoundingSphere();
  darkRigging.computeBoundingSphere();
  counterweight.computeBoundingSphere();

  return {
    steelYellow,
    darkRigging,
    counterweight,
    beaconPos: [0, topApexY + 0.35, 0],
  };
}

/**
 * Places two skyline tower cranes on mid-block construction sites — including one
 * on the left-forward Sunset horizon (`x = -48, z = -318`) matching `images (1).jpg`!
 */
export function createTowerCranePlacements(): TowerCranePlacement[] {
  return [
    { x: -50, y: 22, z: -322, yaw: 1.18, scale: 1.0 },
    { x: 54, y: 26, z: -578, yaw: -0.92, scale: 1.08 },
  ];
}

/* ----------- 5. Painted Red & Yellow Curb Zones (`images (1).jpg`) ----------- */

export interface PaintedCurbZone {
  x: number;
  y: number;
  z: number;
  length: number;
  kind: "red" | "yellow";
}

/**
 * Generates municipal red Fire-Lane / No-Parking curb zones near intersections &
 * hydrants and yellow Loading-Zone curb strips along the avenues (`images (1).jpg`).
 */
export function createPaintedCurbZones(): PaintedCurbZone[] {
  const zones: PaintedCurbZone[] = [];
  for (const avenue of SIDE_STREETS) {
    for (let b = 0; b < CROSS_STREETS.length - 1; b++) {
      const zHigh = CROSS_STREETS[b] - (CROSS_HALF + 2.6);
      const zLow = CROSS_STREETS[b + 1] + (CROSS_HALF + 2.6);
      const blockLen = zHigh - zLow;
      if (blockLen < 28) continue;

      for (const side of [-1, 1] as const) {
        const curbX = avenue + side * 7.3;
        // Red no-parking corner zones flanking both intersections of the block
        zones.push({ x: curbX, y: 0.073, z: zHigh - 4.2, length: 8.2, kind: "red" });
        zones.push({ x: curbX, y: 0.073, z: zLow + 4.2, length: 8.2, kind: "red" });
        // Mid-block commercial yellow loading zone + mid-block hydrant red zone
        const zMid = (zHigh + zLow) * 0.5;
        zones.push({
          x: curbX,
          y: 0.073,
          z: zMid + (side === 1 ? 11 : -11),
          length: 9.5,
          kind: "yellow",
        });
        zones.push({
          x: curbX,
          y: 0.073,
          z: zMid + (side === 1 ? -14 : 14),
          length: 5.4,
          kind: "red",
        });
      }
    }
  }
  return zones;
}

/* -------- 6. Raised Retroreflective Road Studs / Cat's-Eyes (`images (1).jpg`) -------- */

export interface RoadStudPlacement {
  x: number;
  z: number;
  kind: "amber" | "white";
}

export function createRoadStudLayout(): RoadStudPlacement[] {
  const studs: RoadStudPlacement[] = [];
  for (const avenue of SIDE_STREETS) {
    for (let z = ROAD_START - 6; z >= ROAD_END + 6; z -= 9) {
      if (!inCrossStreetZone(z, 3.5)) {
        // Double-yellow centreline amber studs
        studs.push({ x: avenue - 0.16, z, kind: "amber" });
        studs.push({ x: avenue + 0.16, z, kind: "amber" });
      }
      // Lane-divider white retroreflectors sitting in the gaps between painted dashes
      const zWhite = z - 3;
      if (!inCrossStreetZone(zWhite, 3.5)) {
        studs.push({ x: avenue - 3.5, z: zWhite, kind: "white" });
        studs.push({ x: avenue + 3.5, z: zWhite, kind: "white" });
      }
    }
  }
  return studs;
}

/* ------ 7. Wrought-Iron Courtyard Fences & Manicured Hedges (`images.jpg`) ------ */

export interface CourtyardFenceSpan {
  x: number;
  z: number;
  length: number;
  side: -1 | 1;
}

/**
 * Places architectural wrought-iron picket fence segments & lush boxwood hedges
 * along the outer sidewalk promenade (`x = ±12.22`), leaving generous open gaps
 * for courtyard driveways, storefronts and cross-streets (`images.jpg`).
 */
export function createCourtyardFenceLayout(): CourtyardFenceSpan[] {
  const spans: CourtyardFenceSpan[] = [];
  for (let b = 0; b < CROSS_STREETS.length - 1; b++) {
    const zHigh = CROSS_STREETS[b] - (CROSS_HALF + 8);
    const zLow = CROSS_STREETS[b + 1] + (CROSS_HALF + 8);
    const spanLen = 16;
    for (const side of [-1, 1] as const) {
      const x = side * 12.22;
      // Near-north & near-south landscaped fence runs per block, leaving the central courtyard access wide open
      if (zHigh - zLow > 64) {
        spans.push({ x, z: zHigh - spanLen * 0.5 - 4, length: spanLen, side });
        spans.push({ x, z: zLow + spanLen * 0.5 + 4, length: spanLen, side });
      }
    }
  }
  return spans;
}

/**
 * Builds one modular 4 m wrought-iron spear-picket fence section (`height = 1.28 m`)
 * oriented along the Z axis so spans scale/tile cleanly with crisp vertical pickets.
 */
export function createWroughtIronFenceUnitGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const unitLen = 4.0;

  // End square posts + finial caps
  for (const z of [-unitLen / 2, unitLen / 2]) {
    const post = new THREE.BoxGeometry(0.075, 1.32, 0.075);
    post.translate(0, 0.66, z);
    parts.push(post);
    const cap = new THREE.ConeGeometry(0.058, 0.11, 4);
    cap.rotateY(Math.PI / 4);
    cap.translate(0, 1.37, z);
    parts.push(cap);
  }

  // Top & bottom horizontal rails
  for (const ry of [0.22, 1.14]) {
    const rail = new THREE.BoxGeometry(0.045, 0.045, unitLen);
    rail.translate(0, ry, 0);
    parts.push(rail);
  }

  // Vertical wrought-iron pickets every 0.25 m
  for (let z = -unitLen / 2 + 0.25; z < unitLen / 2 - 0.12; z += 0.25) {
    const picket = new THREE.BoxGeometry(0.024, 1.18, 0.024);
    picket.translate(0, 0.64, z);
    parts.push(picket);
    const spear = new THREE.ConeGeometry(0.024, 0.08, 4);
    spear.translate(0, 1.27, z);
    parts.push(spear);
  }

  const merged = mergeGeometries(toNonIndexedWithAttrs(parts), false)!;
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}
