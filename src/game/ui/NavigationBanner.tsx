import { useEffect } from "react";
import { car, useGame } from "../store";
import { findDestination } from "../navigation/destinations";
import { distance, formatDistance, nextManeuver } from "../navigation/routing";
import { useNavigation } from "../navigation/store";
import { useSettings } from "../settings/store";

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
  const destination = findDestination(destinationId);
  const x = useGame((state) => state.mapX);
  const z = useGame((state) => state.mapZ);
  const mode = useGame((state) => state.mode);
  const canEnterCar = useGame((state) => state.canEnterCar);
  const enterCar = useGame((state) => state.enterCar);
  const vehicleNotice = useGame((state) => state.vehicleNotice);
  const clearVehicleNotice = useGame((state) => state.clearVehicleNotice);
  const damage = useGame((state) => state.damage);
  const repair = useGame((state) => state.repair);
  const showTouch = useSettings((state) => state.preferences.showTouchControls);
  const service = findDestination("service");
  const carNearService = service && distance({ x: car.x, z: car.z }, service) < 14 && Math.abs(car.speed) * 3.6 < 4;
  const playerNearService = service && distance({ x, z }, service) < 18;
  const canRepair = Boolean(carNearService && playerNearService && damage > 0);
  const showDesktopEnter = !showTouch && mode === "walking" && canEnterCar;
  const maneuver = route ? nextManeuver(route) : null;

  useEffect(() => {
    if (!arrival) return;
    const timer = window.setTimeout(dismissArrival, 5000);
    return () => window.clearTimeout(timer);
  }, [arrival, dismissArrival]);

  useEffect(() => {
    if (!vehicleNotice) return;
    const timer = window.setTimeout(clearVehicleNotice, 2400);
    return () => window.clearTimeout(timer);
  }, [vehicleNotice, clearVehicleNotice]);

  if (!destination && !arrival && !canRepair && !vehicleNotice && !showDesktopEnter) return null;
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
      {vehicleNotice && <div className="navigation-banner__arrival">{vehicleNotice}</div>}
      {showDesktopEnter && (
        <button className="navigation-banner__repair" onClick={enterCar}>
          Сесть в нашу машину [F]
        </button>
      )}
      {canRepair && (
        <button className="navigation-banner__repair" onClick={repair}>
          Починить машину бесплатно
        </button>
      )}
    </div>
  );
}
