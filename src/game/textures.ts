import { facadePattern, paintFacadePattern } from "./architecture/facadePatterns";
import * as THREE from "three";

function mkCanvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** Deterministic PRNG */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const cache: Record<string, any> = {};

export function asphaltTexture() {
  if (cache.asphalt) return cache.asphalt;
  const size = 512;
  const c = mkCanvas(size, size);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#34353a";
  ctx.fillRect(0, 0, size, size);
  const img = ctx.getImageData(0, 0, size, size);
  const r = rng(7);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * 38;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n + 2;
  }
  ctx.putImageData(img, 0, 0);
  // patches & tar seams
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = `rgba(${20 + r() * 20},${20 + r() * 20},${24 + r() * 20},${0.15 + r() * 0.2})`;
    ctx.beginPath();
    ctx.ellipse(r() * size, r() * size, 20 + r() * 80, 10 + r() * 40, r() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(15,15,18,0.5)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    let x = r() * size,
      y = r() * size;
    ctx.moveTo(x, y);
    for (let k = 0; k < 8; k++) {
      x += (r() - 0.5) * 60;
      y += (r() - 0.5) * 60;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  cache.asphalt = t;
  return t;
}

/** Roughness variation separates polished wheel tracks from dry aggregate. */
export function asphaltRoughnessTexture() {
  if (cache.asphaltRoughness) return cache.asphaltRoughness;
  const size = 512;
  const c = mkCanvas(size, size);
  const ctx = c.getContext("2d")!;
  const r = rng(817);
  const image = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Two soft tire-polished bands tile with the road surface.
      const track = Math.exp(-Math.pow((x - 128) / 42, 2)) + Math.exp(-Math.pow((x - 384) / 42, 2));
      const value = Math.max(0, Math.min(255, 226 - track * 42 + (r() - 0.5) * 32));
      const i = (y * size + x) * 4;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = value;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(c);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  cache.asphaltRoughness = texture;
  return texture;
}

/** Soft-edged, irregular asphalt repair, used by instanced road decals. */
export function roadPatchTexture() {
  if (cache.roadPatch) return cache.roadPatch;
  const size = 128;
  const c = mkCanvas(size, size);
  const ctx = c.getContext("2d")!;
  const r = rng(592);
  ctx.fillStyle = "#3c3c3c";
  ctx.beginPath();
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2;
    const radius = 42 + r() * 15;
    const x = size / 2 + Math.cos(a) * radius;
    const y = size / 2 + Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  for (let i = 0; i < 500; i++) {
    const x = r() * size, y = r() * size;
    if (ctx.getImageData(Math.floor(x), Math.floor(y), 1, 1).data[3] === 0) continue;
    ctx.fillStyle = r() > 0.5 ? "rgba(150,150,150,0.18)" : "rgba(0,0,0,0.18)";
    ctx.fillRect(x, y, 1 + r() * 2, 1 + r() * 2);
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  cache.roadPatch = texture;
  return texture;
}

/** Subtle dry grass and soil for the open lots between blocks. */
export function lotTexture() {
  if (cache.lot) return cache.lot;
  const size = 256;
  const c = mkCanvas(size, size);
  const ctx = c.getContext("2d")!;
  const r = rng(3801);
  ctx.fillStyle = "#77795e";
  ctx.fillRect(0, 0, size, size);
  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * 28;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n * 0.75;
  }
  ctx.putImageData(img, 0, 0);
  for (let i = 0; i < 850; i++) {
    const x = r() * size, y = r() * size;
    ctx.fillStyle = r() > 0.5 ? "rgba(51,76,40,.25)" : "rgba(175,160,117,.2)";
    ctx.fillRect(x, y, 1 + r() * 2, 1 + r() * 4);
  }
  const texture = new THREE.CanvasTexture(c);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  cache.lot = texture;
  return texture;
}

export function sidewalkTexture() {
  if (cache.sidewalk) return cache.sidewalk;
  const size = 256;
  const c = mkCanvas(size, size);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#9b958b";
  ctx.fillRect(0, 0, size, size);
  const img = ctx.getImageData(0, 0, size, size);
  const r = rng(11);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * 52;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
  ctx.strokeStyle = "rgba(60,55,50,0.7)";
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, size - 3, size - 3);
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();
  // hairline cracks across occasional panels
  for (let i = 0; i < 10; i++) {
    let x = r() * size;
    let y = r() * size;
    let a = r() * Math.PI * 2;
    ctx.strokeStyle = "rgba(52,52,48,0.55)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 8; s++) {
      a += (r() - 0.5) * 1.2;
      x += Math.cos(a) * 14;
      y += Math.sin(a) * 14;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // faint stains
  for (let i = 0; i < 6; i++) {
    const x = r() * size;
    const y = r() * size;
    const rad = 12 + r() * 26;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, rad);
    grad.addColorStop(0, "rgba(96,92,84,0.3)");
    grad.addColorStop(1, "rgba(96,92,84,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  cache.sidewalk = t;
  return t;
}

export interface Facade {
  map: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  /** texture tile = this many metres wide / tall */
  tileW: number;
  tileH: number;
  floors: number;
}

const FACADE_STYLES = [
  { wall: "#d6c7ae", frame: "#4a443e", glass: "#2b3640", litChance: 0.22, brick: false },
  { wall: "#9d9ea2", frame: "#2c2e32", glass: "#1a2632", litChance: 0.3, brick: false },
  { wall: "#a9553f", frame: "#3b2a24", glass: "#262a30", litChance: 0.2, brick: true },
  { wall: "#efe9dc", frame: "#6d655b", glass: "#2b3b4b", litChance: 0.18, brick: false },
  { wall: "#5f6a74", frame: "#1f2428", glass: "#101a24", litChance: 0.4, brick: false },
  { wall: "#c99a6b", frame: "#4a3a2c", glass: "#222a34", litChance: 0.22, brick: true },
];

/** Sobel-filter a height canvas into a tangent-space normal map */
function heightToNormal(height: HTMLCanvasElement, strength = 2.5) {
  const w = height.width,
    h = height.height;
  const src = height.getContext("2d")!.getImageData(0, 0, w, h).data;
  const out = mkCanvas(w, h);
  const octx = out.getContext("2d")!;
  const img = octx.createImageData(w, h);
  const H = (x: number, y: number) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * strength;
      const dy = (H(x, y + 1) - H(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      img.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      img.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      img.data[i + 2] = (1 / len) * 0.5 * 255 + 127;
      img.data[i + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return out;
}

export function facadeTexture(variant: number): Facade {
  const key = `facade${variant}`;
  if (cache[key]) return cache[key];
  const st = FACADE_STYLES[variant % FACADE_STYLES.length];
  // Tile only upper-storey windows; actual storefronts are separate geometry at street level.
  const floors = 4;
  const pattern = facadePattern(variant);
  const bays = pattern.bays;
  const tileW = 7.2,
    tileH = 12.8;
  const w = 512,
    h = 910;
  const c = mkCanvas(w, h);
  const e = mkCanvas(w, h);
  const hm = mkCanvas(w, h);
  const ro = mkCanvas(w, h);
  const ctx = c.getContext("2d")!;
  const ectx = e.getContext("2d")!;
  const hctx = hm.getContext("2d")!;
  const rctx = ro.getContext("2d")!;
  const r = rng(100 + variant);

  // wall base + grime + bricks
  ctx.fillStyle = st.wall;
  ctx.fillRect(0, 0, w, h);
  hctx.fillStyle = "#808080";
  hctx.fillRect(0, 0, w, h);
  rctx.fillStyle = "#d0d0d0";
  rctx.fillRect(0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * 42;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
  if (st.brick) {
    ctx.strokeStyle = "rgba(0,0,0,0.16)";
    ctx.lineWidth = 2;
    for (let y = 0; y < h; y += 14) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      for (let x = (y / 14) % 2 ? 0 : 18; x < w; x += 36) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 14);
        ctx.stroke();
      }
    }
  }
  paintFacadePattern(ctx, variant, w, h);
  // vertical grime streaks
  for (let i = 0; i < 20; i++) {
    const x = r() * w;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(40,30,20,0.0)");
    g.addColorStop(1, `rgba(40,30,20,${0.08 + r() * 0.12})`);
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 6 + r() * 20, h);
  }
  ectx.fillStyle = "#000";
  ectx.fillRect(0, 0, w, h);

  const floorH = h / floors;
  const bayW = w / bays;

  // Vertical pilaster strips give the wall a bay rhythm that survives minification.
  if (pattern.masonry !== "curtain") {
    for (let b = 0; b <= bays; b++) {
      const x = b * bayW;
      hctx.fillStyle = "#989898";
      hctx.fillRect(x - 7, 0, 14, h);
      ctx.fillStyle = "rgba(255,255,255,0.11)";
      ctx.fillRect(x - 7, 0, 14, h);
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.fillRect(x - 7, 0, 3, h);
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.fillRect(x + 3, 0, 4, h);
    }
  }

  for (let f = 0; f < floors; f++) {
    const top = h - (f + 1) * floorH;
    for (let b = 0; b < bays; b++) {
      for (let s = 0; s < 2; s++) {
        // two windows per bay
        const windowWidth = pattern.windowWidth;
        const windowHeight = pattern.windowHeight;
        const ww = bayW * windowWidth,
          wh = floorH * windowHeight;
        const px = b * bayW + bayW * (0.10 + s * 0.48),
          py = top + floorH * (1 - windowHeight) * 0.5;
        // Punch-window stack: proud stone trim, dark reveal, frame, recessed glass.
        // Wide high-contrast edges survive minification, so windows still read far away.
        hctx.fillStyle = "#989898";
        hctx.fillRect(px - 13, py - 13, ww + 26, wh + 26);
        hctx.fillStyle = "#2c2c2c";
        hctx.fillRect(px - 9, py - 9, ww + 18, wh + 18);
        hctx.fillStyle = "#787878";
        hctx.fillRect(px - 6, py - 6, ww + 12, wh + 12);
        hctx.fillStyle = "#303030";
        hctx.fillRect(px, py, ww, wh);
        rctx.fillStyle = "#c8c8c8";
        rctx.fillRect(px - 13, py - 13, ww + 26, wh + 26);
        rctx.fillStyle = "#585858";
        rctx.fillRect(px - 6, py - 6, ww + 12, wh + 12);
        rctx.fillStyle = "#303030";
        rctx.fillRect(px, py, ww, wh);
        if (pattern.masonry !== "curtain") {
          ctx.fillStyle = "rgba(255,255,255,0.15)";
          ctx.fillRect(px - 13, py - 13, ww + 26, wh + 26);
        }
        ctx.fillStyle = "rgba(0,0,0,0.34)";
        ctx.fillRect(px - 9, py - 9, ww + 18, wh + 18);
        ctx.fillStyle = st.frame;
        ctx.fillRect(px - 6, py - 6, ww + 12, wh + 12);
        const lit = r() < st.litChance;
        const open = r() < 0.06;
        const g = ctx.createLinearGradient(px, py, px, py + wh);
        if (open) {
          g.addColorStop(0, "#151b22");
          g.addColorStop(1, "#0d1216");
        } else {
          g.addColorStop(0, "#6f879c");
          g.addColorStop(0.3, st.glass);
          g.addColorStop(0.8, st.glass);
          g.addColorStop(1, "#1c232a");
        }
        ctx.fillStyle = g;
        ctx.fillRect(px, py, ww, wh);
        // Curtains and blinds vary by window; subtle diagonal reflection suggests sky.
        if (!open && r() < 0.42) {
          const blindHeight = wh * (0.25 + r() * 0.55);
          ctx.fillStyle = "rgba(205,200,186,0.5)";
          ctx.fillRect(px, py, ww, blindHeight);
          ctx.fillStyle = "rgba(45,54,57,0.22)";
          for (let y = py + 4; y < py + blindHeight; y += 7) ctx.fillRect(px, y, ww, 1);
          rctx.fillStyle = "#a8a8a8";
          rctx.fillRect(px, py, ww, blindHeight);
        } else if (!open) {
          ctx.save();
          ctx.beginPath(); ctx.rect(px, py, ww, wh); ctx.clip();
          ctx.fillStyle = "rgba(190,217,224,0.16)";
          ctx.beginPath(); ctx.moveTo(px - 5, py + wh * 0.2); ctx.lineTo(px + ww, py - 6);
          ctx.lineTo(px + ww, py + wh * 0.15); ctx.lineTo(px - 5, py + wh * 0.42); ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = "rgba(220,211,195,0.4)";
        ctx.fillRect(px - 6, py - 6, ww + 12, 3);
        ctx.fillStyle = st.frame;
        ctx.fillRect(px + ww / 2 - 2, py, 4, wh);
        if (pattern.horizontalFrame) ctx.fillRect(px, py + wh * 0.45, ww, 3);
        // Sill: bright ledge over a deep shadow reads as relief at any distance.
        hctx.fillStyle = "#d2d2d2";
        hctx.fillRect(px - 11, py + wh + 6, ww + 22, 9);
        rctx.fillStyle = "#8c8c8c";
        rctx.fillRect(px - 11, py + wh + 6, ww + 22, 9);
        ctx.fillStyle = "rgba(255,255,255,0.3)";
        ctx.fillRect(px - 11, py + wh + 6, ww + 22, 4);
        ctx.fillStyle = "rgba(0,0,0,0.42)";
        ctx.fillRect(px - 11, py + wh + 10, ww + 22, 9);
        // Lived-in props: window AC units and flower boxes.
        const prop = r();
        if (prop < 0.13) {
          const aw = ww * 0.55, ah = Math.max(8, wh * 0.2);
          const ax = px + (ww - aw) / 2, ay = py + wh - ah - wh * 0.08;
          ctx.fillStyle = "rgba(0,0,0,0.35)";
          ctx.fillRect(ax + 3, ay + 4, aw, ah);
          ctx.fillStyle = "#8f8b81";
          ctx.fillRect(ax, ay, aw, ah);
          ctx.fillStyle = "#6e6a61";
          ctx.fillRect(ax, ay + ah * 0.5, aw, ah * 0.28);
          hctx.fillStyle = "#c4c4c4";
          hctx.fillRect(ax, ay, aw, ah);
          rctx.fillStyle = "#7c7c7c";
          rctx.fillRect(ax, ay, aw, ah);
        } else if (prop < 0.24) {
          const bw = ww - 4, bx = px + 2, by = py + wh + 3;
          ctx.fillStyle = "rgba(0,0,0,0.32)";
          ctx.fillRect(bx + 2, by + 5, bw, 9);
          ctx.fillStyle = r() < 0.5 ? "#4e6338" : "#8a4b35";
          ctx.fillRect(bx, by, bw, 10);
          hctx.fillStyle = "#c0c0c0";
          hctx.fillRect(bx, by, bw, 10);
        }
        // Grime streaks below sills.
        if (r() < 0.45) {
          const grd = ctx.createLinearGradient(0, py + wh + 19, 0, py + wh + 66);
          grd.addColorStop(0, "rgba(30,24,18,0.22)");
          grd.addColorStop(1, "rgba(30,24,18,0)");
          ctx.fillStyle = grd;
          ctx.fillRect(px - 5, py + wh + 19, ww + 10, 47);
        }
        if (lit) {
          ectx.fillStyle = `rgba(255,${180 + r() * 40},${110 + r() * 50},${0.7 + r() * 0.3})`;
          ectx.fillRect(px, py, ww, wh);
          if (!open && r() < 0.45) {
            ectx.fillStyle = "rgba(0,0,0,0.5)";
            ectx.fillRect(px, py, ww, wh * 0.3);
          }
        }
      }
    }
    // Floor slab: a bright ledge over a deep shadow keeps storey rhythm readable at distance.
    ctx.fillStyle = "rgba(255,255,255,0.16)";
    ctx.fillRect(0, top - 2, w, 3);
    ctx.fillStyle = "rgba(0,0,0,0.34)";
    ctx.fillRect(0, top + 1, w, 7);
    hctx.fillStyle = "#b4b4b4";
    hctx.fillRect(0, top - 2, w, 5);
    hctx.fillStyle = "#5c5c5c";
    hctx.fillRect(0, top + 1, w, 7);
    rctx.fillStyle = "#b8b8b8";
    rctx.fillRect(0, top - 2, w, 9);
  }
  const mk = (cv: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const f: Facade = {
    map: mk(c, true),
    emissive: mk(e, true),
    normal: mk(heightToNormal(hm, 2.9), false),
    roughness: mk(ro, false),
    tileW,
    tileH,
    floors,
  };
  cache[key] = f;
  return f;
}

/** Irregular leaf clusters with fine twigs; alpha-cut cards cast dappled shadows. */
export function foliageTexture() {
  if (cache.foliage) return cache.foliage;
  const size = 512;
  const c = mkCanvas(size, size);
  const ctx = c.getContext("2d")!;
  const r = rng(42);
  // Branchlets radiate through the cluster instead of a single solid green disc.
  for (let branch = 0; branch < 30; branch++) {
    const angle = r() * Math.PI * 2;
    const startX = size / 2 + (r() - 0.5) * 90;
    const startY = size / 2 + (r() - 0.5) * 90;
    const length = 100 + r() * 130;
    const endX = startX + Math.cos(angle) * length;
    const endY = startY + Math.sin(angle) * length;
    ctx.strokeStyle = "#424632";
    ctx.lineWidth = 1.5 + r() * 2;
    ctx.beginPath(); ctx.moveTo(startX, startY); ctx.lineTo(endX, endY); ctx.stroke();
    for (let leaf = 0; leaf < 22; leaf++) {
      const along = 0.15 + r() * 0.85;
      const spread = (r() - 0.5) * (35 + 20 * along);
      const x = startX + (endX - startX) * along - Math.sin(angle) * spread;
      const y = startY + (endY - startY) * along + Math.cos(angle) * spread;
      const lengthLeaf = 9 + r() * 12;
      const leafAngle = angle + (r() - 0.5) * 2.2;
      const light = 0.65 + r() * 0.65;
      ctx.fillStyle = `rgb(${Math.round(53 * light)},${Math.round(91 * light)},${Math.round(38 * light)})`;
      ctx.beginPath();
      ctx.ellipse(x, y, lengthLeaf, lengthLeaf * (0.32 + r() * 0.15), leafAngle, 0, Math.PI * 2);
      ctx.fill();
      if (r() > 0.5) {
        ctx.strokeStyle = "rgba(205,210,145,0.22)"; ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(leafAngle) * lengthLeaf * 0.7, y + Math.sin(leafAngle) * lengthLeaf * 0.7); ctx.stroke();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cache.foliage = t;
  return t;
}

/** Tileable bark colour, including horizontal scars for palms and vertical fissures for trees. */
export function barkTexture(palm = false) {
  const key = palm ? "palmBark" : "treeBark";
  if (cache[key]) return cache[key];
  const w = 256, h = 512;
  const c = mkCanvas(w, h), ctx = c.getContext("2d")!;
  const r = rng(palm ? 501 : 502);
  ctx.fillStyle = palm ? "#79674e" : "#51483b";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 1400; i++) {
    const x = r() * w, y = r() * h;
    ctx.fillStyle = r() > 0.5 ? "rgba(220,195,151,0.12)" : "rgba(27,24,18,0.15)";
    ctx.fillRect(x, y, palm ? 2 + r() * 12 : 1 + r() * 3, palm ? 1 + r() * 3 : 4 + r() * 32);
  }
  if (palm) for (let y = 0; y < h; y += 24) {
    ctx.strokeStyle = "rgba(38,30,24,0.38)"; ctx.lineWidth = 2 + r() * 2;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.quadraticCurveTo(w / 2, y + 7, w, y); ctx.stroke();
    ctx.strokeStyle = "rgba(220,195,153,0.22)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, y + 4); ctx.quadraticCurveTo(w / 2, y + 11, w, y + 4); ctx.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cache[key] = t;
  return t;
}

export function roadNormalTexture() {
  if (cache.roadN) return cache.roadN;
  const s = 256;
  const hc = mkCanvas(s, s);
  const ctx = hc.getContext("2d")!;
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, s, s);
  const r = rng(13);
  const img = ctx.getImageData(0, 0, s, s);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = 128 + (r() - 0.5) * 90;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = n;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(heightToNormal(hc, 0.6));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  cache.roadN = t;
  return t;
}

export function frondTexture() {
  if (cache.frond) return cache.frond;
  const w = 512, h = 256;
  const c = mkCanvas(w, h);
  const ctx = c.getContext("2d")!;
  const r = rng(5);
  // Individual tapered leaflets leave irregular gaps instead of a flat green slab.
  for (let i = 0; i < 48; i++) {
    const t = (i + 0.5) / 48;
    const x = 12 + t * (w - 48);
    const envelope = Math.pow(Math.sin(Math.PI * t), 0.65);
    for (const dir of [-1, 1]) {
      const length = (18 + 92 * envelope) * (0.9 + r() * 0.2);
      const sweep = 15 + 22 * t + r() * 8;
      const width = 3 + 3 * envelope + r() * 2;
      const shade = 0.75 + r() * 0.5;
      ctx.fillStyle = `rgb(${Math.round(54 * shade)},${Math.round(112 * shade)},${Math.round(43 * shade)})`;
      ctx.beginPath();
      ctx.moveTo(x - width, h / 2);
      ctx.quadraticCurveTo(x + sweep * 0.4 - width, h / 2 + dir * length * 0.65, x + sweep, h / 2 + dir * length);
      ctx.quadraticCurveTo(x + sweep * 0.6 + width, h / 2 + dir * length * 0.48, x + width, h / 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(181,185,95,0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, h / 2); ctx.lineTo(x + sweep * 0.85, h / 2 + dir * length * 0.85); ctx.stroke();
    }
  }
  const sg = ctx.createLinearGradient(0, 0, w, 0);
  sg.addColorStop(0, "#8a7a3e");
  sg.addColorStop(1, "#5c6a2a");
  ctx.strokeStyle = sg;
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w - 6, h / 2); ctx.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cache.frond = t;
  return t;
}

export function billboardTexture(lines: string[], bg = "#f3efe6", fg = "#c62828") {
  const key = "bb:" + JSON.stringify([lines, bg, fg]);
  if (cache[key]) return cache[key];
  const w = 512,
    h = 256;
  const c = mkCanvas(w, h);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((l, i) => {
    ctx.font = `bold ${i === 0 ? 96 : 54}px Impact, Arial Black, sans-serif`;
    ctx.fillText(l, w / 2, h * ((i + 1) / (lines.length + 1)), w - 24);
  });
  // weathering
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(60,40,20,0.35)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cache[key] = t;
  return t;
}

export function contactShadowTexture() {
  if (cache.contact) return cache.contact;
  const s = 128;
  const c = mkCanvas(s, s);
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(s / 2, s / 2, s * 0.1, s / 2, s / 2, s / 2);
  g.addColorStop(0, "rgba(0,0,0,0.85)");
  g.addColorStop(0.6, "rgba(0,0,0,0.4)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  cache.contact = t;
  return t;
}

export function skyGradientTexture() {
  if (cache.skyGrad) return cache.skyGrad;
  const c = mkCanvas(4, 256);
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "#2d4f8a");
  g.addColorStop(0.42, "#7fa7d6");
  g.addColorStop(0.5, "#f2b27c");
  g.addColorStop(0.55, "#d98b5a");
  g.addColorStop(1, "#3a2f28");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  cache.skyGrad = t;
  return t;
}
