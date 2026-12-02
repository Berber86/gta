import { create } from "zustand";
import { useTrip } from "./telemetry/store.ts";
import { useNavigation } from "./navigation/store.ts";
import { inputManager } from "./controls.ts";
import { walkInputManager } from "./player/walkControls.ts";
import {
  canEnterBoat as canEnterBoatAt,
  canEnterVehicle,
  findBoatExitPosition,
  findCarExitPosition,
  groundHeightAt,
} from "./player/walkable.ts";
import { EXIT_BOAT_MAX_SPEED, EXIT_CAR_MAX_SPEED } from "./player/walkSimulation.ts";
import { useCarry } from "./items/carry.ts";
import type { WorldScope } from "./world.ts";
import { BOAT_MOORING } from "./composition/countryside.ts";
export { input } from "./controls.ts";
export { walkInput } from "./player/walkControls.ts";

export type Phase = "menu" | "playing";
export type PlayerMode = "driving" | "walking" | "boating";
export type { WorldScope } from "./world.ts";

export const car = { x: 1.75, z: 0, heading: 0, speed: 0, steerVis: 0, wheelSpin: 0, hitCooldown: 0 };
/** The playable motorboat moored at the Emerald Lake fishing dock. */
export const boat = {
  x: BOAT_MOORING.x,
  z: BOAT_MOORING.z,
  heading: BOAT_MOORING.heading,
  speed: 0,
  steerVis: 0,
  wheelSpin: 0,
  hitCooldown: 0,
};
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
  const mode = useGame.getState().playerMode;
  if (mode === "walking") return { x: player.x, z: player.z, heading: player.heading };
  if (mode === "boating") return { x: boat.x, z: boat.z, heading: boat.heading };
  return { x: car.x, z: car.z, heading: car.heading };
}

export function resetBoatToMooring(): void {
  Object.assign(boat, {
    x: BOAT_MOORING.x,
    z: BOAT_MOORING.z,
    heading: BOAT_MOORING.heading,
    speed: 0,
    steerVis: 0,
    wheelSpin: 0,
    hitCooldown: 0,
  });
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
  canEnterBoat: boolean;
  canExitBoat: boolean;
  boatMapX: number;
  boatMapZ: number;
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
  updateWalking: (speed: number, x: number, z: number, heading: number, canEnterCar: boolean, canEnterBoat?: boolean) => void;
  updateBoating: (speed: number, x: number, z: number, heading: number, canExit?: boolean) => void;
  exitCar: (dynamicObstacles?: readonly { x: number; z: number; halfX: number; halfZ: number }[]) => boolean;
  enterCar: () => boolean;
  enterBoat: () => boolean;
  exitBoat: () => boolean;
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
  canEnterBoat: false,
  canExitBoat: false,
  boatMapX: boat.x,
  boatMapZ: boat.z,
  shopVisit: null,
  fps: null,
  paused: false,
  mapOpen: false,
  settingsOpen: false,
  setWorldScope: (worldScope) => set({ worldScope }),
  start: (scope) => {
    const nextScope = scope ?? get().worldScope;
    Object.assign(car, { x: 1.75, z: 0, heading: 0, speed: 0, steerVis: 0, wheelSpin: 0, hitCooldown: 0 });
    resetBoatToMooring();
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
    useCarry.getState().reset();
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
      canEnterBoat: false,
      canExitBoat: false,
      boatMapX: boat.x,
      boatMapZ: boat.z,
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
    boat.speed = 0;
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
  updateWalking: (speedKmh, mapX, mapZ, mapHeading, canEnterCar, canEnterBoat) => {
    const fullScope = get().worldScope === "full";
    set({
      speedKmh,
      mapX,
      mapZ,
      mapHeading,
      canEnterCar,
      canExitCar: false,
      canEnterBoat: fullScope ? canEnterBoat ?? canEnterBoatAt(mapX, mapZ, boat.x, boat.z, boat.heading) : false,
      canExitBoat: false,
      boatMapX: boat.x,
      boatMapZ: boat.z,
    });
  },
  updateBoating: (speedKmh, mapX, mapZ, mapHeading, canExit = Math.abs(boat.speed) <= EXIT_BOAT_MAX_SPEED) =>
    set({
      speedKmh,
      mapX,
      mapZ,
      mapHeading,
      canExitBoat: canExit,
      canEnterBoat: false,
      boatMapX: mapX,
      boatMapZ: mapZ,
    }),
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
      canEnterBoat: state.worldScope === "full" && canEnterBoatAt(player.x, player.z, boat.x, boat.z, boat.heading),
      canExitBoat: false,
      boatMapX: boat.x,
      boatMapZ: boat.z,
    });
    return true;
  },
  enterCar: () => {
    const state = get();
    if (state.phase !== "playing" || state.paused || state.playerMode !== "walking") return false;
    if (!canEnterVehicle(player.x, player.z, car.x, car.z, car.heading)) return false;
    // Anything carried is set down where the player was standing before the car hides their hands
    useCarry.getState().dropCarried(player.x, player.z, player.heading, state.worldScope);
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
      canEnterBoat: false,
      boatMapX: boat.x,
      boatMapZ: boat.z,
    });
    return true;
  },
  enterBoat: () => {
    const state = get();
    if (state.phase !== "playing" || state.paused || state.playerMode !== "walking") return false;
    if (state.worldScope !== "full") return false;
    if (!canEnterBoatAt(player.x, player.z, boat.x, boat.z, boat.heading)) return false;
    useCarry.getState().dropCarried(player.x, player.z, player.heading, state.worldScope);
    player.speed = 0;
    player.x = boat.x;
    player.z = boat.z;
    inputManager.clearAll();
    walkInputManager.clearAll();
    set({
      playerMode: "boating",
      speedKmh: Math.round(Math.abs(boat.speed) * 3.6),
      mapX: boat.x,
      mapZ: boat.z,
      mapHeading: boat.heading,
      boatMapX: boat.x,
      boatMapZ: boat.z,
      canEnterCar: false,
      canExitCar: false,
      canEnterBoat: false,
      canExitBoat: true,
    });
    return true;
  },
  exitBoat: () => {
    const state = get();
    if (state.phase !== "playing" || state.paused || state.playerMode !== "boating") return false;
    if (Math.abs(boat.speed) > EXIT_BOAT_MAX_SPEED) return false;
    const spot = findBoatExitPosition(boat.x, boat.z, boat.heading, state.worldScope);
    if (!spot) return false;
    boat.speed = 0;
    Object.assign(player, {
      x: spot.x,
      z: spot.z,
      y: groundHeightAt(spot.x, spot.z),
      heading: boat.heading,
      speed: 0,
      gait: 0,
      idleTime: 0,
      moveBlend: 0,
      camYaw: boat.heading,
      camPitch: 0.28,
      hitCooldown: 0.3,
    });
    inputManager.clearAll();
    walkInputManager.clearAll();
    set({
      playerMode: "walking",
      speedKmh: 0,
      mapX: player.x,
      mapZ: player.z,
      mapHeading: player.heading,
      carMapX: car.x,
      carMapZ: car.z,
      carMapHeading: car.heading,
      boatMapX: boat.x,
      boatMapZ: boat.z,
      canEnterCar: canEnterVehicle(player.x, player.z, car.x, car.z, car.heading),
      canExitCar: false,
      canEnterBoat: state.worldScope === "full" && canEnterBoatAt(player.x, player.z, boat.x, boat.z, boat.heading),
      canExitBoat: false,
    });
    return true;
  },
  toggleVehicle: (dynamicObstacles = []) => {
    const state = get();
    if (state.playerMode === "driving") return state.exitCar(dynamicObstacles);
    if (state.playerMode === "boating") return state.exitBoat();
    // Walking: prefer whichever vehicle is within reach (boat wins on the dock)
    if (state.worldScope === "full" && canEnterBoatAt(player.x, player.z, boat.x, boat.z, boat.heading)) return state.enterBoat();
    return state.enterCar();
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
