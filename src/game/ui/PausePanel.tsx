import { useCallback } from "react";
import { useGame } from "../store";
import { useTrip } from "../telemetry/store";
import { formatTripTime } from "../telemetry/trip";
import { formatDistance } from "../navigation/routing";
import { useSettings } from "../settings/store";
import { displaySpeed } from "../settings/preferences";
import { Modal } from "./Modal";

export function PausePanel() {
  const resume = useCallback(() => useGame.getState().setPaused(false), []);
  const trip = useTrip((state) => state.trip);
  const unit = useSettings((state) => state.preferences.unit);
  return (
    <Modal title="Пауза" subtitle="Свободная поездка" onClose={resume} className="pause-modal">
      <div className="pause-content">
        <p>Город подождёт. Здесь можно посмотреть результаты поездки или изменить настройки.</p>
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
        </div>
      </div>
    </Modal>
  );
}
