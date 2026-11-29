import { create } from "zustand";
import { DEFAULT_PREFERENCES, sanitizePreferences, type Preferences } from "./preferences";

const STORAGE_KEY = "sunset-boulevard-preferences-v1";

function readPreferences(): Preferences {
  try {
    if (typeof window === "undefined") return { ...DEFAULT_PREFERENCES };
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? sanitizePreferences(JSON.parse(raw)) : { ...DEFAULT_PREFERENCES };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

function writePreferences(preferences: Preferences): void {
  try {
    if (typeof window !== "undefined") window.localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // Private browsing or a full storage quota must not prevent driving.
  }
}

interface SettingsState {
  preferences: Preferences;
  setPreference: <K extends keyof Preferences>(key: K, value: Preferences[K]) => void;
  resetPreferences: () => void;
}

export const useSettings = create<SettingsState>((set) => ({
  preferences: readPreferences(),
  setPreference: (key, value) => set((state) => {
    const preferences = sanitizePreferences({ ...state.preferences, [key]: value });
    writePreferences(preferences);
    return { preferences };
  }),
  resetPreferences: () => {
    const preferences = { ...DEFAULT_PREFERENCES };
    writePreferences(preferences);
    set({ preferences });
  },
}));
