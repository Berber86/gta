import { create } from "zustand";

export type Phase = "menu" | "playing" | "won" | "lost";

/** Mutable, non-reactive input state (read every frame, no re-renders). */
export const input = {
  steer: 0, // -1 .. 1  (1 = left)
  throttle: 0, // 0 .. 1
  brake: 0, // 0 .. 1
  left: false,
  right: false,
  gas: false,
  stop: false,
};

/** Mutable car state shared between physics, camera, traffic & HUD. */
export const car = {
  x: 1.75,
  z: 0,
  heading: 0,
  speed: 0,
  steerVis: 0,
  wheelSpin: 0,
  hitCooldown: 0,
};

export const CHECKPOINTS = [-95, -190, -285, -380, -475, -590];
/** Low golden-hour sun ahead-left over the boulevard (~22° elevation): backlight, long shadows, god rays */
export const SUN_DIR = { x: -0.42, y: 0.38, z: -0.82 };
export const START_TIME = 42;
export const BONUS_TIME = 11;

interface GameState {
  phase: Phase;
  timeLeft: number;
  checkpoint: number;
  damage: number;
  speedKmh: number;
  message: string | null;
  elapsed: number;
  lowQuality: boolean;
  start: () => void;
  toMenu: () => void;
  tick: (dt: number) => void;
  passCheckpoint: () => void;
  addDamage: (d: number) => void;
  setSpeed: (v: number) => void;
  setMessage: (m: string | null) => void;
  setLowQuality: (v: boolean) => void;
}

export const useGame = create<GameState>((set, get) => ({
  phase: "menu",
  timeLeft: START_TIME,
  checkpoint: 0,
  damage: 0,
  speedKmh: 0,
  message: null,
  elapsed: 0,
  lowQuality: false,
  start: () => {
    car.x = 1.75;
    car.z = 0;
    car.heading = 0;
    car.speed = 0;
    car.steerVis = 0;
    car.hitCooldown = 0;
    set({
      phase: "playing",
      timeLeft: START_TIME,
      checkpoint: 0,
      damage: 0,
      elapsed: 0,
      message: "Доставь машину в гараж у порта. Успей до таймера!",
    });
    setTimeout(() => get().phase === "playing" && set({ message: null }), 3500);
  },
  toMenu: () => set({ phase: "menu" }),
  tick: (dt) => {
    const s = get();
    if (s.phase !== "playing") return;
    const t = s.timeLeft - dt;
    if (t <= 0) {
      set({ timeLeft: 0, phase: "lost", message: "Время вышло" });
    } else {
      set({ timeLeft: t, elapsed: s.elapsed + dt });
    }
  },
  passCheckpoint: () => {
    const s = get();
    const next = s.checkpoint + 1;
    if (next >= CHECKPOINTS.length) {
      set({ checkpoint: next, phase: "won", message: "Доставлено!" });
    } else {
      set({
        checkpoint: next,
        timeLeft: s.timeLeft + BONUS_TIME,
        message: `Контрольная точка ${next}/${CHECKPOINTS.length - 1}  +${BONUS_TIME}с`,
      });
      setTimeout(() => {
        if (get().checkpoint === next && get().phase === "playing") set({ message: null });
      }, 1800);
    }
  },
  addDamage: (d) => {
    const s = get();
    const dmg = Math.min(100, s.damage + d);
    if (dmg >= 100) set({ damage: 100, phase: "lost", message: "Машина разбита" });
    else set({ damage: dmg });
  },
  setSpeed: (v) => set({ speedKmh: v }),
  setMessage: (m) => set({ message: m }),
  setLowQuality: (v) => set({ lowQuality: v }),
}));
