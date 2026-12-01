import * as THREE from "three";
import {
  applyHumanoidSkinWeights,
  type HumanoidMetrics,
} from "./humanoidSkeleton.ts";
import {
  applyVertexTone,
  buildWatertightLoft,
  evaluateTorsoSkinContour,
  loftCurveStrap,
  mergeSkinnedParts,
  type LoftRingDef,
} from "./skinnedHeadAndBody.ts";

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function gaussian(x: number, center: number, width: number): number {
  const t = (x - center) / (width || 1);
  return Math.exp(-t * t);
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0 || 1)));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

const FRONT = Math.PI * 0.5;

function buildSheet(
  cols: number,
  rows: number,
  evalPt: (u: number, v: number, out: THREE.Vector3) => void,
): THREE.BufferGeometry {
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const p = new THREE.Vector3();
  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      evalPt(u, v, p);
      pos.push(p.x, p.y, p.z);
      uvs.push(u, v);
    }
  }
  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c;
      const b = (r + 1) * stride + c;
      const d = (r + 1) * stride + c + 1;
      const e = r * stride + c + 1;
      idx.push(a, e, b, b, e, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Multi-material low-top sneakers with sculpted rubber midsole/outsole, nubuck upper, padded heel collar & laces.
 */
export function createSkinnedSneakers(
  m: HumanoidMetrics,
  feminine = false,
): {
  upper: THREE.BufferGeometry;
  sole: THREE.BufferGeometry;
  laces: THREE.BufferGeometry;
} {
  const hipSpan = m.hipHalfSpan * (feminine ? 1.04 : 1.0);
  const footLen = feminine ? 0.236 : 0.258;
  const footW = feminine ? 0.044 : 0.049;

  const upperParts: THREE.BufferGeometry[] = [];
  const soleParts: THREE.BufferGeometry[] = [];
  const laceParts: THREE.BufferGeometry[] = [];

  for (const side of [-1, 1] as const) {
    const cx = side * hipSpan;
    const dom = side === 1 ? "legL" : "legR";

    // Crisp rubber midsole + tread outsole (y = 0.001..0.025)
    const soleRings: LoftRingDef[] = [
      { y: 0.001, cx, cz: footLen * 0.20, rx: footW * 0.98, rz: footLen * 0.50 },
      { y: 0.012, cx, cz: footLen * 0.20, rx: footW * 1.03, rz: footLen * 0.51 },
      { y: 0.025, cx, cz: footLen * 0.19, rx: footW * 1.00, rz: footLen * 0.49 },
    ];
    const sole = buildWatertightLoft(soleRings, 18, true, true);
    applyHumanoidSkinWeights(sole, m, dom, feminine);
    soleParts.push(sole);

    // Sculpted sneaker upper, rounded toebox, padded ankle collar & tongue
    const upperRings: LoftRingDef[] = [
      { y: 0.022, cx, cz: footLen * 0.19, rx: footW * 0.96, rz: footLen * 0.48 },
      {
        y: 0.048,
        cx,
        cz: footLen * 0.16,
        rx: footW * 0.94,
        rz: footLen * 0.45,
        deform: (th, out) => {
          if (Math.sin(th) > 0.15) out.x = cx + (out.x - cx) * 0.86;
        },
      },
      { y: m.ankleY - 0.012, cx, cz: footLen * 0.04, rx: footW * 0.82, rz: footLen * 0.28 },
      {
        y: m.ankleY + 0.016,
        cx,
        cz: -0.004,
        rx: footW * 0.76,
        rz: footW * 0.92,
        deform: (th, out) => {
          const tongue = gaussian(angleDiff(th, FRONT), 0, 0.44) * 0.016;
          const heelTab = gaussian(angleDiff(th, -FRONT), 0, 0.40) * 0.010;
          out.y += tongue + heelTab;
        },
      },
    ];
    const up = buildWatertightLoft(upperRings, 18, true, true);
    applyVertexTone(up, (p) => (p.y < 0.032 ? 0.88 : 0.97));
    applyHumanoidSkinWeights(up, m, dom, feminine);
    upperParts.push(up);

    // 4 flat woven shoelace bars across the instep
    for (let k = 0; k < 4; k++) {
      const t = k / 3;
      const lace = new THREE.BoxGeometry(footW * 0.92, 0.004, 0.010);
      lace.rotateX(0.45);
      lace.translate(cx, lerp(0.052, m.ankleY - 0.002, t), lerp(footLen * 0.28, footLen * 0.11, t));
      applyHumanoidSkinWeights(lace, m, dom, feminine);
      laceParts.push(lace);
    }
  }

  const upper = mergeSkinnedParts(upperParts);
  const sole = mergeSkinnedParts(soleParts);
  const laces = mergeSkinnedParts(laceParts);
  for (const g of [...upperParts, ...soleParts, ...laceParts]) g.dispose();
  applyVertexTone(sole, (p) => (p.y < 0.008 ? 0.86 : 0.98));
  applyVertexTone(laces, () => 0.96);
  return { upper, sole, laces };
}

function buildWaistBeltAndBuckle(
  m: HumanoidMetrics,
  feminine: boolean,
  beltY: number,
  rx: number,
  rz: number,
): { belt: THREE.BufferGeometry; buckle: THREE.BufferGeometry } {
  const pts: THREE.Vector3[] = [];
  const segs = 28;
  for (let i = 0; i <= segs; i++) {
    const th = (i / segs) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(th) * rx, beltY, Math.sin(th) * rz));
  }
  const belt = loftCurveStrap(pts, 0.014, 0.0045, 28, 7, 1.0);
  applyVertexTone(belt, () => 0.90);
  applyHumanoidSkinWeights(belt, m, "torso", feminine);

  const buckle = new THREE.BoxGeometry(0.038, 0.032, 0.011);
  buckle.translate(0, beltY, rz + 0.003);
  applyVertexTone(buckle, () => 0.98);
  applyHumanoidSkinWeights(buckle, m, "torso", feminine);
  return { belt, buckle };
}

/**
 * Hero's athletic ribbed cotton tank top, cargo shorts, contoured belt + buckle,
 * ribbed crew socks, clavicle curb chain, fitted left watch, and right woven wrist cord.
 * Every tank vertex is strictly offset outward from evaluateTorsoSkinContour() so skin clipping is impossible.
 */
export function createSkinnedHeroClothing(m: HumanoidMetrics): {
  tank: THREE.BufferGeometry;
  shorts: THREE.BufferGeometry;
  belt: THREE.BufferGeometry;
  buckle: THREE.BufferGeometry;
  socks: THREE.BufferGeometry;
  watch: THREE.BufferGeometry;
  wristCord: THREE.BufferGeometry;
  necklace: THREE.BufferGeometry;
} {
  const tankTopBodyY = m.chestY + 0.056; // 1.394 m -> straps & scoops stay cleanly above 1.38 m chest band
  const tankYs = [
    m.waistY - 0.095,
    m.waistY - 0.035,
    m.waistY + 0.035,
    m.chestY - 0.075,
    m.chestY - 0.015,
    m.chestY + 0.025,
    tankTopBodyY,
  ];

  const tankRings: LoftRingDef[] = tankYs.map((y, idx) => {
    const isTop = idx === tankYs.length - 1;
    const isHem = idx === 0;
    return {
      y,
      rx: 0.16,
      rz: 0.11,
      deform: (theta, out) => {
        const dF = Math.abs(angleDiff(theta, FRONT));
        const dB = Math.abs(angleDiff(theta, -FRONT));
        const rib = Math.sin(theta * 38) * 0.0008;
        const waistFold = gaussian(y, m.waistY - 0.02, 0.055) * Math.sin(theta * 7 + 0.8) * 0.0024;
        const clearance = 0.0145 + (isHem ? 0.0035 : 0) + rib + Math.max(0, waistFold);

        const frontScoop = isTop ? -gaussian(dF, 0, 0.32) * 0.024 : 0;
        const backScoop = isTop ? -gaussian(dB, 0, 0.30) * 0.020 : 0;
        const armholeDip =
          isTop ? -gaussian(Math.min(Math.abs(theta), Math.abs(Math.abs(theta) - Math.PI)), 0, 0.40) * 0.018 : 0;

        const wy = y + frontScoop + backScoop + armholeDip;
        // Take max skin radius across [wy - 0.022, wy] so upper chest slope never touches inner tank surface
        const s0 = evaluateTorsoSkinContour(m, false, wy, theta, "tank");
        const sLow = evaluateTorsoSkinContour(m, false, Math.max(m.waistY, wy - 0.024), theta, "tank");
        const r0 = Math.max(0.05, Math.hypot(s0.x, s0.z));
        const rLow = Math.max(0.05, Math.hypot(sLow.x, sLow.z));
        const rRef = Math.max(r0, rLow);
        out.set(
          (s0.x / r0) * (rRef + clearance),
          wy,
          (s0.z / r0) * (rRef + clearance),
        );
      },
    };
  });

  const tankBody = buildWatertightLoft(tankRings, 40, false, false);
  const tankParts: THREE.BufferGeometry[] = [tankBody];

  // Surface-hugging flat ribbed shoulder straps following exact clavicle -> trapezius -> scapula profile!
  for (const side of [-1, 1] as const) {
    const uCols = 5;
    const vRows = 18;
    // Sample shoulder top skin profile at x = side * 0.098 across y in [tankTopBodyY .. neckBaseY]
    const findSkinZAt = (wx: number, wy: number, frontSide: boolean): number => {
      let bestZ = frontSide ? 0.08 : -0.08;
      let bestDx = 99;
      for (let k = 0; k <= 24; k++) {
        const th = frontSide ? lerp(0.08, Math.PI - 0.08, k / 24) : lerp(-Math.PI + 0.08, -0.08, k / 24);
        const c = evaluateTorsoSkinContour(m, false, wy, th, "tank");
        const dx = Math.abs(c.x - wx);
        if (dx < bestDx) {
          bestDx = dx;
          bestZ = c.z;
        }
      }
      return bestZ;
    };

    const outerStrap = buildSheet(uCols, vRows, (u, v, out) => {
      const arch = Math.sin(v * Math.PI);
      const strapHalfW = lerp(0.021, 0.016, arch);
      const wx = side * (0.098 + (u - 0.5) * 2 * strapHalfW);

      // Parameterize polar over-shoulder angle psi in [0..PI]: 0 = front chest rim, PI/2 = shoulder crest, PI = rear rim
      const psi = v * Math.PI;
      const crestY = m.shoulderY + 0.026;
      const baseFrontY = tankTopBodyY - 0.008;
      const baseBackY = tankTopBodyY - 0.022;
      const baseY = lerp(baseFrontY, baseBackY, v);
      // Smoothly follow anatomical clavicle/trapezius slope: bell curve rises over shoulder crest without bowing out in -Z!
      const frontRimZ = findSkinZAt(wx, baseFrontY, true) + 0.012;
      const backRimZ = findSkinZAt(wx, baseBackY, false) - 0.012;
      const midZ = (frontRimZ + backRimZ) * 0.5 - arch * 0.010;
      const halfSpanZ = (frontRimZ - backRimZ) * 0.5;
      let wz = midZ + Math.cos(psi) * halfSpanZ;
      let wy = baseY + Math.pow(Math.sin(psi), 1.65) * (crestY - baseY + 0.009);

      // Enforce strict >= 10.5 mm radial/vertical clearance over underlying clavicle/shoulder skin!
      const skinSampleY = Math.min(wy, m.shoulderY + 0.036);
      const thHere = Math.atan2(wz, wx);
      const skinHere = evaluateTorsoSkinContour(m, false, skinSampleY, thHere, "tank");
      const rSkin = Math.hypot(skinHere.x, skinHere.z);
      const rCur = Math.hypot(wx, wz);
      if (wy < m.shoulderY + 0.028 && rCur < rSkin + 0.0115) {
        const targetR = rSkin + 0.0115;
        const zAbs = Math.sqrt(Math.max(0.0001, targetR * targetR - wx * wx));
        wz = (wz >= 0 ? 1 : -1) * zAbs;
      }
      out.set(wx, wy, wz);
    });
    const innerStrap = outerStrap.clone();
    const iIdx = innerStrap.index!;
    for (let i = 0; i < iIdx.count; i += 3) {
      const b = iIdx.getX(i + 1);
      iIdx.setX(i + 1, iIdx.getX(i + 2));
      iIdx.setX(i + 2, b);
    }
    const iPos = innerStrap.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < iPos.count; i++) {
      iPos.setY(i, iPos.getY(i) - 0.0022);
      iPos.setZ(i, iPos.getZ(i) * 0.982);
    }
    innerStrap.computeVertexNormals();
    tankParts.push(outerStrap, innerStrap);
  }

  const tank = mergeSkinnedParts(tankParts);
  for (const g of tankParts) g.dispose();
  applyVertexTone(tank, (p) => {
    const rib = Math.sin(Math.atan2(p.z, p.x) * 42) * 0.022;
    const lowerCrease = (1 - smoothstep(m.waistY - 0.09, m.waistY + 0.04, p.y)) * 0.055;
    const underPec = gaussian(p.y, m.chestY - 0.025, 0.030) * (p.z > 0.05 ? 0.04 : 0);
    return 0.98 + rib - lowerCrease - underPec;
  });
  applyHumanoidSkinWeights(tank, m, "torso", false);

  // Unified olive-drab cargo shorts: smooth contoured hip/fly saddle (zero boxy front step!) + pleated bellows pockets
  const shortsParts: THREE.BufferGeometry[] = [];
  const shortsPelvis = buildWatertightLoft(
    [
      {
        y: m.hipY - 0.122,
        rx: 0.168,
        rz: 0.100,
        deform: (th, out) => {
          const centerPinch = Math.pow(Math.abs(Math.sin(th)), 2.2) * 0.005;
          out.z -= Math.sign(Math.sin(th)) * centerPinch;
        },
      },
      { y: m.hipY - 0.045, rx: 0.168, rz: 0.105 },
      { y: m.hipY + 0.025, rx: 0.162, rz: 0.106 },
      { y: m.waistY - 0.072, rx: 0.150, rz: 0.104 },
    ],
    28,
    true,
    true,
  );
  applyHumanoidSkinWeights(shortsPelvis, m, "torso", false);
  shortsParts.push(shortsPelvis);

  const hemY = m.kneeY + 0.028;
  for (const side of [-1, 1] as const) {
    const dom = side > 0 ? "legL" : "legR";
    const cx = side * m.hipHalfSpan;
    const legGeo = buildWatertightLoft(
      [
        { y: hemY, cx, rx: 0.085, rz: 0.088 },
        { y: hemY + 0.018, cx, rx: 0.087, rz: 0.090 },
        {
          y: lerp(hemY, m.hipY - 0.08, 0.45),
          cx,
          rx: 0.088,
          rz: 0.092,
          deform: (th, out) => {
            out.z += Math.sin(th * 3) * 0.0025;
          },
        },
        { y: m.hipY - 0.095, cx: cx * 0.94, rx: 0.095, rz: 0.100 },
        { y: m.hipY - 0.025, cx: cx * 0.88, rx: 0.093, rz: 0.100 },
      ],
      20,
      true,
      true,
    );
    applyHumanoidSkinWeights(legGeo, m, dom, false);
    shortsParts.push(legGeo);

    const pocket = new THREE.BoxGeometry(0.022, 0.128, 0.096, 2, 3, 2);
    pocket.translate(side * (m.hipHalfSpan + 0.082), lerp(hemY, m.hipY, 0.40), 0.004);
    applyHumanoidSkinWeights(pocket, m, dom, false);
    shortsParts.push(pocket);

    const flap = new THREE.BoxGeometry(0.025, 0.032, 0.102);
    flap.translate(side * (m.hipHalfSpan + 0.084), lerp(hemY, m.hipY, 0.40) + 0.062, 0.004);
    applyHumanoidSkinWeights(flap, m, dom, false);
    shortsParts.push(flap);
  }

  const shorts = mergeSkinnedParts(shortsParts);
  for (const g of shortsParts) g.dispose();
  applyVertexTone(shorts, (p) => {
    const inseam = gaussian(p.x, 0, 0.042) * (p.y < m.hipY - 0.02 ? 0.15 : 0.04);
    const cuff = gaussian(p.y, hemY + 0.01, 0.015) * 0.05;
    return 0.97 - inseam - cuff;
  });

  const { belt, buckle } = buildWaistBeltAndBuckle(m, false, m.waistY - 0.080, 0.153, 0.109);

  // Ribbed athletic crew socks
  const sockParts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const cx = side * m.hipHalfSpan;
    const sock = buildWatertightLoft(
      [
        { y: m.ankleY - 0.010, cx, rx: 0.036, rz: 0.038 },
        { y: m.ankleY + 0.035, cx, cz: -0.001, rx: 0.039, rz: 0.041 },
        { y: m.ankleY + 0.085, cx, cz: -0.002, rx: 0.042, rz: 0.045 },
        { y: m.ankleY + 0.112, cx, cz: -0.003, rx: 0.043, rz: 0.046 },
      ],
      16,
      true,
      true,
    );
    applyHumanoidSkinWeights(sock, m, side === 1 ? "legL" : "legR", false);
    sockParts.push(sock);
  }
  const socks = mergeSkinnedParts(sockParts);
  for (const g of sockParts) g.dispose();
  applyVertexTone(socks, (p) => 0.95 + Math.sin(Math.atan2(p.z, p.x) * 24) * 0.025);

  // Contoured clavicle-draped curb chain necklace (world space, skinned to torso)
  const chainPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) {
    const th = (i / 24) * Math.PI * 2;
    const frontDrop = Math.pow(Math.max(0, Math.sin(th)), 1.6);
    const wy = m.neckBaseY - 0.014 - frontDrop * 0.056;
    const skin = evaluateTorsoSkinContour(m, false, wy, th, "tank");
    const r = Math.max(0.04, Math.hypot(skin.x, skin.z));
    chainPts.push(new THREE.Vector3(skin.x + (skin.x / r) * 0.0055, wy, skin.z + (skin.z / r) * 0.006));
  }
  const necklace = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(chainPts, true), 28, 0.0023, 6, true);
  applyVertexTone(necklace, () => 0.98);
  applyHumanoidSkinWeights(necklace, m, "torso", false);

  // Fitted left wristwatch (world space at left wrist, skinned to armL)
  const wristY = m.shoulderY - m.upperArmLength - m.forearmLength + 0.016;
  const wPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 18; i++) {
    const th = (i / 18) * Math.PI * 2;
    wPts.push(new THREE.Vector3(m.shoulderHalfSpan + Math.cos(th) * 0.0215, wristY, Math.sin(th) * 0.0305));
  }
  const wBand = loftCurveStrap(wPts, 0.0085, 0.0024, 18, 6, 1.0);
  const wBezel = new THREE.CylinderGeometry(0.0155, 0.0165, 0.0065, 16);
  wBezel.rotateZ(Math.PI * 0.5);
  wBezel.translate(m.shoulderHalfSpan + 0.0225, wristY, 0.001);
  const watch = mergeSkinnedParts([wBand, wBezel]);
  wBand.dispose();
  wBezel.dispose();
  applyVertexTone(watch, () => 0.94);
  applyHumanoidSkinWeights(watch, m, "armL", false);

  // Fitted right woven paracord wristband (world space at right wrist, skinned to armR)
  const cPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const th = (i / 16) * Math.PI * 2;
    cPts.push(new THREE.Vector3(-m.shoulderHalfSpan + Math.cos(th) * 0.0210, wristY - 0.002, Math.sin(th) * 0.0295));
  }
  const wristCord = loftCurveStrap(cPts, 0.0055, 0.0022, 16, 6, 1.0);
  applyVertexTone(wristCord, () => 0.84);
  applyHumanoidSkinWeights(wristCord, m, "armR", false);

  return { tank, shorts, belt, buckle, socks, watch, wristCord, necklace };
}

export type GarmentArchetype = "bomber" | "blazer" | "hoodie" | "chic";

function buildGarmentSleeve(
  m: HumanoidMetrics,
  side: -1 | 1,
  feminine: boolean,
  cuffRibbed: boolean,
  shortSleeve = false,
): THREE.BufferGeometry {
  const shoulderSpan = m.shoulderHalfSpan * (feminine ? 0.87 : 1.0);
  const elbowY = m.shoulderY - m.upperArmLength;
  const wristY = elbowY - m.forearmLength;
  const s = feminine ? 0.88 : 1.0;
  const dom = side === 1 ? "armL" : "armR";

  if (shortSleeve) {
    const slv = buildWatertightLoft(
      [
        { y: m.shoulderY - 0.098, cx: side * (shoulderSpan + 0.002), rx: 0.063 * s, rz: 0.065 * s },
        { y: m.shoulderY - 0.078, cx: side * (shoulderSpan + 0.002), rx: 0.064 * s, rz: 0.066 * s },
        { y: m.shoulderY - 0.030, cx: side * (shoulderSpan - 0.008), rx: 0.065 * s, rz: 0.067 * s },
        { y: m.shoulderY + 0.014, cx: side * (shoulderSpan - 0.038), cz: -0.004, rx: 0.058 * s, rz: 0.060 * s },
      ],
      16,
      true,
      true,
    );
    applyHumanoidSkinWeights(slv, m, dom, feminine);
    return slv;
  }

  const slv = buildWatertightLoft(
    [
      { y: wristY + 0.008, cx: side * shoulderSpan, rx: (cuffRibbed ? 0.034 : 0.038) * s, rz: (cuffRibbed ? 0.036 : 0.040) * s },
      { y: wristY + 0.032, cx: side * shoulderSpan, rx: (cuffRibbed ? 0.044 : 0.042) * s, rz: (cuffRibbed ? 0.046 : 0.044) * s },
      { y: lerp(wristY, elbowY, 0.52), cx: side * shoulderSpan, cz: 0.002, rx: 0.051 * s, rz: 0.053 * s },
      {
        y: elbowY,
        cx: side * shoulderSpan,
        rx: 0.055 * s,
        rz: 0.057 * s,
        deform: (th, out) => {
          out.z += Math.sin(th * 3) * 0.0025;
        },
      },
      { y: lerp(elbowY, m.shoulderY, 0.52), cx: side * shoulderSpan, rx: 0.061 * s, rz: 0.063 * s },
      { y: m.shoulderY - 0.015, cx: side * (shoulderSpan - 0.010), cz: -0.002, rx: 0.065 * s, rz: 0.066 * s },
      { y: m.shoulderY + 0.022, cx: side * (shoulderSpan - 0.045), cz: -0.006, rx: 0.056 * s, rz: 0.058 * s },
    ],
    16,
    true,
    true,
  );
  applyHumanoidSkinWeights(slv, m, dom, feminine);
  return slv;
}

/**
 * Closed, tailored, watertight multi-layer NPC wardrobes ("bomber" | "blazer" | "hoodie" | "chic")
 * with closed shoulder yokes, collars, lapels/hoods, trims, hardware, belt & tailored trousers.
 */
export function createSkinnedNpcWardrobe(
  m: HumanoidMetrics,
  archetype: GarmentArchetype,
  feminine: boolean,
): {
  innerShirt: THREE.BufferGeometry | null;
  outerGarment: THREE.BufferGeometry;
  trim: THREE.BufferGeometry | null;
  hardware: THREE.BufferGeometry | null;
  trousers: THREE.BufferGeometry;
  belt: THREE.BufferGeometry;
  buckle: THREE.BufferGeometry;
} {
  const shoulderMul = feminine ? 0.87 : 1.0;
  const waistMul = feminine ? 0.86 : 0.98;
  const hipMul = feminine ? 1.04 : 0.98;
  const neckCollarRx = feminine ? 0.056 : 0.066;
  const neckCollarRz = feminine ? 0.054 : 0.062;

  let innerShirt: THREE.BufferGeometry | null = null;
  if (archetype === "bomber" || archetype === "blazer") {
    const shirtRings: LoftRingDef[] = [
      { y: m.waistY - 0.065, rx: 0.146 * waistMul, rz: 0.098 },
      { y: m.waistY + 0.02, rx: 0.144 * waistMul, rz: 0.096 },
      { y: m.chestY, rx: 0.158 * shoulderMul, rz: 0.106, cz: 0.002 },
      { y: m.shoulderY - 0.025, rx: 0.162 * shoulderMul, rz: 0.096, cz: -0.002 },
      { y: m.shoulderY + 0.016, rx: 0.128 * shoulderMul, rz: 0.076, cz: -0.010 },
      { y: m.neckBaseY - 0.008, rx: neckCollarRx + 0.006, rz: neckCollarRz + 0.006, cz: -0.017 },
      { y: m.neckBaseY + 0.006, rx: neckCollarRx + 0.004, rz: neckCollarRz + 0.004, cz: -0.017 },
    ];
    innerShirt = buildWatertightLoft(shirtRings, 26, true, true);
    applyVertexTone(innerShirt, (p) => {
      const placket = archetype === "blazer" && p.z > 0.05 && Math.abs(p.x) < 0.014 ? 0.91 : 0.97;
      return placket - gaussian(p.y, m.neckBaseY - 0.008, 0.016) * 0.06;
    });
    applyHumanoidSkinWeights(innerShirt, m, "torso", feminine);
  }

  const outerParts: THREE.BufferGeometry[] = [];
  let trim: THREE.BufferGeometry | null = null;
  let hardware: THREE.BufferGeometry | null = null;

  if (archetype === "bomber") {
    const jacketRings: LoftRingDef[] = [
      { y: m.waistY - 0.065, rx: 0.156 * waistMul, rz: 0.108 },
      { y: m.waistY - 0.030, rx: 0.166 * waistMul, rz: 0.116 },
      { y: m.chestY - 0.02, rx: 0.174 * shoulderMul, rz: 0.120, cz: 0.002 },
      { y: m.shoulderY - 0.020, rx: 0.180 * shoulderMul, rz: 0.108, cz: -0.002 },
      { y: m.shoulderY + 0.020, rx: 0.144 * shoulderMul, rz: 0.086, cz: -0.010 },
      { y: m.neckBaseY - 0.004, rx: neckCollarRx + 0.014, rz: neckCollarRz + 0.013, cz: -0.017 },
      { y: m.neckBaseY + 0.014, rx: neckCollarRx + 0.011, rz: neckCollarRz + 0.010, cz: -0.017 },
    ];
    for (const r of jacketRings) {
      const yRing = r.y;
      r.deform = (th, out) => {
        const dF = Math.abs(angleDiff(th, FRONT));
        const openWidth = yRing > m.shoulderY ? 0.36 : 0.28;
        if (dF < openWidth) {
          const edgeBlend = smoothstep(openWidth, openWidth * 0.72, dF);
          out.x *= lerp(1.0, 0.86, edgeBlend);
          out.z = (r.cz ?? 0) + (out.z - (r.cz ?? 0)) * lerp(1.0, 0.82, edgeBlend);
        }
      };
    }
    const body = buildWatertightLoft(jacketRings, 32, true, true);
    applyHumanoidSkinWeights(body, m, "torso", feminine);
    outerParts.push(body);
    outerParts.push(buildGarmentSleeve(m, 1, feminine, true, false));
    outerParts.push(buildGarmentSleeve(m, -1, feminine, true, false));

    // Ribbed bomber collar & waistband trim
    const collarPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 14; i++) {
      const th = lerp(FRONT + 0.34, Math.PI * 2 + FRONT - 0.34, i / 14);
      collarPts.push(
        new THREE.Vector3(
          Math.cos(th) * (neckCollarRx + 0.013),
          m.neckBaseY + 0.008,
          -0.017 + Math.sin(th) * (neckCollarRz + 0.012),
        ),
      );
    }
    trim = loftCurveStrap(collarPts, 0.010, 0.004, 14, 6, 1.0);
    applyHumanoidSkinWeights(trim, m, "torso", feminine);

    // Metal zipper tracks along open front edges
    const zipL = new THREE.BoxGeometry(0.004, 0.36, 0.004);
    zipL.translate(0.044, m.chestY - 0.04, 0.114);
    const zipR = new THREE.BoxGeometry(0.004, 0.36, 0.004);
    zipR.translate(-0.044, m.chestY - 0.04, 0.114);
    hardware = mergeSkinnedParts([zipL, zipR]);
    zipL.dispose();
    zipR.dispose();
    applyHumanoidSkinWeights(hardware, m, "torso", feminine);
  } else if (archetype === "blazer") {
    const blazerRings: LoftRingDef[] = [
      { y: m.hipY - 0.095, rx: 0.168 * hipMul, rz: 0.118 },
      { y: m.waistY - 0.01, rx: 0.158 * waistMul, rz: 0.110 },
      { y: m.chestY, rx: 0.174 * shoulderMul, rz: 0.118, cz: 0.002 },
      { y: m.shoulderY - 0.015, rx: 0.184 * shoulderMul, rz: 0.108, cz: -0.002 },
      { y: m.shoulderY + 0.022, rx: 0.148 * shoulderMul, rz: 0.086, cz: -0.010 },
      { y: m.neckBaseY + 0.012, rx: neckCollarRx + 0.013, rz: neckCollarRz + 0.012, cz: -0.017 },
    ];
    for (const r of blazerRings) {
      const yRing = r.y;
      r.deform = (th, out) => {
        const dF = Math.abs(angleDiff(th, FRONT));
        if (yRing > m.waistY + 0.03) {
          const vSpan = 0.08 + smoothstep(m.waistY + 0.03, m.neckBaseY, yRing) * 0.30;
          if (dF < vSpan) {
            const t = smoothstep(vSpan, vSpan * 0.65, dF);
            out.z = (r.cz ?? 0) + (out.z - (r.cz ?? 0)) * lerp(1.0, 0.80, t);
          }
        }
      };
    }
    const body = buildWatertightLoft(blazerRings, 32, true, true);
    applyHumanoidSkinWeights(body, m, "torso", feminine);
    outerParts.push(body);

    const lapelParts: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1] as const) {
      const lapel = loftCurveStrap(
        [
          new THREE.Vector3(side * 0.016, m.waistY + 0.04, 0.113),
          new THREE.Vector3(side * 0.046, m.chestY + 0.02, 0.116),
          new THREE.Vector3(side * 0.068, m.shoulderY - 0.01, 0.086),
          new THREE.Vector3(side * 0.056, m.neckBaseY + 0.010, 0.032),
        ],
        0.018,
        0.0045,
        8,
        6,
        0.85,
      );
      applyHumanoidSkinWeights(lapel, m, "torso", feminine);
      lapelParts.push(lapel);
    }
    trim = mergeSkinnedParts(lapelParts);
    for (const g of lapelParts) g.dispose();

    const btn1 = new THREE.CylinderGeometry(0.006, 0.006, 0.004, 10);
    btn1.rotateX(Math.PI * 0.5);
    btn1.translate(0.005, m.waistY + 0.03, 0.114);
    const btn2 = btn1.clone();
    btn2.translate(0, -0.055, -0.002);
    hardware = mergeSkinnedParts([btn1, btn2]);
    btn1.dispose();
    btn2.dispose();
    applyHumanoidSkinWeights(hardware, m, "torso", feminine);

    outerParts.push(buildGarmentSleeve(m, 1, feminine, false, false));
    outerParts.push(buildGarmentSleeve(m, -1, feminine, false, false));
  } else if (archetype === "hoodie") {
    const hoodRings: LoftRingDef[] = [
      { y: m.hipY - 0.065, rx: 0.162 * hipMul, rz: 0.114 },
      { y: m.hipY - 0.030, rx: 0.172 * waistMul, rz: 0.122 },
      { y: m.waistY + 0.04, rx: 0.170 * waistMul, rz: 0.120 },
      { y: m.chestY + 0.01, rx: 0.178 * shoulderMul, rz: 0.122, cz: 0.002 },
      { y: m.shoulderY - 0.018, rx: 0.182 * shoulderMul, rz: 0.110, cz: -0.004 },
      { y: m.shoulderY + 0.022, rx: 0.142 * shoulderMul, rz: 0.090, cz: -0.012 },
      { y: m.neckBaseY + 0.008, rx: neckCollarRx + 0.014, rz: neckCollarRz + 0.016, cz: -0.018 },
    ];
    const body = buildWatertightLoft(hoodRings, 28, true, true);
    const pouch = new THREE.BoxGeometry(0.19, 0.115, 0.024, 4, 2, 1);
    const pPos = pouch.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < pPos.count; i++) {
      const px = pPos.getX(i);
      const py = pPos.getY(i);
      const sx = px * lerp(1.0, 0.74, (py + 0.0575) / 0.115);
      pPos.setXYZ(i, sx, py + m.waistY - 0.005, pPos.getZ(i) + 0.114 - sx * sx * 1.4);
    }
    pouch.computeVertexNormals();
    const hoodBack = loftCurveStrap(
      [
        new THREE.Vector3(-0.062, m.neckBaseY + 0.010, 0.024),
        new THREE.Vector3(-0.082, m.neckBaseY - 0.005, -0.062),
        new THREE.Vector3(0, m.shoulderY - 0.010, -0.106),
        new THREE.Vector3(0.082, m.neckBaseY - 0.005, -0.062),
        new THREE.Vector3(0.062, m.neckBaseY + 0.010, 0.024),
      ],
      0.028,
      0.016,
      12,
      8,
      1.0,
    );
    for (const part of [body, pouch, hoodBack]) {
      applyHumanoidSkinWeights(part, m, "torso", feminine);
      outerParts.push(part);
    }
    outerParts.push(buildGarmentSleeve(m, 1, feminine, true, false));
    outerParts.push(buildGarmentSleeve(m, -1, feminine, true, false));

    // Hoodie drawstrings
    const sL = loftCurveStrap(
      [
        new THREE.Vector3(0.022, m.neckBaseY - 0.004, 0.052),
        new THREE.Vector3(0.024, m.chestY + 0.05, 0.118),
        new THREE.Vector3(0.022, m.chestY - 0.02, 0.125),
      ],
      0.0028,
      0.0028,
      6,
      5,
      1.0,
    );
    const sR = loftCurveStrap(
      [
        new THREE.Vector3(-0.022, m.neckBaseY - 0.004, 0.052),
        new THREE.Vector3(-0.024, m.chestY + 0.05, 0.118),
        new THREE.Vector3(-0.022, m.chestY - 0.03, 0.125),
      ],
      0.0028,
      0.0028,
      6,
      5,
      1.0,
    );
    trim = mergeSkinnedParts([sL, sR]);
    sL.dispose();
    sR.dispose();
    applyHumanoidSkinWeights(trim, m, "torso", feminine);
  } else {
    // "chic": Tailored short-sleeve resort shirt / structured blouse with open collar & short sleeves
    const topRings: LoftRingDef[] = [
      { y: m.waistY - 0.070, rx: 0.150 * hipMul, rz: 0.102 },
      { y: m.waistY + 0.01, rx: 0.144 * waistMul, rz: 0.098 },
      { y: m.chestY + 0.01, rx: 0.162 * shoulderMul, rz: 0.110, cz: 0.003 },
      { y: m.shoulderY - 0.022, rx: 0.170 * shoulderMul, rz: 0.098, cz: -0.002 },
      { y: m.shoulderY + 0.018, rx: 0.132 * shoulderMul, rz: 0.078, cz: -0.010 },
      { y: m.neckBaseY - 0.006, rx: neckCollarRx + 0.012, rz: neckCollarRz + 0.010, cz: -0.016 },
    ];
    const body = buildWatertightLoft(topRings, 26, true, true);
    applyHumanoidSkinWeights(body, m, "torso", feminine);
    outerParts.push(body);
    outerParts.push(buildGarmentSleeve(m, 1, feminine, false, true));
    outerParts.push(buildGarmentSleeve(m, -1, feminine, false, true));
  }

  const outerGarment = mergeSkinnedParts(outerParts);
  for (const g of outerParts) g.dispose();
  applyVertexTone(outerGarment, (p) => {
    const fold = Math.sin(p.y * 26 + p.x * 14) * 0.028;
    const underArm = gaussian(Math.abs(p.x), 0.145 * shoulderMul, 0.035) * gaussian(p.y, m.chestY + 0.02, 0.045) * 0.10;
    return 0.97 + fold - underArm;
  });

  // Tailored trousers — each sub-mesh weighted explicitly to "torso" / "legL" / "legR" so wide female hips NEVER catch arm bones!
  const trouserParts: THREE.BufferGeometry[] = [];
  const trouserPelvis = buildWatertightLoft(
    [
      { y: m.hipY - 0.108, rx: 0.152 * hipMul, rz: 0.104 },
      { y: m.hipY - 0.035, rx: 0.158 * hipMul, rz: 0.108 },
      { y: m.hipY + 0.025, rx: 0.156 * hipMul, rz: 0.108 },
      { y: m.waistY - 0.055, rx: 0.146 * waistMul, rz: 0.100 },
    ],
    24,
    true,
    true,
  );
  applyHumanoidSkinWeights(trouserPelvis, m, "torso", feminine);
  trouserParts.push(trouserPelvis);

  const hipSpan = m.hipHalfSpan * (feminine ? 1.04 : 1.0);
  const legTight = archetype === "blazer" || feminine ? 0.90 : 1.0;
  for (const side of [-1, 1] as const) {
    const dom = side > 0 ? "legL" : "legR";
    const cx = side * hipSpan;
    const legGeo = buildWatertightLoft(
      [
        { y: m.ankleY + 0.012, cx, rx: 0.052 * legTight, rz: 0.056 * legTight },
        { y: m.ankleY + 0.048, cx, cz: 0.002, rx: 0.055 * legTight, rz: 0.059 * legTight },
        { y: lerp(m.ankleY, m.kneeY, 0.50), cx, cz: -0.003, rx: 0.062 * legTight, rz: 0.066 * legTight },
        {
          y: m.kneeY,
          cx,
          rx: 0.067 * legTight,
          rz: 0.070 * legTight,
          deform: (th, out) => {
            out.z += Math.sin(th * 2) * 0.0025;
          },
        },
        { y: lerp(m.kneeY, m.hipY, 0.52), cx, rx: 0.078 * legTight, rz: 0.082 * legTight },
        { y: m.hipY - 0.085, cx: cx * 0.95, rx: 0.086 * hipMul, rz: 0.092 },
        { y: m.hipY - 0.020, cx: cx * 0.88, rx: 0.084 * hipMul, rz: 0.092 },
      ],
      18,
      true,
      true,
    );
    applyHumanoidSkinWeights(legGeo, m, dom, feminine);
    trouserParts.push(legGeo);
  }
  const trousers = mergeSkinnedParts(trouserParts);
  for (const g of trouserParts) g.dispose();
  applyVertexTone(trousers, (p) => {
    const inseam = gaussian(p.x, 0, 0.038) * (p.y < m.hipY ? 0.14 : 0);
    const kneeCrease = gaussian(p.y, m.kneeY, 0.035) * (p.z < 0 ? 0.08 : 0.02);
    return 0.97 - inseam - kneeCrease;
  });

  const { belt, buckle } = buildWaistBeltAndBuckle(m, feminine, m.waistY - 0.062, 0.148 * waistMul, 0.104);
  if (trim) applyVertexTone(trim, () => 0.94);
  if (hardware) applyVertexTone(hardware, () => 0.98);

  return {
    innerShirt,
    outerGarment,
    trim,
    hardware,
    trousers,
    belt,
    buckle,
  };
}

/**
 * Multi-part barista & shopkeeper canvas apron, leather straps, brass grommets/pen,
 * tailor measuring tape, and side bar towel — draped cleanly outside outer shirts/jackets.
 */
export function createSkinnedApronOverlay(
  m: HumanoidMetrics,
  feminine: boolean,
): {
  apron: THREE.BufferGeometry;
  straps: THREE.BufferGeometry;
  hardware: THREE.BufferGeometry;
  tape: THREE.BufferGeometry;
  towel: THREE.BufferGeometry;
} {
  const sm = feminine ? 0.87 : 1.0;
  const wm = feminine ? 0.86 : 0.98;
  const hm = feminine ? 1.04 : 0.98;

  const yBot = m.kneeY + 0.09;
  const yTop = m.chestY + 0.055;

  const bib = buildSheet(14, 10, (u, v, out) => {
    const y = lerp(yBot, yTop, v);
    const halfSpanRad = v < 0.56 ? 1.06 : lerp(1.06, 0.44, (v - 0.56) / 0.44);
    const rx = (v < 0.45 ? 0.174 * hm : lerp(0.168 * wm, 0.184 * sm, (v - 0.45) / 0.55)) + 0.013;
    const rz = (v < 0.45 ? 0.122 : 0.126) + 0.011;
    const th = FRONT - halfSpanRad + u * halfSpanRad * 2;
    out.set(Math.cos(th) * rx, y, Math.sin(th) * rz);
  });

  const pocket = buildSheet(8, 4, (u, v, out) => {
    const y = lerp(m.waistY - 0.11, m.waistY - 0.01, v);
    const th = FRONT - 0.46 + u * 0.92;
    out.set(Math.cos(th) * (0.176 * wm + 0.016), y, Math.sin(th) * 0.142);
  });

  const apron = mergeSkinnedParts([bib, pocket]);
  bib.dispose();
  pocket.dispose();
  applyVertexTone(apron, (p) => {
    const waistAO = gaussian(p.y, m.waistY - 0.015, 0.024) * 0.12;
    return 0.97 - waistAO;
  });
  applyHumanoidSkinWeights(apron, m, "torso", feminine);

  const neckX = 0.072 * sm;
  const neckLoop = loftCurveStrap(
    [
      new THREE.Vector3(-neckX, yTop - 0.005, 0.134),
      new THREE.Vector3(-neckX * 0.95, m.shoulderY + 0.030, 0.036),
      new THREE.Vector3(0, m.neckBaseY + 0.014, -0.088),
      new THREE.Vector3(neckX * 0.95, m.shoulderY + 0.030, 0.036),
      new THREE.Vector3(neckX, yTop - 0.005, 0.134),
    ],
    0.010,
    0.0038,
    18,
    6,
    1.0,
  );
  const waistPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 20; i++) {
    const th = (i / 20) * Math.PI * 2;
    waistPts.push(new THREE.Vector3(Math.cos(th) * (0.172 * wm + 0.014), m.waistY - 0.015, Math.sin(th) * 0.138));
  }
  const waistBand = loftCurveStrap(waistPts, 0.010, 0.0038, 20, 6, 1.0);
  const straps = mergeSkinnedParts([neckLoop, waistBand]);
  neckLoop.dispose();
  waistBand.dispose();
  applyHumanoidSkinWeights(straps, m, "torso", feminine);

  const ringL = new THREE.TorusGeometry(0.0085, 0.0022, 6, 10);
  ringL.translate(-neckX, yTop - 0.008, 0.137);
  const ringR = new THREE.TorusGeometry(0.0085, 0.0022, 6, 10);
  ringR.translate(neckX, yTop - 0.008, 0.137);
  const pen = new THREE.CylinderGeometry(0.0035, 0.0035, 0.050, 6);
  pen.rotateZ(-0.12);
  pen.translate(-0.055 * sm, m.chestY + 0.02, 0.140);
  const hardware = mergeSkinnedParts([ringL, ringR, pen]);
  ringL.dispose();
  ringR.dispose();
  pen.dispose();
  applyHumanoidSkinWeights(hardware, m, "torso", feminine);

  const tape = loftCurveStrap(
    [
      new THREE.Vector3(-0.068 * sm, m.chestY - 0.08, 0.136),
      new THREE.Vector3(-0.072 * sm, m.shoulderY + 0.028, 0.040),
      new THREE.Vector3(0, m.neckBaseY + 0.016, -0.088),
      new THREE.Vector3(0.072 * sm, m.shoulderY + 0.028, 0.040),
      new THREE.Vector3(0.068 * sm, m.chestY - 0.10, 0.136),
    ],
    0.013,
    0.0032,
    20,
    6,
    1.0,
  );
  applyHumanoidSkinWeights(tape, m, "torso", feminine);

  const towel = buildSheet(6, 8, (u, v, out) => {
    out.set(
      (0.112 + u * 0.050) * hm,
      lerp(m.hipY - 0.03, m.waistY - 0.015, v),
      0.132 + Math.sin(u * Math.PI * 2.5) * 0.004 * (1 - v) + Math.sin(v * Math.PI) * 0.008,
    );
  });
  applyHumanoidSkinWeights(towel, m, "torso", feminine);

  applyVertexTone(straps, () => 0.92);
  applyVertexTone(hardware, () => 0.98);
  applyVertexTone(tape, () => 0.96);
  applyVertexTone(towel, () => 0.96);
  return { apron, straps, hardware, tape, towel };
}
