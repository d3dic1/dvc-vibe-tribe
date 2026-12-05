import type { PropKind } from "@/lib/spec";

/**
 * Every prop kind in the room format maps to a Kenney CC0 model (public/assets).
 * `size` is the longest side the model is scaled to, in room units (a room is 4 x 4).
 * Kinds without a good Kenney match are built from primitives in Props.tsx.
 */
export type ModelRef = { url: string; size: number; tint?: boolean; y?: number };

const F = (n: string, size: number, extra: Partial<ModelRef> = {}): ModelRef => ({ url: `/assets/furniture/${n}.glb`, size, ...extra });
const N = (n: string, size: number, extra: Partial<ModelRef> = {}): ModelRef => ({ url: `/assets/nature/${n}.glb`, size, ...extra });
const S = (n: string, size: number, extra: Partial<ModelRef> = {}): ModelRef => ({ url: `/assets/shop/${n}.glb`, size, ...extra });
const C = (n: string, size: number, extra: Partial<ModelRef> = {}): ModelRef => ({ url: `/assets/city/${n}.glb`, size, ...extra });

export const PROP_MODELS: Partial<Record<PropKind, ModelRef>> = {
  desk: F("desk", 1.3),
  monitor: F("computerScreen", 0.62, { y: 0.62 }),
  laptop: F("laptop", 0.5, { y: 0.62 }),
  bigscreen: F("televisionModern", 1.6),
  plant: F("pottedPlant", 1.05),
  tree: N("tree_default", 2.3),
  bookshelf: F("bookcaseOpen", 1.4),
  column: S("column", 1.6),
  sofa: F("loungeSofa", 1.55),
  rug: F("rugRounded", 2.1, { tint: true }),
  lamp: F("lampRoundFloor", 1.35),
  counter: F("kitchenBar", 1.5),
  crate: F("cardboardBoxClosed", 0.7),
  bench: F("bench", 1.3),
  chair: F("chairDesk", 0.8),
  coffee: F("kitchenCoffeeMachine", 0.45, { y: 0.62 }),
  speaker: F("speaker", 0.9),
  tv: F("televisionVintage", 0.9),
  table: F("table", 1.3),
  stool: F("stoolBar", 0.75),
  books: F("books", 0.45),
  boxes: S("shelf-boxes", 1.3),
  flowers: S("display-flowers", 1.0),
  fruit: S("display-fruit", 1.0),
  clothes: S("clothing-rack", 1.2),
  mannequin: S("mannequin", 1.3),
  register: S("cash-register", 0.9),
  parasol: C("detail-parasol-a", 1.9),
  gacha: S("gacha-machine", 1.15),
  bear: F("bear", 0.45),
  radio: F("radio", 0.45),
  fridge: F("kitchenFridge", 1.6),
  armchair: F("loungeChair", 0.95),
  bush: N("plant_bushDetailed", 0.95),
  rock: N("rock_largeA", 0.9),
};

/** Decor for the plaza and island rims. */
export const DECOR = {
  trees: ["tree_default", "tree_oak", "tree_detailed", "tree_fat", "tree_small", "tree_pineRoundB"].map((n) => `/assets/nature/${n}.glb`),
  flowers: ["flower_purpleA", "flower_redA", "flower_yellowA", "flower_purpleB", "flower_yellowB"].map((n) => `/assets/nature/${n}.glb`),
  grass: ["grass", "grass_large", "grass_leafs"].map((n) => `/assets/nature/${n}.glb`),
  bushes: ["plant_bush", "plant_bushSmall", "plant_bushDetailed"].map((n) => `/assets/nature/${n}.glb`),
  rocks: ["rock_smallA", "rock_smallC", "rock_smallFlatA"].map((n) => `/assets/nature/${n}.glb`),
  mushrooms: ["mushroom_redGroup", "mushroom_tanGroup"].map((n) => `/assets/nature/${n}.glb`),
  lamp: "/assets/furniture/lampSquareFloor.glb",
  bench: "/assets/furniture/bench.glb",
  obelisk: "/assets/nature/statue_obelisk.glb",
  column: "/assets/nature/statue_column.glb",
  signpost: "/assets/nature/sign.glb",
  parasolB: "/assets/city/detail-parasol-b.glb",
  fruit: "/assets/shop/display-fruit.glb",
  campfire: "/assets/nature/campfire_stones.glb",
  stump: "/assets/nature/stump_round.glb",
  log: "/assets/nature/log.glb",
};

export const avatarUrl = (name: string) => `/assets/chars/qt/${name}.glb`;
