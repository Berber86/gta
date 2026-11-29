/**
 * Pixel budget: a 2.5x phone screen would render nine times the pixels of a 1x
 * canvas. The budget caps the drawing buffer for the chosen quality tier, but it
 * is a fixed cap — the ratio is not adjusted while driving, so the picture does
 * not change under the player's hands.
 */
export interface PixelBudget {
  maxPixels: number;
  minRatio: number;
  maxRatio: number;
}

/** Device ratio capped by the user preset and by the total pixel budget. */
export function pixelRatioFor(requested: number, width: number, height: number, budget: PixelBudget): number {
  const safe = (value: number, fallback: number) => (Number.isFinite(value) && value > 0 ? value : fallback);
  const w = safe(width, 1);
  const h = safe(height, 1);
  const byArea = Math.sqrt(budget.maxPixels / (w * h));
  const capped = Math.min(safe(requested, 1), byArea, budget.maxRatio);
  return Math.max(budget.minRatio, capped);
}

/** Budget in device pixels per quality tier. */
export const PIXEL_BUDGETS = {
  high: 3_700_000,
  medium: 2_000_000,
  low: 1_000_000,
} as const;
