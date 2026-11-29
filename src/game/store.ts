import { create } from "zustand";
import { useTrip } from "./telemetry/store";
import { useNavigation } from "./navigation/store";
import { inputManager } from "./controls";
import {
  cameraBasis,
  canEnterPlayerCar,
  canExitPlayerCar,
  createInitialPedestrian,
  createWalkWorld,
  DEFAULT_CAMERA_PITCH,
  findCarExitPoint,
  footInputManager,
  isNearOtherCar,
  type ControlMode,
  type TrafficCarLike,
} from "./onFoot";
export { input } from "./controls";
export { footInput, footInputManager, type ControlMode } from "./onFoot";

export type Phase = "menu" | "playing";
export const car = { x: 1.75, z: 0, heading: 0, speed: 0, steerVis: 0, wheelSpin: 0, hitCooldown: 0 };
export const pedestrian = createInitialPedestrian();
/** Active focus point (car while driving, pedestrian while walking) for shadows, lights and culling. */
export const playerFocus = { x: car.x, z: car.z, heading: car.heading };
export const SUN_DIR = { x: -0.3, y: 0.55, z: 0.78 };

let registeredTraffic: readonly TrafficCarLike[] = [];
export function registerTrafficList(list: readonly TrafficCarLike[]): void {
  registeredTraffic = list;
}

interface GameState {
  phase: Phase;
  mode: ControlMode;
  damage: number;
  speedKmh: number;
  mapX: number;
  mapZ: number;
  mapHeading: number;
  canExitCar: boolean;
  canEnterCar: boolean;
  carDistance: number;
  carBearing: number;
  sprinting: boolean;
  vehicleNotice: string | null;
  fps: number | null;
  paused: boolean;
  mapOpen: boolean;
  settingsOpen: boolean;
  start: () => void;
  addDamage: (d: number) => void;
  updateDriving: (speed: number, x: number, z: number, heading: number, canExitCar?: boolean) => void;
  updateWalking: (
    speedKmh: number,
    x: number,
    z: number,
    heading: number,
    canEnterCar: boolean,
    carDistance: number,
    carBearing: number,
    sprinting: boolean,
  ) => void;
  exitCar: () => boolean;
  enterCar: () => boolean;
  toggleVehicle: () => boolean;
  clearVehicleNotice: () => void;
  setFps: (fps: number | null) => void;
  setPaused: (paused: boolean) => void;
  setMapOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  repair: () => void;
}

function clearAllInputs(): void {
  inputManager.clearAll();
  footInputManager.clearAll();
}

export const useGame = create<GameState>((set, get) => ({
  phase: "menu",
  mode: "driving",
  damage: 0,
  speedKmh: 0,
  mapX: car.x,
  mapZ: car.z,
  mapHeading: 0,
  canExitCar: true,
  canEnterCar: false,
  carDistance: 0,
  carBearing: 0,
  sprinting: false,
  vehicleNotice: null,
  fps: null,
  paused: false,
  mapOpen: false,
  settingsOpen: false,
  start: () => {
    Object.assign(car, { x: 1.75, z: 0, heading: 0, speed: 0, steerVis: 0, wheelSpin: 0, hitCooldown: 0 });
    Object.assign(pedestrian, createInitialPedestrian(), { x: car.x, z: car.z, heading: car.heading });
    Object.assign(playerFocus, { x: car.x, z: car.z, heading: car.heading });
    useTrip.getState().reset({ x: car.x, z: car.z });
    useNavigation.getState().clearRoute();
    clearAllInputs();
    set({
      phase: "playing",
      mode: "driving",
      damage: 0,
      speedKmh: 0,
      mapX: car.x,
      mapZ: car.z,
      mapHeading: 0,
      canExitCar: true,
      canEnterCar: false,
      carDistance: 0,
      carBearing: 0,
      sprinting: false,
      vehicleNotice: null,
      paused: false,
      mapOpen: false,
      settingsOpen: false,
    });
  },
  addDamage: (d) => set((s) => ({ damage: Math.min(100, s.damage + d) })),
  updateDriving: (speedKmh, mapX, mapZ, mapHeading, canExitCar = canExitPlayerCar(car)) =>
    set({ speedKmh, mapX, mapZ, mapHeading, canExitCar }),
  updateWalking: (speedKmh, mapX, mapZ, mapHeading, canEnterCar, carDistance, carBearing, sprinting) =>
    set({ speedKmh, mapX, mapZ, mapHeading, canEnterCar, carDistance, carBearing, sprinting }),
  exitCar: () => {
    const state = get();
    if (state.phase !== "playing" || state.paused || state.mode !== "driving") return false;
    if (!canExitPlayerCar(car)) {
      set({ vehicleNotice: "Притормозите, чтобы выйти из машины" });
      return false;
    }
    const world = createWalkWorld();
    const exit = findCarExitPoint(car, world, registeredTraffic);
    const groundY = world.groundHeightAt(exit.x, exit.z);
    Object.assign(pedestrian, {
      x: exit.x,
      y: groundY,
      z: exit.z,
      vx: 0,
      vz: 0,
      heading: exit.heading,
      speed: 0,
      strideClock: 0,
      idleClock: 0,
      camYaw: car.heading,
      camPitch: DEFAULT_CAMERA_PITCH,
      manualLookHold: 0,
      sprinting: false,
      hitCooldown: 0.4,
    });
    Object.assign(playerFocus, { x: pedestrian.x, z: pedestrian.z, heading: pedestrian.heading });
    clearAllInputs();
    const dx = car.x - pedestrian.x;
    const dz = car.z - pedestrian.z;
    const basis = cameraBasis(pedestrian.camYaw);
    set({
      mode: "walking",
      speedKmh: 0,
      mapX: pedestrian.x,
      mapZ: pedestrian.z,
      mapHeading: pedestrian.heading,
      canEnterCar: canEnterPlayerCar(pedestrian, car),
      carDistance: Math.hypot(dx, dz),
      carBearing: Math.atan2(dx * basis.rightX + dz * basis.rightZ, dx * basis.fwdX + dz * basis.fwdZ),
      sprinting: false,
      vehicleNotice: null,
    });
    return true;
  },
  enterCar: () => {
    const state = get();
    if (state.phase !== "playing" || state.paused || state.mode !== "walking") return false;
    if (!canEnterPlayerCar(pedestrian, car)) {
      if (isNearOtherCar(pedestrian, registeredTraffic)) {
        set({ vehicleNotice: "Пока можно садиться только в свою машину" });
      }
      return false;
    }
    clearAllInputs();
    Object.assign(playerFocus, { x: car.x, z: car.z, heading: car.heading });
    set({
      mode: "driving",
      speedKmh: Math.round(Math.abs(car.speed) * 3.6),
      mapX: car.x,
      mapZ: car.z,
      mapHeading: car.heading,
      canExitCar: true,
      canEnterCar: false,
      sprinting: false,
      vehicleNotice: null,
    });
    return true;
  },
  toggleVehicle: () => {
    const state = get();
    return state.mode === "driving" ? state.exitCar() : state.enterCar();
  },
  clearVehicleNotice: () => set({ vehicleNotice: null }),
  setFps: (fps) => set({ fps }),
  setPaused: (paused) => {
    if (paused) clearAllInputs();
    set({ paused, mapOpen: false, settingsOpen: false });
  },
  setMapOpen: (mapOpen) => {
    if (mapOpen) clearAllInputs();
    set({ mapOpen, paused: mapOpen, settingsOpen: false });
  },
  setSettingsOpen: (settingsOpen) => {
    if (settingsOpen) clearAllInputs();
    set({ settingsOpen, paused: settingsOpen, mapOpen: false });
  },
  repair: () => set({ damage: 0 }),
}));
