import type { TimeOfDay, WeatherMode } from "../graphics/atmosphere";
import type { ResolutionMode } from "../performance/quality";

/**
 * Graphics quality is chosen by the player and never switched behind their back.
 * The saved "auto" value survives as an alias for the device default only.
 */
export type GraphicsMode = "high" | "medium" | "performance";
export type LegacyGraphicsMode = GraphicsMode | "auto";

/** Device-appropriate default: a phone starts at medium, a desktop at high. */
export function defaultGraphicsMode(touch: boolean): GraphicsMode {
  return touch ? "medium" : "high";
}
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
  graphics: defaultGraphicsMode(false),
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

/**
 * Saved "auto" (or anything unknown) falls back to the device default instead of
 * re-enabling automatic switching.
 */
export function graphicsMode(value: unknown, touch = false): GraphicsMode {
  if (value === "high" || value === "medium" || value === "performance") return value;
  return defaultGraphicsMode(touch);
}

function includes<T extends string>(items: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (items as readonly string[]).includes(value);
}

/** Reject invalid or stale values rather than trusting browser storage. */
export function sanitizePreferences(value: unknown, touch = false): Preferences {
  const input = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const steering = typeof input.steering === "number" && Number.isFinite(input.steering)
    ? Math.max(0.6, Math.min(1.4, input.steering))
    : DEFAULT_PREFERENCES.steering;
  return {
    graphics: graphicsMode(input.graphics, touch),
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
