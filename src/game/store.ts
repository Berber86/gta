import { create } from "zustand";

export type Phase = "menu" | "playing";
export const input = { steer: 0, throttle: 0, brake: 0, left: false, right: false, gas: false, stop: false };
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
  start: () => void;
  addDamage: (d: number) => void;
  updateDriving: (speed: number, x: number, z: number, heading: number) => void;
  setLowQuality: (v: boolean) => void;
  setFps: (fps: number | null) => void;
}

export const useGame = create<GameState>((set) => ({
  phase: "menu", damage: 0, speedKmh: 0, mapX: car.x, mapZ: car.z, mapHeading: 0, lowQuality: false, fps: null,
  start: () => {
    Object.assign(car, { x: 1.75, z: 0, heading: 0, speed: 0, steerVis: 0, wheelSpin: 0, hitCooldown: 0 });
    Object.assign(input, { steer: 0, throttle: 0, brake: 0, left: false, right: false, gas: false, stop: false });
    set({ phase: "playing", damage: 0, speedKmh: 0, mapX: car.x, mapZ: car.z, mapHeading: 0 });
  },
  addDamage: (d) => set((s) => ({ damage: Math.min(100, s.damage + d) })),
  updateDriving: (speedKmh, mapX, mapZ, mapHeading) => set({ speedKmh, mapX, mapZ, mapHeading }),
  setLowQuality: (lowQuality) => set({ lowQuality }),
  setFps: (fps) => set({ fps }),
}));
