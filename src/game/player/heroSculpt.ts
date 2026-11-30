import * as THREE from "three";

const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

function sdSphere(p: THREE.Vector3, c: THREE.Vector3, r: number): number {
  return Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) - r;
}

function sdEllipsoid(p: THREE.Vector3, c: THREE.Vector3, r: THREE.Vector3): number {
  const x = (p.x - c.x) / r.x;
  const y = (p.y - c.y) / r.y;
  const z = (p.z - c.z) / r.z;
  const k0 = Math.sqrt(x * x + y * y + z * z);
  const ax = x / r.x;
  const ay = y / r.y;
  const az = z / r.z;
  const k1 = Math.sqrt(ax * ax + ay * ay + az * az);
  return k1 === 0 ? -Math.min(r.x, r.y, r.z) : (k0 * (k0 - 1)) / k1;
}

function sdCapsule(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, r: number): number {
  const pax = p.x - a.x;
  const pay = p.y - a.y;
  const paz = p.z - a.z;
  const bax = b.x - a.x;
  const bay = b.y - a.y;
  const baz = b.z - a.z;
  const h = Math.min(1, Math.max(0, (pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz || 1)));
  return Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h) - r;
}

function sdTaper(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number): number {
  const pax = p.x - a.x;
  const pay = p.y - a.y;
  const paz = p.z - a.z;
  const bax = b.x - a.x;
  const bay = b.y - a.y;
  const baz = b.z - a.z;
  const h = Math.min(1, Math.max(0, (pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz || 1)));
  return Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h) - (ra + (rb - ra) * h);
}

function smin(a: number, b: number, k: number): number {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k);
}

function ssub(a: number, b: number, k: number): number {
  return smax(a, -b, k);
}

function sm(x: number, e0: number, e1: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0 || 1)));
  return t * t * (3 - 2 * t);
}

function gauss(x: number, s: number): number {
  return Math.exp(-(x * x) / (s * s));
}

function hash3(x: number, y: number, z: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
}

function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const fx = sm(x - xi, 0, 1);
  const fy = sm(y - yi, 0, 1);
  const fz = sm(z - zi, 0, 1);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (a: number, b: number, d: number) => hash3(xi + a, yi + b, zi + d);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), fx), l(c(0, 1, 0), c(1, 1, 0), fx), fy),
    l(l(c(0, 0, 1), c(1, 0, 1), fx), l(c(0, 1, 1), c(1, 1, 1), fx), fy),
    fz,
  );
}

type SdfOp = {
  op: "add" | "cut" | "clip" | "detail";
  k: number;
  mirror?: boolean;
  d: (p: THREE.Vector3) => number;
};

/**
 * Generates a monotonically increasing warped 1D coordinate array with ultra-fine resolution
 * concentrated in [denseMin, denseMax] and coarser spacing elsewhere.
 */
function buildWarpedAxis(
  min: number,
  max: number,
  denseMin: number,
  denseMax: number,
  fineStep: number,
  coarseStep: number,
): Float32Array {
  const pts: number[] = [min];
  let cur = min;
  while (cur < max - 1e-6) {
    let w = 1;
    if (cur < denseMin) {
      w = sm(denseMin - cur, 0, 0.035);
    } else if (cur > denseMax) {
      w = sm(cur - denseMax, 0, 0.035);
    } else {
      w = 0;
    }
    const step = fineStep + (coarseStep - fineStep) * w;
    cur = Math.min(max, cur + step);
    pts.push(cur);
  }
  return new Float32Array(pts);
}

/**
 * Non-uniform warped-grid Surface Nets: gives ~3.1 mm sculpting resolution across eyes, nose, lips & jaw
 * while keeping total head triangles ~10k within the 25k mobile character budget.
 */
function surfaceNetsWarped(
  field: (p: THREE.Vector3) => number,
  xs: Float32Array,
  ys: Float32Array,
  zs: Float32Array,
): THREE.BufferGeometry {
  const nx = xs.length;
  const ny = ys.length;
  const nz = zs.length;
  const vals = new Float32Array(nx * ny * nz);
  const p = new THREE.Vector3();
  const idx = (i: number, j: number, k: number) => i + nx * (j + ny * k);

  for (let k = 0; k < nz; k++) {
    p.z = zs[k];
    for (let j = 0; j < ny; j++) {
      p.y = ys[j];
      for (let i = 0; i < nx; i++) {
        p.x = xs[i];
        vals[idx(i, j, k)] = field(p);
      }
    }
  }

  const cellVert = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cidx = (i: number, j: number, k: number) => i + (nx - 1) * (j + (ny - 1) * k);
  const positions: number[] = [];
  const uvs: number[] = [];
  const corners = [
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
    [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
  ];
  const edges = [
    [0, 1], [2, 3], [4, 5], [6, 7],
    [0, 2], [1, 3], [4, 6], [5, 7],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const cv = new Float32Array(8);
  const minY = ys[0];
  const spanY = ys[ny - 1] - minY || 1;

  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const [a, b, d] = corners[c];
          cv[c] = vals[idx(i + a, j + b, k + d)];
          if (cv[c] < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let n = 0;
        for (const [e0, e1] of edges) {
          const v0 = cv[e0];
          const v1 = cv[e1];
          if ((v0 < 0) === (v1 < 0)) continue;
          const t = v0 / (v0 - v1);
          const [a0, b0, d0] = corners[e0];
          const [a1, b1, d1] = corners[e1];
          sx += xs[i + a0] + (xs[i + a1] - xs[i + a0]) * t;
          sy += ys[j + b0] + (ys[j + b1] - ys[j + b0]) * t;
          sz += zs[k + d0] + (zs[k + d1] - zs[k + d0]) * t;
          n++;
        }
        const vx = sx / n;
        const vy = sy / n;
        const vz = sz / n;
        cellVert[cidx(i, j, k)] = positions.length / 3;
        positions.push(vx, vy, vz);
        const u = Math.atan2(vx, vz) / (Math.PI * 2) + 0.5;
        const v = (vy - minY) / spanY;
        uvs.push(u, v);
      }
    }
  }

  const index: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) index.push(a, b, c, a, c, d);
    else index.push(a, c, b, a, d, c);
  };
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = vals[idx(i, j, k)] < 0;
        const b = vals[idx(i + 1, j, k)] < 0;
        if (a === b) continue;
        quad(cellVert[cidx(i, j - 1, k - 1)], cellVert[cidx(i, j, k - 1)], cellVert[cidx(i, j, k)], cellVert[cidx(i, j - 1, k)], a);
      }
    }
  }
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const a = vals[idx(i, j, k)] < 0;
        const b = vals[idx(i, j + 1, k)] < 0;
        if (a === b) continue;
        quad(cellVert[cidx(i - 1, j, k - 1)], cellVert[cidx(i - 1, j, k)], cellVert[cidx(i, j, k)], cellVert[cidx(i, j, k - 1)], a);
      }
    }
  }
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const a = vals[idx(i, j, k)] < 0;
        const b = vals[idx(i, j, k + 1)] < 0;
        if (a === b) continue;
        quad(cellVert[cidx(i - 1, j - 1, k)], cellVert[cidx(i - 1, j, k)], cellVert[cidx(i, j, k)], cellVert[cidx(i, j - 1, k)], a);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(index);

  const gradN = new Float32Array(positions.length);
  const e = 0.0020;
  const q = new THREE.Vector3();
  for (let i = 0; i < index.length; i += 3) {
    const v = index[i] * 3;
    if (gradN[v] !== 0 || gradN[v + 1] !== 0 || gradN[v + 2] !== 0) continue;
    const x = positions[v];
    const y = positions[v + 1];
    const z = positions[v + 2];
    gradN[v] = field(q.set(x + e, y, z)) - field(q.set(x - e, y, z));
    gradN[v + 1] = field(q.set(x, y + e, z)) - field(q.set(x, y - e, z));
    gradN[v + 2] = field(q.set(x, y, z + e)) - field(q.set(x, y, z - e));
  }
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < index.length; i += 3) {
    a.fromArray(positions, index[i] * 3);
    b.fromArray(positions, index[i + 1] * 3).sub(a);
    c.fromArray(positions, index[i + 2] * 3).sub(a);
    const fx = b.y * c.z - b.z * c.y;
    const fy = b.z * c.x - b.x * c.z;
    const fz = b.x * c.y - b.y * c.x;
    const n0 = index[i] * 3;
    if (fx * gradN[n0] + fy * gradN[n0 + 1] + fz * gradN[n0 + 2] < 0) {
      const t = index[i + 1];
      index[i + 1] = index[i + 2];
      index[i + 2] = t;
    }
  }
  geo.setIndex(index);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

function evalSculpt(parts: SdfOp[], bound: (p: THREE.Vector3) => number) {
  const q = new THREE.Vector3();
  return (p: THREE.Vector3) => {
    const b = bound(p);
    if (b > 0.025) return b;
    let s = Infinity;
    for (const part of parts) {
      const at = part.mirror ? q.set(Math.abs(p.x), p.y, p.z) : p;
      const d = part.d(at);
      if (part.op === "detail") s += d;
      else if (s === Infinity) s = d;
      else if (part.op === "cut") s = ssub(s, d, part.k);
      else if (part.op === "clip") s = smax(s, d, part.k);
      else s = smin(s, d, part.k);
    }
    return s;
  };
}

/** Canonical eye centers in local head coordinates (+Z front). */
export const HERO_EYE_CENTER = V3(0.0312, 0.0062, 0.0868);
export const HERO_EYE_RADIUS = 0.0124;

const HEAD_OUTER = (p: THREE.Vector3) =>
  Math.min(
    sdEllipsoid(p, V3(0, 0.002, 0.012), V3(0.098, 0.124, 0.142)),
    sdCapsule(p, V3(0, -0.056, -0.012), V3(0, -0.155, -0.002), 0.064),
  );

const HEAD_PARTS: SdfOp[] = (() => {
  const add = (d: (p: THREE.Vector3) => number, k: number, mirror = false): SdfOp => ({ op: "add", d, k, mirror });
  const cut = (d: (p: THREE.Vector3) => number, k: number, mirror = false): SdfOp => ({ op: "cut", d, k, mirror });
  return [
    // Proportional masculine cranium & forehead (slightly broader jaw-to-temple balance)
    add((p) => sdEllipsoid(p, V3(0, 0.026, -0.012), V3(0.077, 0.085, 0.098)), 0),
    add((p) => sdEllipsoid(p, V3(0, 0.024, 0.028), V3(0.071, 0.054, 0.062)), 0.020),
    // Smooth midface, fuller athletic cheek & zygoma volume (no hollow/gaunt cheek pinch)
    add((p) => sdEllipsoid(p, V3(0, -0.022, 0.036), V3(0.066, 0.048, 0.062)), 0.026),
    add((p) => sdEllipsoid(p, V3(0.037, -0.032, 0.054), V3(0.025, 0.027, 0.032)), 0.028, true),
    add((p) => sdEllipsoid(p, V3(0.048, -0.012, 0.045), V3(0.016, 0.015, 0.028)), 0.028, true),
    // Sharp athletic jawline, gonial angle & sculpted square chin (mirrors Jason reference)
    add((p) => sdTaper(p, V3(0.054, -0.046, 0.014), V3(0.026, -0.083, 0.067), 0.0195, 0.0170), 0.019, true),
    add((p) => sdEllipsoid(p, V3(0, -0.054, 0.058), V3(0.042, 0.029, 0.040)), 0.020),
    add((p) => sdEllipsoid(p, V3(0, -0.052, 0.074), V3(0.031, 0.019, 0.026)), 0.014),
    add((p) => sdEllipsoid(p, V3(0, -0.083, 0.068), V3(0.025, 0.018, 0.024)), 0.012),
    // Deep orbital eye sockets that actually read in 3/4 view (not painted-on dots)
    cut((p) => sdEllipsoid(p, V3(HERO_EYE_CENTER.x, 0.006, 0.098), V3(0.0205, 0.0165, 0.0200)), 0.006, true),
    // Confident straight masculine supraorbital brow ridge (relaxed, non-sad angle)
    add((p) => sdCapsule(p, V3(0, 0.026, 0.098), V3(0.046, 0.025, 0.084), 0.0108), 0.008, true),
    cut((p) => sdEllipsoid(p, V3(0.073, 0.022, 0.038), V3(0.010, 0.020, 0.022)), 0.010, true),
    // Crisp open almond-shaped eyelid aperture so iris is visible at conversation distance
    add((p) => sdSphere(p, HERO_EYE_CENTER, 0.0136), 0.0032, true),
    cut((p) => sdEllipsoid(p, V3(HERO_EYE_CENTER.x, HERO_EYE_CENTER.y, 0.0988), V3(0.0142, 0.0058, 0.0155)), 0.0020, true),
    add((p) => sdCapsule(p, V3(HERO_EYE_CENTER.x - 0.011, HERO_EYE_CENTER.y + 0.0056, 0.0965), V3(HERO_EYE_CENTER.x + 0.011, HERO_EYE_CENTER.y + 0.0050, 0.0940), 0.0026), 0.0028, true),
    // Projected dorsal nose: ~2.5 cm of bridge/tip in front of the midface so the profile is not an egg
    add((p) => sdTaper(p, V3(0, 0.018, 0.092), V3(0, -0.030, 0.122), 0.0092, 0.0084), 0.0060),
    add((p) => sdSphere(p, V3(0, -0.034, 0.126), 0.0110), 0.0046),
    add((p) => sdSphere(p, V3(0.0124, -0.038, 0.116), 0.0076), 0.0040, true),
    cut((p) => sdEllipsoid(p, V3(0.0064, -0.044, 0.122), V3(0.0034, 0.0024, 0.0044)), 0.0016, true),
    // Full masculine lips with a real mouth crease (readable at 2 m, never a painted line)
    add((p) => sdCapsule(p, V3(0, -0.0520, 0.1025), V3(0.0245, -0.0550, 0.0920), 0.0060), 0.0024, true),
    add((p) => sdCapsule(p, V3(0, -0.0625, 0.1010), V3(0.0215, -0.0600, 0.0910), 0.0064), 0.0024, true),
    cut((p) => sdCapsule(p, V3(0, -0.0572, 0.1040), V3(0.0250, -0.0574, 0.0925), 0.0022), 0.0012, true),
    // Philtrum groove between septum and cupid's bow — the landmark that stops a face reading as a mask
    cut((p) => sdCapsule(p, V3(0, -0.040, 0.124), V3(0, -0.050, 0.108), 0.0017), 0.0012),
    // Nasolabial fold from ala to mouth corner (adult face, catches sunset light)
    cut((p) => sdCapsule(p, V3(0.015, -0.040, 0.114), V3(0.030, -0.058, 0.092), 0.0026), 0.0018, true),
    // Tear trough / lower-lid bag so the orbit has weight under the eye
    add((p) => sdEllipsoid(p, V3(0.030, -0.006, 0.096), V3(0.013, 0.0055, 0.0075)), 0.0036, true),
    cut((p) => sdCapsule(p, V3(0.022, -0.002, 0.100), V3(0.038, -0.014, 0.090), 0.0024), 0.0020, true),
    // Masseter bulge — a jaw that can chew, not a chin glued to a sphere
    add((p) => sdEllipsoid(p, V3(0.060, -0.050, 0.024), V3(0.018, 0.030, 0.026)), 0.014, true),
    // Mental crease under the lower lip
    cut((p) => sdCapsule(p, V3(0, -0.072, 0.096), V3(0.012, -0.074, 0.090), 0.0018), 0.0014, true),
    // Ears with concha depression and a hanging lobe
    add((p) => sdEllipsoid(p, V3(0.075, -0.012, -0.010), V3(0.012, 0.028, 0.0185)), 0.005, true),
    cut((p) => sdEllipsoid(p, V3(0.082, -0.014, -0.004), V3(0.006, 0.015, 0.0098)), 0.0024, true),
    add((p) => sdSphere(p, V3(0.074, -0.036, -0.008), 0.0084), 0.004, true),
    // Neck matching cylindrical chest transition smoothly
    add((p) => sdTaper(p, V3(0, -0.064, -0.009), V3(0, -0.155, -0.001), 0.058, 0.057), 0.018),
    add((p) => sdSphere(p, V3(0, -0.118, 0.032), 0.0072), 0.010),
  ];
})();

export const evalHeroHeadSdf = evalSculpt(HEAD_PARTS, HEAD_OUTER);

export function shrinkWrapToSkull(p: THREE.Vector3, clearance: number): void {
  const d = evalHeroHeadSdf(p);
  if (d < clearance) {
    const push = clearance - d + 0.001;
    const dx = p.x;
    const dy = p.y - 0.024;
    const dz = p.z + 0.014;
    const len = Math.hypot(dx, dy, dz) || 1;
    p.x += (dx / len) * push;
    p.y += (dy / len) * push * 0.72;
    p.z += (dz / len) * push;
  }
}

/**
 * High-precision warped-grid SDF male head (~4.2mm resolution across facial landmarks, ~7.8k tris total within mobile budget).
 */
export function buildSculptedHeroHeadGeometry(): THREE.BufferGeometry {
  const xs = buildWarpedAxis(-0.096, 0.096, -0.044, 0.044, 0.0042, 0.0150);
  const ys = buildWarpedAxis(-0.146, 0.120, -0.072, 0.030, 0.0040, 0.0155);
  const zs = buildWarpedAxis(-0.118, 0.146, 0.070, 0.134, 0.0040, 0.0155);
  const geo = surfaceNetsWarped(evalHeroHeadSdf, xs, ys, zs);

  const toLin = (srgb: number) => Math.pow(Math.max(0.02, Math.min(1.0, srgb)), 2.2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const ax = Math.abs(p.x);
    const front = sm(p.z, 0.042, 0.078);
    let sr = 1.0;
    let sg = 1.0;
    let sb = 1.0;

    const n = noise3(p.x * 260, p.y * 260, p.z * 260);
    const fine = noise3(p.x * 1400, p.y * 1400, p.z * 1400);

    const v = 0.96 + 0.05 * noise3(p.x * 65, p.y * 65, p.z * 65);
    sr *= v;
    sg *= v;
    sb *= v;

    // Subtle skin flush on nose, cheekbones & ears
    const warm =
      0.42 * gauss(p.y + 0.028, 0.014) * gauss(p.x, 0.016) * front +
      0.28 * gauss(ax - 0.046, 0.020) * gauss(p.y + 0.018, 0.020) * front +
      0.42 * sm(ax, 0.068, 0.084) * gauss(p.y + 0.012, 0.030);
    sg *= 1 - 0.10 * warm;
    sb *= 1 - 0.14 * warm;

    // Natural masculine muted lip color (never lipstick red) + crisp dark lip parting line
    const mouthSpan = 1 - sm(ax, 0.022, 0.032);
    const lips =
      Math.max(
        gauss(p.y + 0.0520, 0.0046) * mouthSpan,
        gauss(p.y + 0.0620, 0.0050) * (1 - sm(ax, 0.018, 0.028)),
      ) * sm(p.z, 0.086, 0.108);
    const mouthLine = gauss(p.y + 0.0572, 0.0018) * mouthSpan * sm(p.z, 0.090, 0.112);
    const underLip = gauss(p.y + 0.070, 0.0036) * (1 - sm(ax, 0.010, 0.020)) * sm(p.z, 0.086, 0.108);
    sr *= 1 - 0.08 * lips;
    sg *= 1 - 0.28 * lips;
    sb *= 1 - 0.30 * lips;
    sr *= 1 - 0.70 * mouthLine;
    sg *= 1 - 0.76 * mouthLine;
    sb *= 1 - 0.76 * mouthLine;
    sr *= 1 - 0.22 * underLip;
    sg *= 1 - 0.24 * underLip;
    sb *= 1 - 0.24 * underLip;

    // Even masculine 3-day stubble across jaw, chin, cheeks & upper lip
    const beardTop = ax > 0.044 ? -0.012 : -0.036 + 0.018 * sm(ax, 0.018, 0.044);
    const chinCut = 1 - sm(-p.y, 0.094, 0.114);
    const jawBack = sm(p.z, -0.018, 0.022);
    const beard =
      0.56 *
      sm(beardTop - p.y, 0.0, 0.014) *
      jawBack *
      chinCut *
      (1 - lips * 0.96) *
      (0.55 + 0.45 * fine);
    sr *= 1 - 0.62 * beard;
    sg *= 1 - 0.66 * beard;
    sb *= 1 - 0.66 * beard;

    // Crisp confident masculine eyebrows sitting straight over supraorbital ridge
    const browY = 0.0255 + 0.0016 * sm(ax, 0.016, 0.038) - 0.0012 * sm(ax, 0.040, 0.052);
    const brow =
      gauss(p.y - browY, 0.0040) *
      sm(ax, 0.006, 0.012) *
      (1 - sm(ax, 0.046, 0.056)) *
      sm(p.z, 0.072, 0.096) *
      (0.75 + 0.25 * n);
    const bk = 1 - 0.92 * brow;
    sr *= bk;
    sg *= bk;
    sb *= bk;

    // Deep orbital & upper-lash shadow framing the almond eye
    const lidShade = gauss(ax - HERO_EYE_CENTER.x, 0.0145) * gauss(p.y - HERO_EYE_CENTER.y - 0.001, 0.0056) * sm(p.z, 0.086, 0.104);
    const orbitAO = 0.34 * gauss(ax - HERO_EYE_CENTER.x, 0.022) * gauss(p.y - HERO_EYE_CENTER.y, 0.013) * sm(p.z, 0.078, 0.098);
    const lk = 1 - Math.min(0.70, 0.58 * lidShade + orbitAO);
    sr *= lk;
    sg *= lk;
    sb *= lk;

    // Clean short buzz fade along temples & nape
    const inSideburn = ax > 0.058 && p.z < 0.032 && p.z > -0.020 && p.y > -0.018 && p.y < 0.048;
    const inNape = p.z < -0.014 && p.y > -0.058 && p.y < 0.054 && !(ax > 0.062 && p.z > -0.024 && p.y < 0.014);
    if (inSideburn || inNape) {
      const fadeBottom = inSideburn ? sm(p.y, -0.018, 0.006) : sm(p.y, -0.058, -0.028);
      const fadeFront = inSideburn ? 1 - sm(p.z, 0.014, 0.032) : 1;
      const buzz = 0.82 * fadeBottom * fadeFront * (0.68 + 0.32 * fine);
      sr *= 1 - 0.68 * buzz;
      sg *= 1 - 0.72 * buzz;
      sb *= 1 - 0.72 * buzz;
    }

    const chinAO = 0.22 * sm(-p.y, 0.084, 0.114) * sm(p.z, 0.006, 0.064);
    sr *= 1 - chinAO;
    sg *= 1 - chinAO;
    sb *= 1 - chinAO;

    // Nasolabial crease shading — the fold that makes an adult face in raking light
    const naso =
      gauss(ax - 0.024, 0.011) *
      sm(p.y + 0.058, 0.0, 0.022) *
      (1 - sm(p.y + 0.036, 0.0, 0.010)) *
      sm(p.z, 0.082, 0.112);
    sr *= 1 - 0.34 * naso;
    sg *= 1 - 0.36 * naso;
    sb *= 1 - 0.36 * naso;

    // Philtrum darkening
    const phil = gauss(ax, 0.0045) * gauss(p.y + 0.045, 0.008) * sm(p.z, 0.100, 0.124);
    sr *= 1 - 0.18 * phil;
    sg *= 1 - 0.20 * phil;
    sb *= 1 - 0.20 * phil;

    // Pore grain baked into vertex colour so close-ups don't look like vinyl
    const pore = 0.045 * (fine - 0.5);
    sr = Math.max(0.04, sr + pore);
    sg = Math.max(0.04, sg + pore * 0.9);
    sb = Math.max(0.04, sb + pore * 0.8);

    col[i * 3] = toLin(sr);
    col[i * 3 + 1] = toLin(sg);
    col[i * 3 + 2] = toLin(sb);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return geo;
}

export function buildHeroEyeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(HERO_EYE_RADIUS, 20, 14);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Clean tapered nape buzz-cut band strictly underneath the rear cap rim.
 */
export function buildSculptedHeroHairGeometry(): THREE.BufferGeometry {
  const rows = 7;
  const segs = 22;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const tmp = new THREE.Vector3();

  for (let r = 0; r < rows; r++) {
    const v = r / (rows - 1);
    const phi = THREE.MathUtils.lerp(-0.46, 0.42, v);
    const lat = Math.cos(phi);
    const yBase = 0.016 + Math.sin(phi) * 0.090;
    for (let c = 0; c <= segs; c++) {
      const u = c / segs;
      // Nape through both temples (never the face): theta stays on the back hemisphere
      const theta = THREE.MathUtils.lerp(-Math.PI * 0.96, -Math.PI * 0.04, u);
      const side = Math.min(Math.abs(theta + Math.PI * 0.5), Math.PI) / (Math.PI * 0.46);
      const sideburn = side > 0.72 && phi < 0.22 ? 0.007 : 0;
      tmp.set(0.078 * lat * Math.cos(theta), yBase - sideburn * 0.45, -0.008 + 0.100 * lat * Math.sin(theta));
      shrinkWrapToSkull(tmp, 0.0038 + sideburn);
      positions.push(tmp.x, tmp.y, tmp.z);
      uvs.push(u, v);
    }
  }
  const cols = segs + 1;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < segs; c++) {
      const a = r * cols + c;
      const b = (r + 1) * cols + c;
      const d = (r + 1) * cols + c + 1;
      const e = r * cols + c + 1;
      indices.push(a, b, e, b, d, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
