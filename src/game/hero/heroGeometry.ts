import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Sculpted anatomical and garment geometry for the hero protagonist.
 *
 * Coordinate convention in every part's local space:
 *   +Y = up (for limbs, proximal joint sits at y = 0 and bone runs down toward -Y)
 *   +Z = anatomical front (face, chest, kneecap, toes)
 *   -Z = anatomical back (cap bill, shoulder blades, calves, heels)
 *   +X = anatomical left (wristwatch side)
 *   -X = anatomical right (corded bracelet side)
 *
 * UV convention on lofted shells:
 *   u = 0.5 is dead-centre front (+Z); the seam u = 0 / 1 sits on the centre back (-Z).
 */

export interface HarmonicLobe {
  /** Angular frequency around circumference (theta = 0 is +Z front, pi/2 is +X left, pi is -Z back). */
  frequency: number;
  /** Phase offset in radians. */
  phase?: number;
  /** Radial displacement in metres. */
  amplitude: number;
}

export interface LoftSlice {
  /** Axial position in metres. */
  y: number;
  /** Half-width along X in metres. */
  rx: number;
  /** Half-depth toward +Z (front) in metres. */
  rzFront: number;
  /** Half-depth toward -Z (back) in metres. */
  rzBack: number;
  /** Centre offset along X in metres. */
  ox?: number;
  /** Centre offset along Z in metres. */
  oz?: number;
  /** Optional circumferential sculpting harmonics for muscles, jaw, nose or cloth drape. */
  lobes?: readonly HarmonicLobe[];
}

export interface LoftOptions {
  radialSegments?: number;
  capStart?: boolean;
  capEnd?: boolean;
  /** Optional vertex colour applied across the whole part (useful before merging multi-part meshes). */
  color?: string;
}

function sampleSlicePoint(slice: LoftSlice, theta: number): { x: number; y: number; z: number } {
  // theta = 0 -> +Z (front), theta = pi/2 -> +X (left), theta = pi -> -Z (back), theta = -pi/2 -> -X (right)
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  const rz = cosT >= 0 ? slice.rzFront : slice.rzBack;
  let radialBoost = 0;
  if (slice.lobes) {
    for (const lobe of slice.lobes) {
      radialBoost += lobe.amplitude * Math.cos(lobe.frequency * theta + (lobe.phase ?? 0));
    }
  }
  const rx = Math.max(0.0005, slice.rx + radialBoost);
  const depth = Math.max(0.0005, rz + radialBoost);
  return {
    x: (slice.ox ?? 0) + sinT * rx,
    y: slice.y,
    z: (slice.oz ?? 0) + cosT * depth,
  };
}

export function createLoftedGeometry(
  rawSlices: readonly LoftSlice[],
  options: LoftOptions = {},
): THREE.BufferGeometry {
  if (rawSlices.length < 2) {
    throw new Error("createLoftedGeometry requires at least two slices");
  }
  const radial = Math.max(8, Math.floor(options.radialSegments ?? 24));
  const slices: LoftSlice[] = [];

  if (options.capStart) {
    const first = rawSlices[0];
    const next = rawSlices[1];
    const dir = Math.sign(first.y - next.y) || 1;
    const capH = Math.min(0.028, (first.rx + first.rzFront + first.rzBack) * 0.22);
    slices.push(
      { y: first.y + dir * capH, rx: 0.001, rzFront: 0.001, rzBack: 0.001, ox: first.ox, oz: first.oz },
      {
        y: first.y + dir * capH * 0.45,
        rx: first.rx * 0.68,
        rzFront: first.rzFront * 0.68,
        rzBack: first.rzBack * 0.68,
        ox: first.ox,
        oz: first.oz,
      },
    );
  }

  for (const s of rawSlices) slices.push(s);

  if (options.capEnd) {
    const last = rawSlices[rawSlices.length - 1];
    const prev = rawSlices[rawSlices.length - 2];
    const dir = Math.sign(last.y - prev.y) || -1;
    const capH = Math.min(0.028, (last.rx + last.rzFront + last.rzBack) * 0.22);
    slices.push(
      {
        y: last.y + dir * capH * 0.45,
        rx: last.rx * 0.68,
        rzFront: last.rzFront * 0.68,
        rzBack: last.rzBack * 0.68,
        ox: last.ox,
        oz: last.oz,
      },
      { y: last.y + dir * capH, rx: 0.001, rzFront: 0.001, rzBack: 0.001, ox: last.ox, oz: last.oz },
    );
  }

  const ringCount = slices.length;
  const cols = radial + 1;
  const positions = new Float32Array(ringCount * cols * 3);
  const uvs = new Float32Array(ringCount * cols * 2);
  const indices: number[] = [];

  // Normalize V linearly from minY (v = 0, canvas bottom) to maxY (v = 1, canvas top)
  // so 2D painted features align to 3D sculpted heights to the millimetre.
  let minY = Infinity;
  let maxY = -Infinity;
  for (const s of slices) {
    if (s.y < minY) minY = s.y;
    if (s.y > maxY) maxY = s.y;
  }
  const spanY = Math.max(1e-5, maxY - minY);

  let pIdx = 0;
  let uvIdx = 0;
  for (let r = 0; r < ringCount; r++) {
    const slice = slices[r];
    const v = (slice.y - minY) / spanY;
    for (let c = 0; c <= radial; c++) {
      const u = c / radial;
      // Map u = 0 -> -pi (back -Z), u = 0.5 -> 0 (front +Z), u = 1 -> +pi (back -Z).
      // Wait: at theta = (0.5 - u) * 2 * pi -> wait let's check winding!
      // Let's check outward normal for increasing r (moving downward, y decreasing) and increasing c:
      // At u = 0.5 -> theta = 0 (+Z). If u increases to 0.75 -> theta = +pi/2 (+X).
      // Tangent along +c at front (+Z) points toward +X; tangent along +r points toward -Y.
      // Cross((+X), (-Y)) = (1,0,0) x (0,-1,0) = (0, 0, -1) (-Z, inward)!
      // Therefore Cross((-Y), (+X)) = (0, 0, +1) (+Z, OUTWARD)!
      const theta = (u - 0.5) * Math.PI * 2;
      const pt = sampleSlicePoint(slice, theta);
      positions[pIdx++] = pt.x;
      positions[pIdx++] = pt.y;
      positions[pIdx++] = pt.z;
      uvs[uvIdx++] = u;
      uvs[uvIdx++] = v;
    }
  }

  // Ensure outward normals whether slices ascend (+Y) or descend (-Y).
  const descending = slices[slices.length - 1].y < slices[0].y;
  for (let r = 0; r < ringCount - 1; r++) {
    for (let c = 0; c < radial; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      if (descending) {
        indices.push(a, d, b, b, d, e);
      } else {
        indices.push(a, b, d, b, e, d);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // Seamless normals across the back UV seam (c = 0 and c = radial share position).
  const normals = geometry.getAttribute("normal") as THREE.BufferAttribute;
  for (let r = 0; r < ringCount; r++) {
    const i0 = r * cols;
    const i1 = r * cols + radial;
    const nx = normals.getX(i0) + normals.getX(i1);
    const ny = normals.getY(i0) + normals.getY(i1);
    const nz = normals.getZ(i0) + normals.getZ(i1);
    const len = Math.hypot(nx, ny, nz) || 1;
    normals.setXYZ(i0, nx / len, ny / len, nz / len);
    normals.setXYZ(i1, nx / len, ny / len, nz / len);
  }
  normals.needsUpdate = true;

  if (options.color) paintVertexColor(geometry, options.color);
  geometry.computeBoundingSphere();
  return geometry;
}

export function paintVertexColor(geometry: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const count = geometry.getAttribute("position").count;
  const c = new THREE.Color(hex);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function ensureNonIndexedCompatible(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry[] {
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

/* ----------------------------------------------------- 1. Head, Ears & Cap */

/**
 * Sculpted masculine head centred around local origin (y = 0 at head centre,
 * total height ~0.242 m) with jawline, chin, cheekbones, brow ridge, 3D nose
 * and 3D ears.
 */
export function createHeroHeadGeometry(): THREE.BufferGeometry {
  const head = createLoftedGeometry(
    [
      { y: -0.118, rx: 0.022, rzFront: 0.028, rzBack: 0.022, oz: 0.012 }, // under-chin
      { y: -0.104, rx: 0.044, rzFront: 0.068, rzBack: 0.052, oz: 0.014, lobes: [{ frequency: 4, amplitude: 0.003 }] }, // chin & jaw point
      { y: -0.072, rx: 0.066, rzFront: 0.082, rzBack: 0.074, oz: 0.006, lobes: [{ frequency: 4, amplitude: 0.004 }] }, // jawline
      { y: -0.056, rx: 0.069, rzFront: 0.084, rzBack: 0.079, oz: 0.005 }, // mentolabial hollow
      { y: -0.048, rx: 0.070, rzFront: 0.0855, rzBack: 0.081, oz: 0.004 }, // lower lip cushion
      { y: -0.042, rx: 0.071, rzFront: 0.086, rzBack: 0.083, oz: 0.0035 }, // oral commissure / lip part
      { y: -0.035, rx: 0.073, rzFront: 0.088, rzBack: 0.086, oz: 0.003 }, // upper lip / Cupid's bow
      { y: -0.022, rx: 0.075, rzFront: 0.0895, rzBack: 0.089, oz: 0.0025 }, // philtrum / nostril base
      { y: -0.006, rx: 0.078, rzFront: 0.091, rzBack: 0.094, oz: 0.002 }, // cheekbones / nose tip level
      { y: 0.024, rx: 0.077, rzFront: 0.089, rzBack: 0.097, oz: 0.0 }, // eye sockets
      { y: 0.044, rx: 0.076, rzFront: 0.0945, rzBack: 0.098, oz: 0.001 }, // brow ridge
      { y: 0.076, rx: 0.074, rzFront: 0.089, rzBack: 0.095, oz: -0.002 }, // forehead
      { y: 0.104, rx: 0.061, rzFront: 0.072, rzBack: 0.077, oz: -0.004 }, // upper cranium
      { y: 0.121, rx: 0.028, rzFront: 0.032, rzBack: 0.034, oz: -0.004 }, // crown
    ],
    { radialSegments: 36, capEnd: true },
  );

  // Sculpt 3D nose bridge/tip, alar nostril wings, 3D upper & lower lips, brow ridge,
  // and anatomical eye-socket recession on the continuous facial surface.
  const pos = head.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    if (z > 0.02) {
      // 1. Nose ridge & tip: y in [-0.024, +0.038], |x| < 0.021
      if (y > -0.024 && y < 0.038 && Math.abs(x) < 0.021) {
        const ny = (y - (-0.010)) / 0.042;
        const profile = ny < 0
          ? Math.max(0, 1 + ny / 0.34)
          : Math.max(0, 1 - ny * 0.72);
        const across = Math.cos((Math.min(1, Math.abs(x) / 0.020) * Math.PI) / 2);
        z += 0.019 * profile * across * across;
      }
      // 2. 3D alar nostril wings flanking the nose tip
      if (y > -0.020 && y < 0.002) {
        const alarDist = Math.min(
          Math.hypot(x - 0.0135, (y + 0.010) * 1.35),
          Math.hypot(x + 0.0135, (y + 0.010) * 1.35),
        );
        if (alarDist < 0.010) {
          z += 0.0055 * Math.cos((alarDist / 0.010) * (Math.PI / 2));
        }
      }
      // 3. Sculpted 3D upper lip, lip part groove & fuller lower lip
      if (y > -0.055 && y < -0.029 && Math.abs(x) < 0.027) {
        const across = Math.cos((Math.abs(x) / 0.027) * (Math.PI / 2));
        const upperLip = Math.exp(-(((y - -0.036) / 0.0045) ** 2)) * 0.0052;
        const lowerLip = Math.exp(-(((y - -0.0475) / 0.0052) ** 2)) * 0.0062;
        const seam = Math.exp(-(((y - -0.0418) / 0.0022) ** 2)) * 0.0028;
        z += (upperLip + lowerLip - seam) * across;
      }
      // 4. Supraorbital brow ridge fullness
      if (y > 0.032 && y < 0.052 && Math.abs(x) < 0.052) {
        const browY = Math.cos(((y - 0.042) / 0.010) * (Math.PI / 2));
        const browX = Math.cos((Math.abs(x) / 0.052) * (Math.PI / 2));
        if (browY > 0 && browX > 0) z += 0.0032 * browY * browX;
      }
      // 5. Eye-socket hollowing beneath brow ridge so 3D wet-cornea eyeballs sit naturally
      if (y > 0.006 && y < 0.036) {
        const eyeDist = Math.min(Math.hypot(x - 0.030, (y - 0.021) * 1.3), Math.hypot(x + 0.030, (y - 0.021) * 1.3));
        if (eyeDist < 0.020) {
          const depth = Math.cos((eyeDist / 0.020) * (Math.PI / 2));
          z -= 0.0062 * depth;
        }
      }
    }
    pos.setZ(i, z);
  }

  // Add 3D sculpted ears on both sides (UV pinned to neutral skin swatch u=0.12, v=0.5).
  const parts: THREE.BufferGeometry[] = [head];
  for (const side of [-1, 1] as const) {
    const ear = new THREE.SphereGeometry(1, 12, 10);
    ear.scale(0.010, 0.027, 0.017);
    ear.rotateY(side * -0.24);
    ear.rotateZ(side * 0.08);
    ear.translate(side * 0.079, 0.006, -0.008);
    const earUv = ear.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < earUv.count; i++) earUv.setXY(i, 0.12, 0.5);
    parts.push(ear);
  }

  const merged = mergeGeometries(ensureNonIndexedCompatible(parts), false)!;
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Separate 3D wet-cornea eyeballs seated in the hero's eye sockets so real
 * sky/environment clearcoat highlights glint off the eyes during close-up orbit.
 */
export function createHeroEyesGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const eye = new THREE.SphereGeometry(1, 18, 14);
    const pos = eye.getAttribute("position") as THREE.BufferAttribute;
    const uv = eye.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const nx = pos.getX(i);
      const ny = pos.getY(i);
      const nz = pos.getZ(i);
      if (nz >= 0) {
        uv.setXY(i, 0.5 + nx * 0.48, 0.5 + ny * 0.48);
      } else {
        uv.setXY(i, 0.04, 0.04);
      }
    }
    eye.scale(0.0124, 0.0114, 0.0118);
    eye.rotateY(side * 0.06);
    // Socket skin around (x=±0.030, y=0.021) sits around z ≈ 0.0765; cornea apex reaches z ≈ 0.0815.
    eye.translate(side * 0.030, 0.021, 0.0698);
    parts.push(eye);
  }
  const merged = mergeGeometries(ensureNonIndexedCompatible(parts), false)!;
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

/** Short tapered dark crop visible around temples, sideburns, nape and forehead cap cutout. */
export function createHeroHairGeometry(): THREE.BufferGeometry {
  return createLoftedGeometry(
    [
      { y: -0.028, rx: 0.070, rzFront: 0.052, rzBack: 0.092, oz: -0.004 }, // tapered nape hairline
      { y: 0.008, rx: 0.0795, rzFront: 0.058, rzBack: 0.098, oz: -0.003 }, // low temple / above-ear fade
      { y: 0.042, rx: 0.079, rzFront: 0.064, rzBack: 0.101, oz: -0.002 }, // temple crop (recessed behind brow)
      { y: 0.072, rx: 0.0765, rzFront: 0.0915, rzBack: 0.098, oz: -0.002 }, // front hairline tuft inside cap cutout!
      { y: 0.104, rx: 0.063, rzFront: 0.075, rzBack: 0.080, oz: -0.004 }, // upper crown
      { y: 0.123, rx: 0.026, rzFront: 0.030, rzBack: 0.032, oz: -0.004 }, // crown apex
    ],
    { radialSegments: 28, capEnd: true },
  );
}

/**
 * Backwards 6-panel baseball cap matching the reference: snug sun-faded crown,
 * front forehead cutout + adjuster strap, and curved bill projecting off the back (-Z).
 */
export function createHeroCapGeometry(): THREE.BufferGeometry {
  // Crown dome tilted slightly down toward the back (-Z).
  const crown = new THREE.SphereGeometry(0.0845, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.54);
  crown.scale(0.98, 1.12, 1.18);
  const cPos = crown.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < cPos.count; i++) {
    const x = cPos.getX(i);
    let y = cPos.getY(i);
    const z = cPos.getZ(i);
    // Semicircular snapback cutout on the forehead (+Z, |x| < 0.028).
    if (z > 0.055 && Math.abs(x) < 0.028 && y < 0.032) {
      const arch = Math.sqrt(Math.max(0, 1 - (x / 0.028) ** 2)) * 0.022;
      y = Math.max(y, 0.012 + arch);
    }
    cPos.setY(i, y);
  }
  crown.rotateX(0.08); // subtle backwards rake
  crown.translate(0, 0.036, -0.006);

  // Forehead adjuster strap bridging the bottom of the cutout.
  const strap = new THREE.BoxGeometry(0.054, 0.008, 0.007, 6, 1, 1);
  const sPos = strap.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < sPos.count; i++) {
    const x = sPos.getX(i);
    sPos.setZ(i, sPos.getZ(i) - (x * x) * 2.4);
  }
  strap.translate(0, 0.044, 0.089);

  // Curved rear visor / bill projecting backward (-Z) over the nape.
  const cols = 14;
  const rows = 8;
  const billVerts: number[] = [];
  const billUvs: number[] = [];
  const billIndices: number[] = [];
  const thickness = 0.0045;

  for (const layer of [0, 1] as const) {
    const dyLayer = layer === 0 ? thickness * 0.5 : -thickness * 0.5;
    for (let r = 0; r <= rows; r++) {
      const v = r / rows; // 0 = attached to rear cap band, 1 = bill tip
      const length = v * 0.078;
      const halfWidth = 0.068 * (1 - 0.24 * v * v);
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const across = (u - 0.5) * 2; // -1..1
        const x = across * halfWidth;
        // Classic curved baseball brim: arches over in X and pitches gently down along -Z.
        const archY = (1 - across * across) * 0.014;
        const y = 0.028 - v * 0.016 + archY + dyLayer;
        const z = -0.088 - length + across * across * 0.014 * (1 - v * 0.4);
        billVerts.push(x, y, z);
        billUvs.push(u, v);
      }
    }
  }
  const stride = (rows + 1) * (cols + 1);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = a + (cols + 1);
      const e = d + 1;
      // Top sheet (+Y outward normal: b-a is +X, d-a is -Z, so (b-a) x (d-a) = +Y)
      billIndices.push(a, b, d, b, e, d);
      // Bottom sheet (-Y outward normal)
      const a2 = stride + a, b2 = stride + b, d2 = stride + d, e2 = stride + e;
      billIndices.push(a2, d2, b2, b2, d2, e2);
    }
  }
  const bill = new THREE.BufferGeometry();
  bill.setAttribute("position", new THREE.Float32BufferAttribute(billVerts, 3));
  bill.setAttribute("uv", new THREE.Float32BufferAttribute(billUvs, 2));
  bill.setIndex(billIndices);

  // Top cap button
  const button = new THREE.SphereGeometry(0.008, 10, 6);
  button.scale(1, 0.45, 1);
  button.translate(0, 0.132, -0.014);

  const merged = mergeGeometries(ensureNonIndexedCompatible([crown, strap, bill, button]), false)!;
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

/* ------------------------------------ 2. Torso, Neck/Traps, Chain & Tank Top */

/**
 * Exposed sun-tanned skin of the upper chest, clavicles, muscular trapezius slope
 * and neck, rooted at the chest anchor (y = 0 at shoulder/clavicle level).
 */
export function createHeroNeckShouldersGeometry(): THREE.BufferGeometry {
  return createLoftedGeometry(
    [
      { y: -0.105, rx: 0.158, rzFront: 0.114, rzBack: 0.110, oz: 0.006 }, // upper pectoral / scapula base inside tank top
      { y: -0.048, rx: 0.172, rzFront: 0.112, rzBack: 0.106, oz: 0.004 }, // broad clavicle & deltoid bridge
      { y: -0.006, rx: 0.146, rzFront: 0.092, rzBack: 0.092, oz: 0.002 }, // trapezius shelf
      { y: 0.032, rx: 0.088, rzFront: 0.068, rzBack: 0.072, oz: 0.003 }, // trapezius slope into neck
      { y: 0.074, rx: 0.060, rzFront: 0.058, rzBack: 0.062, oz: 0.006 }, // mid muscular neck
      { y: 0.128, rx: 0.055, rzFront: 0.055, rzBack: 0.058, oz: 0.008 }, // skull base
    ],
    { radialSegments: 28, capStart: false, capEnd: true },
  );
}

/** Thin metallic chain necklace with a small brushed pendant resting in the sternal scoop. */
export function createHeroChainGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const count = 36;
  for (let i = 0; i <= count; i++) {
    const t = (i / count) * Math.PI * 2;
    const sinT = Math.sin(t);
    const cosT = Math.cos(t); // +1 at front (+Z), -1 at back (-Z)
    const x = sinT * 0.076;
    const z = cosT >= 0 ? cosT * 0.098 + 0.006 : cosT * 0.078;
    // Dips down onto the sternum in front (+Z), rides high on the nape in back (-Z).
    const y = cosT >= 0
      ? 0.018 - Math.pow(cosT, 1.5) * 0.068
      : 0.024 + (-cosT) * 0.012;
    pts.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true);
  const tube = new THREE.TubeGeometry(curve, 48, 0.0026, 7, true);

  const pendant = new THREE.BoxGeometry(0.009, 0.015, 0.0026);
  pendant.rotateX(-0.18);
  pendant.translate(0, -0.056, 0.105);

  const merged = mergeGeometries(ensureNonIndexedCompatible([tube, pendant]), false)!;
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Athletic ribbed cotton tank top rooted at the pelvis/hip origin (y = 0 at hip,
 * rising ~0.54 m to the shoulder straps, dipping to -0.075 m draped over the waist).
 * Sculpted with pectoral fullness, latissimus V-taper, natural lumbar curve,
 * scooped front neckline, cut-in armholes and organic cloth drape folds at the hem.
 */
export function createHeroTankTopGeometry(): THREE.BufferGeometry {
  const body = createLoftedGeometry(
    [
      // Relaxed draped cotton hem overlapping top of cargo shorts cleanly outside the waistband
      {
        y: -0.028,
        rx: 0.176,
        rzFront: 0.131,
        rzBack: 0.129,
        oz: 0.005,
        lobes: [
          { frequency: 5, phase: 0.4, amplitude: 0.0045 },
          { frequency: 8, phase: 1.1, amplitude: 0.0022 },
        ],
      },
      {
        y: 0.035,
        rx: 0.168,
        rzFront: 0.124,
        rzBack: 0.121,
        oz: 0.006,
        lobes: [{ frequency: 5, phase: 0.3, amplitude: 0.003 }],
      },
      // Tapered athletic waist & lumbar hollow
      { y: 0.125, rx: 0.158, rzFront: 0.116, rzBack: 0.108, oz: 0.010 },
      { y: 0.225, rx: 0.174, rzFront: 0.126, rzBack: 0.115, oz: 0.012 },
      // Broad ribcage, pectorals (+Z) with subtle sternal cleft & flaring lats (±X)
      {
        y: 0.335,
        rx: 0.194,
        rzFront: 0.140,
        rzBack: 0.125,
        oz: 0.013,
        lobes: [{ frequency: 2, phase: Math.PI, amplitude: 0.006 }],
      },
      // Armhole chest band (cuts inward along X so deltoids & bare shoulders stay uncovered!)
      {
        y: 0.415,
        rx: 0.152,
        rzFront: 0.128,
        rzBack: 0.116,
        oz: 0.010,
      },
      // Upper neckline scoop & shoulder strap bridge
      {
        y: 0.478,
        rx: 0.132,
        rzFront: 0.105,
        rzBack: 0.100,
        oz: 0.005,
      },
    ],
    { radialSegments: 36, capStart: false, capEnd: false },
  );

  // Sculpt the tank-top U-scoop in front, racer/scoop back, shoulder straps,
  // and a subtle casual front hem arch that reveals a glint of the belt buckle.
  const pos = body.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    if (y < 0.02 && z > 0.04 && Math.abs(x) < 0.085) {
      const bucklePeek = Math.cos((Math.abs(x) / 0.085) * (Math.PI / 2));
      y += 0.022 * bucklePeek * (1 - (y - (-0.028)) / 0.05);
      pos.setY(i, y);
    }
    if (y > 0.36) {
      const topShare = Math.min(1, (y - 0.36) / (0.478 - 0.36));
      const absX = Math.abs(x);
      // Centre neckline scoop (|x| < 0.072): dips deeply in front (+Z) and moderately in back (-Z)
      if (absX < 0.078) {
        const scoopProfile = Math.cos((absX / 0.078) * (Math.PI / 2));
        const depth = z >= 0 ? 0.095 : 0.062;
        y -= depth * scoopProfile * scoopProfile * topShare;
      } else if (absX >= 0.078 && absX <= 0.132) {
        // Shoulder straps arch smoothly up over the traps/clavicles!
        const strapCenter = 1 - Math.abs((absX - 0.102) / 0.028);
        if (strapCenter > 0) {
          y += 0.048 * strapCenter * topShare;
          z *= 1 - 0.16 * strapCenter * topShare;
        }
      } else if (absX > 0.132) {
        // Armhole cut-in so deltoids & bare armpits never poke weirdly through cloth
        const cut = Math.min(1, (absX - 0.132) / 0.03);
        y -= 0.055 * cut * topShare;
      }
      pos.setY(i, y);
      pos.setZ(i, z);
    }
  }

  body.computeVertexNormals();
  body.computeBoundingSphere();
  return body;
}

/* ------------------------------------------- 3. Muscular Arms, Watch & Hands */

/**
 * Sculpted bare upper arm (shoulder at y = 0, elbow at y = -0.315 m) with
 * rounded deltoid cap, anterior bicep peak and posterior tricep fullness.
 */
export function createHeroUpperArmGeometry(side: -1 | 1): THREE.BufferGeometry {
  // side = +1 is anatomical left (+X), side = -1 is anatomical right (-X)
  return createLoftedGeometry(
    [
      { y: 0.028, rx: 0.058, rzFront: 0.060, rzBack: 0.060, ox: -side * 0.008 }, // ball-in-socket shoulder head
      { y: -0.032, rx: 0.068, rzFront: 0.066, rzBack: 0.066, ox: side * 0.008 }, // lateral deltoid fullness
      { y: -0.095, rx: 0.062, rzFront: 0.064, rzBack: 0.065, ox: side * 0.005 }, // deltoid insertion
      { y: -0.165, rx: 0.054, rzFront: 0.063, rzBack: 0.058, oz: 0.004 }, // bicep peak (+Z) & tricep belly (-Z)
      { y: -0.235, rx: 0.049, rzFront: 0.055, rzBack: 0.052, oz: 0.002 }, // distal arm taper
      { y: -0.315, rx: 0.045, rzFront: 0.044, rzBack: 0.046 }, // elbow condyles
    ],
    { radialSegments: 22, capStart: true, capEnd: true },
  );
}

/**
 * Sculpted bare forearm (elbow at y = 0, wrist at y = -0.262 m) with muscular
 * brachioradialis/flexor curve tapering to a flattened oval wrist.
 */
export function createHeroForearmGeometry(side: -1 | 1): THREE.BufferGeometry {
  return createLoftedGeometry(
    [
      { y: 0.016, rx: 0.043, rzFront: 0.043, rzBack: 0.045 }, // olecranon / elbow cap
      { y: -0.052, rx: 0.048, rzFront: 0.050, rzBack: 0.047, ox: side * 0.002, oz: 0.002 }, // forearm muscle belly
      { y: -0.125, rx: 0.042, rzFront: 0.042, rzBack: 0.041 }, // mid-forearm taper
      { y: -0.198, rx: 0.035, rzFront: 0.032, rzBack: 0.032 }, // distal forearm
      { y: -0.262, rx: 0.032, rzFront: 0.024, rzBack: 0.025 }, // oval wrist
    ],
    { radialSegments: 20, capStart: true, capEnd: true },
  );
}

/** Sports chronograph wristwatch worn near the distal end of the left forearm (y ~ -0.242 m). */
export function createHeroWatchGeometry(): { strap: THREE.BufferGeometry; bezel: THREE.BufferGeometry; dial: THREE.BufferGeometry } {
  const strap = createLoftedGeometry(
    [
      { y: -0.228, rx: 0.0355, rzFront: 0.0275, rzBack: 0.0285 },
      { y: -0.252, rx: 0.0345, rzFront: 0.0265, rzBack: 0.0275 },
    ],
    { radialSegments: 20 },
  );

  // Brushed steel case, lugs, crown & watch hands on the dorsal aspect of the left wrist (+X).
  const caseBody = new THREE.CylinderGeometry(0.021, 0.022, 0.009, 20);
  caseBody.rotateZ(-Math.PI / 2);
  caseBody.translate(0.033, -0.240, 0.002);

  const lugs = new THREE.BoxGeometry(0.006, 0.032, 0.022);
  lugs.translate(0.031, -0.240, 0.002);

  const crown = new THREE.CylinderGeometry(0.0032, 0.0032, 0.004, 8);
  crown.translate(0.034, -0.259, 0.002);

  const hourHand = new THREE.BoxGeometry(0.0012, 0.009, 0.0022);
  hourHand.rotateX(0.55);
  hourHand.translate(0.0389, -0.237, 0.004);

  const minHand = new THREE.BoxGeometry(0.0012, 0.013, 0.0018);
  minHand.rotateX(-0.75);
  minHand.translate(0.0391, -0.243, -0.002);

  const bezel = mergeGeometries(
    ensureNonIndexedCompatible([caseBody, lugs, crown, hourHand, minHand]),
    false,
  )!;
  bezel.computeVertexNormals();
  bezel.computeBoundingSphere();

  const dial = new THREE.CylinderGeometry(0.017, 0.017, 0.0098, 20);
  dial.rotateZ(-Math.PI / 2);
  dial.translate(0.0338, -0.240, 0.002);

  return { strap, bezel, dial };
}

/** Braided cord wristband worn on the right wrist (y ~ -0.244 m). */
export function createHeroBraceletGeometry(): THREE.BufferGeometry {
  return createLoftedGeometry(
    [
      { y: -0.233, rx: 0.0345, rzFront: 0.0265, rzBack: 0.0275 },
      { y: -0.242, rx: 0.0355, rzFront: 0.0275, rzBack: 0.0285 },
      { y: -0.251, rx: 0.034, rzFront: 0.026, rzBack: 0.027 },
    ],
    { radialSegments: 18 },
  );
}

/**
 * Sculpted 3D hand (wrist pivot at y = 0, fingertips at y ~ -0.175 m) with
 * contoured palm, angled thumb and four distinct slightly-curled fingers.
 * In forearm-pronated local space, dorsal back-of-hand faces outward (side * +X)
 * and thumb points forward (+Z).
 */
export function createHeroHandGeometry(side: -1 | 1): THREE.BufferGeometry {
  // Palm (flattened along X, wide along Z)
  const palm = createLoftedGeometry(
    [
      { y: 0.008, rx: 0.019, rzFront: 0.030, rzBack: 0.028 },
      { y: -0.038, rx: 0.020, rzFront: 0.044, rzBack: 0.038, oz: 0.004 },
      { y: -0.088, rx: 0.017, rzFront: 0.043, rzBack: 0.040, oz: 0.002 },
    ],
    { radialSegments: 16, capStart: true, capEnd: true },
  );

  const parts: THREE.BufferGeometry[] = [palm];

  // Thumb projecting forward (+Z) and slightly inward (-side * X)
  const thumb = createLoftedGeometry(
    [
      { y: 0, rx: 0.013, rzFront: 0.014, rzBack: 0.014 },
      { y: -0.034, rx: 0.011, rzFront: 0.011, rzBack: 0.011, ox: -side * 0.005, oz: 0.012 },
      { y: -0.064, rx: 0.009, rzFront: 0.009, rzBack: 0.009, ox: -side * 0.010, oz: 0.022 },
    ],
    { radialSegments: 10, capStart: true, capEnd: true },
  );
  thumb.translate(-side * 0.004, -0.028, 0.032);
  parts.push(thumb);

  // Four graduated fingers with natural relaxed curl inward (-side * X)
  const fingerSpecs: ReadonlyArray<{ z: number; length: number; radius: number }> = [
    { z: 0.030, length: 0.076, radius: 0.0088 }, // index
    { z: 0.010, length: 0.084, radius: 0.0092 }, // middle
    { z: -0.010, length: 0.078, radius: 0.0086 }, // ring
    { z: -0.029, length: 0.063, radius: 0.0076 }, // pinky
  ];
  for (const spec of fingerSpecs) {
    const finger = createLoftedGeometry(
      [
        { y: 0, rx: spec.radius, rzFront: spec.radius, rzBack: spec.radius },
        { y: -spec.length * 0.52, rx: spec.radius * 0.9, rzFront: spec.radius * 0.9, rzBack: spec.radius * 0.9, ox: -side * 0.008 },
        { y: -spec.length, rx: spec.radius * 0.76, rzFront: spec.radius * 0.76, rzBack: spec.radius * 0.76, ox: -side * 0.022 },
      ],
      { radialSegments: 10, capStart: true, capEnd: true },
    );
    finger.translate(side * 0.002, -0.084, spec.z);
    parts.push(finger);
  }

  const merged = mergeGeometries(ensureNonIndexedCompatible(parts), false)!;
  for (let i = 0; i < merged.getAttribute("uv").count; i++) {
    (merged.getAttribute("uv") as THREE.BufferAttribute).setXY(i, 0.5, 0.2);
  }
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

/* ------------------------------------------- 4. Tailored Olive Cargo Shorts */

/**
 * Pelvis/seat block of the olive cargo shorts + dark belt & metallic buckle.
 * Origin sits at the hip joint level (y = 0).
 */
export function createHeroPelvisShortsGeometry(): {
  shorts: THREE.BufferGeometry;
  belt: THREE.BufferGeometry;
  buckle: THREE.BufferGeometry;
} {
  const shorts = createLoftedGeometry(
    [
      { y: -0.105, rx: 0.164, rzFront: 0.115, rzBack: 0.130, oz: -0.006 }, // crotch / glute fold
      { y: -0.048, rx: 0.168, rzFront: 0.118, rzBack: 0.134, oz: -0.006 }, // full hip & seat
      { y: -0.008, rx: 0.161, rzFront: 0.114, rzBack: 0.120, oz: 0.002 }, // upper hip
      { y: 0.032, rx: 0.158, rzFront: 0.112, rzBack: 0.116, oz: 0.004 }, // waistband tucked cleanly inside tank top
    ],
    { radialSegments: 28, capStart: true, capEnd: true },
  );

  const belt = createLoftedGeometry(
    [
      { y: -0.012, rx: 0.163, rzFront: 0.116, rzBack: 0.121, oz: 0.004 },
      { y: 0.018, rx: 0.162, rzFront: 0.115, rzBack: 0.119, oz: 0.004 },
    ],
    { radialSegments: 28 },
  );

  const buckle = new THREE.BoxGeometry(0.044, 0.030, 0.012);
  buckle.translate(0, 0.003, 0.120);

  return { shorts, belt, buckle };
}

/**
 * Knee-length cargo short leg (hip at y = 0, cuffed knee hem at y = -0.435 m)
 * complete with a 3D box-pleated side cargo pocket and buttoned flap.
 */
export function createHeroThighShortsGeometry(side: -1 | 1): THREE.BufferGeometry {
  const leg = createLoftedGeometry(
    [
      { y: 0.032, rx: 0.092, rzFront: 0.096, rzBack: 0.104, ox: -side * 0.006 }, // hip overlap inside seat
      { y: -0.085, rx: 0.098, rzFront: 0.100, rzBack: 0.106 }, // upper thigh loose drape
      { y: -0.225, rx: 0.095, rzFront: 0.096, rzBack: 0.098 }, // mid-thigh cargo zone
      {
        y: -0.375,
        rx: 0.092,
        rzFront: 0.093,
        rzBack: 0.094,
        lobes: [{ frequency: 4, phase: 0.5, amplitude: 0.003 }],
      },
      // Relaxed knee-length cargo cuff with realistic cloth folds
      {
        y: -0.432,
        rx: 0.090,
        rzFront: 0.091,
        rzBack: 0.091,
        lobes: [{ frequency: 5, phase: 0.8, amplitude: 0.004 }],
      },
      // Inner cuff return so looking slightly up never reveals hollow paper-thin legs
      { y: -0.425, rx: 0.068, rzFront: 0.068, rzBack: 0.068 },
    ],
    { radialSegments: 24, capStart: true, capEnd: false },
  );

  // 3D outer-thigh cargo pocket + flap (mounted on outer flank `side * X`)
  const pocket = new THREE.BoxGeometry(0.024, 0.155, 0.118, 2, 3, 3);
  pocket.rotateZ(side * -0.03);
  pocket.translate(side * 0.096, -0.255, 0.004);

  const flap = new THREE.BoxGeometry(0.028, 0.042, 0.124, 2, 1, 2);
  flap.rotateZ(side * -0.03);
  flap.translate(side * 0.099, -0.172, 0.004);

  const merged = mergeGeometries(ensureNonIndexedCompatible([leg, pocket, flap]), false)!;
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

/* ------------------------------------ 5. Knees, Calves, Crew Socks & Sneakers */

/**
 * Bare sun-tanned knee & sculpted gastrocnemius calf (knee at y = 0, ankle at
 * y = -0.428 m), plus a separate ribbed white crew sock geometry on the lower ankle.
 */
export function createHeroLowerLegGeometries(): {
  calfSkin: THREE.BufferGeometry;
  crewSock: THREE.BufferGeometry;
} {
  const calfSkin = createLoftedGeometry(
    [
      { y: 0.028, rx: 0.060, rzFront: 0.064, rzBack: 0.062 }, // knee cap & condyles inside shorts hem
      { y: -0.038, rx: 0.056, rzFront: 0.058, rzBack: 0.058, oz: 0.003 }, // patellar tendon
      { y: -0.128, rx: 0.062, rzFront: 0.054, rzBack: 0.076, oz: -0.008 }, // peak gastrocnemius calf bulge (-Z)!
      { y: -0.215, rx: 0.054, rzFront: 0.049, rzBack: 0.064, oz: -0.005 }, // lower calf bellies
      { y: -0.298, rx: 0.042, rzFront: 0.042, rzBack: 0.046, oz: -0.002 }, // soleus taper into sock
      { y: -0.345, rx: 0.037, rzFront: 0.038, rzBack: 0.041 }, // hidden inside crew sock
    ],
    { radialSegments: 22, capStart: true, capEnd: true },
  );

  const crewSock = createLoftedGeometry(
    [
      {
        y: -0.312,
        rx: 0.0435,
        rzFront: 0.044,
        rzBack: 0.047,
        lobes: [{ frequency: 12, amplitude: 0.0008 }],
      }, // ribbed sock cuff
      { y: -0.365, rx: 0.0395, rzFront: 0.041, rzBack: 0.044 },
      { y: -0.428, rx: 0.041, rzFront: 0.044, rzBack: 0.046 }, // ankle malleoli entering sneaker collar
    ],
    { radialSegments: 20, capStart: false, capEnd: true },
  );

  return { calfSkin, crewSock };
}

/**
 * Contoured multi-part 3D court sneaker (ankle pivot at (0, 0, 0), sole bottom at
 * y = -0.078 m, heel at z = -0.082 m, rounded toe at z = +0.205 m).
 * Uses vertex colours for crisp two-tone panelling (charcoal outsole, off-white
 * cushioned midsole, slate-navy leather overlays, cream vamp & tongue, dark laces).
 */
export function createHeroSneakerGeometry(): THREE.BufferGeometry {
  // Build contoured shoe slices along Z by constructing horizontal-profiled rings and rotating,
  // or directly sampling longitudinal stations from heel (z = -0.082) to toe (z = +0.205)!
  const makeShoeShell = (
    stations: ReadonlyArray<{ z: number; halfW: number; yBottom: number; yTop: number; xSkew?: number }>,
    color: string,
  ): THREE.BufferGeometry => {
    const radial = 20;
    const cols = radial + 1;
    const rings = stations.length;
    const positions = new Float32Array(rings * cols * 3);
    const uvs = new Float32Array(rings * cols * 2);
    const indices: number[] = [];

    let p = 0;
    let u = 0;
    for (let r = 0; r < rings; r++) {
      const st = stations[r];
      const midY = (st.yBottom + st.yTop) * 0.5;
      const halfH = Math.max(0.001, (st.yTop - st.yBottom) * 0.5);
      for (let c = 0; c <= radial; c++) {
        const uu = c / radial;
        const angle = uu * Math.PI * 2;
        const sinA = Math.sin(angle);
        const cosA = Math.cos(angle);
        // Flat treaded bottom (cosA < 0 flattened toward yBottom), domed anatomical top!
        const yShape = cosA >= 0 ? Math.pow(cosA, 0.78) : -Math.pow(-cosA, 0.42);
        positions[p++] = (st.xSkew ?? 0) + sinA * st.halfW;
        positions[p++] = midY + yShape * halfH;
        positions[p++] = st.z;
        uvs[u++] = uu;
        uvs[u++] = r / Math.max(1, rings - 1);
      }
    }

    for (let r = 0; r < rings - 1; r++) {
      for (let c = 0; c < radial; c++) {
        const a = r * cols + c;
        const b = a + 1;
        const d = (r + 1) * cols + c;
        const e = d + 1;
        // Outward normal: (d - a) is +Z, (b - a) at top is +X -> (d - a) x (b - a) = +Y
        indices.push(a, d, b, b, d, e);
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    return paintVertexColor(g, color);
  };

  // 1. Dark rubber tread outsole
  const outsole = makeShoeShell(
    [
      { z: -0.084, halfW: 0.012, yBottom: -0.0825, yTop: -0.067 },
      { z: -0.072, halfW: 0.044, yBottom: -0.0825, yTop: -0.065 },
      { z: -0.010, halfW: 0.043, yBottom: -0.0825, yTop: -0.065 },
      { z: 0.095, halfW: 0.054, yBottom: -0.0825, yTop: -0.065 },
      { z: 0.178, halfW: 0.046, yBottom: -0.081, yTop: -0.064 },
      { z: 0.206, halfW: 0.014, yBottom: -0.076, yTop: -0.062 },
    ],
    "#202428",
  );

  // 2. Cushioned off-white sculpted midsole
  const midsole = makeShoeShell(
    [
      { z: -0.085, halfW: 0.014, yBottom: -0.066, yTop: -0.044 },
      { z: -0.068, halfW: 0.046, yBottom: -0.066, yTop: -0.042 },
      { z: 0.005, halfW: 0.045, yBottom: -0.066, yTop: -0.045 },
      { z: 0.100, halfW: 0.055, yBottom: -0.066, yTop: -0.046 },
      { z: 0.180, halfW: 0.047, yBottom: -0.065, yTop: -0.046 },
      { z: 0.208, halfW: 0.016, yBottom: -0.063, yTop: -0.048 },
    ],
    "#efece4",
  );

  // 3. Slate-charcoal leather sneaker upper (heel counter, quarter & mudguard)
  const upper = makeShoeShell(
    [
      { z: -0.080, halfW: 0.014, yBottom: -0.045, yTop: -0.004 },
      { z: -0.058, halfW: 0.044, yBottom: -0.045, yTop: 0.012 }, // padded heel collar
      { z: 0.012, halfW: 0.045, yBottom: -0.046, yTop: 0.008 }, // ankle collar
      { z: 0.088, halfW: 0.052, yBottom: -0.047, yTop: -0.006 }, // instep / throat
      { z: 0.168, halfW: 0.045, yBottom: -0.047, yTop: -0.018 }, // rounded toe box
      { z: 0.203, halfW: 0.015, yBottom: -0.049, yTop: -0.032 },
    ],
    "#28303a",
  );

  // 4. Clean off-white leather vamp, tongue & side accent stripe
  const vamp = makeShoeShell(
    [
      { z: 0.015, halfW: 0.031, yBottom: -0.022, yTop: 0.020 }, // raised padded tongue
      { z: 0.075, halfW: 0.036, yBottom: -0.028, yTop: 0.002 },
      { z: 0.155, halfW: 0.036, yBottom: -0.038, yTop: -0.015 },
      { z: 0.188, halfW: 0.018, yBottom: -0.042, yTop: -0.026 },
    ],
    "#eae6dc",
  );

  // 5. Crisp lace bars, heel pull-tab & classic lateral/medial court stripes
  const parts: THREE.BufferGeometry[] = [outsole, midsole, upper, vamp];
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    const lace = new THREE.BoxGeometry(0.052 - t * 0.006, 0.005, 0.009);
    lace.rotateX(0.34);
    lace.translate(0, 0.006 - t * 0.018, 0.038 + t * 0.056);
    parts.push(paintVertexColor(lace, "#f5f3ec"));
  }
  const heelTab = new THREE.BoxGeometry(0.026, 0.018, 0.008);
  heelTab.translate(0, 0.006, -0.064);
  parts.push(paintVertexColor(heelTab, "#eae6dc"));

  for (const side of [-1, 1] as const) {
    const stripe = new THREE.BoxGeometry(0.004, 0.013, 0.095);
    stripe.rotateX(0.11);
    stripe.translate(side * 0.048, -0.028, 0.032);
    parts.push(paintVertexColor(stripe, "#ece8df"));
  }

  const merged = mergeGeometries(ensureNonIndexedCompatible(parts), false)!;
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}
