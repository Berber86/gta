import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Palm parts are generated once and instanced, so every extra vertex is paid for
 * on the GPU only as geometry, not as draw calls. The old frond was a flat
 * two-vertex ribbon; this one is a folded blade (five columns) with a raised
 * midrib, a real droop curve and a tapered tip, which reads as a palm in
 * silhouette and throws leaf-shaped shadows.
 */

export interface PalmFrondOptions {
  /** Blade length in metres. */
  length?: number;
  /** Half width at the widest point, in metres. */
  width?: number;
  /** How far the tip falls below the base, in metres. */
  droop?: number;
  /** Vertical fold of the midrib; 0 makes a flat ribbon. */
  fold?: number;
  /** Across-blade positions, from -1 (edge) to 1 (edge). */
  columns?: readonly number[];
}

/** Five columns give a raised midrib; three are enough when the blade is small. */
const COLUMNS = [-1, -0.52, 0, 0.52, 1] as const;
const SIMPLE_COLUMNS = [-1, 0, 1] as const;

/**
 * Frond shape, per quality tier. A full blade is 9 rows by 5 columns, which is
 * 72 triangles — 19 of them per crown and a hundred crowns in view is the largest
 * triangle budget in the city. The simple blade keeps the droop and the fold in
 * the vertex normals but spends 32 triangles, and at the distance where the lower
 * tiers draw it the difference is a few pixels.
 */
export interface FrondDetail {
  segments: number;
  columns: readonly number[];
  length: number;
  width: number;
  /** Trunk tessellation for the same tier. */
  trunk: { radial: number; rings: number };
}

export const FROND_DETAIL: Record<"low" | "medium" | "high", FrondDetail> = {
  // Long and relatively narrow blades read as a spreading palm crown; shorter,
  // wider ones close into a dense clump.
  // The trunk is instanced and cheap, so even the low tier gets enough sides to
  // keep its silhouette round; the fronds are where the budget goes.
  high: { segments: 9, columns: COLUMNS, length: 5.9, width: 0.78, trunk: { radial: 16, rings: 10 } },
  medium: { segments: 6, columns: SIMPLE_COLUMNS, length: 5.8, width: 0.8, trunk: { radial: 12, rings: 8 } },
  low: { segments: 4, columns: SIMPLE_COLUMNS, length: 5.6, width: 0.76, trunk: { radial: 10, rings: 6 } },
};

export function frondDetail(tier: "low" | "medium" | "high"): FrondDetail {
  return FROND_DETAIL[tier] ?? FROND_DETAIL.medium;
}

const finite = (value: number | undefined, fallback: number) =>
  Number.isFinite(value) ? (value as number) : fallback;

/** A frond starts at the crown, arcs up, then falls away towards its tip. */
export function frondSpine(t: number, length: number, droop: number): { x: number; y: number } {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  const arc = 0.6 * Math.sin(Math.PI * Math.pow(clamped, 0.78));
  return { x: length * clamped, y: arc - droop * Math.pow(clamped, 2.35) };
}

/** Leaflets are widest around the middle; the base is a bare petiole. */
export function frondHalfWidth(t: number, width: number): number {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  // A petiole is a stalk, not a spoon: the first tenth of the blade is almost
  // nothing, and the leaflets only open out after it.
  const petiole = Math.pow(Math.min(1, clamped / 0.12), 1.6);
  const blade = Math.pow(Math.sin(Math.PI * Math.pow(clamped, 0.8)), 0.8);
  return width * petiole * blade * (0.92 - 0.4 * clamped);
}

/**
 * A folded blade with a bare petiole, a sawtooth outline and a tapered tip.
 *
 * The outline matters as much as the texture: a palm frond is a double row of
 * leaflets, so the silhouette is serrated. Pulling every other row's outer
 * columns in and down costs no triangles and stops the blade reading as a
 * banana leaf from the road.
 */
export function createPalmFrondGeometry(segments = 9, options: PalmFrondOptions = {}): THREE.BufferGeometry {
  const count = Math.max(2, Math.min(48, Math.floor(finite(segments, 9))));
  const length = Math.max(1, finite(options.length, 5.8));
  const width = Math.max(0.2, finite(options.width, 0.86));
  const droop = Math.max(0, finite(options.droop, 2.3));
  const fold = finite(options.fold, 0.34);
  const columns = options.columns && options.columns.length >= 3 ? options.columns : COLUMNS;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const spine = frondSpine(t, length, droop);
    const half = frondHalfWidth(t, width);
    // Gentle twist keeps the blade from looking like a printed decal.
    const twist = (t - 0.35) * 0.34;
    // A palm blade is a row of leaflets, so its outline is a sawtooth, not a
    // smooth shield. Every other row pulls its outer columns in and down a
    // little; the notches cost no triangles and the silhouette stops reading as
    // a banana leaf.
    const notch = i % 2 === 1 ? 0.38 : 0;
    for (const column of columns) {
      // Midrib sits above the edges, so the blade folds downwards like a leaf.
      const lift = fold * Math.pow(Math.abs(column), 1.35) * half;
      const inset = 1 - Math.abs(column) * notch;
      const across = column * half * inset;
      const x = spine.x - Math.sin(twist) * across;
      const y = spine.y - lift - Math.abs(column) * notch * half * 0.3;
      const z = Math.cos(twist) * across;
      positions.push(x, y, z);
      // Canvas textures are flipped vertically by Three. Either side is symmetric.
      uvs.push(t, (column + 1) / 2);
    }
    if (i < count) {
      const row = i * columns.length;
      const next = row + columns.length;
      for (let c = 0; c < columns.length - 1; c++) {
        const a = row + c;
        const b = row + c + 1;
        const d = next + c;
        const e = next + c + 1;
        indices.push(a, d, b, b, d, e);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Unit-height trunk centred on its origin (y from -0.5 to 0.5) with a flared root
 * crown and a slimmer top. Centred so `palmTrunkPose` and an instance scale of
 * `p.h` put the root on the ground and the tip at the crown.
 */
export function createPalmTrunkGeometry(radialSegments = 12, rings = 10): THREE.BufferGeometry {
  const radial = Math.max(8, Math.min(24, Math.floor(finite(radialSegments, 14))));
  const heights = Math.max(3, Math.min(24, Math.floor(finite(rings, 10))));
  // A palm trunk is close to a column: a slow taper from root to crown and a
  // flare only at the very bottom. The old profile swelled to 0.42 m of radius
  // at the base - a 0.85 m trunk that swallowed the whole tree pit and read as
  // a cone rather than a palm.
  const radiusAt = (t: number) => {
    const flare = Math.pow(1 - t, 4) * 0.125;
    return 0.115 + 0.02 * (1 - t) + flare;
  };
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const cols = radial + 1;
  for (let i = 0; i <= heights; i++) {
    const t = i / heights;
    const y = t - 0.5;
    const radius = radiusAt(t);
    // Slight sideways drift makes the trunk look grown rather than extruded.
    const drift = 0.045 * Math.sin(Math.PI * t) * (1 - t);
    for (let n = 0; n <= radial; n++) {
      const u = n / radial;
      const a = u * Math.PI * 2;
      const x = Math.cos(a) * radius + drift;
      const z = Math.sin(a) * radius;
      positions.push(x, y, z);
      normals.push(Math.cos(a), 0.08, Math.sin(a));
      uvs.push(u, t * 4);
    }
    if (i < heights) {
      const row = i * cols;
      const next = row + cols;
      for (let n = 0; n < radial; n++) {
        const a = row + n;
        const b = row + n + 1;
        const c = next + n;
        const d = next + n + 1;
        // Outward CCW winding: (a -> c is +Y, a -> b is +theta around +Y)
        indices.push(a, c, b, b, c, d);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // Average seam normals so cylinder lighting stays seamless across u=0 / u=1.
  const normAttr = geometry.getAttribute("normal") as THREE.BufferAttribute;
  const seamA = new THREE.Vector3();
  const seamB = new THREE.Vector3();
  for (let i = 0; i <= heights; i++) {
    const i0 = i * cols;
    const i1 = i0 + radial;
    seamA.fromBufferAttribute(normAttr, i0);
    seamB.fromBufferAttribute(normAttr, i1);
    seamA.add(seamB).normalize();
    normAttr.setXYZ(i0, seamA.x, seamA.y, seamA.z);
    normAttr.setXYZ(i1, seamA.x, seamA.y, seamA.z);
  }
  normAttr.needsUpdate = true;
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Crown furniture: the fibrous boot where fronds attach plus a few coconuts.
 * One merged geometry with vertex colours keeps this to a single draw call.
 */
export function createPalmCrownGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const colors: THREE.Color[] = [];
  // Closed, not open-ended: an open cylinder is a tube, and from the road you look
  // straight up into it, which is what made every crown read as a hollow cone.
  const boot = new THREE.CylinderGeometry(0.17, 0.3, 0.5, 10, 1, false);
  boot.translate(0, -0.08, 0);
  parts.push(boot);
  colors.push(new THREE.Color("#4a3a28"));

  const coconutSpots: Array<[number, number, number, number]> = [
    [0.26, -0.3, 0.1, 0.15],
    [-0.2, -0.34, 0.19, 0.13],
    [0.02, -0.36, -0.26, 0.14],
    [-0.24, -0.22, -0.16, 0.12],
  ];
  for (const [x, y, z, r] of coconutSpots) {
    const nut = new THREE.SphereGeometry(r, 8, 6);
    nut.translate(x, y, z);
    parts.push(nut);
    colors.push(new THREE.Color("#6d5535"));
  }

  // Merge manually: a tiny helper avoids pulling in the whole utils bundle.
  const merged: number[] = [];
  const mergedNormals: number[] = [];
  const mergedUvs: number[] = [];
  const mergedColors: number[] = [];
  const mergedIndices: number[] = [];
  let offset = 0;
  parts.forEach((part, index) => {
    const nonIndexed = part.index ? part.toNonIndexed() : part;
    const position = nonIndexed.getAttribute("position");
    const normal = nonIndexed.getAttribute("normal");
    const uv = nonIndexed.getAttribute("uv");
    const color = colors[index];
    for (let i = 0; i < position.count; i++) {
      merged.push(position.getX(i), position.getY(i), position.getZ(i));
      mergedNormals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      mergedUvs.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
      mergedColors.push(color.r, color.g, color.b);
    }
    for (let i = 0; i < position.count; i++) mergedIndices.push(offset + i);
    offset += position.count;
    if (nonIndexed !== part) nonIndexed.dispose();
    part.dispose();
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(merged, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(mergedNormals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(mergedUvs, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(mergedColors, 3));
  geometry.setIndex(mergedIndices);
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Low sidewalk tree-well collar and dark mulch mound that grounds each palm's
 * flared root collar in the pavement instead of letting a leaned base show a
 * gap against flat concrete.
 */
export function createPalmWellGeometry(): THREE.BufferGeometry {
  // A tree pit, not a washer lying on the paving: a stone ring round a bed of
  // soil that sits a few centimetres below the kerb, with just enough of an
  // outer face to meet the slabs. Sixteen sides, because an octagonal collar
  // around a round trunk reads as a mistake at arm's length.
  const SIDES = 16;
  const curbs: Array<[THREE.BufferGeometry, THREE.Color]> = [];
  const ring = new THREE.RingGeometry(0.42, 0.62, SIDES, 1);
  ring.rotateX(-Math.PI / 2);
  ring.translate(0, 0.062, 0);
  curbs.push([ring, new THREE.Color("#7f786c")]);
  const rim = new THREE.CylinderGeometry(0.62, 0.63, 0.07, SIDES, 1, true);
  rim.translate(0, 0.028, 0);
  curbs.push([rim, new THREE.Color("#777064")]);
  const bed = new THREE.CircleGeometry(0.45, SIDES);
  bed.rotateX(-Math.PI / 2);
  bed.translate(0, 0.044, 0);
  curbs.push([bed, new THREE.Color("#3b2e21")]);

  const merged: number[] = [];
  const mergedNormals: number[] = [];
  const mergedColors: number[] = [];
  const mergedIndices: number[] = [];
  let offset = 0;
  for (const [part, c] of curbs) {
    const nonIndexed = part.index ? part.toNonIndexed() : part;
    const position = nonIndexed.getAttribute("position");
    const normal = nonIndexed.getAttribute("normal");
    for (let i = 0; i < position.count; i++) {
      merged.push(position.getX(i), position.getY(i), position.getZ(i));
      mergedNormals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      mergedColors.push(c.r, c.g, c.b);
      mergedIndices.push(offset + i);
    }
    offset += position.count;
    if (nonIndexed !== part) nonIndexed.dispose();
    part.dispose();
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(merged, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(mergedNormals, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(mergedColors, 3));
  geometry.setIndex(mergedIndices);
  geometry.computeBoundingSphere();
  return geometry;
}

/** Correct endpoints for a cylinder rotated around its centre. */
export function palmTrunkPose(x: number, z: number, height: number, lean: number, base = 0) {
  // `base` is the surface the trunk grows out of. The unit trunk is centred on
  // its own origin, so without it a palm on a 0.15 m paving slab loses its root
  // flare inside the stone and reads as a pole pushed through the pavement.
  const root = Number.isFinite(base) ? base : 0;
  return {
    centerX: x - Math.sin(lean) * height / 2,
    centerY: root + Math.cos(lean) * height / 2,
    z,
    topX: x - Math.sin(lean) * height,
    topY: root + Math.cos(lean) * height,
  };
}

/**
 * Frond placement around one crown: an upper ring reaching up, a middle ring
 * spreading out and a lower ring that hangs down. Deterministic for a seed so
 * reloads keep the same silhouettes.
 */
export interface FrondPose {
  angle: number;
  /** Rotation around the crown axis; positive lifts the blade. */
  pitch: number;
  /** Length multiplier for this frond. */
  scale: number;
}

export function palmFrondPoses(count = 19, rotation = 0, seed = 0): FrondPose[] {
  const total = Math.max(6, Math.min(40, Math.floor(finite(count, 19))));
  const poses: FrondPose[] = [];
  // Rings are ordered from raised to hanging, and their shares are cumulative
  // sums. A crown must always spend its last quarter on drooping fronds: that is
  // what reads as a palm in silhouette instead of a vertical tuft.
  const rings = [
    { share: 0.26, pitch: 0.92, scale: 0.72 },
    { share: 0.3, pitch: 0.28, scale: 1.0 },
    { share: 0.24, pitch: -0.3, scale: 1.08 },
    { share: 0.2, pitch: -0.92, scale: 0.95 },
  ];
  let index = 0;
  for (const ring of rings) {
    const amount = Math.max(2, Math.round(total * ring.share));
    for (let k = 0; k < amount && index < total; k++, index++) {
      const wobble = Math.sin(seed * 12.9898 + index * 4.1414) * 0.5 + 0.5;
      const angle = rotation + (index / total) * Math.PI * 2 + wobble * 0.22;
      const pitch = ring.pitch + (wobble - 0.5) * 0.26;
      const scale = ring.scale * (0.86 + wobble * 0.3);
      poses.push({ angle, pitch, scale });
    }
  }
  return poses;
}

/**
 * A street-tree crown: one closed, lumpy mass of leaf.
 *
 * The trees used to be an icosahedron plus ten flat alpha-cut cards, and
 * the cards are what showed up in the screenshots as broken green sheets hanging
 * in the air. A card is a plane: seen edge-on it vanishes, and seen from below it
 * is a dark rectangle with a leaf drawn on it. This is a single closed mass with
 * its surface pushed in and out by noise, so it has a silhouette from every
 * angle, a normal to catch the sun on every facet, and no card anywhere.
 *
 * The mass is deliberately lumpy rather than spherical: a crown is a cluster of
 * leaf clumps, and the lumps are what the canopy shader shades as separate volumes.
 */
export interface CrownOptions {
  radius?: number;
  /** How far the noise pushes the surface in and out, as a fraction of radius. */
  lumpiness?: number;
  /** Detail of the sphere it starts from. */
  widthSegments?: number;
  heightSegments?: number;
  /** A deterministic seed so two crowns are never identical. */
  seed?: number;
}

/** Deterministic pseudo-noise on a sphere; cheap and periodic in the angle. */
function lump(x: number, y: number, z: number, seed: number): number {
  const a = Math.sin(x * 2.7 + seed) * Math.cos(z * 2.3 - seed * 0.7);
  const b = Math.sin(y * 4.1 + seed * 1.7) * Math.cos(x * 3.4 + seed * 2.1);
  const c = Math.sin((x + y + z) * 7.3 + seed * 3.3);
  const d = Math.cos((x * 5.2 - y * 4.7 + z * 5.9) + seed * 2.4);
  return a * 0.4 + b * 0.3 + c * 0.18 + d * 0.12;
}

export function createCanopyMassGeometry(options: CrownOptions = {}): THREE.BufferGeometry {
  const radius = Math.max(0.4, finite(options.radius, 1));
  const lumpiness = Math.max(0, Math.min(0.6, finite(options.lumpiness, 0.34)));
  const width = Math.max(6, Math.min(24, Math.floor(finite(options.widthSegments, 14))));
  const seed = finite(options.seed, 3.7);
  // Welded icosahedron gives uniform isotropic leaf-clump facets with zero polar pinching.
  const detail = width <= 10 ? 2 : 3;
  const raw = new THREE.IcosahedronGeometry(radius, detail);
  raw.deleteAttribute("uv");
  const geometry = mergeVertices(raw);
  raw.dispose();

  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  const uvs = new Float32Array(position.count * 2);
  const point = new THREE.Vector3();
  const unit = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    unit.copy(point).normalize();
    const push = 1 + lumpiness * lump(unit.x, unit.y, unit.z, seed);
    // Softly billowed lower skirt and slightly fuller crown dome without pancake flattening.
    const squash = unit.y < 0 ? 0.84 : 1.02;
    point.multiplyScalar(push);
    point.y *= squash;
    position.setXYZ(i, point.x, point.y, point.z);
    uvs[i * 2] = 0.5 + Math.atan2(unit.z, unit.x) / (Math.PI * 2);
    uvs[i * 2 + 1] = 0.5 + Math.asin(Math.max(-1, Math.min(1, unit.y))) / Math.PI;
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Compact 3-plane crossed & gently bowed 3D leaf-spray rosette.
 * Unlike single 2D billboards that disappear edge-on, three angled curved cards
 * read as an airy cluster of twigs and leaves from every viewing angle.
 */
export function createLeafSprayGeometry(size = 1): THREE.BufferGeometry {
  const s = Math.max(0.3, finite(size, 1));
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const planes = [
    { ry: 0, rx: 0.28 },
    { ry: Math.PI / 3, rx: -0.24 },
    { ry: (Math.PI * 2) / 3, rx: 0.22 },
  ];

  let base = 0;
  for (const plane of planes) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(plane.rx, plane.ry, 0));
    // 3x3 curved grid per spray card so silhouettes bow organically
    for (let iy = 0; iy < 3; iy++) {
      const v = iy / 2;
      const py = (v - 0.5) * s * 1.45;
      for (let ix = 0; ix < 3; ix++) {
        const u = ix / 2;
        const px = (u - 0.5) * s * 1.45;
        const bow = (1 - (u - 0.5) * (u - 0.5) * 4 - (v - 0.5) * (v - 0.5) * 4) * 0.14 * s;
        const pt = new THREE.Vector3(px, py, bow).applyQuaternion(q);
        const n = pt.clone();
        if (n.lengthSq() < 1e-5) n.set(0, 1, 0);
        else n.normalize();
        positions.push(pt.x, pt.y, pt.z);
        normals.push(n.x, n.y, n.z);
        uvs.push(u, v);
      }
    }
    for (let iy = 0; iy < 2; iy++) {
      for (let ix = 0; ix < 2; ix++) {
        const a = base + iy * 3 + ix;
        const b = a + 1;
        const c = a + 3;
        const d = a + 4;
        indices.push(a, b, c, b, d, c);
      }
    }
    base += 9;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Multi-lobed organic shrub volume replacing single low-poly soccer-ball icosahedrons
 * on plazas, sidewalk planters, and perimeter garden hedges.
 */
export function createShrubMassGeometry(seed = 2.4): THREE.BufferGeometry {
  return createCanopyMassGeometry({
    radius: 0.72,
    lumpiness: 0.36,
    widthSegments: 10,
    seed: finite(seed, 2.4),
  });
}
