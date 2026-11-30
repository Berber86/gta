/**
 * A punched window is not a rectangle painted on a wall. It is a hole with a
 * splayed reveal, a stone casing and a projecting sill, and from the road the
 * whole difference is shading: the head of the reveal is in shadow, the jambs
 * fall off into that shadow, the sill is the one surface catching the sky, and
 * the casing casts a thin line onto the wall above it.
 *
 * The old facade texture drew the glass, a four-pixel frame (5.6 cm) and an
 * eight-pixel dark ring, so from a car there was nothing left of the opening
 * but a dark rectangle: the walls read as wallpaper. Everything here is painted
 * into the existing facade textures, so the fix costs no geometry and no draw
 * calls -- which matters on the phone that was already at 6 FPS.
 */

/** Millimetres, not pixels: the same window has to look right on a 7.2 m tile and a 12 m one. */
export const REVEAL_METRES = {
  /** Splay between the opening edge and the glass. */
  jamb: 0.15,
  /** Dressed stone band sitting flush around the opening. */
  casing: 0.1,
  /** Height of the projecting sill slab. */
  sillHeight: 0.15,
  /** How far the sill runs past the opening on each side. */
  sillOverhang: 0.12,
  /** Shadow the sill throws down the wall. */
  sillShadow: 0.045,
} as const;

export interface WindowOpening {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RevealMetrics {
  jamb: number;
  casing: number;
  sillHeight: number;
  sillOverhang: number;
  sillShadow: number;
}

/**
 * Reveal measurements in texture pixels. A one-pixel floor keeps the casing and
 * the sill from disappearing on a coarse tile (the landmark texture is drawn at
 * about 43 px/m against 71 px/m for the shop blocks).
 */
export function revealMetrics(pixelsPerMetre: number): RevealMetrics {
  if (!Number.isFinite(pixelsPerMetre) || pixelsPerMetre <= 0) {
    throw new Error("Facade scale must be positive");
  }
  const px = (metres: number) => Math.max(1, metres * pixelsPerMetre);
  return {
    jamb: px(REVEAL_METRES.jamb),
    casing: px(REVEAL_METRES.casing),
    sillHeight: px(REVEAL_METRES.sillHeight),
    sillOverhang: px(REVEAL_METRES.sillOverhang),
    sillShadow: px(REVEAL_METRES.sillShadow),
  };
}

/** The glazed area: the opening pulled in by the splay on every side. */
export function glassRect(opening: WindowOpening, metrics: RevealMetrics): WindowOpening {
  const width = opening.width - metrics.jamb * 2;
  const height = opening.height - metrics.jamb * 2;
  if (width <= 0 || height <= 0) throw new Error("Window opening is smaller than its reveal");
  return { x: opening.x + metrics.jamb, y: opening.y + metrics.jamb, width, height };
}

export interface RevealTargets {
  albedo: CanvasRenderingContext2D;
  height: CanvasRenderingContext2D;
  roughness: CanvasRenderingContext2D;
  emissive: CanvasRenderingContext2D;
}

export interface RevealPaintOptions {
  opening: WindowOpening;
  metrics: RevealMetrics;
  /** Dressed stone around the opening. */
  trim: string;
  /** Glass base colour. */
  glass: string;
  /** Height-map level of the wall face and of the glass behind it. */
  wallHeight: number;
  glassHeight: number;
  /** Height-map level of the casing and of the sill, both proud of the wall. */
  trimHeight: number;
  /** Joinery colour for the mullion and transom; the casing colour by default. */
  joinery?: string;
  /** Pseudo-random source; per-window variation is what breaks the tiling. */
  random: () => number;
  /** Share of the glass covered by a blind, 0 for clear glazing. */
  blind?: number;
  /** A horizontal transom bar across the glass. */
  transom?: boolean;
  /** Room light behind the glass, or null for a dark window. */
  lit?: string | null;
  /** Painted outline inside the casing, for the deeper civic openings. */
  outlined?: boolean;
}

const SHADE = "rgba(10,12,14,";

/** Grey for the height map, matching the 0..1 levels used by the facade. */
function grey(level: number): string {
  const value = Math.round(Math.max(0, Math.min(1, level)) * 255);
  return `rgb(${value},${value},${value})`;
}

/**
 * Paint one opening. Order matters: the casing and its cast line go onto the
 * wall first, then the splay inside the opening, then the glass on top of it.
 */
export function paintRecessedWindow(targets: RevealTargets, options: RevealPaintOptions): void {
  const { opening, metrics } = options;
  const { x, y, width: w, height: h } = opening;
  const { jamb, casing, sillHeight, sillOverhang, sillShadow } = metrics;
  const a = targets.albedo;
  const hm = targets.height;
  const ro = targets.roughness;
  const em = targets.emissive;
  // Every window is the same hole in the wall, but no two were ever glazed the
  // same way: a little per-window variation stops the tile reading as a stamp.
  const shift = options.random() - 0.5;

  a.save();

  /* ---- casing: a dressed band flush with the wall, proud of it in relief ---- */
  a.fillStyle = options.trim;
  a.fillRect(x - casing, y - casing, w + casing * 2, casing);
  a.fillRect(x - casing, y, casing, h);
  a.fillRect(x + w, y, casing, h);
  hm.fillStyle = grey(options.trimHeight);
  hm.fillRect(x - casing, y - casing - 2, w + casing * 2, casing + 2);
  hm.fillRect(x - casing - 2, y, casing + 2, h);
  hm.fillRect(x + w, y, casing + 2, h);
  // A lit top edge and a shadow under it: the casing is shallow, so this is all
  // the depth it gets, but it is what makes a window look set into masonry.
  a.fillStyle = "rgba(255,251,240,0.30)";
  a.fillRect(x - casing, y - casing, w + casing * 2, Math.max(1, casing * 0.3));
  a.fillStyle = "rgba(24,20,16,0.26)";
  a.fillRect(x - casing, y - casing - Math.max(1, casing * 0.25), w + casing * 2, Math.max(1, casing * 0.25));

  /* ---- the splay: head darkest, jambs falling away, sill brightest ---- */
  const head = a.createLinearGradient(0, y, 0, y + h * 0.62);
  head.addColorStop(0, `${SHADE}0.9)`);
  head.addColorStop(0.45, `${SHADE}0.62)`);
  head.addColorStop(1, `${SHADE}0)`);
  a.fillStyle = head;
  a.fillRect(x, y, w, h * 0.62);
  for (const side of [0, 1] as const) {
    const start = side === 0 ? x : x + w;
    const end = side === 0 ? x + jamb * 1.35 : x + w - jamb * 1.35;
    const g = a.createLinearGradient(start, 0, end, 0);
    g.addColorStop(0, `${SHADE}0.66)`);
    g.addColorStop(1, `${SHADE}0)`);
    a.fillStyle = g;
    a.fillRect(side === 0 ? x : x + w - jamb * 1.35, y, jamb * 1.35, h);
  }
  const sillLight = a.createLinearGradient(0, y + h - jamb * 1.6, 0, y + h);
  sillLight.addColorStop(0, "rgba(255,250,238,0)");
  sillLight.addColorStop(1, "rgba(255,250,238,0.55)");
  a.fillStyle = sillLight;
  a.fillRect(x, y + h - jamb * 1.6, w, jamb * 1.6);

  // Relief: the splay is a real 45-degree bevel, so the height ramp has to climb
  // over a couple of pixels, not across the whole shadow. Spreading it over the
  // full jamb gave a six-degree normal -- invisible from the road -- whereas the
  // albedo gradient can stay wide and soft.
  hm.fillStyle = grey(options.glassHeight);
  hm.fillRect(x, y, w, h);
  const relief = Math.max(2, Math.min(jamb, 3));
  const rise = (from: number, to: number, vertical: boolean, start: number, length: number) => {
    const g = vertical
      ? hm.createLinearGradient(0, start, 0, start + length)
      : hm.createLinearGradient(start, 0, start + length, 0);
    g.addColorStop(0, grey(from));
    g.addColorStop(1, grey(to));
    return g;
  };
  hm.fillStyle = rise(options.glassHeight, options.wallHeight, true, y, relief);
  hm.fillRect(x, y, w, relief);
  hm.fillStyle = rise(options.glassHeight, options.wallHeight, true, y + h - relief, relief);
  hm.fillRect(x, y + h - relief, w, relief);
  for (const side of [0, 1] as const) {
    const start = side === 0 ? x : x + w - relief;
    hm.fillStyle = rise(options.glassHeight, options.wallHeight, false, start, relief);
    hm.fillRect(start, y, relief, h);
  }

  /* ---- glass ---- */
  const g = glassRect(opening, metrics);
  const glassTint = options.glass;
  const sky = a.createLinearGradient(g.x, g.y, g.x + g.width * 0.6, g.y + g.height);
  sky.addColorStop(0, skyMix(glassTint, 0.34 + shift * 0.24));
  sky.addColorStop(0.5, glassTint);
  sky.addColorStop(1, skyMix(glassTint, -0.32 + shift * 0.2));
  a.fillStyle = sky;
  a.fillRect(g.x, g.y, g.width, g.height);
  // Crisp glass reflection & subtle interior depth (catches warm sunset sky without dull flat black panes)
  const roomTint = shift > 0.16 ? "#1a1816" : shift < -0.16 ? "#11151b" : "#15181d";
  ro.fillStyle = roomTint;
  ro.fillRect(g.x, g.y, g.width, g.height);

  if (options.blind) {
    const blindHeight = g.height * options.blind;
    const blindShade = shift > 0 ? "rgba(210,196,174,0.68)" : "rgba(148,144,134,0.52)";
    a.fillStyle = blindShade;
    a.fillRect(g.x, g.y, g.width, blindHeight);
    a.fillStyle = "rgba(38,44,48,0.24)";
    for (let line = g.y + 3; line < g.y + blindHeight; line += 6) {
      a.fillRect(g.x, line, g.width, 1);
    }
  } else if (shift > 0.08) {
    // Soft side-drawn interior curtain drape on open windows
    a.fillStyle = "rgba(184,168,148,0.38)";
    a.fillRect(g.x, g.y, g.width * 0.24, g.height);
  }

  // Sky reflection: a crisp diagonal sunset reflection ribbon across the upper glass corner
  a.save();
  a.beginPath();
  a.rect(g.x, g.y, g.width, g.height);
  a.clip();
  a.fillStyle = `rgba(222,226,232,${0.22 + Math.max(0, shift) * 0.16})`;
  const lean = shift * g.width * 0.35;
  a.beginPath();
  a.moveTo(g.x - 4, g.y + g.height * 0.28 + lean);
  a.lineTo(g.x + g.width + 4, g.y - 6 + lean);
  a.lineTo(g.x + g.width + 4, g.y + g.height * 0.14 + lean);
  a.lineTo(g.x - 4, g.y + g.height * 0.48 + lean);
  a.fill();
  a.restore();

  // Joiners: a centre mullion and, on the taller variants, a transom.
  a.fillStyle = options.joinery ?? options.trim;
  a.fillRect(g.x + g.width / 2 - 1.5, g.y, 3, g.height);
  if (options.transom) a.fillRect(g.x, g.y + g.height * 0.42, g.width, 3);
  if (options.outlined) {
    a.strokeStyle = "rgba(30,26,22,0.45)";
    a.lineWidth = 2;
    a.strokeRect(g.x - 1, g.y - 1, g.width + 2, g.height + 2);
  }
  if (options.lit) {
    em.fillStyle = options.lit;
    em.fillRect(g.x, g.y, g.width, g.height);
  }

  /* ---- sill: the one surface facing the sky, and the shadow it throws ---- */
  const sillY = y + h;
  a.fillStyle = "rgba(20,20,22,0.32)";
  a.fillRect(x - sillOverhang, sillY + sillHeight, w + sillOverhang * 2, sillShadow);
  const slab = a.createLinearGradient(0, sillY, 0, sillY + sillHeight);
  slab.addColorStop(0, "rgba(255,253,246,0.62)");
  slab.addColorStop(0.5, skyMix(options.trim, 0.18));
  slab.addColorStop(1, skyMix(options.trim, -0.34));
  a.fillStyle = slab;
  a.fillRect(x - sillOverhang, sillY, w + sillOverhang * 2, sillHeight);
  // Nosing: the underside of the slab, in shade.
  a.fillStyle = "rgba(18,16,14,0.42)";
  a.fillRect(x - sillOverhang, sillY + sillHeight - Math.max(1, sillHeight * 0.22), w + sillOverhang * 2, Math.max(1, sillHeight * 0.22));
  hm.fillStyle = grey(options.trimHeight + 0.06);
  hm.fillRect(x - sillOverhang, sillY, w + sillOverhang * 2, sillHeight);
  hm.fillStyle = grey(options.glassHeight);
  hm.fillRect(x - sillOverhang, sillY + sillHeight, w + sillOverhang * 2, sillShadow);

  a.restore();
}

/** Lighten (positive) or darken (negative) a `#rrggbb` colour. */
export function skyMix(colour: string, amount: number): string {
  const hex = colour.replace("#", "");
  if (hex.length !== 6) return colour;
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16);
    const mixed = amount >= 0 ? value + (255 - value) * amount : value * (1 + amount);
    return Math.round(Math.max(0, Math.min(255, mixed)));
  };
  const toHex = (value: number) => value.toString(16).padStart(2, "0");
  return `#${toHex(channel(0))}${toHex(channel(2))}${toHex(channel(4))}`;
}
