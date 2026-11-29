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

function surfaceNets(
  field: (p: THREE.Vector3) => number,
  box: THREE.Box3,
  step: number,
): THREE.BufferGeometry {
  const nx = Math.ceil((box.max.x - box.min.x) / step) + 1;
  const ny = Math.ceil((box.max.y - box.min.y) / step) + 1;
  const nz = Math.ceil((box.max.z - box.min.z) / step) + 1;
  const vals = new Float32Array(nx * ny * nz);
  const p = new THREE.Vector3();
  const idx = (i: number, j: number, k: number) => i + nx * (j + ny * k);

  const B = 4;
  const reach = Math.sqrt(3) * (B / 2) * step * 1.28 + step;
  for (let bk = 0; bk < nz; bk += B) {
    for (let bj = 0; bj < ny; bj += B) {
      for (let bi = 0; bi < nx; bi += B) {
        p.set(
          box.min.x + (bi + B / 2) * step,
          box.min.y + (bj + B / 2) * step,
          box.min.z + (bk + B / 2) * step,
        );
        const dc = field(p);
        const far = Math.abs(dc) > reach;
        const kEnd = Math.min(bk + B, nz);
        const jEnd = Math.min(bj + B, ny);
        const iEnd = Math.min(bi + B, nx);
        for (let k = bk; k < kEnd; k++) {
          p.z = box.min.z + k * step;
          for (let j = bj; j < jEnd; j++) {
            p.y = box.min.y + j * step;
            for (let i = bi; i < iEnd; i++) {
              if (far) {
                vals[idx(i, j, k)] = dc;
              } else {
                p.x = box.min.x + i * step;
                vals[idx(i, j, k)] = field(p);
              }
            }
          }
        }
      }
    }
  }

  const cellVert = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cidx = (i: number, j: number, k: number) => i + (nx - 1) * (j + (ny - 1) * k);
  const positions: number[] = [];
  const uvs: number[] = [];
  const corners = [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
    [1, 1, 0],
    [0, 0, 1],
    [1, 0, 1],
    [0, 1, 1],
    [1, 1, 1],
  ];
  const edges = [
    [0, 1], [2, 3], [4, 5], [6, 7],
    [0, 2], [1, 3], [4, 6], [5, 7],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const cv = new Float32Array(8);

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
          sx += a0 + (a1 - a0) * t;
          sy += b0 + (b1 - b0) * t;
          sz += d0 + (d1 - d0) * t;
          n++;
        }
        const vx = box.min.x + (i + sx / n) * step;
        const vy = box.min.y + (j + sy / n) * step;
        const vz = box.min.z + (k + sz / n) * step;
        cellVert[cidx(i, j, k)] = positions.length / 3;
        positions.push(vx, vy, vz);
        const u = Math.atan2(vx, vz) / (Math.PI * 2) + 0.5;
        const v = (vy - box.min.y) / (box.max.y - box.min.y || 1);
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
  const e = step * 0.5;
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
export const HERO_EYE_CENTER = V3(0.0295, 0.0055, 0.0752);
export const HERO_EYE_RADIUS = 0.0114;

const HEAD_OUTER = (p: THREE.Vector3) =>
  Math.min(
    sdEllipsoid(p, V3(0, 0.002, 0.006), V3(0.094, 0.122, 0.122)),
    sdCapsule(p, V3(0, -0.058, -0.022), V3(0, -0.155, -0.016), 0.066),
  );

const HEAD_PARTS: SdfOp[] = (() => {
  const add = (d: (p: THREE.Vector3) => number, k: number, mirror = false): SdfOp => ({ op: "add", d, k, mirror });
  const cut = (d: (p: THREE.Vector3) => number, k: number, mirror = false): SdfOp => ({ op: "cut", d, k, mirror });
  return [
    // Cranium & forehead
    add((p) => sdEllipsoid(p, V3(0, 0.026, -0.014), V3(0.076, 0.086, 0.097)), 0),
    add((p) => sdEllipsoid(p, V3(0, 0.024, 0.028), V3(0.070, 0.055, 0.062)), 0.020),
    // Smooth midface & subtle cheekbone contour (eliminates harsh specular ridge on 3/4 view)
    add((p) => sdEllipsoid(p, V3(0, -0.024, 0.036), V3(0.064, 0.048, 0.062)), 0.026),
    add((p) => sdEllipsoid(p, V3(0.036, -0.040, 0.052), V3(0.022, 0.026, 0.030)), 0.026, true),
    add((p) => sdEllipsoid(p, V3(0.046, -0.013, 0.044), V3(0.014, 0.014, 0.026)), 0.030, true),
    // Smooth continuous jaw taper to square chin + projecting mouth muzzle so lips never recess
    add((p) => sdTaper(p, V3(0.048, -0.044, 0.012), V3(0.024, -0.088, 0.066), 0.019, 0.017), 0.020, true),
    add((p) => sdEllipsoid(p, V3(0, -0.058, 0.056), V3(0.040, 0.030, 0.042)), 0.022),
    add((p) => sdEllipsoid(p, V3(0, -0.054, 0.073), V3(0.030, 0.020, 0.027)), 0.016),
    add((p) => sdEllipsoid(p, V3(0, -0.088, 0.065), V3(0.024, 0.020, 0.024)), 0.014),
    // Deep orbital sockets cut cleanly BEFORE supraorbital brow ridge
    cut((p) => sdSphere(p, V3(HERO_EYE_CENTER.x, 0.001, 0.0920), 0.0156), 0.009, true),
    // Prominent masculine brow ridge placed cleanly ABOVE socket (y = 0.024)
    add((p) => sdCapsule(p, V3(0, 0.025, 0.089), V3(0.045, 0.022, 0.077), 0.0095), 0.011, true),
    cut((p) => sdEllipsoid(p, V3(0.072, 0.022, 0.038), V3(0.010, 0.020, 0.022)), 0.010, true),
    // Relaxed eyelid frame: tight vertical slit height so upper & lower lids frame iris without wide-eyed stare
    add((p) => sdSphere(p, HERO_EYE_CENTER, 0.0124), 0.004, true),
    cut((p) => sdEllipsoid(p, V3(HERO_EYE_CENTER.x, HERO_EYE_CENTER.y, 0.0895), V3(0.0130, 0.0042, 0.0130)), 0.0020, true),
    add((p) => sdCapsule(p, V3(HERO_EYE_CENTER.x - 0.009, HERO_EYE_CENTER.y + 0.0052, 0.0885), V3(HERO_EYE_CENTER.x + 0.009, HERO_EYE_CENTER.y + 0.0046, 0.0865), 0.0028), 0.0025, true),
    // Balanced masculine nose (bridge, tip, alae, subtle nostril indent)
    add((p) => sdTaper(p, V3(0, 0.014, 0.090), V3(0, -0.028, 0.104), 0.0086, 0.0080), 0.009),
    add((p) => sdSphere(p, V3(0, -0.032, 0.104), 0.0092), 0.007),
    add((p) => sdSphere(p, V3(0.0105, -0.037, 0.097), 0.0068), 0.006, true),
    cut((p) => sdEllipsoid(p, V3(0.0062, -0.042, 0.099), V3(0.0034, 0.0024, 0.0040)), 0.0026, true),
    // Projecting natural male lips cleanly in front of maxilla muzzle
    add((p) => sdCapsule(p, V3(0, -0.055, 0.0980), V3(0.0190, -0.058, 0.0885), 0.0066), 0.0042, true),
    add((p) => sdCapsule(p, V3(0, -0.065, 0.0960), V3(0.0165, -0.063, 0.0875), 0.0070), 0.0042, true),
    // Sculpted ears with concha bowl cleanly readable at 3/4 and front angles
    add((p) => sdEllipsoid(p, V3(0.075, -0.014, -0.011), V3(0.0125, 0.028, 0.0185)), 0.0055, true),
    cut((p) => sdEllipsoid(p, V3(0.082, -0.016, -0.005), V3(0.0062, 0.015, 0.0098)), 0.0028, true),
    // Smooth neck matching top of chest cylinder (center z=-0.001, r=0.058) so head-neck seam vanishes
    add((p) => sdTaper(p, V3(0, -0.064, -0.010), V3(0, -0.155, -0.001), 0.058, 0.057), 0.018),
    add((p) => sdSphere(p, V3(0, -0.118, 0.032), 0.0075), 0.010),
  ];
})();

export const evalHeroHeadSdf = evalSculpt(HEAD_PARTS, HEAD_OUTER);

/** Pushes any vertex on cap/hair radially outward so it can never penetrate the sculpted skull. */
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
 * Anatomically sculpted male head (Jason / GTA VI reference likeness) within mobile tri budget.
 */
export function buildSculptedHeroHeadGeometry(): THREE.BufferGeometry {
  // Step 0.0074 keeps head ~7.4k tris so total hero sits well inside 25k triangle budget
  const geo = surfaceNets(
    evalHeroHeadSdf,
    new THREE.Box3(V3(-0.096, -0.148, -0.122), V3(0.096, 0.124, 0.124)),
    0.0074,
  );

  // Convert sRGB shade multiplier to Three.js linear vertex colors so features pop cleanly after gamma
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

    // Warm vascular tones on nose, cheekbones & ears
    const warm =
      0.52 * gauss(p.y + 0.032, 0.015) * gauss(p.x, 0.017) * front +
      0.34 * gauss(ax - 0.048, 0.022) * gauss(p.y + 0.020, 0.022) * front +
      0.46 * sm(ax, 0.069, 0.084) * gauss(p.y + 0.014, 0.032);
    sg *= 1 - 0.10 * warm;
    sb *= 1 - 0.14 * warm;

    // Crisp natural masculine lips + solid mouth parting crease & mentolabial shadow
    const mouthSpan = 1 - sm(ax, 0.014, 0.025);
    const lips =
      Math.max(
        gauss(p.y + 0.0545, 0.0056) * mouthSpan,
        gauss(p.y + 0.0645, 0.0062) * (1 - sm(ax, 0.012, 0.023)),
      ) * sm(p.z, 0.076, 0.090);
    const mouthLine = gauss(p.y + 0.0595, 0.0034) * mouthSpan * sm(p.z, 0.078, 0.091);
    const underLip = gauss(p.y + 0.0735, 0.0038) * (1 - sm(ax, 0.010, 0.020)) * sm(p.z, 0.076, 0.090);
    sr *= 1 - 0.14 * lips;
    sg *= 1 - 0.34 * lips;
    sb *= 1 - 0.34 * lips;
    sr *= 1 - 0.60 * mouthLine;
    sg *= 1 - 0.66 * mouthLine;
    sb *= 1 - 0.66 * mouthLine;
    sr *= 1 - 0.18 * underLip;
    sg *= 1 - 0.20 * underLip;
    sb *= 1 - 0.20 * underLip;

    // Subtle balanced 3-day lower-face stubble matching Jason reference (never blocky/muddy)
    const beardTop = ax > 0.044 ? -0.012 : -0.042 + 0.022 * sm(ax, 0.018, 0.044);
    const chinCut = 1 - sm(-p.y, 0.098, 0.118);
    const jawBack = sm(p.z, -0.022, 0.018);
    const beard =
      0.58 *
      sm(beardTop - p.y, 0.0, 0.015) *
      jawBack *
      chinCut *
      (1 - lips * 0.94) *
      (0.55 + 0.45 * fine);
    sr *= 1 - 0.38 * beard;
    sg *= 1 - 0.41 * beard;
    sb *= 1 - 0.41 * beard;

    // Dark defined masculine eyebrows sitting clearly on supraorbital ridge
    const browY = 0.0265 - 0.0025 * sm(ax, 0.028, 0.048);
    const brow =
      gauss(p.y - browY, 0.0046) *
      sm(ax, 0.006, 0.012) *
      (1 - sm(ax, 0.045, 0.054)) *
      sm(p.z, 0.062, 0.080) *
      (0.78 + 0.22 * n);
    const bk = 1 - 0.90 * brow;
    sr *= bk;
    sg *= bk;
    sb *= bk;

    // Deep eye-socket shadow + dark upper lash line
    const lidShade = gauss(ax - HERO_EYE_CENTER.x, 0.0140) * gauss(p.y - HERO_EYE_CENTER.y - 0.001, 0.0065) * sm(p.z, 0.078, 0.090);
    const orbitAO = 0.28 * gauss(ax - HERO_EYE_CENTER.x, 0.021) * gauss(p.y - 0.002, 0.014) * sm(p.z, 0.070, 0.086);
    const lk = 1 - Math.min(0.58, 0.48 * lidShade + orbitAO);
    sr *= lk;
    sg *= lk;
    sb *= lk;

    // Clean close-cropped buzz fade painted uniformly along temples & nape
    const inSideburn = ax > 0.058 && p.z < 0.032 && p.z > -0.024 && p.y > -0.020 && p.y < 0.046;
    const inNape = p.z < -0.016 && p.y > -0.062 && p.y < 0.054 && !(ax > 0.062 && p.z > -0.026 && p.y < 0.014);
    if (inSideburn || inNape) {
      const fadeBottom = inSideburn ? sm(p.y, -0.020, 0.004) : sm(p.y, -0.062, -0.032);
      const fadeFront = inSideburn ? 1 - sm(p.z, 0.014, 0.032) : 1;
      const buzz = 0.82 * fadeBottom * fadeFront * (0.68 + 0.32 * fine);
      sr *= 1 - 0.68 * buzz;
      sg *= 1 - 0.72 * buzz;
      sb *= 1 - 0.72 * buzz;
    }

    // Submental shadow under chin & jawline
    const chinAO = 0.22 * sm(-p.y, 0.090, 0.118) * sm(p.z, 0.006, 0.062);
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

/**
 * Multi-layered convergent eyeball sphere mesh (pole -> +Z).
 */
export function buildHeroEyeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(HERO_EYE_RADIUS, 20, 14);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Lightweight skull-wrapped nape hair cap strictly under the rear rim of the cap
 * (temples & sideburns are rendered seamlessly via vertex-color buzz fade without hard step edges).
 */
export function buildSculptedHeroHairGeometry(): THREE.BufferGeometry {
  const rows = 6;
  const segs = 20;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const tmp = new THREE.Vector3();

  for (let r = 0; r < rows; r++) {
    const v = r / (rows - 1);
    const phi = THREE.MathUtils.lerp(-0.36, 0.30, v);
    const lat = Math.cos(phi);
    const yBase = 0.020 + Math.sin(phi) * 0.082;
    for (let c = 0; c <= segs; c++) {
      const u = c / segs;
      const theta = THREE.MathUtils.lerp(-Math.PI * 0.80, -Math.PI * 0.20, u);
      tmp.set(0.074 * lat * Math.cos(theta), yBase, -0.014 + 0.095 * lat * Math.sin(theta));
      shrinkWrapToSkull(tmp, 0.0007);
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
