import * as THREE from "three";

/**
 * Cross-section ring for a lofted surface.
 *
 * Coordinates: +X is the character's left, +Z is forward (the way the hero faces),
 * +Y is up. `theta` runs around the body: 0 = +X (left flank), PI/2 = +Z (front),
 * PI = -X (right flank), -PI/2 = -Z (back).
 *
 * A ring is an ellipse (`rx`, `rz`) around (`cx`, `cz`) displaced outwards by
 * `bump(theta)` and vertically by `lift(theta)`. Muscles, garment drape and
 * hem waves are all expressed as those two smooth functions, which keeps every
 * piece watertight and lets neighbouring rings blend without seams.
 */
export interface LoftRing {
  y: number;
  cx?: number;
  cz?: number;
  rx: number;
  rz: number;
  bump?: (theta: number, t: number) => number;
  lift?: (theta: number, t: number) => number;
  deform?: (theta: number, out: { x: number; y: number; z: number }) => void;
}

export interface LoftOptions {
  radialSegments?: number;
  /** Wrap the surface into a closed tube (default) or build an open panel. */
  closed?: boolean;
  /** Angular span for open panels, in radians. */
  thetaStart?: number;
  thetaEnd?: number;
  capBottom?: boolean;
  capTop?: boolean;
  /** Horizontal texture repeat (0..1 maps to the full sweep). */
  uScale?: number;
}

export interface LoftSheetResult {
  geometry: THREE.BufferGeometry;
  /** Top boundary samples, useful for sewing trims onto the open edge. */
  topEdge: THREE.Vector3[];
}

export function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function gaussian(x: number, center: number, width: number): number {
  const d = (x - center) / width;
  return Math.exp(-d * d);
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1)));
  return t * t * (3 - 2 * t);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Builds a watertight, outward-facing lofted BufferGeometry from vertical rings.
 * The UV seam sits at the rear (-Z) so the front stays continuous.
 */
export function loftRings(
  rings: LoftRing[],
  radialSegments: number,
  capBottom = true,
  capTop = true,
): THREE.BufferGeometry {
  // Rings always run bottom-to-top: a descending table would flip the winding
  // and turn the mesh inside out, which reads as holes and dark seams.
  const ordered = rings.length > 1 && rings[0].y > rings[rings.length - 1].y ? [...rings].reverse() : rings;
  return loft(ordered, {
    radialSegments,
    capBottom,
    capTop,
    closed: true,
  }).geometry;
}

/**
 * General loft: closed tube, or an open panel across an angular span.
 */
export function loft(rings: LoftRing[], options: LoftOptions = {}): LoftSheetResult {
  const radialSegments = options.radialSegments ?? 24;
  const closed = options.closed ?? true;
  const thetaStart = options.thetaStart ?? -Math.PI * 0.5;
  const thetaEnd = options.thetaEnd ?? (closed ? Math.PI * 1.5 : Math.PI * 0.5);
  const capBottom = options.capBottom ?? true;
  const capTop = options.capTop ?? true;
  const uScale = options.uScale ?? 1;

  const cols = closed ? radialSegments + 1 : radialSegments;
  const rows = rings.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const scratch = { x: 0, y: 0, z: 0 };
  const topEdge: THREE.Vector3[] = [];

  for (let r = 0; r < rows; r++) {
    const ring = rings[r];
    const cx = ring.cx ?? 0;
    const cz = ring.cz ?? 0;
    const v = rows > 1 ? r / (rows - 1) : 0;
    for (let c = 0; c < (closed ? cols : cols); c++) {
      const u = closed ? c / radialSegments : c / Math.max(1, cols - 1);
      const theta = closed ? thetaStart + u * Math.PI * 2 : lerp(thetaStart, thetaEnd, u);
      const bump = ring.bump ? ring.bump(theta, v) : 0;
      const lift = ring.lift ? ring.lift(theta, v) : 0;
      let px = cx + (ring.rx + bump) * Math.cos(theta);
      let py = ring.y + lift;
      let pz = cz + (ring.rz + bump) * Math.sin(theta);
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
      uvs.push(u * uScale, v);
      if (r === rows - 1) topEdge.push(new THREE.Vector3(px, py, pz));
    }
  }

  const sweepCols = closed ? cols - 1 : cols - 1;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < sweepCols; c++) {
      const a = r * cols + c;
      const b = (r + 1) * cols + c;
      const d = (r + 1) * cols + c + 1;
      const e = r * cols + c + 1;
      indices.push(a, b, e);
      indices.push(b, d, e);
    }
  }

  if (closed && capBottom && rows > 0) {
    const bot = rings[0];
    const centerIdx = positions.length / 3;
    positions.push(bot.cx ?? 0, bot.y, bot.cz ?? 0);
    uvs.push(0.5, 0);
    for (let c = 0; c < radialSegments; c++) {
      indices.push(centerIdx, c, (c + 1) % cols);
    }
  }

  if (closed && capTop && rows > 0) {
    const top = rings[rows - 1];
    const centerIdx = positions.length / 3;
    positions.push(top.cx ?? 0, top.y, top.cz ?? 0);
    uvs.push(0.5, 1);
    const base = (rows - 1) * cols;
    for (let c = 0; c < radialSegments; c++) {
      indices.push(centerIdx, base + ((c + 1) % cols), base + c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return { geometry, topEdge };
}

/**
 * Free-form parametric sheet: `cols` samples across `u`, `rows` samples along `v`.
 * Used for garment panels whose top edge, hem and drape are all functions of
 * both coordinates, which a stack of horizontal rings cannot express.
 */
export function buildSheet(
  cols: number,
  rows: number,
  point: (u: number, v: number, out: THREE.Vector3) => void,
  uvFor?: (u: number, v: number) => [number, number],
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const scratch = new THREE.Vector3();

  for (let r = 0; r < rows; r++) {
    const v = rows > 1 ? r / (rows - 1) : 0;
    for (let c = 0; c < cols; c++) {
      const u = cols > 1 ? c / (cols - 1) : 0;
      point(u, v, scratch);
      positions.push(scratch.x, scratch.y, scratch.z);
      const [su, sv] = uvFor ? uvFor(u, v) : [u, v];
      uvs.push(su, sv);
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = (r + 1) * cols + c;
      const d = (r + 1) * cols + c + 1;
      const e = r * cols + c + 1;
      indices.push(a, b, e, b, d, e);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Closed ribbon lofted along a 3D spline — garment binding, straps, cables. */
export function loftRibbon(
  points: THREE.Vector3[],
  halfWidth: number,
  halfThick: number,
  tubularSegments = 18,
  radialSegments = 8,
  /** Axis the ribbon's width runs along; tilt it to lay a strap on a slope. */
  widthAxis: THREE.Vector3 = new THREE.Vector3(1, 0, 0),
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const worldSide = widthAxis.clone().normalize();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const v = i / tubularSegments;
    const pt = curve.getPointAt(v);
    const tangent = curve.getTangentAt(v).normalize();
    normal.crossVectors(tangent, worldSide);
    if (normal.lengthSq() < 1e-8) normal.set(0, 0, 1);
    normal.normalize();
    binormal.crossVectors(normal, tangent).normalize();

    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const angle = u * Math.PI * 2;
      const px = pt.x + normal.x * Math.cos(angle) * halfThick + binormal.x * Math.sin(angle) * halfWidth;
      const py = pt.y + normal.y * Math.cos(angle) * halfThick + binormal.y * Math.sin(angle) * halfWidth;
      const pz = pt.z + normal.z * Math.cos(angle) * halfThick + binormal.z * Math.sin(angle) * halfWidth;
      positions.push(px, py, pz);
      uvs.push(u, v);
    }
  }

  const cols = radialSegments + 1;
  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + j + 1;
      const d = i * cols + j + 1;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Tapered bone between two points: the building block of fingers and toes. */
export function loftBone(
  from: THREE.Vector3,
  to: THREE.Vector3,
  rFrom: number,
  rTo: number,
  radialSegments = 8,
  rings = 4,
): THREE.BufferGeometry {
  const dir = to.clone().sub(from).normalize();
  const helper = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3().crossVectors(dir, helper).normalize();
  const up = new THREE.Vector3().crossVectors(side, dir).normalize();
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const length = from.distanceTo(to);

  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const center = from.clone().lerp(to, t);
    const radius = lerp(rFrom, rTo, t);
    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const a = u * Math.PI * 2;
      const p = center
        .clone()
        .addScaledVector(side, Math.cos(a) * radius)
        .addScaledVector(up, Math.sin(a) * radius);
      positions.push(p.x, p.y, p.z);
      uvs.push(u, (t * length) / 0.25);
    }
  }

  const cols = radialSegments + 1;
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + j + 1;
      const d = i * cols + j + 1;
      indices.push(a, b, d, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Joins geometries that share position/uv/normal (and optional color) attributes. */
export function mergeGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let vertOffset = 0;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const hasAnyColor = geos.some((g) => Boolean(g.attributes.color));

  for (const g of geos) {
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = g.attributes.position as THREE.BufferAttribute;
    const norm = g.attributes.normal as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute | undefined;
    const col = g.attributes.color as THREE.BufferAttribute | undefined;

    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(norm.getX(i), norm.getY(i), norm.getZ(i));
      if (uv) uvs.push(uv.getX(i), uv.getY(i));
      else uvs.push(0, 0);
      if (hasAnyColor) {
        if (col) colors.push(col.getX(i), col.getY(i), col.getZ(i));
        else colors.push(1, 1, 1);
      }
    }

    if (g.index) {
      const idx = g.index;
      for (let i = 0; i < idx.count; i++) {
        indices.push(idx.getX(i) + vertOffset);
      }
    } else {
      for (let i = 0; i < pos.count; i++) indices.push(i + vertOffset);
    }
    vertOffset += pos.count;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  out.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  if (hasAnyColor) out.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  out.setIndex(indices);
  return out;
}

/** Writes a scalar field into a vertex-colour attribute (used for cloth shading). */
export function applyVertexShade(
  geometry: THREE.BufferGeometry,
  shade: (p: THREE.Vector3, index: number) => number,
): void {
  const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const value = Math.max(0.35, Math.min(1.2, shade(p, i)));
    const linear = Math.pow(value, 2.2);
    colors[i * 3] = linear;
    colors[i * 3 + 1] = linear;
    colors[i * 3 + 2] = linear;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}

/** Smooth 1D Catmull-Rom resampling of a (position, value) table. */
export function resampleTable(rows: ReadonlyArray<readonly [number, number]>, count: number): Array<[number, number]> {
  if (rows.length < 3 || count <= rows.length) return rows.map((r) => [r[0], r[1]] as [number, number]);
  const at = (i: number) => rows[Math.max(0, Math.min(rows.length - 1, i))];
  const out: Array<[number, number]> = [];
  const segments = rows.length - 1;
  for (let i = 0; i < count; i++) {
    const t = (i / (count - 1)) * segments;
    const seg = Math.min(segments - 1, Math.floor(t));
    const f = t - seg;
    const p0 = at(seg - 1);
    const p1 = at(seg);
    const p2 = at(seg + 1);
    const p3 = at(seg + 2);
    const y = lerp(p1[0], p2[0], f);
    const v0 = p0[1];
    const v1 = p1[1];
    const v2 = p2[1];
    const v3 = p3[1];
    // Catmull-Rom basis, clamped to stay within the table's range.
    const value =
      0.5 *
      (2 * v1 + (-v0 + v2) * f + (2 * v0 - 5 * v1 + 4 * v2 - v3) * f * f + (-v0 + 3 * v1 - 3 * v2 + v3) * f * f * f);
    out.push([y, Math.max(Math.min(v1, v2) - 0.004, Math.min(Math.max(v1, v2) + 0.004, value))]);
  }
  return out;
}
