import { Random } from "../graphics/random.ts";
import type { Pedestrian } from "../cityLife/pedestrians.ts";
import type { ShopKind } from "./layout.ts";

export interface ShopkeeperSpec {
  x: number;
  y: number;
  z: number;
  yaw: number;
  kind: ShopKind;
  seed: number;
}

interface TradeWardrobe {
  shirts: readonly string[];
  coats: readonly (string | null)[];
  trousers: readonly string[];
  shoes: readonly string[];
}

const TRADE_WARDROBE: Record<ShopKind, TradeWardrobe> = {
  cafe: {
    shirts: ["#e8e0cf", "#ddd5c4", "#efe7d8"],
    coats: ["#354b3e", "#5b4232", "#3e463f"],
    trousers: ["#2c3034", "#3c3935", "#313b44"],
    shoes: ["#262422", "#342a22"],
  },
  florist: {
    shirts: ["#e9e2d2", "#dce3d6", "#d8c8b2"],
    coats: ["#486244", "#5b6e4a", "#6b5a44"],
    trousers: ["#49473e", "#3b4a56", "#5a4d3f"],
    shoes: ["#3e2f23", "#2b2926"],
  },
  market: {
    shirts: ["#dde2e6", "#e6dec8", "#cfd8d3"],
    coats: ["#3d515e", "#4e5d49", "#5c4a39"],
    trousers: ["#323b46", "#3d3a36", "#4b453c"],
    shoes: ["#25282c", "#3b3026"],
  },
  books: {
    shirts: ["#ebe3d3", "#d4dde2", "#dfd5c3"],
    coats: ["#6b473a", "#4a5343", "#4c4654"],
    trousers: ["#3b3632", "#2f3842", "#4c4338"],
    shoes: ["#33261d", "#242426"],
  },
  diner: {
    shirts: ["#f2ece0", "#e7e4dc", "#dce6eb"],
    coats: ["#8c3530", "#3a5a63", "#733737"],
    trousers: ["#272a2e", "#34373c"],
    shoes: ["#1f2022", "#292624"],
  },
  tailor: {
    shirts: ["#f1ece2", "#dde5ec", "#eae2d4"],
    coats: ["#2b333e", "#4a423a", "#3d3442"],
    trousers: ["#252a32", "#35322e", "#2d2a34"],
    shoes: ["#211d1a", "#2b2520"],
  },
};

export const TRADE_APRON_COLOR: Record<ShopKind, string | null> = {
  cafe: "#2c4a3c",
  florist: "#496643",
  market: "#394f5e",
  books: null,
  diner: "#ebe3d2",
  tailor: null,
};

const SKINS = ["#e6b89c", "#d6a07e", "#c28661", "#9b6445", "#f0c8b0", "#b27652"] as const;
const HAIRS = ["#2a201b", "#453124", "#6b4c33", "#8a6d4b", "#201e1d", "#6d665f"] as const;
const HAIR_STYLES = ["crop", "bob", "ponytail", "bald"] as const;

/** Pick a deterministic shopkeeper id that avoids dark outdoor sunglasses indoors (and sleeveless tops under aprons). */
function indoorSafeId(baseId: number, requireOdd = false, avoidBareShoulders = false): number {
  let id = baseId;
  for (let step = 0; step < 64; step++) {
    const candidate = id + (requireOdd ? step * 2 : step);
    const h = (candidate * 2654435761) >>> 0;
    const eyewearRoll = (h >>> 4) % 12;
    if (eyewearRoll < 3) continue;
    if (avoidBareShoulders && h % 3 !== 0) continue;
    return candidate;
  }
  return baseId;
}

/** Build a deterministic Pedestrian descriptor for an interior shopkeeper. */
export function createShopkeeperPedestrian(spec: ShopkeeperSpec, index: number): Pedestrian {
  const rng = new Random(spec.seed ^ 0x51a7c3);
  const wardrobe = TRADE_WARDROBE[spec.kind];
  const shirt = wardrobe.shirts[rng.integer(0, wardrobe.shirts.length)];
  const coat = wardrobe.coats[rng.integer(0, wardrobe.coats.length)];
  const trousers = wardrobe.trousers[rng.integer(0, wardrobe.trousers.length)];
  const shoes = wardrobe.shoes[rng.integer(0, wardrobe.shoes.length)];
  const skin = SKINS[rng.integer(0, SKINS.length)];
  const hair = HAIRS[rng.integer(0, HAIRS.length)];
  const rawStyle = HAIR_STYLES[rng.integer(0, HAIR_STYLES.length)];
  const hairStyle = spec.kind === "tailor" && rawStyle === "bald" && rng.chance(0.5) ? "crop" : rawStyle;

  // Tailors bias toward tailored blazer parity while keeping indoor eyewear off;
  // aproned trades wear sleeved collared layers rather than bare-shoulder tanks.
  const baseId = 900_000 + index * 13 + (spec.kind === "tailor" ? 1 : 0);
  const id = indoorSafeId(baseId, spec.kind === "tailor", TRADE_APRON_COLOR[spec.kind] !== null);

  return {
    id,
    segment: { avenue: 0, side: 1, x: spec.x, minZ: spec.z - 1, maxZ: spec.z + 1 },
    scope: "full",
    initialDistance: 0,
    direction: 1,
    speed: 0,
    height: 1.69 + rng.next() * 0.14,
    build: 0.91 + rng.next() * 0.16,
    shirt,
    trousers,
    skin,
    hair,
    outfit: {
      shirt,
      coat,
      trousers,
      shoes,
      skin,
      hair,
      bag: "none",
      fit: 0.94 + rng.next() * 0.1,
      hairStyle,
      coatLength: coat ? 0.55 + rng.next() * 0.3 : 0,
    },
    strideSpeed: 1,
    kerbOffset: 0,
    weaveAmplitude: 0,
    weaveRate: 0,
    armSwing: 0.4,
    handsInPockets: false,
    greets: true,
    idlePhase: rng.next() * Math.PI * 2,
    gaitOffset: 0,
    walkSeconds: 0,
    pauseSeconds: 10,
    scheduleOffset: 0,
  };
}

/** Gentle welcoming wave intensity (0..1) when the player is near the storefront. */
export function shopkeeperWave(spec: ShopkeeperSpec, elapsed: number, distSq: number): number {
  if (distSq > 36) return 0;
  const cycle = 14 + (Math.abs(spec.seed) % 5) * 2.1;
  const t = ((elapsed + (Math.abs(spec.seed) % 97) * 0.13) % cycle + cycle) % cycle;
  if (t > 2.2) return 0;
  const u = t / 2.2;
  return u < 0.25 ? u / 0.25 : u > 0.78 ? (1 - u) / 0.22 : 1;
}

const TRADE_GREETINGS: Record<ShopKind, readonly string[]> = {
  cafe: [
    "Свежий эспрессо только смололи — заходите к стойке!",
    "На вынос флэт уайт и круассаны — добро пожаловать.",
  ],
  florist: [
    "Сегодня свежий срез: пионы, эвкалипт и чайные розы.",
    "Соберём букет к закату за пару минут — проходите.",
  ],
  market: [
    "Свежая пресса, холодные напитки и фрукты на полках.",
    "Всё под рукой — заглядывайте, если что-то в дорогу нужно.",
  ],
  books: [
    "Новые альбомы и винтажные издания у окна — листайте смело.",
    "В углу спокойное место почитать — рады видеть.",
  ],
  diner: [
    "Кофе из колбы горячий, пирог только из печи — присаживайтесь!",
    "Кухня работает без перерыва — что вам налить?",
  ],
  tailor: [
    "Снимем мерку и подгоним посадку за день — добро пожаловать.",
    "Твид, лён и шёлк в каталоге у стола — проходите.",
  ],
};

/** Deterministic welcoming phrase shown on the shop plaque when stepping inside. */
export function shopkeeperGreeting(kind: ShopKind, name: string): string {
  if (kind === "cafe" && /coast/i.test(name)) {
    return "Одинарный помол и карамельный латте уже готовы у стойки.";
  }
  const pool = TRADE_GREETINGS[kind];
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return pool[Math.abs(hash) % pool.length];
}
