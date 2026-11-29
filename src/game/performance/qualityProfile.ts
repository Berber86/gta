/**
 * What a device actually pays for. The old split was binary ("performance" or
 * not), so a phone either ran every effect or none, and the effect that costs
 * the most — scene overdraw from thousands of palm leaves — was never the one
 * that got dropped. The profile makes the trade-offs explicit and testable.
 */
export type QualityTier = "low" | "medium" | "high";

export interface PointLightBudget {
  /** How many street lamps may hold a real light source at once. */
  streetLamps: number;
  /** True when the player car may cast headlight spot lights. */
  headlights: boolean;
}

export interface QualityProfile {
  tier: QualityTier;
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
    bloom: 1,
    ao: true,
    shadowScale: 1,
    shadowUpdatesPerSecond: 60,
    palmFronds: 19,
    trafficDetails: true,
    trafficShadows: true,
    clouds: 5,
    pedestrians: 40,
    pointLights: { streetLamps: 4, headlights: true },
  },
  medium: {
    tier: "medium",
    // AO off is the single biggest post-processing saving; bloom stays because
    // it carries the sunset look.
    bloom: 0.85,
    ao: false,
    shadowScale: 0.5,
    shadowUpdatesPerSecond: 30,
    palmFronds: 11,
    trafficDetails: true,
    trafficShadows: false,
    clouds: 4,
    pedestrians: 28,
    pointLights: { streetLamps: 2, headlights: true },
  },
  low: {
    tier: "low",
    bloom: 0.55,
    ao: false,
    shadowScale: 0.25,
    shadowUpdatesPerSecond: 12,
    // A crown of nine fronds still reads as a palm in silhouette.
    palmFronds: 9,
    trafficDetails: false,
    trafficShadows: false,
    clouds: 2,
    pedestrians: 14,
    // The player car keeps one headlight pair; street lamps become emissive
    // only, which removes four dynamic lights from every material.
    pointLights: { streetLamps: 0, headlights: true },
  },
};

export function qualityProfile(tier: QualityTier): QualityProfile {
  return QUALITY_PROFILES[tier] ?? QUALITY_PROFILES.medium;
}

/**
 * Touch devices start at medium and drop to low on decline; desktops start at
 * high. Auto is allowed to move one step at a time so the picture never jumps.
 */
export function startingTier(touch: boolean): QualityTier {
  return touch ? "medium" : "high";
}

export function stepDown(tier: QualityTier): QualityTier {
  if (tier === "high") return "medium";
  return "low";
}

export function stepUp(tier: QualityTier): QualityTier {
  if (tier === "low") return "medium";
  return "high";
}

/** Shadow map size for a profile, clamped to a sane power of two. */
export function shadowMapSize(profile: QualityProfile, base = 2048): number {
  const size = Math.round(base * profile.shadowScale);
  const power = Math.pow(2, Math.round(Math.log2(Math.max(256, size))));
  return Math.min(2048, Math.max(256, power));
}

/** Explicit setting overrides auto-adaptation, but never the tier's own limits. */
export function resolveTier(graphics: "auto" | "high" | "performance", touch: boolean, autoTier: QualityTier): QualityTier {
  if (graphics === "high") return "high";
  if (graphics === "performance") return "low";
  return autoTier ?? startingTier(touch);
}
