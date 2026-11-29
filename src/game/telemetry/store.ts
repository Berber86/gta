import { create } from "zustand";
import { emptyTrip, TripRecorder, type TripStats } from "./trip.ts";
import type { Point } from "../navigation/types.ts";

const recorder = new TripRecorder();
let publishTimer = 0;

interface TripState {
  trip: TripStats;
  reset: (position: Point) => void;
}

export const useTrip = create<TripState>((set) => ({
  trip: emptyTrip(),
  reset: (position) => {
    recorder.reset(position);
    publishTimer = 0;
    set({ trip: recorder.snapshot() });
  },
}));

export function recordDriving(position: Point, speedKmh: number, dt: number): void {
  recorder.update(position, speedKmh, dt);
  publishTimer += dt;
  if (publishTimer >= 1) {
    publishTimer = 0;
    useTrip.setState({ trip: recorder.snapshot() });
  }
}

export function recordImpact(): void {
  recorder.impact();
  useTrip.setState({ trip: recorder.snapshot() });
}
