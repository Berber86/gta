import { inWorldScopeXZ, type WorldScope } from "../world.ts";
import type { Destination } from "./types.ts";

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
  {
    id: "golden-beach",
    name: "Золотой пляж и Пирс",
    district: "Океанское побережье",
    description: "Песчаный океанский берег, прогулочный деревянный пирс с беседкой над водой, вышка спасателей и пляжный бар.",
    category: "viewpoint",
    x: -235,
    z: -335,
  },
  {
    id: "cape-lighthouse",
    name: "Маяк Мыса Заката",
    district: "Южный берег",
    description: "Скалистый океанский мыс с высоким полосатым маяком, домом смотрителя и прибрежными виллами.",
    category: "landmark",
    x: -235,
    z: -520,
  },
  {
    id: "country-estates",
    name: "Усадьбы «Солнечные Холмы»",
    district: "Загородная долина",
    description: "Тихий загородный посёлок с виллами, бассейнами, виноградниками, ветряной мельницей и старым амбаром.",
    category: "landmark",
    x: 240,
    z: -165,
  },
  {
    id: "emerald-lake",
    name: "Изумрудное озеро и Заповедник",
    district: "Хвойный край",
    description: "Природный заповедник с чистым лесным озером, рыбацким причалом, смотровой вышкой и палатками у костра.",
    category: "viewpoint",
    x: 240,
    z: -340,
  },
];

const DISTRICT_SERVICE: Destination = {
  id: "service",
  name: "Городской сервис",
  district: "Солнечная ул.",
  description: "Остановитесь у автосервиса на Солнечной улице, чтобы бесплатно восстановить машину.",
  category: "service",
  x: 40,
  z: -130,
};

export function findDestination(id: string | null | undefined, scope: WorldScope = "full"): Destination | undefined {
  if (scope === "district" && id === "service") return DISTRICT_SERVICE;
  return DESTINATIONS.find((destination) => destination.id === id);
}

export function destinationsForScope(scope: WorldScope = "full"): readonly Destination[] {
  if (scope === "full") return DESTINATIONS;
  return DESTINATIONS
    .map((destination) => (destination.id === "service" ? DISTRICT_SERVICE : destination))
    .filter((destination) => inWorldScopeXZ(destination.x, destination.z, scope, -2, -2));
}
