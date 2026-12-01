import { create } from "zustand";
import { useTrip } from "./telemetry/store.ts";
import { useNavigation } from "./navigation/store.ts";
import { inputManager } from "./controls.ts";
import { walkInputManager } from "./player/walkControls.ts";
import { canEnterVehicle, findCarExitPosition, groundHeightAt } from "./player/walkable.ts";
import { EXIT_CAR_MAX_SPEED } from "./player/walkSimulation.ts";
import type { WorldScope } from "./world.ts";
export { input } from "./controls.ts";
export { walkInput } from "./player/walkControls.ts";

export type Phase = "menu" | "playing";
export type PlayerMode = "driving" | "walking";
export type { WorldScope } from "./world.ts";

export const car = { x: 1.75, z: 0, heading: 0, speed: 0, steerVis: 0, wheelSpin: 0, hitCooldown: 0 };
export const player = {
  x: 1.75,
  z: 0,
  y: 0,
  heading: 0,
  speed: 0,
  gait: 0,
  idleTime: 0,
  moveBlend: 0,
  camYaw: 0,
  camPitch: 0.28,
  hitCooldown: 0,
};
export const SUN_DIR = { x: -0.3, y: 0.55, z: 0.78 };

export function focusPosition(): { x: number; z: number; heading: number } {
  return useGame.getState().playerMode === "walking"
    ? { x: player.x, z: player.z, heading: player.heading }
    : { x: car.x, z: car.z, heading: car.heading };
}

interface GameState {
  phase: Phase;
  worldScope: WorldScope;
  playerMode: PlayerMode;
  damage: number;
  speedKmh: number;
  mapX: number;
  mapZ: number;
  mapHeading: number;
  carMapX: number;
  carMapZ: number;
  carMapHeading: number;
  canEnterCar: boolean;
  canExitCar: boolean;
  /** The shop the player is standing in, for the plaque; null in the street. */
  shopVisit: { name: string; subtitle: string; kind: string; greeting?: string } | null;
  fps: number | null;
  paused: boolean;
  mapOpen: boolean;
  settingsOpen: boolean;
  setWorldScope: (scope: WorldScope) => void;
  start: (scope?: WorldScope) => void;
  returnToMenu: () => void;
  addDamage: (d: number) => void;
  updateDriving: (speed: number, x: number, z: number, heading: number, canExit?: boolean) => void;
  updateWalking: (speed: number, x: number, z: number, heading: number, canEnter: boolean) => void;
  exitCar: (dynamicObstacles?: readonly { x: number; z: number; halfX: number; halfZ: number }[]) => boolean;
  enterCar: () => boolean;
  toggleVehicle: (dynamicObstacles?: readonly { x: number; z: number; halfX: number; halfZ: number }[]) => boolean;
  setFps: (fps: number | null) => void;
  setPaused: (paused: boolean) => void;
  setMapOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setShopVisit: (visit: { name: string; subtitle: string; kind: string; greeting?: string } | null) => void;
  repair: () => void;
}

export const useGame = create<GameState>((set, get) => ({
  phase: "menu",
  worldScope: "district",
  playerMode: "driving",
  damage: 0,
  speedKmh: 0,
  mapX: car.x,
  mapZ: car.z,
  mapHeading: 0,
  carMapX: car.x,
  carMapZ: car.z,
  carMapHeading: 0,
  canEnterCar: false,
  canExitCar: true,
  shopVisit: null,
  fps: null,
  paused: false,
  mapOpen: false,
  settingsOpen: false,
  setWorldScope: (worldScope) => set({ worldScope }),
  start: (scope) => {
    const nextScope = scope ?? get().worldScope;
    Object.assign(car, { x: 1.75, z: 0, heading: 0, speed: 0, steerVis: 0, wheelSpin: 0, hitCooldown: 0 });
    Object.assign(player, {
      x: car.x,
      z: car.z,
      y: 0,
      heading: 0,
      speed: 0,
      gait: 0,
      idleTime: 0,
      moveBlend: 0,
      camYaw: 0,
      camPitch: 0.28,
      hitCooldown: 0,
    });
    useTrip.getState().reset({ x: car.x, z: car.z });
    useNavigation.getState().clearRoute();
    inputManager.clearAll();
    walkInputManager.clearAll();
    set({
      phase: "playing",
      worldScope: nextScope,
      playerMode: "driving",
      damage: 0,
      speedKmh: 0,
      mapX: car.x,
      mapZ: car.z,
      mapHeading: 0,
      carMapX: car.x,
      carMapZ: car.z,
      carMapHeading: 0,
      canEnterCar: false,
      canExitCar: true,
      paused: false,
      mapOpen: false,
      settingsOpen: false,
    });
  },
  returnToMenu: () => {
    inputManager.clearAll();
    walkInputManager.clearAll();
    useNavigation.getState().clearRoute();
    car.speed = 0;
    player.speed = 0;
    set({
      phase: "menu",
      paused: false,
      mapOpen: false,
      settingsOpen: false,
    });
  },
  addDamage: (d) => set((s) => ({ damage: Math.min(100, s.damage + d) })),
  updateDriving: (speedKmh, mapX, mapZ, mapHeading, canExit = Math.abs(car.speed) <= EXIT_CAR_MAX_SPEED) =>
    set({ speedKmh, mapX, mapZ, mapHeading, carMapX: mapX, carMapZ: mapZ, carMapHeading: mapHeading, canExitCar: canExit }),
  updateWalking: (speedKmh, mapX, mapZ, mapHeading, canEnterCar) =>
    set({ speedKmh, mapX, mapZ, mapHeading, canEnterCar, canExitCar: false }),
  exitCar: (dynamicObstacles = []) => {
    const state = get();
    if (state.phase !== "playing" || state.paused || state.playerMode !== "driving") return false;
    if (Math.abs(car.speed) > EXIT_CAR_MAX_SPEED) return false;
    const spot = findCarExitPosition(car.x, car.z, car.heading, dynamicObstacles, state.worldScope);
    car.speed = 0;
    Object.assign(player, {
      x: spot.x,
      z: spot.z,
      y: groundHeightAt(spot.x, spot.z),
      heading: car.heading,
      speed: 0,
      gait: 0,
      idleTime: 0,
      moveBlend: 0,
      camYaw: car.heading,
      camPitch: 0.28,
      hitCooldown: 0.3,
    });
    inputManager.clearAll();
    walkInputManager.clearAll();
    const canEnter = canEnterVehicle(player.x, player.z, car.x, car.z, car.heading);
    set({
      playerMode: "walking",
      speedKmh: 0,
      mapX: player.x,
      mapZ: player.z,
      mapHeading: player.heading,
      carMapX: car.x,
      carMapZ: car.z,
      carMapHeading: car.heading,
      canEnterCar: canEnter,
      canExitCar: false,
    });
    return true;
  },
  enterCar: () => {
    const state = get();
    if (state.phase !== "playing" || state.paused || state.playerMode !== "walking") return false;
    if (!canEnterVehicle(player.x, player.z, car.x, car.z, car.heading)) return false;
    player.speed = 0;
    player.x = car.x;
    player.z = car.z;
    inputManager.clearAll();
    walkInputManager.clearAll();
    set({
      playerMode: "driving",
      speedKmh: Math.round(Math.abs(car.speed) * 3.6),
      mapX: car.x,
      mapZ: car.z,
      mapHeading: car.heading,
      carMapX: car.x,
      carMapZ: car.z,
      carMapHeading: car.heading,
      canEnterCar: false,
      canExitCar: true,
    });
    return true;
  },
  toggleVehicle: (dynamicObstacles = []) => {
    const state = get();
    return state.playerMode === "driving" ? state.exitCar(dynamicObstacles) : state.enterCar();
  },
  setFps: (fps) => set({ fps }),
  setPaused: (paused) => {
    if (paused) {
      inputManager.clearAll();
      walkInputManager.clearAll();
    }
    set({ paused, mapOpen: false, settingsOpen: false });
  },
  setMapOpen: (mapOpen) => {
    if (mapOpen) {
      inputManager.clearAll();
      walkInputManager.clearAll();
    }
    set({ mapOpen, paused: mapOpen, settingsOpen: false });
  },
  setSettingsOpen: (settingsOpen) => {
    if (settingsOpen) {
      inputManager.clearAll();
      walkInputManager.clearAll();
    }
    set({ settingsOpen, paused: settingsOpen, mapOpen: false });
  },
  setShopVisit: (shopVisit) => {
    const prev = get().shopVisit;
    if (prev === shopVisit) return;
    if (prev && shopVisit && prev.name === shopVisit.name && prev.kind === shopVisit.kind) return;
    set({ shopVisit });
  },
  repair: () => set({ damage: 0 }),
}));
