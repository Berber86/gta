/**
 * Stylized sun glow used by the day sky dome.
 *
 * The physical sky shader that used to render the dome produced HDR radiances
 * that the (untone-mapped) effect chain clipped per channel: the horizon and
 * the solar aureole turned into flat white-cyan plateaus. The dome therefore
 * renders authored preset colors and adds a bounded glow around the sun so the
 * picture keeps a gradient and the sun reads as a small disc with a soft halo.
 *
 * The GLSL in `SunSky.tsx` mirrors these functions; keep both in sync.
 */

export interface SkyGlowParams {
  /** Broad aureole that warms the sky toward the sun. */
  glowGain: number;
  glowPower: number;
  /** Tight bright core right around the disc. */
  coreGain: number;
  corePower: number;
  /** Apparent disc diameter in degrees (the real sun is ~0.53°). */
  discDegrees: number;
  discGain: number;
}

export const SKY_GLOW: SkyGlowParams = {
  glowGain: 0.35,
  glowPower: 5,
  coreGain: 0.85,
  corePower: 80,
  discDegrees: 1.6,
  discGain: 1.0,
};

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Soft-edged disc: 1 at the center, 0 outside `discDegrees` diameter. */
export function sunDisc(cosTheta: number, discDegrees: number = SKY_GLOW.discDegrees): number {
  const edgeIn = Math.cos(((discDegrees * 0.32) * Math.PI) / 180);
  const edgeOut = Math.cos(((discDegrees * 0.45) * Math.PI) / 180);
  return smoothstep(edgeOut, edgeIn, cosTheta);
}

/** Total additive glow (disc included) around the sun for a view direction. */
export function sunGlowStrength(cosTheta: number, params: SkyGlowParams = SKY_GLOW): number {
  const c = Math.max(0, cosTheta);
  return (
    params.glowGain * Math.pow(c, params.glowPower) +
    params.coreGain * Math.pow(c, params.corePower) +
    params.discGain * sunDisc(c, params.discDegrees)
  );
}

export interface SkyBandWeights {
  ground: number;
  horizon: number;
  middle: number;
  top: number;
}

/**
 * Vertical gradient weights for the four authored sky colors. The weights are
 * smooth, non-negative and always sum to one, so the dome output never exceeds
 * the brightest preset color plus the (bounded) sun glow.
 */
export function skyBandWeights(elevation: number): SkyBandWeights {
  const below = smoothstep(-0.22, 0.02, elevation);
  const horizonMix = smoothstep(0, 0.3, elevation);
  const topMix = smoothstep(0.28, 0.75, elevation);
  return {
    ground: 1 - below,
    horizon: below * (1 - horizonMix),
    middle: below * horizonMix * (1 - topMix),
    top: below * horizonMix * topMix,
  };
}
