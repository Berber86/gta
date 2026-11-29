import * as THREE from "three";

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
  high: { segments: 9, columns: COLUMNS, length: 5.9, width: 0.78, trunk: { radial: 12, rings: 10 } },
  medium: { segments: 6, columns: SIMPLE_COLUMNS, length: 5.8, width: 0.8, trunk: { radial: 8, rings: 6 } },
  low: { segments: 4, columns: SIMPLE_COLUMNS, length: 5.6, width: 0.76, trunk: { radial: 6, rings: 4 } },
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
  const petiole = Math.min(1, clamped / 0.14);
  const blade = Math.pow(Math.sin(Math.PI * Math.pow(clamped, 0.82)), 0.62);
  return width * petiole * blade * (0.9 - 0.35 * clamped);
}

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
    for (const column of columns) {
      // Midrib sits above the edges, so the blade folds downwards like a leaf.
      const lift = fold * Math.pow(Math.abs(column), 1.35) * half;
      const across = column * half;
      const x = spine.x - Math.sin(twist) * across;
      const y = spine.y - lift;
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
  const radial = Math.max(6, Math.min(24, Math.floor(finite(radialSegments, 12))));
  const heights = Math.max(3, Math.min(24, Math.floor(finite(rings, 10))));
  // Root flare, then a slow taper towards the crown.
  const radiusAt = (t: number) => {
    const flare = Math.pow(1 - t, 3.2) * 0.2;
    return 0.155 + 0.06 * (1 - t) + flare;
  };
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= heights; i++) {
    const t = i / heights;
    const y = t - 0.5;
    const radius = radiusAt(t);
    // Slight sideways drift makes the trunk look grown rather than extruded.
    const drift = 0.045 * Math.sin(Math.PI * t) * (1 - t);
    for (let n = 0; n < radial; n++) {
      const a = (n / radial) * Math.PI * 2;
      const x = Math.cos(a) * radius + drift;
      const z = Math.sin(a) * radius;
      positions.push(x, y, z);
      normals.push(Math.cos(a), 0.08, Math.sin(a));
      uvs.push(n / radial, t * 4);
    }
    if (i < heights) {
      const row = i * radial;
      const next = row + radial;
      for (let n = 0; n < radial; n++) {
        const a = row + n;
        const b = row + ((n + 1) % radial);
        const c = next + n;
        const d = next + ((n + 1) % radial);
        indices.push(a, b, c, b, d, c);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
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
  const boot = new THREE.CylinderGeometry(0.2, 0.34, 0.62, 10, 1, true);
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

/** Correct endpoints for a cylinder rotated around its centre. */
export function palmTrunkPose(x: number, z: number, height: number, lean: number) {
  return {
    centerX: x - Math.sin(lean) * height / 2,
    centerY: Math.cos(lean) * height / 2,
    z,
    topX: x - Math.sin(lean) * height,
    topY: Math.cos(lean) * height,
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
