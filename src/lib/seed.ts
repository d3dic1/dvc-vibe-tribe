import type { Client } from "@libsql/client";
import crypto from "node:crypto";
import type { Profile, RoomSpec } from "./spec";

/**
 * The first neighbourhood: the ten demo projects from the brief, placed as on its square-layout map.
 * Profile facts come only from the brief; anything the brief does not state is left empty for the owner.
 */

type SeedRoom = { slug: string; gx: number; gy: number; spec: RoomSpec; profile: Profile; bonus?: number };

const ROOMS: SeedRoom[] = [
  {
    slug: "colateral",
    gx: -1,
    gy: 1,
    spec: {
      floor: { pattern: "concrete", tone: "#EDE6F5" },
      walls: { back: "both", tone: "#F6D9CF", window: true },
      accent: "#6FD3C2",
      sign: { text: "CoLateral", style: "neon" },
      screen: { mode: "chart" },
      motion: ["signal"],
      props: [
        { kind: "easel", u: 0.35, v: 2.2, label: "canvas" },
        { kind: "desk", u: 1.2, v: 0.45 },
        { kind: "monitor", u: 1.6, v: 0.5 },
        { kind: "camera", u: 2.6, v: 2.4, flip: true },
        { kind: "lamp", u: 0.3, v: 0.4 },
        { kind: "plant", u: 3.2, v: 3.2 },
      ],
    },
    profile: {
      name: "CoLateral",
      hours: {tz: "America/Toronto",days: [1,2,3,4,5],open: "09:00",close: "17:00"},
      tagline: "A shared canvas for AI-built tools.",
      owner: "Nic Vandewetering",
      location: "Ontario, Canada",
      country: "Canada",
      category: "AI workspace",
      skills: ["AI tools", "Live building"],
      story:
        "A project can end up scattered across notes, files and chats. Nic brings them onto one canvas. He builds it live on YouTube, where viewers can suggest what he should tackle next.",
      price: "CA$139 one-time license",
      stat: { value: "10", label: "licenses sold", asOf: "3 Dec 2026" },
      cta: { label: "Explore the tools", url: "https://colateralai.com" },
      featured: [{ title: "Watch a build with Nic", description: "Follow a feature from idea to demo." }],
    },
  },
  {
    slug: "breezedeploy",
    gx: -1,
    gy: 0,
    spec: {
      floor: { pattern: "tiles", tone: "#DDEBF7" },
      walls: { back: "right", tone: "#BFD7F2" },
      accent: "#8FB8FF",
      sign: { text: "breezedeploy", style: "board" },
      screen: { mode: "terminal", text: "deploy ok" },
      motion: ["steam", "pulse"],
      props: [
        { kind: "rocket", u: 1.4, v: 1.6, color: "#DCE6FF" },
        { kind: "server", u: 0.3, v: 0.5 },
        { kind: "server", u: 0.3, v: 1.2 },
        { kind: "desk", u: 2.4, v: 2.6 },
        { kind: "laptop", u: 2.7, v: 2.75, label: "/deploy" },
      ],
    },
    profile: {
      name: "breezedeploy",
      hours: {tz: "Europe/London",days: [1,2,3,4,5],open: "08:00",close: "18:00"},
      tagline: "Deploy a web app from a chat command.",
      category: "Developer tools",
      skills: ["Deployment", "Chat ops"],
      story: "Deploy a web app from a chat command. Visit breezedeploy.dev to try it.",
      cta: { label: "Try breezedeploy", url: "https://breezedeploy.dev" },
    },
  },
  {
    slug: "tommyyipxyz",
    gx: 1,
    gy: 2,
    bonus: 10,
    spec: {
      floor: { pattern: "carpet", tone: "#F7DDE3" },
      walls: { back: "both", tone: "#E9C6D9" },
      accent: "#FF6B5E",
      sign: { text: "ON AIR", style: "neon" },
      screen: { mode: "play" },
      motion: ["onair", "signal"],
      props: [
        { kind: "bigscreen", u: 0.35, v: 0.5 },
        { kind: "camera", u: 1.9, v: 2.4, flip: true },
        { kind: "mic", u: 0.8, v: 2.6 },
        { kind: "desk", u: 0.4, v: 2.0 },
        { kind: "monitor", u: 0.7, v: 2.05 },
        { kind: "chair", u: 1.2, v: 3.1 },
      ],
    },
    profile: {
      name: "TOMMYYIPXYZ",
      hours: {tz: "Europe/Brussels",days: [5,6,0],open: "11:00",close: "23:00"},
      tagline: "YouTube channel for people building with AI.",
      owner: "Tommy",
      country: "Belgium",
      location: "Belgium",
      category: "YouTube creator",
      skills: ["Live builds", "AI coding"],
      story:
        "I build apps live so you can see the fixes as well as the finished product. Watch a build from first prompt to working app, including the fixes that short tutorials skip.",
      stat: { value: "305K", label: "YouTube subscribers", asOf: "3 Dec 2026" },
      cta: { label: "Watch the channel", url: "https://youtube.com/@TOMMYYIPXYZ" },
      featured: [
        { title: "Live build replays", description: "Watch a build from scratch.", url: "https://youtube.com/@TOMMYYIPXYZ" },
        { title: "DollarVibeClub", description: "Meet the builder community.", url: "https://dollarvibeclub.com" },
      ],
    },
  },
  {
    slug: "vital",
    gx: 0,
    gy: -1,
    spec: {
      floor: { pattern: "concrete", tone: "#E3F1DC" },
      walls: { back: "left", tone: "#CDE6C8", window: true },
      accent: "#7ED957",
      sign: { text: "VITAL", style: "board" },
      screen: { mode: "chart" },
      motion: ["pulse"],
      props: [
        { kind: "rug", u: 1.2, v: 1.3, color: "#2F5A3A" },
        { kind: "dumbbells", u: 0.35, v: 0.6 },
        { kind: "bench", u: 1.6, v: 1.8 },
        { kind: "bottle", u: 3.0, v: 2.6, color: "#7ED957" },
        { kind: "bottle", u: 3.35, v: 2.9, color: "#6FD3C2" },
        { kind: "plant", u: 0.3, v: 3.2 },
      ],
    },
    profile: {
      name: "VITAL",
      hours: {tz: "America/New_York",days: [1,2,3,4,5,6],open: "07:00",close: "19:00"},
      tagline: "Track workouts, food and water together.",
      category: "Health and fitness",
      skills: ["Fitness tracking", "Nutrition"],
      story: "Track workouts, food and water together, in one place. Open the web app to try it.",
      cta: { label: "Open VITAL", url: "https://vital-web-sigma.vercel.app" },
    },
  },
  {
    slug: "dollarvibeclub",
    gx: 2,
    gy: 0,
    spec: {
      floor: { pattern: "terrazzo", tone: "#F4EBDD" },
      walls: { back: "none", tone: "#F6D9CF" },
      accent: "#F4B860",
      sign: { text: "Vibe Club", style: "marquee" },
      screen: { mode: "text", text: "join us" },
      motion: ["flicker"],
      props: [
        { kind: "tree", u: 0.5, v: 0.5 },
        { kind: "bench", u: 1.4, v: 2.4 },
        { kind: "lamp", u: 2.4, v: 1.3 },
        { kind: "counter", u: 0.4, v: 1.9 },
        { kind: "plant", u: 3.3, v: 3.3 },
      ],
    },
    profile: {
      name: "DollarVibeClub",
      hours: {tz: "America/Los_Angeles",days: [0,1,2,3,4,5,6],open: "00:00",close: "24:00"},
      tagline: "A virtual square for the Vibe Club community.",
      category: "Community",
      skills: ["Community", "Buildathons"],
      story:
        "A virtual square for the Vibe Club community, where builders meet, share projects and take part in buildathons like this one.",
      cta: { label: "Visit the square", url: "https://dollarvibeclub.com" },
    },
  },
  {
    slug: "b2g-pomodoro",
    gx: 2,
    gy: 1,
    spec: {
      floor: { pattern: "grass", tone: "#BFE3A8" },
      walls: { back: "none", tone: "#F6D9CF" },
      accent: "#FF8A65",
      sign: { text: "Pomodoro", style: "board" },
      screen: { mode: "clock" },
      motion: ["tick"],
      props: [
        { kind: "easel", u: 0.6, v: 0.6, label: "25:00", color: "#FF8A65" },
        { kind: "clock", u: 2.0, v: 2.2, color: "#FF8A65" },
        { kind: "tree", u: 0.4, v: 2.6 },
        { kind: "plant", u: 3.2, v: 3.1 },
        { kind: "chair", u: 1.5, v: 1.2 },
      ],
    },
    profile: {
      name: "B2G Pomodoro",
      hours: {tz: "Asia/Singapore",days: [1,2,3,4,5],open: "09:00",close: "18:00"},
      tagline: "A focus timer set in painted scenery.",
      category: "Productivity",
      skills: ["Focus", "Pomodoro"],
      story: "A focus timer set in painted scenery. Pick a scene, start the timer and settle in.",
      cta: { label: "Start a session", url: "https://b2gpomodoro.me" },
    },
  },
  {
    slug: "novafront",
    gx: 1,
    gy: -1,
    spec: {
      floor: { pattern: "boards", tone: "#E8E0F7" },
      walls: { back: "both", tone: "#D5C8F0", window: true },
      accent: "#B69CFF",
      sign: { text: "NovaFront", style: "neon" },
      screen: { mode: "text", text: "booked" },
      motion: ["orbit"],
      props: [
        { kind: "easel", u: 0.4, v: 2.4, label: "portfolio", color: "#B69CFF" },
        { kind: "desk", u: 0.5, v: 0.6 },
        { kind: "laptop", u: 0.9, v: 0.75 },
        { kind: "sofa", u: 1.8, v: 2.6 },
        { kind: "bookshelf", u: 1.6, v: 0.2 },
        { kind: "plant", u: 3.3, v: 3.2 },
      ],
    },
    profile: {
      name: "NovaFront",
      hours: {tz: "Europe/Lisbon",days: [1,2,3,4,5],open: "10:00",close: "19:00"},
      tagline: "Portfolio sites and bookings for freelancers.",
      category: "Websites for freelancers",
      skills: ["Portfolio sites", "Bookings"],
      story: "Portfolio sites and bookings for freelancers, so clients can see the work and book time in one place.",
      cta: { label: "Visit NovaFront", url: "https://novafront.cc" },
    },
  },
  {
    slug: "hey-quad",
    gx: 0,
    gy: 2,
    spec: {
      floor: { pattern: "tiles", tone: "#FBF0D2" },
      walls: { back: "both", tone: "#F5DFAE" },
      accent: "#FFC857",
      sign: { text: "Hey Quad", style: "board" },
      screen: { mode: "wave" },
      motion: ["signal"],
      props: [
        { kind: "desk", u: 0.6, v: 1.4 },
        { kind: "phone", u: 1.0, v: 1.55, color: "#FFC857" },
        { kind: "monitor", u: 1.5, v: 1.5 },
        { kind: "chair", u: 1.4, v: 2.4 },
        { kind: "server", u: 0.3, v: 0.4 },
        { kind: "plant", u: 3.2, v: 3.2 },
      ],
    },
    profile: {
      name: "Hey Quad",
      hours: {tz: "Australia/Sydney",days: [1,2,3,4,5],open: "08:00",close: "17:00"},
      tagline: "Business phones with an AI receptionist.",
      category: "Business phones",
      skills: ["AI receptionist", "Telephony"],
      story: "Business phones with an AI receptionist that picks up when you can't.",
      cta: { label: "Meet the receptionist", url: "https://heyquad.com" },
    },
  },
  {
    slug: "yiplabs",
    gx: 2,
    gy: 2,
    spec: {
      floor: { pattern: "boards", tone: "#E4EEF7" },
      walls: { back: "right", tone: "#C9DDF0" },
      accent: "#4FA3E0",
      sign: { text: "YipLabs", style: "board" },
      screen: { mode: "terminal", text: "wp ok" },
      motion: ["pulse"],
      props: [
        { kind: "desk", u: 1.0, v: 1.2 },
        { kind: "laptop", u: 1.35, v: 1.35, label: "W" },
        { kind: "monitor", u: 1.8, v: 1.3 },
        { kind: "crate", u: 0.3, v: 2.6, label: "themes" },
        { kind: "bookshelf", u: 0.2, v: 0.2 },
        { kind: "plant", u: 3.2, v: 3.2 },
      ],
    },
    profile: {
      name: "YipLabs.be",
      hours: {tz: "Europe/Brussels",days: [1,2,3,4,5],open: "09:00",close: "17:30"},
      tagline: "Hunter builds custom WordPress websites.",
      owner: "Hunter",
      category: "Web design",
      skills: ["WordPress", "Custom websites"],
      story: "Hunter builds custom WordPress websites. Get in touch to talk about yours.",
      cta: { label: "See YipLabs", url: "https://yiplabs.be" },
      availableForWork: true,
    },
  },
  {
    slug: "vestige",
    gx: -1,
    gy: -1,
    spec: {
      floor: { pattern: "terrazzo", tone: "#F1E6D6" },
      walls: { back: "both", tone: "#E2CFB4" },
      accent: "#E3C28B",
      sign: { text: "Vestige", style: "board" },
      screen: { mode: "wave" },
      motion: ["flicker"],
      props: [
        { kind: "column", u: 0.4, v: 2.8 },
        { kind: "column", u: 2.8, v: 2.8 },
        { kind: "scroll", u: 1.5, v: 1.6, color: "#E3C28B" },
        { kind: "bookshelf", u: 0.2, v: 0.25 },
        { kind: "globe", u: 1.9, v: 0.5 },
        { kind: "lamp", u: 0.4, v: 1.7 },
      ],
    },
    profile: {
      name: "Vestige",
      hours: {tz: "America/Toronto",days: [0,1,2,3,4,5,6],open: "20:00",close: "02:00"},
      tagline: "Read or hear stories of history and myth.",
      category: "Stories and learning",
      skills: ["History", "Myth", "Audio stories"],
      story: "Read or hear stories of history and myth, told one at a time.",
      cta: { label: "Start a story", url: "https://learnvestige.app" },
    },
  },
];

function hash(pw: string) {
  const salt = crypto.randomBytes(16).toString("hex");
  return `${salt}:${crypto.scryptSync(pw, salt, 32).toString("hex")}`;
}

const id = (p: string) => p + crypto.randomUUID().replace(/-/g, "").slice(0, 16);

export async function seedIfEmpty(db: Client) {
  const r = await db.execute("SELECT COUNT(*) AS n FROM users");
  if (Number(r.rows[0].n) > 0) return;
  const t = new Date().toISOString();
  const pw = process.env.SEED_PASSWORD || "tribe-demo-2026";

  // Test accounts for Tommy and the judges: each is both an admin and a paid member.
  const testers = [
    ["tommy", "Tommy"],
    ["judge1", "Judge one"],
    ["judge2", "Judge two"],
    ["judge3", "Judge three"],
  ];
  for (const [u, name] of testers) {
    await db.execute({
      sql: `INSERT INTO users (id, username, email, display_name, password_hash, role, is_member, paid_at, created_at)
            VALUES (?, ?, ?, ?, ?, 'admin', 1, ?, ?)`,
      args: [id("usr_"), u, `${u}@vibetribe.test`, name, hash(pw), t, t],
    });
  }
  // A plain member with no room yet, to walk the owner flow from the start.
  await db.execute({
    sql: `INSERT INTO users (id, username, email, display_name, password_hash, role, is_member, paid_at, created_at)
          VALUES (?, 'member', 'member@vibetribe.test', 'Demo member', ?, 'member', 0, NULL, ?)`,
    args: [id("usr_"), hash(pw), t],
  });

  for (const room of ROOMS) {
    const ownerId = id("usr_");
    await db.execute({
      sql: `INSERT INTO users (id, username, email, display_name, password_hash, role, is_member, paid_at, created_at)
            VALUES (?, ?, ?, ?, ?, 'member', 1, ?, ?)`,
      args: [ownerId, `owner-${room.slug}`, `${room.slug}@vibetribe.test`, room.profile.name, hash(crypto.randomUUID()), t, t],
    });
    const roomId = id("room_");
    const verId = id("ver_");
    await db.execute({
      sql: `INSERT INTO rooms (id, owner_id, slug, gx, gy, approved_version_id, created_at, approved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [roomId, ownerId, room.slug, room.gx, room.gy, verId, t, t],
    });
    await db.execute({
      sql: `INSERT INTO room_versions (id, room_id, status, source, spec, profile, created_at, submitted_at, reviewed_at)
            VALUES (?, ?, 'approved', 'seed', ?, ?, ?, ?, ?)`,
      args: [verId, roomId, JSON.stringify(room.spec), JSON.stringify(room.profile), t, t, t],
    });
    if (room.bonus) {
      await db.execute({ sql: "INSERT INTO vote_bonus (room_id, value) VALUES (?, ?)", args: [roomId, room.bonus] });
    }
    if (room.slug === "dollarvibeclub") {
      await db.execute({
        sql: "INSERT INTO updates (id, room_id, text, url, created_at) VALUES (?, ?, ?, ?, ?)",
        args: [id("upd_"), roomId, "The Vibe Tribe buildathon is open. Show us your room.", "https://dollarvibeclub.com", t],
      });
    }
  }
}
