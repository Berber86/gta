/** Frame-rate averaged over a full time window rather than the last frame. */
export class FpsSampler {
  private start: number | null = null;
  private frames = 0;
  private readonly intervalMs: number;
  constructor(intervalMs = 1000) { this.intervalMs = intervalMs; }

  reset() {
    this.start = null;
    this.frames = 0;
  }

  sample(now: number): number | null {
    if (this.start === null || now < this.start || now - this.start > 5000) {
      this.start = now;
      this.frames = 0;
      return null;
    }
    this.frames++;
    const elapsed = now - this.start;
    if (elapsed < this.intervalMs) return null;
    const fps = Math.round(this.frames * 1000 / elapsed);
    this.start = now;
    this.frames = 0;
    return fps;
  }
}
