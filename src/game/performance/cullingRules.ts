/**
 * Pure culling rules, separated from the React component so they stay testable
 * in Node (a .tsx file cannot be imported by the test runner).
 *
 * Sections span the full width of the city, so only their z along the boulevard
 * matters. `forward` is the sign of the camera's world direction on z: -1 when
 * driving down the boulevard, +1 when looking back up it.
 */
const BEHIND_MARGIN = 45;

/**
 * A batch of shopfronts or cornices is not a point: a 220 m section can hold a
 * shop right beside the camera while its section centre is a hundred metres
 * away. Testing that centre threw the whole batch out as "behind the camera"
 * whenever the player turned round, which is why the windows vanished when
 * walking back up the street.
 */
export interface SectionSpan {
  from: number;
  to: number;
}

export function spanVisible(span: SectionSpan, cameraZ: number, forward: number, range: number, behind: boolean): boolean {
  const { from, to } = span;
  if (![from, to, cameraZ, range].every(Number.isFinite) || range <= 0) return false;
  const near = Math.min(from, to);
  const far = Math.max(from, to);
  // Wholly past the far plane, on either side.
  if (near - cameraZ >= range || cameraZ - far >= range) return false;
  if (!behind) return true;
  const heading = !Number.isFinite(forward) || forward === 0 ? -1 : Math.sign(forward);
  // The furthest edge in the direction the camera is *not* looking decides
  // whether anything in the batch can still be on screen behind the player.
  const trailing = heading > 0 ? far : near;
  return (trailing - cameraZ) * heading > -BEHIND_MARGIN;
}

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

/** World-z bounds of the content in a batch, for the span-aware culling above. */
export function spanOf(items: ReadonlyArray<{ z: number; extent?: number }>): SectionSpan {
  let from = Infinity;
  let to = -Infinity;
  for (const item of items) {
    if (!Number.isFinite(item.z)) continue;
    const half = Math.abs(item.extent ?? 0) / 2;
    from = Math.min(from, item.z - half);
    to = Math.max(to, item.z + half);
  }
  if (!Number.isFinite(from) || !Number.isFinite(to)) return { from: 0, to: 0 };
  return { from, to };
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

/**
 * How far rooms are kept alive. A shop window is a couple of metres wide, so
 * past ninety metres the room behind it covers a couple of pixels; drawing the
 * whole avenue of shelving cost a phone a third of a million triangles nobody
 * could see.
 */
export const INTERIOR_RANGE = 90;

/** How many instanced meshes a city is allowed to create for details. */
export function detailBatchBudget(tier: "low" | "medium" | "high"): number {
  return tier === "high" ? 40 : tier === "medium" ? 24 : 12;
}
