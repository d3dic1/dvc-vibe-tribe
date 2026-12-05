import "server-only";
import { z } from "zod";
import { type User, recordConnection, type KeyKind } from "./auth";
import { ART_BRIEF, PALETTE, PROP_CATALOG, ProfileSchema, RoomSpecSchema, TEMPLATE, FLOOR_PATTERNS, SCREEN_MODES, MOTIONS, SIGN_STYLES, WALLS } from "./spec";
import { createDraft, DraftError, postUpdate, roomForOwner, submitVersion, versionsForOwner } from "./rooms";
import { validateRoomPng } from "./png";
import { logEvent, q1 } from "./db";

/** what an agent is doing, in a few words, for the little builder on the owner's island */
const DOING: Record<string, string> = {
  get_room_template: "reading the room template",
  get_my_room: "checking the room",
  save_room_draft: "building a new draft",
  upload_room_png: "painting the room",
  submit_for_review: "sending it for review",
  post_launch_update: "posting a launch",
  write_room_card: "designing the trading card",
  list_visitor_questions: "reading visitors' questions",
  answer_visitor_question: "answering a visitor",
};

/**
 * Tells the map that an owner's agent is at work, so a little builder appears on their island while
 * it works. Only islands already on the map show it, and only the kind of work: never the draft.
 */
export async function agentAtWork(user: User, kind: KeyKind, tool: string) {
  if (!DOING[tool]) return;
  try {
    const room = await roomForOwner(user.id);
    if (!room || room.gx == null) return;
    const c = await q1<{ agent: string | null }>("SELECT agent FROM connections WHERE user_id = ? AND kind = ?", [user.id, kind]);
    // "claude-code 2.1.0" becomes "Claude"; anything we don't know is just "their agent"
    const raw = (c?.agent ?? "").toLowerCase();
    const who = /claude/.test(raw) ? "Claude" : /codex/.test(raw) ? "Codex" : /gemini/.test(raw) ? "Gemini" : /cursor/.test(raw) ? "Cursor" : null;
    await logEvent("agent", room.id, null, { tool, doing: DOING[tool], who });
  } catch {}
}

/** One set of actions behind both the MCP server and the REST API, so every route makes the same private draft. */

export class AgentError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export function baseUrl(req: Request) {
  const env = process.env.PUBLIC_URL;
  if (env) return env.replace(/\/$/, "");
  const u = new URL(req.url);
  const proto = req.headers.get("x-forwarded-proto") ?? u.protocol.replace(":", "");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? u.host;
  return `${proto}://${host}`;
}

export async function connect(user: User, kind: KeyKind, agent?: string | null) {
  if (!user.is_member || !user.paid_at)
    throw new AgentError("This account has not finished membership and the $10 listing. Finish both in Your room first.", 403);
  await recordConnection(user.id, kind, agent);
}

export function template(base: string) {
  return {
    brief: ART_BRIEF,
    footprint: TEMPLATE,
    palette: PALETTE,
    props: Object.entries(PROP_CATALOG).map(([kind, v]) => ({ kind, footprint: v.footprint, about: v.about })),
    options: { floorPatterns: FLOOR_PATTERNS, screenModes: SCREEN_MODES, motions: MOTIONS, signStyles: SIGN_STYLES, walls: WALLS },
    coordinates:
      "Props sit on a 4 x 4 grid. u runs from the back-right wall (0) to the front-left edge (4); v runs from the back-left wall (0) to the front-right edge (4). Keep the mainframe pad clear: u 2.95-3.8, v 0.12-0.74. Desks and counters raise monitors, laptops, phones, clocks, globes and bottles placed on them.",
    profileAsks: "Ask the owner for the story, audience, problem, price, location, a dated user or sales count, featured work, contact details and opening hours with their time zone. If they have them, also ask for a demo link visitors can try in the room and up to three real customer quotes (never invent quotes).",
    artSheetPdf: `${base}/api/brief.pdf`,
    pngTemplate: `${base}/api/template.png`,
    example: EXAMPLE,
  };
}

export async function myRoom(user: User, base: string) {
  const { room, versions } = await versionsForOwner(user.id);
  return {
    room: room ? { slug: room.slug, onMap: room.gx != null, publicUrl: room.gx != null ? `${base}/p/${room.slug}` : null } : null,
    versions: versions.slice(0, 10).map((v) => ({
      id: v.id,
      status: v.status,
      source: v.source,
      createdAt: v.createdAt,
      note: v.note,
      previewUrl: `${base}/preview/${v.id}`,
    })),
  };
}

function issues(e: z.ZodError) {
  return e.issues.map((i) => `${i.path.join(".") || "value"}: ${i.message}`).join("; ");
}

export async function saveDraft(user: User, source: "mcp" | "api", input: { spec?: unknown; profile?: unknown }, base: string) {
  let spec = null;
  let profile = null;
  if (input.spec !== undefined && input.spec !== null) {
    const r = RoomSpecSchema.safeParse(input.spec);
    if (!r.success) throw new AgentError(`The room spec has problems. ${issues(r.error)}`);
    spec = r.data;
  }
  if (input.profile !== undefined && input.profile !== null) {
    const r = ProfileSchema.safeParse(input.profile);
    if (!r.success) throw new AgentError(`The profile has problems. ${issues(r.error)}`);
    profile = r.data;
  }
  if (!spec && !profile) throw new AgentError("Send a room spec, a profile or both.");
  try {
    const d = await createDraft({ ownerId: user.id, source, spec, profile });
    return { ...d, status: "draft", visibility: "private", previewUrl: `${base}/preview/${d.versionId}`, next: "Review the preview, then submit it for admin approval." };
  } catch (e) {
    if (e instanceof DraftError) throw new AgentError(e.message);
    throw e;
  }
}

export async function uploadPng(user: User, source: "mcp" | "api" | "png", bytes: Uint8Array, base: string, profile?: unknown) {
  let p = null;
  if (profile) {
    const r = ProfileSchema.safeParse(profile);
    if (!r.success) throw new AgentError(`The profile has problems. ${issues(r.error)}`);
    p = r.data;
  }
  let img: Uint8Array;
  try {
    img = validateRoomPng(bytes);
  } catch (e) {
    throw new AgentError((e as Error).message);
  }
  try {
    const d = await createDraft({ ownerId: user.id, source: "png", image: img, profile: p });
    void source;
    return { ...d, status: "draft", visibility: "private", previewUrl: `${base}/preview/${d.versionId}` };
  } catch (e) {
    if (e instanceof DraftError) throw new AgentError(e.message);
    throw e;
  }
}

/** writes the island's trading card into a new private draft, keeping everything else as it was */
export async function writeCard(user: User, card: unknown, base: string) {
  const prev = await q1<{ profile: string }>(
    "SELECT v.profile FROM room_versions v JOIN rooms r ON r.id = v.room_id WHERE r.owner_id = ? ORDER BY v.created_at DESC LIMIT 1",
    [user.id],
  );
  if (!prev) throw new AgentError("Build the room first with save_room_draft, then write its card.");
  const r = ProfileSchema.safeParse({ ...JSON.parse(prev.profile), card });
  if (!r.success) throw new AgentError(`The card has problems. ${issues(r.error)}`);
  const d = await saveDraft(user, "mcp", { profile: r.data }, base);
  return { ...d, next: "The card is part of this private draft. Show the owner the preview, then submit it for review: visitors collect the new card once it is approved." };
}

export async function submit(user: User, versionId: string) {
  try {
    const v = await submitVersion(user.id, versionId);
    return { versionId: v.id, status: "submitted", message: "Sent to the review queue. Visitors keep seeing your last approved version until an admin approves this one." };
  } catch (e) {
    if (e instanceof DraftError) throw new AgentError(e.message);
    throw e;
  }
}

export async function launchUpdate(user: User, text: string, url?: string | null, at?: unknown) {
  const room = await roomForOwner(user.id);
  if (!room || room.gx == null) throw new AgentError("Your room needs to be approved and on the map before you post a launch.");
  const t = String(text ?? "").trim();
  if (t.length < 4 || t.length > 140) throw new AgentError("A launch update is 4 to 140 characters.");
  let when: string | null = null;
  if (at !== undefined && at !== null && at !== "") {
    const ms = Date.parse(String(at));
    if (!Number.isFinite(ms)) throw new AgentError("Give the launch time as a date and time, e.g. 2026-12-20T18:00:00Z.");
    if (ms < Date.now() + 60_000) throw new AgentError("A scheduled launch needs to be at least a minute from now. Leave the time out to launch now.");
    if (ms > Date.now() + 60 * 86400_000) throw new AgentError("Schedule a launch up to 60 days ahead.");
    when = new Date(ms).toISOString();
  }
  const id = await postUpdate(room.id, t, url ? String(url).slice(0, 300) : null, when);
  return when
    ? { id, at: when, message: "Scheduled. Your island shows a countdown, visitors can ask to be reminded, and fireworks go up when it hits zero." }
    : { id, message: "Posted. A light rises over your room for the next 48 hours." };
}

export const EXAMPLE = {
  spec: {
    floor: { pattern: "carpet", tone: "#2B2440" },
    walls: { back: "both", tone: "#221D36" },
    accent: "#FF6B5E",
    sign: { text: "ON AIR", style: "neon" },
    screen: { mode: "play" },
    motion: ["onair", "signal"],
    props: [
      { kind: "bigscreen", u: 0.35, v: 0.5 },
      { kind: "camera", u: 1.9, v: 2.4, flip: true },
      { kind: "desk", u: 0.4, v: 2.0 },
      { kind: "monitor", u: 0.7, v: 2.05 },
      { kind: "chair", u: 1.2, v: 3.1 },
    ],
  },
  profile: {
    name: "My Studio",
    tagline: "Live builds for people making their first apps.",
    category: "YouTube creator",
    story: "I build apps live so you can see the fixes as well as the finished product.",
    stat: { value: "1,200", label: "subscribers", asOf: "1 Dec 2026" },
    cta: { label: "Watch the channel", url: "https://youtube.com/" },
  },
};
