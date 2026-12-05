import { run, now } from "@/lib/db";
import { sessionRoute } from "@/lib/session";
import { AgentError } from "@/lib/agent";

/** Simulated membership and one-time $10 listing payment. No card details are collected. */
export const POST = sessionRoute(async ({ req, user }) => {
  const { action } = await req.json().catch(() => ({}));
  if (action === "join") {
    await run("UPDATE users SET is_member = 1 WHERE id = ?", [user.id]);
    return { ok: true, message: "You're a member." };
  }
  if (action === "pay") {
    if (!user.is_member) throw new AgentError("Become a member before paying the listing fee.");
    await run("UPDATE users SET paid_at = COALESCE(paid_at, ?) WHERE id = ?", [now(), user.id]);
    return { ok: true, message: "Listing paid (simulated). Connect an agent next." };
  }
  throw new AgentError("Unknown action.");
});
