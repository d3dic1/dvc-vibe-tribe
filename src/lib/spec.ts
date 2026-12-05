import { z } from "zod";

/**
 * The room format. Every route (MCP, API key, PDF + PNG) ends in this record,
 * so a room built by any agent renders on the same footprint, camera and light.
 */

export const hex = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Use a 6-digit hex colour such as #F4B860");

export const PROP_KINDS = [
  "desk",
  "monitor",
  "laptop",
  "camera",
  "bigscreen",
  "mic",
  "plant",
  "tree",
  "bookshelf",
  "column",
  "dumbbells",
  "bottle",
  "rocket",
  "phone",
  "clock",
  "easel",
  "sofa",
  "rug",
  "server",
  "lamp",
  "counter",
  "crate",
  "bench",
  "globe",
  "scroll",
  "chair",
  "coffee",
  "speaker",
  "tv",
  "table",
  "stool",
  "books",
  "boxes",
  "flowers",
  "fruit",
  "clothes",
  "mannequin",
  "register",
  "parasol",
  "gacha",
  "bear",
  "radio",
  "fridge",
  "armchair",
  "bush",
  "rock",
] as const;
export type PropKind = (typeof PROP_KINDS)[number];

export const FLOOR_PATTERNS = ["boards", "tiles", "checker", "carpet", "grass", "concrete", "terrazzo"] as const;
export const SCREEN_MODES = ["terminal", "play", "chart", "wave", "clock", "text"] as const;
export const MOTIONS = ["onair", "signal", "pulse", "steam", "orbit", "tick", "flicker"] as const;
export const SIGN_STYLES = ["neon", "board", "marquee"] as const;
export const WALLS = ["none", "left", "right", "both"] as const;

export const PropSchema = z.object({
  kind: z.enum(PROP_KINDS),
  u: z.number().min(0).max(4).describe("0 = back-right wall, 4 = front-left edge"),
  v: z.number().min(0).max(4).describe("0 = back-left wall, 4 = front-right edge"),
  flip: z.boolean().optional().describe("Mirror the prop to face the other way"),
  color: hex.optional().describe("Main body colour"),
  label: z.string().max(16).optional().describe("Short text on the prop, where it has a face for it"),
});
export type Prop = z.infer<typeof PropSchema>;

export const RoomSpecSchema = z.object({
  floor: z.object({
    pattern: z.enum(FLOOR_PATTERNS),
    tone: hex,
  }),
  walls: z.object({
    back: z.enum(WALLS),
    tone: hex,
    window: z.boolean().optional(),
  }),
  accent: hex.describe("The room's brand colour, used on signs and trims"),
  sign: z
    .object({
      text: z.string().min(1).max(14),
      style: z.enum(SIGN_STYLES),
    })
    .optional(),
  screen: z.object({
    mode: z.enum(SCREEN_MODES),
    text: z.string().max(12).optional(),
  }),
  motion: z.array(z.enum(MOTIONS)).max(3).optional(),
  props: z.array(PropSchema).max(14),
  preferNeighbor: z
    .string()
    .max(60)
    .optional()
    .describe("Slug of an approved room you would like to sit next to"),
});
export type RoomSpec = z.infer<typeof RoomSpecSchema>;

const url = z.string().url().max(300);

export const ProfileSchema = z.object({
  name: z.string().min(2).max(40),
  tagline: z.string().min(4).max(110),
  owner: z.string().max(60).optional(),
  location: z.string().max(60).optional(),
  country: z.string().max(40).optional(),
  category: z.string().max(40).describe("Industry or craft, e.g. 'Developer tools'"),
  skills: z.array(z.string().max(30)).max(8).optional(),
  story: z.string().min(20).max(1200),
  audience: z.string().max(200).optional(),
  problem: z.string().max(300).optional(),
  price: z.string().max(60).optional(),
  stat: z
    .object({
      value: z.string().max(30),
      label: z.string().max(60),
      asOf: z.string().max(30).describe("Date the number was true, e.g. '3 Dec 2026'"),
    })
    .optional(),
  cta: z.object({ label: z.string().max(30), url }),
  contact: z.object({ label: z.string().max(30), url: z.string().max(300) }).optional(),
  featured: z
    .array(
      z.object({
        title: z.string().max(60),
        description: z.string().max(140),
        url: url.optional(),
      }),
    )
    .max(4)
    .optional(),
  availableForWork: z.boolean().optional(),
  hours: z
    .object({
      tz: z.string().max(60).describe("IANA time zone, e.g. 'Europe/Brussels'"),
      days: z.array(z.number().int().min(0).max(6)).min(1).max(7).describe("Days open, 0 = Sunday ... 6 = Saturday"),
      open: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).describe("Opening time, 24-hour, e.g. '09:00'"),
      close: z.string().regex(/^(([01]\d|2[0-3]):[0-5]\d|24:00)$/).describe("Closing time, 24-hour, e.g. '17:30'. Earlier than open means it runs past midnight."),
    })
    .optional()
    .describe("When the owner is around to reply. Each island shows Open now, or when it is back, in the visitor's own time zone."),
  demo: z
    .object({
      url: z.string().url().max(300).describe("A page visitors can try inside the room: the app itself, a demo, or a YouTube video link"),
      label: z.string().max(30).optional().describe("Button text, e.g. 'Try the timer'"),
    })
    .optional()
    .describe("A demo that plays inside the room. YouTube links play as video; other sites open in a frame, with a link out if they don't allow it."),
  testimonials: z
    .array(
      z.object({
        quote: z.string().min(8).max(160).describe("What a real customer or viewer said, word for word"),
        who: z.string().min(2).max(50).describe("Who said it, e.g. 'Sam, freelance designer'"),
      }),
    )
    .max(3)
    .optional()
    .describe("Up to three real quotes from customers. They fly around the island as paper birds. Only use quotes the owner gives you."),
  card: z
    .object({
      move: z
        .object({
          name: z.string().min(2).max(24).describe("A playful 'special move' named after what the owner is best at, e.g. 'Ship Friday'"),
          text: z.string().min(4).max(90).describe("What the move does, in one short line, true to the owner's work"),
        })
        .optional(),
      flavour: z.string().max(120).optional().describe("One line of flavour text in italics, like a quote on a trading card. Keep it true; no invented facts."),
    })
    .optional()
    .describe("The island's collectible trading card. Visitors collect it; write it with the owner, in their voice."),
});
export type Profile = z.infer<typeof ProfileSchema>;

/* ------------------------------------------------------------------ */
/* Shared footprint — identical for every member room                  */
/* ------------------------------------------------------------------ */

export const TEMPLATE = {
  /** PNG canvas for image uploads */
  png: { width: 1024, height: 1024 },
  /** floor diamond inside the PNG canvas */
  floor: { top: [512, 448], right: [1024, 704], bottom: [512, 960], left: [0, 704] },
  slabThickness: 64,
  /** 2 px across for every 1 px up */
  slope: "2:1",
  light: "upper-left",
  /** room-local grid: 4 x 4 cells */
  grid: 4,
  /** mainframe pad in room-local cells; the clickable screen sits here */
  mainframe: { u: 2.95, v: 0.12, du: 0.85, dv: 0.62, height: 46 },
  /** the same pad, in PNG pixels (screen face corners) */
  mainframePngHotspot: { x: 800, y: 525, width: 95, height: 155 },
};

export const PALETTE = {
  plum: "#2D2346",
  cloud: "#FFFDF9",
  sun: "#FFB547",
  blush: "#F7B7C8",
  sky: "#A9B8EF",
  grass: "#BFE5A6",
  rock: "#C9A7BF",
} as const;

export const PROP_CATALOG: Record<PropKind, { footprint: [number, number]; about: string }> = {
  desk: { footprint: [1.4, 0.8], about: "Work desk. Pair with a monitor or laptop at the same u/v." },
  monitor: { footprint: [0.6, 0.3], about: "Desktop screen, sits on a desk if placed on one." },
  laptop: { footprint: [0.5, 0.4], about: "Open laptop; label shows on its lid." },
  camera: { footprint: [0.6, 0.6], about: "Video camera on a tripod." },
  bigscreen: { footprint: [1.6, 0.25], about: "Large standing screen with a play button." },
  mic: { footprint: [0.4, 0.4], about: "Microphone on a stand." },
  plant: { footprint: [0.5, 0.5], about: "Potted plant." },
  tree: { footprint: [0.8, 0.8], about: "Small tree, good for outdoor rooms." },
  bookshelf: { footprint: [1.2, 0.35], about: "Shelf of books." },
  column: { footprint: [0.6, 0.6], about: "Classical column." },
  dumbbells: { footprint: [0.9, 0.5], about: "Rack of dumbbells." },
  bottle: { footprint: [0.3, 0.3], about: "Water bottle." },
  rocket: { footprint: [0.7, 0.7], about: "Rocket on a launch pad." },
  phone: { footprint: [0.6, 0.5], about: "Desk telephone." },
  clock: { footprint: [0.6, 0.4], about: "Timer clock." },
  easel: { footprint: [0.8, 0.6], about: "Easel with a canvas; label shows on it." },
  sofa: { footprint: [1.4, 0.7], about: "Two-seat sofa." },
  rug: { footprint: [1.6, 1.2], about: "Flat rug in the accent colour." },
  server: { footprint: [0.6, 0.6], about: "Server rack with blinking lights." },
  lamp: { footprint: [0.4, 0.4], about: "Floor lamp that throws a pool of light." },
  counter: { footprint: [1.6, 0.6], about: "Shop counter." },
  crate: { footprint: [0.6, 0.6], about: "Shipping crate; label shows on it." },
  bench: { footprint: [1.2, 0.4], about: "Bench." },
  globe: { footprint: [0.5, 0.5], about: "Globe on a stand." },
  scroll: { footprint: [0.8, 0.5], about: "Lectern with an open scroll." },
  chair: { footprint: [0.5, 0.5], about: "Chair." },
  coffee: { footprint: [0.4, 0.4], about: "Coffee machine; put it on a counter or table." },
  speaker: { footprint: [0.5, 0.5], about: "Floor speaker." },
  tv: { footprint: [1, 0.4], about: "Television on a low cabinet." },
  table: { footprint: [1.2, 0.8], about: "Table." },
  stool: { footprint: [0.4, 0.4], about: "Bar stool." },
  books: { footprint: [0.4, 0.3], about: "A stack of books." },
  boxes: { footprint: [1, 0.5], about: "Shelf of stock boxes." },
  flowers: { footprint: [0.8, 0.8], about: "Flower stall." },
  fruit: { footprint: [0.8, 0.8], about: "Fruit stall." },
  clothes: { footprint: [1, 0.5], about: "Clothing rack." },
  mannequin: { footprint: [0.5, 0.5], about: "Mannequin." },
  register: { footprint: [0.8, 0.6], about: "Cash register." },
  parasol: { footprint: [1, 1], about: "Outdoor parasol." },
  gacha: { footprint: [0.5, 0.5], about: "Capsule toy machine." },
  bear: { footprint: [0.4, 0.4], about: "Teddy bear." },
  radio: { footprint: [0.4, 0.3], about: "Retro radio." },
  fridge: { footprint: [0.7, 0.7], about: "Fridge." },
  armchair: { footprint: [0.8, 0.8], about: "Lounge chair." },
  bush: { footprint: [0.7, 0.7], about: "Round bush." },
  rock: { footprint: [0.6, 0.6], about: "Boulder." },
};

export const ART_BRIEF = `Vibe Tribe room template (Cloud Archipelago).
Every room is a 4 x 4 floating island above a sea of clouds at sunrise, built in 3D from the room spec:
floor pattern and tone, back walls, a sign, props placed on the u/v grid (0-4 each way), and a mainframe
that always stands on the back wall at u 3.25, v 0.42. Visitors open your profile from the mainframe, so keep
the 1 x 1 cell in front of it clear. Use soft pastel tones for floors and walls (the sky is lavender to peach)
and one strong brand colour as the accent: it lights the sign, the mainframe glow and the rug.
For an image upload instead, export a 1024 x 1024 transparent PNG drawn on the same footprint:
the floor diamond at top (512,448), right (1024,704), bottom (512,960), left (0,704), lit from the upper left,
with the mainframe screen inside x 800-895, y 525-680. It stands in your island as a paper diorama.
Everything outside your room must be fully transparent.`;
