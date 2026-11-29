import { useEffect, useCallback, useRef } from "react";
import { useGame } from "./store";
import { inputManager } from "./controls";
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

function useKeyboard() {
  useEffect(() => {
    const map: Record<string, Key> = {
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
    const clearKeyboard = () => inputManager.clearPrefix("key:");
    const onBlur = () => {
      inputManager.clearAll();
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
      if (state.phase !== "playing" || state.paused) return;
      const action = map[e.code];
      if (action) {
        inputManager.press(action, `key:${e.code}`);
        e.preventDefault();
      }
    };
    const up = (e: KeyboardEvent) => {
      const action = map[e.code];
      if (action) inputManager.release(action, `key:${e.code}`);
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

function Speedo() {
  const speed = useGame((s) => s.speedKmh);
  const unit = useSettings((s) => s.preferences.unit);
  const pct = Math.min(speed / 190, 1);
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative w-24 h-24 sm:w-28 sm:h-28">
      <svg viewBox="0 0 90 90" className="w-full h-full -rotate-[135deg]">
        <circle cx="45" cy="45" r={r} fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="6" strokeDasharray={`${c * 0.75} ${c}`} strokeLinecap="round" />
        <circle cx="45" cy="45" r={r} fill="none" stroke={pct > 0.8 ? "#ff5a3c" : "#ffd166"} strokeWidth="6" strokeDasharray={`${c * 0.75 * pct} ${c}`} strokeLinecap="round" style={{ transition: "stroke-dasharray 0.12s linear" }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl sm:text-3xl font-black tabular-nums text-white drop-shadow">{displaySpeed(speed, unit)}</span>
        <span className="text-[10px] uppercase tracking-widest text-white/60 -mt-1">{unit === "mph" ? "миль/ч" : "км/ч"}</span>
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
  const route = useNavigation((s) => s.route);
  return <div className="absolute top-3 left-3 sm:left-4 rounded-xl overflow-hidden border border-white/20 bg-[#1c2829]/90 shadow-lg">
    <div className="px-2 pt-1 text-[9px] uppercase tracking-[.2em] text-amber-200/90">Город · свободная езда</div>
    <svg className="w-28 h-24 sm:w-40 sm:h-32" viewBox={`${x - 85} ${z - 70} 170 140`} aria-label="Карта ближайших улиц">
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
      <g transform={`translate(${x} ${z}) rotate(${-heading * 180 / Math.PI})`}><path d="M 0 -7 L 5 5 L 0 3 L -5 5 Z" fill="#fff" stroke="#1c2829" strokeWidth="1" /></g>
    </svg>
  </div>;
}

function FpsCounter() {
  const fps = useGame((s) => s.fps);
  const show = useSettings((s) => s.preferences.showFps);
  if (!show) return null;
  return <div className="absolute z-40 top-2 right-3 rounded-md border border-white/15 bg-black/60 px-2 py-1 text-[11px] font-semibold tabular-nums tracking-wide text-white/90" aria-label={`Частота кадров: ${fps === null ? "измерение" : fps}`}>
    <span className={fps !== null && fps < 30 ? "text-amber-300" : "text-emerald-300"}>{fps ?? "—"}</span> FPS
  </div>;
}

export function HUD() {
  useKeyboard();
  const phase = useGame((s) => s.phase);
  const damage = useGame((s) => s.damage);
  const start = useGame((s) => s.start);
  const paused = useGame((s) => s.paused);
  const mapOpen = useGame((s) => s.mapOpen);
  const settingsOpen = useGame((s) => s.settingsOpen);
  const showTouch = useSettings((s) => s.preferences.showTouchControls);

  return (
    <div className="absolute inset-0 pointer-events-none font-sans">
      {phase === "playing" && <>
        <MiniMap />
        <NavigationBanner />
        <div className="game-hud-actions">
          <button onClick={() => useGame.getState().setMapOpen(true)} aria-label="Открыть карту">КАРТА <span>M</span></button>
          <button onClick={() => useGame.getState().setPaused(true)} aria-label="Пауза">Ⅱ</button>
        </div>
        <div className="absolute top-10 right-4 flex items-start gap-3">
          <div className="flex flex-col items-end mt-2">
            <div className="text-[10px] uppercase tracking-widest text-white/70 mb-1">Повреждения</div>
            <div className="w-20 sm:w-28 h-2 rounded-full bg-white/15 overflow-hidden">
              <div className="h-full rounded-full transition-all" style={{ width: `${damage}%`, background: damage > 70 ? "#ff604c" : "#e8bd70" }} />
            </div>
          </div>
          <Speedo />
        </div>
      </>}

      {/* touch controls */}
      {phase === "playing" && !paused && showTouch && (
        <div className="absolute inset-x-0 bottom-0 pointer-events-auto">
          <div className="absolute left-4 bottom-4 flex gap-3">
            <TouchButton k="left" className="w-20 h-20 sm:w-24 sm:h-24 text-4xl">
              ◀
            </TouchButton>
            <TouchButton k="right" className="w-20 h-20 sm:w-24 sm:h-24 text-4xl">
              ▶
            </TouchButton>
          </div>
          <div className="absolute right-4 bottom-4 flex gap-3 items-end">
            <TouchButton k="stop" className="w-20 h-16 sm:w-24 sm:h-20 text-xs font-bold tracking-widest">
              ТОРМОЗ
            </TouchButton>
            <TouchButton k="gas" className="w-24 h-24 sm:w-28 sm:h-28 text-xs font-bold tracking-widest !bg-amber-500/40 border-amber-300/40">
              ГАЗ
            </TouchButton>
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
              Свободно исследуй город без таймера и контрольных точек. Сворачивай на перекрёстках, открой боковые кварталы и найди Солнечную башню и культурный центр «Аркадия».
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
            <div className="mt-5 text-[11px] text-white/50">Телефон: держите горизонтально · ◀ ▶ руль, ГАЗ / ТОРМОЗ · ПК: WASD / стрелки · M — карта</div>
            <button className="menu-settings" onClick={() => useGame.getState().setSettingsOpen(true)}>Настройки</button>
          </div>
        </div>
      )}

      {phase === "playing" && paused && !mapOpen && !settingsOpen && <PausePanel />}
      {mapOpen && <MapPanel />}
      {settingsOpen && <SettingsPanel />}
      <FpsCounter />

      {/* rotate prompt */}
      <div className="rotate-prompt absolute inset-0 z-50 bg-black flex-col items-center justify-center text-white text-center p-8 hidden">
        <div className="text-6xl mb-4 animate-bounce">📱↻</div>
        <div className="text-xl font-bold">Поверните телефон горизонтально</div>
        <div className="text-white/60 mt-2 text-sm">Игра рассчитана на ландшафтную ориентацию</div>
      </div>
    </div>
  );
}
