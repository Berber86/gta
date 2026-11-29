import { inWorldScope, type WorldScope } from "../world.ts";
import type { Destination } from "./types";

/** Destinations lie on the road, not inside the buildings they describe. */
export const DESTINATIONS: readonly Destination[] = [
  {
    id: "solar-tower",
    name: "Солнечная башня",
    district: "Центральный бульвар",
    description: "Ар-деко башня с золотой вершиной на восточной стороне города.",
    category: "landmark",
    x: 1.75,
    z: -195,
  },
  {
    id: "arcadia",
    name: "Культурный центр «Аркадия»",
    district: "Центральный бульвар",
    description: "Общественный центр с большой аркой и стеклянным фасадом.",
    category: "landmark",
    x: -1.75,
    z: -455,
  },
  {
    id: "north-gateway",
    name: "Северные ворота",
    district: "Северный район",
    description: "Начало бульвара и вид на северные окраины.",
    category: "viewpoint",
    x: 0,
    z: 35,
  },
  {
    id: "east-avenue",
    name: "Восточный проспект",
    district: "Восточный район",
    description: "Перекрёсток у восточных кварталов.",
    category: "viewpoint",
    x: 78,
    z: -260,
  },
  {
    id: "west-avenue",
    name: "Западный проспект",
    district: "Западный район",
    description: "Отсюда удобно объехать западную часть города.",
    category: "viewpoint",
    x: -78,
    z: -390,
  },
  {
    id: "south-gateway",
    name: "Южные ворота",
    district: "Южный район",
    description: "Последний перекрёсток перед южной окраиной.",
    category: "viewpoint",
    x: 0,
    z: -650,
  },
  {
    id: "clock-square",
    name: "Часовая площадь",
    district: "Северный район",
    description: "Площадь с высокой башней и часами у западной стороны бульвара.",
    category: "landmark",
    x: -1.75,
    z: -70,
  },
  {
    id: "sculpture-garden",
    name: "Сад скульптур",
    district: "Садовый район",
    description: "Бронзовая скульптура и небольшой сад на восточной стороне бульвара.",
    category: "landmark",
    x: 1.75,
    z: -325,
  },
  {
    id: "fountain-square",
    name: "Площадь фонтана",
    district: "Южный район",
    description: "Площадь с фонтаном на западной стороне бульвара.",
    category: "landmark",
    x: -1.75,
    z: -580,
  },
  {
    id: "service",
    name: "Городской сервис",
    district: "Восточный район",
    description: "Остановитесь рядом, чтобы бесплатно восстановить машину.",
    category: "service",
    x: 78,
    z: -130,
  },
];

export function findDestination(id: string | null | undefined): Destination | undefined {
  return DESTINATIONS.find((destination) => destination.id === id);
}

export function destinationsForScope(scope: WorldScope = "full"): readonly Destination[] {
  return DESTINATIONS.filter((destination) => inWorldScope(destination.z, scope, 0));
}
