export type DigitalControl = "left" | "right" | "gas" | "stop";

export interface InputState {
  steer: number;
  throttle: number;
  brake: number;
  left: boolean;
  right: boolean;
  gas: boolean;
  stop: boolean;
}

export function makeInputState(): InputState {
  return {
    steer: 0,
    throttle: 0,
    brake: 0,
    left: false,
    right: false,
    gas: false,
    stop: false,
  };
}

/**
 * Multiple keys and touch pointers may control the same action at once.
 * Releasing one source must not cancel another source that remains pressed.
 */
export class InputManager {
  private readonly active: Record<DigitalControl, Set<string>> = {
    left: new Set(),
    right: new Set(),
    gas: new Set(),
    stop: new Set(),
  };

  constructor(privateState: InputState) {
    this.state = privateState;
  }

  private readonly state: InputState;

  press(action: DigitalControl, source: string): void {
    if (!source) return;
    this.active[action].add(source);
    this.sync(action);
  }

  release(action: DigitalControl, source: string): void {
    this.active[action].delete(source);
    this.sync(action);
  }

  clearSource(source: string): void {
    for (const action of this.actions()) {
      this.active[action].delete(source);
      this.sync(action);
    }
  }

  clearPrefix(prefix: string): void {
    if (!prefix) return;
    for (const action of this.actions()) {
      for (const source of this.active[action]) {
        if (source.startsWith(prefix)) this.active[action].delete(source);
      }
      this.sync(action);
    }
  }

  clearAll(): void {
    for (const action of this.actions()) {
      this.active[action].clear();
      this.sync(action);
    }
    this.state.steer = 0;
    this.state.throttle = 0;
    this.state.brake = 0;
  }

  sources(action: DigitalControl): readonly string[] {
    return [...this.active[action]];
  }

  private sync(action: DigitalControl): void {
    this.state[action] = this.active[action].size > 0;
  }

  private actions(): readonly DigitalControl[] {
    return ["left", "right", "gas", "stop"];
  }
}

export const input = makeInputState();
export const inputManager = new InputManager(input);
