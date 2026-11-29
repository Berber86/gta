/** Resolution is bounded independently of the display's physical pixel ratio. */
export function initialPixelRatio(touch: boolean, deviceRatio: number): number {
  const ratio = Number.isFinite(deviceRatio) && deviceRatio > 0 ? deviceRatio : 1;
  return touch ? 1 : Math.min(1.5, ratio);
}

export function stepPixelRatio(current: number, direction: "down" | "up", maximum: number): number {
  const limit = Math.max(0.7, Number.isFinite(maximum) ? maximum : 1);
  const safe = Number.isFinite(current) ? current : limit;
  const next = safe + (direction === "up" ? 0.1 : -0.1);
  return Math.round(Math.max(0.7, Math.min(limit, next)) * 100) / 100;
}
