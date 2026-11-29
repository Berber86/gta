/** Render resolution is independent of post-processing and never follows FPS. */
export type ResolutionMode = "balanced" | "sharp" | "maximum";

export const RESOLUTION_LIMITS: Record<ResolutionMode, number> = {
  balanced: 1.25,
  sharp: 1.75,
  maximum: 2.5,
};

/** Cap to the physical display density: do not supersample low-density displays. */
export function requestedPixelRatio(mode: ResolutionMode, deviceRatio: number): number {
  const device = Number.isFinite(deviceRatio) && deviceRatio > 0 ? deviceRatio : 1;
  const limit = RESOLUTION_LIMITS[mode] ?? RESOLUTION_LIMITS.sharp;
  return Math.min(device, limit);
}

export interface RenderLimits {
  maxTextureSize: number;
  maxRenderbufferSize: number;
  maxViewportWidth: number;
  maxViewportHeight: number;
}

/** Respect actual GPU framebuffer and viewport dimensions, including rotation. */
export function fitPixelRatio(requested: number, width: number, height: number, limits: RenderLimits): number {
  const ratio = Number.isFinite(requested) && requested > 0 ? requested : 1;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return ratio;
  const positiveLimit = (value: number) => Number.isFinite(value) && value > 0 ? value : Infinity;
  const maxWidth = Math.min(positiveLimit(limits.maxTextureSize), positiveLimit(limits.maxRenderbufferSize), positiveLimit(limits.maxViewportWidth));
  const maxHeight = Math.min(positiveLimit(limits.maxTextureSize), positiveLimit(limits.maxRenderbufferSize), positiveLimit(limits.maxViewportHeight));
  // Round down, rather than up, to avoid allocating past a device limit.
  const result = Math.min(ratio, maxWidth / width, maxHeight / height);
  const rounded = Math.floor(result * 1000) / 1000;
  return rounded > 0 ? rounded : Math.max(Number.EPSILON, result);
}

/** The driver may expose no anisotropic filtering; never assume a fixed maximum. */
export function supportedAnisotropy(maximum: number, desired = 8): number {
  const max = Number.isFinite(maximum) && maximum >= 1 ? Math.floor(maximum) : 1;
  const target = Number.isFinite(desired) && desired >= 1 ? Math.floor(desired) : 1;
  return Math.min(max, target);
}
