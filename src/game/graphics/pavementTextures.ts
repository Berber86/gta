import * as THREE from "three";
import { Random } from "./random.ts";

/**
 * Ground decals for the pavement. They are drawn as small canvas textures and
 * instanced, not modelled: a repair patch and a replaced slab only need to look
 * right from a metre or two away, and there are hundreds of them per avenue.
 */
function canvas(width: number, height = width): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const element = document.createElement("canvas");
  element.width = width;
  element.height = height;
  const context = element.getContext("2d");
  if (!context) throw new Error("Canvas texture is unavailable");
  return [element, context];
}

function tex(element: HTMLCanvasElement, anisotropy = 8): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(element);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

/** Hot asphalt laid over a trench, with a ragged edge and a seam of tarmac. */
export function repairPatchTexture(seed = 311): THREE.CanvasTexture {
  const [element, ctx] = canvas(128);
  const random = new Random(seed);
  ctx.clearRect(0, 0, 128, 128);
  // A trench is a long rectangle whose edges were cut with a disc, so the sides
  // wander by a few centimetres and the corners are square-ish.
  const left = 16 + random.range(-4, 4);
  const right = 112 + random.range(-4, 4);
  const top = 14 + random.range(-4, 4);
  const bottom = 114 + random.range(-4, 4);
  ctx.beginPath();
  const side = (from: number, to: number, fixed: number, alongX: boolean) => {
    const steps = 7;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const drift = random.range(-2.6, 2.6);
      const along = from + (to - from) * t;
      const across = fixed + drift;
      if (alongX) ctx.lineTo(along, across);
      else ctx.lineTo(across, along);
    }
  };
  ctx.moveTo(left, top);
  side(left, right, top, true);
  side(top, bottom, right, false);
  side(right, left, bottom, true);
  side(bottom, top, left, false);
  ctx.closePath();
  ctx.fillStyle = "#54514b";
  ctx.fill();
  // Rolled aggregate: patches are visibly coarser than the paving around them.
  for (let i = 0; i < 2100; i++) {
    const x = random.range(left, right);
    const y = random.range(top, bottom);
    const shade = random.chance(0.5) ? 235 : 26;
    ctx.fillStyle = `rgba(${shade},${shade},${shade},${random.range(0.04, 0.14)})`;
    ctx.fillRect(x, y, random.range(0.8, 2.6), random.range(0.8, 2.6));
  }
  // Faint roller streaks along the trench, then a tar seam around it.
  ctx.strokeStyle = "rgba(30,28,26,0.22)";
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 6; i++) {
    const y = random.range(top + 6, bottom - 6);
    ctx.beginPath();
    ctx.moveTo(left + 4, y);
    ctx.lineTo(right - 4, y + random.signed(2));
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(22,21,19,0.65)";
  ctx.lineWidth = 2.6;
  ctx.stroke();
  return tex(element);
}

/** A replacement slab: weathered concrete blended subtly into the surrounding pavers. */
export function replacedSlabTexture(seed = 512): THREE.CanvasTexture {
  const [element, ctx] = canvas(128);
  const random = new Random(seed);
  ctx.fillStyle = "#7a7872";
  ctx.fillRect(0, 0, 128, 128);
  const img = ctx.getImageData(0, 0, 128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (random.next() - 0.5) * 20;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  ctx.putImageData(img, 0, 0);
  for (let i = 0; i < 340; i++) {
    ctx.fillStyle = random.chance(0.5) ? "rgba(240,236,226,0.10)" : "rgba(44,40,34,0.14)";
    ctx.fillRect(random.range(0, 128), random.range(0, 128), random.range(1, 2.6), random.range(1, 2.2));
  }
  // Hairline perimeter joint without harsh bright edges.
  ctx.strokeStyle = "rgba(42,38,32,0.42)";
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, 125, 125);
  // Soften the outer 6px margin so replaced concrete feathers smoothly onto the slab grid.
  ctx.globalCompositeOperation = "destination-out";
  const edge = ctx.createRadialGradient(64, 64, 46, 64, 64, 84);
  edge.addColorStop(0, "rgba(0,0,0,0)");
  edge.addColorStop(0.75, "rgba(0,0,0,0.22)");
  edge.addColorStop(1, "rgba(0,0,0,0.85)");
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, 128, 128);
  return tex(element);
}

/** Tarred crack: a branching dark line with a couple of hairline spurs. */
export function crackTexture(seed = 733): THREE.CanvasTexture {
  const [element, ctx] = canvas(128);
  const random = new Random(seed);
  ctx.clearRect(0, 0, 128, 128);
  ctx.lineCap = "round";
  // Draw the crack as a chain of short segments so it can taper: wide where it
  // starts, hair-thin where it runs out.
  const draw = (x: number, y: number, angle: number, length: number, width: number, depth: number) => {
    let cx = x;
    let cy = y;
    let a = angle;
    const segments = Math.max(4, Math.round(length / 3.5));
    for (let i = 0; i < segments; i++) {
      a += random.range(-0.3, 0.3);
      const step = length / segments;
      const nx = cx + Math.cos(a) * step;
      const ny = cy + Math.sin(a) * step;
      const taper = width * (1 - (i / segments) * 0.75);
      ctx.strokeStyle = `rgba(30,27,24,${i < 2 ? 0.52 : 0.62})`;
      ctx.lineWidth = Math.max(0.6, taper);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      cx = nx;
      cy = ny;
      // A hairline spur off to one side every few segments.
      if (depth > 0 && i > 1 && random.chance(0.2)) {
        const spurAngle = a + random.range(0.7, 1.5) * (random.chance(0.5) ? 1 : -1);
        const spur = Math.min(18, length * random.range(0.18, 0.34));
        let sx = cx;
        let sy = cy;
        let sa = spurAngle;
        for (let k = 0; k < 4; k++) {
          sa += random.range(-0.4, 0.4);
          const ex = sx + Math.cos(sa) * (spur / 4);
          const ey = sy + Math.sin(sa) * (spur / 4);
          ctx.strokeStyle = "rgba(32,29,26,0.45)";
          ctx.lineWidth = Math.max(0.5, width * 0.45 * (1 - k / 5));
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(ex, ey);
          ctx.stroke();
          sx = ex;
          sy = ey;
        }
      }
    }
  };
  draw(64 + random.signed(6), 124, -Math.PI / 2 + random.range(-0.25, 0.25), 112, 3.1, 2);
  // A short second crack, so a single line does not look painted on.
  if (random.chance(0.55)) {
    draw(64 + random.signed(22), 118, -Math.PI / 2 + random.range(-1.1, -0.5), 46, 1.8, 1);
  }
  return tex(element, 4);
}

/** Oil, water or spilled coffee: a soft irregular blotch that fades out. */
export function stainTexture(seed = 907): THREE.CanvasTexture {
  const [element, ctx] = canvas(128);
  const random = new Random(seed);
  ctx.clearRect(0, 0, 128, 128);
  const blobs = 5 + random.integer(0, 4);
  for (let i = 0; i < blobs; i++) {
    const x = 64 + random.signed(26);
    const y = 64 + random.signed(26);
    const r = random.range(12, 34);
    const gradient = ctx.createRadialGradient(x, y, r * 0.15, x, y, r);
    gradient.addColorStop(0, "rgba(28,26,24,0.42)");
    gradient.addColorStop(0.62, "rgba(34,32,28,0.24)");
    gradient.addColorStop(1, "rgba(34,32,28,0)");
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * random.range(0.6, 1), random.range(0, Math.PI), 0, Math.PI * 2);
    ctx.fill();
  }
  return tex(element, 4);
}

/** Chewing gum and cigarette ends: a scatter of small, sharp specks. */
export function gumTexture(seed = 1009): THREE.CanvasTexture {
  const [element, ctx] = canvas(64);
  const random = new Random(seed);
  ctx.clearRect(0, 0, 64, 64);
  for (let i = 0; i < 26; i++) {
    const x = random.range(3, 61);
    const y = random.range(3, 61);
    ctx.fillStyle = random.chance(0.72) ? "rgba(38,36,34,0.62)" : "rgba(206,198,182,0.5)";
    ctx.beginPath();
    ctx.ellipse(x, y, random.range(0.7, 1.8), random.range(0.6, 1.5), random.range(0, Math.PI), 0, Math.PI * 2);
    ctx.fill();
  }
  return tex(element, 2);
}

/** Blistered warning paving: a grid of raised studs in code-compliant ochre. */
export function tactilePavingTexture(seed = 1201): THREE.CanvasTexture {
  const [element, ctx] = canvas(128);
  const random = new Random(seed);
  ctx.fillStyle = "#c09a3c";
  ctx.fillRect(0, 0, 128, 128);
  const img = ctx.getImageData(0, 0, 128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (random.next() - 0.5) * 22;
    img.data[i] += n;
    img.data[i + 1] += n * 0.8;
    img.data[i + 2] += n * 0.5;
  }
  ctx.putImageData(img, 0, 0);
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 6; col++) {
      const x = 12 + col * 21;
      const y = 12 + row * 21;
      ctx.beginPath();
      ctx.arc(x, y, 6.4, 0, Math.PI * 2);
      ctx.fillStyle = "#d8b455";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x - 1.4, y - 1.6, 4.4, 0, Math.PI * 2);
      ctx.fillStyle = "#e6c878";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x + 1.6, y + 2, 3.4, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(120,92,32,0.35)";
      ctx.fill();
    }
  }
  // Worn joints between the 30 cm plates.
  ctx.fillStyle = "rgba(84,64,24,0.34)";
  for (const line of [0, 42, 84]) {
    ctx.fillRect(line, 0, 2, 128);
    ctx.fillRect(0, line, 128, 2);
  }
  return tex(element, 8);
}

/**
 * Dry leaves blown into a corner: a scatter of small leaf silhouettes, warm and
 * dull, that sits flat on the paving with no geometry at all.
 */
export function leafLitterTexture(seed = 1777): THREE.CanvasTexture {
  const [element, ctx] = canvas(128);
  const random = new Random(seed);
  ctx.clearRect(0, 0, 128, 128);
  const palette = ["#a5762e", "#8c5f2a", "#b5873c", "#77502a", "#c09a4e", "#6f5a2c"];
  const leaf = (x: number, y: number, size: number, angle: number, colour: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = colour;
    ctx.beginPath();
    // A pointed oval, slightly asymmetric, the way a plane-tree leaf lies.
    ctx.moveTo(0, -size);
    ctx.bezierCurveTo(size * 0.72, -size * 0.5, size * 0.6, size * 0.55, 0, size);
    ctx.bezierCurveTo(-size * 0.6, size * 0.55, -size * 0.72, -size * 0.5, 0, -size);
    ctx.fill();
    ctx.strokeStyle = "rgba(60,42,20,0.45)";
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.85);
    ctx.lineTo(0, size * 0.9);
    ctx.stroke();
    ctx.restore();
  };
  for (let i = 0; i < 26; i++) {
    const size = random.range(4, 9.5);
    leaf(random.range(8, 120), random.range(8, 120), size, random.range(0, Math.PI * 2), palette[random.integer(0, palette.length)]);
  }
  // A few curled ones seen edge-on, plus grit, so the patch is not a flat decal
  // of identical leaves.
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = "rgba(74,52,26,0.55)";
    ctx.fillRect(random.range(6, 122), random.range(6, 122), random.range(1, 2.4), random.range(2, 5));
  }
  return tex(element, 4);
}

/**
 * Clay pavers in a running bond: the apron in front of a square or a shelter.
 * A slightly wider joint and a warmer colour than the concrete slabs, so the
 * change of material is visible from a car.
 */
export function brickPavingTexture(seed = 1601): THREE.CanvasTexture {
  const [element, ctx] = canvas(128);
  const random = new Random(seed);
  ctx.fillStyle = "#8f7160";
  ctx.fillRect(0, 0, 128, 128);
  const palette = ["#a97b62", "#9d6f58", "#b2836a", "#946a55", "#ac8064"];
  const brickW = 32;
  const brickH = 16;
  for (let row = 0; row < 8; row++) {
    const offset = row % 2 === 0 ? 0 : brickW / 2;
    for (let col = -1; col < 5; col++) {
      const x = col * brickW + offset;
      const y = row * brickH;
      ctx.fillStyle = palette[random.integer(0, palette.length)];
      ctx.fillRect(x + 1.6, y + 1.6, brickW - 3.2, brickH - 3.2);
      // A lit top edge and a shadowed bottom edge give the bond some relief.
      ctx.fillStyle = "rgba(248,238,226,0.16)";
      ctx.fillRect(x + 1.6, y + 1.6, brickW - 3.2, 1.2);
      ctx.fillStyle = "rgba(38,28,22,0.22)";
      ctx.fillRect(x + 1.6, y + brickH - 3.4, brickW - 3.2, 1.6);
    }
  }
  for (let i = 0; i < 380; i++) {
    ctx.fillStyle = random.chance(0.5) ? "rgba(255,246,234,0.08)" : "rgba(40,30,24,0.1)";
    ctx.fillRect(random.range(0, 128), random.range(0, 128), random.range(1, 2.8), random.range(1, 2.4));
  }
  const texture = tex(element, 8);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** Damp run-off along the kerb: opaque at the kerb, gone at the pavement. */
export function kerbDampTexture(seed = 1337): THREE.CanvasTexture {
  const [element, ctx] = canvas(64, 256);
  const random = new Random(seed);
  ctx.clearRect(0, 0, 64, 256);
  const gradient = ctx.createLinearGradient(0, 0, 64, 0);
  gradient.addColorStop(0, "rgba(30,28,24,0.5)");
  gradient.addColorStop(0.45, "rgba(34,32,26,0.28)");
  gradient.addColorStop(1, "rgba(36,34,28,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 256);
  // Damp patches break the strip into runs instead of one painted band.
  ctx.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 42; i++) {
    const y = random.range(0, 256);
    ctx.fillStyle = `rgba(0,0,0,${random.range(0.1, 0.5)})`;
    ctx.beginPath();
    ctx.ellipse(random.range(0, 64), y, random.range(4, 16), random.range(2, 9), 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
  const texture = tex(element, 4);
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** Cast-iron service cover: round lid, valve box or a kerb-side gully grate. */
export function coverTexture(kind: "round" | "valve" | "grate"): THREE.CanvasTexture {
  const [element, ctx] = canvas(128);
  if (kind === "grate") {
    ctx.fillStyle = "#3c3a36";
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = "#191a19";
    for (let i = 0; i < 7; i++) ctx.fillRect(12 + i * 16, 10, 7, 108);
    ctx.fillStyle = "rgba(150,142,126,0.28)";
    ctx.fillRect(0, 0, 128, 4);
    ctx.fillRect(0, 124, 128, 4);
    return tex(element);
  }
  const round = kind === "round";
  ctx.clearRect(0, 0, 128, 128);
  ctx.fillStyle = "#4a4843";
  if (round) {
    ctx.beginPath();
    ctx.arc(64, 64, 60, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillRect(8, 8, 112, 112);
  }
  // Rim, then a field of cast-in diamonds, the way a real cover is patterned.
  ctx.strokeStyle = "rgba(24,23,21,0.65)";
  ctx.lineWidth = 5;
  if (round) {
    ctx.beginPath();
    ctx.arc(64, 64, 56, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.strokeRect(11, 11, 106, 106);
  }
  const random = new Random(kind === "round" ? 21 : 43);
  ctx.fillStyle = "rgba(150,144,130,0.24)";
  if (round) {
    for (let ring = 0; ring < 3; ring++) {
      const radius = 14 + ring * 14;
      const count = 8 + ring * 6;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + ring * 0.2;
        ctx.fillRect(64 + Math.cos(angle) * radius - 2, 64 + Math.sin(angle) * radius - 2, 4, 4);
      }
    }
  } else {
    for (let i = 0; i < 90; i++) {
      const x = random.range(18, 110);
      const y = random.range(18, 110);
      ctx.fillRect(x, y, 3.4, 3.4);
    }
  }
  return tex(element);
}
