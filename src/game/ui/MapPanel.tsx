import { useCallback, useState } from "react";
import { boat, car, focusPosition, useGame } from "../store";
import { destinationsForScope, findDestination } from "../navigation/destinations";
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
  const worldScope = useGame((state) => state.worldScope);
  const destinations = destinationsForScope(worldScope);
  const [selectedId, setSelectedId] = useState(
    () => {
      const current = useNavigation.getState().destinationId;
      return destinations.find((d) => d.id === current)?.id ?? destinations[0]?.id ?? "";
    },
  );
  const destination = destinations.find((d) => d.id === selectedId) ?? findDestination(selectedId, worldScope) ?? destinations[0];
  const route = useNavigation((state) => state.route);
  const activeId = useNavigation((state) => state.destinationId);
  const discovered = useNavigation((state) => state.discovered);
  const selectDestination = useNavigation((state) => state.selectDestination);
  const clearRoute = useNavigation((state) => state.clearRoute);
  const playerMode = useGame((state) => state.playerMode);
  const focus = focusPosition();
  const position = { x: focus.x, z: focus.z };
  const parkedCar = playerMode === "walking" ? { x: car.x, z: car.z, heading: car.heading } : null;
  const parkedBoat = playerMode !== "boating" && worldScope === "full" ? { x: boat.x, z: boat.z, heading: boat.heading } : null;
  const preview = destination ? findRoute(position, destination, worldScope) : null;

  const navigate = () => {
    if (!destination) return;
    selectDestination(destination.id, { x: focus.x, z: focus.z }, worldScope);
    close();
  };
  return (
    <Modal
      title={worldScope === "district" ? "Карта квартала" : "Карта города"}
      subtitle={playerMode === "walking" ? "Исследование · пешком" : playerMode === "boating" ? "Исследование · на лодке" : "Исследование · свободная езда"}
      onClose={close}
      className="map-modal"
    >
      <div className="map-layout">
        <div className="map-layout__map">
          <RouteMap
            player={position}
            heading={focus.heading}
            parkedCar={parkedCar}
            parkedBoat={parkedBoat}
            route={activeId === destination?.id ? route : preview}
            selectedId={destination?.id ?? null}
            discovered={discovered}
            onSelect={setSelectedId}
            scope={worldScope}
          />
        </div>
        <div className="map-layout__content">
          <div className="map-progress">
            <span>Открыто мест</span>
            <strong>{destinations.filter((d) => discovered.includes(d.id)).length} / {destinations.length}</strong>
          </div>
          <div className="destination-list" aria-label="Места района">
            {destinations.map((item) => (
              <button
                key={item.id}
                className={`destination-item ${destination?.id === item.id ? "is-selected" : ""}`}
                onClick={() => setSelectedId(item.id)}
                aria-pressed={destination?.id === item.id}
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
          {destination && (
            <div className="destination-detail">
              <div className="game-eyebrow">{CATEGORY_LABELS[destination.category]} · {preview ? formatDistance(preview.distance) : "—"}</div>
              <h3>{destination.name}</h3>
              <p>{destination.description}</p>
              <div className="game-actions">
                <button className="game-primary" onClick={navigate}>Построить маршрут</button>
                {activeId && <button className="game-secondary" onClick={clearRoute}>Отменить</button>}
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
