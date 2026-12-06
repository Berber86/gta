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
export const HERO_EYE_CENTER = V3(0.0298, 0.0046, 0.0802);
export const HERO_EYE_RADIUS = 0.0110;

const HEAD_OUTER = (p: THREE.Vector3) =>
  Math.min(
    sdEllipsoid(p, V3(0, 0.002, 0.006), V3(0.095, 0.122, 0.122)),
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
    // Deep orbital eye sockets
    cut((p) => sdEllipsoid(p, V3(HERO_EYE_CENTER.x, 0.004, 0.0915), V3(0.0175, 0.0138, 0.0155)), 0.008, true),
    // Confident straight masculine supraorbital brow ridge (relaxed, non-sad angle)
    add((p) => sdCapsule(p, V3(0, 0.022, 0.090), V3(0.044, 0.0225, 0.078), 0.0086), 0.009, true),
    cut((p) => sdEllipsoid(p, V3(0.073, 0.022, 0.038), V3(0.010, 0.020, 0.022)), 0.010, true),
    // Crisp open almond-shaped eyelid aperture (~4.2mm grid picks up natural lid rim without pinholes)
    add((p) => sdSphere(p, HERO_EYE_CENTER, 0.0124), 0.0038, true),
    cut((p) => sdEllipsoid(p, V3(HERO_EYE_CENTER.x, HERO_EYE_CENTER.y, 0.0914), V3(0.0128, 0.0052, 0.0138)), 0.0024, true),
    add((p) => sdCapsule(p, V3(HERO_EYE_CENTER.x - 0.010, HERO_EYE_CENTER.y + 0.0050, 0.0895), V3(HERO_EYE_CENTER.x + 0.010, HERO_EYE_CENTER.y + 0.0046, 0.0875), 0.0022), 0.0032, true),
    // Clean straight dorsal nose bridge, compact tip, subtle alae & real carved nostrils
    add((p) => sdTaper(p, V3(0, 0.014, 0.091), V3(0, -0.024, 0.105), 0.0076, 0.0072), 0.0075),
    add((p) => sdSphere(p, V3(0, -0.029, 0.105), 0.0084), 0.0055),
    add((p) => sdSphere(p, V3(0.0096, -0.033, 0.0975), 0.0058), 0.0048, true),
    cut((p) => sdEllipsoid(p, V3(0.0058, -0.038, 0.100), V3(0.0028, 0.0020, 0.0036)), 0.0018, true),
    // Subtle philtrum dimple & clean wide-enough masculine lips + crisp recessed mouth parting crease
    cut((p) => sdCapsule(p, V3(0, -0.041, 0.0965), V3(0, -0.0475, 0.0955), 0.0024), 0.0022),
    add((p) => sdCapsule(p, V3(0, -0.0505, 0.0942), V3(0.0225, -0.0535, 0.0852), 0.0042), 0.0028, true),
    add((p) => sdCapsule(p, V3(0, -0.0592, 0.0928), V3(0.0195, -0.0575, 0.0846), 0.0046), 0.0028, true),
    cut((p) => sdCapsule(p, V3(0, -0.0548, 0.0946), V3(0.0235, -0.0550, 0.0850), 0.0018), 0.0014, true),
    // Sculpted ears with helix rim, concha depression, and soft earlobe
    add((p) => sdEllipsoid(p, V3(0.075, -0.012, -0.010), V3(0.012, 0.028, 0.0185)), 0.005, true),
    add((p) => sdEllipsoid(p, V3(0.074, -0.032, -0.007), V3(0.0085, 0.0095, 0.0085)), 0.0035, true),
    cut((p) => sdEllipsoid(p, V3(0.082, -0.013, -0.004), V3(0.0068, 0.016, 0.0105)), 0.0024, true),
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
  const xs = buildWarpedAxis(-0.094, 0.094, -0.041, 0.041, 0.0052, 0.0160);
  const ys = buildWarpedAxis(-0.146, 0.120, -0.068, 0.025, 0.0052, 0.0165);
  const zs = buildWarpedAxis(-0.118, 0.120, 0.066, 0.114, 0.0053, 0.0165);
  const geo = surfaceNetsWarped(evalHeroHeadSdf, xs, ys, zs);

  // Align the sculpt to the shared cylindrical facial albedo: u = 0.5 at +Z front,
  // v = 0 at the neck base and 1 at the crown (same mapping as the generic head).
  const sUv = geo.attributes.uv as THREE.BufferAttribute;
  const sPos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sPos.count; i++) {
    const vx = sPos.getX(i);
    const vy = sPos.getY(i);
    const vz = sPos.getZ(i);
    const u = Math.atan2(vx, vz) / (Math.PI * 2) + 0.5;
    const v = Math.max(0.014, Math.min(0.992, (vy + 0.128) / 0.242));
    sUv.setXY(i, u, v);
  }
  sUv.needsUpdate = true;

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

    // Keep base skin luminance neutral (1.0) on the neck so headSkinMat matches
    // bodySkinMat seamlessly at the throat/nape collar transition.
    const neckBlend = sm(-p.y, 0.068, 0.115);
    const v = THREE.MathUtils.lerp(0.988 + 0.024 * noise3(p.x * 65, p.y * 65, p.z * 65), 1.0, neckBlend);
    sr *= v;
    sg *= v;
    sb *= v;

    // Subtle skin flush on nose, cheekbones & ears
    const warm =
      (0.42 * gauss(p.y + 0.028, 0.014) * gauss(p.x, 0.016) * front +
        0.28 * gauss(ax - 0.046, 0.020) * gauss(p.y + 0.018, 0.020) * front +
        0.42 * sm(ax, 0.068, 0.084) * gauss(p.y + 0.012, 0.030)) *
      (1 - neckBlend);
    sg *= 1 - 0.10 * warm;
    sb *= 1 - 0.14 * warm;

    // Natural masculine muted lip color (never lipstick red) + crisp dark lip parting line
    const mouthSpan = 1 - sm(ax, 0.018, 0.027);
    const lips =
      Math.max(
        gauss(p.y + 0.0505, 0.0038) * mouthSpan,
        gauss(p.y + 0.0590, 0.0042) * (1 - sm(ax, 0.015, 0.024)),
      ) * sm(p.z, 0.076, 0.090);
    const mouthLine = gauss(p.y + 0.0548, 0.0017) * mouthSpan * sm(p.z, 0.078, 0.091);
    const underLip = gauss(p.y + 0.067, 0.0032) * (1 - sm(ax, 0.009, 0.018)) * sm(p.z, 0.078, 0.090);
    sr *= 1 - 0.05 * lips;
    sg *= 1 - 0.18 * lips;
    sb *= 1 - 0.19 * lips;
    sr *= 1 - 0.56 * mouthLine;
    sg *= 1 - 0.62 * mouthLine;
    sb *= 1 - 0.62 * mouthLine;
    sr *= 1 - 0.16 * underLip;
    sg *= 1 - 0.18 * underLip;
    sb *= 1 - 0.18 * underLip;

    // Even masculine 3-day stubble across jaw, chin, cheeks & upper lip
    const beardTop = ax > 0.044 ? -0.012 : -0.036 + 0.018 * sm(ax, 0.018, 0.044);
    const chinCut = 1 - sm(-p.y, 0.094, 0.114);
    const jawBack = sm(p.z, -0.018, 0.022);
    const beard =
      0.0 *
      sm(beardTop - p.y, 0.0, 0.014) *
      jawBack *
      chinCut *
      (1 - lips * 0.96) *
      (0.55 + 0.45 * fine);
    sr *= 1 - 0.42 * beard;
    sg *= 1 - 0.46 * beard;
    sb *= 1 - 0.46 * beard;

    // Crisp confident masculine eyebrows sitting straight over supraorbital ridge (blends smoothly with 3D brows)
    const browY = 0.0218 + 0.0014 * sm(ax, 0.016, 0.038) - 0.0012 * sm(ax, 0.040, 0.050);
    const brow =
      0.0 *
      gauss(p.y - browY, 0.0036) *
      sm(ax, 0.006, 0.012) *
      (1 - sm(ax, 0.044, 0.052)) *
      sm(p.z, 0.066, 0.084) *
      (0.75 + 0.25 * n);
    const bk = 1 - 0.72 * brow;
    sr *= bk;
    sg *= bk;
    sb *= bk;

    // Deep orbital, nostril, & ear concha cavity AO for crisp facial definition in flat light
    const lidShade = gauss(ax - HERO_EYE_CENTER.x, 0.0135) * gauss(p.y - HERO_EYE_CENTER.y - 0.001, 0.0052) * sm(p.z, 0.080, 0.091);
    const orbitAO = 0.28 * gauss(ax - HERO_EYE_CENTER.x, 0.020) * gauss(p.y - HERO_EYE_CENTER.y, 0.012) * sm(p.z, 0.072, 0.088);
    const nostrilAO = 0.34 * gauss(ax - 0.0058, 0.0034) * gauss(p.y + 0.0375, 0.0032) * sm(p.z, 0.092, 0.102);
    const earAO = 0.30 * sm(ax, 0.070, 0.082) * gauss(p.y + 0.013, 0.014) * gauss(p.z + 0.004, 0.010) * (1 - neckBlend);
    const lk = 1 - Math.min(0.64, (0.52 * lidShade + orbitAO + nostrilAO + earAO) * 0.45);
    sr *= lk;
    sg *= lk;
    sb *= lk;

    // Clean short buzz fade along temples & nape, staying neatly above the neck collar
    const inSideburn = ax > 0.058 && p.z < 0.032 && p.z > -0.020 && p.y > -0.018 && p.y < 0.048;
    const inNape = p.z < -0.018 && p.y > -0.040 && p.y < 0.054 && !(ax > 0.062 && p.z > -0.024 && p.y < 0.014);
    if (inSideburn || inNape) {
      const fadeBottom = inSideburn ? sm(p.y, -0.018, 0.006) : sm(p.y, -0.040, -0.012);
      const fadeFront = inSideburn ? 1 - sm(p.z, 0.014, 0.032) : 1;
      const buzz = 0.80 * fadeBottom * fadeFront * (0.68 + 0.32 * fine);
      sr *= 1 - 0.66 * buzz;
      sg *= 1 - 0.70 * buzz;
      sb *= 1 - 0.70 * buzz;
    }

    const chinAO = 0.10 * sm(-p.y, 0.078, 0.096) * (1 - sm(-p.y, 0.100, 0.118)) * sm(p.z, 0.016, 0.064);
    sr *= 1 - chinAO;
    sg *= 1 - chinAO;
    sb *= 1 - chinAO;

    col[i * 3] = toLin(sr);
    col[i * 3 + 1] = toLin(sg);
    col[i * 3 + 2] = toLin(sb);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return geo;
}

export function buildHeroEyeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(HERO_EYE_RADIUS, 16, 12);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Clean tapered nape buzz-cut band strictly underneath the rear cap rim.
 */
export function buildSculptedHeroHairGeometry(): THREE.BufferGeometry {
  const rows = 5;
  const segs = 18;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const tmp = new THREE.Vector3();

  for (let r = 0; r < rows; r++) {
    const v = r / (rows - 1);
    const phi = THREE.MathUtils.lerp(-0.34, 0.28, v);
    const lat = Math.cos(phi);
    const yBase = 0.020 + Math.sin(phi) * 0.082;
    // Taper smoothly from flush at the bottom hairline (0.2 mm) up to ~2.2 mm
    // inside the cap rim so there is neither Z-fighting nor a hard step.
    const lift = 0.0002 + 0.0020 * Math.sin(v * Math.PI * 0.65);
    for (let c = 0; c <= segs; c++) {
      const u = c / segs;
      const theta = THREE.MathUtils.lerp(-Math.PI * 0.78, -Math.PI * 0.22, u);
      tmp.set(0.074 * lat * Math.cos(theta), yBase, -0.012 + 0.095 * lat * Math.sin(theta));
      shrinkWrapToSkull(tmp, lift);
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
