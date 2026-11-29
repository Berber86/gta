import { create } from "zustand";
import type { WorldScope } from "../world.ts";
import { destinationsForScope, findDestination } from "./destinations.ts";
import { distance, findRoute } from "./routing.ts";
import type { Point, Route } from "./types.ts";

const STORAGE_KEY = "sunset-boulevard-discoveries-v1";
const ARRIVAL_RADIUS = 12;

function loadDiscoveries(): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((id): id is string => typeof id === "string" && !!findDestination(id)))];
  } catch {
    return [];
  }
}

function saveDiscoveries(ids: string[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Discovery still works for the current session without persistent storage.
  }
}

interface NavigationState {
  destinationId: string | null;
  route: Route | null;
  discovered: string[];
  arrival: string | null;
  selectDestination: (id: string, origin: Point, scope?: WorldScope) => void;
  clearRoute: () => void;
  updatePosition: (position: Point, scope?: WorldScope) => void;
  dismissArrival: () => void;
}

export const useNavigation = create<NavigationState>((set, get) => ({
  destinationId: null,
  route: null,
  discovered: loadDiscoveries(),
  arrival: null,
  selectDestination: (id, origin, scope = "full") => {
    const destination = findDestination(id, scope);
    if (!destination) return;
    set({ destinationId: id, route: findRoute(origin, destination, scope), arrival: null });
  },
  clearRoute: () => set({ destinationId: null, route: null, arrival: null }),
  updatePosition: (position, scope = "full") => {
    const state = get();
    const candidates = destinationsForScope(scope);
    const newDiscoveries = candidates.filter((destination) =>
      distance(position, destination) <= ARRIVAL_RADIUS && !state.discovered.includes(destination.id),
    ).map((destination) => destination.id);
    const discovered = newDiscoveries.length ? [...state.discovered, ...newDiscoveries] : state.discovered;
    if (newDiscoveries.length) saveDiscoveries(discovered);
    const destination = findDestination(state.destinationId, scope);
    if (!destination) {
      if (newDiscoveries.length) set({ discovered });
      return;
    }
    if (distance(position, destination) <= ARRIVAL_RADIUS) {
      set({ discovered, destinationId: null, route: null, arrival: destination.name });
      return;
    }
    set({ discovered, route: findRoute(position, destination, scope) });
  },
  dismissArrival: () => set({ arrival: null }),
}));
