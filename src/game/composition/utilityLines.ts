import { BUS_STOPS } from "./streetTrees.ts";
import { PAVEMENT_TOP, PAVEMENT_NEAR } from "./lotSurfaces.ts";
import { CROSS_HALF, CROSS_STREETS, ROAD_END, ROAD_START, SIDE_STREETS } from "../world.ts";
import { createStreetLights } from "../graphics/streetLights.ts";

export interface UtilityPole {
  x: number;
  z: number;
  side: -1 | 1;
  avenue: number;
  height: number;
  hasTransformer: boolean;
}

export interface CurbZone {
  x: number;
  z: number;
  length: number;
  kind: "red" | "yellow";
}

export interface WarningSign {
  x: number;
  z: number;
  yaw: number;
}

function inCross(z: number, margin = 0): boolean {
  return CROSS_STREETS.some((cross) => Math.abs(z - cross) < CROSS_HALF + margin);
}

/**
 * Utility poles along the kerb edge of the boulevard and side avenues.
 * Grounded on PAVEMENT_TOP and kept clear of cross streets and bus shelters.
 */
export function createUtilityPoles(): UtilityPole[] {
  const poles: UtilityPole[] = [];
  const lamps = createStreetLights();
  for (const avenue of SIDE_STREETS) {
    const step = avenue === 0 ? 34 : 52;
    const sides: readonly (-1 | 1)[] = avenue === 0 ? [-1, 1] : [-1];
    for (const side of sides) {
      const x = avenue + side * (PAVEMENT_NEAR + 0.45);
      let idx = 0;
      for (let z = ROAD_START - 12; z > ROAD_END + 10; z -= step) {
        let pz = z;
        if (inCross(pz, 4.5)) {
          // On Central Blvd, keep a north-block pole south of North Gate (z=21) so overhead lines span the whole avenue.
          if (avenue === 0 && !inCross(pz - 11, 4.5)) pz -= 11;
          else continue;
        }
        if (avenue === 0 && BUS_STOPS.some((s) => s.side === side && Math.abs(s.z - pz) < 5.5)) {
          pz -= 6;
          if (inCross(pz, 4.5)) continue;
        }
        if (lamps.some((lamp) => Math.abs(lamp.x - x) < 1.2 && Math.abs(lamp.z - pz) < 2.8)) {
          pz -= 4.5;
          if (inCross(pz, 4.5)) continue;
        }
        poles.push({
          x,
          z: pz,
          side,
          avenue,
          height: 9.6,
          hasTransformer: idx % 3 === 1,
        });
        idx++;
      }
    }
  }
  return poles;
}

/**
 * Generates sagging catenary cable segments between consecutive poles along
 * each avenue side, plus periodic overhead street-crossing messenger wires.
 */
export function createCatenaryWirePoints(poles: readonly UtilityPole[]): number[] {
  const pts: number[] = [];
  const grouped = new Map<string, UtilityPole[]>();
  for (const pole of poles) {
    const key = `${pole.avenue}:${pole.side}`;
    const arr = grouped.get(key) ?? [];
    arr.push(pole);
    grouped.set(key, arr);
  }

  for (const line of grouped.values()) {
    line.sort((a, b) => b.z - a.z);
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i];
      const b = line[i + 1];
      const span = Math.abs(a.z - b.z);
      if (span > 65) continue;
      const segs = 8;
      const sagAmount = Math.min(0.95, span * 0.02);
      const yTop = PAVEMENT_TOP + a.height - 0.35;
      const yLower = yTop - 0.52;
      const yTelecom = yTop - 1.28;

      // Two high outer phase conductors, one neutral wire, and one lower telecom messenger strand
      const strands = [
        { dx: -0.78, y: yTop, sag: sagAmount },
        { dx: 0.78, y: yTop, sag: sagAmount },
        { dx: 0, y: yLower, sag: sagAmount * 0.9 },
        { dx: a.side * 0.14, y: yTelecom, sag: sagAmount * 0.72 },
      ];
      for (const strand of strands) {
        for (let s = 0; s < segs; s++) {
          const t0 = s / segs;
          const t1 = (s + 1) / segs;
          const z0 = a.z + (b.z - a.z) * t0;
          const z1 = a.z + (b.z - a.z) * t1;
          const y0 = strand.y - Math.sin(t0 * Math.PI) * strand.sag;
          const y1 = strand.y - Math.sin(t1 * Math.PI) * strand.sag;
          pts.push(a.x + strand.dx, y0, z0, b.x + strand.dx, y1, z1);
        }
      }
    }
  }

  // Overhead cross-avenue feeder spans across the main boulevard
  const left = grouped.get("0:-1") ?? [];
  const right = grouped.get("0:1") ?? [];
  for (let i = 0; i < left.length; i++) {
    const a = left[i];
    let nearest: UtilityPole | null = null;
    let bestDz = 18;
    for (const candidate of right) {
      const dz = Math.abs(candidate.z - a.z);
      if (dz < bestDz) {
        bestDz = dz;
        nearest = candidate;
      }
    }
    if (!nearest) continue;
    const segs = 7;
    const yBase = PAVEMENT_TOP + a.height - 0.75;
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const x0 = a.x + (nearest.x - a.x) * t0;
      const x1 = a.x + (nearest.x - a.x) * t1;
      const z0 = a.z + (nearest.z - a.z) * t0;
      const z1 = a.z + (nearest.z - a.z) * t1;
      const y0 = yBase - Math.sin(t0 * Math.PI) * 0.55;
      const y1 = yBase - Math.sin(t1 * Math.PI) * 0.55;
      pts.push(x0, y0, z0, x1, y1, z1);
    }
  }

  return pts;
}

/**
 * Painted red fire-lane kerbs near intersections & amber transit kerbs at bus stops.
 */
export function createCurbZones(): CurbZone[] {
  const zones: CurbZone[] = [];
  for (const avenue of SIDE_STREETS) {
    for (const cross of CROSS_STREETS) {
      for (const sx of [-1, 1]) {
        const x = avenue + sx * (PAVEMENT_NEAR + 0.05);
        for (const sz of [-1, 1]) {
          const z = cross + sz * (CROSS_HALF + 3.2);
          if (z > ROAD_START - 2 || z < ROAD_END + 2) continue;
          zones.push({ x, z, length: 5.2, kind: "red" });
        }
      }
    }
  }
  for (const stop of BUS_STOPS) {
    zones.push({
      x: stop.side * (PAVEMENT_NEAR + 0.05),
      z: stop.z,
      length: 7.4,
      kind: "yellow",
    });
  }
  return zones;
}

/**
 * Yellow diamond crossing warning signs placed before cross-street intersections.
 */
export function createWarningSigns(): WarningSign[] {
  const signs: WarningSign[] = [];
  for (const avenue of SIDE_STREETS) {
    for (const cross of CROSS_STREETS) {
      signs.push({
        x: avenue + 7.55,
        z: cross + CROSS_HALF + 11.5,
        yaw: 0,
      });
      signs.push({
        x: avenue - 7.55,
        z: cross - CROSS_HALF - 11.5,
        yaw: Math.PI,
      });
    }
  }
  return signs;
}
