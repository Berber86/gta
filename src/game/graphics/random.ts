/** Small deterministic generator so weather looks the same after a reload. */
export class Random {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  next(): number {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0;
    return this.state / 0x100000000;
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  integer(min: number, maxExclusive: number): number {
    if (maxExclusive <= min) return min;
    return Math.floor(this.range(min, maxExclusive));
  }

  signed(magnitude: number): number {
    return this.range(-magnitude, magnitude);
  }

  chance(probability: number): boolean {
    return this.next() < Math.max(0, Math.min(1, probability));
  }

  pick<T>(values: readonly T[]): T | undefined {
    if (!values.length) return undefined;
    return values[this.integer(0, values.length)];
  }
}
