/**
 * Dynamic resolution: a fixed device pixel ratio cannot know how heavy the frame
 * is, and a 3x phone screen at ratio 2.5 renders nine times the pixels of a 1x
 * canvas. This controller keeps the drawing buffer inside a pixel budget and
 * nudges the ratio from measured frame time, so a slow device simply renders
 * fewer pixels instead of dropping to single-digit FPS.
 */
export interface PixelBudget {
  maxPixels: number;
  minRatio: number;
  maxRatio: number;
}

/** Frame time above this means "too heavy", in milliseconds. */
const SLOW_FRAME_MS = 1000 / 38;
/** Frame time below this means there is headroom, in milliseconds. */
const FAST_FRAME_MS = 1000 / 57;
/** Ignore the first frames: shader compilation and texture upload dominate them. */
const SETTLE_SAMPLES = 20;

export class DynamicResolution {
  private average = 0;
  private samples = 0;
  private sinceChange = 0;
  private ratio: number;
  private readonly budget: PixelBudget;

  constructor(initial: number, budget: PixelBudget) {
    this.budget = budget;
    this.ratio = this.clamp(initial);
  }

  private clamp(ratio: number): number {
    const value = Number.isFinite(ratio) ? ratio : 1;
    return Math.min(this.budget.maxRatio, Math.max(this.budget.minRatio, value));
  }

  current(): number {
    return this.ratio;
  }

  /** Feed one frame; returns a new ratio when it should change, otherwise null. */
  update(deltaSeconds: number): number | null {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0 || deltaSeconds > 1) return null;
    const frameMs = deltaSeconds * 1000;
    this.samples++;
    this.average = this.samples === 1 ? frameMs : this.average * 0.9 + frameMs * 0.1;
    if (this.samples < SETTLE_SAMPLES) return null;

    this.sinceChange += deltaSeconds;
    // Change at most once a second and only for a sustained mismatch, which keeps
    // the picture from pulsing on a single slow frame.
    if (this.sinceChange < 1) return null;

    const previous = this.ratio;
    if (this.average > SLOW_FRAME_MS) this.ratio = this.clamp(this.ratio * 0.86);
    else if (this.average < FAST_FRAME_MS) this.ratio = this.clamp(this.ratio * 1.07);
    if (Math.abs(this.ratio - previous) < 1e-3) {
      // Still report the settled value so callers can stop re-applying it.
      this.sinceChange = 0.5;
      return null;
    }
    this.sinceChange = 0;
    return this.ratio;
  }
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
