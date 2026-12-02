export type WalkDigitalControl =
  | "forward"
  | "backward"
  | "left"
  | "right"
  | "sprint"
  | "camLeft"
  | "camRight"
  | "camUp"
  | "camDown";

export interface WalkInputState {
  joyX: number;
  joyY: number;
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  camLeft: boolean;
  camRight: boolean;
  camUp: boolean;
  camDown: boolean;
  lookYawDelta: number;
  lookPitchDelta: number;
}

export function makeWalkInputState(): WalkInputState {
  return {
    joyX: 0,
    joyY: 0,
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
    camLeft: false,
    camRight: false,
    camUp: false,
    camDown: false,
    lookYawDelta: 0,
    lookPitchDelta: 0,
  };
}

export class WalkInputManager {
  private readonly active: Record<WalkDigitalControl, Set<string>> = {
    forward: new Set(),
    backward: new Set(),
    left: new Set(),
    right: new Set(),
    sprint: new Set(),
    camLeft: new Set(),
    camRight: new Set(),
    camUp: new Set(),
    camDown: new Set(),
  };

  private readonly state: WalkInputState;

  constructor(privateState: WalkInputState) {
    this.state = privateState;
  }

  press(action: WalkDigitalControl, source: string): void {
    if (!source) return;
    this.active[action].add(source);
    this.sync(action);
  }

  release(action: WalkDigitalControl, source: string): void {
    this.active[action].delete(source);
    this.sync(action);
  }

  setJoystick(x: number, y: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      this.state.joyX = 0;
      this.state.joyY = 0;
      return;
    }
    const len = Math.hypot(x, y);
    if (len > 1) {
      this.state.joyX = x / len;
      this.state.joyY = y / len;
    } else {
      this.state.joyX = x;
      this.state.joyY = y;
    }
  }

  addLookDelta(dyaw: number, dpitch: number): void {
    if (Number.isFinite(dyaw)) this.state.lookYawDelta += dyaw;
    if (Number.isFinite(dpitch)) this.state.lookPitchDelta += dpitch;
  }

  consumeLookDelta(): { dyaw: number; dpitch: number } {
    const dyaw = this.state.lookYawDelta;
    const dpitch = this.state.lookPitchDelta;
    this.state.lookYawDelta = 0;
    this.state.lookPitchDelta = 0;
    return { dyaw, dpitch };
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
    this.state.joyX = 0;
    this.state.joyY = 0;
    this.state.lookYawDelta = 0;
    this.state.lookPitchDelta = 0;
  }

  sources(action: WalkDigitalControl): readonly string[] {
    return [...this.active[action]];
  }

  private sync(action: WalkDigitalControl): void {
    this.state[action] = this.active[action].size > 0;
  }

  private actions(): readonly WalkDigitalControl[] {
    return ["forward", "backward", "left", "right", "sprint", "camLeft", "camRight", "camUp", "camDown"];
  }
}

export interface WalkIntent {
  /** Normalized world-space X direction (0 when stationary). */
  dirX: number;
  /** Normalized world-space Z direction (0 when stationary). */
  dirZ: number;
  /** Input strength in [0, 1]. */
  magnitude: number;
  /** Camera-space horizontal & forward axes in [-1, 1]. */
  localX: number;
  localY: number;
  sprint: boolean;
  camTurn: -1 | 0 | 1;
  /** -1 = tilt up toward sky, +1 = tilt down toward ground. */
  camTilt: -1 | 0 | 1;
}

const JOYSTICK_DEADZONE = 0.12;

/** Convert joystick + keyboard controls into camera-relative world movement direction. */
export function computeWalkIntent(state: WalkInputState, camYaw: number): WalkIntent {
  const kx = (state.right ? 1 : 0) - (state.left ? 1 : 0);
  const ky = (state.forward ? 1 : 0) - (state.backward ? 1 : 0);
  const kLen = Math.hypot(kx, ky);
  const keyLocalX = kLen > 0 ? kx / kLen : 0;
  const keyLocalY = kLen > 0 ? ky / kLen : 0;

  const rawJoyLen = Math.hypot(state.joyX, state.joyY);
  let joyLocalX = 0;
  let joyLocalY = 0;
  if (rawJoyLen > JOYSTICK_DEADZONE) {
    const scaled = Math.min(1, (rawJoyLen - JOYSTICK_DEADZONE) / (1 - JOYSTICK_DEADZONE));
    joyLocalX = (state.joyX / rawJoyLen) * scaled;
    joyLocalY = (state.joyY / rawJoyLen) * scaled;
  }

  let localX = keyLocalX + joyLocalX;
  let localY = keyLocalY + joyLocalY;
  const totalLen = Math.hypot(localX, localY);
  const magnitude = Math.min(1, totalLen);
  if (totalLen > 1) {
    localX /= totalLen;
    localY /= totalLen;
  }

  const camTurn = ((state.camLeft ? 1 : 0) - (state.camRight ? 1 : 0)) as -1 | 0 | 1;
  const camTilt = ((state.camDown ? 1 : 0) - (state.camUp ? 1 : 0)) as -1 | 0 | 1;

  if (magnitude <= 1e-4) {
    return { dirX: 0, dirZ: 0, magnitude: 0, localX: 0, localY: 0, sprint: state.sprint, camTurn, camTilt };
  }

  const yaw = Number.isFinite(camYaw) ? camYaw : 0;
  const fwdX = -Math.sin(yaw);
  const fwdZ = -Math.cos(yaw);
  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);

  const wx = rightX * localX + fwdX * localY;
  const wz = rightZ * localX + fwdZ * localY;
  const wLen = Math.hypot(wx, wz) || 1;

  return {
    dirX: wx / wLen,
    dirZ: wz / wLen,
    magnitude,
    localX,
    localY,
    sprint: state.sprint,
    camTurn,
    camTilt,
  };
}

export const walkInput = makeWalkInputState();
export const walkInputManager = new WalkInputManager(walkInput);
