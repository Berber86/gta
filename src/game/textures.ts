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
  ctx.fillStyle = "#303236";
  ctx.fillRect(0, 0, size, size);
  const img = ctx.getImageData(0, 0, size, size);
  const r = rng(7);
  // A low-contrast, multi-scale base keeps the road from reading as a flat tile.
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const broad = Math.sin(x * 0.026 + Math.sin(y * 0.013) * 2.3) * 4 + Math.sin(y * 0.018 + x * 0.009) * 3;
      const grain = (r() - 0.5) * 30 + broad;
      img.data[i] = 48 + grain;
      img.data[i + 1] = 50 + grain;
      img.data[i + 2] = 54 + grain;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Scuffed repair seams and worn aggregate. The irregular patches are intentionally subtle;
  // their highlights only appear when the low sun catches the wet road.
  for (let i = 0; i < 34; i++) {
    const x = r() * size;
    const y = r() * size;
    const rx = 20 + r() * 78;
    const ry = 8 + r() * 34;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((r() - 0.5) * 0.18);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, `rgba(${24 + r() * 10},${26 + r() * 10},${30 + r() * 12},${0.16 + r() * 0.12})`);
    g.addColorStop(0.65, `rgba(70,72,76,${0.04 + r() * 0.08})`);
    g.addColorStop(1, "rgba(45,47,51,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Fine, irregular mineral flecks: a restrained scale so the texture stays natural at distance.
  for (let i = 0; i < 6200; i++) {
    const x = r() * size;
    const y = r() * size;
    const light = r() > 0.48;
    const a = 0.04 + r() * 0.12;
    ctx.fillStyle = light ? `rgba(186,177,158,${a})` : `rgba(8,10,13,${a})`;
    ctx.fillRect(x, y, 0.5 + r() * 1.4, 0.5 + r() * 1.1);
  }

  // Long wheel scuffs and hairline cracks follow the direction of travel.
  for (let i = 0; i < 16; i++) {
    const x = 80 + r() * (size - 160);
    const y = r() * size;
    const len = 40 + r() * 150;
    const g = ctx.createLinearGradient(x, y, x, y + len);
    g.addColorStop(0, "rgba(9,11,14,0)");
    g.addColorStop(0.25, `rgba(12,14,17,${0.08 + r() * 0.12})`);
    g.addColorStop(0.75, `rgba(12,14,17,${0.06 + r() * 0.1})`);
    g.addColorStop(1, "rgba(9,11,14,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y + len / 2, 2 + r() * 5, len / 2, (r() - 0.5) * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(13,14,16,0.42)";
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 10; i++) {
    ctx.beginPath();
    let x = r() * size;
    let y = r() * size;
    ctx.moveTo(x, y);
    for (let k = 0; k < 9; k++) {
      x += (r() - 0.5) * 30;
      y += (r() - 0.5) * 36;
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

/** Grayscale roughness breakup: dark areas are smooth, rain-polished asphalt. */
export function roadRoughnessTexture() {
  if (cache.roadRoughness) return cache.roadRoughness;
  const size = 512;
  const c = mkCanvas(size, size);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#d8d8d8";
  ctx.fillRect(0, 0, size, size);
  const r = rng(131);
  for (let i = 0; i < 58; i++) {
    const x = r() * size;
    const y = r() * size;
    const rx = 20 + r() * 74;
    const ry = 8 + r() * 32;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((r() - 0.5) * 0.22);
    ctx.scale(1, ry / rx);
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    gradient.addColorStop(0, `rgba(12,18,24,${0.55 + r() * 0.3})`);
    gradient.addColorStop(0.52, `rgba(40,46,52,${0.3 + r() * 0.24})`);
    gradient.addColorStop(1, "rgba(180,180,180,0)");
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  cache.roadRoughness = t;
  return t;
}

/** Feathered puddle decal used sparingly on the lane surface. */
export function puddleTexture() {
  if (cache.puddle) return cache.puddle;
  const size = 128;
  const c = mkCanvas(size, size);
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  g.addColorStop(0, "rgba(110,132,153,0.52)");
  g.addColorStop(0.55, "rgba(73,95,117,0.36)");
  g.addColorStop(0.84, "rgba(45,62,82,0.18)");
  g.addColorStop(1, "rgba(30,42,58,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(64, 64, 62, 25, -0.04, 0, Math.PI * 2);
  ctx.fill();
  const shine = ctx.createLinearGradient(28, 40, 104, 90);
  shine.addColorStop(0, "rgba(255,226,190,0)");
  shine.addColorStop(0.46, "rgba(255,231,205,0.14)");
  shine.addColorStop(0.54, "rgba(255,255,255,0.08)");
  shine.addColorStop(1, "rgba(255,226,190,0)");
  ctx.fillStyle = shine;
  ctx.fillRect(8, 28, 112, 72);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cache.puddle = t;
  return t;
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
  // tile = 2 window bays (7.2 m) wide x 4 floors (12.8 m) tall; ground floor is a storefront
  const floors = 4;
  const bays = 2;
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
    const top = h - (f + 1) * floorH; // floor 0 = bottom (storefront)
    if (f === 0) {
      // storefront: big glass, door, awning band
      const gx = 18,
        gy = top + floorH * 0.22,
        gw = w - 36,
        gh = floorH * 0.72;
      ctx.fillStyle = st.frame;
      ctx.fillRect(gx - 6, gy - 6, gw + 12, gh + 12);
      hctx.fillStyle = "#505050";
      hctx.fillRect(gx, gy, gw, gh);
      const gg = ctx.createLinearGradient(gx, gy, gx + gw, gy + gh);
      gg.addColorStop(0, "#3b4a58");
      gg.addColorStop(0.45, "#1c242c");
      gg.addColorStop(0.5, "#4e5f70");
      gg.addColorStop(1, "#1a2229");
      ctx.fillStyle = gg;
      ctx.fillRect(gx, gy, gw, gh);
      rctx.fillStyle = "#202020";
      rctx.fillRect(gx, gy, gw, gh);
      // mullions + door
      ctx.fillStyle = st.frame;
      for (let k = 1; k < 4; k++) ctx.fillRect(gx + (gw / 4) * k - 3, gy, 6, gh);
      ctx.fillRect(gx + gw * 0.5 - 40, gy + gh * 0.35, 80, 6);
      // interior warm light
      const lit = r() < 0.6;
      if (lit) {
        ectx.fillStyle = "rgba(255,190,120,0.55)";
        ectx.fillRect(gx + gw * 0.25, gy + gh * 0.2, gw * 0.5, gh * 0.6);
      }
      // awning band
      const awn = ["#8b2d2d", "#2d5a3b", "#2b3f6b", "#6b5a2b"][Math.floor(r() * 4)];
      ctx.fillStyle = awn;
      ctx.fillRect(0, top + floorH * 0.08, w, floorH * 0.12);
      hctx.fillStyle = "#b0b0b0";
      hctx.fillRect(0, top + floorH * 0.08, w, floorH * 0.12);
      ctx.fillStyle = "rgba(255,255,255,0.1)";
      for (let x = 0; x < w; x += 40) ctx.fillRect(x, top + floorH * 0.08, 20, floorH * 0.12);
      continue;
    }
    for (let b = 0; b < bays; b++) {
      for (let s = 0; s < 2; s++) {
        // two windows per bay
        const ww = bayW * 0.3,
          wh = floorH * 0.5;
        const px = b * bayW + bayW * (0.12 + s * 0.46),
          py = top + floorH * 0.26;
        // recess in height map
        hctx.fillStyle = "#404040";
        hctx.fillRect(px - 4, py - 4, ww + 8, wh + 8);
        // sill
        hctx.fillStyle = "#c8c8c8";
        hctx.fillRect(px - 8, py + wh + 4, ww + 16, 8);
        ctx.fillStyle = "rgba(0,0,0,0.25)";
        ctx.fillRect(px - 8, py + wh + 4, ww + 16, 8);
        ctx.fillStyle = st.frame;
        ctx.fillRect(px - 4, py - 4, ww + 8, wh + 8);
        const lit = r() < st.litChance;
        const g = ctx.createLinearGradient(px, py, px + ww, py + wh);
        g.addColorStop(0, lit ? "#ffe0b0" : "#4d5d6e");
        g.addColorStop(0.5, lit ? "#f0c080" : st.glass);
        g.addColorStop(1, lit ? "#ffd090" : "#3a4855");
        ctx.fillStyle = g;
        ctx.fillRect(px, py, ww, wh);
        rctx.fillStyle = "#303030";
        rctx.fillRect(px, py, ww, wh);
        // curtains / blinds in some
        if (!lit && r() < 0.4) {
          ctx.fillStyle = "rgba(220,210,190,0.55)";
          ctx.fillRect(px, py, ww, wh * (0.3 + r() * 0.5));
        }
        ctx.fillStyle = st.frame;
        ctx.fillRect(px + ww / 2 - 2, py, 4, wh);
        ctx.fillRect(px, py + wh * 0.45, ww, 3);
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

/** Leafy canopy card texture (alpha) */
export function foliageTexture() {
  if (cache.foliage) return cache.foliage;
  const s = 256;
  const c = mkCanvas(s, s);
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, s, s);
  const r = rng(42);
  for (let i = 0; i < 420; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.pow(r(), 0.6) * s * 0.46;
    const x = s / 2 + Math.cos(a) * d,
      y = s / 2 + Math.sin(a) * d;
    const sz = 5 + r() * 9;
    const shade = 0.55 + r() * 0.55;
    ctx.fillStyle = `rgb(${Math.round(38 * shade)},${Math.round(92 * shade)},${Math.round(32 * shade)})`;
    ctx.beginPath();
    ctx.ellipse(x, y, sz, sz * 0.6, a, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cache.foliage = t;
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
  const w = 256,
    h = 128;
  const c = mkCanvas(w, h);
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, w, h);
  const r = rng(5);
  // leaflets: dense, slightly drooping, varying greens
  for (let i = 0; i < 60; i++) {
    const t = i / 60;
    const x = 8 + t * (w - 24);
    const len = 22 + Math.sin(Math.pow(t, 0.8) * Math.PI) * 38;
    const shade = 0.6 + r() * 0.6;
    ctx.strokeStyle = `rgb(${Math.round(50 * shade)},${Math.round(110 * shade)},${Math.round(40 * shade)})`;
    ctx.lineWidth = 4.5 + r() * 2.5;
    ctx.lineCap = "round";
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x, h / 2);
      ctx.quadraticCurveTo(x + 10 + t * 8, h / 2 + dir * len * 0.55, x + 16 + t * 14, h / 2 + dir * len);
      ctx.stroke();
    }
  }
  // stem
  const sg = ctx.createLinearGradient(0, 0, w, 0);
  sg.addColorStop(0, "#8a7a3e");
  sg.addColorStop(1, "#5c6a2a");
  ctx.strokeStyle = sg;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w - 6, h / 2);
  ctx.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cache.frond = t;
  return t;
}

export function billboardTexture(lines: string[], bg = "#f3efe6", fg = "#c62828") {
  const key = `bb|${bg}|${fg}|${lines.join("|")}`;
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
    ctx.fillText(l, w / 2, h * ((i + 1) / (lines.length + 1)));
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

/** Small, emissive-leaning storefront sign texture with painted metal trim. */
export function shopSignTexture(name: string, accent = "#e8b35a") {
  const key = `shop|${name}|${accent}`;
  if (cache[key]) return cache[key];
  const w = 512;
  const h = 128;
  const c = mkCanvas(w, h);
  const ctx = c.getContext("2d")!;
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#26303a");
  bg.addColorStop(0.5, "#111820");
  bg.addColorStop(1, "#080d12");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 9, h);
  ctx.fillRect(w - 9, 0, 9, h);
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fillRect(9, 8, w - 18, 2);
  ctx.strokeStyle = "rgba(255,255,255,0.16)";
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 10, w - 20, h - 20);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(255,197,121,0.45)";
  ctx.shadowBlur = 8;
  ctx.fillStyle = "#f4ead7";
  ctx.font = `700 ${name.length > 15 ? 42 : 52}px Arial, sans-serif`;
  ctx.fillText(name.toUpperCase(), w / 2, 65, w - 42);
  ctx.shadowBlur = 0;
  ctx.fillStyle = accent;
  ctx.fillRect(w * 0.38, 105, w * 0.24, 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cache[key] = t;
  return t;
}

/** Striped canvas awning fabric. */
export function awningTexture(variant: number) {
  const key = `awning|${variant}`;
  if (cache[key]) return cache[key];
  const colors = ["#8f3228", "#35674e", "#304c77", "#a77a38", "#6c4c79", "#c5d0cc"];
  const accent = colors[variant % colors.length];
  const c = mkCanvas(256, 64);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#e6ddcd";
  ctx.fillRect(0, 0, 256, 64);
  for (let x = 0; x < 256; x += 32) {
    ctx.fillStyle = accent;
    ctx.fillRect(x, 0, 16, 64);
  }
  ctx.fillStyle = "rgba(0,0,0,0.14)";
  ctx.fillRect(0, 56, 256, 8);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  for (let x = 0; x < 256; x += 32) ctx.fillRect(x + 2, 0, 2, 54);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cache[key] = t;
  return t;
}

export function licensePlateTexture() {
  if (cache.plate) return cache.plate;
  const c = mkCanvas(256, 96);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#e6e5dc";
  ctx.fillRect(0, 0, 256, 96);
  ctx.fillStyle = "#14355f";
  ctx.fillRect(0, 0, 256, 19);
  ctx.fillStyle = "#f6f2df";
  ctx.font = "bold 12px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("SAN ANDREAS  ·  SUNSET", 128, 10);
  ctx.fillStyle = "#171c20";
  ctx.font = "bold 45px monospace";
  ctx.fillText("8LWX420", 128, 59);
  ctx.fillStyle = "#c9a74d";
  ctx.fillRect(16, 80, 224, 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  cache.plate = t;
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
