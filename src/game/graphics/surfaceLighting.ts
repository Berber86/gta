import type { TimeOfDay, WeatherMode } from "./atmosphere.ts";

/** Coordinated material response. Intensities are intentionally not exposure values. */
export interface SurfaceLighting {
  windowEmission: number;
  shopEmission: number;
  asphaltTint: string;
  asphaltRoughness: number;
  asphaltMetalness: number;
  asphaltEnvironment: number;
  reflectionSun: number;
  reflectionSky: number;
}

const WINDOW_EMISSION: Record<TimeOfDay, number> = {
  morning: 0.065,
  day: 0.015,
  sunset: 0.44,
  night: 1.58,
};
const SHOP_EMISSION: Record<TimeOfDay, number> = {
  morning: 0.045,
  day: 0.015,
  sunset: 0.29,
  night: 0.78,
};

export function surfaceLighting(time: TimeOfDay, weather: WeatherMode): SurfaceLighting {
  const rain = weather === "rain";
  const night = time === "night";
  return {
    windowEmission: WINDOW_EMISSION[time] ?? WINDOW_EMISSION.sunset,
    shopEmission: SHOP_EMISSION[time] ?? SHOP_EMISSION.sunset,
    asphaltTint: rain ? "#adb6ba" : "#ffffff",
    asphaltRoughness: rain ? 0.28 : time === "sunset" ? 0.72 : 0.90,
    // Water and asphalt are dielectrics; the wet look comes from smoothness and environment.
    asphaltMetalness: 0,
    asphaltEnvironment: rain ? 1.55 : time === "sunset" ? 1.05 : 0.62,
    reflectionSun: (night ? 0.65 : 3.25) * (rain ? 0.42 : 1),
    reflectionSky: (night ? 0.22 : 0.80) * (rain ? 0.78 : 1),
  };
}
