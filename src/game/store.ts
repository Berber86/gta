import { create } from "zustand";
import { useTrip } from "./telemetry/store";
import { useNavigation } from "./navigation/store";
import { inputManager } from "./controls";
export { input } from "./controls";

export type Phase = "menu" | "playing";
export const car = { x: 1.75, z: 0, heading: 0, speed: 0, steerVis: 0, wheelSpin: 0, hitCooldown: 0 };
export const SUN_DIR = { x: -0.3, y: 0.55, z: 0.78 };

interface GameState {
  phase: Phase;
  damage: number;
  speedKmh: number;
  mapX: number;
  mapZ: number;
  mapHeading: number;
  lowQuality: boolean;
  fps: number | null;
  paused: boolean;
  mapOpen: boolean;
  settingsOpen: boolean;
  start: () => void;
  addDamage: (d: number) => void;
  updateDriving: (speed: number, x: number, z: number, heading: number) => void;
  setLowQuality: (v: boolean) => void;
  setFps: (fps: number | null) => void;
  setPaused: (paused: boolean) => void;
  setMapOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  repair: () => void;
}

export const useGame = create<GameState>((set) => ({
  phase: "menu", damage: 0, speedKmh: 0, mapX: car.x, mapZ: car.z, mapHeading: 0, lowQuality: false, fps: null, paused: false, mapOpen: false, settingsOpen: false,
  start: () => {
    Object.assign(car, { x: 1.75, z: 0, heading: 0, speed: 0, steerVis: 0, wheelSpin: 0, hitCooldown: 0 });
    useTrip.getState().reset({ x: car.x, z: car.z });
    useNavigation.getState().clearRoute();
    inputManager.clearAll();
    set({ phase: "playing", damage: 0, speedKmh: 0, mapX: car.x, mapZ: car.z, mapHeading: 0, paused: false, mapOpen: false, settingsOpen: false });
  },
  addDamage: (d) => set((s) => ({ damage: Math.min(100, s.damage + d) })),
  updateDriving: (speedKmh, mapX, mapZ, mapHeading) => set({ speedKmh, mapX, mapZ, mapHeading }),
  setLowQuality: (lowQuality) => set({ lowQuality }),
  setFps: (fps) => set({ fps }),
  setPaused: (paused) => {
    if (paused) inputManager.clearAll();
    set({ paused, mapOpen: false, settingsOpen: false });
  },
  setMapOpen: (mapOpen) => {
    if (mapOpen) inputManager.clearAll();
    set({ mapOpen, paused: mapOpen, settingsOpen: false });
  },
  setSettingsOpen: (settingsOpen) => {
    if (settingsOpen) inputManager.clearAll();
    set({ settingsOpen, paused: settingsOpen, mapOpen: false });
  },
  repair: () => set({ damage: 0 }),
}));
