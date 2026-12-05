import { connectionsFor } from "@/lib/auth";
import { sessionRoute } from "@/lib/session";
import { AgentError, baseUrl, uploadPng } from "@/lib/agent";

export const POST = sessionRoute(async ({ req, user }) => {
  if ((await connectionsFor(user.id)).length === 0)
    throw new AgentError("Connect an agent with MCP or an API key first. Image upload unlocks after the first connection.", 403);
  const form = await req.formData();
  const f = form.get("file");
  if (!(f instanceof Blob)) throw new AgentError("Choose a PNG to upload.");
  return uploadPng(user, "png", new Uint8Array(await f.arrayBuffer()), baseUrl(req));
});
