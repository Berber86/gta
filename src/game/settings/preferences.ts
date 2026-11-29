import type { TimeOfDay, WeatherMode } from "../graphics/atmosphere";
import type { ResolutionMode } from "../performance/quality";

export type GraphicsMode = "auto" | "high" | "performance";
export type CameraMode = "near" | "standard" | "far";
export type SpeedUnit = "kmh" | "mph";

export interface Preferences {
  graphics: GraphicsMode;
  resolution: ResolutionMode;
  camera: CameraMode;
  unit: SpeedUnit;
  steering: number;
  showFps: boolean;
  showTouchControls: boolean;
  vehicleColor: string;
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
}

export const VEHICLE_COLORS = [
  { value: "#f2f2f0", label: "Жемчужный" },
  { value: "#b22b2d", label: "Красный" },
  { value: "#263f69", label: "Синий" },
  { value: "#303338", label: "Графит" },
  { value: "#c4a56d", label: "Песочный" },
  { value: "#36635a", label: "Зелёный" },
] as const;

export const DEFAULT_PREFERENCES: Preferences = {
  graphics: "auto",
  resolution: "sharp",
  camera: "standard",
  unit: "kmh",
  steering: 1,
  showFps: true,
  showTouchControls: true,
  vehicleColor: VEHICLE_COLORS[0].value,
  timeOfDay: "sunset",
  weather: "clear",
};

function includes<T extends string>(items: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (items as readonly string[]).includes(value);
}

/** Reject invalid or stale values rather than trusting browser storage. */
export function sanitizePreferences(value: unknown): Preferences {
  const input = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const steering = typeof input.steering === "number" && Number.isFinite(input.steering)
    ? Math.max(0.6, Math.min(1.4, input.steering))
    : DEFAULT_PREFERENCES.steering;
  return {
    graphics: includes(["auto", "high", "performance"] as const, input.graphics) ? input.graphics : DEFAULT_PREFERENCES.graphics,
    resolution: includes(["balanced", "sharp", "maximum"] as const, input.resolution) ? input.resolution : DEFAULT_PREFERENCES.resolution,
    camera: includes(["near", "standard", "far"] as const, input.camera) ? input.camera : DEFAULT_PREFERENCES.camera,
    unit: includes(["kmh", "mph"] as const, input.unit) ? input.unit : DEFAULT_PREFERENCES.unit,
    steering,
    timeOfDay: includes(["morning", "day", "sunset", "night"] as const, input.timeOfDay) ? input.timeOfDay : DEFAULT_PREFERENCES.timeOfDay,
    weather: includes(["clear", "rain"] as const, input.weather) ? input.weather : DEFAULT_PREFERENCES.weather,
    showFps: typeof input.showFps === "boolean" ? input.showFps : DEFAULT_PREFERENCES.showFps,
    showTouchControls: typeof input.showTouchControls === "boolean" ? input.showTouchControls : DEFAULT_PREFERENCES.showTouchControls,
    vehicleColor: VEHICLE_COLORS.some((color) => color.value === input.vehicleColor)
      ? input.vehicleColor as string
      : DEFAULT_PREFERENCES.vehicleColor,
  };
}

export function displaySpeed(kmh: number, unit: SpeedUnit): number {
  const speed = Number.isFinite(kmh) ? Math.max(0, kmh) : 0;
  return Math.round(unit === "mph" ? speed * 0.621371 : speed);
}

export function cameraDistance(mode: CameraMode): number {
  if (mode === "near") return 5.9;
  if (mode === "far") return 9.2;
  return 7.2;
}
