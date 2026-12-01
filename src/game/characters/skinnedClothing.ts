import * as THREE from "three";
import {
  applyHumanoidSkinWeights,
  BONE_INDEX,
  type HumanoidMetrics,
} from "./humanoidSkeleton.ts";
import {
  applyVertexTone,
  buildWatertightLoft,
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

/* ------------------------------------------------------------------ */
/* Footwear (Skinned to footL + footR)                                 */
/* ------------------------------------------------------------------ */

interface ShoeSec {
  z: number;
  w: number;
  h: number;
  cy: number;
}

function buildShoePart(sections: readonly ShoeSec[], cx: number, cols = 14): THREE.BufferGeometry {
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const rows = sections.length;

  for (let i = 0; i < rows; i++) {
    const s = sections[i];
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const th = u * Math.PI * 2;
      const ex = Math.sign(Math.cos(th)) * Math.pow(Math.abs(Math.cos(th)), 0.72);
      const ey = Math.sign(Math.sin(th)) * Math.pow(Math.abs(Math.sin(th)), 0.72);
      pos.push(cx + ex * s.w, s.cy + ey * s.h * 0.5, s.z);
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
      idx.push(a, e, b, b, e, d);
    }
  }
  const capS = sections[0];
  const bi = pos.length / 3;
  pos.push(cx, capS.cy, capS.z);
  uvs.push(0.5, 0);
  for (let c = 0; c < cols; c++) idx.push(bi, c + 1, c);

  const capE = sections[rows - 1];
  const ti = pos.length / 3;
  pos.push(cx, capE.cy, capE.z);
  uvs.push(0.5, 1);
  const base = (rows - 1) * stride;
  for (let c = 0; c < cols; c++) idx.push(ti, base + c, base + c + 1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function createSkinnedSneakers(
  m: HumanoidMetrics,
  feminine: boolean,
): {
  upper: THREE.BufferGeometry;
  sole: THREE.BufferGeometry;
  laces: THREE.BufferGeometry;
} {
  const hipSpan = m.hipHalfSpan * (feminine ? 1.04 : 1.0);
  const scaleW = feminine ? 0.88 : 1.0;
  const scaleZ = feminine ? 0.90 : 1.0;

  const outline: Array<[number, number]> = [
    [-0.068 * scaleZ, 0.024 * scaleW],
    [-0.056 * scaleZ, 0.034 * scaleW],
    [-0.032 * scaleZ, 0.041 * scaleW],
    [0.000, 0.044 * scaleW],
    [0.044 * scaleZ, 0.046 * scaleW],
    [0.088 * scaleZ, 0.046 * scaleW],
    [0.126 * scaleZ, 0.044 * scaleW],
    [0.156 * scaleZ, 0.036 * scaleW],
    [0.172 * scaleZ, 0.025 * scaleW],
    [0.179 * scaleZ, 0.014 * scaleW],
  ];

  const soleParts: THREE.BufferGeometry[] = [];
  const upperParts: THREE.BufferGeometry[] = [];
  const laceParts: THREE.BufferGeometry[] = [];

  for (const side of [-1, 1] as const) {
    const cx = side * hipSpan;
    const sole = buildShoePart(
      outline.map(([z, w]) => ({ z, w: w * 1.01, h: 0.030, cy: 0.015 })),
      cx,
    );
    soleParts.push(sole);

    const upperBody = buildShoePart(
      [
        { z: -0.067 * scaleZ, w: 0.024 * scaleW, h: 0.060, cy: 0.060 },
        { z: -0.055 * scaleZ, w: 0.034 * scaleW, h: 0.074, cy: 0.066 },
        { z: -0.032 * scaleZ, w: 0.040 * scaleW, h: 0.074, cy: 0.062 },
        { z: -0.006 * scaleZ, w: 0.043 * scaleW, h: 0.062, cy: 0.054 },
        { z: 0.024 * scaleZ, w: 0.044 * scaleW, h: 0.052, cy: 0.048 },
        { z: 0.062 * scaleZ, w: 0.044 * scaleW, h: 0.044, cy: 0.044 },
        { z: 0.100 * scaleZ, w: 0.043 * scaleW, h: 0.040, cy: 0.041 },
        { z: 0.136 * scaleZ, w: 0.039 * scaleW, h: 0.036, cy: 0.038 },
        { z: 0.164 * scaleZ, w: 0.032 * scaleW, h: 0.032, cy: 0.036 },
        { z: 0.177 * scaleZ, w: 0.020 * scaleW, h: 0.026, cy: 0.033 },
      ],
      cx,
    );

    const collar = new THREE.TorusGeometry(0.035 * scaleW, 0.0085, 6, 14);
    collar.rotateX(Math.PI / 2.4);
    collar.scale(1.0, 1.0, 0.72);
    collar.translate(cx, 0.072, -0.008);

    const tongue = new THREE.BoxGeometry(0.034 * scaleW, 0.042, 0.011);
    tongue.rotateX(-0.52);
    tongue.translate(cx, 0.076, 0.038 * scaleZ);

    upperParts.push(upperBody, collar, tongue);

    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      const bar = new THREE.CylinderGeometry(0.0019, 0.0019, 0.036 * scaleW, 5);
      bar.rotateZ(Math.PI / 2);
      bar.rotateX(-0.22);
      bar.translate(cx, lerp(0.052, 0.070, t), lerp(0.092, 0.046, t) * scaleZ);
      laceParts.push(bar);
    }
  }

  const assignFootSkin = (geo: THREE.BufferGeometry) => {
    const pos = geo.getAttribute("position") as THREE.BufferAttribute;
    const si = new Uint16Array(pos.count * 4);
    const sw = new Float32Array(pos.count * 4);
    for (let i = 0; i < pos.count; i++) {
      si[i * 4] = pos.getX(i) >= 0 ? BONE_INDEX.footL : BONE_INDEX.footR;
      sw[i * 4] = 1;
    }
    geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4));
    return geo;
  };

  const upper = assignFootSkin(mergeSkinnedParts(upperParts));
  const sole = assignFootSkin(mergeSkinnedParts(soleParts));
  const laces = assignFootSkin(mergeSkinnedParts(laceParts));
  for (const g of [...upperParts, ...soleParts, ...laceParts]) g.dispose();

  applyVertexTone(upper, (p) => {
    const soleAO = smoothstep(0.032, 0.052, p.y);
    return 0.86 + 0.14 * soleAO;
  });

  return { upper, sole, laces };
}

/* ------------------------------------------------------------------ */
/* Hero Clothing (Tailored Ribbed Tank + Skinned Cargo Shorts + Belt)  */
/* ------------------------------------------------------------------ */

export function createSkinnedHeroClothing(m: HumanoidMetrics): {
  tank: THREE.BufferGeometry;
  shorts: THREE.BufferGeometry;
  belt: THREE.BufferGeometry;
  buckle: THREE.BufferGeometry;
} {
  const shoulderSpan = m.shoulderHalfSpan;
  const hipSpan = m.hipHalfSpan;

  // Tailored ribbed cotton tank top following sculpted chest & waist cleanly,
  // tucked neatly inside cargo shorts waistband with generous clearance over headAndTorso skin.
  const tankRings: LoftRingDef[] = [];
  const tankRows = 18;
  const hemY = m.waistY - 0.044;
  const topY = m.chestY + 0.064;
  for (let i = 0; i < tankRows; i++) {
    const t = i / (tankRows - 1);
    const y = lerp(hemY, topY, t);
    const waistDip = gaussian(t, 0.16, 0.16);
    const rx = lerp(0.154, 0.182, Math.pow(t, 0.56)) - waistDip * 0.004;
    const rz = lerp(0.105, 0.123, Math.pow(t, 0.56)) - waistDip * 0.002;
    tankRings.push({
      y,
      cz: 0.003,
      rx,
      rz,
      deform: (theta, out) => {
        const dF = Math.abs(angleDiff(theta, FRONT));
        const dB = Math.abs(angleDiff(theta, -FRONT));
        const dFlank = Math.min(Math.abs(angleDiff(theta, 0)), Math.abs(angleDiff(theta, Math.PI)));
        // Scoop neckline & sculpted armholes (keeps back coverage smoothly above upper-back skin)
        if (t > 0.62) {
          const wt = (t - 0.62) / 0.38;
          if (dF < 0.68) out.y -= wt * 0.036 * Math.cos((dF / 0.68) * Math.PI * 0.5);
          if (dB < 0.62) out.y -= wt * 0.018 * Math.cos((dB / 0.62) * Math.PI * 0.5);
          if (dFlank < 0.50) out.y -= wt * 0.066 * Math.cos((dFlank / 0.50) * Math.PI * 0.5);
        }
        const pec = gaussian(t, 0.76, 0.20) * gaussian(dF, 0.36, 0.26) * 0.011;
        const fold = Math.max(0, Math.sin(theta * 7 + t * 5)) * 0.0018 * (1 - t * 0.25);
        out.z += pec;
        out.x += Math.cos(theta) * fold;
        out.z += Math.sin(theta) * fold;
      },
    });
  }
  const tankBody = buildWatertightLoft(tankRings, 32, true, false);

  // Sculpted shoulder straps hugging well outside collarbone, trapezius & upper-back skin
  const straps: THREE.BufferGeometry[] = [tankBody];
  for (const s of [-1, 1]) {
    straps.push(
      loftCurveStrap(
        [
          new THREE.Vector3(s * 0.092, m.chestY + 0.036, 0.118),
          new THREE.Vector3(s * 0.092, m.shoulderY - 0.010, 0.099),
          new THREE.Vector3(s * 0.090, m.shoulderY + 0.028, 0.000),
          new THREE.Vector3(s * 0.092, m.shoulderY - 0.012, -0.099),
          new THREE.Vector3(s * 0.092, m.chestY + 0.038, -0.116),
        ],
        0.023,
        0.006,
        16,
        8,
      ),
    );
  }
  // Subtle ribbed hem tucked cleanly inside shorts waistband
  const hemRib = new THREE.TorusGeometry(0.132, 0.005, 6, 28);
  hemRib.rotateX(Math.PI / 2);
  hemRib.scale(1.15, 1.0, 0.78);
  hemRib.translate(0, hemY, 0.003);
  straps.push(hemRib);

  const tank = mergeSkinnedParts(straps);
  for (const g of straps) g.dispose();
  applyVertexTone(tank, (p) => {
    const armpit = gaussian(Math.abs(p.x), shoulderSpan * 0.78, 0.04) * gaussian(p.y, m.chestY + 0.03, 0.05) * 0.16;
    const hem = gaussian(p.y, hemY + 0.02, 0.03) * 0.10;
    return 1.0 - armpit - hem;
  });
  applyHumanoidSkinWeights(tank, m, "torso", false);

  // Cargo Shorts: Pelvis block + left & right leg sleeves + cargo bellows pockets (strictly outside tucked tank & skin)
  const pelvisRings: LoftRingDef[] = [
    { y: m.hipY - 0.075, cz: 0.002, rx: 0.172, rz: 0.118 },
    { y: m.hipY - 0.020, cz: 0.002, rx: 0.175, rz: 0.120 },
    { y: m.hipY + 0.045, cz: 0.003, rx: 0.168, rz: 0.114 },
    { y: m.waistY - 0.015, cz: 0.004, rx: 0.162, rz: 0.110 },
  ];
  const pelvisCloth = buildWatertightLoft(pelvisRings, 26, true, true);
  applyHumanoidSkinWeights(pelvisCloth, m, "torso", false);

  const shortsParts: THREE.BufferGeometry[] = [pelvisCloth];
  const legBotY = m.kneeY + 0.055;
  for (const side of [-1, 1] as const) {
    const legRings: LoftRingDef[] = [];
    for (let i = 0; i < 10; i++) {
      const t = i / 9;
      const y = lerp(legBotY, m.hipY + 0.015, t);
      const topTuck = t > 0.72 ? (t - 0.72) / 0.28 : 0;
      const rx = lerp(0.084, 0.095, Math.sin(t * Math.PI * 0.6)) * (1 - topTuck * 0.20);
      const rz = lerp(0.088, 0.100, Math.sin(t * Math.PI * 0.6)) * (1 - topTuck * 0.10);
      legRings.push({
        y,
        cx: side * lerp(hipSpan, hipSpan - 0.015, topTuck),
        cz: 0.002,
        rx,
        rz,
        deform: (th, out) => {
          const fold = Math.sin(th * 6 + t * 4) * 0.0022;
          out.x += Math.cos(th) * fold;
          out.z += Math.sin(th) * fold;
        },
      });
    }
    const legMesh = buildWatertightLoft(legRings, 20, true, true);
    applyHumanoidSkinWeights(legMesh, m, side === 1 ? "legL" : "legR", false);
    shortsParts.push(legMesh);

    // 3D pleated cargo pocket on outer thigh
    const pocket = new THREE.BoxGeometry(0.022, 0.125, 0.095, 2, 3, 2);
    pocket.translate(side * (hipSpan + 0.085), lerp(legBotY, m.hipY, 0.45), 0.005);
    applyHumanoidSkinWeights(pocket, m, side === 1 ? "legL" : "legR", false);
    shortsParts.push(pocket);
  }

  const shorts = mergeSkinnedParts(shortsParts);
  for (const g of shortsParts) g.dispose();
  applyVertexTone(shorts, (p) => {
    const fly = gaussian(p.x, 0, 0.022) * gaussian(p.y, m.hipY, 0.05) * (p.z > 0.05 ? 0.14 : 0);
    const pocketAO = gaussian(p.y, lerp(legBotY, m.hipY, 0.22), 0.020) * (Math.abs(p.x) > hipSpan + 0.06 ? 0.14 : 0);
    const cuffAO = gaussian(p.y, legBotY + 0.015, 0.020) * 0.12;
    return 1.0 - fly - pocketAO - cuffAO;
  });

  // Leather belt & buckle weighted strictly to pelvis (outside shorts waistband)
  const beltY = m.waistY - 0.028;
  const beltGeo = new THREE.TorusGeometry(0.148, 0.011, 8, 28);
  beltGeo.rotateX(Math.PI / 2);
  beltGeo.scale(1.12, 1.0, 0.745);
  beltGeo.translate(0, beltY, 0.004);
  applyHumanoidSkinWeights(beltGeo, m, "torso", false);

  const buckleGeo = new THREE.BoxGeometry(0.036, 0.026, 0.010);
  buckleGeo.translate(0, beltY, 0.115);
  applyHumanoidSkinWeights(buckleGeo, m, "torso", false);

  return { tank, shorts, belt: beltGeo, buckle: buckleGeo };
}

/* ------------------------------------------------------------------ */
/* NPC & Shopkeeper Skinned Wardrobe (Continuous Sleeved Garments)     */
/* ------------------------------------------------------------------ */

export type GarmentArchetype = "bomber" | "blazer" | "hoodie" | "chic";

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
  const sm = feminine ? 0.87 : 1.0;
  const hm = feminine ? 1.05 : 0.98;
  const shoulderSpan = m.shoulderHalfSpan * sm;
  const elbowY = m.shoulderY - m.upperArmLength;
  const wristY = elbowY - m.forearmLength;
  const hipSpan = m.hipHalfSpan * (feminine ? 1.04 : 1.0);

  const sleeveGeometry = (side: -1 | 1, cuffY: number, radiusMul: number): THREE.BufferGeometry => {
    const sleeveRings: LoftRingDef[] = [
      { y: m.shoulderY + 0.022, cx: side * (shoulderSpan - 0.044), rx: 0.056 * sm * radiusMul, rz: 0.060 * sm * radiusMul },
      { y: m.shoulderY - 0.004, cx: side * (shoulderSpan - 0.010), rx: 0.064 * sm * radiusMul, rz: 0.068 * sm * radiusMul },
      { y: m.shoulderY - 0.060, cx: side * shoulderSpan, rx: 0.061 * sm * radiusMul, rz: 0.064 * sm * radiusMul },
      { y: m.shoulderY - 0.145, cx: side * shoulderSpan, rx: 0.056 * sm * radiusMul, rz: 0.058 * sm * radiusMul },
      { y: elbowY + 0.025, cx: side * shoulderSpan, rx: 0.051 * sm * radiusMul, rz: 0.053 * sm * radiusMul },
      { y: elbowY - 0.025, cx: side * shoulderSpan, rx: 0.050 * sm * radiusMul, rz: 0.051 * sm * radiusMul },
      { y: lerp(elbowY, cuffY, 0.50), cx: side * shoulderSpan, rx: 0.044 * sm * radiusMul, rz: 0.044 * sm * radiusMul },
      { y: cuffY, cx: side * shoulderSpan, rx: 0.038 * sm * radiusMul, rz: 0.036 * sm * radiusMul },
    ];
    const sg = buildWatertightLoft(sleeveRings, 16, true, true);
    applyVertexTone(sg, (p) => {
      const inner = gaussian(p.x - side * shoulderSpan, -side * 0.04, 0.03) * 0.12;
      const crease = gaussian(p.y, elbowY, 0.028) * 0.11;
      const cuff = gaussian(p.y, cuffY + 0.01, 0.02) * 0.09;
      return 1.0 - inner - crease - cuff;
    });
    return applyHumanoidSkinWeights(sg, m, side === 1 ? "armL" : "armR", feminine);
  };

  let innerShirt: THREE.BufferGeometry | null = null;
  const outerParts: THREE.BufferGeometry[] = [];
  const trimParts: THREE.BufferGeometry[] = [];
  const hwParts: THREE.BufferGeometry[] = [];

  if (archetype === "bomber" || archetype === "blazer") {
    // Inner collared shirt / tee (tucked cleanly inside trousers, clearing torso waist, chest & shoulders)
    const teeRings: LoftRingDef[] = [];
    for (let i = 0; i < 12; i++) {
      const t = i / 11;
      const y = lerp(m.waistY - 0.042, m.shoulderY - 0.016, t);
      const waist = gaussian(t, 0.16, 0.15);
      teeRings.push({
        y,
        cz: 0.004,
        rx: lerp(0.152 * (feminine ? 0.90 : 1.0), 0.179 * sm, Math.pow(t, 0.50)) - waist * 0.003,
        rz: lerp(0.104, 0.119, Math.pow(t, 0.50)) - waist * 0.002,
        deform: (th, out) => {
          const dF = Math.abs(angleDiff(th, FRONT));
          out.z += gaussian(t, 0.76, 0.20) * gaussian(dF, 0.36, 0.26) * 0.010;
          if (t > 0.65 && dF < 0.68) {
            out.y -= ((t - 0.65) / 0.35) * (archetype === "blazer" ? 0.056 : 0.032) * Math.cos((dF / 0.68) * Math.PI * 0.5);
          }
        },
      });
    }
    innerShirt = buildWatertightLoft(teeRings, 26, true, true);
    applyVertexTone(innerShirt, (p) => 1.0 - gaussian(Math.abs(p.x), 0.12 * sm, 0.05) * 0.14);
    applyHumanoidSkinWeights(innerShirt, m, "torso", feminine);

    // Open jacket / blazer body + continuous full sleeves (ONE skinned mesh!)
    const jBot = archetype === "blazer" ? m.hipY - 0.10 : m.hipY - 0.02;
    const jTop = m.shoulderY + 0.008;
    const openA = archetype === "blazer" ? 0.24 : 0.18;
    const rows = 13;
    const uSegs = 26;
    const cols = uSegs + 1;
    const pos: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    const thStart = FRONT + openA;
    const thSpan = Math.PI * 2 - openA * 2;
    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1);
      const yB = lerp(jBot, jTop, v);
      const waist = gaussian(v, 0.42, 0.22);
      const rx = lerp(0.186 * hm, 0.197 * sm, Math.min(1, v * 1.15)) - waist * (feminine ? 0.014 : 0.007);
      const rz = lerp(0.130, 0.135, v) - waist * 0.004;
      for (let c = 0; c <= uSegs; c++) {
        const u = c / uSegs;
        const th = thStart + u * thSpan;
        let x = Math.cos(th) * rx;
        let z = 0.004 + Math.sin(th) * rz;
        let y = yB;
        if (v > 0.78) {
          const topT = (v - 0.78) / 0.22;
          const dB = Math.abs(angleDiff(th, -FRONT));
          if (dB < 0.85) y += topT * 0.016 * Math.cos((dB / 0.85) * Math.PI * 0.5);
          x *= 1 - topT * 0.06;
          z *= 1 - topT * 0.06;
        }
        pos.push(x, y, z);
        uvs.push(u, v);
      }
    }
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < uSegs; c++) {
        const a = r * cols + c;
        const b = (r + 1) * cols + c;
        const d = (r + 1) * cols + c + 1;
        const e = r * cols + c + 1;
        idx.push(a, b, e, b, d, e);
      }
    }
    const shell = new THREE.BufferGeometry();
    shell.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    shell.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    shell.setIndex(idx);
    shell.computeVertexNormals();
    applyVertexTone(shell, (p) => {
      const armpit = gaussian(Math.abs(p.x), 0.16 * sm, 0.04) * gaussian(p.y, m.chestY + 0.03, 0.06) * 0.15;
      const hem = gaussian(p.y, jBot + 0.02, 0.03) * 0.10;
      return 1.0 - armpit - hem;
    });
    applyHumanoidSkinWeights(shell, m, "torso", feminine);
    outerParts.push(shell);
    outerParts.push(sleeveGeometry(1, wristY + 0.02, 1.06));
    outerParts.push(sleeveGeometry(-1, wristY + 0.02, 1.06));

    if (archetype === "bomber") {
      const collar = new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.042, m.shoulderY - 0.004, 0.106),
          new THREE.Vector3(0.082 * sm, m.neckBaseY - 0.006, 0.022),
          new THREE.Vector3(0, m.neckBaseY + 0.008, -0.068),
          new THREE.Vector3(-0.082 * sm, m.neckBaseY - 0.006, 0.022),
          new THREE.Vector3(-0.042, m.shoulderY - 0.004, 0.106),
        ]),
        16,
        0.011,
        6,
        false,
      );
      trimParts.push(applyHumanoidSkinWeights(collar, m, "torso", feminine));

      for (const s of [-1, 1]) {
        const zip = new THREE.BoxGeometry(0.007, jTop - jBot - 0.04, 0.008);
        zip.translate(s * 0.034, (jTop + jBot) * 0.5, 0.126);
        hwParts.push(applyHumanoidSkinWeights(zip, m, "torso", feminine));
      }
    } else {
      for (const s of [-1, 1]) {
        const lapel = loftCurveStrap(
          [
            new THREE.Vector3(s * 0.050, m.neckBaseY - 0.006, 0.064),
            new THREE.Vector3(s * 0.058, m.shoulderY - 0.022, 0.114),
            new THREE.Vector3(s * 0.042, m.chestY - 0.04, 0.122),
          ],
          0.020,
          0.005,
          8,
          6,
        );
        outerParts.push(applyHumanoidSkinWeights(lapel, m, "torso", feminine));
      }
      const btn = new THREE.CylinderGeometry(0.008, 0.008, 0.005, 10);
      btn.rotateX(Math.PI / 2);
      btn.translate(-0.042, m.waistY + 0.02, 0.120);
      hwParts.push(applyHumanoidSkinWeights(btn, m, "torso", feminine));
    }
  } else if (archetype === "hoodie") {
    const bodyRings: LoftRingDef[] = [];
    for (let i = 0; i < 13; i++) {
      const t = i / 12;
      const y = lerp(m.hipY - 0.025, m.shoulderY + 0.004, t);
      const waist = gaussian(t, 0.42, 0.22);
      bodyRings.push({
        y,
        cz: 0.004,
        rx: lerp(0.178 * hm, 0.189 * sm, Math.sin(t * Math.PI * 0.5)) - waist * 0.005,
        rz: lerp(0.126, 0.130, Math.sin(t * Math.PI * 0.5)) - waist * 0.003,
        deform: (th, out) => {
          const dF = Math.abs(angleDiff(th, FRONT));
          out.z += gaussian(t, 0.78, 0.18) * gaussian(dF, 0.36, 0.25) * 0.007;
        },
      });
    }
    const body = buildWatertightLoft(bodyRings, 26, true, true);
    const hood = loftCurveStrap(
      [
        new THREE.Vector3(0.068, m.shoulderY - 0.004, 0.084),
        new THREE.Vector3(0.086 * sm, m.neckBaseY - 0.015, -0.020),
        new THREE.Vector3(0, m.shoulderY + 0.004, -0.124),
        new THREE.Vector3(-0.086 * sm, m.neckBaseY - 0.015, -0.020),
        new THREE.Vector3(-0.068, m.shoulderY - 0.004, 0.084),
      ],
      0.034,
      0.015,
      16,
      8,
    );
    applyVertexTone(body, (p) => 1.0 - gaussian(Math.abs(p.x), 0.15 * sm, 0.04) * gaussian(p.y, m.chestY + 0.03, 0.05) * 0.15);
    applyVertexTone(hood, () => 0.92);
    applyHumanoidSkinWeights(body, m, "torso", feminine);
    applyHumanoidSkinWeights(hood, m, "torso", feminine);
    outerParts.push(body, hood);
    outerParts.push(sleeveGeometry(1, wristY + 0.02, 1.08));
    outerParts.push(sleeveGeometry(-1, wristY + 0.02, 1.08));

    const hem = new THREE.TorusGeometry(0.152, 0.013, 7, 24);
    hem.rotateX(Math.PI / 2);
    hem.scale(1.06, 1.0, 0.74);
    hem.translate(0, m.hipY - 0.022, 0.004);
    trimParts.push(applyHumanoidSkinWeights(hem, m, "torso", feminine));
  } else {
    // "chic": sculpted fitted feminine short-sleeve mock-neck top (strictly outside headAndTorso & trouser waist)
    const chicRings: LoftRingDef[] = [];
    for (let i = 0; i < 13; i++) {
      const t = i / 12;
      const y = lerp(m.waistY - 0.032, m.shoulderY - 0.006, t);
      const waist = gaussian(t, 0.20, 0.20);
      chicRings.push({
        y,
        cz: 0.004,
        rx: lerp(0.160 * (feminine ? 0.94 : 1.0), 0.184 * sm, Math.pow(t, 0.60)) - waist * 0.004,
        rz: lerp(0.111, 0.119, Math.pow(t, 0.65)) - waist * 0.002,
        deform: (th, out) => {
          const dF = Math.abs(angleDiff(th, FRONT));
          out.z += gaussian(t, 0.62, 0.20) * gaussian(dF, 0.36, 0.26) * 0.016;
          if (t > 0.72 && dF < 0.62) {
            out.y -= ((t - 0.72) / 0.28) * 0.022 * Math.cos((dF / 0.62) * Math.PI * 0.5);
          }
        },
      });
    }
    const top = buildWatertightLoft(chicRings, 26, true, true);
    applyVertexTone(top, (p) => 1.0 - gaussian(p.y, m.chestY - 0.04, 0.03) * (p.z > 0.04 ? 0.12 : 0.04));
    applyHumanoidSkinWeights(top, m, "torso", feminine);
    outerParts.push(top);

    // Short fitted cap sleeves
    for (const side of [-1, 1] as const) {
      const capSleeve = buildWatertightLoft(
        [
          { y: m.shoulderY + 0.018, cx: side * (shoulderSpan - 0.042), rx: 0.052, rz: 0.056 },
          { y: m.shoulderY - 0.008, cx: side * (shoulderSpan - 0.008), rx: 0.058, rz: 0.062 },
          { y: m.shoulderY - 0.090, cx: side * shoulderSpan, rx: 0.054, rz: 0.056 },
        ],
        14,
        true,
        true,
      );
      applyVertexTone(capSleeve, () => 0.96);
      applyHumanoidSkinWeights(capSleeve, m, side === 1 ? "armL" : "armR", feminine);
      outerParts.push(capSleeve);
    }

    const pendant = new THREE.TorusGeometry(0.045, 0.0024, 6, 16);
    pendant.rotateX(Math.PI * 0.38);
    pendant.translate(0, m.shoulderY - 0.036, 0.078);
    hwParts.push(applyHumanoidSkinWeights(pendant, m, "torso", feminine));
  }

  const outerGarment = mergeSkinnedParts(outerParts);
  for (const g of outerParts) g.dispose();
  const trim = trimParts.length ? mergeSkinnedParts(trimParts) : null;
  for (const g of trimParts) g.dispose();
  const hardware = hwParts.length ? mergeSkinnedParts(hwParts) : null;
  for (const g of hwParts) g.dispose();

  // Skinned Trousers (pelvis + both continuous legs down to ankle cuff)
  const pelvisCloth = buildWatertightLoft(
    [
      { y: m.hipY - 0.075, cz: 0.002, rx: 0.166 * hm, rz: 0.115 },
      { y: m.hipY - 0.010, cz: 0.002, rx: 0.170 * hm, rz: 0.117 },
      { y: m.waistY - 0.020, cz: 0.004, rx: 0.156 * (feminine ? 0.91 : 1.0), rz: 0.108 },
    ],
    22,
    true,
    true,
  );
  applyHumanoidSkinWeights(pelvisCloth, m, "torso", feminine);

  const trouserParts: THREE.BufferGeometry[] = [pelvisCloth];
  for (const side of [-1, 1] as const) {
    const legRings: LoftRingDef[] = [];
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      const y = lerp(m.ankleY + 0.012, m.hipY + 0.015, t);
      const topTuck = t > 0.78 ? (t - 0.78) / 0.22 : 0;
      const rx = lerp(0.052, 0.086, Math.pow(t, 0.72)) * (feminine ? 0.92 : 1.0) * (1 - topTuck * 0.22);
      const rz = lerp(0.054, 0.090, Math.pow(t, 0.72)) * (feminine ? 0.94 : 1.0) * (1 - topTuck * 0.10);
      legRings.push({
        y,
        cx: side * lerp(hipSpan, hipSpan - 0.012, topTuck),
        cz: 0.002,
        rx,
        rz,
        deform: (th, out) => {
          const fold = Math.sin(th * 5 + t * 4) * 0.0020;
          out.x += Math.cos(th) * fold;
          out.z += Math.sin(th) * fold;
        },
      });
    }
    const legGeo = buildWatertightLoft(legRings, 18, true, true);
    applyHumanoidSkinWeights(legGeo, m, side === 1 ? "legL" : "legR", feminine);
    trouserParts.push(legGeo);
  }
  const trousers = mergeSkinnedParts(trouserParts);
  for (const g of trouserParts) g.dispose();
  applyVertexTone(trousers, (p) => {
    const kneeAO = gaussian(p.y, m.kneeY, 0.035) * (p.z < 0 ? 0.12 : 0.04);
    const cuffAO = gaussian(p.y, m.ankleY + 0.02, 0.025) * 0.10;
    return 1.0 - kneeAO - cuffAO;
  });

  const beltY = m.waistY - 0.028;
  const belt = new THREE.TorusGeometry(0.152 * (feminine ? 0.91 : 1.0), 0.010, 7, 24);
  belt.rotateX(Math.PI / 2);
  belt.scale(1.06, 1.0, 0.74);
  belt.translate(0, beltY, 0.004);
  applyHumanoidSkinWeights(belt, m, "torso", feminine);

  const buckle = new THREE.BoxGeometry(0.032, 0.024, 0.009);
  buckle.translate(0, beltY, 0.114);
  applyHumanoidSkinWeights(buckle, m, "torso", feminine);

  return { innerShirt, outerGarment, trim, hardware, trousers, belt, buckle };
}

/* ------------------------------------------------------------------ */
/* Skinned Shopkeeper & Barista Apron Overlay (Zero Floating Straps!)  */
/* ------------------------------------------------------------------ */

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
  const hm = feminine ? 1.05 : 0.98;

  const buildSheet = (cols: number, rows: number, evalAt: (u: number, v: number, out: THREE.Vector3) => void) => {
    const pos: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    const v3 = new THREE.Vector3();
    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1);
      for (let c = 0; c < cols; c++) {
        const u = c / (cols - 1);
        evalAt(u, v, v3);
        pos.push(v3.x, v3.y, v3.z);
        uvs.push(u, v);
      }
    }
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = r * cols + c;
        const b = (r + 1) * cols + c;
        const d = (r + 1) * cols + c + 1;
        const e = r * cols + c + 1;
        idx.push(a, e, b, b, e, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  };

  const bib = buildSheet(12, 8, (u, v, out) => {
    const th = lerp(Math.PI * 0.24, Math.PI * 0.76, u);
    const y = lerp(m.waistY - 0.02, m.shoulderY - 0.035, v);
    const widthT = lerp(1.0, 0.64, v);
    const rx = 0.178 * sm * widthT;
    const rz = 0.132 + 0.008 * Math.sin(v * Math.PI);
    out.set(rx * Math.cos(th), y, rz * Math.sin(th) + 0.006);
  });

  const skirt = buildSheet(14, 10, (u, v, out) => {
    const th = lerp(Math.PI * 0.10, Math.PI * 0.90, u);
    const y = lerp(m.kneeY + 0.16, m.waistY - 0.01, v);
    const flare = lerp(1.05, 0.98, v);
    const rx = 0.186 * hm * flare;
    const rz = 0.140 * flare;
    const pleat = Math.sin(u * Math.PI * 5) * (1 - v) * 0.004;
    out.set((rx + pleat) * Math.cos(th), y, (rz + pleat) * Math.sin(th) + 0.006);
  });

  const pocket = new THREE.BoxGeometry(0.082 * sm, 0.088, 0.012);
  pocket.translate(-0.05 * sm, m.chestY - 0.04, 0.138);

  const apron = mergeSkinnedParts([bib, skirt, pocket]);
  bib.dispose();
  skirt.dispose();
  pocket.dispose();
  applyVertexTone(apron, (p) => {
    const waistAO = gaussian(p.y, m.waistY - 0.015, 0.024) * 0.16;
    const pocketAO = gaussian(p.x, -0.05 * sm, 0.045) * gaussian(p.y, m.chestY - 0.085, 0.016) * 0.14;
    return 1.0 - waistAO - pocketAO;
  });
  applyHumanoidSkinWeights(apron, m, "torso", feminine);

  // Fitted neck halter strap hugging collar cleanly (built in exact feminine/masculine shoulder span)
  const neckX = 0.068 * sm;
  const neckLoop = loftCurveStrap(
    [
      new THREE.Vector3(-neckX, m.shoulderY - 0.036, 0.108),
      new THREE.Vector3(-neckX * 0.88, m.neckBaseY - 0.014, 0.024),
      new THREE.Vector3(0, m.neckBaseY + 0.002, -0.068),
      new THREE.Vector3(neckX * 0.88, m.neckBaseY - 0.014, 0.024),
      new THREE.Vector3(neckX, m.shoulderY - 0.036, 0.108),
    ],
    0.0095,
    0.0038,
    18,
    6,
  );
  const waistBand = loftCurveStrap(
    [
      new THREE.Vector3(-0.168 * hm, m.waistY - 0.02, 0.025),
      new THREE.Vector3(-0.102 * hm, m.waistY - 0.02, 0.130),
      new THREE.Vector3(0, m.waistY - 0.02, 0.144),
      new THREE.Vector3(0.102 * hm, m.waistY - 0.02, 0.130),
      new THREE.Vector3(0.168 * hm, m.waistY - 0.02, 0.025),
    ],
    0.010,
    0.004,
    14,
    6,
  );
  const straps = mergeSkinnedParts([neckLoop, waistBand]);
  neckLoop.dispose();
  waistBand.dispose();
  applyHumanoidSkinWeights(straps, m, "torso", feminine);

  const ringL = new THREE.TorusGeometry(0.009, 0.0022, 6, 10);
  ringL.translate(-neckX, m.shoulderY - 0.036, 0.112);
  const ringR = new THREE.TorusGeometry(0.009, 0.0022, 6, 10);
  ringR.translate(neckX, m.shoulderY - 0.036, 0.112);
  const pen = new THREE.CylinderGeometry(0.0035, 0.0035, 0.052, 6);
  pen.rotateZ(-0.12);
  pen.translate(-0.065 * sm, m.chestY + 0.01, 0.142);
  const hardware = mergeSkinnedParts([ringL, ringR, pen]);
  ringL.dispose();
  ringR.dispose();
  pen.dispose();
  applyHumanoidSkinWeights(hardware, m, "torso", feminine);

  const tape = loftCurveStrap(
    [
      new THREE.Vector3(-0.066 * sm, m.chestY - 0.08, 0.126),
      new THREE.Vector3(-0.068 * sm, m.shoulderY - 0.04, 0.090),
      new THREE.Vector3(-0.060 * sm, m.neckBaseY - 0.012, 0.022),
      new THREE.Vector3(0, m.neckBaseY + 0.004, -0.068),
      new THREE.Vector3(0.060 * sm, m.neckBaseY - 0.012, 0.022),
      new THREE.Vector3(0.068 * sm, m.shoulderY - 0.04, 0.090),
      new THREE.Vector3(0.066 * sm, m.chestY - 0.10, 0.126),
    ],
    0.014,
    0.0032,
    22,
    6,
  );
  applyHumanoidSkinWeights(tape, m, "torso", feminine);

  const towel = buildSheet(6, 8, (u, v, out) => {
    out.set(
      (0.100 + u * 0.052) * hm,
      lerp(m.hipY - 0.03, m.waistY - 0.01, v),
      0.122 + Math.sin(u * Math.PI * 2.5) * 0.004 * (1 - v) + Math.sin(v * Math.PI) * 0.008,
    );
  });
  applyHumanoidSkinWeights(towel, m, "torso", feminine);

  return { apron, straps, hardware, tape, towel };
}
