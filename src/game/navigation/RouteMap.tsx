import {
  crossStreetsForScope,
  halfWidthForScope,
  roadEndForScope,
  roadStartForScope,
  sideStreetsForScope,
  type WorldScope,
} from "../world";
import {
  CAPE_LIGHTHOUSE,
  COUNTRYSIDE_ROADS,
  EMERALD_LAKE,
  OCEAN_PIER,
} from "../composition/countryside";
import { destinationsForScope } from "./destinations";
import type { Point, Route } from "./types";

interface RouteMapProps {
  player: Point;
  heading: number;
  parkedCar?: { x: number; z: number; heading: number } | null;
  parkedBoat?: { x: number; z: number; heading: number } | null;
  route: Route | null;
  selectedId: string | null;
  discovered: readonly string[];
  onSelect: (id: string) => void;
  scope?: WorldScope;
}

/** A north-up map with selectable destination markers and countryside geography in full mode. */
export function RouteMap({
  player,
  heading,
  parkedCar = null,
  parkedBoat = null,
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

  const viewMinX = scope === "full" ? -395 : -halfWidth - 12;
  const viewWidth = scope === "full" ? 780 : width + 24;
  const viewMinY = roadEnd - 18;
  const viewHeight = height + 36;
  const routePoints = route?.points.map((point) => `${point.x},${point.z}`).join(" ");

  return (
    <svg
      className="route-map"
      viewBox={`${viewMinX} ${viewMinY} ${viewWidth} ${viewHeight}`}
      role="img"
      aria-label={scope === "district" ? "Карта квартала. Маркеры можно выбрать кнопками в списке справа." : "Карта города и пригорода. Маркеры можно выбрать кнопками в списке справа."}
    >
      <rect
        x={viewMinX}
        y={viewMinY}
        width={viewWidth}
        height={viewHeight}
        fill={scope === "full" ? "#1d3128" : "#182b2b"}
        rx="8"
      />

      {scope === "full" && (
        <g aria-hidden>
          {/* Pacific Ocean & Golden Beach shoreline on the West */}
          <rect x={viewMinX} y={-605} width={145} height={415} fill="#144b66" rx="6" />
          <rect x={-328} y={-565} width={80} height={340} fill="#d7be88" rx="14" />
          <rect x={-338} y={-560} width={18} height={330} fill="#3aa6ba" opacity="0.55" rx="8" />
          {/* Wooden Ocean Pier & Mid-Pier Amusement Plaza */}
          <rect
            x={OCEAN_PIER.tipX}
            y={OCEAN_PIER.z - 4.5}
            width={OCEAN_PIER.rampStartX - OCEAN_PIER.tipX}
            height="9"
            fill="#9e7449"
          />
          <rect
            x={OCEAN_PIER.amusementMinX}
            y={OCEAN_PIER.z - OCEAN_PIER.amusementHalfWidth}
            width={OCEAN_PIER.amusementMaxX - OCEAN_PIER.amusementMinX}
            height={OCEAN_PIER.amusementHalfWidth * 2}
            rx="3"
            fill="#b08456"
          />
          {/* Cape Sunset Lighthouse headland */}
          <circle cx={CAPE_LIGHTHOUSE.x} cy={CAPE_LIGHTHOUSE.z} r={22} fill="#6f6a5e" />
          {/* Urban core block backdrop */}
          <rect x={-halfWidth} y={roadEnd} width={width} height={height} fill="#182b2b" rx="4" />
          {/* Eastern Countryside Valley & Emerald Lake Reserve */}
          <rect x={140} y={-445} width={235} height={365} fill="#25422f" rx="18" />
          <ellipse
            cx={EMERALD_LAKE.x}
            cy={EMERALD_LAKE.z}
            rx={EMERALD_LAKE.radiusX}
            ry={EMERALD_LAKE.radiusZ}
            fill="#1f7f88"
            stroke="#90b892"
            strokeWidth="2.5"
          />
          <rect
            x={EMERALD_LAKE.dockMinX}
            y={EMERALD_LAKE.z - 3}
            width={EMERALD_LAKE.dockMaxX - EMERALD_LAKE.dockMinX}
            height="6"
            fill="#9e7449"
          />
          <rect
            x={EMERALD_LAKE.raftMinX}
            y={EMERALD_LAKE.raftMinZ}
            width={EMERALD_LAKE.raftMaxX - EMERALD_LAKE.raftMinX}
            height={EMERALD_LAKE.raftMaxZ - EMERALD_LAKE.raftMinZ}
            rx="1.5"
            fill="#b58958"
          />
          <rect
            x={330}
            y={-332}
            width="13"
            height="14"
            rx="2"
            fill="#9e7449"
          />
          {/* North-cove suspension footbridge */}
          <rect x={304} y={-298.4} width="22" height="3.8" fill="#c8a970" stroke="#5e4a2e" strokeWidth="0.6" />
          {/* Countryside roads & coastal highways */}
          {COUNTRYSIDE_ROADS.map((seg) => {
            const minX = Math.min(seg.x0, seg.x1);
            const maxX = Math.max(seg.x0, seg.x1);
            const minZ = Math.min(seg.z0, seg.z1);
            const maxZ = Math.max(seg.z0, seg.z1);
            return seg.z0 === seg.z1 ? (
              <rect
                key={seg.id}
                x={minX}
                y={seg.z0 - 7}
                width={maxX - minX}
                height="14"
                fill="#76897f"
              />
            ) : (
              <rect
                key={seg.id}
                x={seg.x0 - 7.5}
                y={minZ}
                width="15"
                height={maxZ - minZ}
                fill="#76897f"
              />
            );
          })}
        </g>
      )}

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
            r={destination.id === selectedId ? 10 : 7.5}
            fill={destination.id === selectedId ? "#f4c47c" : discovered.includes(destination.id) ? "#9bc9a9" : "#d4d8cf"}
            stroke="#1b3231"
            strokeWidth="2"
          />
          <circle cx={destination.x} cy={destination.z} r="2.2" fill="#1b3231" />
        </g>
      ))}
      {parkedCar && (
        <g transform={`translate(${parkedCar.x} ${parkedCar.z}) rotate(${-parkedCar.heading * 180 / Math.PI})`}>
          <rect x="-4" y="-6.5" width="8" height="13" rx="2.5" fill="#f4c47c" stroke="#182b2b" strokeWidth="1.6" />
          <rect x="-2.4" y="-3.2" width="4.8" height="4.2" rx="1" fill="#182b2b" />
        </g>
      )}
      {parkedBoat && (
        <g transform={`translate(${parkedBoat.x} ${parkedBoat.z}) rotate(${-parkedBoat.heading * 180 / Math.PI})`}>
          <path d="M 0 -8 L 3.6 6 L 0 3.8 L -3.6 6 Z" fill="#3fb9d4" stroke="#182b2b" strokeWidth="1.5" />
        </g>
      )}
      <g transform={`translate(${player.x} ${player.z}) rotate(${-heading * 180 / Math.PI})`}>
        <path d="M 0 -9 L 6 7 L 0 4 L -6 7 Z" fill="#fff" stroke="#233535" strokeWidth="2" />
      </g>
      <text x={viewMinX + 12} y={roadEnd + 16} fontSize="11" fontWeight="bold" fill="#d2d8cb">С</text>
    </svg>
  );
}
