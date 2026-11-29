import { CITY_HALF_WIDTH, CROSS_STREETS, ROAD_END, ROAD_START, SIDE_STREETS } from "../world";
import { DESTINATIONS } from "./destinations";
import type { Point, Route } from "./types";

interface RouteMapProps {
  player: Point;
  heading: number;
  parkedCar?: { x: number; z: number; heading: number } | null;
  route: Route | null;
  selectedId: string | null;
  discovered: readonly string[];
  onSelect: (id: string) => void;
}

/** A north-up map with selectable destination markers. */
export function RouteMap({ player, heading, parkedCar, route, selectedId, discovered, onSelect }: RouteMapProps) {
  const width = CITY_HALF_WIDTH * 2;
  const height = ROAD_START - ROAD_END;
  const routePoints = route?.points.map((point) => `${point.x},${point.z}`).join(" ");
  return (
    <svg
      className="route-map"
      viewBox={`${-CITY_HALF_WIDTH - 12} ${ROAD_END - 12} ${width + 24} ${height + 24}`}
      role="img"
      aria-label="Карта города. Маркеры можно выбрать кнопками в списке справа."
    >
      <rect
        x={-CITY_HALF_WIDTH - 12}
        y={ROAD_END - 12}
        width={width + 24}
        height={height + 24}
        fill="#182b2b"
        rx="8"
      />
      {SIDE_STREETS.map((x) => (
        <rect
          key={`avenue-${x}`}
          x={x - 7}
          y={ROAD_END}
          width="14"
          height={height}
          fill="#7c8e86"
        />
      ))}
      {CROSS_STREETS.map((z) => (
        <rect
          key={`cross-${z}`}
          x={-CITY_HALF_WIDTH}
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
      {DESTINATIONS.map((destination) => (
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
        <g
          transform={`translate(${parkedCar.x} ${parkedCar.z}) rotate(${-parkedCar.heading * 180 / Math.PI})`}
          aria-label="Наша машина"
        >
          <rect x="-4.5" y="-7.5" width="9" height="15" rx="2.5" fill="#ffd166" stroke="#1b2b2b" strokeWidth="1.8" />
          <rect x="-3" y="-4" width="6" height="5" rx="1" fill="#1b2b2b" />
        </g>
      )}
      <g transform={`translate(${player.x} ${player.z}) rotate(${-heading * 180 / Math.PI})`}>
        <path d="M 0 -9 L 6 7 L 0 4 L -6 7 Z" fill="#fff" stroke="#233535" strokeWidth="2" />
      </g>
      <text x={-CITY_HALF_WIDTH + 5} y={ROAD_END + 17} fontSize="9" fill="#d2d8cb">С</text>
    </svg>
  );
}
