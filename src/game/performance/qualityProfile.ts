/**
 * What a device actually pays for. The old split was binary ("performance" or
 * not), so a phone either ran every effect or none, and the effect that costs
 * the most — scene overdraw from thousands of palm leaves — was never the one
 * that got dropped. The profile makes the trade-offs explicit and testable.
 */
import type { GraphicsMode } from "../settings/preferences";

export type QualityTier = "low" | "medium" | "high";

export interface PointLightBudget {
  /** How many street lamps may hold a real light source at once. */
  streetLamps: number;
  /** True when the player car may cast headlight spot lights. */
  headlights: boolean;
}

export interface QualityProfile {
  tier: QualityTier;
  /** Fullscreen HDR composer (Bloom / N8AO / SMAA); skipped on mobile tiers. */
  postprocessing: boolean;
  /** Multiplier for the post-processing sun bloom. */
  bloom: number;
  /** Screen-space ambient occlusion is the most expensive pass. */
  ao: boolean;
  /** Fraction of the shadow map resolution of the high preset. */
  shadowScale: number;
  /** Shadows are re-rendered this many times per second instead of every frame. */
  shadowUpdatesPerSecond: number;
  /** Fronds per palm crown; the cheapest way to remove overdraw. */
  palmFronds: number;
  /** Procedural glass, trim and chrome detail on traffic cars. */
  trafficDetails: boolean;
  /** Traffic cars stop casting shadows, halving their cost in the shadow pass. */
  trafficShadows: boolean;
  /** Cloud volumes drawn in the sky. */
  clouds: number;
  /** Nearby pedestrians simulated and drawn. */
  pedestrians: number;
  pointLights: PointLightBudget;
}

export const QUALITY_PROFILES: Record<QualityTier, QualityProfile> = {
  high: {
    tier: "high",
    postprocessing: true,
    bloom: 1,
    ao: true,
    shadowScale: 1,
    shadowUpdatesPerSecond: 60,
    palmFronds: 19,
    trafficDetails: true,
    trafficShadows: true,
    clouds: 5,
    pedestrians: 36,
    pointLights: { streetLamps: 4, headlights: true },
  },
  medium: {
    tier: "medium",
    // Direct swapchain rendering skips the HDR FBO, mipmap bloom and 3-pass SMAA
    // that stall mobile tile GPUs down to single-digit FPS.
    postprocessing: false,
    bloom: 0.85,
    ao: false,
    // Half resolution over a tight 80 m frustum is a ~64 mm texel: enough for a
    // kerb and a wheel, which is what the reference frames show.
    shadowScale: 0.5,
    shadowUpdatesPerSecond: 18,
    palmFronds: 11,
    trafficDetails: true,
    trafficShadows: false,
    clouds: 3,
    pedestrians: 16,
    pointLights: { streetLamps: 1, headlights: true },
  },
  low: {
    tier: "low",
    postprocessing: false,
    bloom: 0.55,
    ao: false,
    // A quarter of the high map over the same frustum was a 160 mm texel, so every
    // shadow in the street was a soft blob. Medium resolution keeps the kerb line
    // readable; the update rate, not the texel, is what a phone can afford to cut.
    shadowScale: 0.5,
    shadowUpdatesPerSecond: 8,
    // A crown of nine fronds still reads as a palm in silhouette.
    palmFronds: 9,
    trafficDetails: false,
    trafficShadows: false,
    clouds: 2,
    pedestrians: 8,
    // The player car keeps one headlight pair; street lamps become emissive
    // only, which removes dynamic lights from every material.
    pointLights: { streetLamps: 0, headlights: true },
  },
};

export function qualityProfile(tier: QualityTier): QualityProfile {
  return QUALITY_PROFILES[tier] ?? QUALITY_PROFILES.medium;
}

/**
 * The tier comes straight from the player's setting. Nothing lowers it while the
 * game runs: a quality change must be something the player asked for, not a
 * surprise mid-drive.
 */
export function resolveTier(graphics: GraphicsMode): QualityTier {
  if (graphics === "high") return "high";
  if (graphics === "performance") return "low";
  return "medium";
}

/** One-line description of what the tier currently does, for the settings panel. */
export function tierSummary(tier: QualityTier): string {
  const profile = qualityProfile(tier);
  const shadow = profile.shadowScale === 1 ? "полные" : profile.shadowScale >= 0.5 ? "половинные" : "лёгкие";
  return [
    `тени: ${shadow}, ${profile.shadowUpdatesPerSecond} обн/с`,
    profile.ao ? "AO вкл." : "AO выкл.",
    `листьев на пальме: ${profile.palmFronds}`,
    `прохожих: ${profile.pedestrians}`,
  ].join(" · ");
}

/** Shadow map size for a profile, clamped to a sane power of two. */
export function shadowMapSize(profile: QualityProfile, base = 2048): number {
  const size = Math.round(base * profile.shadowScale);
  const power = Math.pow(2, Math.round(Math.log2(Math.max(256, size))));
  return Math.min(2048, Math.max(256, power));
}

