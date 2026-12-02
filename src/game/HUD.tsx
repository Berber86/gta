import { useEffect, useCallback, useMemo, useRef, useState } from "react";
import { useGame, player } from "./store";
import { CARRYABLE_ITEMS, findNearestCarryItem, useCarry } from "./items/carry";
import { traffic } from "./Traffic";
import { triggerCarHornAlert } from "./cityLife/pedestrianProximity";
import { inputManager } from "./controls";
import { walkInputManager, type WalkDigitalControl } from "./player/walkControls";
import {
  LANDMARKS,
  crossStreetsForScope,
  halfWidthForScope,
  inWorldScopeXZ,
  roadEndForScope,
  roadStartForScope,
  sideStreetsForScope,
  type WorldScope,
} from "./world";
import { PLAZA_SITES, createBuildingLots } from "./composition/districts";
import { COUNTRYSIDE_ROADS, EMERALD_LAKE, OCEAN_PIER } from "./composition/countryside";
import { useSettings } from "./settings/store";
import { displaySpeed } from "./settings/preferences";
import { useNavigation } from "./navigation/store";
import { formatDistance } from "./navigation/routing";
import { MapPanel } from "./ui/MapPanel";
import { SettingsPanel } from "./ui/SettingsPanel";
import { PausePanel } from "./ui/PausePanel";
import { NavigationBanner } from "./ui/NavigationBanner";
import { soundEngine, useSoundEnabled } from "./audio/soundEngine";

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

function WalkTouchButton({ action, className, children }: { action: WalkDigitalControl; className: string; children: React.ReactNode }) {
  const pointers = useRef(new Set<number>());
  useEffect(() => {
    const active = pointers.current;
    return () => {
      for (const id of active) walkInputManager.release(action, `touch:${id}`);
      active.clear();
    };
  }, [action]);
  const release = useCallback((pointerId: number) => {
    pointers.current.delete(pointerId);
    walkInputManager.release(action, `touch:${pointerId}`);
  }, [action]);
  return (
    <button
      className={`select-none touch-none rounded-full border border-white/20 bg-black/35 backdrop-blur-md text-white/90 active:bg-amber-400/45 active:border-amber-300/60 active:scale-95 transition-transform shadow-lg shadow-black/40 flex items-center justify-center ${className}`}
      onPointerDown={(e) => {
        e.preventDefault();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        pointers.current.add(e.pointerId);
        walkInputManager.press(action, `touch:${e.pointerId}`);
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

function VirtualJoystick() {
  const padRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const activePointer = useRef<number | null>(null);

  const resetStick = useCallback(() => {
    activePointer.current = null;
    if (knobRef.current) {
      knobRef.current.style.transition = "transform 110ms ease-out";
      knobRef.current.style.transform = "translate3d(0px, 0px, 0px)";
    }
    walkInputManager.setJoystick(0, 0);
  }, []);

  useEffect(() => resetStick, [resetStick]);

  const updateStick = useCallback((clientX: number, clientY: number) => {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = Math.max(24, rect.width * 0.34);
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    if (knobRef.current) {
      knobRef.current.style.transition = "none";
      knobRef.current.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0px)`;
    }
    // Up on screen (-dy) corresponds to positive forward joystick (+Y)
    walkInputManager.setJoystick(dx / maxR, -dy / maxR);
  }, []);

  return (
    <div
      ref={padRef}
      role="application"
      aria-label="Джойстик перемещения"
      className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full border border-white/25 bg-black/35 backdrop-blur-md shadow-lg shadow-black/40 flex items-center justify-center touch-none select-none"
      onPointerDown={(e) => {
        if (activePointer.current !== null) return;
        e.preventDefault();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        activePointer.current = e.pointerId;
        updateStick(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (e.pointerId !== activePointer.current) return;
        updateStick(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (e.pointerId === activePointer.current) resetStick();
      }}
      onPointerCancel={(e) => {
        if (e.pointerId === activePointer.current) resetStick();
      }}
      onLostPointerCapture={(e) => {
        if (e.pointerId === activePointer.current) resetStick();
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="absolute top-1.5 text-[9px] text-white/35 pointer-events-none">▲</span>
      <span className="absolute bottom-1.5 text-[9px] text-white/35 pointer-events-none">▼</span>
      <span className="absolute left-2 text-[9px] text-white/35 pointer-events-none">◀</span>
      <span className="absolute right-2 text-[9px] text-white/35 pointer-events-none">▶</span>
      <div
        ref={knobRef}
        className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-gradient-to-b from-white/85 to-slate-200/75 border-2 border-amber-200/80 ring-2 ring-slate-950/35 shadow-md flex items-center justify-center pointer-events-none"
      >
        <span className="w-2.5 h-2.5 rounded-full bg-slate-900/45" />
      </div>
    </div>
  );
}

function CameraLookLayer() {
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  useEffect(() => () => { pointer.current = null; }, []);
  return (
    <div
      className="game-hud__look-zone"
      aria-hidden
      onPointerDown={(e) => {
        if (pointer.current !== null) return;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        pointer.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
      }}
      onPointerMove={(e) => {
        if (!pointer.current || e.pointerId !== pointer.current.id) return;
        const dx = e.clientX - pointer.current.x;
        const dy = e.clientY - pointer.current.y;
        pointer.current.x = e.clientX;
        pointer.current.y = e.clientY;
        walkInputManager.addLookDelta(-dx * 0.0058, dy * 0.0056);
      }}
      onPointerUp={(e) => {
        if (pointer.current?.id === e.pointerId) pointer.current = null;
      }}
      onPointerCancel={(e) => {
        if (pointer.current?.id === e.pointerId) pointer.current = null;
      }}
      onLostPointerCapture={(e) => {
        if (pointer.current?.id === e.pointerId) pointer.current = null;
      }}
      onContextMenu={(e) => e.preventDefault()}
    />
  );
}

function trafficExitObstacles() {
  return traffic
    .filter((t) => Math.abs(t.z) < 5000)
    .map((t) => ({
      x: t.x,
      z: t.z,
      halfX: t.axis === "x" ? 2.45 : 1.0,
      halfZ: t.axis === "x" ? 1.0 : 2.45,
    }));
}

function useKeyboard() {
  useEffect(() => {
    const drivingMap: Record<string, Key> = {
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
    const walkMap: Record<string, WalkDigitalControl> = {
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
      KeyQ: "camLeft",
      KeyE: "camRight",
      KeyR: "camUp",
      PageUp: "camUp",
      KeyC: "camDown",
      PageDown: "camDown",
    };
    const clearKeyboard = () => {
      inputManager.clearPrefix("key:");
      walkInputManager.clearPrefix("key:");
    };
    const onBlur = () => {
      inputManager.clearAll();
      walkInputManager.clearAll();
      const state = useGame.getState();
      if (state.phase === "playing" && !state.paused) state.setPaused(true);
    };
    const down = (e: KeyboardEvent) => {
      soundEngine.unlock();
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
      if (state.phase !== "playing" || state.paused) return;
      if (e.code === "KeyF") {
        if (!e.repeat) state.toggleVehicle(trafficExitObstacles());
        e.preventDefault();
        return;
      }
      if (e.code === "KeyE" && state.playerMode === "walking") {
        if (!e.repeat) toggleCarry(state);
        e.preventDefault();
        return;
      }
      if (state.playerMode === "driving" || state.playerMode === "boating") {
        if (e.code === "KeyH" && state.playerMode === "driving") {
          if (!e.repeat) {
            soundEngine.unlock();
            soundEngine.playHorn();
            triggerCarHornAlert();
          }
          e.preventDefault();
          return;
        }
        const action = drivingMap[e.code];
        if (action) {
          inputManager.press(action, `key:${e.code}`);
          e.preventDefault();
        }
      } else {
        const action = walkMap[e.code];
        if (action) {
          walkInputManager.press(action, `key:${e.code}`);
          e.preventDefault();
        }
      }
    };
    const up = (e: KeyboardEvent) => {
      const driveAction = drivingMap[e.code];
      if (driveAction) inputManager.release(driveAction, `key:${e.code}`);
      const walkAction = walkMap[e.code];
      if (walkAction) walkInputManager.release(walkAction, `key:${e.code}`);
    };
    let lastMode = useGame.getState().playerMode;
    const unsubscribe = useGame.subscribe((state) => {
      if (state.paused || state.phase !== "playing" || state.playerMode !== lastMode) {
        lastMode = state.playerMode;
        clearKeyboard();
      }
    });
    const onFirstPointer = () => soundEngine.unlock();
    window.addEventListener("pointerdown", onFirstPointer, { passive: true });
    window.addEventListener("blur", onBlur);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      unsubscribe();
      window.removeEventListener("pointerdown", onFirstPointer);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);
}

/**
 * Speed and damage (or walking pace and car proximity), as one readout.
 */
function StatusCard({ damage }: { damage: number }) {
  const playerMode = useGame((s) => s.playerMode);
  const speed = useGame((s) => s.speedKmh);
  const mapX = useGame((s) => s.mapX);
  const mapZ = useGame((s) => s.mapZ);
  const carMapX = useGame((s) => s.carMapX);
  const carMapZ = useGame((s) => s.carMapZ);

  const canEnterCar = useGame((s) => s.canEnterCar);
  const canEnterBoat = useGame((s) => s.canEnterBoat);
  const unit = useSettings((s) => s.preferences.unit);

  const walking = playerMode === "walking";
  const boating = playerMode === "boating";
  const pct = Math.min(speed / (walking ? 24 : boating ? 50 : 190), 1);
  const r = 34;
  const c = 2 * Math.PI * r;
  const distToCar = Math.hypot(carMapX - mapX, carMapZ - mapZ);
  const knots = Math.round((speed / 3.6) * 1.94384);
  const speedLabel = boating ? String(knots) : displaySpeed(speed, unit);
  const unitLabel = boating ? "уз" : unit === "mph" ? "миль/ч" : "км/ч";

  return (
    <div className="hud-card hud-status-card flex items-center gap-2 sm:gap-3">
      <div className="hud-status-card__dial relative w-12 h-12 sm:w-16 sm:h-16 shrink-0">
        <svg viewBox="0 0 90 90" className="w-full h-full -rotate-[135deg]" aria-hidden>
          <circle cx="45" cy="45" r={r} fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="6" strokeDasharray={`${c * 0.75} ${c}`} strokeLinecap="round" />
          <circle
            cx="45"
            cy="45"
            r={r}
            fill="none"
            stroke={walking ? "#78ebe0" : boating ? "#6fd3e7" : pct > 0.8 ? "#ff5a3c" : "#ffd166"}
            strokeWidth="6"
            strokeDasharray={`${c * 0.75 * pct} ${c}`}
            strokeLinecap="round"
            style={{ transition: "stroke-dasharray 0.12s linear" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="hud-status-card__speed text-base sm:text-xl font-black tabular-nums text-white drop-shadow leading-none">{speedLabel}</span>
          <span className="text-[8px] uppercase tracking-widest text-white/60">{unitLabel}</span>
        </div>
      </div>
      {boating ? (
        <div className="hud-status-card__meta flex flex-col gap-0.5 min-w-[72px]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[9px] uppercase tracking-[.12em] text-sky-200/85">Лодка</span>
            <span className="text-[10px] font-bold tabular-nums text-white/85">{speed > 18 ? "Под мотором" : speed > 1 ? "Ход" : "Дрейф"}</span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[9px] uppercase tracking-[.12em] text-white/60">F — причал</span>
            <span className="text-[10px] font-bold text-teal-300">Выйти</span>
          </div>
        </div>
      ) : walking ? (
        <div className="hud-status-card__meta flex flex-col gap-0.5 min-w-[68px]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[9px] uppercase tracking-[.12em] text-teal-200/80">Пешком</span>
            <span className="text-[10px] font-bold tabular-nums text-white/85">{speed > 15 ? "Бег" : speed > 1 ? "Шаг" : "Стоит"}</span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[9px] uppercase tracking-[.12em] text-white/60">Авто</span>
            <span className={`text-[10px] font-bold tabular-nums ${canEnterCar ? "text-teal-300" : "text-amber-200"}`}>
              {canEnterCar ? "Рядом" : formatDistance(distToCar)}
            </span>
          </div>
          {canEnterBoat && (
            <div className="flex items-baseline justify-between gap-2 border-t border-white/10 pt-0.5">
              <span className="text-[9px] uppercase tracking-[.12em] text-sky-200/85">Лодка</span>
              <span className="text-[10px] font-bold text-teal-300">Рядом</span>
            </div>
          )}
        </div>
      ) : (
        <div className="hud-status-card__meta flex flex-col gap-1 min-w-[70px]">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[9px] uppercase tracking-[.12em] text-white/60">Урон</span>
            <span className="text-[10px] font-bold tabular-nums text-white/85">{Math.round(damage)}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
            <div className="h-full rounded-full transition-[width]" style={{ width: `${damage}%`, background: damage > 70 ? "#ff604c" : "#e8bd70" }} />
          </div>
        </div>
      )}
    </div>
  );
}

/** Landmark labels flip to the left of their dot near the map edge instead of
 * being cut off by the frame. */
function landmarkLabelOnLeft(landmarkX: number, viewX: number, viewWidth: number): boolean {
  return landmarkX - viewX > viewWidth * 0.62;
}

function MiniMap() {
  const playerMode = useGame((s) => s.playerMode);
  const worldScope = useGame((s) => s.worldScope);
  const x = useGame((s) => s.mapX);
  const z = useGame((s) => s.mapZ);
  const heading = useGame((s) => s.mapHeading);
  const carX = useGame((s) => s.carMapX);
  const carZ = useGame((s) => s.carMapZ);
  const carHeading = useGame((s) => s.carMapHeading);
  const boatX = useGame((s) => s.boatMapX);
  const boatZ = useGame((s) => s.boatMapZ);
  const route = useNavigation((s) => s.route);
  const halfWidth = halfWidthForScope(worldScope);
  const roadStart = roadStartForScope(worldScope);
  const roadEnd = roadEndForScope(worldScope);
  const sideStreets = sideStreetsForScope(worldScope);
  const crossStreets = crossStreetsForScope(worldScope);
  const landmarks = LANDMARKS.filter((l) => inWorldScopeXZ(l.x, l.z, worldScope, 0, 0));
  const plazas = PLAZA_SITES.filter((p) => inWorldScopeXZ(p.x, p.z, worldScope, 0, 0));
  const allBuildings = useMemo(
    () =>
      createBuildingLots().filter((b) =>
        inWorldScopeXZ(b.x, b.z, worldScope, -b.d / 2, -b.w / 2),
      ),
    [worldScope],
  );
  const visibleBuildings = allBuildings.filter(
    (b) => Math.abs(b.x - x) < 105 + b.d / 2 && Math.abs(b.z - z) < 90 + b.w / 2,
  );
  return <div className="hud-card hud-card--map !p-0 overflow-hidden !rounded-xl">
    <div className="hud-map__title px-2 pt-1 pb-0.5 flex items-center justify-between gap-2 text-[9px] uppercase tracking-[.18em] text-amber-200/95 bg-slate-950/55 border-b border-white/10">
      <span>{worldScope === "district" ? "Квартал" : "Город"} · {playerMode === "walking" ? "пешком" : playerMode === "boating" ? "на лодке" : "свободная езда"}</span>
      <span className="text-[8px] font-black text-emerald-300/90 tracking-widest">С</span>
    </div>
    <svg className="hud-map__svg w-24 h-[68px] sm:w-28 sm:h-20 block" viewBox={`${x - 85} ${z - 70} 170 140`} aria-label="Карта ближайших улиц">
      <rect x={x - 140} y={z - 140} width="280" height="280" fill="#182524" />
      {worldScope === "full" && (
        <g aria-hidden>
          <rect x="-520" y="-600" width="200" height="405" fill="#134861" />
          <rect x="-328" y="-565" width="80" height="340" fill="#b8a06e" />
          <rect x={OCEAN_PIER.tipX} y={OCEAN_PIER.z - 4} width={OCEAN_PIER.rampStartX - OCEAN_PIER.tipX} height="8" fill="#9a7248" />
          <rect x="140" y="-445" width="240" height="365" fill="#203729" />
          <ellipse cx={EMERALD_LAKE.x} cy={EMERALD_LAKE.z} rx={EMERALD_LAKE.radiusX} ry={EMERALD_LAKE.radiusZ} fill="#1b747d" />
          <rect x={EMERALD_LAKE.dockMinX} y={EMERALD_LAKE.z - 2.5} width={EMERALD_LAKE.dockMaxX - EMERALD_LAKE.dockMinX} height="5" fill="#9a7248" />
          {COUNTRYSIDE_ROADS.map((seg) => {
            const minX = Math.min(seg.x0, seg.x1);
            const maxX = Math.max(seg.x0, seg.x1);
            const minZ = Math.min(seg.z0, seg.z1);
            const maxZ = Math.max(seg.z0, seg.z1);
            return seg.z0 === seg.z1 ? (
              <g key={`c-road-${seg.id}`}>
                <rect x={minX} y={seg.z0 - 8} width={maxX - minX} height="16" fill="#5e6964" />
                <line x1={minX} y1={seg.z0} x2={maxX} y2={seg.z0} stroke="#d7b25c" strokeOpacity="0.45" strokeWidth="0.8" strokeDasharray="4 4" />
              </g>
            ) : (
              <g key={`c-road-${seg.id}`}>
                <rect x={seg.x0 - 8} y={minZ} width="16" height={maxZ - minZ} fill="#5e6964" />
                <line x1={seg.x0} y1={minZ} x2={seg.x0} y2={maxZ} stroke="#d7b25c" strokeOpacity="0.45" strokeWidth="0.8" strokeDasharray="4 4" />
              </g>
            );
          })}
        </g>
      )}
      <rect x={-halfWidth} y={roadEnd} width={halfWidth * 2} height={roadStart - roadEnd} fill="#26332e" />
      {sideStreets.map((road) => (
        <g key={`curb-${road}`}>
          <rect x={road - 11} y={roadEnd} width="22" height={roadStart - roadEnd} fill="#394640" />
          <rect x={road - 7} y={roadEnd} width="14" height={roadStart - roadEnd} fill="#5e6964" />
          <line x1={road} y1={roadEnd} x2={road} y2={roadStart} stroke="#d7b25c" strokeOpacity="0.45" strokeWidth="0.8" strokeDasharray="4 4" />
        </g>
      ))}
      {crossStreets.map((road) => (
        <g key={`cross-${road}`}>
          <rect x={-halfWidth} y={road - 11} width={halfWidth * 2} height="22" fill="#394640" />
          <rect x={-halfWidth} y={road - 8} width={halfWidth * 2} height="16" fill="#5e6964" />
          <line x1={-halfWidth} y1={road} x2={halfWidth} y2={road} stroke="#d7b25c" strokeOpacity="0.4" strokeWidth="0.8" strokeDasharray="4 4" />
          {sideStreets.map((avenue) => (
            <g key={`xw-${road}-${avenue}`} opacity="0.5">
              <line x1={avenue - 6.5} y1={road - 9.5} x2={avenue + 6.5} y2={road - 9.5} stroke="#e7e4d8" strokeWidth="1.2" strokeDasharray="1.8 1.8" />
              <line x1={avenue - 6.5} y1={road + 9.5} x2={avenue + 6.5} y2={road + 9.5} stroke="#e7e4d8" strokeWidth="1.2" strokeDasharray="1.8 1.8" />
            </g>
          ))}
        </g>
      ))}
      {plazas.map((plaza) => (
        <rect
          key={plaza.id}
          x={plaza.x - plaza.width / 2}
          y={plaza.z - plaza.length / 2}
          width={plaza.width}
          height={plaza.length}
          rx="2.5"
          fill="#3d6145"
          stroke="#678f6c"
          strokeWidth="0.9"
        />
      ))}
      {visibleBuildings.map((b, idx) => (
        <g key={`${b.x}-${b.z}-${idx}`}>
          <rect
            x={b.x - b.d / 2 + 1.2}
            y={b.z - b.w / 2 + 1.4}
            width={b.d}
            height={b.w}
            rx="1.2"
            fill="#0e1615"
            fillOpacity="0.55"
          />
          <rect
            x={b.x - b.d / 2}
            y={b.z - b.w / 2}
            width={b.d}
            height={b.w}
            rx="1.2"
            fill={b.h > 22 ? "#1b2422" : "#222c29"}
            stroke="#4c5e56"
            strokeWidth="0.7"
          />
          {b.d > 10 && b.w > 10 && (
            <rect
              x={b.x - b.d / 2 + 2.2}
              y={b.z - b.w / 2 + 2.2}
              width={b.d - 4.4}
              height={b.w - 4.4}
              rx="0.8"
              fill={b.h > 22 ? "#283531" : "#2d3b37"}
            />
          )}
        </g>
      ))}
      {Math.abs(-14 - x) < 95 && Math.abs(4.35 - z) < 80 && (
        <g transform="translate(-14, 4.35)">
          <circle r="3.4" fill="#d98b3c" stroke="#15201e" strokeWidth="1.0" />
          <circle r="1.2" fill="#fff3d6" />
        </g>
      )}
      {route && (
        <>
          <polyline points={route.points.map((point) => `${point.x},${point.z}`).join(" ")} fill="none" stroke="#153738" strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round" />
          <polyline points={route.points.map((point) => `${point.x},${point.z}`).join(" ")} fill="none" stroke="#80e7df" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {landmarks.map((landmark) => {
        const left = landmarkLabelOnLeft(landmark.x, x - 85, 170);
        return <g key={landmark.name}>
          <circle cx={landmark.x} cy={landmark.z} r="4" fill="#efbd65" stroke="#172423" strokeWidth="1" />
          <text
            x={landmark.x + (left ? -6 : 6)}
            y={landmark.z + 2}
            fontSize="7"
            fill="#f5f3ea"
            stroke="#131c1b"
            strokeWidth="1.6"
            paintOrder="stroke"
            textAnchor={left ? "end" : "start"}
          >{landmark.name}</text>
        </g>;
      })}
      {playerMode === "walking" && (
        <g transform={`translate(${carX} ${carZ}) rotate(${-carHeading * 180 / Math.PI})`}>
          <rect x="-3.4" y="-5.6" width="6.8" height="11.2" rx="2" fill="#f4c47c" stroke="#1c2829" strokeWidth="1.2" />
          <rect x="-2" y="-2.5" width="4" height="3.2" rx="0.8" fill="#1c2829" />
        </g>
      )}
      {(playerMode === "walking" || playerMode === "driving") && worldScope === "full" && (
        <g transform={`translate(${boatX} ${boatZ})`}>
          <path d="M 0 -4 L 2.8 3 L 0 2.1 L -2.8 3 Z" fill="#7ee6ff" stroke="#1c2829" strokeWidth="1.1" />
        </g>
      )}
      <g transform={`translate(${x} ${z}) rotate(${-heading * 180 / Math.PI})`}><path d="M 0 -7 L 5 5 L 0 3 L -5 5 Z" fill="#fff" stroke="#1c2829" strokeWidth="1.1" /></g>
    </svg>
  </div>;
}

/**
 * E / the touch button: grab the nearest beach prop in reach,
 * or set down whatever the hero is carrying.
 */
function toggleCarry(state: ReturnType<typeof useGame.getState>): void {
  const carry = useCarry.getState();
  if (carry.carriedId) {
    carry.dropCarried(player.x, player.z, player.heading, state.worldScope);
    soundEngine.playImpact(0.22);
    return;
  }
  const nearest = findNearestCarryItem(carry.positions, null, player.x, player.z, 2.1);
  if (nearest && carry.pickup(nearest)) {
    soundEngine.playImpact(0.14);
  }
}

function VehicleActionButton() {
  const playerMode = useGame((s) => s.playerMode);
  const canExitCar = useGame((s) => s.canExitCar);
  const canEnterCar = useGame((s) => s.canEnterCar);
  const canExitBoat = useGame((s) => s.canExitBoat);
  const canEnterBoat = useGame((s) => s.canEnterBoat);
  const speedKmh = useGame((s) => s.speedKmh);

  if (playerMode === "boating") {
    return (
      <button
        type="button"
        disabled={!canExitBoat}
        onClick={(e) => {
          useGame.getState().exitBoat();
          e.currentTarget.blur();
        }}
        onContextMenu={(e) => e.preventDefault()}
        aria-label={canExitBoat ? "Причалить и выйти из лодки" : speedKmh <= 16 ? "Подойдите к берегу или причалу" : "Снизьте ход, чтобы выйти из лодки"}
        className={`hud-vehicle-btn select-none touch-none flex items-center gap-1.5 px-3.5 h-10 sm:h-11 rounded-xl border text-xs font-extrabold tracking-wider shadow-lg shadow-black/40 transition-all ${
          canExitBoat
            ? "border-sky-300/55 bg-sky-950/85 text-white active:scale-95 hover:bg-sky-900/90 cursor-pointer"
            : "border-white/10 bg-black/35 text-white/40 cursor-not-allowed"
        }`}
      >
        <span aria-hidden>⚓</span>
        <span>{canExitBoat ? "ВЫЙТИ" : speedKmh <= 16 ? "ИЩИТЕ БЕРЕГ" : "ТИШЕ ХОД"}</span>
        <span className="hud-key-hint">F</span>
      </button>
    );
  }

  if (playerMode === "driving") {
    return (
      <button
        type="button"
        disabled={!canExitCar}
        onClick={(e) => {
          useGame.getState().exitCar(trafficExitObstacles());
          e.currentTarget.blur();
        }}
        onContextMenu={(e) => e.preventDefault()}
        aria-label={canExitCar ? "Выйти из машины" : "Снизьте скорость, чтобы выйти"}
        className={`hud-vehicle-btn select-none touch-none flex items-center gap-1.5 px-3.5 h-10 sm:h-11 rounded-xl border text-xs font-extrabold tracking-wider shadow-lg shadow-black/40 transition-all ${
          canExitCar
            ? "border-amber-300/45 bg-slate-900/80 text-white active:scale-95 hover:bg-slate-800/90 cursor-pointer"
            : "border-white/10 bg-black/35 text-white/40 cursor-not-allowed"
        }`}
      >
        <span aria-hidden>🚪</span>
        <span>{canExitCar ? "ВЫЙТИ" : "МЕДЛЕННЕЕ"}</span>
        <span className="hud-key-hint">F</span>
      </button>
    );
  }

  if (canEnterBoat) {
    return (
      <button
        type="button"
        onClick={(e) => {
          useGame.getState().enterBoat();
          e.currentTarget.blur();
        }}
        onContextMenu={(e) => e.preventDefault()}
        aria-label="Сесть в моторную лодку у пирса"
        className="hud-vehicle-btn select-none touch-none flex items-center gap-1.5 px-4 h-11 sm:h-12 rounded-xl border border-sky-300/70 bg-sky-500/85 text-slate-950 text-xs font-black tracking-wider shadow-lg shadow-sky-900/50 active:scale-95 transition-transform cursor-pointer"
      >
        <span aria-hidden>⛵</span>
        <span>В ЛОДКУ</span>
        <span className="hud-key-hint hud-key-hint--dark">F</span>
      </button>
    );
  }

  if (!canEnterCar) return null;

  return (
    <button
      type="button"
      onClick={(e) => {
        useGame.getState().enterCar();
        e.currentTarget.blur();
      }}
      onContextMenu={(e) => e.preventDefault()}
      aria-label="Сесть в нашу машину"
      className="hud-vehicle-btn select-none touch-none flex items-center gap-1.5 px-4 h-11 sm:h-12 rounded-xl border border-teal-300/70 bg-teal-500/85 text-slate-950 text-xs font-black tracking-wider shadow-lg shadow-teal-900/50 active:scale-95 transition-transform cursor-pointer"
    >
      <span aria-hidden>🚗</span>
      <span>СЕСТЬ</span>
      <span className="hud-key-hint hud-key-hint--dark">F</span>
    </button>
  );
}

/**
 * Walking mode only: contextual pick-up / set-down button for the beach props.
 * Teal when grabbing something in reach, amber when setting down what we carry.
 */
function CarryActionButton() {
  const playerMode = useGame((s) => s.playerMode);
  const mapX = useGame((s) => s.mapX);
  const mapZ = useGame((s) => s.mapZ);
  const carriedId = useCarry((s) => s.carriedId);
  const positions = useCarry((s) => s.positions);

  if (playerMode !== "walking") return null;
  const carried = carriedId ? CARRYABLE_ITEMS.find((item) => item.id === carriedId) ?? null : null;
  const nearestId = carried ? null : findNearestCarryItem(positions, null, mapX, mapZ, 2.1);
  const spec = carried ?? (nearestId ? CARRYABLE_ITEMS.find((item) => item.id === nearestId) ?? null : null);
  if (!spec) return null;

  return (
    <button
      type="button"
      onClick={(e) => {
        toggleCarry(useGame.getState());
        e.currentTarget.blur();
      }}
      onContextMenu={(e) => e.preventDefault()}
      aria-label={carried ? `Отпустить: ${spec.label}` : `Взять: ${spec.label}`}
      className={`hud-vehicle-btn select-none touch-none flex items-center gap-1.5 px-3 h-10 sm:h-11 rounded-xl border text-xs font-extrabold tracking-wider shadow-lg active:scale-95 transition-transform cursor-pointer ${
        carried
          ? "border-amber-300/60 bg-amber-600/85 text-slate-950 shadow-amber-900/40"
          : "border-teal-300/70 bg-teal-500/85 text-slate-950 shadow-teal-900/50"
      }`}
    >
      <span aria-hidden>✋</span>
      <span>{carried ? "ОТПУСТИТЬ" : "ВЗЯТЬ"}</span>
      <span className="text-[9px] font-bold opacity-75 normal-case">{spec.label}</span>
      <span className="hud-key-hint hud-key-hint--dark">E</span>
    </button>
  );
}

function FpsCounter() {
  const fps = useGame((s) => s.fps);
  const show = useSettings((s) => s.preferences.showFps);
  if (!show) return null;
  return <div className="hud-fps" aria-label={`Частота кадров: ${fps === null ? "измерение" : fps}`}>
    <span className={fps !== null && fps < 30 ? "text-amber-300" : "text-emerald-300"}>{fps ?? "—"}</span> FPS
  </div>;
}

const WORLD_SCOPE_CHOICES: ReadonlyArray<{
  id: WorldScope;
  title: string;
  badge: string;
  description: string;
}> = [
  {
    id: "district",
    title: "Один квартал",
    badge: "Высокий FPS",
    description: "Компактный квартал: бульвар, Часовая площадь, автосервис, трафик и пешеходы.",
  },
  {
    id: "full",
    title: "Весь город",
    badge: "5 районов",
    description: "Полный бульвар 760 м: Солнечная башня, Сад скульптур и культурный центр «Аркадия».",
  },
];

/**
 * The name over the door, once you are actually inside: the shopfronts are
 * enterable, and a street of unlabelled rooms reads like a warehouse.
 */
function ShopPlaque() {
  const visit = useGame((state) => state.shopVisit);
  const [shown, setShown] = useState(true);
  // A sign over the door, not a permanent overlay: it announces the shop and
  // then gets out of the way. The store hands over a new object per shop, so a
  // change of shop restarts the timer.
  useEffect(() => {
    if (!visit) return;
    setShown(true);
    const timer = window.setTimeout(() => setShown(false), 6000);
    return () => window.clearTimeout(timer);
  }, [visit]);
  if (!visit || !shown) return null;
  return (
    <div className="shop-plaque" key={`${visit.name}|${visit.kind}`} aria-live="polite">
      <span className="shop-plaque__eyebrow">ВЫ В МАГАЗИНЕ</span>
      <span className="shop-plaque__name">{visit.name}</span>
      <span className="shop-plaque__subtitle">{visit.subtitle}</span>
      {visit.greeting && <span className="shop-plaque__greeting">«{visit.greeting}»</span>}
    </div>
  );
}

export function HUD() {
  useKeyboard();
  const soundOn = useSoundEnabled();
  const phase = useGame((s) => s.phase);
  const worldScope = useGame((s) => s.worldScope);
  const setWorldScope = useGame((s) => s.setWorldScope);
  const playerMode = useGame((s) => s.playerMode);
  const damage = useGame((s) => s.damage);
  const start = useGame((s) => s.start);
  const paused = useGame((s) => s.paused);
  const mapOpen = useGame((s) => s.mapOpen);
  const settingsOpen = useGame((s) => s.settingsOpen);
  const showTouch = useSettings((s) => s.preferences.showTouchControls);

  return (
    <div className="game-hud">
      {phase === "playing" && !paused && playerMode === "walking" && <CameraLookLayer />}

      {phase === "playing" && <>
        <div className="game-hud__top">
          <MiniMap />
          <div className="game-hud-actions">
            <button onClick={(e) => { useGame.getState().setMapOpen(true); e.currentTarget.blur(); }} aria-label="Открыть карту">КАРТА <span>M</span></button>
            <button
              onClick={(e) => {
                soundEngine.toggle();
                e.currentTarget.blur();
              }}
              aria-label={soundOn ? "Выключить звук" : "Включить звук"}
              title={soundOn ? "Звук вкл." : "Звук выкл."}
            >
              {soundOn ? "🔊" : "🔇"}
            </button>
            <button onClick={(e) => { useGame.getState().setPaused(true); e.currentTarget.blur(); }} aria-label="Пауза">Ⅱ</button>
          </div>
          <StatusCard damage={damage} />
          <FpsCounter />
        </div>
        <NavigationBanner />
        <ShopPlaque />
      </>}

      {/* touch controls: driving */}
      {phase === "playing" && !paused && playerMode === "driving" && showTouch && (
        <div className="game-hud__touch pointer-events-none">
          <div className="game-hud__touch-left pointer-events-auto">
            <TouchButton k="left" className="w-20 h-20 sm:w-24 sm:h-24 text-4xl">
              ◀
            </TouchButton>
            <TouchButton k="right" className="w-20 h-20 sm:w-24 sm:h-24 text-4xl">
              ▶
            </TouchButton>
          </div>
          <div className="game-hud__touch-right pointer-events-auto">
            <VehicleActionButton />
            <div className="flex items-end gap-2.5">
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

      {/* touch controls: boating */}
      {phase === "playing" && !paused && playerMode === "boating" && showTouch && (
        <div className="game-hud__touch pointer-events-none">
          <div className="game-hud__touch-left pointer-events-auto">
            <TouchButton k="left" className="w-20 h-20 sm:w-24 sm:h-24 text-4xl">
              ◀
            </TouchButton>
            <TouchButton k="right" className="w-20 h-20 sm:w-24 sm:h-24 text-4xl">
              ▶
            </TouchButton>
          </div>
          <div className="game-hud__touch-right pointer-events-auto">
            <VehicleActionButton />
            <div className="flex items-end gap-2.5">
              <TouchButton k="stop" className="w-20 h-16 sm:w-24 sm:h-20 text-xs font-bold tracking-widest !bg-sky-600/35 border-sky-300/40">
                РЕВЕРС
              </TouchButton>
              <TouchButton k="gas" className="w-24 h-24 sm:w-28 sm:h-28 text-xs font-bold tracking-widest !bg-sky-500/40 border-sky-300/40">
                ХОД
              </TouchButton>
            </div>
          </div>
        </div>
      )}

      {/* touch controls: walking */}
      {phase === "playing" && !paused && playerMode === "walking" && showTouch && (
        <div className="game-hud__touch pointer-events-none">
          <div className="game-hud__touch-left pointer-events-auto">
            <VirtualJoystick />
          </div>
          <div className="game-hud__touch-right pointer-events-auto">
            <VehicleActionButton />
            <CarryActionButton />
            <WalkTouchButton action="sprint" className="w-20 h-20 sm:w-24 sm:h-24 text-xs font-bold tracking-widest !bg-teal-600/35 border-teal-300/40">
              БЕГ
            </WalkTouchButton>
          </div>
        </div>
      )}

      {/* Desktop vehicle action pill when on-screen touch controls are turned off */}
      {phase === "playing" && !paused && !showTouch && (
        <div className="game-hud__touch pointer-events-none">
          <div className="game-hud__touch-right pointer-events-auto">
            <VehicleActionButton />
            <CarryActionButton />
          </div>
        </div>
      )}

      {/* menu */}
      {phase === "menu" && (
        <div className="absolute inset-0 pointer-events-auto flex items-center justify-center bg-gradient-to-t from-black/75 via-black/35 to-black/45 p-4 overflow-y-auto">
          <div className="text-center px-4 sm:px-6 max-w-2xl w-full">
            <div className="text-[11px] uppercase tracking-[0.5em] text-amber-200/90 mb-2">Открытый город</div>
            <h1 className="text-4xl sm:text-6xl font-black text-white leading-none drop-shadow-2xl">
              SUNSET <span className="text-amber-300">BOULEVARD</span>
            </h1>
            <p className="mt-3 text-white/75 text-sm sm:text-base max-w-xl mx-auto">
              Свободно исследуй город на машине и пешком. Выбери масштаб карты — один насыщенный квартал с максимальным FPS или весь мегаполис.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-5 text-left" role="radiogroup" aria-label="Размер карты">
              {WORLD_SCOPE_CHOICES.map((choice) => {
                const selected = worldScope === choice.id;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setWorldScope(choice.id)}
                    className={`rounded-2xl border p-3.5 sm:p-4 transition-all cursor-pointer backdrop-blur-md ${
                      selected
                        ? "border-amber-300/85 bg-amber-400/18 shadow-lg shadow-amber-500/20"
                        : "border-white/15 bg-black/40 hover:border-white/35 hover:bg-black/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-base sm:text-lg font-extrabold text-white">{choice.title}</span>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                          selected
                            ? "bg-amber-400 text-black"
                            : "bg-white/12 text-white/75"
                        }`}
                      >
                        {choice.badge}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-white/70 leading-relaxed">{choice.description}</p>
                  </button>
                );
              })}
            </div>

            <button
              onClick={() => {
                start(worldScope);
                const el = document.documentElement as any;
                try {
                  const result = (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el);
                  if (result && typeof result.catch === "function") result.catch(() => {});
                } catch {}
                try {
                  (screen.orientation as any)?.lock?.("landscape").catch(() => {});
                } catch {}
              }}
              className="mt-5 px-10 py-3.5 rounded-2xl bg-amber-400 text-black font-black text-lg tracking-wide shadow-2xl shadow-amber-500/30 active:scale-95 transition-transform cursor-pointer"
            >
              В ПУТЬ
            </button>
            <div className="mt-4 text-[11px] text-white/50">Телефон: держите горизонтально · руль/джойстик, ВЫЙТИ/СЕСТЬ · ПК: WASD / стрелки, Shift — бег, F — авто и лодка, H — гудок, M — карта</div>
            <button className="menu-settings" onClick={() => useGame.getState().setSettingsOpen(true)}>Настройки</button>
          </div>
        </div>
      )}

      {phase === "playing" && paused && !mapOpen && !settingsOpen && <PausePanel />}
      {mapOpen && <MapPanel />}
      {settingsOpen && <SettingsPanel />}

      {/* rotate prompt */}
      <div className="rotate-prompt absolute inset-0 z-50 bg-black flex-col items-center justify-center text-white text-center p-8 hidden">
        <div className="text-6xl mb-4 animate-bounce">📱↻</div>
        <div className="text-xl font-bold">Поверните телефон горизонтально</div>
        <div className="text-white/60 mt-2 text-sm">Игра рассчитана на ландшафтную ориентацию</div>
      </div>
    </div>
  );
}
