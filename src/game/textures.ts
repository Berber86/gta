import { facadePattern, paintFacadePattern } from "./architecture/facadePatterns";
import { paintRecessedWindow, revealMetrics } from "./architecture/windowReveal";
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

function buildSidewalkBundle() {
  if (cache.sidewalkBundle) return cache.sidewalkBundle;
  const size = 256;
  const c = mkCanvas(size, size);
  const ctx = c.getContext("2d")!;
  const hm = mkCanvas(size, size);
  const hctx = hm.getContext("2d")!;
  const ro = mkCanvas(size, size);
  const rctx = ro.getContext("2d")!;

  ctx.fillStyle = "#a39c90";
  ctx.fillRect(0, 0, size, size);
  // Subtle slab-by-slab warm/cool concrete tint variation across the 2x2 grid
  const tints = [
    "rgba(246, 238, 224, 0.08)",
    "rgba(88, 82, 74, 0.06)",
    "rgba(96, 88, 78, 0.05)",
    "rgba(242, 234, 218, 0.07)",
  ];
  const half = size / 2;
  for (let q = 0; q < 4; q++) {
    ctx.fillStyle = tints[q];
    ctx.fillRect((q % 2) * half, Math.floor(q / 2) * half, half, half);
  }

  const img = ctx.getImageData(0, 0, size, size);
  const hImg = hctx.createImageData(size, size);
  const rImg = rctx.createImageData(size, size);
  const r = rng(11);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const n = (r() - 0.5) * 28;
      // Brushed broom-finish micro striations across X
      const broom = Math.sin((y / size) * Math.PI * 64) * 4;
      img.data[i] = Math.max(0, Math.min(255, img.data[i] + n + broom * 0.4));
      img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + n + broom * 0.4));
      img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + n * 0.92 + broom * 0.35));

      // Expansion joint grooves along border & midlines
      const dxEdge = Math.min(x, size - 1 - x, Math.abs(x - half));
      const dyEdge = Math.min(y, size - 1 - y, Math.abs(y - half));
      const jointDist = Math.min(dxEdge, dyEdge);
      const groove = jointDist < 3 ? (3 - jointDist) * 42 : 0;
      const heightVal = Math.max(0, Math.min(255, 182 + n * 0.75 + broom - groove));
      hImg.data[i] = hImg.data[i + 1] = hImg.data[i + 2] = heightVal;
      hImg.data[i + 3] = 255;

      // Walked slab centres are slightly smoother so sunset raking light gleams across them
      const cx = ((x % half) - half * 0.5) / (half * 0.5);
      const cy = ((y % half) - half * 0.5) / (half * 0.5);
      const centrePolish = Math.max(0, 1 - Math.hypot(cx, cy)) * 28;
      const roughVal = Math.max(
        120,
        Math.min(252, 214 - centrePolish + (jointDist < 4 ? 32 : 0) + (r() - 0.5) * 18),
      );
      rImg.data[i] = rImg.data[i + 1] = rImg.data[i + 2] = roughVal;
      rImg.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  hctx.putImageData(hImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);

  // Crisp bevelled concrete expansion joints + subtle weathered sidewalk flecks
  ctx.strokeStyle = "rgba(54,49,44,0.62)";
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, size - 3, size - 3);
  ctx.beginPath();
  ctx.moveTo(half, 0);
  ctx.lineTo(half, size);
  ctx.moveTo(0, half);
  ctx.lineTo(size, half);
  ctx.stroke();

  for (let k = 0; k < 22; k++) {
    ctx.fillStyle = `rgba(48,44,40,${0.08 + r() * 0.12})`;
    ctx.beginPath();
    ctx.arc(r() * size, r() * size, 1.2 + r() * 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const normal = new THREE.CanvasTexture(heightToNormal(hm, 2.2));
  normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
  normal.anisotropy = 8;

  const roughness = new THREE.CanvasTexture(ro);
  roughness.wrapS = roughness.wrapT = THREE.RepeatWrapping;
  roughness.anisotropy = 8;

  cache.sidewalkBundle = { map, normal, roughness };
  cache.sidewalk = map;
  return cache.sidewalkBundle as {
    map: THREE.CanvasTexture;
    normal: THREE.CanvasTexture;
    roughness: THREE.CanvasTexture;
  };
}

export function sidewalkTexture() {
  return buildSidewalkBundle().map;
}

export function sidewalkNormalTexture() {
  return buildSidewalkBundle().normal;
}

export function sidewalkRoughnessTexture() {
  return buildSidewalkBundle().roughness;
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

/**
 * Facades are the one texture the player sees at a grazing angle for hundreds of
 * metres down a street, so they want the device's full anisotropy. The textures
 * are cached once by variant, so the value is pinned on first request; four taps
 * (the old constant) let the window grid blur into a wash by the second block.
 */
export function facadeTexture(variant: number, anisotropy = 4): Facade {
  const key = `facade${variant}`;
  const cached = cache[key];
  // The anisotropy comes from the device, and a texture's sampler state is
  // mutable: raise it on the cached maps instead of building a second facade for
  // the same variant, which would double the facade atlas on a phone.
  if (cached) {
    if (anisotropy > cached.map.anisotropy) {
      for (const texture of [cached.map, cached.emissive, cached.normal, cached.roughness]) {
        texture.anisotropy = anisotropy;
        texture.needsUpdate = true;
      }
    }
    return cached;
  }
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
  // A window has to keep the same physical reveal on every tile, so the
  // measurements come from the texture's pixels-per-metre, not from its height.
  const metrics = revealMetrics(w / tileW);

  for (let f = 0; f < floors; f++) {
    const top = h - (f + 1) * floorH;
    for (let b = 0; b < bays; b++) {
      for (let s = 0; s < 2; s++) {
        // Two windows per bay, each a punched opening with its own casing and
        // sill rather than a rectangle painted onto the wall.
        const windowWidth = pattern.windowWidth;
        const windowHeight = pattern.windowHeight;
        const ww = bayW * windowWidth,
          wh = floorH * windowHeight;
        const px = b * bayW + bayW * (0.10 + s * 0.48),
          py = top + floorH * (1 - windowHeight) * 0.5;
        const lit = r() < st.litChance;
        paintRecessedWindow(
          { albedo: ctx, height: hctx, roughness: rctx, emissive: ectx },
          {
            opening: { x: px, y: py, width: ww, height: wh },
            metrics,
            trim: pattern.surround,
            joinery: st.frame,
            glass: st.glass,
            wallHeight: 0.5,
            glassHeight: 0.25,
            trimHeight: 0.66,
            random: r,
            blind: r() < 0.4 ? 0.25 + r() * 0.55 : 0,
            transom: pattern.horizontalFrame,
            outlined: pattern.deep,
            lit: lit ? `rgba(255,${Math.round(180 + r() * 40)},${Math.round(110 + r() * 50)},${(0.7 + r() * 0.3).toFixed(2)})` : null,
          },
        );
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
    t.anisotropy = anisotropy;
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

/**
 * Leaf colour for a street-tree crown: opaque, tiled, and mid-toned.
 *
 * It used to be painted onto a transparent canvas, and the crown drew it without
 * an alpha test. Every pixel the brush did not reach stayed black, so a crown was
 * a black sphere with green smudges on it -- the "charred tree" in the screenshots.
 * The opaque undercoat guarantees there is nothing black to show through: gaps
 * between leaf clusters read as darker foliage, and the canopy shader adds the
 * shade. All of the detail is in colour, never in alpha, because an opaque
 * undercoat plus an alpha test would cut nothing at all.
 */
export function foliageTexture() {
  if (cache.foliage) return cache.foliage;
  const size = 512;
  const c = mkCanvas(size, size);
  const ctx = c.getContext("2d")!;
  const r = rng(42);
  // Opaque, mottled base: nothing here is ever transparent, because a crown is a
  // solid mass and a gap in the texture would show as a hole in the tree.
  // Sunlit foliage is a mid tone, not a shadow: shade is the shader's job, and a
  // dark map multiplied by a dark light term is what made every crown read as a
  // black ball. Measured in linear light this base is around 0.22 green.
  ctx.fillStyle = "#7d9a52";
  ctx.fillRect(0, 0, size, size);
  for (let blob = 0; blob < 120; blob++) {
    const x = r() * size, y = r() * size;
    const radius = 30 + r() * 84;
    const light = 0.72 + r() * 0.5;
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, `rgba(${Math.round(132 * light)},${Math.round(164 * light)},${Math.round(84 * light)},0.55)`);
    g.addColorStop(1, "rgba(110,136,70,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
  }
  // Leaf clusters: short fans of small pointed leaves, not single ellipses. A
  // cluster of five reads as foliage at thirty metres where a lone ellipse reads
  // as a smudge, and the pale leaf backs catch the sunset from above.
  for (let cluster = 0; cluster < 260; cluster++) {
    const cx = r() * size, cy = r() * size;
    const count = 4 + Math.floor(r() * 5);
    const baseAngle = r() * Math.PI * 2;
    for (let leaf = 0; leaf < count; leaf++) {
      const angle = baseAngle + (leaf / count - 0.5) * 1.9 + (r() - 0.5) * 0.4;
      const length = 7 + r() * 13;
      const width = length * (0.22 + r() * 0.14);
      // Sun-facing leaves near the top of the cluster are lighter than the ones
      // underneath, which is the only shading a flat texture can carry.
      const light = 0.66 + r() * 0.62;
      ctx.fillStyle = `rgb(${Math.round(126 * light)},${Math.round(158 * light)},${Math.round(78 * light)})`;
      ctx.save();
      ctx.translate(cx + Math.cos(angle) * r() * 10, cy + Math.sin(angle) * r() * 10);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(length * 0.45, -width, length, 0);
      ctx.quadraticCurveTo(length * 0.45, width, 0, 0);
      ctx.fill();
      ctx.restore();
    }
  }
  // A few twigs threading through, so the mass is not a sponge.
  for (let twig = 0; twig < 46; twig++) {
    const x = r() * size, y = r() * size;
    const angle = r() * Math.PI * 2;
    const length = 60 + r() * 120;
    ctx.strokeStyle = "rgba(96,84,56,0.42)";
    ctx.lineWidth = 1.2 + r() * 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(angle + 0.6) * length * 0.5, y + Math.sin(angle + 0.6) * length * 0.5,
      x + Math.cos(angle) * length, y + Math.sin(angle) * length,
    );
    ctx.stroke();
  }
  // Warm highlights from the low sun on the outer leaves.
  for (let i = 0; i < 220; i++) {
    const x = r() * size, y = r() * size;
    ctx.fillStyle = `rgba(226,230,164,${0.06 + r() * 0.18})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 1.5 + r() * 5, 1 + r() * 3, r() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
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

/**
 * One palm frond, painted as a rachis with individual leaflets.
 *
 * The old blade was a single tapered ribbon with the leaflets drawn as a filled
 * silhouette, so the alpha edge was one smooth curve: up close it was a green
 * paddle, and the tip of that ribbon is what appeared in the screenshots as a
 * dotted line detached from the crown. Leaflets here are separate shapes with
 * real gaps between them, they shorten and steepen towards the tip, and the tip
 * itself is solid, so nothing ever floats.
 *
 * The texture is drawn once and stretched along the blade, so the gaps are what
 * gives the crown its ragged silhouette from the road.
 */
export function frondTexture() {
  if (cache.frond) return cache.frond;
  const w = 1024, h = 256;
  const c = mkCanvas(w, h);
  const ctx = c.getContext("2d")!;
  const r = rng(5);
  ctx.clearRect(0, 0, w, h);
  const midY = h / 2;

  // Leaflets first, so the rachis covers their roots and there is no seam.
  const leafletCount = 64;
  for (let i = 0; i < leafletCount; i++) {
    const t = (i + 0.5) / leafletCount;
    const x = 10 + t * (w - 24);
    // Long in the middle, short and steep at both ends, which is what a real
    // frond does; the steep ends are what break the outline.
    const envelope = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.92)), 0.55);
    const droop = 0.18 + t * 0.85;
    for (const dir of [-1, 1]) {
      const length = (12 + 104 * envelope) * (0.88 + r() * 0.2);
      // Overlapping roots: a frond is not a comb. The middle leaflets are wide
      // enough to touch their neighbours, which is what closes the blade the way
      // a real one closes, and the ends stay thin so the outline breaks.
      const baseHalf = 3.4 + 7.4 * envelope;
      const tipX = x + length * (0.34 + 0.3 * (1 - envelope)) * (dir > 0 ? 1 : -1) * 0.35;
      const tipY = midY + dir * length * (0.55 + droop * 0.5);
      const shade = 0.72 + r() * 0.52;
      const green = `rgb(${Math.round(58 * shade)},${Math.round(114 * shade)},${Math.round(46 * shade)})`;
      ctx.fillStyle = green;
      ctx.beginPath();
      ctx.moveTo(x - baseHalf, midY);
      ctx.quadraticCurveTo(x + 2, midY + dir * length * 0.34, tipX, tipY);
      ctx.quadraticCurveTo(x + baseHalf * 1.7, midY + dir * length * 0.3, x + baseHalf, midY);
      ctx.closePath();
      ctx.fill();
      // Midrib on the leaflet: one light line, the cheapest way to make a flat
      // shape read as a folded leaf from thirty metres.
      ctx.strokeStyle = "rgba(186,196,104,0.26)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, midY);
      ctx.quadraticCurveTo(x + (tipX - x) * 0.5, midY + dir * length * 0.2, tipX, tipY);
      ctx.stroke();
    }
  }

  // Solid spine: a strip of leaf either side of the rachis running the whole
  // length. Leaflet gaps and the rachis line are both thinner than one texel once
  // the blade is thirty metres away, and without this the frond mips down to a
  // dotted rail hanging off the crown instead of a shrinking blade.
  ctx.fillStyle = "#4f6a2c";
  ctx.beginPath();
  ctx.moveTo(0, midY - 11);
  ctx.lineTo(w, midY - 6);
  ctx.lineTo(w, midY + 6);
  ctx.lineTo(0, midY + 11);
  ctx.closePath();
  ctx.fill();

  // Solid tip: the blade geometry narrows to a point at its far end, and any
  // alpha there survives sampling as a dotted line drifting away from the crown.
  // A wedge that is wide enough to survive the coarsest mip the blade will ever
  // be drawn at keeps the tip attached all the way out to the horizon.
  const tipGradient = ctx.createLinearGradient(w * 0.82, 0, w, 0);
  tipGradient.addColorStop(0, "rgba(88,112,50,0)");
  tipGradient.addColorStop(1, "rgba(88,112,50,1)");
  ctx.fillStyle = tipGradient;
  ctx.beginPath();
  ctx.moveTo(w * 0.82, midY);
  ctx.lineTo(w, midY - 40);
  ctx.lineTo(w, midY + 40);
  ctx.closePath();
  ctx.fill();

  // Rachis: tapered from the crown to the tip, and stopped short of the very end
  // so the last leaflets carry the tip instead of a bare stem.
  const rachis = ctx.createLinearGradient(0, 0, w, 0);
  rachis.addColorStop(0, "#8f8445");
  rachis.addColorStop(0.75, "#6b7a35");
  rachis.addColorStop(1, "#5f6f30");
  ctx.strokeStyle = rachis;
  ctx.lineCap = "round";
  for (let i = 0; i < 40; i++) {
    const t = i / 40;
    ctx.lineWidth = 7.5 * (1 - t) + 1.6;
    ctx.beginPath();
    ctx.moveTo(t * (w - 30), midY + Math.sin(t * 3) * 1.5);
    ctx.lineTo((t + 1 / 40) * (w - 30), midY + Math.sin((t + 1 / 40) * 3) * 1.5);
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  // A blade is a sliver of leaflet and gap: the sharpest filtering the device
  // offers keeps it from dissolving into the dotted line that used to hang off
  // every palm once mipmaps kicked in.
  texture.anisotropy = 16;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  cache.frond = texture;
  return texture;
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

export function monumentFacade(kind: MonumentKind, anisotropy = 4): Facade {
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
      // The relief is built from metres-per-metre of the tile, so a 4.4 m clock
      // shaft gets the same 15 cm reveal as a twelve-metre tower.
      paintRecessedWindow(
        { albedo: ctx, height: hctx, roughness: rctx, emissive: ectx },
        {
          opening: { x: px, y: py, width: ww, height: wh },
          metrics: revealMetrics(w / style.tileW),
          trim: style.trim,
          joinery: style.trim,
          glass: style.glass,
          wallHeight: 0.5,
          glassHeight: 0.24,
          trimHeight: 0.7,
          random: r,
          blind: r() < 0.34 ? 0.2 + r() * 0.5 : 0,
          transom: true,
          outlined: true,
          // Room light, clipped to the glazing instead of the whole opening.
          lit: r() < 0.34
            ? `rgba(255,${Math.round(186 + r() * 34)},${Math.round(120 + r() * 40)},${(0.65 + r() * 0.3).toFixed(2)})`
            : null,
        },
      );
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
    t.anisotropy = anisotropy;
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
