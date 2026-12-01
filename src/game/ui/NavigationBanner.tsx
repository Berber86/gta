import { useEffect, useState } from "react";
import { useGame } from "../store";
import { findDestination } from "../navigation/destinations";
import { distance, formatDistance, nextManeuver } from "../navigation/routing";
import { useNavigation } from "../navigation/store";
import { soundEngine } from "../audio/soundEngine";

const TURN_SYMBOLS = {
  left: "↰",
  right: "↱",
  straight: "↑",
  arrive: "◆",
} as const;

const TURN_LABELS = {
  left: "Поверните налево",
  right: "Поверните направо",
  straight: "Двигайтесь прямо",
  arrive: "До места назначения",
} as const;

export function NavigationBanner() {
  const route = useNavigation((state) => state.route);
  const destinationId = useNavigation((state) => state.destinationId);
  const arrival = useNavigation((state) => state.arrival);
  const dismissArrival = useNavigation((state) => state.dismissArrival);
  const worldScope = useGame((state) => state.worldScope);
  const destination = findDestination(destinationId, worldScope);
  const playerMode = useGame((state) => state.playerMode);
  const x = useGame((state) => state.mapX);
  const z = useGame((state) => state.mapZ);
  const speed = useGame((state) => state.speedKmh);
  const damage = useGame((state) => state.damage);
  const repair = useGame((state) => state.repair);
  const [repairedNotice, setRepairedNotice] = useState(false);
  const service = findDestination("service", worldScope);
  const inDistrictBay = worldScope === "district" && Math.abs(x - 40) < 9.5 && z <= -126 && z >= -148;
  const nearService = service ? distance({ x, z }, service) < 14 || inDistrictBay : false;
  const canRepair = playerMode === "driving" && nearService && speed < 4 && damage > 0;
  const maneuver = route ? nextManeuver(route, worldScope) : null;

  useEffect(() => {
    if (!arrival) return;
    const timer = window.setTimeout(dismissArrival, 5000);
    return () => window.clearTimeout(timer);
  }, [arrival, dismissArrival]);

  useEffect(() => {
    if (!repairedNotice) return;
    const timer = window.setTimeout(() => setRepairedNotice(false), 3500);
    return () => window.clearTimeout(timer);
  }, [repairedNotice]);

  if (!destination && !arrival && !canRepair && !repairedNotice) return null;
  return (
    <div className="navigation-banner" aria-live="polite">
      {destination && maneuver && (
        <div className="navigation-banner__route">
          <div className="navigation-banner__symbol">{TURN_SYMBOLS[maneuver.kind]}</div>
          <div className="navigation-banner__text">
            <strong>{TURN_LABELS[maneuver.kind]} · {formatDistance(maneuver.distance)}</strong>
            <span>{destination.name} · ещё {formatDistance(route!.distance)}</span>
          </div>
        </div>
      )}
      {arrival && <div className="navigation-banner__arrival">Вы прибыли: {arrival}</div>}
      {repairedNotice && <div className="navigation-banner__arrival">Машина полностью отремонтирована!</div>}
      {canRepair && (
        <button
          className="navigation-banner__repair"
          onClick={() => {
            soundEngine.unlock();
            soundEngine.playRepair();
            repair();
            setRepairedNotice(true);
          }}
        >
          Починить машину бесплатно
        </button>
      )}
    </div>
  );
}
