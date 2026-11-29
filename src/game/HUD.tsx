import { useEffect, useCallback, useRef, useState } from "react";
import { car, footInputManager, useGame } from "./store";
import { inputManager } from "./controls";
import type { FootDigitalAction } from "./onFoot";
import { SIDE_STREETS, CROSS_STREETS, ROAD_START, ROAD_END, CITY_HALF_WIDTH, LANDMARKS } from "./world";
import { useSettings } from "./settings/store";
import { displaySpeed } from "./settings/preferences";
import { useNavigation } from "./navigation/store";
import { MapPanel } from "./ui/MapPanel";
import { SettingsPanel } from "./ui/SettingsPanel";
import { PausePanel } from "./ui/PausePanel";
import { NavigationBanner } from "./ui/NavigationBanner";

type Key = "left" | "right" | "gas" | "stop";

function TouchButton({ k, className, children }: { k: Key; className: string; children: React.ReactNode }) {
  const pointers = useRef(new Set<number>());
  useEffect(() => {
    const active = pointers.current;
    return () => {
      for (const id of active) inputManager.release(k, `touch:${id}`);
      active.clear();
    };
  }, [k]);
  const release = useCallback((pointerId: number) => {
    pointers.current.delete(pointerId);
    inputManager.release(k, `touch:${pointerId}`);
  }, [k]);
  return (
    <button
      className={`select-none touch-none rounded-2xl border border-white/20 bg-black/35 backdrop-blur-md text-white/90 active:bg-white/30 active:scale-95 transition-transform shadow-lg shadow-black/40 flex items-center justify-center ${className}`}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        pointers.current.add(e.pointerId);
        inputManager.press(k, `touch:${e.pointerId}`);
      }}
      onPointerUp={(e) => release(e.pointerId)}
      onPointerCancel={(e) => release(e.pointerId)}
      onLostPointerCapture={(e) => release(e.pointerId)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

function FootTouchButton({
  action,
  className,
  children,
}: {
  action: FootDigitalAction;
  className: string;
  children: React.ReactNode;
}) {
  const pointers = useRef(new Set<number>());
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    const active = pointers.current;
    return () => {
      for (const id of active) footInputManager.release(action, `touch:${id}`);
      active.clear();
    };
  }, [action]);
  const release = useCallback((pointerId: number) => {
    pointers.current.delete(pointerId);
    footInputManager.release(action, `touch:${pointerId}`);
    setPressed(pointers.current.size > 0);
  }, [action]);
  return (
    <button
      aria-label="Бег"
      className={`select-none touch-none rounded-2xl border backdrop-blur-md transition-transform shadow-lg shadow-black/40 flex flex-col items-center justify-center gap-1 ${
        pressed
          ? "border-amber-300/70 bg-amber-400/45 text-white scale-95"
          : "border-white/20 bg-black/35 text-white/90 active:scale-95"
      } ${className}`}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        pointers.current.add(e.pointerId);
        footInputManager.press(action, `touch:${e.pointerId}`);
        setPressed(true);
      }}
      onPointerUp={(e) => release(e.pointerId)}
      onPointerCancel={(e) => release(e.pointerId)}
      onLostPointerCapture={(e) => release(e.pointerId)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

/**
 * Analog thumbstick for landscape Android on-foot movement. Captures its own
 * pointer ID so the right thumb can simultaneously orbit the camera, hold
 * sprint, or tap the car door button without losing tracking.
 */
function VirtualJoystick() {
  const padRef = useRef<HTMLDivElement>(null);
  const activePointer = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0, active: false });

  useEffect(() => () => footInputManager.clearStick(), []);

  const updateFromEvent = useCallback((clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxRadius = Math.max(28, rect.width * 0.34);
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, maxRadius);
    const scale = dist > 1e-4 ? clampedDist / dist : 0;
    const kx = dx * scale;
    const ky = dy * scale;
    setKnob({ x: kx, y: ky, active: true });
    footInputManager.setStick(dx / maxRadius, dy / maxRadius);
  }, []);

  const release = useCallback((pointerId: number) => {
    if (activePointer.current !== pointerId) return;
    activePointer.current = null;
    setKnob({ x: 0, y: 0, active: false });
    footInputManager.clearStick();
  }, []);

  return (
    <div
      ref={padRef}
      role="group"
      aria-label="Джойстик перемещения"
      className={`hud-joystick select-none touch-none ${knob.active ? "is-active" : ""}`}
      onPointerDown={(e) => {
        if (activePointer.current !== null) return;
        e.preventDefault();
        e.stopPropagation();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        activePointer.current = e.pointerId;
        updateFromEvent(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (activePointer.current !== e.pointerId) return;
        updateFromEvent(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => release(e.pointerId)}
      onPointerCancel={(e) => release(e.pointerId)}
      onLostPointerCapture={(e) => release(e.pointerId)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="hud-joystick__tick hud-joystick__tick--n" aria-hidden />
      <span className="hud-joystick__tick hud-joystick__tick--e" aria-hidden />
      <span className="hud-joystick__tick hud-joystick__tick--s" aria-hidden />
      <span className="hud-joystick__tick hud-joystick__tick--w" aria-hidden />
      <div
        className="hud-joystick__knob"
        style={{ transform: `translate3d(${knob.x}px, ${knob.y}px, 0)` }}
        aria-hidden
      />
    </div>
  );
}

/**
 * Full-viewport touch drag surface behind HUD controls so the right thumb can
 * freely look around while walking on Android.
 */
function CameraLookPad() {
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const release = useCallback((pointerId: number) => {
    if (pointer.current?.id === pointerId) pointer.current = null;
  }, []);
  return (
    <div
      className="game-hud__look"
      onPointerDown={(e) => {
        if (pointer.current !== null) return;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      }}
      onPointerMove={(e) => {
        if (!pointer.current || pointer.current.id !== e.pointerId) return;
        const dx = e.clientX - pointer.current.x;
        const dy = e.clientY - pointer.current.y;
        pointer.current.x = e.clientX;
        pointer.current.y = e.clientY;
        footInputManager.addLookDelta(dx, dy);
      }}
      onPointerUp={(e) => release(e.pointerId)}
      onPointerCancel={(e) => release(e.pointerId)}
      onLostPointerCapture={(e) => release(e.pointerId)}
      onContextMenu={(e) => e.preventDefault()}
    />
  );
}

function CarDoorIcon({ entering }: { entering: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 17h11l1.5-5.2L15 7H7.5L5 11.8Z" />
      <circle cx="8" cy="17.5" r="1.5" />
      <circle cx="14.5" cy="17.5" r="1.5" />
      {entering ? (
        <path d="M22 12h-5m0 0 2.2-2.2M17 12l2.2 2.2" />
      ) : (
        <path d="M17 12h5m0 0-2.2-2.2M22 12l-2.2 2.2" />
      )}
    </svg>
  );
}

function SprintIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="14.5" cy="5.5" r="2" />
      <path d="M7 20l3.2-5.2 2.6 2 2.7-4.5" />
      <path d="M9.5 10.5l3.3-1.7 2.8 2.4 3.4-.7" />
      <path d="M4.5 14.5l3.5-.8" />
    </svg>
  );
}

function useKeyboard() {
  useEffect(() => {
    const driveMap: Record<string, Key> = {
      ArrowLeft: "left",
      KeyA: "left",
      ArrowRight: "right",
      KeyD: "right",
      ArrowUp: "gas",
      KeyW: "gas",
      ArrowDown: "stop",
      KeyS: "stop",
      Space: "stop",
    };
    const footMap: Record<string, FootDigitalAction> = {
      ArrowUp: "forward",
      KeyW: "forward",
      ArrowDown: "backward",
      KeyS: "backward",
      ArrowLeft: "left",
      KeyA: "left",
      ArrowRight: "right",
      KeyD: "right",
      ShiftLeft: "sprint",
      ShiftRight: "sprint",
    };
    const clearKeyboard = () => {
      inputManager.clearPrefix("key:");
      footInputManager.clearPrefix("key:");
    };
    const onBlur = () => {
      inputManager.clearAll();
      footInputManager.clearAll();
      const state = useGame.getState();
      if (state.phase === "playing" && !state.paused) state.setPaused(true);
    };
    const down = (e: KeyboardEvent) => {
      const state = useGame.getState();
      if (e.code === "Escape" && state.phase === "playing" && !state.mapOpen && !state.settingsOpen) {
        if (!e.repeat) state.setPaused(!state.paused);
        clearKeyboard();
        e.preventDefault();
        return;
      }
      if (e.code === "KeyM" && state.phase === "playing" && !state.settingsOpen && !state.paused) {
        if (!e.repeat) state.setMapOpen(true);
        clearKeyboard();
        e.preventDefault();
        return;
      }
      if ((e.code === "KeyF" || e.code === "KeyE") && state.phase === "playing" && !state.paused) {
        if (!e.repeat) state.toggleVehicle();
        e.preventDefault();
        return;
      }
      if (state.phase !== "playing" || state.paused) return;
      if (state.mode === "walking") {
        const footAction = footMap[e.code];
        if (footAction) {
          footInputManager.press(footAction, `key:${e.code}`);
          e.preventDefault();
        }
        return;
      }
      const action = driveMap[e.code];
      if (action) {
        inputManager.press(action, `key:${e.code}`);
        e.preventDefault();
      }
    };
    const up = (e: KeyboardEvent) => {
      const driveAction = driveMap[e.code];
      if (driveAction) inputManager.release(driveAction, `key:${e.code}`);
      const footAction = footMap[e.code];
      if (footAction) footInputManager.release(footAction, `key:${e.code}`);
    };
    const unsubscribe = useGame.subscribe((state) => {
      if (state.paused || state.phase !== "playing") clearKeyboard();
    });
    window.addEventListener("blur", onBlur);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      unsubscribe();
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);
}

function Speedo({ damage }: { damage: number }) {
  const speed = useGame((s) => s.speedKmh);
  const unit = useSettings((s) => s.preferences.unit);
  const pct = Math.min(speed / 190, 1);
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <div className="hud-card flex items-center gap-2 sm:gap-3">
      <div className="relative w-16 h-16 sm:w-20 sm:h-20 shrink-0">
        <svg viewBox="0 0 90 90" className="w-full h-full -rotate-[135deg]" aria-hidden>
          <circle cx="45" cy="45" r={r} fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="6" strokeDasharray={`${c * 0.75} ${c}`} strokeLinecap="round" />
          <circle cx="45" cy="45" r={r} fill="none" stroke={pct > 0.8 ? "#ff5a3c" : "#ffd166"} strokeWidth="6" strokeDasharray={`${c * 0.75 * pct} ${c}`} strokeLinecap="round" style={{ transition: "stroke-dasharray 0.12s linear" }} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl sm:text-2xl font-black tabular-nums text-white drop-shadow leading-none">{displaySpeed(speed, unit)}</span>
          <span className="text-[9px] uppercase tracking-widest text-white/60">{unit === "mph" ? "миль/ч" : "км/ч"}</span>
        </div>
      </div>
      <div className="flex flex-col gap-1 min-w-[74px]">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[9px] uppercase tracking-[.15em] text-white/60">Повреждения</span>
          <span className="text-[10px] font-bold tabular-nums text-white/80">{Math.round(damage)}%</span>
        </div>
        <div className="h-2 rounded-full bg-white/15 overflow-hidden">
          <div className="h-full rounded-full transition-[width]" style={{ width: `${damage}%`, background: damage > 70 ? "#ff604c" : "#e8bd70" }} />
        </div>
      </div>
    </div>
  );
}

/**
 * Same HUD slot as `Speedo` while exploring on foot: shows walking/running pace
 * and a live screen-relative compass & distance back to our parked car.
 */
function OnFootReadout({ damage }: { damage: number }) {
  const speed = useGame((s) => s.speedKmh);
  const sprinting = useGame((s) => s.sprinting);
  const carDistance = useGame((s) => s.carDistance);
  const carBearing = useGame((s) => s.carBearing);
  const unit = useSettings((s) => s.preferences.unit);
  const pct = Math.min(speed / 23, 1);
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <div className="hud-card flex items-center gap-2 sm:gap-3">
      <div className="relative w-16 h-16 sm:w-20 sm:h-20 shrink-0">
        <svg viewBox="0 0 90 90" className="w-full h-full -rotate-[135deg]" aria-hidden>
          <circle cx="45" cy="45" r={r} fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="6" strokeDasharray={`${c * 0.75} ${c}`} strokeLinecap="round" />
          <circle cx="45" cy="45" r={r} fill="none" stroke={sprinting ? "#80e7df" : "#ffd166"} strokeWidth="6" strokeDasharray={`${c * 0.75 * pct} ${c}`} strokeLinecap="round" style={{ transition: "stroke-dasharray 0.12s linear" }} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl sm:text-2xl font-black tabular-nums text-white drop-shadow leading-none">{displaySpeed(speed, unit)}</span>
          <span className="text-[8px] uppercase tracking-widest text-amber-200/80">{sprinting ? "бег" : "пешком"}</span>
        </div>
      </div>
      <div className="flex flex-col gap-1 min-w-[84px]">
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[9px] uppercase tracking-[.12em] text-amber-200/85">Наша машина</span>
          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold tabular-nums text-white/90">
            <span
              className="inline-block text-amber-300 leading-none"
              style={{ transform: `rotate(${(carBearing * 180) / Math.PI}deg)` }}
              aria-hidden
            >
              ↑
            </span>
            {Math.round(carDistance)} м
          </span>
        </div>
        <div className="h-2 rounded-full bg-white/15 overflow-hidden" title={`Повреждения: ${Math.round(damage)}%`}>
          <div className="h-full rounded-full transition-[width]" style={{ width: `${damage}%`, background: damage > 70 ? "#ff604c" : "#e8bd70" }} />
        </div>
      </div>
    </div>
  );
}

/** Landmark labels flip to the left of their dot near the map edge instead of
 * being cut off by the frame. */
function landmarkLabelOnLeft(landmarkX: number, viewX: number, viewWidth: number): boolean {
  return landmarkX - viewX > viewWidth * 0.62;
}

function MiniMap() {
  const x = useGame((s) => s.mapX);
  const z = useGame((s) => s.mapZ);
  const heading = useGame((s) => s.mapHeading);
  const mode = useGame((s) => s.mode);
  const route = useNavigation((s) => s.route);
  const clampedCarX = Math.max(x - 76, Math.min(x + 76, car.x));
  const clampedCarZ = Math.max(z - 61, Math.min(z + 61, car.z));
  const carOffscreen = clampedCarX !== car.x || clampedCarZ !== car.z;
  return <div className="hud-card hud-card--map !p-0 overflow-hidden !rounded-xl">
    <div className="px-2 pt-1 text-[9px] uppercase tracking-[.2em] text-amber-200/90">
      {mode === "walking" ? "Город · пешком" : "Город · свободная езда"}
    </div>
    <svg className="w-24 h-20 sm:w-32 sm:h-24" viewBox={`${x - 85} ${z - 70} 170 140`} aria-label="Карта ближайших улиц">
      <rect x={-CITY_HALF_WIDTH} y={ROAD_END} width={CITY_HALF_WIDTH * 2} height={ROAD_START - ROAD_END} fill="#4a5a4d" />
      {SIDE_STREETS.map((road) => <rect key={road} x={road - 7} y={ROAD_END} width="14" height={ROAD_START - ROAD_END} fill="#8f9890" />)}
      {CROSS_STREETS.map((road) => <rect key={road} x={-CITY_HALF_WIDTH} y={road - 8} width={CITY_HALF_WIDTH * 2} height="16" fill="#8f9890" />)}
      {route && <polyline points={route.points.map((point) => `${point.x},${point.z}`).join(" ")} fill="none" stroke="#80e7df" strokeWidth="2.5" />}
      {LANDMARKS.map((landmark) => {
        const left = landmarkLabelOnLeft(landmark.x, x - 85, 170);
        return <g key={landmark.name}>
          <circle cx={landmark.x} cy={landmark.z} r="4" fill="#efbd65" />
          <text
            x={landmark.x + (left ? -6 : 6)}
            y={landmark.z + 2}
            fontSize="7"
            fill="white"
            textAnchor={left ? "end" : "start"}
          >{landmark.name}</text>
        </g>;
      })}
      {mode === "walking" && (
        <g
          transform={`translate(${clampedCarX} ${clampedCarZ}) rotate(${carOffscreen ? 0 : (-car.heading * 180) / Math.PI})`}
          aria-label="Наша машина"
        >
          {carOffscreen ? (
            <circle r="5.2" fill="#ffd166" stroke="#182626" strokeWidth="1.5" />
          ) : (
            <rect x="-3.4" y="-5.8" width="6.8" height="11.6" rx="2" fill="#ffd166" stroke="#182626" strokeWidth="1.3" />
          )}
        </g>
      )}
      <g transform={`translate(${x} ${z}) rotate(${-heading * 180 / Math.PI})`}>
        <path d="M 0 -7 L 5 5 L 0 3 L -5 5 Z" fill="#fff" stroke="#1c2829" strokeWidth="1" />
      </g>
    </svg>
  </div>;
}

function FpsCounter() {
  const fps = useGame((s) => s.fps);
  const show = useSettings((s) => s.preferences.showFps);
  if (!show) return null;
  return <div className="hud-fps" aria-label={`Частота кадров: ${fps === null ? "измерение" : fps}`}>
    <span className={fps !== null && fps < 30 ? "text-amber-300" : "text-emerald-300"}>{fps ?? "—"}</span> FPS
  </div>;
}

export function HUD() {
  useKeyboard();
  const phase = useGame((s) => s.phase);
  const mode = useGame((s) => s.mode);
  const damage = useGame((s) => s.damage);
  const canExitCar = useGame((s) => s.canExitCar);
  const canEnterCar = useGame((s) => s.canEnterCar);
  const exitCar = useGame((s) => s.exitCar);
  const enterCar = useGame((s) => s.enterCar);
  const start = useGame((s) => s.start);
  const paused = useGame((s) => s.paused);
  const mapOpen = useGame((s) => s.mapOpen);
  const settingsOpen = useGame((s) => s.settingsOpen);
  const showTouch = useSettings((s) => s.preferences.showTouchControls);

  return (
    <div className="game-hud">
      {phase === "playing" && <>
        <div className="game-hud__top">
          <MiniMap />
          <div className="game-hud-actions">
            <button onClick={() => useGame.getState().setMapOpen(true)} aria-label="Открыть карту">КАРТА <span>M</span></button>
            <button onClick={() => useGame.getState().setPaused(true)} aria-label="Пауза">Ⅱ</button>
          </div>
          {mode === "walking" ? <OnFootReadout damage={damage} /> : <Speedo damage={damage} />}
          <FpsCounter />
        </div>
        <NavigationBanner />
      </>}

      {/* Camera swipe pad behind on-foot buttons */}
      {phase === "playing" && !paused && mode === "walking" && <CameraLookPad />}

      {/* Landscape Android touch controls */}
      {phase === "playing" && !paused && showTouch && mode === "driving" && (
        <div className="game-hud__touch pointer-events-none">
          <div className="game-hud__touch-left pointer-events-auto">
            <TouchButton k="left" className="w-20 h-20 sm:w-24 sm:h-24 text-4xl">
              ◀
            </TouchButton>
            <TouchButton k="right" className="w-20 h-20 sm:w-24 sm:h-24 text-4xl">
              ▶
            </TouchButton>
          </div>
          <div className="game-hud__touch-right game-hud__touch-right--stack pointer-events-none">
            <button
              type="button"
              aria-label="Выйти из машины"
              onClick={exitCar}
              onPointerDown={(e) => e.stopPropagation()}
              className={`pointer-events-auto select-none touch-none h-11 sm:h-12 px-3.5 sm:px-4 rounded-xl border backdrop-blur-md shadow-lg shadow-black/40 flex items-center gap-2 text-[11px] font-extrabold tracking-wider transition-all active:scale-95 ${
                canExitCar
                  ? "border-amber-300/50 bg-black/55 text-amber-100"
                  : "border-white/15 bg-black/30 text-white/50"
              }`}
            >
              <CarDoorIcon entering={false} />
              <span>ВЫЙТИ</span>
            </button>
            <div className="flex items-end gap-2.5 pointer-events-auto">
              <TouchButton k="stop" className="w-20 h-16 sm:w-24 sm:h-20 text-xs font-bold tracking-widest">
                ТОРМОЗ
              </TouchButton>
              <TouchButton k="gas" className="w-24 h-24 sm:w-28 sm:h-28 text-xs font-bold tracking-widest !bg-amber-500/40 border-amber-300/40">
                ГАЗ
              </TouchButton>
            </div>
          </div>
        </div>
      )}

      {phase === "playing" && !paused && showTouch && mode === "walking" && (
        <div className="game-hud__touch pointer-events-none">
          <div className="game-hud__touch-left pointer-events-auto">
            <VirtualJoystick />
          </div>
          <div className="game-hud__touch-right pointer-events-auto">
            {canEnterCar && (
              <button
                type="button"
                aria-label="Сесть в нашу машину"
                onClick={enterCar}
                onPointerDown={(e) => e.stopPropagation()}
                className="select-none touch-none h-20 sm:h-24 px-4 sm:px-5 rounded-2xl border-2 border-amber-200 bg-amber-400/95 text-slate-950 font-black text-xs tracking-wider shadow-xl shadow-amber-500/35 flex flex-col items-center justify-center gap-1.5 active:scale-95 transition-transform"
              >
                <CarDoorIcon entering />
                <span>В МАШИНУ</span>
              </button>
            )}
            <FootTouchButton action="sprint" className="w-20 h-20 sm:w-24 sm:h-24 text-xs font-bold tracking-widest">
              <SprintIcon />
              <span>БЕГ</span>
            </FootTouchButton>
          </div>
        </div>
      )}

      {/* menu */}
      {phase === "menu" && (
        <div className="absolute inset-0 pointer-events-auto flex items-center justify-center bg-gradient-to-t from-black/70 via-black/30 to-black/40">
          <div className="text-center px-6 max-w-xl">
            <div className="text-[11px] uppercase tracking-[0.5em] text-amber-200/90 mb-3">Открытый город</div>
            <h1 className="text-4xl sm:text-6xl font-black text-white leading-none drop-shadow-2xl">
              SUNSET <span className="text-amber-300">BOULEVARD</span>
            </h1>
            <p className="mt-4 text-white/75 text-sm sm:text-base">
              Свободно исследуй город за рулём и пешком без таймера и контрольных точек. Паркуй машину у площадей, прогуливайся по бульвару и дворам и открывай знаковые места.
            </p>
            <button
              onClick={() => {
                start();
                const el = document.documentElement as any;
                try {
                  const result = (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el);
                  if (result && typeof result.catch === "function") result.catch(() => {});
                } catch {}
                try {
                  (screen.orientation as any)?.lock?.("landscape").catch(() => {});
                } catch {}
              }}
              className="mt-7 px-10 py-4 rounded-2xl bg-amber-400 text-black font-black text-lg tracking-wide shadow-2xl shadow-amber-500/30 active:scale-95 transition-transform"
            >
              В ПУТЬ
            </button>
            <div className="mt-5 text-[11px] text-white/50">
              Android горизонтально · Руль / ГАЗ / ВЫЙТИ · Пешком: стик + обзор + БЕГ · ПК: WASD, Shift, F
            </div>
            <button className="menu-settings" onClick={() => useGame.getState().setSettingsOpen(true)}>Настройки</button>
          </div>
        </div>
      )}

      {phase === "playing" && paused && !mapOpen && !settingsOpen && <PausePanel />}
      {mapOpen && <MapPanel />}
      {settingsOpen && <SettingsPanel />}
      {phase === "menu" && <FpsCounter />}

      {/* rotate prompt */}
      <div className="rotate-prompt absolute inset-0 z-50 bg-black flex-col items-center justify-center text-white text-center p-8 hidden">
        <div className="text-6xl mb-4 animate-bounce">📱↻</div>
        <div className="text-xl font-bold">Поверните телефон горизонтально</div>
        <div className="text-white/60 mt-2 text-sm">Игра рассчитана на ландшафтную ориентацию</div>
      </div>
    </div>
  );
}
