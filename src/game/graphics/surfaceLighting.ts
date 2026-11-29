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
  morning: 0.08,
  day: 0.025,
  sunset: 0.65,
  night: 1.6,
};
const SHOP_EMISSION: Record<TimeOfDay, number> = {
  morning: 0.05,
  day: 0.015,
  sunset: 0.24,
  night: 0.65,
};

export function surfaceLighting(time: TimeOfDay, weather: WeatherMode): SurfaceLighting {
  const rain = weather === "rain";
  const night = time === "night";
  return {
    windowEmission: WINDOW_EMISSION[time] ?? WINDOW_EMISSION.sunset,
    shopEmission: SHOP_EMISSION[time] ?? SHOP_EMISSION.sunset,
    asphaltTint: rain ? "#b7bec0" : "#ffffff",
    asphaltRoughness: rain ? 0.52 : 0.86,
    // Water and asphalt are dielectrics; the wet look comes from smoothness and environment.
    asphaltMetalness: 0,
    asphaltEnvironment: rain ? 1.0 : 0.72,
    reflectionSun: (night ? 0.6 : 2.5) * (rain ? 0.4 : 1),
    reflectionSky: (night ? 0.2 : 0.6) * (rain ? 0.75 : 1),
  };
}
