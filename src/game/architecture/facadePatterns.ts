/** Texture-space details correspond to a 7.2 by 12.8 metre facade tile. */
export interface FacadePattern {
  windowWidth: number;
  windowHeight: number;
  bays: number;
  masonry: "ashlar" | "panels" | "brick" | "stucco" | "curtain" | "deco";
  horizontalFrame: boolean;
}

export const FACADE_PATTERNS: readonly FacadePattern[] = [
  { windowWidth: 0.30, windowHeight: 0.50, bays: 2, masonry: "ashlar", horizontalFrame: true },
  { windowWidth: 0.34, windowHeight: 0.58, bays: 2, masonry: "panels", horizontalFrame: false },
  { windowWidth: 0.25, windowHeight: 0.54, bays: 2, masonry: "brick", horizontalFrame: true },
  { windowWidth: 0.28, windowHeight: 0.63, bays: 2, masonry: "stucco", horizontalFrame: false },
  { windowWidth: 0.38, windowHeight: 0.68, bays: 3, masonry: "curtain", horizontalFrame: false },
  { windowWidth: 0.27, windowHeight: 0.48, bays: 2, masonry: "deco", horizontalFrame: true },
];

export function facadePattern(variant: number): FacadePattern {
  const safe = Number.isFinite(variant) ? Math.abs(Math.trunc(variant)) : 0;
  return FACADE_PATTERNS[safe % FACADE_PATTERNS.length];
}

/** Paint architectural joints before the windows, so glazing remains unobstructed. */
export function paintFacadePattern(ctx: CanvasRenderingContext2D, variant: number, width: number, height: number) {
  const pattern = facadePattern(variant);
  ctx.save();
  ctx.lineWidth = 2;
  switch (pattern.masonry) {
    case "ashlar": {
      // Large dressed-stone blocks, offset by half a block in alternating courses.
      const rows = 16;
      const columns = 4;
      const rowHeight = height / rows;
      const blockWidth = width / columns;
      ctx.strokeStyle = "rgba(56,46,37,0.18)";
      for (let row = 0; row < rows; row++) {
        const y = row * rowHeight;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        for (let column = -1; column <= columns; column++) {
          const x = (column + (row % 2) * 0.5) * blockWidth;
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + rowHeight);
        }
        ctx.stroke();
      }
      break;
    }
    case "panels": {
      ctx.strokeStyle = "rgba(30,42,46,0.24)";
      for (let x = 0; x <= width; x += width / 8) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      break;
    }
    case "brick": {
      // The facade generator paints running-bond brick; add subtle vertical joints.
      ctx.fillStyle = "rgba(40,23,17,0.11)";
      for (let x = 0; x < width; x += width / 4) ctx.fillRect(x, 0, 4, height);
      break;
    }
    case "stucco": {
      ctx.fillStyle = "rgba(255,250,224,0.13)";
      for (let x = 0; x < width; x += width / 4) ctx.fillRect(x, 0, 9, height);
      break;
    }
    case "curtain": {
      ctx.fillStyle = "rgba(22,31,37,0.26)";
      for (let x = 0; x < width; x += width / 12) ctx.fillRect(x, 0, 6, height);
      break;
    }
    case "deco": {
      // Paired stripes are characteristic of streamlined vertical facades.
      ctx.fillStyle = "rgba(255,225,181,0.24)";
      for (let x = 0; x < width; x += width / 4) {
        ctx.fillRect(x + 8, 0, 4, height);
        ctx.fillRect(x + 17, 0, 4, height);
      }
      break;
    }
  }
  ctx.restore();
}
