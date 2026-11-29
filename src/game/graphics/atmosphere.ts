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
  skyTurbidity: number;
  skyRayleigh: number;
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
    sunDirection: { x: 0.7, y: 0.45, z: -0.55 },
    sunColor: "#ffe0bc",
    sunIntensity: 3.4,
    skyColor: "#a7c8ef",
    groundColor: "#8b7968",
    hemisphereIntensity: 0.7,
    ambientColor: "#dce9ff",
    ambientIntensity: 0.12,
    fogColor: "#c1cbd0",
    fogNear: 130,
    fogFar: 650,
    backgroundColor: "#b4cbd7",
    skyTop: "#4477ad",
    skyMiddle: "#90b7d6",
    skyHorizon: "#f1d4b4",
    skyGround: "#605a58",
    cloudColor: "#f5e8df",
    cloudOpacity: 0.5,
    skyTurbidity: 4,
    skyRayleigh: 1.5,
    exposure: 0.98,
    bloom: 0.26,
    stars: 0,
    streetLights: 0,
  },
  day: {
    id: "day",
    label: "День",
    description: "Ясный дневной свет и нейтральные цвета города.",
    sunDirection: { x: -0.5, y: 0.9, z: 0.25 },
    sunColor: "#fff2db",
    sunIntensity: 3.8,
    skyColor: "#a5cfff",
    groundColor: "#8c8776",
    hemisphereIntensity: 0.78,
    ambientColor: "#edf3ff",
    ambientIntensity: 0.12,
    fogColor: "#c5d2d5",
    fogNear: 170,
    fogFar: 720,
    backgroundColor: "#a7c6df",
    skyTop: "#3572ae",
    skyMiddle: "#83b4df",
    skyHorizon: "#d7e2df",
    skyGround: "#68665d",
    cloudColor: "#fffaf1",
    cloudOpacity: 0.42,
    skyTurbidity: 3,
    skyRayleigh: 1.35,
    exposure: 1,
    bloom: 0.2,
    stars: 0,
    streetLights: 0,
  },
  sunset: {
    id: "sunset",
    label: "Закат",
    description: "Тёплый свет, длинные тени и мягкая дымка.",
    sunDirection: { x: -0.3, y: 0.55, z: 0.78 },
    sunColor: "#ffd8ae",
    sunIntensity: 4.2,
    skyColor: "#9fbde6",
    groundColor: "#7d5c43",
    hemisphereIntensity: 0.55,
    ambientColor: "#ffe0c0",
    ambientIntensity: 0.08,
    fogColor: "#dcb79c",
    fogNear: 110,
    fogFar: 620,
    backgroundColor: "#e3b494",
    skyTop: "#2d4f8a",
    skyMiddle: "#7fa7d6",
    skyHorizon: "#f2b27c",
    skyGround: "#3a2f28",
    cloudColor: "#ffd9c2",
    cloudOpacity: 0.52,
    skyTurbidity: 5,
    skyRayleigh: 1.6,
    exposure: 0.95,
    bloom: 0.32,
    stars: 0,
    streetLights: 0.2,
  },
  night: {
    id: "night",
    label: "Ночь",
    description: "Лунный свет, звёзды и работающие уличные фонари.",
    sunDirection: { x: -0.4, y: 0.65, z: 0.65 },
    sunColor: "#a8c9ff",
    sunIntensity: 0.75,
    skyColor: "#7e9cc5",
    groundColor: "#403b42",
    hemisphereIntensity: 0.32,
    ambientColor: "#8ea7cb",
    ambientIntensity: 0.12,
    fogColor: "#283745",
    fogNear: 95,
    fogFar: 480,
    backgroundColor: "#101d35",
    skyTop: "#091527",
    skyMiddle: "#182b4c",
    skyHorizon: "#40526c",
    skyGround: "#1d202b",
    cloudColor: "#8294b1",
    cloudOpacity: 0.2,
    skyTurbidity: 2,
    skyRayleigh: 1,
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
    skyTurbidity: Math.max(8, profile.skyTurbidity),
    exposure: profile.exposure * 0.94,
    stars: 0,
  };
}

export function normalizedDirection(direction: Direction3): Direction3 {
  const length = Math.hypot(direction.x, direction.y, direction.z);
  if (!Number.isFinite(length) || length < 0.00001) return { x: 0, y: 1, z: 0 };
  return { x: direction.x / length, y: direction.y / length, z: direction.z / length };
}
