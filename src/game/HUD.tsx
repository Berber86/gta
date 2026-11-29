import { useEffect, useRef, useCallback } from "react";
import { input, useGame, CHECKPOINTS } from "./store";

type Key = "left" | "right" | "gas" | "stop";

function TouchButton({ k, className, children, label }: { k: Key; className: string; children: React.ReactNode; label: string }) {
  const active = useRef(false);
  const set = useCallback(
    (v: boolean) => {
      active.current = v;
      input[k] = v;
    },
    [k]
  );
  return (
    <button
      type="button"
      aria-label={label}
      className={`touch-control select-none touch-none rounded-2xl border border-white/25 bg-black/40 backdrop-blur-md text-white/95 active:bg-white/30 active:scale-95 transition-transform shadow-lg shadow-black/40 flex items-center justify-center ${className}`}
      onPointerDown={(e) => {
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Some Android WebViews do not implement pointer capture consistently.
        }
        set(true);
      }}
      onPointerUp={(e) => {
        e.preventDefault();
        set(false);
      }}
      onPointerCancel={() => set(false)}
      onLostPointerCapture={() => set(false)}
      onPointerLeave={() => active.current && set(false)}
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
    const down = (e: KeyboardEvent) => {
      const k = map[e.code];
      if (k) {
        input[k] = true;
        e.preventDefault();
      }
    };
    const up = (e: KeyboardEvent) => {
      const k = map[e.code];
      if (k) input[k] = false;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);
}

function enterImmersiveLandscape() {
  const root = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
  const requestFullscreen = root.requestFullscreen ?? root.webkitRequestFullscreen;
  const lockLandscape = () => {
    try {
      const orientation = (screen as Screen & { orientation?: ScreenOrientation & { lock?: (value: string) => Promise<void> } }).orientation;
      const result = orientation?.lock?.("landscape");
      if (result) void result.catch(() => {});
    } catch {
      // Orientation locking is optional on iOS and some Android WebViews.
    }
  };
  try {
    const result = requestFullscreen?.call(root);
    if (result && typeof result.then === "function") {
      void result.then(lockLandscape, lockLandscape);
    } else {
      lockLandscape();
    }
  } catch {
    // Embedded Android browsers may deny fullscreen; attempt orientation lock anyway.
    lockLandscape();
  }
}

function Speedo() {
  const speed = useGame((s) => s.speedKmh);
  const pct = Math.min(speed / 190, 1);
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <div className="hud-speedo relative w-24 h-24 sm:w-28 sm:h-28">
      <svg viewBox="0 0 90 90" className="w-full h-full -rotate-[135deg]">
        <circle cx="45" cy="45" r={r} fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="6" strokeDasharray={`${c * 0.75} ${c}`} strokeLinecap="round" />
        <circle cx="45" cy="45" r={r} fill="none" stroke={pct > 0.8 ? "#ff5a3c" : "#ffd166"} strokeWidth="6" strokeDasharray={`${c * 0.75 * pct} ${c}`} strokeLinecap="round" style={{ transition: "stroke-dasharray 0.12s linear" }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl sm:text-3xl font-black tabular-nums text-white drop-shadow">{speed}</span>
        <span className="text-[10px] uppercase tracking-widest text-white/60 -mt-1">км/ч</span>
      </div>
    </div>
  );
}

export function HUD() {
  useKeyboard();
  const phase = useGame((s) => s.phase);
  const timeLeft = useGame((s) => s.timeLeft);
  const checkpoint = useGame((s) => s.checkpoint);
  const damage = useGame((s) => s.damage);
  const message = useGame((s) => s.message);
  const elapsed = useGame((s) => s.elapsed);
  const start = useGame((s) => s.start);

  const total = CHECKPOINTS.length;
  const urgent = timeLeft < 8 && phase === "playing";

  return (
    <div className="absolute inset-0 pointer-events-none font-sans">
      {/* top bar */}
      {phase !== "menu" && (
        <>
          <div className="hud-mission absolute top-3 left-4 flex flex-col gap-1">
            <div className="text-[10px] uppercase tracking-[0.3em] text-amber-200/80">Эпизод 1 · Закат на бульваре</div>
            <div className={`text-3xl font-black tabular-nums drop-shadow-lg ${urgent ? "text-red-400 animate-pulse" : "text-white"}`}>{timeLeft.toFixed(1)}</div>
            <div className="flex items-center gap-1.5 mt-1">
              {CHECKPOINTS.map((_, i) => (
                <div key={i} className={`h-1.5 rounded-full transition-all ${i < checkpoint ? "w-6 bg-amber-300" : i === checkpoint ? "w-6 bg-white/80" : "w-3 bg-white/25"}`} />
              ))}
              <span className="text-[11px] text-white/70 ml-1">
                {Math.min(checkpoint, total)}/{total}
              </span>
            </div>
          </div>
          <div className="hud-instruments absolute top-3 right-4 flex items-start gap-3">
            <div className="flex flex-col items-end mt-2">
              <div className="text-[10px] uppercase tracking-widest text-white/60 mb-1">Повреждения</div>
              <div className="w-28 h-2 rounded-full bg-white/15 overflow-hidden">
                <div className="h-full rounded-full transition-all" style={{ width: `${damage}%`, background: damage > 70 ? "#ff4040" : damage > 40 ? "#ffa030" : "#7bdc6a" }} />
              </div>
            </div>
            <Speedo />
          </div>
          {/* minimap-ish progress */}
          <div className="absolute top-1/2 -translate-y-1/2 right-3 h-40 w-1 rounded-full bg-white/15 hidden sm:block">
            {CHECKPOINTS.map((z, i) => (
              <div key={i} className={`absolute -left-[3px] w-[10px] h-[10px] rounded-full ${i < checkpoint ? "bg-amber-300" : "bg-white/40"}`} style={{ top: `${(1 - -z / 600) * 100}%` }} />
            ))}
          </div>
        </>
      )}

      {/* center message */}
      {message && phase === "playing" && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 px-5 py-2 rounded-xl bg-black/45 backdrop-blur-md text-white text-sm sm:text-base font-semibold border border-white/15 shadow-xl whitespace-nowrap">
          {message}
        </div>
      )}

      {/* touch controls */}
      {phase === "playing" && (
        <div className="absolute inset-x-0 bottom-0 pointer-events-auto">
          <div className="drive-left-controls absolute left-4 bottom-4 flex gap-3">
            <TouchButton k="left" label="Руль влево" className="drive-steer w-20 h-20 sm:w-24 sm:h-24 text-4xl">
              ◀
            </TouchButton>
            <TouchButton k="right" label="Руль вправо" className="drive-steer w-20 h-20 sm:w-24 sm:h-24 text-4xl">
              ▶
            </TouchButton>
          </div>
          <div className="drive-right-controls absolute right-4 bottom-4 flex gap-3 items-end">
            <TouchButton k="stop" label="Тормоз и задний ход" className="drive-brake w-20 h-16 sm:w-24 sm:h-20 text-xs font-bold tracking-widest">
              ТОРМОЗ
            </TouchButton>
            <TouchButton k="gas" label="Газ" className="drive-gas w-24 h-24 sm:w-28 sm:h-28 text-xs font-bold tracking-widest !bg-amber-500/40 border-amber-300/50">
              ГАЗ
            </TouchButton>
          </div>
        </div>
      )}

      {/* menu */}
      {phase === "menu" && (
        <div className="absolute inset-0 pointer-events-auto flex items-center justify-center bg-gradient-to-t from-black/70 via-black/30 to-black/40">
          <div className="text-center px-6 max-w-xl">
            <div className="text-[11px] uppercase tracking-[0.5em] text-amber-200/90 mb-3">Мини-эпизод</div>
            <h1 className="text-4xl sm:text-6xl font-black text-white leading-none drop-shadow-2xl">
              SUNSET <span className="text-amber-300">BOULEVARD</span>
            </h1>
            <p className="mt-4 text-white/75 text-sm sm:text-base">
              Эпизод 1 — «Доставка». Перегони белый седан через бульвар к гаражу в порту, пока не вышло время. Каждая контрольная точка добавляет секунды. Берегись трафика.
            </p>
            <button
              onClick={() => {
                start();
                enterImmersiveLandscape();
              }}
              className="mt-7 px-10 py-4 rounded-2xl bg-amber-400 text-black font-black text-lg tracking-wide shadow-2xl shadow-amber-500/30 active:scale-95 transition-transform"
            >
              ИГРАТЬ
            </button>
            <div className="mt-5 text-[11px] text-white/50">Телефон: держите горизонтально · ◀ ▶ руль, ГАЗ / ТОРМОЗ · ПК: WASD / стрелки</div>
          </div>
        </div>
      )}

      {/* end screens */}
      {(phase === "won" || phase === "lost") && (
        <div className="absolute inset-0 pointer-events-auto flex items-center justify-center bg-black/55 backdrop-blur-sm">
          <div className="text-center px-6">
            <div className="text-[11px] uppercase tracking-[0.5em] text-white/60 mb-2">{phase === "won" ? "Эпизод завершён" : "Провал"}</div>
            <h2 className={`text-4xl sm:text-6xl font-black drop-shadow-2xl ${phase === "won" ? "text-emerald-300" : "text-red-400"}`}>{message}</h2>
            {phase === "won" && (
              <p className="mt-3 text-white/80">
                Время: <span className="font-bold tabular-nums">{elapsed.toFixed(1)}с</span> · Повреждения: <span className="font-bold">{Math.round(damage)}%</span>
                <br />
                <span className="text-amber-300 font-bold">{damage < 15 ? "★★★ Идеальная доставка" : damage < 50 ? "★★☆ Хорошая работа" : "★☆☆ Хозяин будет недоволен"}</span>
              </p>
            )}
            <button onClick={start} className="mt-7 px-10 py-4 rounded-2xl bg-white text-black font-black text-lg tracking-wide shadow-2xl active:scale-95 transition-transform">
              ЕЩЁ РАЗ
            </button>
          </div>
        </div>
      )}

      {/* rotate prompt */}
      <div className="rotate-prompt absolute inset-0 z-50 bg-black flex-col items-center justify-center text-white text-center p-8 hidden">
        <div className="text-6xl mb-4 animate-bounce">📱↻</div>
        <div className="text-xl font-bold">Поверните телефон горизонтально</div>
        <div className="text-white/60 mt-2 text-sm">Игра рассчитана на ландшафтную ориентацию</div>
      </div>
    </div>
  );
}
