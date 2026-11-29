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
    const n = (r() - 0.5) * 30;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
  ctx.strokeStyle = "rgba(60,55,50,0.55)";
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, size - 3, size - 3);
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();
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
    const n = (r() - 0.5) * 22;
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
        // recess in height map
        hctx.fillStyle = "#404040";
        hctx.fillRect(px - 4, py - 4, ww + 8, wh + 8);
        // sill
        hctx.fillStyle = "#c8c8c8";
        hctx.fillRect(px - 8, py + wh + 4, ww + 16, 8);
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.fillRect(px - 8, py + wh + 4, ww + 16, 8);
        // A dark reveal and a lighter frame give the glass depth even at a distance.
        ctx.fillStyle = "rgba(20,24,27,0.35)";
        ctx.fillRect(px - 8, py - 8, ww + 16, wh + 16);
        ctx.fillStyle = st.frame;
        ctx.fillRect(px - 4, py - 4, ww + 8, wh + 8);
        const lit = r() < st.litChance;
        const g = ctx.createLinearGradient(px, py, px + ww, py + wh);
        g.addColorStop(0, "#4d5d6e");
        g.addColorStop(0.5, st.glass);
        g.addColorStop(1, "#3a4855");
        ctx.fillStyle = g;
        ctx.fillRect(px, py, ww, wh);
        rctx.fillStyle = "#303030";
        rctx.fillRect(px, py, ww, wh);
        // Curtains and blinds vary by window; subtle diagonal reflection suggests sky.
        if (r() < 0.4) {
          const blindHeight = wh * (0.25 + r() * 0.55);
          ctx.fillStyle = "rgba(198,194,181,0.38)";
          ctx.fillRect(px, py, ww, blindHeight);
          ctx.fillStyle = "rgba(45,54,57,0.16)";
          for (let y = py + 4; y < py + blindHeight; y += 7) ctx.fillRect(px, y, ww, 1);
        }
        {
          ctx.save();
          ctx.beginPath(); ctx.rect(px, py, ww, wh); ctx.clip();
          ctx.fillStyle = "rgba(190,217,224,0.12)";
          ctx.beginPath(); ctx.moveTo(px - 5, py + wh * 0.2); ctx.lineTo(px + ww, py - 6);
          ctx.lineTo(px + ww, py + wh * 0.15); ctx.lineTo(px - 5, py + wh * 0.42); ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = "rgba(220,211,195,0.36)";
        ctx.fillRect(px - 4, py - 4, ww + 8, 2);
        ctx.fillStyle = st.frame;
        ctx.fillRect(px + ww / 2 - 2, py, 4, wh);
        if (pattern.horizontalFrame) ctx.fillRect(px, py + wh * 0.45, ww, 3);
        if (lit) {
          ectx.fillStyle = `rgba(255,${180 + r() * 40},${110 + r() * 50},${0.7 + r() * 0.3})`;
          ectx.fillRect(px, py, ww, wh);
        }
      }
    }
    // floor slab / cornice line
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.fillRect(0, top, w, 4);
    hctx.fillStyle = "#a8a8a8";
    hctx.fillRect(0, top, w, 6);
  }
  const mk = (cv: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const f: Facade = {
    map: mk(c, true),
    emissive: mk(e, true),
    normal: mk(heightToNormal(hm, 2.2), false),
    roughness: mk(ro, false),
    tileW,
    tileH,
    floors,
  };
  cache[key] = f;
  return f;
}

/** Irregular leaf clusters with fine twigs; alpha-cut cards cast dappled shadows. */
/**
 * A leaf cluster wrapped around a crown blob.
 *
 * It used to be painted straight onto a transparent canvas, and the crown drew it
 * without an alpha test. Every pixel the brush did not reach stayed black, so a
 * crown was a black sphere with green smudges on it -- the "charred tree" from the
 * screenshots. The opaque undercoat below guarantees there is nothing black to
 * show through: gaps between leaves read as darker foliage and sky light, not as
 * holes. The canopy shader adds the sky showing through.
 */
export function foliageTexture() {
  if (cache.foliage) return cache.foliage;
  const size = 512;
  const c = mkCanvas(size, size);
  const ctx = c.getContext("2d")!;
  const r = rng(42);
  ctx.fillStyle = "#4b5c34";
  ctx.fillRect(0, 0, size, size);
  // Uneven undercoat so the base is never a flat colour between leaves.
  for (let blob = 0; blob < 90; blob++) {
    const x = r() * size, y = r() * size;
    const radius = 26 + r() * 70;
    const light = 0.62 + r() * 0.5;
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, `rgba(${Math.round(70 * light)},${Math.round(96 * light)},${Math.round(44 * light)},0.55)`);
    g.addColorStop(1, "rgba(60,80,40,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
  }
  // Branchlets radiate through the cluster instead of a single solid green disc.
  for (let branch = 0; branch < 30; branch++) {
    const angle = r() * Math.PI * 2;
    const startX = size / 2 + (r() - 0.5) * 90;
    const startY = size / 2 + (r() - 0.5) * 90;
    const length = 100 + r() * 130;
    const endX = startX + Math.cos(angle) * length;
    const endY = startY + Math.sin(angle) * length;
    ctx.strokeStyle = "rgba(66,70,50,0.85)";
    ctx.lineWidth = 1.5 + r() * 2;
    ctx.beginPath(); ctx.moveTo(startX, startY); ctx.lineTo(endX, endY); ctx.stroke();
    for (let leaf = 0; leaf < 22; leaf++) {
      const along = 0.15 + r() * 0.85;
      const spread = (r() - 0.5) * (35 + 20 * along);
      const x = startX + (endX - startX) * along - Math.sin(angle) * spread;
      const y = startY + (endY - startY) * along + Math.cos(angle) * spread;
      const lengthLeaf = 9 + r() * 12;
      const leafAngle = angle + (r() - 0.5) * 2.2;
      // Greatly varied leaf luminance, so the canopy has a readable texture from
      // thirty metres instead of one flat tone.
      const light = 0.55 + r() * 0.95;
      ctx.fillStyle = `rgb(${Math.round(70 * light)},${Math.round(108 * light)},${Math.round(48 * light)})`;
      ctx.beginPath();
      ctx.ellipse(x, y, lengthLeaf, lengthLeaf * (0.32 + r() * 0.15), leafAngle, 0, Math.PI * 2);
      ctx.fill();
      if (r() > 0.55) {
        ctx.strokeStyle = "rgba(214,220,158,0.30)"; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(leafAngle) * lengthLeaf * 0.7, y + Math.sin(leafAngle) * lengthLeaf * 0.7); ctx.stroke();
      }
    }
  }
  // Sun-flecked highlights across the outer crown.
  for (let i = 0; i < 130; i++) {
    const x = r() * size, y = r() * size;
    ctx.fillStyle = `rgba(196,206,132,${0.05 + r() * 0.16})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 2 + r() * 7, 1 + r() * 4, r() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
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

/**
 * Soft shadow under a car. The old one was a circular gradient painted on a square
 * canvas, which left a visible square of dark tint around a car on a bright road;
 * this is an elongated pool that follows the body, with a darker core under the
 * sills and a long soft falloff ahead and behind.
 */
export function contactShadowTexture() {
  if (cache.contact) return cache.contact;
  const w = 128, h = 256;
  const c = mkCanvas(w, h);
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, w, h);
  // Body-following core: one circular gradient, stretched along the car's length.
  // Drawn in a local space centred on the canvas, or the stretch would pull the
  // pool off the middle and leave a bright band at one end.
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(1, h / w);
  const radius = w / 2;
  const core = ctx.createRadialGradient(0, 0, 4, 0, 0, radius);
  core.addColorStop(0, "rgba(0,0,0,0.92)");
  core.addColorStop(0.55, "rgba(0,0,0,0.72)");
  core.addColorStop(0.85, "rgba(0,0,0,0.28)");
  core.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // A band under the sills: real contact is darkest along the wheels, not at the
  // centre of a symmetric pool.
  const sills = ctx.createLinearGradient(0, 0, w, 0);
  sills.addColorStop(0, "rgba(0,0,0,0)");
  sills.addColorStop(0.5, "rgba(0,0,0,0.35)");
  sills.addColorStop(1, "rgba(0,0,0,0)");
  ctx.save();
  ctx.globalCompositeOperation = "source-atop";
  ctx.fillStyle = sills;
  ctx.fillRect(0, h * 0.18, w, h * 0.64);
  ctx.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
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

/**
 * Landmarks used to be plain painted boxes: a coloured slab up to fifty metres
 * tall with no opening anywhere, which is what "bald facade" means from the
 * road. They are single large volumes, so the window grid has to be painted for
 * them: three kinds, each tiled in metres so the storey height matches the shop
 * blocks. A glass hall gets a curtain wall instead of punched stone openings.
 */
export type MonumentKind = "tower" | "hall" | "clock";

interface MonumentStyle {
  wall: string;
  trim: string;
  glass: string;
  /** Curtain wall: floor-to-ceiling glazing with slim mullions. */
  curtain: boolean;
  tileW: number;
  /** Metres per texture repeat. */
  tileH: number;
  /** Storeys inside one repeat; tileH / storeys is the storey height. */
  storeys: number;
  bays: number;
  /** Window width and height as a share of the bay and the storey. */
  window: readonly [number, number];
}

const MONUMENT_STYLES: Record<MonumentKind, MonumentStyle> = {
  // One storey is 3.6 m on every kind, so a landmark keeps the same floor rhythm
  // as the shop blocks instead of squashing four floors into a seven-metre tower.
  tower: { wall: "#cdbda2", trim: "#b09a7f", glass: "#33454f", curtain: false, tileW: 12, tileH: 3.6 * 4, storeys: 4, bays: 3, window: [0.36, 0.68] },
  hall: { wall: "#2f4a55", trim: "#4d6a74", glass: "#2b4a57", curtain: true, tileW: 10.8, tileH: 3.6 * 3, storeys: 3, bays: 4, window: [0.86, 0.9] },
  clock: { wall: "#cdbfa6", trim: "#ab967c", glass: "#3a4a54", curtain: false, tileW: 4.4, tileH: 3.6 * 2, storeys: 2, bays: 1, window: [0.34, 0.62] },
};

export function monumentFacade(kind: MonumentKind): Facade {
  const key = `monument:${kind}`;
  if (cache[key]) return cache[key];
  const style = MONUMENT_STYLES[kind];
  const storeys = style.storeys;
  const w = 512;
  const h = 512;
  const c = mkCanvas(w, h);
  const e = mkCanvas(w, h);
  const hm = mkCanvas(w, h);
  const ro = mkCanvas(w, h);
  const ctx = c.getContext("2d")!;
  const ectx = e.getContext("2d")!;
  const hctx = hm.getContext("2d")!;
  const rctx = ro.getContext("2d")!;
  const r = rng(kind === "tower" ? 613 : kind === "hall" ? 617 : 619);
  const floorH = h / storeys;

  ctx.fillStyle = style.wall;
  ctx.fillRect(0, 0, w, h);
  hctx.fillStyle = "#808080";
  hctx.fillRect(0, 0, w, h);
  rctx.fillStyle = style.curtain ? "#4a4a4a" : "#d4d4d4";
  rctx.fillRect(0, 0, w, h);
  ectx.fillStyle = "#000";
  ectx.fillRect(0, 0, w, h);

  // Ashlar courses; a curtain wall gets regular panel joints instead.
  ctx.strokeStyle = "rgba(74,62,48,0.15)";
  ctx.lineWidth = 2;
  if (style.curtain) {
    for (let y = 0; y <= h; y += floorH / 2) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    for (let x = 0; x <= w; x += w / 6) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
  } else {
    const courses = 12;
    for (let row = 0; row < courses; row++) {
      const y = row * h / courses;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      for (let column = -1; column <= 4; column++) {
        const x = (column + (row % 2) * 0.5) * w / 4;
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + h / courses);
      }
      ctx.stroke();
    }
  }
  // Vertical grime streaks, stronger on the plain masonry.
  for (let i = 0; i < (style.curtain ? 8 : 16); i++) {
    const x = r() * w;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(50,40,28,0)");
    g.addColorStop(1, `rgba(50,40,28,${0.05 + r() * (style.curtain ? 0.05 : 0.1)})`);
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 5 + r() * 14, h);
  }

  const bayW = w / style.bays;
  for (let f = 0; f < storeys; f++) {
    const top = h - (f + 1) * floorH;
    const ww = bayW * style.window[0];
    const wh = floorH * style.window[1];
    const py = top + (floorH - wh) * 0.5;
    for (let b = 0; b < style.bays; b++) {
      const px = b * bayW + (bayW - ww) / 2;
      if (style.curtain) {
        // Curtain wall: a continuous panel between slim mullions, no stone reveal.
        hctx.fillStyle = "#5a5a5a";
        hctx.fillRect(px, py - floorH * 0.02, ww, wh + floorH * 0.04);
        const g = ctx.createLinearGradient(px, py, px + ww, py + wh);
        g.addColorStop(0, "#4b6a78");
        g.addColorStop(0.5, style.glass);
        g.addColorStop(1, "#1d3138");
        ctx.fillStyle = g;
        ctx.fillRect(px, py - floorH * 0.02, ww, wh + floorH * 0.04);
        rctx.fillStyle = "#232323";
        rctx.fillRect(px, py, ww, wh);
        ctx.fillStyle = style.trim;
        ctx.fillRect(px - 3, py - floorH * 0.02, 6, wh + floorH * 0.04);
        if (r() < 0.3) {
          const g2 = ctx.createLinearGradient(px, py, px + ww, py + wh);
          g2.addColorStop(0, "rgba(214,236,240,0.22)");
          g2.addColorStop(0.5, "rgba(214,236,240,0)");
          ctx.fillStyle = g2;
          ctx.fillRect(px, py, ww, wh);
        }
        if (r() < 0.22) {
          ectx.fillStyle = `rgba(255,${190 + r() * 30},${128 + r() * 40},${0.5 + r() * 0.3})`;
          ectx.fillRect(px, py, ww, wh);
        }
        continue;
      }
      // Punched opening: sunk into the stone, with a lighter lintel and sill.
      hctx.fillStyle = "#3c3c3c";
      hctx.fillRect(px - 6, py - 6, ww + 12, wh + 12);
      ctx.fillStyle = "rgba(26,22,18,0.42)";
      ctx.fillRect(px - 7, py - 7, ww + 14, wh + 14);
      hctx.fillStyle = "#cccccc";
      hctx.fillRect(px - 9, py + wh + 6, ww + 18, 7);
      const g = ctx.createLinearGradient(px, py, px + ww, py + wh);
      g.addColorStop(0, "#55697a");
      g.addColorStop(0.55, style.glass);
      g.addColorStop(1, "#2b3a45");
      ctx.fillStyle = g;
      ctx.fillRect(px, py, ww, wh);
      rctx.fillStyle = "#2e2e2e";
      rctx.fillRect(px, py, ww, wh);
      ctx.strokeStyle = style.trim;
      ctx.lineWidth = 5;
      ctx.strokeRect(px, py, ww, wh);
      ctx.fillStyle = style.trim;
      ctx.fillRect(px + ww / 2 - 2, py, 4, wh);
      ctx.fillRect(px, py + wh * 0.42, ww, 3);
      ctx.fillStyle = "rgba(232,240,240,0.10)";
      ctx.beginPath();
      ctx.moveTo(px, py + wh * 0.8);
      ctx.lineTo(px + ww, py + wh * 0.3);
      ctx.lineTo(px + ww, py + wh * 0.46);
      ctx.lineTo(px, py + wh * 0.96);
      ctx.fill();
      if (r() < 0.34) {
        ectx.fillStyle = `rgba(255,${186 + r() * 34},${120 + r() * 40},${0.65 + r() * 0.3})`;
        ectx.fillRect(px, py, ww, wh);
      }
    }
    // Storey band, kept inside the tile so it never doubles into the next floor.
    ctx.fillStyle = "rgba(58,48,38,0.16)";
    ctx.fillRect(0, top + floorH - 4, w, 4);
    hctx.fillStyle = "#b0b0b0";
    hctx.fillRect(0, top + floorH - 6, w, 6);
  }

  const mk = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const facade: Facade = {
    map: mk(c, true),
    emissive: mk(e, true),
    normal: mk(heightToNormal(hm, 2.4), false),
    roughness: mk(ro, false),
    tileW: style.tileW,
    tileH: style.tileH,
    floors: storeys,
  };
  cache[key] = facade;
  return facade;
}
