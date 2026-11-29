import { useCallback, useState } from "react";
import { car, focusPosition, useGame } from "../store";
import { DESTINATIONS, findDestination } from "../navigation/destinations";
import { useNavigation } from "../navigation/store";
import { formatDistance, findRoute } from "../navigation/routing";
import { RouteMap } from "../navigation/RouteMap";
import { Modal } from "./Modal";

const CATEGORY_LABELS = {
  landmark: "Ориентир",
  viewpoint: "Место",
  service: "Сервис",
} as const;

export function MapPanel() {
  const close = useCallback(() => useGame.getState().setMapOpen(false), []);
  const [selectedId, setSelectedId] = useState(() => useNavigation.getState().destinationId ?? DESTINATIONS[0].id);
  const destination = findDestination(selectedId) ?? DESTINATIONS[0];
  const route = useNavigation((state) => state.route);
  const activeId = useNavigation((state) => state.destinationId);
  const discovered = useNavigation((state) => state.discovered);
  const selectDestination = useNavigation((state) => state.selectDestination);
  const clearRoute = useNavigation((state) => state.clearRoute);
  const playerMode = useGame((state) => state.playerMode);
  const focus = focusPosition();
  const position = { x: focus.x, z: focus.z };
  const parkedCar = playerMode === "walking" ? { x: car.x, z: car.z, heading: car.heading } : null;
  const preview = findRoute(position, destination);

  const navigate = () => {
    selectDestination(destination.id, { x: focus.x, z: focus.z });
    close();
  };
  return (
    <Modal title="Карта города" subtitle={playerMode === "walking" ? "Исследование · пешком" : "Исследование · свободная езда"} onClose={close} className="map-modal">
      <div className="map-layout">
        <div className="map-layout__map">
          <RouteMap
            player={position}
            heading={focus.heading}
            parkedCar={parkedCar}
            route={activeId === selectedId ? route : preview}
            selectedId={selectedId}
            discovered={discovered}
            onSelect={setSelectedId}
          />
        </div>
        <div className="map-layout__content">
          <div className="map-progress">
            <span>Открыто мест</span>
            <strong>{discovered.length} / {DESTINATIONS.length}</strong>
          </div>
          <div className="destination-list" aria-label="Места города">
            {DESTINATIONS.map((item) => (
              <button
                key={item.id}
                className={`destination-item ${selectedId === item.id ? "is-selected" : ""}`}
                onClick={() => setSelectedId(item.id)}
                aria-pressed={selectedId === item.id}
              >
                <span className="destination-item__icon">{item.category === "service" ? "+" : discovered.includes(item.id) ? "✓" : "◇"}</span>
                <span className="destination-item__text">
                  <strong>{item.name}</strong>
                  <small>{item.district}</small>
                </span>
                <span className="destination-item__arrow">›</span>
              </button>
            ))}
          </div>
          <div className="destination-detail">
            <div className="game-eyebrow">{CATEGORY_LABELS[destination.category]} · {preview ? formatDistance(preview.distance) : "—"}</div>
            <h3>{destination.name}</h3>
            <p>{destination.description}</p>
            <div className="game-actions">
              <button className="game-primary" onClick={navigate}>Построить маршрут</button>
              {activeId && <button className="game-secondary" onClick={clearRoute}>Отменить</button>}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
