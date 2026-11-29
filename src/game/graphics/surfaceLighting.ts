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
  sunset: 0.38,
  night: 1.58,
};
const SHOP_EMISSION: Record<TimeOfDay, number> = {
  morning: 0.045,
  day: 0.015,
  sunset: 0.26,
  night: 0.78,
};

export function surfaceLighting(time: TimeOfDay, weather: WeatherMode): SurfaceLighting {
  const rain = weather === "rain";
  const night = time === "night";
  return {
    windowEmission: WINDOW_EMISSION[time] ?? WINDOW_EMISSION.sunset,
    shopEmission: SHOP_EMISSION[time] ?? SHOP_EMISSION.sunset,
    asphaltTint: rain ? "#adb6ba" : "#ffffff",
    asphaltRoughness: rain ? 0.26 : time === "sunset" ? 0.64 : 0.72,
    // Water and asphalt are dielectrics; the wet look comes from smoothness and environment.
    asphaltMetalness: 0,
    asphaltEnvironment: rain ? 1.85 : time === "sunset" ? 1.55 : 1.25,
    reflectionSun: (night ? 0.65 : 3.0) * (rain ? 0.42 : 1),
    reflectionSky: (night ? 0.22 : 0.76) * (rain ? 0.78 : 1),
  };
}
