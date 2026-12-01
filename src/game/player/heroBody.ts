import * as THREE from "three";
import { HERO_PROPORTIONS as P } from "./heroProportions.ts";
import {
  angleDiff,
  applyVertexShade,
  buildSheet,
  gaussian,
  lerp,
  loftBone,
  loftRibbon,
  loftRings,
  mergeGeometries,
  resampleTable,
  smoothstep,
  type LoftRing,
} from "./meshLoft.ts";

/**
 * Anatomy-driven body and clothing.
 *
 * The old hero was assembled from plain ellipses of revolution, so the chest
 * was a barrel, the arm a pipe and the tank top a tent that was wider than the
 * arms. Everything here is built from a *profile table* (breadth and depth per
 * height) plus per-angle muscle bumps, and every garment is an offset of that
 * same body surface. That keeps the clothes sitting on the body instead of
 * around it, and it lets the silhouette carry anatomy: pecs, lats, deltoids,
 * shoulder blades, calves.
 */

interface Profile {
  rx: number;
  rz: number;
  cz: number;
}

type ProfileRow = [y: number, rx: number, rz: number, cz?: number];

function sampleProfile(table: readonly ProfileRow[], y: number): Profile {
  if (y <= table[0][0]) return { rx: table[0][1], rz: table[0][2], cz: table[0][3] ?? 0 };
  const last = table[table.length - 1];
  if (y >= last[0]) return { rx: last[1], rz: last[2], cz: last[3] ?? 0 };
  for (let i = 0; i < table.length - 1; i++) {
    const a = table[i];
    const b = table[i + 1];
    if (y >= a[0] && y <= b[0]) {
      const t = (y - a[0]) / (b[0] - a[0] || 1);
      return {
        rx: lerp(a[1], b[1], t),
        rz: lerp(a[2], b[2], t),
        cz: lerp(a[3] ?? 0, b[3] ?? 0, t),
      };
    }
  }
  return { rx: last[1], rz: last[2], cz: last[3] ?? 0 };
}

/** Angular distance from the front centreline (PI/2), folded to [0, PI]. */
function fromFront(theta: number): number {
  return Math.abs(angleDiff(theta, Math.PI * 0.5));
}

/** Angular distance from the back centreline (-PI/2), folded to [0, PI]. */
function fromBack(theta: number): number {
  return Math.abs(angleDiff(theta, -Math.PI * 0.5));
}

/** Angular distance to the nearest flank (+X or -X). */
function fromFlank(theta: number): number {
  return Math.min(Math.abs(angleDiff(theta, 0)), Math.abs(angleDiff(theta, Math.PI)));
}

const FRONT = Math.PI * 0.5;
const BACK = -Math.PI * 0.5;

/**
 * Torso breadth/depth. The widest point is the armpit line (as in a real
 * ribcage), then the waist narrows and the pelvis widens again.
 */
const TORSO_PROFILE: readonly ProfileRow[] = [
  [0.840, 0.138, 0.098, 0.004],
  [0.900, 0.150, 0.104, 0.004],
  [0.950, 0.154, 0.106, 0.004],
  [1.000, 0.152, 0.104, 0.004],
  [1.050, 0.147, 0.100, 0.000],
  [1.090, 0.144, 0.098, -0.002],
  [1.140, 0.147, 0.100, -0.002],
  [1.190, 0.152, 0.103, -0.001],
  [1.240, 0.158, 0.107, 0.001],
  [1.290, 0.162, 0.110, 0.002],
  [1.330, 0.164, 0.111, 0.002],
  [1.370, 0.163, 0.108, 0.001],
  [1.400, 0.159, 0.104, 0.000],
  [1.425, 0.155, 0.098, -0.003],
  [1.446, 0.147, 0.092, -0.004],
  [1.465, 0.135, 0.085, -0.005],
  [1.488, 0.118, 0.078, -0.006],
  [1.512, 0.094, 0.072, -0.005],
  [1.540, 0.068, 0.062, -0.004],
  [1.575, 0.056, 0.054, -0.003],
];

/** Muscle relief layered on top of the profile table. */
function torsoRelief(y: number, theta: number): number {
  const front = fromFront(theta);
  const back = fromBack(theta);
  const flank = fromFlank(theta);

  // Pectorals: two broad lobes with a sternum valley between them.
  const pecs = gaussian(front, 0.36, 0.26) * gaussian(y, 1.345, 0.055) * 0.013;
  const sternum = -gaussian(front, 0, 0.13) * gaussian(y, 1.345, 0.070) * 0.006;
  // Underside crease where the pec meets the ribcage — the crease that makes a
  // chest read as a chest in flat light.
  const pecCrease = -gaussian(front, 0.30, 0.28) * gaussian(y, 1.300, 0.020) * 0.007;
  // Lats flare towards the back flank below the armpit.
  const lats = gaussian(flank, 0.55, 0.34) * gaussian(y, 1.270, 0.085) * 0.008;
  // Spine channel and shoulder blades.
  const spine = -gaussian(back, 0, 0.14) * gaussian(y, 1.250, 0.130) * 0.007;
  const blades = gaussian(back, 0.62, 0.26) * gaussian(y, 1.315, 0.055) * 0.006;
  // Soft abdominal wall and the rib arch above it.
  const abdomen = gaussian(front, 0, 0.42) * gaussian(y, 1.130, 0.055) * 0.004;
  // Clavicle shelf above the pecs.
  const clavicle = gaussian(front, 0.44, 0.22) * gaussian(y, 1.405, 0.018) * 0.005;
  // Obliques.
  const obliques = gaussian(flank, 0.85, 0.40) * gaussian(y, 1.090, 0.060) * 0.004;

  return pecs + sternum + pecCrease + lats + spine + blades + abdomen + clavicle + obliques;
}

const TORSO_HEM = 0.845;
const TORSO_TOP = 1.575;

export function createTorsoGeometry(): THREE.BufferGeometry {
  const cols = 40;
  const rows = 32;
  const geo = buildSheet(cols, rows, (u, v, out) => {
    const theta = -Math.PI * 0.5 + u * Math.PI * 2;
    const y = lerp(TORSO_HEM, TORSO_TOP, v);
    const profile = sampleProfile(TORSO_PROFILE, y);
    const relief = torsoRelief(y, theta);
    out.set(
      (profile.rx + relief) * Math.cos(theta),
      y - P.chestY,
      profile.cz + (profile.rz + relief) * Math.sin(theta),
    );
  });
  weldSeam(geo, cols);
  applyVertexShade(geo, (p) => {
    const y = p.y + P.chestY;
    const theta = Math.atan2(p.z, p.x);
    // Preserve pure 1.0 above y=1.495 so the neck seam meets the sculpted head seamlessly
    const neckFade = smoothstep(1.500, 1.430, y);
    const front = fromFront(theta);
    const back = fromBack(theta);
    const flank = fromFlank(theta);
    const clavicle = gaussian(front, 0.35, 0.24) * gaussian(y, 1.425, 0.018) * 0.09;
    const jugular = gaussian(front, 0, 0.14) * gaussian(y, 1.438, 0.016) * 0.10;
    const pecUnder = gaussian(front, 0.32, 0.26) * gaussian(y, 1.295, 0.024) * 0.10;
    const sternum = gaussian(front, 0, 0.11) * gaussian(y, 1.345, 0.050) * 0.07;
    const armpit = gaussian(flank, 0, 0.36) * gaussian(y, 1.375, 0.055) * 0.16;
    const spine = gaussian(back, 0, 0.15) * gaussian(y, 1.280, 0.10) * 0.08;
    return 1.0 - neckFade * (clavicle + jugular + pecUnder + sternum + armpit + spine);
  });
  return geo;
}

/** Averages normals across a duplicated u=0/u=1 seam so the tube reads as one surface. */
function weldSeam(geometry: THREE.BufferGeometry, cols: number): void {
  const normal = geometry.getAttribute("normal") as THREE.BufferAttribute;
  const count = normal.count;
  const rows = Math.floor(count / cols);
  for (let r = 0; r < rows; r++) {
    const a = r * cols;
    const b = r * cols + cols - 1;
    const nx = (normal.getX(a) + normal.getX(b)) * 0.5;
    const ny = (normal.getY(a) + normal.getY(b)) * 0.5;
    const nz = (normal.getZ(a) + normal.getZ(b)) * 0.5;
    const len = Math.hypot(nx, ny, nz) || 1;
    normal.setXYZ(a, nx / len, ny / len, nz / len);
    normal.setXYZ(b, nx / len, ny / len, nz / len);
  }
  normal.needsUpdate = true;
}

/* ------------------------------------------------------------------ */
/* Garment: tank top                                                   */
/* ------------------------------------------------------------------ */

/** Cloth sits a couple of centimetres proud of the skin and drapes straight. */
const TANK_PROFILE: readonly ProfileRow[] = [
  [0.885, 0.170, 0.119, 0.004],
  [0.930, 0.168, 0.118, 0.004],
  [0.980, 0.165, 0.116, 0.004],
  [1.030, 0.161, 0.112, 0.004],
  [1.080, 0.156, 0.108, 0.000],
  [1.130, 0.159, 0.110, -0.001],
  [1.180, 0.164, 0.114, 0.000],
  [1.240, 0.172, 0.119, 0.002],
  [1.290, 0.176, 0.122, 0.003],
  [1.330, 0.178, 0.123, 0.003],
  [1.370, 0.177, 0.120, 0.002],
  [1.410, 0.170, 0.113, 0.001],
  [1.450, 0.157, 0.103, -0.003],
  [1.480, 0.142, 0.095, -0.004],
];

const TANK_HEM = 0.888;

/** Side seam angle: her front and back panels meet at the flanks (PI/2 from the front). */
const SIDE = Math.PI * 0.5;

function tankTopEdge(theta: number, frontPanel: boolean): number {
  const a = Math.abs(angleDiff(theta, frontPanel ? FRONT : BACK));
  const neckCenter = frontPanel ? 1.378 : 1.418;
  const neck = neckCenter + (1.458 - neckCenter) * smoothstep(0.16, 0.56, a);
  const arm = 1.458 - 0.132 * smoothstep(0.82, SIDE, a);
  return Math.min(neck, arm);
}

function tankFold(theta: number, y: number): number {
  const front = fromFront(theta);
  const armpitLeft = Math.exp(-Math.pow((theta - 0.98) / 0.30, 2));
  const armpitRight = Math.exp(-Math.pow((angleDiff(theta, Math.PI - 0.98)) / 0.30, 2));
  const tension = (armpitLeft + armpitRight) * Math.sin((1.455 - y) * 26) * 0.0026;
  const vertical = Math.sin(theta * 7.3 + 0.7) * Math.sin(y * 9.1) * 0.0021;
  const gathers = gaussian(y, 0.955, 0.045) * Math.sin(theta * 11 + 1.3) * 0.0022;
  const chestPull = gaussian(front, 0.30, 0.30) * gaussian(y, 1.30, 0.06) * Math.sin(theta * 4.2) * 0.0016;
  return tension + vertical + gathers + chestPull;
}

function tankHemLift(theta: number): number {
  return Math.sin(theta * 5 + 0.4) * 0.0042 + Math.sin(theta * 2.3) * 0.0026;
}

function tankSurfacePoint(theta: number, y: number, lift = 0, foldWobble = true): THREE.Vector3 {
  const profile = sampleProfile(TANK_PROFILE, y);
  const fold = foldWobble ? tankFold(theta, y) : 0;
  return new THREE.Vector3(
    (profile.rx + fold) * Math.cos(theta),
    y + lift - P.chestY,
    profile.cz + (profile.rz + fold) * Math.sin(theta),
  );
}

export function createTankTopParts(): {
  body: THREE.BufferGeometry;
  leftStrap: THREE.BufferGeometry;
  rightStrap: THREE.BufferGeometry;
  neckTrim: THREE.BufferGeometry;
} {
  const cols = 34;
  const rows = 20;
  const panels: THREE.BufferGeometry[] = [];
  const trims: THREE.BufferGeometry[] = [];

  for (const frontPanel of [true, false]) {
    const center = frontPanel ? FRONT : BACK;
    const geometry = buildSheet(cols, rows, (u, v, out) => {
      const theta = center + lerp(-SIDE, SIDE, u);
      const top = tankTopEdge(theta, frontPanel);
      // Cloth hangs from the shoulder: rows crowd near the hem, spread near the seam.
      const y = lerp(TANK_HEM + tankHemLift(theta), top, Math.pow(v, 0.92));
      out.copy(tankSurfacePoint(theta, y, 0));
    });
    applyVertexShade(geometry, (p) => {
      const theta = Math.atan2(p.z - 0.003, p.x);
      const y = p.y + P.chestY;
      // Creases and the shadow under the arm/hem read as fabric without a texture.
      const fold = tankFold(theta, y);
      const armpitShadow = gaussian(Math.abs(angleDiff(theta, 0)), 0, 0.42) * gaussian(y, 1.395, 0.05) * 0.22;
      const hemShadow = gaussian(y, TANK_HEM + 0.03, 0.035) * 0.10;
      return 1.0 + fold * 14 - armpitShadow - hemShadow;
    });
    panels.push(geometry);

    // Binding along the neckline and armhole edges.
    const edge: THREE.Vector3[] = [];
    for (let c = 0; c < cols; c++) {
      const theta = center + lerp(-SIDE, SIDE, cols > 1 ? c / (cols - 1) : 0);
      edge.push(tankSurfacePoint(theta, tankTopEdge(theta, frontPanel) - 0.0016, 0, false));
    }
    trims.push(loftRibbon(edge, 0.0032, 0.0032, 40, 5));
  }

  // Hem binding, closed loop.
  const hemPoints: THREE.Vector3[] = [];
  for (let i = 0; i < 48; i++) {
    const theta = -Math.PI * 0.5 + (i / 48) * Math.PI * 2;
    hemPoints.push(tankSurfacePoint(theta, TANK_HEM + tankHemLift(theta), 0, false));
  }
  const hemTrim = loftRibbon(hemPoints, 0.0038, 0.0034, 76, 5);

  const neckTrim = mergeGeometries([...trims, hemTrim]);
  for (const g of [...trims, hemTrim]) g.dispose();

  /**
   * Straps are a band of cloth draped over the shoulder: an arc from the front
   * panel edge, across the trapezius crest, down to the back panel edge. The
   * band gets its width from an offset along X, so it lies flat on the shoulder
   * instead of standing up like a fin.
   */
  /**
   * Height of the shoulder shelf at (x, z): march down the torso profile and
   * return the first y whose cross-section contains the point. A tank strap has
   * to lie on this shelf — a straight band either sinks into the trapezius or
   * hovers over it, which is exactly what reads as a fin.
   */
  const shoulderTopY = (x: number, z: number): number => {
    for (let y = 1.545; y > 1.380; y -= 0.0015) {
      const profile = sampleProfile(TORSO_PROFILE, y);
      const nx = x / profile.rx;
      const nz = (z - profile.cz) / profile.rz;
      if (nx * nx + nz * nz < 1) return y;
    }
    return 1.396;
  };

  const makeStrap = (side: -1 | 1): THREE.BufferGeometry => {
    // A strap is a patch of the shoulder shelf: it can only sit on the surface,
    // so its rails are the measured shelf height and its ends fold into the rim.
    const inner = 0.095;
    const outer = 0.141;
    const geo = buildSheet(
      6,
      18,
      (u, v, out) => {
        const x = inner + (outer - inner) * u;
        const z = -0.092 + 0.184 * v;
        let y = shoulderTopY(x, z) + 0.0045;
        // Round the band across its width, then tuck both rails down so the free
        // edges follow the shoulder as it falls away instead of hovering.
        y += 0.0022 * Math.sin(u * Math.PI);
        y -= 0.013 * smoothstep(0.78, 1.0, u);
        y -= 0.008 * smoothstep(0.22, 0.0, u);
        y -= 0.020 * smoothstep(0.054, 0.092, Math.abs(z));
        out.set(side * x, y, z);
      },
      (u, v) => [u, v],
    );
    if (side < 0 && geo.index) {
      const idx = geo.index.array;
      const flipped: number[] = [];
      for (let i = 0; i < idx.length; i += 3) {
        flipped.push(idx[i], idx[i + 2], idx[i + 1]);
      }
      geo.setIndex(flipped);
      geo.computeVertexNormals();
    }
    geo.translate(0, -P.chestY, 0);
    applyVertexShade(geo, () => 1.0);
    return geo;
  };

  const leftStrap = makeStrap(1);
  const rightStrap = makeStrap(-1);

  const body = mergeGeometries(panels);
  for (const g of panels) g.dispose();

  return { body, leftStrap, rightStrap, neckTrim };
}

/* ------------------------------------------------------------------ */
/* Arms                                                                */
/* ------------------------------------------------------------------ */

function armRing(y: number, rx: number, rz: number, bump?: (theta: number) => number, cx?: number, cz?: number): LoftRing {
  return { y, rx, rz, cx, cz, bump };
}

/** Deltoid, biceps and triceps as one watertight loft from shoulder cap to elbow. */
export function createUpperArmGeometry(side: -1 | 1): THREE.BufferGeometry {
  const len = P.upperArmLength;
  const rings: LoftRing[] = [];
  const rows: Array<[y: number, r: number, deltoid: number]> = [
    [0.014, 0.020, 0],
    [0.008, 0.040, 0.3],
    [0.000, 0.055, 0.75],
    [-0.012, 0.059, 1.0],
    [-0.028, 0.060, 1.0],
    [-0.048, 0.059, 0.9],
    [-0.070, 0.055, 0.62],
    [-0.100, 0.053, 0.34],
    [-0.135, 0.050, 0.16],
    [-0.175, 0.046, 0.06],
    [-0.215, 0.042, 0],
    [-0.255, 0.039, 0],
    [-len, 0.036, 0],
  ];
  const radius = resampleTable(
    rows.map(([y, r]) => [y, r] as [number, number]),
    22,
  );
  const deltoidWeight = (y: number) => smoothstep(-0.085, 0.004, y);
  for (const [y, r] of radius) {
    rings.push(
      armRing(
        y,
        r,
        r * 1.04,
        (theta: number) => {
          const front = fromFront(theta);
          const back = fromBack(theta);
          // Three deltoid heads give the shoulder a lobed, muscular cap.
          const heads =
            deltoidWeight(y) *
            (0.0040 * Math.cos(theta * 3 + 0.4) - 0.0030 * gaussian(fromFront(theta), 0, 0.55));
          const biceps = gaussian(front, 0.15, 0.58) * gaussian(y, -0.100, 0.050) * 0.0068;
          const triceps = gaussian(back, 0.10, 0.58) * gaussian(y, -0.128, 0.060) * 0.0055;
          return heads + biceps + triceps;
        },
        side * 0.002,
        0.002,
      ),
    );
  }
  const armGeo = loftRings(rings, 18, true, true);
  applyVertexShade(armGeo, (p) => {
    const theta = Math.atan2(p.z, p.x);
    const inner = gaussian(Math.abs(angleDiff(theta, side > 0 ? Math.PI : 0)), 0, 0.72) * 0.11;
    const deltoidGroove = gaussian(p.y, -0.072, 0.018) * 0.07;
    const elbowFold = gaussian(p.y, -len + 0.015, 0.024) * gaussian(fromFront(theta), 0, 0.7) * 0.09;
    return 1.0 - inner - deltoidGroove - elbowFold;
  });
  return armGeo;
}

/** Forearm with brachioradialis swell, olecranon bump and a flattened wrist. */
export function createForearmGeometry(side: -1 | 1): THREE.BufferGeometry {
  const len = P.forearmLength;
  const rows: Array<[y: number, rx: number, rz: number]> = [
    [0.086, 0.027, 0.028],
    [0.062, 0.031, 0.032],
    [0.040, 0.034, 0.035],
    [0.026, 0.037, 0.038],
    [0.014, 0.040, 0.042],
    [-0.006, 0.043, 0.045],
    [-0.030, 0.044, 0.045],
    [-0.060, 0.042, 0.042],
    [-0.095, 0.038, 0.037],
    [-0.135, 0.034, 0.033],
    [-0.175, 0.030, 0.029],
    [-0.215, 0.026, 0.024],
    [-0.245, 0.024, 0.021],
    [-len, 0.023, 0.019],
  ];
  const smooth = resampleTable(
    rows.map(([y, r]) => [y, r] as [number, number]),
    18,
  );
  const smoothRz = resampleTable(
    rows.map(([y, , rz]) => [y, rz] as [number, number]),
    18,
  );
  const rings: LoftRing[] = smooth.map(([y, rx], i) =>
    armRing(
      y,
      rx,
      smoothRz[i][1],
      (theta: number) => {
        const front = fromFront(theta);
        const back = fromBack(theta);
        const brachio = gaussian(front, 0.55, 0.40) * gaussian(y, -0.030, 0.030) * 0.005;
        const olecranon = gaussian(back, 0, 0.55) * gaussian(y, 0.030, 0.022) * 0.006;
        const flexor = gaussian(y, -0.090, 0.040) * 0.0025;
        return brachio + olecranon + flexor;
      },
      -side * 0.001,
      0.001,
    ),
  );
  const forearmGeo = loftRings(rings, 16, true, true);
  applyVertexShade(forearmGeo, (p) => {
    const theta = Math.atan2(p.z, p.x);
    const inner = gaussian(Math.abs(angleDiff(theta, side > 0 ? Math.PI : 0)), 0, 0.72) * 0.08;
    const crease = gaussian(p.y, 0.015, 0.024) * gaussian(fromFront(theta), 0, 0.7) * 0.09;
    return 1.0 - inner - crease;
  });
  return forearmGeo;
}

/* ------------------------------------------------------------------ */
/* Hand                                                                */
/* ------------------------------------------------------------------ */

/** Returns the palm (with thenar pad) and the four fingers as separate meshes. */
export function createHandParts(side: -1 | 1): {
  palmAndThumb: THREE.BufferGeometry;
  fingers: THREE.BufferGeometry;
  knuckleY: number;
} {
  const palmRows: Array<[y: number, rx: number, rz: number]> = [
    [0.008, 0.020, 0.026],
    [-0.010, 0.022, 0.032],
    [-0.030, 0.022, 0.038],
    [-0.050, 0.021, 0.041],
    [-0.068, 0.020, 0.042],
    [-0.082, 0.018, 0.040],
    [-0.090, 0.015, 0.036],
  ];
  const rings: LoftRing[] = palmRows.map(([y, rx, rz]) => ({
    y,
    rx,
    rz,
    cz: 0.002,
    bump: (theta: number) => {
      const front = fromFront(theta);
      // Thenar pad and the heel of the palm.
      const thenar = gaussian(front, 0, 0.75) * gaussian(y, -0.026, 0.020) * 0.0065;
      // Hypothenar (pinky side) is thinner.
      const hypothenar = gaussian(fromBack(theta), 0, 0.8) * gaussian(y, -0.040, 0.030) * 0.0025;
      return thenar + hypothenar;
    },
  }));
  const palm = loftRings(rings, 12, true, true);

  const parts: THREE.BufferGeometry[] = [palm];

  // Thumb: two phalanges off the thenar, pointing forward and slightly inboard.
  const thumbBase = new THREE.Vector3(-side * 0.004, -0.026, 0.028);
  const thumbMid = new THREE.Vector3(-side * 0.016, -0.050, 0.042);
  const thumbTip = new THREE.Vector3(-side * 0.023, -0.068, 0.045);
  parts.push(loftBone(thumbBase, thumbMid, 0.0115, 0.0102, 7, 2));
  parts.push(loftBone(thumbMid, thumbTip, 0.0102, 0.0090, 7, 2));
  const thumbKnuckle = new THREE.SphereGeometry(0.0112, 6, 5);
  thumbKnuckle.translate(thumbMid.x, thumbMid.y, thumbMid.z);
  parts.push(thumbKnuckle);
  const thumbPad = new THREE.SphereGeometry(0.0094, 6, 5);
  thumbPad.translate(thumbTip.x, thumbTip.y, thumbTip.z);
  parts.push(thumbPad);

  const knuckleY = -0.082;
  const fingerSpecs: Array<{ z: number; length: number; radius: number; curl: number }> = [
    { z: 0.0270, length: 0.066, radius: 0.0096, curl: 0.62 },
    { z: 0.0090, length: 0.073, radius: 0.0099, curl: 0.68 },
    { z: -0.0100, length: 0.068, radius: 0.0093, curl: 0.76 },
    { z: -0.0280, length: 0.055, radius: 0.0081, curl: 0.86 },
  ];

  const fingerParts: THREE.BufferGeometry[] = [];
  for (const spec of fingerSpecs) {
    // Relaxed hand: fingers fall down and curl toward the palm.
    const axis = new THREE.Vector3(0, 0, 1);
    let p = new THREE.Vector3(0, knuckleY, spec.z + 0.002);
    let dir = new THREE.Vector3(0, -1, 0);
    let r = spec.radius;
    const segments = [0.42, 0.33, 0.25];
    const curls = [spec.curl * 0.55, spec.curl * 0.95, spec.curl * 0.85];
    for (let i = 0; i < segments.length; i++) {
      dir = dir.clone().applyAxisAngle(axis, -side * curls[i]);
      // Fingers spread slightly across the palm.
      const spread = (spec.z / 0.03) * 0.010;
      dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), side * spread * i * 0.5);
      const next = p.clone().addScaledVector(dir, spec.length * segments[i]);
      const rNext = r * (i === 2 ? 0.74 : 0.92);
      fingerParts.push(loftBone(p, next, r, rNext, 7, 2));
      const joint = new THREE.SphereGeometry(r * 0.98, 6, 5);
      joint.translate(next.x, next.y, next.z);
      fingerParts.push(joint);
      p = next;
      r = rNext;
    }
  }

  const fingers = mergeGeometries(fingerParts);
  for (const g of fingerParts) g.dispose();
  // Fingers are built in wrist space but pivot at the knuckle group.
  fingers.translate(0, -knuckleY, 0);
  applyVertexShade(fingers, (p) => 0.94 + 0.06 * smoothstep(-0.045, 0.0, p.y));
  const palmAndThumb = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  applyVertexShade(palmAndThumb, (p) => 0.94 + 0.06 * smoothstep(-0.08, -0.01, p.y));

  return { palmAndThumb, fingers, knuckleY };
}

/* ------------------------------------------------------------------ */
/* Legs                                                                */
/* ------------------------------------------------------------------ */

export function createThighGeometry(): THREE.BufferGeometry {
  const rings: LoftRing[] = [];
  const rows: Array<[y: number, r: number]> = [
    [-0.020, 0.087],
    [-0.080, 0.089],
    [-0.160, 0.085],
    [-0.240, 0.079],
    [-0.310, 0.072],
    [-0.380, 0.066],
    [-0.430, 0.061],
  ];
  for (const [y, r] of rows) {
    rings.push({
      y,
      rx: r,
      rz: r * 1.02,
      bump: (theta: number) => {
        const front = fromFront(theta);
        const back = fromBack(theta);
        const quad = gaussian(front, 0.12, 0.55) * gaussian(y, -0.170, 0.100) * 0.008;
        const inner = gaussian(fromFlank(theta), 0.4, 0.5) * gaussian(y, -0.260, 0.070) * 0.004;
        const hamstring = gaussian(back, 0.10, 0.6) * gaussian(y, -0.150, 0.090) * 0.005;
        return quad + inner + hamstring;
      },
    });
  }
  const thighGeo = loftRings(rings, 20, true, true);
  applyVertexShade(thighGeo, (p) => {
    const hemShadow = smoothstep(-0.34, -0.25, p.y) * 0.12;
    const kneeRim = gaussian(p.y, -0.415, 0.024) * 0.06;
    return 1.0 - hemShadow - kneeRim;
  });
  return thighGeo;
}

export function createShinParts(): { skin: THREE.BufferGeometry; sock: THREE.BufferGeometry } {
  const len = P.shinLength;
  const rows: Array<[y: number, r: number]> = [
    [0.032, 0.058],
    [0.004, 0.058],
    [-0.030, 0.057],
    [-0.070, 0.055],
    [-0.105, 0.054],
    [-0.140, 0.051],
    [-0.190, 0.046],
    [-0.250, 0.040],
    [-0.310, 0.036],
    [-0.360, 0.034],
    [-len, 0.033],
  ];
  const rings: LoftRing[] = rows.map(([y, r]) => ({
    y,
    rx: r,
    rz: r * 1.06,
    cz: -0.002,
    bump: (theta: number) => {
      const back = fromBack(theta);
      const front = fromFront(theta);
      // Gastrocnemius belly high on the calf, soleus below it.
      const calf = gaussian(back, 0.15, 0.75) * gaussian(y, -0.118, 0.055) * 0.014;
      const calfLow = gaussian(back, 0.20, 0.85) * gaussian(y, -0.200, 0.050) * 0.006;
      const shinBone = gaussian(front, 0, 0.35) * gaussian(y, -0.090, 0.090) * 0.0035;
      return calf + calfLow + shinBone;
    },
  }));
  const skin = loftRings(rings, 16, true, true);
  applyVertexShade(skin, (p) => {
    const theta = Math.atan2(p.z + 0.002, p.x);
    const popliteal = gaussian(fromBack(theta), 0, 0.55) * gaussian(p.y, -0.015, 0.035) * 0.12;
    const calfUnder = gaussian(fromBack(theta), 0.22, 0.75) * gaussian(p.y, -0.175, 0.035) * 0.08;
    return 1.0 - popliteal - calfUnder;
  });

  const sockRings: LoftRing[] = [
    { y: -len - 0.014, rx: 0.034, rz: 0.036, cz: -0.002 },
    { y: -len + 0.014, rx: 0.035, rz: 0.037, cz: -0.002 },
    { y: -len + 0.048, rx: 0.038, rz: 0.040, cz: -0.002 },
    { y: -len + 0.074, rx: 0.039, rz: 0.041, cz: -0.002 },
  ];
  const sock = loftRings(sockRings, 18, false, true);
  return { skin, sock };
}

/* ------------------------------------------------------------------ */
/* Footwear                                                            */
/* ------------------------------------------------------------------ */

interface ShoeSection {
  z: number;
  width: number;
  height: number;
  centerY: number;
}

function loftAlongZ(sections: readonly ShoeSection[], cols: number, capStart: boolean, capEnd: boolean): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const rows = sections.length;

  for (let i = 0; i < rows; i++) {
    const s = sections[i];
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const theta = u * Math.PI * 2;
      // Superellipse cross-section: a shoe is a rounded box, not a circle.
      const ex = Math.sign(Math.cos(theta)) * Math.pow(Math.abs(Math.cos(theta)), 0.72);
      const ey = Math.sign(Math.sin(theta)) * Math.pow(Math.abs(Math.sin(theta)), 0.72);
      positions.push(ex * s.width, s.centerY + ey * s.height * 0.5, s.z);
      uvs.push(u, i / (rows - 1));
    }
  }

  const stride = cols + 1;
  for (let i = 0; i < rows - 1; i++) {
    for (let c = 0; c < cols; c++) {
      const a = i * stride + c;
      const b = (i + 1) * stride + c;
      const d = (i + 1) * stride + c + 1;
      const e = i * stride + c + 1;
      indices.push(a, e, b, b, e, d);
    }
  }

  if (capStart) {
    const s = sections[0];
    const idx = positions.length / 3;
    positions.push(0, s.centerY, s.z);
    uvs.push(0.5, 0);
    for (let c = 0; c < cols; c++) indices.push(idx, c + 1, c);
  }
  if (capEnd) {
    const s = sections[rows - 1];
    const idx = positions.length / 3;
    positions.push(0, s.centerY, s.z);
    uvs.push(0.5, 1);
    const base = (rows - 1) * stride;
    for (let c = 0; c < cols; c++) indices.push(idx, base + c, base + c + 1);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function createSneakerParts(): {
  outsole: THREE.BufferGeometry;
  midsole: THREE.BufferGeometry;
  upper: THREE.BufferGeometry;
  laces: THREE.BufferGeometry;
} {
  const groundY = -P.ankleY;
  // Foot length ~0.28 m: heel behind the ankle, toe box well ahead of it.
  const soleOutline: Array<[z: number, w: number]> = [
    [-0.074, 0.025],
    [-0.062, 0.035],
    [-0.035, 0.042],
    [0.000, 0.045],
    [0.045, 0.047],
    [0.090, 0.047],
    [0.128, 0.045],
    [0.158, 0.038],
    [0.174, 0.027],
    [0.181, 0.015],
  ];

  const outsoleSections: ShoeSection[] = soleOutline.map(([z, w]) => ({
    z,
    width: w,
    height: 0.022,
    centerY: groundY + 0.011,
  }));
  const outsole = loftAlongZ(outsoleSections, 16, true, true);

  const midsoleSections: ShoeSection[] = soleOutline.map(([z, w]) => ({
    z,
    width: w * 1.005,
    height: 0.024,
    centerY: groundY + 0.030,
  }));
  const midsole = loftAlongZ(midsoleSections, 16, true, true);

  // Upper: compact athletic low-top court sneaker — sculpted heel counter, tapered vamp, neat toe box.
  const upperSections: ShoeSection[] = [
    { z: -0.072, width: 0.025, height: 0.068, centerY: groundY + 0.070 },
    { z: -0.060, width: 0.034, height: 0.082, centerY: groundY + 0.076 },
    { z: -0.038, width: 0.040, height: 0.082, centerY: groundY + 0.070 },
    { z: -0.012, width: 0.043, height: 0.068, centerY: groundY + 0.060 },
    { z: 0.020, width: 0.045, height: 0.056, centerY: groundY + 0.054 },
    { z: 0.056, width: 0.045, height: 0.048, centerY: groundY + 0.050 },
    { z: 0.096, width: 0.044, height: 0.043, centerY: groundY + 0.047 },
    { z: 0.134, width: 0.041, height: 0.039, centerY: groundY + 0.044 },
    { z: 0.164, width: 0.034, height: 0.035, centerY: groundY + 0.041 },
    { z: 0.179, width: 0.022, height: 0.029, centerY: groundY + 0.038 },
  ];
  const upperBody = loftAlongZ(upperSections, 16, true, true);

  // Collar/tongue: a raised padded rim around the ankle opening.
  const collar = new THREE.TorusGeometry(0.036, 0.009, 6, 14);
  collar.rotateX(Math.PI / 2.4);
  collar.scale(1.0, 1.0, 0.72);
  collar.translate(0, groundY + 0.065, -0.010);

  const tongue = new THREE.BoxGeometry(0.036, 0.048, 0.012, 1, 1, 1);
  tongue.rotateX(-0.52);
  tongue.translate(0, groundY + 0.077, 0.040);

  const heelTab = new THREE.BoxGeometry(0.020, 0.024, 0.007);
  heelTab.rotateX(0.18);
  heelTab.translate(0, groundY + 0.092, -0.064);

  // Subtle sculpted side saddle/eyestay flaps hugging the midfoot
  const saddleL = new THREE.BoxGeometry(0.007, 0.028, 0.064);
  saddleL.rotateZ(-0.18);
  saddleL.translate(0.040, groundY + 0.056, 0.020);
  const saddleR = new THREE.BoxGeometry(0.007, 0.028, 0.064);
  saddleR.rotateZ(0.18);
  saddleR.translate(-0.040, groundY + 0.056, 0.020);

  const upper = mergeGeometries([upperBody, collar, tongue, heelTab, saddleL, saddleR]);
  for (const g of [upperBody, collar, tongue, heelTab, saddleL, saddleR]) g.dispose();

  // Realistic criss-cross X-lacing across the vamp
  const laceGeos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    const zPos = lerp(0.094, 0.046, t);
    const yPos = groundY + lerp(0.052, 0.072, t);
    for (const s of [-1, 1]) {
      const bar = new THREE.CylinderGeometry(0.0020, 0.0020, 0.040, 5);
      bar.rotateZ(Math.PI / 2);
      bar.rotateY(s * 0.42);
      bar.rotateX(-0.22);
      bar.translate(0, yPos, zPos);
      laceGeos.push(bar);
    }
  }
  const laces = mergeGeometries(laceGeos);
  for (const g of laceGeos) g.dispose();

  return { outsole, midsole, upper, laces };
}

/* ------------------------------------------------------------------ */
/* Cargo shorts                                                        */
/* ------------------------------------------------------------------ */

const SHORTS_PROFILE: readonly ProfileRow[] = [
  [0.778, 0.150, 0.086, 0.004],
  [0.800, 0.168, 0.102, 0.004],
  [0.840, 0.180, 0.122, 0.004],
  [0.900, 0.178, 0.120, 0.004],
  [0.950, 0.172, 0.117, 0.004],
  [1.000, 0.164, 0.113, 0.004],
  [1.036, 0.157, 0.109, 0.004],
];

export function createCargoShortsPelvisGeometry(): THREE.BufferGeometry {
  const cols = 34;
  const rows = 14;
  const geo = buildSheet(cols, rows, (u, v, out) => {
    const theta = -Math.PI * 0.5 + u * Math.PI * 2;
    // The hem climbs at the front and back centre so the crotch notch tucks into
    // the leg tubes instead of hanging below them as a bowl.
    const crotch =
      0.052 * gaussian(fromFront(theta), 0, 0.55) + 0.046 * gaussian(fromBack(theta), 0, 0.5);
    const y = lerp(0.778 + crotch, 1.036, v);
    const profile = sampleProfile(SHORTS_PROFILE, y);
    // Seat volume behind, flat-ish front with a soft fly crease.
    const seat = gaussian(fromBack(theta), 0.35, 0.55) * gaussian(y, 0.865, 0.055) * 0.012;
    const fly = -gaussian(fromFront(theta), 0.10, 0.18) * gaussian(y, 0.930, 0.060) * 0.0035;
    const pocket = gaussian(fromFlank(theta), 0.55, 0.35) * gaussian(y, 0.960, 0.045) * 0.004;
    out.set(
      (profile.rx + seat + fly + pocket) * Math.cos(theta),
      y - P.hipY,
      profile.cz + (profile.rz + seat + pocket) * Math.sin(theta),
    );
  });
  weldSeam(geo, cols);
  applyVertexShade(geo, (p) => {
    const theta = Math.atan2(p.z - 0.004, p.x);
    const y = p.y + P.hipY;
    const crease = gaussian(y, 0.860, 0.030) * 0.08;
    const flyShade = gaussian(Math.abs(angleDiff(theta, FRONT)), 0, 0.16) * gaussian(y, 0.930, 0.055) * 0.12;
    return 1.0 - crease - flyShade;
  });
  return geo;
}

export function createCargoShortsLegGeometry(side: -1 | 1): THREE.BufferGeometry {
  // The leg tube starts high inside the pelvis shell so the join is hidden and
  // never opens into a ledge at the seat.
  const top = 0.886;
  const hem = 0.492;
  const rings: LoftRing[] = [];
  const rows: Array<[number, number]> = [
    [top, 0.087],
    [0.840, 0.088],
    [0.790, 0.089],
    [0.740, 0.089],
    [0.680, 0.088],
    [0.620, 0.087],
    [0.560, 0.085],
    [hem + 0.014, 0.083],
    [hem, 0.082],
  ];
  for (const [y, r] of rows) {
    rings.push({
      y: y - P.hipY,
      cx: side * 0.006,
      rx: r,
      rz: r * 1.02,
      bump: (theta: number) => {
        const outer = gaussian(Math.abs(angleDiff(theta, side > 0 ? 0 : Math.PI)), 0, 0.55);
        // Cargo pocket slab on the outside of the thigh, with a seam shadow below it.
        const pocket = outer * gaussian(y, 0.640, 0.075) * 0.008;
        const pocketEdge = -outer * gaussian(y, 0.575, 0.014) * 0.004;
        // Loose cloth folds.
        const folds = Math.sin(theta * 6 + y * 14) * 0.0022 * smoothstep(0.86, 0.55, y);
        return pocket + pocketEdge + folds;
      },
      lift: (theta: number) => -Math.abs(Math.cos(theta * 0.5)) * 0.0,
    });
  }
  const leg = loftRings(rings, 18, true, true);
  applyVertexShade(leg, (p) => {
    const y = p.y + P.hipY;
    const theta = Math.atan2(p.z, p.x);
    const outer = gaussian(Math.abs(angleDiff(theta, side > 0 ? 0 : Math.PI)), 0, 0.6);
    const pocketShadow = outer * gaussian(y, 0.575, 0.020) * 0.16;
    const hemShadow = gaussian(y, hem + 0.03, 0.028) * 0.12;
    return 1.0 - pocketShadow - hemShadow;
  });
  return leg;
}

export function createShortsBeltParts(): { belt: THREE.BufferGeometry; buckle: THREE.BufferGeometry } {
  const beltRings: LoftRing[] = [
    { y: 1.006 - P.hipY, rx: 0.152, rz: 0.107, cz: 0.004 },
    { y: 1.028 - P.hipY, rx: 0.1525, rz: 0.1075, cz: 0.004 },
    { y: 1.038 - P.hipY, rx: 0.150, rz: 0.105, cz: 0.004 },
  ];
  const beltBase = loftRings(beltRings, 30, true, true);
  const beltParts: THREE.BufferGeometry[] = [beltBase];
  // 5 tailored belt loops around the waistband
  for (const ang of [0.42, -0.42, 1.38, -1.38, Math.PI]) {
    const loop = new THREE.BoxGeometry(0.011, 0.036, 0.010);
    const rx = 0.153;
    const rz = 0.108;
    const lx = rx * Math.sin(ang);
    const lz = 0.004 + rz * Math.cos(ang);
    loop.rotateY(ang);
    loop.translate(lx, 1.022 - P.hipY, lz);
    beltParts.push(loop);
  }
  const belt = mergeGeometries(beltParts);
  for (const g of beltParts) g.dispose();

  const frame = new THREE.BoxGeometry(0.038, 0.026, 0.010);
  frame.translate(0, 1.022 - P.hipY, 0.106);
  const prong = new THREE.BoxGeometry(0.005, 0.028, 0.013);
  prong.translate(-0.009, 1.022 - P.hipY, 0.107);
  const buckle = mergeGeometries([frame, prong]);
  frame.dispose();
  prong.dispose();

  return { belt, buckle };
}

/* ------------------------------------------------------------------ */
/* Accessories                                                         */
/* ------------------------------------------------------------------ */

/** Thin chain resting on the cloth, dipping into a shallow V above the neckline. */
export function createNecklaceGeometry(): THREE.BufferGeometry {
  const points: THREE.Vector3[] = [];
  const count = 26;
  for (let i = 0; i <= count; i++) {
    const u = i / count;
    const theta = lerp(FRONT - 1.95, FRONT + 1.95, u);
    const dip = Math.sin(u * Math.PI);
    const y = 1.436 - dip * 0.088;
    const profile = sampleProfile(TANK_PROFILE, y);
    const radius = 0.0042;
    points.push(
      new THREE.Vector3(
        (profile.rx + radius + 0.002) * Math.cos(theta),
        y + dip * 0.004 - P.chestY,
        profile.cz + (profile.rz + radius + 0.002) * Math.sin(theta),
      ),
    );
  }
  return loftRibbon(points, 0.0016, 0.0016, 72, 5);
}

export function createWristAccessoryParts(side: -1 | 1): {
  strap: THREE.BufferGeometry;
  caseMetal?: THREE.BufferGeometry;
  dial?: THREE.BufferGeometry;
} {
  if (side === 1) {
    const strap = new THREE.TorusGeometry(0.0245, 0.0050, 8, 18);
    strap.rotateX(Math.PI / 2);
    strap.scale(0.92, 1.30, 1.12);
    strap.computeVertexNormals();
    const caseMetal = new THREE.CylinderGeometry(0.0155, 0.0158, 0.0075, 16);
    caseMetal.rotateZ(Math.PI / 2);
    caseMetal.translate(0.019, 0.0, 0);
    const dial = new THREE.CylinderGeometry(0.0120, 0.0120, 0.0022, 16);
    dial.rotateZ(Math.PI / 2);
    dial.translate(0.0225, 0.0, 0);
    return { strap, caseMetal, dial };
  }
  const strap = new THREE.TorusGeometry(0.0252, 0.0044, 7, 16);
  strap.rotateX(Math.PI / 2);
  strap.scale(1, 1.00, 1);
  const second = new THREE.TorusGeometry(0.0256, 0.0038, 7, 16);
  second.rotateX(Math.PI / 2);
  second.translate(0, 0.011, 0);
  const strapGeos = [strap, second];
  const merged = mergeGeometries(strapGeos);
  for (const g of strapGeos) g.dispose();
  return { strap: merged };
}
