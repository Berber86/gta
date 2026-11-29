/**
 * Pure culling rules, separated from the React component so they stay testable
 * in Node (a .tsx file cannot be imported by the test runner).
 *
 * Sections span the full width of the city, so only their z along the boulevard
 * matters. `forward` is the sign of the camera's world direction on z: -1 when
 * driving down the boulevard, +1 when looking back up it.
 */
const BEHIND_MARGIN = 45;

export function sectionVisible(z: number, cameraZ: number, forward: number, range: number, behind: boolean): boolean {
  if (![z, cameraZ, range].every(Number.isFinite) || range <= 0) return false;
  const dz = z - cameraZ;
  if (Math.abs(dz) >= range) return false;
  if (!behind) return true;
  const heading = !Number.isFinite(forward) || forward === 0 ? -1 : Math.sign(forward);
  // Keep a fixed margin behind the camera so turning around never pops geometry
  // into view (a proportional margin would keep half of a long range alive).
  return dz * heading > -BEHIND_MARGIN;
}

/** Batch sections are measured from the world origin; convert to a world centre. */
export function groupZ(section: number, sectionSize: number): number {
  if (!Number.isFinite(section) || !Number.isFinite(sectionSize) || sectionSize <= 0) return 0;
  return (section + 0.5) * sectionSize;
}

/**
 * Building sections are keyed by distance *from the start of the road*, not from
 * the world origin. The road runs towards negative z, so the centre of section
 * `key` sits below the start. Using `groupZ` there hid walls that were still on
 * screen: the culling test thought they were dozens of metres away.
 */
export function roadSectionZ(key: number, sectionSize: number, roadStart: number): number {
  if (!Number.isFinite(key) || !Number.isFinite(sectionSize) || sectionSize <= 0) return 0;
  if (!Number.isFinite(roadStart)) return 0;
  return roadStart - (key + 0.5) * sectionSize;
}

/** How many instanced meshes a city is allowed to create for details. */
export function detailBatchBudget(tier: "low" | "medium" | "high"): number {
  return tier === "high" ? 40 : tier === "medium" ? 24 : 12;
}
