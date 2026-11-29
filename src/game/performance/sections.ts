/** Partition world-space instances so Three.js can cull each local group. */
export function groupBySection<T extends { z: number }>(items: readonly T[], size = 100): Array<{ section: number; items: T[] }> {
  if (!Number.isFinite(size) || size <= 0) throw new Error("Section size must be positive");
  const groups = new Map<number, T[]>();
  for (const item of items) {
    if (!Number.isFinite(item.z)) continue;
    const section = Math.floor(item.z / size);
    const list = groups.get(section) ?? [];
    list.push(item);
    groups.set(section, list);
  }
  return [...groups.entries()].sort(([a], [b]) => a - b).map(([section, sectionItems]) => ({ section, items: sectionItems }));
}

/** Hysteresis prevents a moving vehicle flickering at the visibility boundary. */
export function visibleAtDistance(current: boolean, distanceSquared: number, enter: number, leave: number): boolean {
  if (![distanceSquared, enter, leave].every(Number.isFinite) || enter < 0 || leave < enter) return false;
  return distanceSquared <= (current ? leave * leave : enter * enter);
}

/** Two-dimensional cells preserve culling for scenery outside either side of town. */
export function groupByGrid<T extends { x: number; z: number }>(items: readonly T[], size = 200): Array<{ key: string; items: T[] }> {
  if (!Number.isFinite(size) || size <= 0) throw new Error("Grid size must be positive");
  const groups = new Map<string, T[]>();
  for (const item of items) {
    if (!Number.isFinite(item.x) || !Number.isFinite(item.z)) continue;
    const key = `${Math.floor(item.x / size)}:${Math.floor(item.z / size)}`;
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, cell]) => ({ key, items: cell }));
}
