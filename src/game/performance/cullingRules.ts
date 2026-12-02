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
 * How far a shop's furnishings are kept alive. A window is a couple of metres
 * wide, so past a hundred and sixty metres the shelves behind it are a few
 * pixels; drawing the whole avenue of shelving cost a phone a third of a
 * million triangles nobody could see.
 */
export const INTERIOR_RANGE = 160;

/**
 * Tiered cull distance for detailed interior furnishings (fixtures, metals,
 * props, glazing). On mobile tiers only the nearest storefronts are legible
 * through the glass, so shedding rooms beyond 20-28 m saves significant GPU work.
 */
export function interiorDetailRange(tier: "low" | "medium" | "high"): number {
  if (tier === "high") return INTERIOR_RANGE;
  return tier === "medium" ? 28 : 20;
}

/** Range within which the articulated flagship HeroBarista stays mounted. */
export function heroBaristaRange(tier: "low" | "medium" | "high"): number {
  if (tier === "high") return 65;
  return tier === "medium" ? 30 : 20;
}

/**
 * Bone-solver update interval (in seconds) by squared distance to the focus.
 * Close characters update every frame (0); mid-range characters drop to 20 Hz
 * or 10 Hz on mobile tiers to cut per-frame CPU skin/IK overhead.
 */
export function poseUpdateInterval(distSq: number, high: boolean): number {
  if (high || !Number.isFinite(distSq) || distSq <= 196) return 0;
  return distSq <= 484 ? 0.05 : 0.1;
}

/**
 * How far the room itself is kept: floor, walls and the painted band. That is
 * a handful of triangles per shop, and it has to reach further than the
 * furniture because a room that is culled leaves the wall opening behind the
 * glass showing masonry -- which reads as a shop with a bricked-up window.
 */
export const INTERIOR_SHELL_RANGE = 460;

/** How many instanced meshes a city is allowed to create for details. */
export function detailBatchBudget(tier: "low" | "medium" | "high"): number {
  return tier === "high" ? 40 : tier === "medium" ? 24 : 12;
}

/**
 * Two-dimensional visibility test for content that sprawls in both x and z
 * (a skyline cell, a district plate). Squared AABB reject before the hypotenuse.
 */
export function cellVisible(
  cellX: number,
  cellZ: number,
  halfExtent: number,
  cameraX: number,
  cameraZ: number,
  range: number,
): boolean {
  if (![cellX, cellZ, halfExtent, cameraX, cameraZ, range].every(Number.isFinite) || range <= 0 || halfExtent < 0) {
    return false;
  }
  const dx = Math.max(0, Math.abs(cellX - cameraX) - halfExtent);
  const dz = Math.max(0, Math.abs(cellZ - cameraZ) - halfExtent);
  return dx * dx + dz * dz <= range * range;
}

/** Initial streaming state: mounted, so the first frame renders with content. */
export const INITIAL_STREAM_STATE: StreamState = { mounted: true, hiddenFor: 0 };

/** Mount/unmount decision state for {@link StreamingSection}-style wrappers. */
export interface StreamState {
  mounted: boolean;
  /** Seconds the subtree has been continuously outside the visibility range. */
  hiddenFor: number;
}

/**
 * True streaming unmount, on top of the hide-only culling the game already
 * does: a section that stays out of range for `hysteresis` seconds is unmounted
 * entirely — React tears the subtree down and three.js detaches its draw items
 * and instances. It remounts as soon as the range is re-entered. Geometry is
 * retained by the owner's useMemo/state, so a remount only re-links meshes
 * instead of re-tessellating. The hysteresis stops the boundary ring from
 * thrashing when the player cruises along the visibility edge. Note this
 * shrinks CPU traversal and per-frame scene work; GPU residency of the shared
 * geometries themselves is unchanged.
 */
export function nextStreamState(state: StreamState, visible: boolean, dt: number, hysteresis: number): StreamState {
  if (visible) {
    return state.mounted && state.hiddenFor === 0 ? state : { mounted: true, hiddenFor: 0 };
  }
  if (!state.mounted) return state;
  const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
  const hiddenFor = state.hiddenFor + step;
  return hiddenFor >= Math.max(0, hysteresis)
    ? { mounted: false, hiddenFor: 0 }
    : { mounted: true, hiddenFor };
}
