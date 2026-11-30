/** Artist-authored daylight presets. All values are used by the renderer. */
export type TimeOfDay = "morning" | "day" | "sunset" | "night";
export type WeatherMode = "clear" | "rain";

export interface Direction3 {
  x: number;
  y: number;
  z: number;
}

export interface AtmosphereProfile {
  id: TimeOfDay;
  label: string;
  description: string;
  sunDirection: Direction3;
  sunColor: string;
  sunIntensity: number;
  skyColor: string;
  groundColor: string;
  hemisphereIntensity: number;
  ambientColor: string;
  ambientIntensity: number;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  backgroundColor: string;
  skyTop: string;
  skyMiddle: string;
  skyHorizon: string;
  skyGround: string;
  cloudColor: string;
  cloudOpacity: number;
  /** Vertical extent of the cloud volume; flat decks for hazy presets. */
  cloudHeight: number;
  /** Colour of the warm halo around the sun; also tints the sky dome disc. */
  sunGlow: string;
  /** Visible sun disc intensity, 0..1. */
  sunDisc: number;
  /** Vertical falloff of the horizon haze, higher = tighter band. */
  horizonPower: number;
  exposure: number;
  bloom: number;
  stars: number;
  streetLights: number;
}

export const ATMOSPHERES: Record<TimeOfDay, AtmosphereProfile> = {
  morning: {
    id: "morning",
    label: "Утро",
    description: "Прохладное небо и мягкий низкий солнечный свет.",
    // Low side light: long shadows across the avenue instead of a noon wash.
    sunDirection: { x: 0.66, y: 0.36, z: -0.66 },
    sunColor: "#ffdfba",
    sunIntensity: 3.1,
    skyColor: "#a9c9ee",
    groundColor: "#8a7666",
    hemisphereIntensity: 0.62,
    ambientColor: "#dce9ff",
    ambientIntensity: 0.1,
    // Fog equals the sky's horizon colour: where the fogged distance meets the
    // dome there must be no edge at all, and the far city has to stay readable.
    fogColor: "#f2d9c0",
    fogNear: 90,
    fogFar: 1000,
    backgroundColor: "#b8c9d4",
    skyTop: "#2f5f96",
    skyMiddle: "#86aed6",
    skyHorizon: "#f2d9c0",
    skyGround: "#5d5754",
    cloudColor: "#f6e7dc",
    cloudOpacity: 0.5,
    cloudHeight: 5,
    sunGlow: "#ffd9ae",
    sunDisc: 0.35,
    horizonPower: 1.8,
    exposure: 0.96,
    bloom: 0.26,
    stars: 0,
    streetLights: 0,
  },
  day: {
    id: "day",
    label: "День",
    description: "Ясный дневной свет и нейтральные цвета города.",
    sunDirection: { x: -0.46, y: 0.82, z: 0.32 },
    sunColor: "#fff4df",
    sunIntensity: 3.85,
    skyColor: "#a5cfff",
    groundColor: "#8c8776",
    hemisphereIntensity: 0.68,
    ambientColor: "#edf3ff",
    ambientIntensity: 0.085,
    fogColor: "#d6e8f2",
    fogNear: 145,
    fogFar: 1080,
    backgroundColor: "#a7c6df",
    skyTop: "#1a5cb8",
    skyMiddle: "#6db2eb",
    skyHorizon: "#d6e8f2",
    skyGround: "#605e56",
    cloudColor: "#fffaf1",
    cloudOpacity: 0.42,
    cloudHeight: 8,
    sunGlow: "#fff3dc",
    sunDisc: 0.2,
    horizonPower: 1.9,
    exposure: 1.0,
    bloom: 0.22,
    stars: 0,
    streetLights: 0,
  },
  sunset: {
    id: "sunset",
    label: "Закат",
    description: "Тёплый свет, длинные тени и мягкая дымка.",
    // The player looks down -z, so a sun ahead and to the left sits just inside
    // the frame: the avenue catches the flare, palms throw long shadows towards
    // the camera and the car keeps a warm rim light.
    sunDirection: { x: -0.62, y: 0.17, z: -0.77 },
    sunColor: "#ffbe76",
    sunIntensity: 4.95,
    skyColor: "#ffb384",
    groundColor: "#634030",
    hemisphereIntensity: 0.34,
    ambientColor: "#ffd4ab",
    ambientIntensity: 0.042,
    fogColor: "#ffad72",
    fogNear: 165,
    fogFar: 980,
    backgroundColor: "#e6aa85",
    skyTop: "#1f3a6e",
    skyMiddle: "#8292bc",
    skyHorizon: "#ffac72",
    skyGround: "#291d17",
    cloudColor: "#ffc8a4",
    cloudOpacity: 0.56,
    cloudHeight: 4,
    sunGlow: "#ffcb8e",
    sunDisc: 1,
    horizonPower: 1.98,
    exposure: 0.96,
    bloom: 0.38,
    stars: 0,
    streetLights: 0.25,
  },
  night: {
    id: "night",
    label: "Ночь",
    description: "Лунный свет, звёзды и работающие уличные фонари.",
    sunDirection: { x: -0.44, y: 0.58, z: 0.68 },
    sunColor: "#a8c9ff",
    sunIntensity: 0.7,
    skyColor: "#7e9cc5",
    groundColor: "#3c3840",
    hemisphereIntensity: 0.3,
    ambientColor: "#8ea7cb",
    ambientIntensity: 0.1,
    fogColor: "#40536f",
    fogNear: 60,
    fogFar: 780,
    backgroundColor: "#101d35",
    skyTop: "#0a1526",
    skyMiddle: "#1b2f52",
    skyHorizon: "#40536f",
    skyGround: "#1a1d27",
    cloudColor: "#7b8ca8",
    cloudOpacity: 0.2,
    cloudHeight: 6,
    sunGlow: "#c6d8ff",
    sunDisc: 0.45,
    horizonPower: 1.9,
    exposure: 1,
    bloom: 0.42,
    stars: 1,
    streetLights: 1,
  },
};

export const TIME_OPTIONS = Object.values(ATMOSPHERES);

export function getAtmosphere(time: TimeOfDay): AtmosphereProfile {
  return ATMOSPHERES[time] ?? ATMOSPHERES.sunset;
}

/** Rain attenuates daylight and visibility without changing the selected time. */
export function weatherLighting(profile: AtmosphereProfile, weather: WeatherMode): AtmosphereProfile {
  if (weather !== "rain") return profile;
  return {
    ...profile,
    sunIntensity: profile.sunIntensity * 0.48,
    hemisphereIntensity: profile.hemisphereIntensity * 0.8,
    fogColor: profile.id === "night" ? "#293844" : "#9daaad",
    skyTop: profile.id === "night" ? "#111c2c" : "#627987",
    skyMiddle: profile.id === "night" ? "#26374c" : "#8d9ca2",
    skyHorizon: profile.id === "night" ? "#40515e" : "#b1b8b5",
    skyGround: profile.id === "night" ? "#1d202b" : "#60635e",
    streetLights: Math.max(profile.streetLights, 0.25),
    fogNear: Math.min(profile.fogNear, 80),
    fogFar: Math.min(profile.fogFar, 430),
    cloudColor: profile.id === "night" ? "#6a7a91" : "#a9b0b2",
    cloudOpacity: Math.min(0.8, profile.cloudOpacity + 0.25),
    cloudHeight: Math.min(3.5, profile.cloudHeight),
    // The disc disappears behind the deck; only ambient warmth remains.
    sunDisc: profile.sunDisc * 0.25,
    sunGlow: profile.id === "night" ? "#8fa3bd" : "#cfc0b2",
    exposure: profile.exposure * 0.94,
    stars: 0,
  };
}

export function normalizedDirection(direction: Direction3): Direction3 {
  const length = Math.hypot(direction.x, direction.y, direction.z);
  if (!Number.isFinite(length) || length < 0.00001) return { x: 0, y: 1, z: 0 };
  return { x: direction.x / length, y: direction.y / length, z: direction.z / length };
}

/** Minimum sun elevation used for shadows and the light rig, not for the disc. */
const MIN_SHADOW_ELEVATION = 0.3;

/**
 * Direction for the directional light. A sunset disc sits almost on the horizon,
 * but a light at that angle produces a degenerate shadow frustum and kilometres
 * of shadow acne, so the rig keeps a playable elevation while the dome still
 * draws the low sun.
 */
export function shadowDirection(direction: Direction3): Direction3 {
  const normalised = normalizedDirection(direction);
  if (normalised.y >= MIN_SHADOW_ELEVATION) return normalised;
  const horizontal = Math.hypot(normalised.x, normalised.z) || 1;
  // Keep the vector unit length so the light stays the same distance away.
  const horizontalLength = Math.sqrt(1 - MIN_SHADOW_ELEVATION * MIN_SHADOW_ELEVATION);
  return {
    x: (normalised.x / horizontal) * horizontalLength,
    y: MIN_SHADOW_ELEVATION,
    z: (normalised.z / horizontal) * horizontalLength,
  };
}

/** Stars are a night-only feature; other presets keep the sky clean. */
export function starOpacity(profile: AtmosphereProfile): number {
  return Math.max(0, Math.min(1, profile.stars * (profile.id === "night" ? 1 : 0)));
}

/**
 * Long shadows come from low sunlight, so the shadow frustum has to grow.
 *
 * The frustum used to be up to 128 m across and pinned to the world origin. That
 * is a 62 mm shadow texel on the high tier and 125 mm on medium/low -- coarser
 * than a wheel -- and the player drove out of it after a couple of hundred metres,
 * so the car lost its shadow entirely. The rig now follows the car, and a 40 m
 * half-extent covers everything that can be seen close by: the car, the pavement
 * furniture and the shopfronts it casts onto.
 */
export function shadowExtent(profile: AtmosphereProfile): number {
  const elevation = Math.max(MIN_SHADOW_ELEVATION, normalizedDirection(profile.sunDirection).y);
  const stretch = 1 + (1 - elevation) * 0.5;
  // Capped: a wider frustum would cost more shadow resolution than it returns.
  return Math.round(Math.min(42, 30 * stretch));
}
