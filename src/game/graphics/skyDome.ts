/**
 * Stylised sky dome: horizon gradient, warm band around the sun, visible disc,
 * glow and (optionally) stars. Every preset uses the same dome, so the drawn
 * sky, the reflected environment and the light direction stay consistent.
 */
export interface SkyDomeOptions {
  top: string;
  middle: string;
  horizon: string;
  ground: string;
  /** Normalised direction towards the sun. */
  sunDirection: { x: number; y: number; z: number };
  /** Colour of the halo hugging the horizon opposite the sun (sunset haze). */
  sunGlow?: string;
  /** 0 hides the disc (overcast/night), 1 is a full sunset disc. */
  sunDisc?: number;
  /** Star brightness, 0..1. */
  stars?: number;
  /** Vertical exponent shaping the gradient; higher = tighter horizon band. */
  horizonPower?: number;
}

const clamp01 = (value: number) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

export const SKY_DOME_VERTEX = `
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const SKY_DOME_FRAGMENT = `
  uniform vec3 uTop;
  uniform vec3 uMiddle;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  uniform vec3 uSunColor;
  uniform vec3 uSunDirection;
  uniform float uSunDisc;
  uniform float uStars;
  uniform float uHorizonPower;

  varying vec3 vDirection;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  void main() {
    vec3 direction = normalize(vDirection);
    float elevation = direction.y;
    float above = smoothstep(-0.02, 0.62, elevation);
    float ground = smoothstep(-0.22, -0.01, elevation);
    float tight = pow(clamp(above, 0.0, 1.0), uHorizonPower);

    vec3 sky = mix(uHorizon, uMiddle, tight);
    sky = mix(sky, uTop, pow(tight, 1.7));
    vec3 color = mix(uGround, sky, ground);

    // Sun: tight disc, a wide warm glow and a horizon band that reads as haze.
    float cosAngle = dot(direction, normalize(uSunDirection));
    float disc = smoothstep(0.9995, 0.99985, cosAngle) * uSunDisc;
    float glow = pow(max(cosAngle, 0.0), 220.0) * 0.85 * uSunDisc;
    float band = pow(max(cosAngle, 0.0), 5.0) * 0.35 * uSunDisc;
    color += uSunColor * (band + glow);
    color = mix(color, uSunColor, clamp(disc, 0.0, 1.0));

    // Sparse stars, only well above the horizon and only when requested.
    if (uStars > 0.001 && elevation > 0.16) {
      vec3 cell = floor(direction * 320.0);
      float star = hash(cell);
      float sparkle = smoothstep(0.9975, 1.0, star);
      float fade = smoothstep(0.16, 0.5, elevation) * uStars;
      color += vec3(0.82, 0.88, 1.0) * sparkle * fade * 1.6;
    }

    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

export function skyDomeUniforms(options: SkyDomeOptions) {
  // R3F/three need plain objects here; colours are created by the caller so this
  // module stays free of renderer imports and can be unit tested.
  return {
    top: options.top,
    middle: options.middle,
    horizon: options.horizon,
    ground: options.ground,
    sunDirection: options.sunDirection,
    sunDisc: clamp01(options.sunDisc ?? 0),
    stars: clamp01(options.stars ?? 0),
    // Below 1 the zenith colour would bleed into the horizon and kill the haze.
    horizonPower: Number.isFinite(options.horizonPower) ? Math.max(1, options.horizonPower!) : 1,
  };
}
