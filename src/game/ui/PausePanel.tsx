import { useCallback } from "react";
import { useGame } from "../store";
import { useTrip } from "../telemetry/store";
import { formatTripTime } from "../telemetry/trip";
import { formatDistance } from "../navigation/routing";
import { useSettings } from "../settings/store";
import { displaySpeed } from "../settings/preferences";
import { useNavigation } from "../navigation/store";
import { Modal } from "./Modal";

export function PausePanel() {
  const resume = useCallback(() => useGame.getState().setPaused(false), []);
  const worldScope = useGame((state) => state.worldScope);
  const trip = useTrip((state) => state.trip);
  const unit = useSettings((state) => state.preferences.unit);
  return (
    <Modal
      title="Пауза"
      subtitle={worldScope === "district" ? "Один квартал · свободная поездка" : "Весь город · свободная поездка"}
      onClose={resume}
      className="pause-modal"
    >
      <div className="pause-content">
        <p>Город подождёт. Здесь можно посмотреть результаты поездки, изменить настройки или сменить размер карты.</p>
        <div className="trip-grid">
          <div><span>Расстояние</span><strong>{formatDistance(trip.distanceMetres)}</strong></div>
          <div><span>В пути</span><strong>{formatTripTime(trip.seconds)}</strong></div>
          <div><span>Максимум</span><strong>{displaySpeed(trip.topSpeedKmh, unit)} {unit === "mph" ? "миль/ч" : "км/ч"}</strong></div>
          <div><span>Столкновения</span><strong>{trip.impacts}</strong></div>
        </div>
        <div className="pause-actions">
          <button className="game-primary" onClick={resume}>Продолжить</button>
          <button className="game-secondary" onClick={() => useGame.getState().setMapOpen(true)}>Открыть карту</button>
          <button className="game-secondary" onClick={() => useGame.getState().setSettingsOpen(true)}>Настройки</button>
          <button
            className="game-secondary"
            onClick={() => {
              useNavigation.getState().clearRoute();
              useGame.getState().returnToMenu();
            }}
          >
            Выбрать карту
          </button>
        </div>
      </div>
    </Modal>
  );
}
