import { issueKey } from "@/lib/auth";
import { run } from "@/lib/db";
import { sessionRoute } from "@/lib/session";
import { AgentError, baseUrl } from "@/lib/agent";

export const POST = sessionRoute(async ({ req, user }) => {
  const { kind } = await req.json().catch(() => ({}));
  if (kind !== "api" && kind !== "mcp") throw new AgentError("Choose an MCP link or an API key.");
  if (!user.is_member || !user.paid_at) throw new AgentError("Finish membership and the listing payment first.", 403);
  // One live secret of each kind: issuing a new one revokes the old.
  await run("UPDATE keys SET revoked_at = datetime('now') WHERE user_id = ? AND kind = ? AND revoked_at IS NULL", [user.id, kind]);
  const { secret } = await issueKey(user.id, kind, kind === "mcp" ? "MCP link" : "API key");
  const base = baseUrl(req);
  return kind === "mcp" ? { secret, url: `${base}/api/mcp/${secret}` } : { secret };
});
