import {
  crossStreetsForScope,
  halfWidthForScope,
  roadEndForScope,
  roadStartForScope,
  sideStreetsForScope,
  type WorldScope,
} from "../world";
import { destinationsForScope } from "./destinations";
import type { Point, Route } from "./types";

interface RouteMapProps {
  player: Point;
  heading: number;
  parkedCar?: { x: number; z: number; heading: number } | null;
  route: Route | null;
  selectedId: string | null;
  discovered: readonly string[];
  onSelect: (id: string) => void;
  scope?: WorldScope;
}

/** A north-up map with selectable destination markers. */
export function RouteMap({
  player,
  heading,
  parkedCar = null,
  route,
  selectedId,
  discovered,
  onSelect,
  scope = "full",
}: RouteMapProps) {
  const halfWidth = halfWidthForScope(scope);
  const roadStart = roadStartForScope(scope);
  const roadEnd = roadEndForScope(scope);
  const sideStreets = sideStreetsForScope(scope);
  const crossStreets = crossStreetsForScope(scope);
  const destinations = destinationsForScope(scope);
  const width = halfWidth * 2;
  const height = roadStart - roadEnd;
  const routePoints = route?.points.map((point) => `${point.x},${point.z}`).join(" ");
  return (
    <svg
      className="route-map"
      viewBox={`${-halfWidth - 12} ${roadEnd - 12} ${width + 24} ${height + 24}`}
      role="img"
      aria-label={scope === "district" ? "Карта квартала. Маркеры можно выбрать кнопками в списке справа." : "Карта города. Маркеры можно выбрать кнопками в списке справа."}
    >
      <rect
        x={-halfWidth - 12}
        y={roadEnd - 12}
        width={width + 24}
        height={height + 24}
        fill="#182b2b"
        rx="8"
      />
      {sideStreets.map((x) => (
        <rect
          key={`avenue-${x}`}
          x={x - 7}
          y={roadEnd}
          width="14"
          height={height}
          fill="#7c8e86"
        />
      ))}
      {crossStreets.map((z) => (
        <rect
          key={`cross-${z}`}
          x={-halfWidth}
          y={z - 8}
          width={width}
          height="16"
          fill="#7c8e86"
        />
      ))}
      {routePoints && (
        <>
          <polyline points={routePoints} fill="none" stroke="#163839" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          <polyline points={routePoints} fill="none" stroke="#80e7df" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {destinations.map((destination) => (
        <g
          key={destination.id}
          className="route-map__marker"
          role="button"
          tabIndex={0}
          aria-label={`Выбрать: ${destination.name}`}
          onClick={() => onSelect(destination.id)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              onSelect(destination.id);
            }
          }}
        >
          <circle
            cx={destination.x}
            cy={destination.z}
            r={destination.id === selectedId ? 9 : 7}
            fill={destination.id === selectedId ? "#f4c47c" : discovered.includes(destination.id) ? "#9bc9a9" : "#d4d8cf"}
            stroke="#1b3231"
            strokeWidth="2"
          />
          <circle cx={destination.x} cy={destination.z} r="2" fill="#1b3231" />
        </g>
      ))}
      {parkedCar && (
        <g transform={`translate(${parkedCar.x} ${parkedCar.z}) rotate(${-parkedCar.heading * 180 / Math.PI})`}>
          <rect x="-4" y="-6.5" width="8" height="13" rx="2.5" fill="#f4c47c" stroke="#182b2b" strokeWidth="1.6" />
          <rect x="-2.4" y="-3.2" width="4.8" height="4.2" rx="1" fill="#182b2b" />
        </g>
      )}
      <g transform={`translate(${player.x} ${player.z}) rotate(${-heading * 180 / Math.PI})`}>
        <path d="M 0 -9 L 6 7 L 0 4 L -6 7 Z" fill="#fff" stroke="#233535" strokeWidth="2" />
      </g>
      <text x={-halfWidth + 5} y={roadEnd + 17} fontSize="9" fill="#d2d8cb">С</text>
    </svg>
  );
}
