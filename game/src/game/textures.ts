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

/* ------------------------------------------------------- shared helpers */

/** per-pixel fine grain */
function grain(ctx: CanvasRenderingContext2D, w: number, h: number, amount: number, r: () => number) {
  const img = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * amount;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
}

/** large soft tonal blotches */
function blotches(ctx: CanvasRenderingContext2D, w: number, h: number, count: number, r: () => number, dark: string, light: string) {
  for (let i = 0; i < count; i++) {
    const x = r() * w,
      y = r() * h,
      rad = 30 + r() * Math.min(w, h) * 0.36;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const c = r() < 0.5 ? dark : light;
    g.addColorStop(0, c);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}

/** meandering crack polyline */
function crack(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, angle: number, width: number, r: () => number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x, y);
  let cx = x,
    cy = y,
    a = angle;
  const steps = Math.max(4, Math.floor(len / 12));
  for (let i = 0; i < steps; i++) {
    a += (r() - 0.5) * 0.9;
    cx += Math.cos(a) * (len / steps);
    cy += Math.sin(a) * (len / steps);
    ctx.lineTo(cx, cy);
    if (r() < 0.18) {
      // branch
      ctx.moveTo(cx, cy);
      const ba = a + (r() - 0.5) * 2.2;
      ctx.lineTo(cx + Math.cos(ba) * (10 + r() * 26), cy + Math.sin(ba) * (10 + r() * 26));
      ctx.moveTo(cx, cy);
    }
  }
  ctx.stroke();
}

/** Sobel-filter a height canvas into a tangent-space normal map */
function heightToNormal(height: HTMLCanvasElement, strength = 2.5) {
    const w = height.width,
    h = height.height;
  const src = height.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  const out = mkCanvas(w, h);
  const octx = out.getContext("2d", { willReadFrequently: true })!;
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

function tex(cv: HTMLCanvasElement, srgb: boolean, aniso = 8) {
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

/* ---------------------------------------------------------------- asphalt */

export interface Asphalt {
  map: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
}

export function asphaltTexture() {
    if (cache.asphalt) return cache.asphalt.map as THREE.CanvasTexture;
  const size = 1024;
  const c = mkCanvas(size, size);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const r = rng(7);
  ctx.fillStyle = "#3b3c41";
  ctx.fillRect(0, 0, size, size);
  // tonal patches of old resurfacing
  blotches(ctx, size, size, 46, r, "rgba(24,25,30,0.20)", "rgba(92,94,102,0.16)");
  grain(ctx, size, size, 30, r);
  // aggregate stones
  for (let i = 0; i < 9000; i++) {
    const x = r() * size,
      y = r() * size,
      s = 0.6 + r() * 2.1;
    const v = 30 + r() * 110;
    ctx.fillStyle = `rgba(${v},${v},${v + 4},${0.12 + r() * 0.25})`;
    ctx.fillRect(x, y, s, s);
  }
  // repair patches (rounded rectangles, slightly different tone + seam outline)
  for (let i = 0; i < 7; i++) {
    const x = r() * size,
      y = r() * size,
      w = 90 + r() * 260,
      h = 70 + r() * 200;
    const tone = r() < 0.5 ? "rgba(22,22,26,0.30)" : "rgba(88,88,94,0.18)";
    ctx.fillStyle = tone;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 26);
    ctx.fill();
    ctx.strokeStyle = "rgba(12,12,15,0.55)";
    ctx.lineWidth = 3.5;
    ctx.stroke();
  }
  // tar seams (crack sealant snakes)
  for (let i = 0; i < 10; i++) {
    crack(ctx, r() * size, r() * size, 160 + r() * 340, r() * Math.PI * 2, 6 + r() * 5, r, "rgba(14,14,17,0.5)");
  }
  // fine cracks
  for (let i = 0; i < 22; i++) {
    crack(ctx, r() * size, r() * size, 60 + r() * 170, r() * Math.PI * 2, 1.4 + r() * 1.6, r, "rgba(16,16,20,0.55)");
  }
  // oil / fluid stains
  for (let i = 0; i < 12; i++) {
    const x = r() * size,
      y = r() * size,
      rad = 18 + r() * 85;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, "rgba(10,10,14,0.34)");
    g.addColorStop(0.7, "rgba(14,12,16,0.16)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // pale sun-bleached wear streaks along travel direction
  for (let i = 0; i < 8; i++) {
    const x = r() * size;
    const g = ctx.createLinearGradient(x - 40, 0, x + 40, 0);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.5, `rgba(210,208,200,${0.05 + r() * 0.06})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - 40, 0, 80, size);
  }

  // roughness: matte base, glossy repairs & wheel-polished bands
  const rs = 512;
  const rc = mkCanvas(rs, rs);
  const rctx = rc.getContext("2d", { willReadFrequently: true })!;
  const rr = rng(71);
  rctx.fillStyle = "#c6c6c6"; // rough = light
  rctx.fillRect(0, 0, rs, rs);
  blotches(rctx, rs, rs, 30, rr, "rgba(235,235,235,0.25)", "rgba(140,140,140,0.3)");
  // smoother (darker) wheel tracks
  for (const cx of [rs * 0.28, rs * 0.72]) {
    const g = rctx.createLinearGradient(cx - 60, 0, cx + 60, 0);
    g.addColorStop(0, "rgba(120,120,120,0)");
    g.addColorStop(0.5, "rgba(120,120,120,0.5)");
    g.addColorStop(1, "rgba(120,120,120,0)");
    rctx.fillStyle = g;
    rctx.fillRect(cx - 60, 0, 120, rs);
  }
  grain(rctx, rs, rs, 22, rr);

  // normal: aggregate + cracks + seams
  const ns = 512;
  const nc = mkCanvas(ns, ns);
  const nctx = nc.getContext("2d", { willReadFrequently: true })!;
  const nr = rng(73);
  nctx.fillStyle = "#808080";
  nctx.fillRect(0, 0, ns, ns);
  for (let i = 0; i < 5200; i++) {
    const x = nr() * ns,
      y = nr() * ns,
      s = 1 + nr() * 2.4;
    nctx.fillStyle = nr() < 0.5 ? "rgba(150,150,150,0.6)" : "rgba(105,105,105,0.6)";
    nctx.fillRect(x, y, s, s);
  }
  for (let i = 0; i < 12; i++) crack(nctx, nr() * ns, nr() * ns, 120 + nr() * 260, nr() * Math.PI * 2, 3 + nr() * 3, nr, "rgba(40,40,40,0.85)");
  grain(nctx, ns, ns, 26, nr);

  const out: Asphalt = {
    map: tex(c, true, 16),
    roughness: tex(rc, false, 8),
    normal: tex(heightToNormal(nc, 1.1), false, 8),
  };
  cache.asphalt = out;
  return out.map;
}

export function asphaltMaps(): Asphalt {
  asphaltTexture();
  return cache.asphalt as Asphalt;
}

export function roadNormalTexture() {
  return asphaltMaps().normal;
}

export function roadRoughnessTexture() {
  return asphaltMaps().roughness;
}

/* ------------------------------------------------------------- sidewalk */

export function sidewalkTexture() {
    if (cache.sidewalk) return cache.sidewalk;
  const size = 512;
  const c = mkCanvas(size, size);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const r = rng(11);
  ctx.fillStyle = "#a29c90";
  ctx.fillRect(0, 0, size, size);
  blotches(ctx, size, size, 26, r, "rgba(110,102,92,0.18)", "rgba(214,208,196,0.20)");
  grain(ctx, size, size, 26, r);
  // concrete aggregate
  for (let i = 0; i < 4200; i++) {
    const x = r() * size,
      y = r() * size,
      s = 0.8 + r() * 1.8;
    const v = 90 + r() * 110;
    ctx.fillStyle = `rgba(${v},${v - 4},${v - 12},${0.12 + r() * 0.2})`;
    ctx.fillRect(x, y, s, s);
  }
  // slab joints (2 x 2 grid of ~2 m slabs) — deep grooves + shadowed edge + chipped corners
  const joints = [0, size / 2, size - 1];
  ctx.strokeStyle = "rgba(52,46,40,0.75)";
  for (const j of joints) {
    ctx.lineWidth = j === 0 || j >= size - 2 ? 6 : 5;
    ctx.beginPath();
    ctx.moveTo(j, 0);
    ctx.lineTo(j, size);
    ctx.moveTo(0, j);
    ctx.lineTo(size, j);
    ctx.stroke();
    ctx.strokeStyle = "rgba(232,226,214,0.5)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(j + 4, 0);
    ctx.lineTo(j + 4, size);
    ctx.moveTo(0, j + 4);
    ctx.lineTo(size, j + 4);
    ctx.stroke();
    ctx.strokeStyle = "rgba(52,46,40,0.75)";
  }
  // chips & stains
  for (let i = 0; i < 14; i++) {
    const x = r() * size,
      y = r() * size;
    ctx.fillStyle = `rgba(${60 + r() * 40},${52 + r() * 36},${44 + r() * 30},${0.12 + r() * 0.22})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 8 + r() * 42, 6 + r() * 30, r() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // hairline cracks
  for (let i = 0; i < 8; i++) crack(ctx, r() * size, r() * size, 50 + r() * 120, r() * Math.PI * 2, 1.2, r, "rgba(60,54,48,0.5)");
  const t = tex(c, true, 16);
  cache.sidewalk = t;
  return t;
}

/* ---------------------------------------------------------------- facade */

export interface Facade {
  map: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  metalness: THREE.CanvasTexture;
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
  const me = mkCanvas(w, h);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const ectx = e.getContext("2d", { willReadFrequently: true })!;
  const hctx = hm.getContext("2d", { willReadFrequently: true })!;
  const rctx = ro.getContext("2d", { willReadFrequently: true })!;
  const mctx = me.getContext("2d", { willReadFrequently: true })!;
  const r = rng(100 + variant);

  // wall base + grime + bricks
  ctx.fillStyle = st.wall;
  ctx.fillRect(0, 0, w, h);
  hctx.fillStyle = "#808080";
  hctx.fillRect(0, 0, w, h);
  rctx.fillStyle = "#d0d0d0"; // walls: rough
  rctx.fillRect(0, 0, w, h);
  mctx.fillStyle = "#000"; // walls: dielectric
  mctx.fillRect(0, 0, w, h);
  grain(ctx, w, h, 20, r);
  blotches(ctx, w, h, 16, r, "rgba(70,58,44,0.10)", "rgba(255,250,240,0.10)");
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
  // vertical grime streaks below sills
  for (let i = 0; i < 26; i++) {
    const x = r() * w;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(40,30,20,0.0)");
    g.addColorStop(1, `rgba(40,30,20,${0.07 + r() * 0.13})`);
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 5 + r() * 18, h);
  }
  ectx.fillStyle = "#000";
  ectx.fillRect(0, 0, w, h);

  const floorH = h / floors;
  const bayW = w / bays;

  /** glass panes: sky-reflection gradient + specular streak; shiny in rough/metal maps */
  const drawGlass = (px: number, py: number, gw: number, gh: number, lit: boolean) => {
    const g = ctx.createLinearGradient(px, py, px + gw * 0.35, py + gh);
    if (lit) {
      g.addColorStop(0, "#ffe6bc");
      g.addColorStop(0.5, "#f2c284");
      g.addColorStop(1, "#ffd498");
    } else {
      // fake sky reflection: bright warm top-left -> deep blue bottom-right
      g.addColorStop(0, "#8fa8c2");
      g.addColorStop(0.32, "#4a5c72");
      g.addColorStop(0.55, st.glass);
      g.addColorStop(1, "#1d2733");
    }
    ctx.fillStyle = g;
    ctx.fillRect(px, py, gw, gh);
    if (!lit) {
      // diagonal reflection band
      ctx.save();
      ctx.beginPath();
      ctx.rect(px, py, gw, gh);
      ctx.clip();
      ctx.strokeStyle = "rgba(220,232,248,0.35)";
      ctx.lineWidth = gw * 0.16;
      ctx.beginPath();
      ctx.moveTo(px - gh * 0.2, py + gh * 1.1);
      ctx.lineTo(px + gw * 1.15, py - gh * 0.12);
      ctx.stroke();
      ctx.restore();
    }
    rctx.fillStyle = lit ? "#5a5a5a" : "#1d1d1d"; // glass: smooth
    rctx.fillRect(px, py, gw, gh);
    mctx.fillStyle = "#e8e8e8"; // glass: metallic reflection
    mctx.fillRect(px, py, gw, gh);
  };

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
      drawGlass(gx, gy, gw, gh, r() < 0.5);
      // mullions + door
      ctx.fillStyle = st.frame;
      for (let k = 1; k < 4; k++) ctx.fillRect(gx + (gw / 4) * k - 3, gy, 6, gh);
      ctx.fillRect(gx + gw * 0.5 - 40, gy + gh * 0.35, 80, 6);
      // interior warm light
      if (r() < 0.6) {
        ectx.fillStyle = "rgba(255,190,120,0.55)";
        ectx.fillRect(gx + gw * 0.25, gy + gh * 0.2, gw * 0.5, gh * 0.6);
      }
      // awning band
      const awn = ["#8b2d2d", "#2d5a3b", "#2b3f6b", "#6b5a2b"][Math.floor(r() * 4)];
      ctx.fillStyle = awn;
      ctx.fillRect(0, top + floorH * 0.08, w, floorH * 0.12);
      hctx.fillStyle = "#c0c0c0";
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
        // recess in height map + protruding sill & lintel
        hctx.fillStyle = "#3a3a3a";
        hctx.fillRect(px - 4, py - 4, ww + 8, wh + 8);
        hctx.fillStyle = "#d2d2d2";
        hctx.fillRect(px - 8, py + wh + 4, ww + 16, 9); // sill
        hctx.fillRect(px - 6, py - 10, ww + 12, 7); // lintel
        ctx.fillStyle = "rgba(0,0,0,0.28)";
        ctx.fillRect(px - 8, py + wh + 4, ww + 16, 9);
        ctx.fillStyle = st.frame;
        ctx.fillRect(px - 4, py - 4, ww + 8, wh + 8);
        const lit = r() < st.litChance;
        drawGlass(px, py, ww, wh, lit);
        // curtains / blinds in some
        if (!lit && r() < 0.42) {
          ctx.fillStyle = "rgba(222,212,192,0.5)";
          ctx.fillRect(px, py, ww, wh * (0.28 + r() * 0.5));
          hctx.fillStyle = "#909090";
          hctx.fillRect(px, py, ww, wh * (0.28 + r() * 0.5));
        }
        // frame cross
        ctx.fillStyle = st.frame;
        ctx.fillRect(px + ww / 2 - 2, py, 4, wh);
        ctx.fillRect(px, py + wh * 0.45, ww, 3);
        rctx.fillStyle = "#8a8a8a";
        rctx.fillRect(px + ww / 2 - 2, py, 4, wh);
        rctx.fillRect(px, py + wh * 0.45, ww, 3);
        // window-mounted AC unit under some windows
        if (r() < 0.16) {
          const aw = ww * 0.62,
            ah = wh * 0.2;
          const ax = px + (ww - aw) / 2,
            ay = py + wh + 12;
          ctx.fillStyle = "#b9bcc0";
          ctx.fillRect(ax, ay, aw, ah);
          ctx.fillStyle = "rgba(0,0,0,0.35)";
          ctx.fillRect(ax, ay + ah - 3, aw, 3);
          ctx.strokeStyle = "rgba(60,64,70,0.8)";
          ctx.lineWidth = 1.5;
          for (let k = 1; k < 5; k++) {
            ctx.beginPath();
            ctx.moveTo(ax + (aw / 5) * k, ay + 3);
            ctx.lineTo(ax + (aw / 5) * k, ay + ah - 4);
            ctx.stroke();
          }
          hctx.fillStyle = "#c4c4c4";
          hctx.fillRect(ax - 2, ay - 2, aw + 4, ah + 4);
          rctx.fillStyle = "#a6a6a6";
          rctx.fillRect(ax, ay, aw, ah);
        }
        if (lit) {
          ectx.fillStyle = `rgba(255,${180 + r() * 40},${110 + r() * 50},${0.7 + r() * 0.3})`;
          ectx.fillRect(px, py, ww, wh);
        }
      }
      // slim balcony on some bays: railing band in height/color
      if (f > 1 && r() < 0.3) {
        const bx = b * bayW + bayW * 0.08,
          bw = bayW * 0.84,
          by = top + floorH * 0.82;
        hctx.fillStyle = "#b4b4b4";
        hctx.fillRect(bx, by, bw, 10);
        ctx.fillStyle = "rgba(40,42,46,0.85)";
        ctx.fillRect(bx, by, bw, 4);
        ctx.fillStyle = "rgba(70,74,82,0.7)";
        for (let x = bx; x < bx + bw; x += 12) ctx.fillRect(x, by + 4, 2.5, 22);
        ctx.fillStyle = "rgba(40,42,46,0.85)";
        ctx.fillRect(bx, by + 26, bw, 4);
      }
    }
    // floor slab / cornice line
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.fillRect(0, top, w, 4);
    hctx.fillStyle = "#a8a8a8";
    hctx.fillRect(0, top, w, 6);
  }
  const f: Facade = {
    map: tex(c, true, 8),
    emissive: tex(e, true, 4),
    normal: tex(heightToNormal(hm, 2.2), false, 8),
    roughness: tex(ro, false, 8),
    metalness: tex(me, false, 8),
    tileW,
    tileH,
    floors,
  };
  cache[key] = f;
  return f;
}

/* ---------------------------------------------------------------- leaves */

/** Leafy canopy card texture (alpha) — two variants for depth variation */
export function foliageTexture(variant = 0) {
    const key = `foliage${variant}`;
  if (cache[key]) return cache[key];
  const s = 512;
  const c = mkCanvas(s, s);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.clearRect(0, 0, s, s);
  const r = rng(42 + variant * 17);
  const palette =
    variant === 0
      ? [
          [46, 104, 40],
          [64, 128, 48],
          [34, 82, 32],
          [88, 148, 58],
        ]
      : [
          [72, 132, 54],
          [96, 158, 66],
          [52, 106, 42],
          [122, 176, 80],
        ];
  // back layer: dark mass for volume
  for (let i = 0; i < 260; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.pow(r(), 0.55) * s * 0.42;
    const x = s / 2 + Math.cos(a) * d,
      y = s / 2 + Math.sin(a) * d * 0.92;
    const sz = 26 + r() * 34;
    ctx.fillStyle = `rgba(26,58,24,${0.5 + r() * 0.3})`;
    ctx.beginPath();
    ctx.ellipse(x, y, sz, sz * 0.72, a, 0, Math.PI * 2);
    ctx.fill();
  }
  // leaf clusters with depth shading (sunlit top-left, shaded bottom-right)
  for (let i = 0; i < 1300; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.pow(r(), 0.5) * s * 0.47;
    const x = s / 2 + Math.cos(a) * d,
      y = s / 2 + Math.sin(a) * d * 0.94;
    const sz = 6 + r() * 15;
    const col = palette[Math.floor(r() * palette.length)];
    const light = 0.62 + 0.55 * (1 - (x / s) * 0.55 - (y / s) * 0.45) + (r() - 0.5) * 0.3;
    ctx.fillStyle = `rgb(${Math.min(255, col[0] * light) | 0},${Math.min(255, col[1] * light) | 0},${Math.min(255, col[2] * light) | 0})`;
    ctx.beginPath();
    ctx.ellipse(x, y, sz, sz * 0.58, a * 2, 0, Math.PI * 2);
    ctx.fill();
    // occasional bright rim leaf
    if (r() < 0.12) {
      ctx.strokeStyle = `rgba(${col[0] + 60},${col[1] + 55},${col[2] + 45},0.6)`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  }
  // punch small sky holes near the rim
  for (let i = 0; i < 90; i++) {
    const a = r() * Math.PI * 2;
    const d = (0.3 + r() * 0.7) * s * 0.48;
    const x = s / 2 + Math.cos(a) * d,
      y = s / 2 + Math.sin(a) * d;
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.ellipse(x, y, 3 + r() * 9, 2 + r() * 6, a, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
  }
  const t = tex(c, true, 8);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  cache[key] = t;
  return t;
}

export function frondTexture() {
    if (cache.frond) return cache.frond;
  const w = 512,
    h = 256;
  const c = mkCanvas(w, h);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.clearRect(0, 0, w, h);
  const r = rng(5);
  // leaflets: dense, drooping, varying greens with light gradient (sunlit upper side)
  for (let i = 0; i < 110; i++) {
    const t = i / 110;
    const x = 10 + t * (w - 30);
    const len = 26 + Math.sin(Math.pow(t, 0.75) * Math.PI) * 78;
    const shade = 0.55 + r() * 0.7;
    const base = [52 * shade, 116 * shade, 42 * shade];
    for (const dir of [-1, 1]) {
      const g = ctx.createLinearGradient(x, h / 2, x + 20, h / 2 + dir * len);
      g.addColorStop(0, `rgb(${base[0] | 0},${base[1] | 0},${base[2] | 0})`);
      g.addColorStop(1, `rgb(${(base[0] * 1.35) | 0},${(base[1] * 1.28) | 0},${(base[2] * 1.2) | 0})`);
      ctx.strokeStyle = g;
      ctx.lineWidth = 5 + r() * 3.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x, h / 2);
      ctx.quadraticCurveTo(x + 12 + t * 10, h / 2 + dir * len * 0.5, x + 18 + t * 16, h / 2 + dir * len * (0.9 + r() * 0.2));
      ctx.stroke();
      // thin darker rib on each leaflet
      if (r() < 0.5) {
        ctx.strokeStyle = `rgba(30,64,22,0.5)`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x, h / 2);
        ctx.lineTo(x + 18 + t * 16, h / 2 + dir * len * 0.85);
        ctx.stroke();
      }
    }
  }
  // rachis (stem) with gradient
  const sg = ctx.createLinearGradient(0, 0, w, 0);
  sg.addColorStop(0, "#93823f");
  sg.addColorStop(0.5, "#75763a");
  sg.addColorStop(1, "#5c6a2a");
  ctx.strokeStyle = sg;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w - 4, h / 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(220,214,150,0.35)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, h / 2 - 2.5);
  ctx.lineTo(w - 4, h / 2 - 2.5);
  ctx.stroke();
  const t = tex(c, true, 8);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  cache.frond = t;
  return t;
}

/* ---------------------------------------------------------- road decals */

/** Worn paint sheet: solid RGBA paint with eroded edges + speckle wear. tint param colors the paint. */
export function paintTexture(tint = "#e9e9e2", seed = 1) {
    const key = `paint${tint}${seed}`;
  if (cache[key]) return cache[key];
  const s = 256;
  const c = mkCanvas(s, s);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const r = rng(300 + seed);
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, s, s);
  // subtle paint thickness variation
  grain(ctx, s, s, 18, r);
  // erosion speckles (asphalt shows through)
  for (let i = 0; i < 260; i++) {
    const x = r() * s,
      y = r() * s,
      rad = 1.5 + r() * 7;
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.ellipse(x, y, rad, rad * (0.5 + r()), r() * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
  }
  // darker scuffs
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(60,58,52,${0.08 + r() * 0.16})`;
    const x = r() * s,
      y = r() * s;
    ctx.beginPath();
    ctx.ellipse(x, y, 4 + r() * 22, 2 + r() * 8, r() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = tex(c, true, 8);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  cache[key] = t;
  return t;
}

export function manholeTexture() {
    { // STUB-TEST
    const cc = mkCanvas(4, 4);
    const t = tex(cc, true, 8);
    cache.manhole = t;
    return t;
  }
  if (cache.manhole) return cache.manhole;
  const s = 256;
  const c = mkCanvas(s, s);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const r = rng(88);
  ctx.fillStyle = "#4a4a4c";
  ctx.fillRect(0, 0, s, s);
  // cast-iron radial waffle pattern
  ctx.translate(s / 2, s / 2);
  for (let ring = 0; ring < 5; ring++) {
    const rad = 26 + ring * 21;
    ctx.strokeStyle = `rgba(24,24,26,${0.55})`;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(140,140,142,0.35)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, rad + 4, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.strokeStyle = "rgba(24,24,26,0.5)";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 24, Math.sin(a) * 24);
    ctx.lineTo(Math.cos(a) * 116, Math.sin(a) * 116);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(30,30,32,0.8)";
  ctx.beginPath();
  ctx.arc(0, 0, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  grain(ctx, s, s, 30, r);
  // rust flecks
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(${110 + r() * 60},${60 + r() * 30},${30 + r() * 20},${0.12 + r() * 0.2})`;
    ctx.beginPath();
    ctx.arc(r() * s, r() * s, 2 + r() * 8, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = tex(c, true, 8);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  cache.manhole = t;
  return t;
}

export function woodTexture() {
    if (cache.wood) return cache.wood;
  const s = 256;
  const c = mkCanvas(s, s);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const r = rng(64);
  ctx.fillStyle = "#6e563c";
  ctx.fillRect(0, 0, s, s);
  // vertical grain
  for (let i = 0; i < 90; i++) {
    const x = r() * s;
    const w = 1 + r() * 5;
    const tone = r() < 0.5 ? `rgba(52,38,24,${0.16 + r() * 0.3})` : `rgba(148,116,80,${0.12 + r() * 0.22})`;
    ctx.strokeStyle = tone;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x, -10);
    let cx = x;
    for (let y = 0; y <= s + 10; y += 32) {
      cx += (r() - 0.5) * 9;
      ctx.lineTo(cx, y);
    }
    ctx.stroke();
  }
  // knots
  for (let i = 0; i < 5; i++) {
    const x = r() * s,
      y = r() * s;
    const g = ctx.createRadialGradient(x, y, 1, x, y, 14 + r() * 12);
    g.addColorStop(0, "rgba(40,26,14,0.85)");
    g.addColorStop(0.55, "rgba(74,52,30,0.5)");
    g.addColorStop(1, "rgba(74,52,30,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - 30, y - 30, 60, 60);
  }
  grain(ctx, s, s, 16, r);
  const t = tex(c, true, 8);
  cache.wood = t;
  return t;
}

export function dirtTexture() {
    if (cache.dirt) return cache.dirt;
  const s = 256;
  const c = mkCanvas(s, s);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const r = rng(19);
  ctx.fillStyle = "#6b6154";
  ctx.fillRect(0, 0, s, s);
  blotches(ctx, s, s, 26, r, "rgba(64,56,46,0.35)", "rgba(148,138,120,0.28)");
  grain(ctx, s, s, 28, r);
  for (let i = 0; i < 1300; i++) {
    const x = r() * s,
      y = r() * s,
      sz = 0.8 + r() * 2.4;
    const v = 70 + r() * 90;
    ctx.fillStyle = `rgba(${v},${v - 8},${v - 20},${0.16 + r() * 0.22})`;
    ctx.fillRect(x, y, sz, sz);
  }
  // dry grass tufts
  for (let i = 0; i < 220; i++) {
    const x = r() * s,
      y = r() * s;
    ctx.strokeStyle = `rgba(${110 + r() * 50},${118 + r() * 46},${58 + r() * 30},${0.22 + r() * 0.3})`;
    ctx.lineWidth = 1.2;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (r() - 0.5) * 10, y - 4 - r() * 8);
      ctx.stroke();
    }
  }
  const t = tex(c, true, 8);
  cache.dirt = t;
  return t;
}

/** Soft wave normal map for water */
export function waterNormalTexture() {
    if (cache.waterN) return cache.waterN;
  const s = 256;
  const hc = mkCanvas(s, s);
  const ctx = hc.getContext("2d", { willReadFrequently: true })!;
  const r = rng(300);
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, s, s);
  // overlapping soft wave bands at angles -> seamless-ish when tiled
  for (let i = 0; i < 42; i++) {
    const y = r() * s;
    const amp = 8 + r() * 26;
    const g = ctx.createLinearGradient(0, y - amp, 0, y + amp);
    const v = r() < 0.5 ? 255 : 0;
    g.addColorStop(0, "rgba(128,128,128,0)");
    g.addColorStop(0.5, `rgba(${v},${v},${v},0.24)`);
    g.addColorStop(1, "rgba(128,128,128,0)");
    ctx.fillStyle = g;
    ctx.save();
    ctx.translate(s / 2, y);
    ctx.rotate((r() - 0.5) * 0.7);
    ctx.fillRect(-s, -amp, s * 2, amp * 2);
    ctx.restore();
  }
  grain(ctx, s, s, 16, r);
  const t = tex(heightToNormal(hc, 0.9), false, 8);
  cache.waterN = t;
  return t;
}

export function plateTexture(text = "7BVK243") {
    const key = "plate" + text;
  if (cache[key]) return cache[key];
  const w = 256,
    h = 128;
  const c = mkCanvas(w, h);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#f4f2ea";
  ctx.fillRect(0, 0, w, h);
  // blue top band + state text
  ctx.fillStyle = "#2b4a8f";
  ctx.fillRect(0, 0, w, 22);
  ctx.fillStyle = "#e8b84a";
  ctx.font = "bold 13px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("SAN ANDREAS", w / 2, 11);
  ctx.fillStyle = "#20345e";
  ctx.font = "bold 54px Arial";
  ctx.fillText(text, w / 2, h * 0.6);
  ctx.strokeStyle = "#20345e";
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, w - 8, h - 8);
  grain(ctx, w, h, 12, rng(5));
  const t = tex(c, true, 4);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  cache[key] = t;
  return t;
}

export function billboardTexture(lines: string[], bg = "#f3efe6", fg = "#c62828") {
    const key = "bb" + lines.join("|") + bg + fg;
  if (cache[key]) return cache[key];
  const w = 512,
    h = 256;
  const c = mkCanvas(w, h);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  // subtle vignette print
  const vg = ctx.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, w * 0.7);
  vg.addColorStop(0, "rgba(255,255,255,0.12)");
  vg.addColorStop(1, "rgba(0,0,0,0.1)");
  ctx.fillStyle = vg;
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
  grain(ctx, w, h, 14, rng(9));
  const t = tex(c, true, 8);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  cache[key] = t;
  return t;
}

export function contactShadowTexture() {
    if (cache.contact) return cache.contact;
  const s = 128;
  const c = mkCanvas(s, s);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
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

/** Cumulus puff cluster, soft alpha — used by the procedural cloud layer */
export function cloudTexture(variant = 0) {
    const key = `cloud${variant}`;
  if (cache[key]) return cache[key];
  const s = 256;
  const c = mkCanvas(s, s);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const r = rng(555 + variant * 31);
  // base soft blob
  const blob = (x: number, y: number, rad: number, alpha: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `rgba(255,255,255,${alpha})`);
    g.addColorStop(0.65, `rgba(255,250,246,${alpha * 0.55})`);
    g.addColorStop(1, "rgba(255,248,240,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  };
  blob(s * 0.5, s * 0.62, s * 0.34, 0.9);
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.pow(r(), 0.7) * s * 0.3;
    blob(s * 0.5 + Math.cos(a) * d, s * 0.6 + Math.sin(a) * d * 0.55, s * (0.09 + r() * 0.16), 0.55 + r() * 0.4);
  }
  // flatten the bottom like a cumulus base
  ctx.globalCompositeOperation = "destination-out";
  const gr = ctx.createLinearGradient(0, s * 0.82, 0, s);
  gr.addColorStop(0, "rgba(0,0,0,0)");
  gr.addColorStop(1, "rgba(0,0,0,1)");
  ctx.fillStyle = gr;
  ctx.fillRect(0, s * 0.8, s, s * 0.2);
  ctx.globalCompositeOperation = "source-over";
  const t = tex(c, true, 4);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  cache[key] = t;
  return t;
}

export function skyGradientTexture() {
    if (cache.skyGrad) return cache.skyGrad;
  const c = mkCanvas(4, 256);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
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
