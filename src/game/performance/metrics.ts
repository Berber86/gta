export interface RenderSample {
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
}

export interface RenderReport extends RenderSample {
  fps: number;
  frames: number;
  seconds: number;
}

/** Collect all rendering passes over a stable interval, not just the last pass. */
export class RenderMetrics {
  private frames = 0;
  private elapsed = 0;
  private calls = 0;
  private triangles = 0;
  private geometries = 0;
  private textures = 0;

  private readonly interval: number;
  constructor(interval = 5) { this.interval = interval; }

  reset(): void {
    this.frames = 0;
    this.elapsed = 0;
    this.calls = 0;
    this.triangles = 0;
    this.geometries = 0;
    this.textures = 0;
  }

  add(delta: number, sample: RenderSample): RenderReport | null {
    if (!Number.isFinite(delta) || delta <= 0 || delta > 1) {
      this.reset();
      return null;
    }
    if (![sample.calls, sample.triangles, sample.geometries, sample.textures].every(Number.isFinite)) return null;
    this.elapsed += delta;
    this.frames++;
    this.calls += sample.calls;
    this.triangles += sample.triangles;
    this.geometries = sample.geometries;
    this.textures = sample.textures;
    if (this.elapsed < this.interval) return null;
    const result = {
      fps: Math.round(this.frames / this.elapsed),
      frames: this.frames,
      seconds: this.elapsed,
      calls: Math.round(this.calls / this.frames),
      triangles: Math.round(this.triangles / this.frames),
      geometries: this.geometries,
      textures: this.textures,
    };
    this.reset();
    return result;
  }
}
