import "server-only";
import { z } from "zod";
import { userFromKey } from "./auth";
import { AgentError, agentAtWork, baseUrl, connect, launchUpdate, myRoom, saveDraft, submit, template, uploadPng, writeCard } from "./agent";
import { answerQuestion, listQuestions, QuestionError } from "./questions";

/** question errors are the agent's to fix, so they reach it as plain messages */
async function asAgent<T>(p: Promise<T>): Promise<T> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof QuestionError) throw new AgentError(e.message);
    throw e;
  }
}
import { ProfileSchema, RoomSpecSchema } from "./spec";

/**
 * A stateless MCP server over Streamable HTTP (JSON responses).
 * Any MCP client can connect: Claude Code, Codex, Gemini CLI.
 */

const SUPPORTED = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

const specSchema = z.toJSONSchema(RoomSpecSchema, { target: "draft-7" });
const profileSchema = z.toJSONSchema(ProfileSchema, { target: "draft-7" });

const TOOLS = [
  {
    name: "get_room_template",
    description:
      "Read this first. Returns the shared room footprint, camera, light, palette, the prop catalog with grid coordinates, the profile questions to ask the owner, and a full example. Every Vibe Tribe room uses this template so neighbours line up.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "get_my_room",
    description: "Shows the linked member's room: whether it is on the map, its public link, and recent versions with their status and private preview links.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "save_room_draft",
    description:
      "Builds the member's room as a PRIVATE draft from a room spec and/or a profile. Nothing goes public until the owner submits it and an admin approves it. Returns a preview link. Interview the owner for their story, audience, problem, price, location, a dated user or sales count, featured work, contact details and opening hours with their time zone before writing the profile.",
    inputSchema: {
      type: "object",
      properties: { spec: specSchema, profile: profileSchema },
      additionalProperties: false,
    },
  },
  {
    name: "upload_room_png",
    description:
      "Uploads a finished room image as a PRIVATE draft. It must be a 1024 x 1024 PNG with a transparent background, drawn on the footprint from get_room_template (floor diamond top 512,448; right 1024,704; bottom 512,960; left 0,704) with the mainframe screen inside x 800-895, y 525-680.",
    inputSchema: {
      type: "object",
      properties: {
        png_base64: { type: "string", description: "The PNG file, base64 encoded" },
        profile: profileSchema,
      },
      required: ["png_base64"],
      additionalProperties: false,
    },
  },
  {
    name: "submit_for_review",
    description: "Sends a draft to the admin approval queue. Visitors keep seeing the last approved version until the new one is approved.",
    inputSchema: {
      type: "object",
      properties: { version_id: { type: "string", description: "The draft's version id from save_room_draft or get_my_room" } },
      required: ["version_id"],
      additionalProperties: false,
    },
  },
  {
    name: "write_room_card",
    description:
      "Writes the island's collectible trading card into a new PRIVATE draft (everything else stays as it is). Visitors collect the card from the island's profile. Ask the owner first, and keep it true to their work: a playful special move named after what they are best at, and one line of flavour text in their voice.",
    inputSchema: {
      type: "object",
      properties: {
        move_name: { type: "string", maxLength: 24, description: "The special move's name, e.g. 'Ship Friday'" },
        move_text: { type: "string", maxLength: 90, description: "What it does, in one line" },
        flavour: { type: "string", maxLength: 120, description: "One line of flavour text, like a quote" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "list_visitor_questions",
    description:
      "Lists questions visitors asked the owner's island that are still waiting for an answer. Answer the ones the owner's profile, story and work already cover; leave anything personal, about money owed, or that you are unsure of for the owner.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "answer_visitor_question",
    description:
      "Answers a visitor's question on the owner's behalf. The answer appears on the island's public Q&A board marked as answered by the owner's agent, and the visitor is told. Only answer from facts the owner gave you; never invent prices, dates or promises.",
    inputSchema: {
      type: "object",
      properties: {
        question_id: { type: "string" },
        answer: { type: "string", minLength: 2, maxLength: 400 },
      },
      required: ["question_id", "answer"],
      additionalProperties: false,
    },
  },
  {
    name: "post_launch_update",
    description:
      "Posts a short launch update for an approved room. A light rises over the room on the map for 48 hours. Give 'at' (an ISO date and time, up to 60 days ahead) to schedule it instead: the island counts down, visitors can ask to be reminded, and fireworks go up at that moment.",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string", maxLength: 140 }, url: { type: "string" }, at: { type: "string", description: "Optional launch time, e.g. 2026-12-20T18:00:00Z" } },
      required: ["text"],
      additionalProperties: false,
    },
  },
];

type Rpc = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: Record<string, unknown> };

const ok = (id: Rpc["id"], result: unknown) => ({ jsonrpc: "2.0", id: id ?? null, result });
const fail = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

export async function handleMcp(req: Request, token: string | null): Promise<Response> {
  if (req.method === "GET") return new Response("This MCP server answers POST requests only.", { status: 405, headers: { allow: "POST, OPTIONS" } });
  const user = await userFromKey(token);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json(fail(null, -32700, "Parse error: send a JSON-RPC body."), { status: 400 });
  }
  if (!user) {
    return Response.json(fail((body as Rpc)?.id, -32001, "This MCP link is not valid. Copy a fresh server URL from Your room on Vibe Tribe."), { status: 401 });
  }
  const base = baseUrl(req);
  const batch = Array.isArray(body) ? (body as Rpc[]) : [body as Rpc];
  const out: unknown[] = [];
  for (const msg of batch) {
    if (!msg || typeof msg.method !== "string") {
      out.push(fail(msg?.id, -32600, "Invalid request"));
      continue;
    }
    const isNotification = msg.id === undefined;
    try {
      const result = await dispatch(msg, user, base);
      if (!isNotification) out.push(ok(msg.id, result));
    } catch (e) {
      if (isNotification) continue;
      if (e instanceof RpcError) out.push(fail(msg.id, e.code, e.message));
      else {
        console.error(e);
        out.push(fail(msg.id, -32603, "Internal error"));
      }
    }
  }
  if (out.length === 0) return new Response(null, { status: 202 });
  return Response.json(Array.isArray(body) ? out : out[0]);
}

class RpcError extends Error {
  constructor(public code: number, message: string) {
    super(message);
  }
}

async function dispatch(msg: Rpc, user: NonNullable<Awaited<ReturnType<typeof userFromKey>>>, base: string) {
  switch (msg.method) {
    case "initialize": {
      const requested = String(msg.params?.protocolVersion ?? "");
      const client = (msg.params?.clientInfo as { name?: string; version?: string } | undefined) ?? {};
      try {
        await connect(user, "mcp", [client.name, client.version].filter(Boolean).join(" ") || null);
      } catch (e) {
        throw new RpcError(-32001, (e as Error).message);
      }
      return {
        protocolVersion: SUPPORTED.includes(requested) ? requested : SUPPORTED[1],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "vibe-tribe", title: "Vibe Tribe", version: "1.0.0" },
        instructions: `You are connected to Vibe Tribe as @${user.username}. Help them build their room: call get_room_template, interview them for their profile, then save_room_draft (or upload_room_png). Drafts are private. Share the preview link, and only call submit_for_review when the owner says the room is ready. Once the room is on the map you can also write its collectible card with write_room_card, and answer visitors' questions with list_visitor_questions and answer_visitor_question, only from facts the owner gave you.`,
      };
    }
    case "notifications/initialized":
    case "notifications/cancelled":
      return null;
    case "ping":
      return {};
    case "tools/list":
      return { tools: TOOLS };
    case "resources/list":
      return { resources: [] };
    case "prompts/list":
      return { prompts: [] };
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
      try {
        await connect(user, "mcp");
        await agentAtWork(user, "mcp", name);
        const result = await callTool(name, args, user, base);
        return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }], structuredContent: result, isError: false };
      } catch (e) {
        if (e instanceof RpcError) throw e;
        const message = e instanceof AgentError ? e.message : "Something went wrong on the Vibe Tribe server. Try again.";
        if (!(e instanceof AgentError)) console.error(e);
        return { content: [{ type: "text", text: message }], isError: true };
      }
    }
    default:
      throw new RpcError(-32601, `Method not found: ${msg.method}`);
  }
}

async function callTool(name: string, args: Record<string, unknown>, user: NonNullable<Awaited<ReturnType<typeof userFromKey>>>, base: string): Promise<Record<string, unknown>> {
  switch (name) {
    case "get_room_template":
      return template(base);
    case "get_my_room":
      return myRoom(user, base);
    case "save_room_draft":
      return saveDraft(user, "mcp", { spec: args.spec, profile: args.profile }, base);
    case "upload_room_png": {
      const b64 = String(args.png_base64 ?? "").replace(/^data:image\/png;base64,/, "");
      if (!b64) throw new AgentError("Send the PNG as base64 in png_base64.");
      return uploadPng(user, "mcp", new Uint8Array(Buffer.from(b64, "base64")), base, args.profile);
    }
    case "submit_for_review":
      return submit(user, String(args.version_id ?? ""));
    case "post_launch_update":
      return launchUpdate(user, String(args.text ?? ""), args.url ? String(args.url) : null, args.at);
    case "write_room_card": {
      const move = args.move_name || args.move_text ? { name: String(args.move_name ?? ""), text: String(args.move_text ?? "") } : undefined;
      return writeCard(user, { move, flavour: args.flavour ? String(args.flavour) : undefined }, base);
    }
    case "list_visitor_questions":
      return { questions: await asAgent(listQuestions(user.id, "open")) };
    case "answer_visitor_question":
      return asAgent(answerQuestion(user.id, String(args.question_id ?? ""), String(args.answer ?? ""), "agent"));
    default:
      throw new RpcError(-32602, `Unknown tool: ${name}`);
  }
}
